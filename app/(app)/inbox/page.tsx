import { revalidatePath } from "next/cache";
import Link from "next/link";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN, rp, tgl } from "@/lib/format";
import { syncGmail } from "@/lib/gmail-sync";
import { muatTripOpsi, parseTripPos, parseBagi } from "@/lib/trip";
import { RefreshEmail, type HasilSync } from "../refresh-email";
import { KategoriKeluar } from "../kategori-keluar";
import { TripSelect, BagiSelect, DariAnggota, bagiAwal } from "../trip-select";

export const maxDuration = 60;

async function segarkan(_prev: HasilSync, _fd: FormData): Promise<HasilSync> {
  "use server";
  const sb = await supabaseServer();
  try {
    const r = await syncGmail(sb);
    revalidatePath("/", "layout");
    if (r.dilewati) return { ok: false, pesan: r.dilewati };
    return {
      ok: true,
      pesan:
        `${r.baru} baru, ${r.sudahAda} sudah ada` +
        (r.kandidatDuplikat ? `, ${r.kandidatDuplikat} kemungkinan duplikat` : "") +
        (r.tidakDikenali.length ? `. ${r.tidakDikenali.length} email belum dikenali: ${[...new Set(r.tidakDikenali)].slice(0, 3).join("; ")}` : ""),
    };
  } catch (e) {
    return { ok: false, pesan: e instanceof Error ? e.message : "tidak diketahui" };
  }
}

async function validasi(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const category_id = (formData.get("category_id") as string) || null;
  const income_type = (formData.get("income_type") as string) || null;
  const sumber = formData.has("fund_source_id") ? { fund_source_id: (formData.get("fund_source_id") as string) || null } : {};
  let tripCols: Record<string, unknown> = formData.has("trip_pos") ? await parseTripPos(sb, formData.get("trip_pos")) : {};
  if (formData.has("bagi") && !income_type) {
    const { data: tx } = await sb.from("transactions").select("amount").eq("id", id).maybeSingle();
    const b = await parseBagi(sb, formData, Number(tx?.amount ?? 0), (tripCols.trip_id as string | null | undefined) ?? null);
    tripCols = { ...tripCols, ...b };
  }
  if (formData.has("dari_anggota")) {
    const mid = (formData.get("dari_anggota") as string) || null;
    if (mid) {
      const { data: m } = await sb.from("trip_members").select("trip_id").eq("id", mid).maybeSingle();
      tripCols = { ...tripCols, trip_member_id: mid, trip_id: m?.trip_id ?? null };
    } else tripCols = { ...tripCols, trip_member_id: null };
  }
  const catatan = formData.has("note") ? { note: String(formData.get("note") ?? "").trim() || null } : {};
  const { data, error } = await sb
    .from("transactions")
    .update({ status: "validated", validated_at: new Date().toISOString(), category_id, income_type, ...sumber, ...tripCols, ...catatan })
    .eq("id", id)
    .or("duplicate_state.is.null,duplicate_state.neq.kandidat") // kandidat duplikat harus dicek dulu (NULL harus ikut lolos)
    .select("id");
  if (error) redirect("/inbox?e=" + encodeURIComponent("Gagal validasi: " + error.message));
  if (!data?.length) redirect("/inbox?e=" + encodeURIComponent("Transaksi tidak berubah. Mungkin masih kandidat duplikat atau sudah diproses."));
  revalidatePath("/", "layout");
}

async function tolak(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data, error } = await sb.from("transactions").update({ status: "rejected" }).eq("id", String(formData.get("id"))).select("id");
  if (error) redirect("/inbox?e=" + encodeURIComponent("Gagal menolak: " + error.message));
  if (!data?.length) redirect("/inbox?e=" + encodeURIComponent("Transaksi tidak berubah."));
  revalidatePath("/", "layout");
}


