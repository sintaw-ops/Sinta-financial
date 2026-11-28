import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN, rp, tgl } from "@/lib/format";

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

async function gabung(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb
    .from("transactions")
    .update({ status: "rejected", duplicate_state: "digabung" })
    .eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
}

export default async function Inbox() {
  const sb = await supabaseServer();
  const [{ data: rows }, { data: cats }, { data: accs }] = await Promise.all([
    sb.from("transactions").select("*").eq("status", "pending").order("occurred_at", { ascending: false }),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("accounts").select("id,name"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));

  return (
    <>
      <h1>Inbox · {rows?.length ?? 0} Pending</h1>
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
          </div>
        );
      })}
    </>
  );
}
