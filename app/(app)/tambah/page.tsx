import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN } from "@/lib/format";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect("/login");

  const direction = String(formData.get("direction"));
  const tanggal = String(formData.get("tanggal"));
  const sumber = (formData.get("fund_source_id") as string) || null;

  const { error } = await sb.from("transactions").insert({
    user_id: u.user.id,
    account_id: String(formData.get("account_id")),
    direction,
    amount: Number(formData.get("amount")),
    occurred_at: new Date(tanggal + "T12:00:00+07:00").toISOString(),
    merchant: (formData.get("merchant") as string) || null,
    note: (formData.get("note") as string) || null,
    category_id: direction === "keluar" ? ((formData.get("category_id") as string) || null) : null,
    income_type: direction === "masuk" ? ((formData.get("income_type") as string) || null) : null,
    fund_source_id: direction === "keluar" ? sumber : null,
    status: "pending",
    source: "manual",
  });
  if (error) redirect("/tambah?e=" + encodeURIComponent(error.message));
  redirect("/inbox");
}

export default async function Tambah({ searchParams }: { searchParams: Promise<{ e?: string; jenis?: string }> }) {
  const { e, jenis } = await searchParams;
  const masuk = jenis === "masuk";
  const sb = await supabaseServer();
  const [{ data: accs }, { data: cats }, { data: sumber }] = await Promise.all([
    sb.from("accounts").select("id,name").order("sort"),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("fund_sources").select("id,label,kind").neq("kind", "gaji"),
  ]);
  const hariIni = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });

  return (
    <>
      <h1>Tambah transaksi</h1>
      <div className="seg">
        <a href="/tambah" className={!masuk ? "on" : ""}>Pengeluaran</a>
        <a href="/tambah?jenis=masuk" className={masuk ? "on" : ""}>Pemasukan</a>
      </div>
      <form action={simpan} className="card">
        <input type="hidden" name="direction" value={masuk ? "masuk" : "keluar"} />
        <label className="field"><span>Jumlah (Rp)</span>
          <input name="amount" type="number" inputMode="numeric" min="1" step="1" required />
        </label>
        <label className="field"><span>{masuk ? "Dari" : "Nama toko / keterangan"}</span>
          <input name="merchant" />
        </label>
        <label className="field"><span>Akun</span>
          <select name="account_id" required>
            {(accs ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select>
        </label>
        {masuk ? (
          <label className="field"><span>Jenis pemasukan</span>
            <select name="income_type" defaultValue="">
              <option value="">Pilih saat validasi</option>
              {JENIS_PEMASUKAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          </label>
        ) : (
          <>
            <label className="field"><span>Kategori</span>
              <select name="category_id" required>
                {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label className="field"><span>Sumber dana</span>
              <select name="fund_source_id" defaultValue="">
                <option value="">Gaji (budget bulanan)</option>
                {(sumber ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
              </select>
            </label>
          </>
        )}
        <label className="field"><span>Tanggal</span>
          <input name="tanggal" type="date" defaultValue={hariIni} required />
        </label>
        <label className="field"><span>Catatan</span><input name="note" /></label>
        {e && <p className="err">{e}</p>}
        <button className="btn" style={{ width: "100%" }}>Simpan ke Inbox</button>
      </form>
    </>
  );
}
