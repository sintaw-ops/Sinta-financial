import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN, rp, tgl } from "@/lib/format";
import { syncGmail } from "@/lib/gmail-sync";

async function segarkan() {
  "use server";
  const sb = await supabaseServer();
  let pesan: string;
  try {
    const r = await syncGmail(sb);
    pesan =
      r.dilewati ??
      `${r.baru} baru, ${r.sudahAda} sudah ada` +
        (r.kandidatDuplikat ? `, ${r.kandidatDuplikat} kemungkinan duplikat` : "") +
        (r.tidakDikenali.length ? `. ${r.tidakDikenali.length} email belum dikenali: ${[...new Set(r.tidakDikenali)].slice(0, 3).join("; ")}` : "");
  } catch (e) {
    pesan = "Gagal: " + (e instanceof Error ? e.message : "tidak diketahui");
  }
  revalidatePath("/", "layout");
  redirect("/inbox?sync=" + encodeURIComponent(pesan));
}

async function validasi(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const category_id = (formData.get("category_id") as string) || null;
  const income_type = (formData.get("income_type") as string) || null;
  const { error } = await sb
    .from("transactions")
    .update({ status: "validated", validated_at: new Date().toISOString(), category_id, income_type })
    .eq("id", id)
    .neq("duplicate_state", "kandidat"); // kandidat duplikat harus dicek dulu
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

async function tolak(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb.from("transactions").update({ status: "rejected" }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

async function bukanDuplikat(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb.from("transactions").update({ duplicate_state: "bukan_duplikat" }).eq("id", String(formData.get("id")));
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

async function gabung(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb
    .from("transactions")
    .update({ status: "rejected", duplicate_state: "digabung" })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

const SUMBER: Record<string, string> = {
  email: "dari email", pdf: "dari PDF", manual: "input manual", resi: "dari resi",
};
const jam = (iso: string) =>
  new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(":", ".");

export default async function Inbox({ searchParams }: { searchParams: Promise<{ sync?: string; akun?: string }> }) {
  const { sync, akun: filter } = await searchParams;
  const sb = await supabaseServer();
  const [{ data: semua }, { data: cats }, { data: accs }, { data: conn }] = await Promise.all([
    sb.from("transactions").select("*").eq("status", "pending").order("occurred_at", { ascending: false }),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("accounts").select("id,name").order("sort"),
    sb.from("gmail_connections").select("email,last_synced_at").maybeSingle(),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const rows = (semua ?? []).filter((t) => !filter || akun.get(t.account_id) === filter);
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
        {conn ? (
          <form action={segarkan}><button className="btn pill" style={{ height: 44 }}>Refresh email</button></form>
        ) : (
          <a className="btn pill" style={{ height: 44 }} href="/api/gmail/connect">Hubungkan Gmail</a>
        )}
      </div>
      {conn && <div className="sub">Gmail {conn.email}</div>}
      {sync && <div className="note-warn">{sync}</div>}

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
        return (
          <div className={`card ${dup ? "warn" : ""}`} key={t.id}>
            <div className="line">
              <span className="title">{t.merchant ?? (masuk ? "Transfer masuk" : t.direction === "transfer" ? "Transfer antar akun" : "Transaksi")}</span>
              <span className={`title ${masuk ? "in" : ""}`}>{masuk ? "+" : ""}{rp(t.amount)}</span>
            </div>
            <div className="sub">{tgl(t.occurred_at)} · {jam(t.occurred_at)} · {akun.get(t.account_id)} · {SUMBER[t.source] ?? t.source}</div>
            {dup && <div className="note-warn"><b>Kemungkinan duplikat.</b> Nominal dan akun cocok dengan transaksi lain yang sudah ada. Cek dulu sebelum validasi.</div>}

            {dup ? (
              <form className="actions">
                <input type="hidden" name="id" value={t.id} />
                <button className="btn outline" formAction={gabung}>Ini duplikat</button>
                <button className="btn" formAction={bukanDuplikat}>Bukan duplikat</button>
                <span className="sub push" style={{ fontSize: 10 }}>Validasi dikunci</span>
              </form>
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
                  </div>
                ) : keluar ? (
                  <div className="saran">
                    <span className="muted">{saran ? "Saran:" : "Kategori:"}</span>
                    <select name="category_id" required defaultValue={saran ?? ""} className="fselect" style={{ width: "auto", flex: 1 }}>
                      <option value="" disabled>Pilih kategori…</option>
                      {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </div>
                ) : (
                  <div className="saran"><span className="muted">Jenis:</span><span className="tag">Transfer antar akun</span><span className="muted">bukan pengeluaran</span></div>
                )}
                <div className="actions">
                  <button className="btn" formAction={validasi}>Validasi</button>
                  <button className="btn link push" formAction={tolak}>Tolak</button>
                </div>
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
          </div>
        );
      })}
      <div className="foot">Hanya transaksi yang sudah divalidasi masuk ke dashboard.</div>
    </>
  );
}
