import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { saldoAkun } from "@/lib/aset";
import { rp } from "@/lib/format";

const angka = (v: FormDataEntryValue | null) => {
  const t = String(v ?? "").trim();
  if (!t) return null;
  const neg = /^-|^\(/.test(t);
  const n = Number(t.replace(/[^\d,]/g, "").replace(",", "."));
  return Number.isFinite(n) ? (neg ? -n : n) : null;
};

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const mode = String(formData.get("mode"));
  const { accs, saldo } = await saldoAkun(sb);
  for (const a of accs) {
    const v = angka(formData.get("s_" + a.id));
    if (v === null) continue;
    const efek = (saldo.get(a.id) ?? 0) - Number(a.opening_balance); // pengaruh transaksi tervalidasi
    const awal = mode === "sekarang" ? v - efek : v;
    const { error } = await sb.from("accounts").update({ opening_balance: awal }).eq("id", a.id);
    if (error) redirect("/aset/saldo?e=" + encodeURIComponent(`${a.name}: ${error.message}`));
  }
  revalidatePath("/", "layout");
  redirect("/aset");
}

export default async function Saldo({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const sb = await supabaseServer();
  const { accs, saldo } = await saldoAkun(sb);
  return (
    <>
      <div className="head"><div><h1>Saldo rekening</h1><div className="sub">Supaya kas di aplikasi sama dengan bank</div></div><Link href="/aset" className="btn link">Batal</Link></div>
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <div className="fgroup"><div className="flabel">Angka yang kamu isi adalah</div>
          <div className="chips">
            <label className="chip"><input type="radio" name="mode" value="sekarang" defaultChecked /><span>Saldo bank hari ini</span></label>
            <label className="chip"><input type="radio" name="mode" value="awal" /><span>Saldo awal (sebelum transaksi di aplikasi)</span></label>
          </div>
          <div className="sub" style={{ fontSize: 10 }}>Pilihan pertama paling mudah: aplikasi menghitung sendiri saldo awalnya dari transaksi tervalidasi. Pilih kedua kalau mau memulai dari saldo awal 25 Sep sebelum impor PDF.</div>
        </div>
        <div className="card" style={{ padding: "12px 16px 8px" }}>
          {accs.map((a) => (
            <label key={a.id} className="trow" style={{ gap: 10 }}>
              <span style={{ fontSize: 12, flex: 1 }}>{a.name}<span className="sub" style={{ display: "block", fontSize: 10 }}>di aplikasi sekarang {rp(saldo.get(a.id) ?? 0)}{a.kind === "kartu_kredit" ? " · isi minus untuk tagihan berjalan" : ""}</span></span>
              <input name={"s_" + a.id} type="text" inputMode="text" placeholder="Rp" style={{ width: 140, textAlign: "right" }} autoComplete="off" />
            </label>
          ))}
        </div>
        {e && <p className="err">{e}</p>}
        <button className="btn block">Simpan saldo</button>
        <div className="foot">Kosongkan akun yang tidak mau diubah. Transaksi tidak berubah, hanya titik awal saldonya.</div>
      </form>
    </>
  );
}
