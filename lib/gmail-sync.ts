import type { SupabaseClient } from "@supabase/supabase-js";
import { accessTokenFrom, fetchMessage, GMAIL_QUERY, listMessageIds } from "@/lib/gmail";
import { parseEmail, type Parsed } from "@/lib/email/parsers";

export type SyncResult = {
  baru: number;
  sudahAda: number;
  kandidatDuplikat: number;
  tidakDikenali: string[]; // subjek email yang cocok query tapi polanya belum dikenal
  dilewati?: string;
};

const ACCOUNT_NAME: Record<string, string> = {
  sinarmas: "Sinarmas",
  jago: "Jago",
  jenius: "Jenius",
  jenius_cc: "CC Jenius",
  seabank: "SeaBank",
};

const DAY = 86_400_000;

type Rule = {
  account_id: string | null; time_from: string | null; time_to: string | null;
  amount_min: number | null; amount_max: number | null; category_id: string | null;
};

// Email kartu debit tanpa merchant: sarankan kategori dari kebiasaan (jam, akun).
// Hanya saran; kamu tetap memilih saat validasi. Tanpa batas jumlah di aturan,
// jumlah di atas Rp100.000 tidak diberi saran.
function saranKategori(rules: Rule[], accountId: string, p: Parsed): string | null {
  const hm = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "Asia/Jakarta" })
    .format(new Date(p.occurredAt)); // "HH:MM"
  for (const r of rules) {
    if (!r.category_id || (r.account_id && r.account_id !== accountId)) continue;
    if (r.time_from && hm < r.time_from.slice(0, 5)) continue;
    if (r.time_to && hm > r.time_to.slice(0, 5)) continue;
    if (r.amount_min != null && p.amount < Number(r.amount_min)) continue;
    if (r.amount_max != null ? p.amount > Number(r.amount_max) : p.amount > 100_000) continue;
    return r.category_id;
  }
  return null;
}

export async function syncGmail(sb: SupabaseClient): Promise<SyncResult> {
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error("Belum login.");

  const { data: conn } = await sb.from("gmail_connections").select("*").maybeSingle();
  if (!conn) return { baru: 0, sudahAda: 0, kandidatDuplikat: 0, tidakDikenali: [], dilewati: "Gmail belum terhubung." };

  const { data: accs } = await sb.from("accounts").select("id,name");
  const accId = new Map((accs ?? []).map((a) => [a.name, a.id as string]));

  const { data: rules } = await sb
    .from("merchant_rules")
    .select("account_id,time_from,time_to,amount_min,amount_max,category_id");

  const token = await accessTokenFrom(conn.refresh_token);
  // mulai dari sinkron terakhir dikurangi 24 jam (jaga-jaga email telat masuk), tapi tidak lebih awal dari batas awal
  const batas = new Date(conn.since + "T00:00:00+07:00").getTime();
  const dariTerakhir = conn.last_synced_at ? new Date(conn.last_synced_at).getTime() - 24 * 3600_000 : 0;
  const after = Math.floor(Math.max(batas, dariTerakhir) / 1000);
  const ids = await listMessageIds(token, `${GMAIL_QUERY} after:${after}`, 500);

  // email yang sudah pernah diproses tidak diunduh lagi
  const { data: seen } = ids.length
    ? await sb.from("transactions").select("source_ref").in("source_ref", ids)
    : { data: [] as { source_ref: string }[] };
  const seenSet = new Set((seen ?? []).map((s) => s.source_ref));

  const res: SyncResult = { baru: 0, sudahAda: 0, kandidatDuplikat: 0, tidakDikenali: [] };

  // unduh email baru bergelombang (paralel) supaya sinkron besar tidak kehabisan waktu
  const baruIds = ids.filter((i) => !seenSet.has(i));
  const unduh = new Map<string, Awaited<ReturnType<typeof fetchMessage>>>();
  for (let i = 0; i < baruIds.length; i += 8) {
    const gelombang = baruIds.slice(i, i + 8);
    const hasil = await Promise.all(gelombang.map((id) => fetchMessage(token, id)));
    gelombang.forEach((id, k) => unduh.set(id, hasil[k]));
  }

  for (const id of ids) {
    if (seenSet.has(id)) { res.sudahAda++; continue; }
    const msg = unduh.get(id)!;
    let p: Parsed | null = null;
    for (const t of msg.texts) { p = parseEmail(t, { internalDate: msg.internalDate, messageId: id }); if (p) break; }
    if (!p) { res.tidakDikenali.push(msg.subject || id); continue; }

    const account_id = accId.get(ACCOUNT_NAME[p.bank]);
    if (!account_id) { res.tidakDikenali.push(`${msg.subject} (akun ${ACCOUNT_NAME[p.bank]} tidak ada)`); continue; }
    const counter = p.direction === "transfer" && p.counterBank ? accId.get(ACCOUNT_NAME[p.counterBank]) ?? null : null;

    const { data: row, error } = await sb
      .from("transactions")
      .insert({
        user_id: u.user.id,
        account_id,
        counter_account_id: counter,
        direction: p.direction,
        amount: p.amount,
        occurred_at: p.occurredAt,
        merchant: p.merchant,
        note: p.note,
        status: "pending",
        source: "email",
        source_ref: id,
        dedupe_key: p.dedupeKey,
        income_type: p.incomeType ?? null,
        suggested_category_id: p.saranJam ? saranKategori(rules ?? [], account_id, p) : null,
      })
      .select("id")
      .single();

    if (error) {
      if (error.code === "23505") { res.sudahAda++; continue; } // dedupe_key sama: email yang sama
      throw new Error(error.message);
    }
    res.baru++;
    if (row && (await tandaiKandidat(sb, row.id, account_id, counter, p))) res.kandidatDuplikat++;
  }

  await sb.from("gmail_connections").update({ last_synced_at: new Date().toISOString() }).eq("user_id", u.user.id);
  return res;
}

