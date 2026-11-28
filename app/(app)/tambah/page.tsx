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
  const langsung = String(formData.get("mode")) === "validasi"; // input manual boleh langsung divalidasi
  const jenis = direction === "masuk" ? ((formData.get("income_type") as string) || null) : null;
  const kategori = direction === "keluar" ? ((formData.get("category_id") as string) || null) : null;
  const balik = direction === "masuk" ? "/tambah?jenis=masuk&e=" : "/tambah?e=";

  const amount = Number(String(formData.get("amount")).replace(/\D/g, ""));
  if (!amount) redirect(balik + encodeURIComponent("Isi nominal dulu."));
  if (langsung && direction === "masuk" && !jenis) redirect(balik + encodeURIComponent("Pilih jenis pemasukan untuk langsung validasi."));
  if (langsung && direction === "keluar" && !kategori) redirect(balik + encodeURIComponent("Pilih kategori untuk langsung validasi."));

  const { error } = await sb.from("transactions").insert({
    user_id: u.user.id,
    account_id: String(formData.get("account_id")),
    direction,
    amount,
    occurred_at: new Date(tanggal + "T12:00:00+07:00").toISOString(),
    merchant: (formData.get("note") as string) || null,
    category_id: kategori,
    income_type: jenis,
    fund_source_id: direction === "keluar" ? sumber : null,
    status: langsung ? "validated" : "pending",
    validated_at: langsung ? new Date().toISOString() : null,
    source: "manual",
  });
  if (error) redirect(balik + encodeURIComponent(error.message));
  redirect(langsung ? "/" : "/inbox");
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
      <h1>Tambah</h1>
      <div className="chips">
        <a href="/tambah" className="chip sm on">Ketik</a>
        <a href="/impor" className="chip sm">Impor PDF</a>
      </div>
      <div className="seg">
        <a href="/tambah" className={!masuk ? "on" : ""}>Pengeluaran</a>
        <a href="/tambah?jenis=masuk" className={masuk ? "on" : ""}>Pemasukan</a>
      </div>

      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <input type="hidden" name="direction" value={masuk ? "masuk" : "keluar"} />

        <label className="nominal">Nominal (Rp)
          <input name="amount" type="text" inputMode="numeric" placeholder="0" required autoComplete="off" />
        </label>

        {masuk ? (
          <div className="fgroup">
            <div className="flabel">Jenis pemasukan</div>
            <div className="chips">
              {JENIS_PEMASUKAN.map(([v, l], i) => (
                <label className="chip" key={v}><input type="radio" name="income_type" value={v} defaultChecked={i === 0} /><span>{l}</span></label>
              ))}
            </div>
          </div>
        ) : (
          <div className="fgroup">
            <div className="flabel">Kategori</div>
            <div className="chips">
              {(cats ?? []).map((c, i) => (
                <label className="chip" key={c.id}><input type="radio" name="category_id" value={c.id} required defaultChecked={i === 0} /><span>{c.name}</span></label>
              ))}
            </div>
          </div>
        )}

        <div className="fgroup">
          <div className="flabel">Akun</div>
          <div className="chips">
            {(accs ?? []).map((a, i) => (
              <label className="chip" key={a.id}><input type="radio" name="account_id" value={a.id} required defaultChecked={i === 0} /><span>{a.name}</span></label>
            ))}
          </div>
        </div>

        {!masuk && (
          <div className="fgroup">
            <div className="flabel">Sumber dana</div>
            <div className="chips">
              <label className="chip sm"><input type="radio" name="fund_source_id" value="" defaultChecked /><span>Gaji (bawaan)</span></label>
              {(sumber ?? []).map((s) => (
                <label className="chip sm" key={s.id}><input type="radio" name="fund_source_id" value={s.id} /><span>{s.label}</span></label>
              ))}
            </div>
            <div className="sub" style={{ fontSize: 10 }}>Selain Gaji, pengeluaran tidak mengurangi budget bulanan dan tercatat sebagai pemakaian dana itu.</div>
          </div>
        )}

        <div className="fgrid">
          <label>Tanggal<input name="tanggal" type="date" defaultValue={hariIni} required /></label>
          <label>Catatan<input name="note" type="text" placeholder={masuk ? "Dari siapa" : "Mis. Makan siang"} /></label>
        </div>

        {e && <p className="err">{e}</p>}
        <div className="fgroup" style={{ gap: 6, marginTop: 4 }}>
          <button className="btn block" name="mode" value="validasi">Simpan dan validasi</button>
          <button className="btn block outline" name="mode" value="inbox" formNoValidate>Simpan ke Inbox</button>
        </div>
        <div className="foot">Input manual boleh langsung divalidasi karena kamu sendiri yang mengetik.</div>
      </form>
    </>
  );
}
