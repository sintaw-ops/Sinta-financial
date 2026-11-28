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

export default async function Inbox({ searchParams }: { searchParams: Promise<{ sync?: string }> }) {
  const { sync } = await searchParams;
  const sb = await supabaseServer();
  const [{ data: rows }, { data: cats }, { data: accs }, { data: conn }] = await Promise.all([
    sb.from("transactions").select("*").eq("status", "pending").order("occurred_at", { ascending: false }),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("accounts").select("id,name"),
    sb.from("gmail_connections").select("email,last_synced_at").maybeSingle(),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));

  return (
    <>
      <h1>Inbox · {rows?.length ?? 0} Pending</h1>
      <div className="card">
        {conn ? (
          <form action={segarkan} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <span className="muted">
              Gmail {conn.email}
              {conn.last_synced_at && <> · terakhir {new Date(conn.last_synced_at).toLocaleString("id-ID", { dateStyle: "short", timeStyle: "short", timeZone: "Asia/Jakarta" })}</>}
            </span>
            <button className="btn">Segarkan</button>
          </form>
        ) : (
          <a className="btn" style={{ display: "block", textAlign: "center" }} href="/api/gmail/connect">Hubungkan Gmail</a>
        )}
        {sync && <p className="muted" style={{ margin: "10px 0 0" }}>{sync}</p>}
      </div>
      {(rows ?? []).length === 0 && <div className="card muted">Semua sudah divalidasi.</div>}
      {(rows ?? []).map((t) => {
        const dup = t.duplicate_state === "kandidat";
        const masuk = t.direction === "masuk";
        return (
          <div className="card" key={t.id}>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <b>{t.merchant ?? (masuk ? "Transfer masuk" : "Transaksi")}</b>
              <b style={{ color: masuk ? "var(--teal)" : "var(--ink)" }}>
                {masuk ? "+" : "−"}{rp(t.amount)}
              </b>
            </div>
            <div className="muted">{akun.get(t.account_id)} · {tgl(t.occurred_at)} · {t.source}</div>
            {dup && (
              <p className="badge" style={{ display: "inline-block", marginTop: 8 }}>
                Kemungkinan duplikat. Cek dulu sebelum validasi.
              </p>
            )}
            {dup ? (
              <form style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input type="hidden" name="id" value={t.id} />
                <button className="btn red" formAction={gabung}>Ini duplikat (tolak)</button>
                <button className="btn ghost" formAction={bukanDuplikat}>Bukan duplikat</button>
              </form>
            ) : (
              <form style={{ marginTop: 10 }}>
                <input type="hidden" name="id" value={t.id} />
                {masuk ? (
                  <label className="field">
                    <span>Jenis pemasukan</span>
                    <select name="income_type" required defaultValue={t.income_type ?? ""}>
                      <option value="" disabled>Pilih jenis…</option>
                      {JENIS_PEMASUKAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                    </select>
                  </label>
                ) : t.direction === "keluar" ? (
                  <label className="field">
                    <span>Kategori</span>
                    <select name="category_id" required defaultValue={t.category_id ?? t.suggested_category_id ?? ""}>
                      <option value="" disabled>Pilih kategori…</option>
                      {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                    </select>
                  </label>
                ) : null}
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn" formAction={validasi}>Validasi</button>
                  <button className="btn red" formAction={tolak}>Tolak</button>
                </div>
              </form>
            )}
            {!dup && t.direction === "keluar" && (
              <form action={jadikanTransfer} style={{ display: "flex", gap: 8, marginTop: 10 }}>
                <input type="hidden" name="id" value={t.id} />
                <select name="counter_account_id" required defaultValue="" aria-label="Akun tujuan">
                  <option value="" disabled>Ini transfer ke akun…</option>
                  {(accs ?? []).filter((a) => a.id !== t.account_id).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <button className="btn ghost">Jadikan transfer</button>
              </form>
            )}
          </div>
        );
      })}
    </>
  );
}