/** Tandai kemungkinan duplikat. Tidak pernah menggabung otomatis. */
async function tandaiKandidat(
  sb: SupabaseClient, id: string, accountId: string, counterId: string | null, p: Parsed
): Promise<boolean> {
  const t = new Date(p.occurredAt).getTime();
  const lo = new Date(t - 2 * DAY).toISOString();
  const hi = new Date(t + 2 * DAY).toISOString();

  // 1) Entri manual/PDF di akun & jumlah yang sama (sumber berbeda dari email)
  const { data: lintasSumber } = await sb
    .from("transactions").select("id")
    .eq("account_id", accountId).eq("direction", p.direction).eq("amount", p.amount)
    .neq("source", "email").neq("status", "rejected")
    .gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
  if (lintasSumber?.length) return await tandai(sb, id, lintasSumber[0].id);

  // 1b) Pelunasan kartu kredit: sisi bank (keluar/transfer) di akun lain dengan jumlah sama
  if (p.incomeType === "transfer_antar_akun") {
    const { data: sisiBank } = await sb
      .from("transactions").select("id")
      .in("direction", ["keluar", "transfer"]).neq("account_id", accountId).eq("amount", p.amount)
      .eq("status", "pending").gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
    if (sisiBank?.length) return await tandai(sb, id, sisiBank[0].id);
  }

  // 2) Sisi kedua transfer antar akun sendiri: uang masuk di akun tujuan
  if (p.direction === "masuk") {
    const { data: sisiKeluar } = await sb
      .from("transactions").select("id")
      .eq("direction", "transfer").eq("counter_account_id", accountId).eq("amount", p.amount)
      .neq("status", "rejected").gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
    if (sisiKeluar?.length) return await tandai(sb, id, sisiKeluar[0].id);
  }
  if (p.direction === "transfer" && counterId) {
    // transfer yang sama bisa dilaporkan dua kali: email bank pengirim dan email "menerima uang"
    const { data: sama } = await sb
      .from("transactions").select("id")
      .eq("direction", "transfer").eq("account_id", accountId).eq("counter_account_id", counterId).eq("amount", p.amount)
      .neq("id", id).neq("status", "rejected").gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
    if (sama?.length) return await tandai(sb, id, sama[0].id);

    const { data: sisiMasuk } = await sb
      .from("transactions").select("id")
      .eq("direction", "masuk").eq("account_id", counterId).eq("amount", p.amount)
      .eq("status", "pending").is("duplicate_state", null)
      .gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
    if (sisiMasuk?.length) return await tandai(sb, sisiMasuk[0].id, id);
  }
  return false;
}

async function tandai(sb: SupabaseClient, dupId: string, asliId: string): Promise<boolean> {
  await sb.from("transactions").update({ duplicate_of: asliId, duplicate_state: "kandidat" }).eq("id", dupId);
  return true;
}
