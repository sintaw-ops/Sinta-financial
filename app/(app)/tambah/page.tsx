import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN } from "@/lib/format";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect("/login");

  const jenisForm = String(formData.get("direction"));
  const asetId = (formData.get("asset_id") as string) || null;
  const asetQty = Number(String(formData.get("asset_qty") ?? "").replace(",", "."));
  const beliAset = jenisForm === "keluar" && !!asetId;
  const direction = beliAset ? "transfer" : jenisForm;
  const tanggal = String(formData.get("tanggal"));
  const sumber = (formData.get("fund_source_id") as string) || null;
  const langsung = String(formData.get("mode")) === "validasi"; // input manual boleh langsung divalidasi
  const jenis = direction === "masuk" ? ((formData.get("income_type") as string) || null) : null;
  const kategori = direction === "keluar" ? ((formData.get("category_id") as string) || null) : null;
  const balik = (jenisForm === "masuk" ? "/tambah?jenis=masuk&e=" : jenisForm === "transfer" ? "/tambah?jenis=transfer&e=" : "/tambah?e=");

  const amount = Number(String(formData.get("amount")).replace(/\D/g, ""));
  if (!amount) redirect(balik + encodeURIComponent("Isi nominal dulu."));
  if (langsung && direction === "masuk" && !jenis) redirect(balik + encodeURIComponent("Pilih jenis pemasukan untuk langsung validasi."));
  if (langsung && direction === "keluar" && !kategori) redirect(balik + encodeURIComponent("Pilih kategori untuk langsung validasi."));
  if (beliAset && !(asetQty > 0)) redirect(balik + encodeURIComponent("Isi jumlah aset yang dibeli."));

  const dari = String(formData.get("account_id") ?? "");
  const ke = (formData.get("counter_account_id") as string) || null;
  if (!dari) redirect(balik + encodeURIComponent("Pilih akun."));
  if (jenisForm === "transfer") {
    if (!ke) redirect(balik + encodeURIComponent("Pilih akun tujuan."));
    if (ke === dari) redirect(balik + encodeURIComponent("Akun asal dan tujuan tidak boleh sama."));
  }

  const { error } = await sb.from("transactions").insert({
    user_id: u.user.id,
    account_id: dari,
    direction,
    amount,
    occurred_at: new Date(tanggal + "T12:00:00+07:00").toISOString(),
    merchant: (formData.get("note") as string) || null,
    category_id: kategori,
    income_type: jenis,
    counter_account_id: jenisForm === "transfer" ? ke : null,
    fund_source_id: direction === "keluar" ? sumber : null,
    status: langsung ? "validated" : "pending",
    validated_at: langsung ? new Date().toISOString() : null,
    source: "manual",
    ...(beliAset ? { asset_id: asetId, asset_action: "beli", asset_quantity: asetQty, fund_source_id: null } : {}),
  });
  if (error) redirect(balik + encodeURIComponent(error.message));
  redirect(langsung ? "/" : "/inbox");
}

export default async function Tambah({ searchParams }: { searchParams: Promise<{ e?: string; jenis?: string }> }) {
  const { e, jenis } = await searchParams;
    const sb = await supabaseServer();
  const [{ data: accs }, { data: cats }, { data: sumber }, { data: aset }] = await Promise.all([
    sb.from("accounts").select("id,name").order("sort"),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("fund_sources").select("id,label,kind").neq("kind", "gaji"),
    sb.from("assets").select("id,name,unit").order("created_at"),
  ]);
  const hariIni = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });

  const jenisHal = jenis === "masuk" ? "masuk" : jenis === "transfer" ? "transfer" : "keluar";
  const pilihAkun = (nama: string, kosong?: string, def?: string) => (
    <select name={nama} required defaultValue={def ?? ""} className="fselect" style={{ width: "100%" }}>
      <option value="" disabled>{kosong ?? "Pilih akun…"}</option>
      {(accs ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
    </select>
  );

  return (
    <>
      <h1>Tambah</h1>
      <div className="chips">
        <a href="/tambah" className="chip sm on">Ketik</a>
        <a href="/impor" className="chip sm">Impor PDF</a>
      </div>
      <div className="seg">
        <a href="/tambah" className={jenisHal === "keluar" ? "on" : ""}>Pengeluaran</a>
        <a href="/tambah?jenis=masuk" className={jenisHal === "masuk" ? "on" : ""}>Pemasukan</a>
        <a href="/tambah?jenis=transfer" className={jenisHal === "transfer" ? "on" : ""}>Antar rekening</a>
      </div>

      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <input type="hidden" name="direction" value={jenisHal} />

        <label className="nominal">Nominal (Rp)
          <input name="amount" type="text" inputMode="numeric" placeholder="0" required autoComplete="off" />
        </label>

        {jenisHal === "masuk" && (
          <label className="fgroup"><span className="flabel">Jenis pemasukan</span>
            <select name="income_type" required defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="" disabled>Pilih jenis…</option>
              {JENIS_PEMASUKAN.filter(([v]) => v !== "transfer_antar_akun").map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select></label>
        )}
        {jenisHal === "keluar" && (
          <label className="fgroup"><span className="flabel">Kategori</span>
            <select name="category_id" required defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="" disabled>Pilih kategori…</option>
              {(cats ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select></label>
        )}

        {jenisHal === "transfer" ? (
          <>
            <label className="fgroup"><span className="flabel">Dari rekening</span>{pilihAkun("account_id", "Pilih rekening asal…")}</label>
            <label className="fgroup"><span className="flabel">Ke rekening</span>{pilihAkun("counter_account_id", "Pilih rekening tujuan…")}</label>
            <div className="sub" style={{ fontSize: 10 }}>Bukan pengeluaran dan bukan pemasukan: saldo asal berkurang, saldo tujuan bertambah. Cocok juga untuk bayar tagihan kartu kredit atau menabung ke SeaBank.</div>
          </>
        ) : (
          <label className="fgroup"><span className="flabel">{jenisHal === "masuk" ? "Masuk ke akun" : "Dari akun"}</span>{pilihAkun("account_id")}</label>
        )}

        <div className="fgrid stack">
          <label>Tanggal<input name="tanggal" type="date" defaultValue={hariIni} required /></label>
          <label>Catatan<input name="note" type="text" placeholder={jenisHal === "masuk" ? "Dari siapa" : jenisHal === "transfer" ? "Opsional" : "Mis. Makan siang"} /></label>
        </div>

        {jenisHal === "keluar" && (
          <details className="opsi">
            <summary>Sumber dana ▾</summary>
            <select name="fund_source_id" defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="">Gaji (bawaan)</option>
              {(sumber ?? []).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
            <div className="sub" style={{ fontSize: 10 }}>Selain Gaji, pengeluaran tidak mengurangi budget bulanan.</div>
          </details>
        )}

        {jenisHal === "keluar" && (aset ?? []).length > 0 && (
          <details className="opsi">
            <summary>Ini pembelian aset ▾</summary>
            <select name="asset_id" defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="">Bukan pembelian aset</option>
              {(aset ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
            <input name="asset_qty" type="text" inputMode="decimal" placeholder="Jumlah dibeli, mis. 2,5" autoComplete="off" className="fselect" style={{ width: "100%", marginTop: 6 }} />
            <div className="sub" style={{ fontSize: 10 }}>Dicatat sebagai transfer ke aset, bukan pengeluaran. Jumlah aset sekarang diatur di halaman Aset.</div>
          </details>
        )}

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
