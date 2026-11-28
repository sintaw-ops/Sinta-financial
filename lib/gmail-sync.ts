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
};

const DAY = 86_400_000;

export async function syncGmail(sb: SupabaseClient): Promise<SyncResult> {
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error("Belum login.");

  const { data: conn } = await sb.from("gmail_connections").select("*").maybeSingle();
  if (!conn) return { baru: 0, sudahAda: 0, kandidatDuplikat: 0, tidakDikenali: [], dilewati: "Gmail belum terhubung." };

  const { data: accs } = await sb.from("accounts").select("id,name");
  const accId = new Map((accs ?? []).map((a) => [a.name, a.id as string]));

  const token = await accessTokenFrom(conn.refresh_token);
  const after = Math.floor(new Date(conn.since + "T00:00:00+07:00").getTime() / 1000);
  const ids = await listMessageIds(token, `${GMAIL_QUERY} after:${after}`, 150);

  // email yang sudah pernah diproses tidak diunduh lagi
  const { data: seen } = ids.length
    ? await sb.from("transactions").select("source_ref").in("source_ref", ids)
    : { data: [] as { source_ref: string }[] };
  const seenSet = new Set((seen ?? []).map((s) => s.source_ref));

  const res: SyncResult = { baru: 0, sudahAda: 0, kandidatDuplikat: 0, tidakDikenali: [] };

  for (const id of ids) {
    if (seenSet.has(id)) { res.sudahAda++; continue; }
    const msg = await fetchMessage(token, id);
    let p: Parsed | null = null;
    for (const t of msg.texts) { p = parseEmail(t); if (p) break; }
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

  // 2) Sisi kedua transfer antar akun sendiri: uang masuk di akun tujuan
  if (p.direction === "masuk") {
    const { data: sisiKeluar } = await sb
      .from("transactions").select("id")
      .eq("direction", "transfer").eq("counter_account_id", accountId).eq("amount", p.amount)
      .neq("status", "rejected").gte("occurred_at", lo).lte("occurred_at", hi).limit(1);
    if (sisiKeluar?.length) return await tandai(sb, id, sisiKeluar[0].id);
  }
  if (p.direction === "transfer" && counterId) {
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