// Pembayaran tagihan kartu kredit / pindah uang ke akun sendiri: bukan pengeluaran.
async function jadikanTransfer(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const counter = String(formData.get("counter_account_id"));
  const { data: t } = await sb.from("transactions").select("amount,occurred_at,account_id").eq("id", id).single();
  if (!t || !counter || counter === t.account_id) return;
  await sb.from("transactions")
    .update({ direction: "transfer", counter_account_id: counter, category_id: null, suggested_category_id: null })
    .eq("id", id);
  // sisi masuk di akun tujuan (mis. email pelunasan kartu) jadi kandidat duplikat, tidak digabung otomatis
  const ms = new Date(t.occurred_at).getTime();
  const { data: sisi } = await sb.from("transactions").select("id")
    .eq("direction", "masuk").eq("account_id", counter).eq("amount", t.amount).eq("status", "pending")
    .is("duplicate_state", null)
    .gte("occurred_at", new Date(ms - 2 * 86_400_000).toISOString())
    .lte("occurred_at", new Date(ms + 2 * 86_400_000).toISOString()).limit(1);
  if (sisi?.length) await sb.from("transactions").update({ duplicate_of: id, duplicate_state: "kandidat" }).eq("id", sisi[0].id);
  revalidatePath("/", "layout");
}


// Pembelian aset (emas dll): jadi transfer ke aset. Jumlah aset sekarang TIDAK diubah (itu diatur di halaman Aset);
// transaksi sebelum anchor saldo juga tidak mengubah saldo akun, hanya tercatat di riwayat.
async function jadikanPembelianAset(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const asset_id = String(formData.get("asset_id") ?? "");
  const qty = Number(String(formData.get("asset_qty") ?? "").replace(",", "."));
  if (!asset_id || !(qty > 0)) redirect("/inbox?e=" + encodeURIComponent("Pilih aset dan isi jumlah yang dibeli (mis. gram)."));
  await sb.from("transactions")
    .update({ direction: "transfer", counter_account_id: null, category_id: null, suggested_category_id: null, fund_source_id: null, asset_id, asset_action: "beli", asset_quantity: qty })
    .eq("id", id);
  revalidatePath("/", "layout");
}

// Uang masuk yang sebenarnya kiriman dari rekening sendiri: jadi transfer, bukan pemasukan.
async function jadikanTransferMasuk(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const dari = String(formData.get("dari_account_id"));
  const { data: t } = await sb.from("transactions").select("amount,occurred_at,account_id").eq("id", id).single();
  if (!t || !dari || dari === t.account_id) return;
  await sb.from("transactions")
    .update({ direction: "transfer", account_id: dari, counter_account_id: t.account_id, income_type: null, category_id: null, suggested_category_id: null })
    .eq("id", id);
  const ms = new Date(t.occurred_at).getTime();
  const { data: sisi } = await sb.from("transactions").select("id")
    .eq("direction", "keluar").eq("account_id", dari).eq("amount", t.amount).eq("status", "pending")
    .is("duplicate_state", null)
    .gte("occurred_at", new Date(ms - 2 * 86_400_000).toISOString())
    .lte("occurred_at", new Date(ms + 2 * 86_400_000).toISOString()).limit(1);
  if (sisi?.length) await sb.from("transactions").update({ duplicate_of: id, duplicate_state: "kandidat" }).eq("id", sisi[0].id);
  revalidatePath("/", "layout");
}

const SUMBER: Record<string, string> = {
  email: "dari email", pdf: "dari PDF", manual: "input manual", resi: "dari resi",
};
const jam = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(":", ".");

export default async function Inbox({ searchParams }: { searchParams: Promise<{ sync?: string; akun?: string; e?: string }> }) {
  const { sync, akun: filter, e: galat } = await searchParams;
  const sb = await supabaseServer();
  const [{ data: semua }, { data: cats }, { data: accs }, { data: conn }, { data: sumberDana }, tripOpsi] = await Promise.all([
    sb.from("transactions").select("*").eq("status", "pending").order("occurred_at", { ascending: false }),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("accounts").select("id,name").order("sort"),
    sb.from("gmail_connections").select("email,last_synced_at").maybeSingle(),
    sb.from("fund_sources").select("id,label,kind").neq("kind", "gaji").order("created_at", { ascending: false }),
    muatTripOpsi(sb),
  ]);
  const { data: asetList } = await sb.from("assets").select("id,name,unit").order("created_at");
  const asetMap = new Map((asetList ?? []).map((a) => [a.id, a]));
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const rows = (semua ?? []).filter((t) => !filter || akun.get(t.account_id) === filter || (t.counter_account_id && akun.get(t.counter_account_id) === filter));
  // pasangan duplikat, supaya jelas mirip dengan transaksi yang mana
  const dupIds = [...new Set(rows.filter((t) => t.duplicate_of).map((t) => t.duplicate_of as string))];
  const { data: dupRows } = dupIds.length
    ? await sb.from("transactions").select("id,merchant,direction,amount,account_id,counter_account_id,occurred_at,source,status").in("id", dupIds)
    : { data: [] };
  const dupMap = new Map((dupRows ?? []).map((d) => [d.id, d]));
  const arah = (t: { direction: string; account_id: string; counter_account_id: string | null; asset_id?: string | null }) =>
    t.direction === "transfer"
      ? `${akun.get(t.account_id)} → ${t.asset_id ? asetMap.get(t.asset_id)?.name ?? "aset" : t.counter_account_id ? akun.get(t.counter_account_id) : "akun tujuan belum dipilih"}`
      : `${t.direction === "masuk" ? "Masuk ke" : "Keluar dari"} ${akun.get(t.account_id)}`;
  const terakhir = conn?.last_synced_at
    ? new Date(conn.last_synced_at).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(":", ".")
    : null;

  return (
    <>
      <div className="head">
        <div>
          <h1>Inbox</h1>
          <div className="sub">{semua?.length ?? 0} Pending{terakhir && <> · diperbarui {terakhir}</>}</div>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
          <Link href="/riwayat" className="btn pill" style={{ height: 44, display: "inline-flex", alignItems: "center" }}>Riwayat</Link>
          {conn ? (
            <RefreshEmail aksi={segarkan} />
          ) : (
            <a className="btn pill" style={{ height: 44 }} href="/api/gmail/connect">Hubungkan Gmail</a>
          )}
        </div>
      </div>
      {conn && <div className="sub">Gmail {conn.email}</div>}
      {sync && <div className="note-warn">{sync}</div>}
      {galat && <div className="note-warn" role="alert">{galat}</div>}

      <div className="chips" role="group" aria-label="Filter akun">
        <a href="/inbox" className={`chip sm ${!filter ? "on" : ""}`}>Semua</a>
        {(accs ?? []).map((a) => (
          <a key={a.id} href={"/inbox?akun=" + encodeURIComponent(a.name)} className={`chip sm ${filter === a.name ? "on" : ""}`}>{a.name}</a>
        ))}
      </div>

      {rows.length === 0 && <div className="card sub">Semua sudah divalidasi.</div>}
      {rows.map((t) => {
        const dup = t.duplicate_state === "kandidat";
        const masuk = t.direction === "masuk";
        const keluar = t.direction === "keluar";
        const saran = t.category_id ?? t.suggested_category_id;
        const transfer = t.direction === "transfer";
        const pasangan = t.duplicate_of ? dupMap.get(t.duplicate_of) : undefined;
        return (
          <div className={`card ${dup ? "warn" : ""}`} key={t.id}>
            <div className="line">
              <span className="title">{transfer ? arah(t) : t.merchant ?? (masuk ? "Transfer masuk" : "Transaksi")}</span>
              <span className={`title ${masuk ? "in" : ""}`}>{masuk ? "+" : ""}{rp(t.amount)}</span>
            </div>
            <div className="sub">{tgl(t.occurred_at)} · {jam(t.occurred_at)} · {transfer ? (t.note ?? "Transfer antar akun") : akun.get(t.account_id)} · {SUMBER[t.source] ?? t.source}{t.source_ref ? ` (${t.source_ref})` : ""}</div>
            {dup && (
              <div className="note-warn">
                <b>Kemungkinan duplikat.</b> Nominal dan akun cocok dengan transaksi lain yang sudah ada.
                {pasangan && <> Mirip dengan: {arah(pasangan)} · {tgl(pasangan.occurred_at)} · {SUMBER[pasangan.source] ?? pasangan.source}{pasangan.status === "validated" ? " (sudah divalidasi)" : ""}.</>} Cek dulu sebelum validasi.
              </div>
            )}

            {dup ? (
              <div className="actions">
                <Link href={`/duplikat/${t.id}`} className="btn">Cek duplikat</Link>
                <span className="sub" style={{ fontSize: 10 }}>Validasi dikunci sampai dicek</span>
              </div>
            ) : (
              <form>
                <input type="hidden" name="id" value={t.id} />
                {masuk ? (
                  <div className="saran">
                    <span className="muted">Jenis pemasukan:</span>
                    <select name="income_type" required defaultValue={t.income_type ?? ""} className="fselect" style={{ width: "auto", flex: 1 }}>
                      <option value="" disabled>Belum ditentukan</option>
                      {JENIS_PEMASUKAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                    <DariAnggota trips={tripOpsi} defaultValue={t.trip_member_id} />
                  </div>
                ) : keluar ? (
                  <div className="saran">
                    <KategoriKeluar cats={cats ?? []} defaultValue={saran ?? ""} label={saran ? "Saran:" : "Kategori:"}>
                      <TripSelect trips={tripOpsi} trip_id={t.trip_id} trip_item_id={t.trip_item_id} />
                      <BagiSelect trips={tripOpsi} defaultValue={bagiAwal(tripOpsi, t)} />
                      {(sumberDana ?? []).length > 0 && (
                        <select name="fund_source_id" defaultValue={t.fund_source_id ?? ""} aria-label="Sumber dana" className="fselect" style={{ width: "auto" }}>
                          <option value="">Dari gaji</option>
                          {(sumberDana ?? []).map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                        </select>
                      )}
                    </KategoriKeluar>
                  </div>
                ) : (
                  <div className="saran"><span className="muted">Jenis:</span><span className="tag">Transfer antar akun</span>{t.asset_id ? (
                    <span className="muted">pembelian aset · {Number(t.asset_quantity)} {asetMap.get(t.asset_id)?.unit}. Transaksi lama tidak mengubah saldo/jumlah aset sekarang.</span>
                  ) : (
                    <span className="muted">bukan pengeluaran · saldo {akun.get(t.account_id)} berkurang, {t.counter_account_id ? akun.get(t.counter_account_id) : "tujuan"} bertambah</span>
                  )}</div>
                )}
                {!transfer && (
                  <details className="catatan">
                    <summary aria-label="Catatan" title="Catatan">✎{t.note ? " •" : ""}</summary>
                    <textarea name="note" rows={2} defaultValue={t.note ?? ""} placeholder="Catatan singkat untuk transaksi ini…" className="fselect" style={{ width: "100%", height: "auto", padding: 8 }} />
                  </details>
                )}
                <div className="actions">
                  <button className="btn" formAction={validasi}>Validasi</button>
                  <Link href={`/transaksi/${t.id}`} className="btn outline">Edit</Link>
                  <button className="btn link push" formAction={tolak} formNoValidate>Tolak</button>
                </div>
              </form>
            )}

            {!dup && !transfer && (
              <details className="opsi">
                <summary>{masuk ? "Bukan pemasukan? ▾" : "Transfer / pembelian aset ▾"}</summary>
            {!dup && masuk && (
              <form action={jadikanTransferMasuk} className="actions" style={{ marginTop: 2 }}>
                <input type="hidden" name="id" value={t.id} />
                <select name="dari_account_id" required defaultValue="" aria-label="Akun asal" className="fselect">
                  <option value="" disabled>Ini kiriman dari rekening…</option>
                  {(accs ?? []).filter((a) => a.id !== t.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <button className="btn pill" style={{ height: 40, whiteSpace: "nowrap" }}>Jadikan transfer</button>
              </form>
            )}
            {!dup && keluar && (
              <form action={jadikanTransfer} className="actions" style={{ marginTop: 2 }}>
                <input type="hidden" name="id" value={t.id} />
                <select name="counter_account_id" required defaultValue="" aria-label="Akun tujuan" className="fselect">
                  <option value="" disabled>Ini transfer ke akun…</option>
                  {(accs ?? []).filter((a) => a.id !== t.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <button className="btn pill" style={{ height: 40, whiteSpace: "nowrap" }}>Jadikan transfer</button>
              </form>
            )}
            {!dup && keluar && (asetList ?? []).length > 0 && (
              <form action={jadikanPembelianAset} className="actions" style={{ marginTop: 2 }}>
                <input type="hidden" name="id" value={t.id} />
                <select name="asset_id" required defaultValue="" aria-label="Aset yang dibeli" className="fselect">
                  <option value="" disabled>Ini pembelian aset…</option>
                  {(asetList ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <input name="asset_qty" inputMode="decimal" placeholder="Jumlah (gram/koin)" required className="fselect" style={{ width: 120 }} />
                <button className="btn pill" style={{ height: 40, whiteSpace: "nowrap" }}>Jadikan aset</button>
              </form>
            )}
              </details>
            )}
          </div>
        );
      })}
      <div className="foot">Hanya transaksi yang sudah divalidasi masuk ke dashboard.</div>
    </>
  );
}
