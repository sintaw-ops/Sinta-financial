import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { rp } from "@/lib/format";
import { saldoAkun } from "@/lib/aset";
import { ringkas, wibTgl, type Periode } from "@/lib/periode";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  const bulan = Number(formData.get("bulan")) || 3;
  const nominal = Number(String(formData.get("nominal") ?? "").replace(/\D/g, "")) || null;
  await sb.from("app_settings").update({ emergency_target_months: bulan, emergency_target_amount: nominal }).eq("user_id", u.user!.id);
  const tandai = new Set(formData.getAll("akun").map(String));
  const { data: accs } = await sb.from("accounts").select("id");
  for (const a of accs ?? []) await sb.from("accounts").update({ is_emergency_fund: tandai.has(a.id) }).eq("id", a.id);
  revalidatePath("/", "layout");
  redirect("/aset");
}

export default async function Target() {
  const sb = await supabaseServer();
  const [{ accs, saldo }, { data: set }, { data: p }] = await Promise.all([
    saldoAkun(sb),
    sb.from("app_settings").select("*").maybeSingle(),
    sb.from("periods").select("*").lte("start_on", wibTgl(new Date())).gte("end_on", wibTgl(new Date())).maybeSingle(),
  ]);
  const pengeluaran = p ? (await ringkas(sb, p as Periode)).pengeluaran : 0;
  const bulan = Number(set?.emergency_target_months ?? 3);
  const terkumpul = accs.filter((a) => a.is_emergency_fund).reduce((s, a) => s + (saldo.get(a.id) ?? 0), 0);
  const target = set?.emergency_target_amount ? Number(set.emergency_target_amount) : bulan * pengeluaran;

  return (
    <>
      <div className="head"><h1>Target dana darurat</h1><Link href="/aset" className="btn link">Batal</Link></div>
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <div className="fgroup"><div className="flabel">Target</div>
          <div className="chips">{[3, 4, 6].map((b) => (
            <label className="chip" key={b}><input type="radio" name="bulan" value={b} defaultChecked={bulan === b} /><span>{b} bulan</span></label>
          ))}</div></div>
        <label className="fgroup"><span className="flabel">Atau isi nominal sendiri (Rp)</span><input name="nominal" type="text" inputMode="numeric" defaultValue={set?.emergency_target_amount ? Math.round(set.emergency_target_amount) : ""} /></label>
        <div className="sub" style={{ fontSize: 10 }}>{bulan} × {rp(pengeluaran)} (pengeluaran riil periode ini) = {rp(bulan * pengeluaran)}. Ikut menyesuaikan kalau pengeluaranmu berubah, kecuali kamu mengisi nominal sendiri.</div>
        <div className="fgroup"><div className="flabel">Saldo yang dihitung sebagai dana darurat</div>
          <div className="chips">{accs.filter((a) => a.kind !== "kartu_kredit").map((a) => (
            <label className="chip" key={a.id}><input type="checkbox" name="akun" value={a.id} defaultChecked={a.is_emergency_fund} /><span>{a.name} · {rp(saldo.get(a.id) ?? 0)}</span></label>
          ))}</div></div>
        <div className="card">
          <div className="line"><span className="sub">Terkumpul</span><b>{rp(terkumpul)}</b></div>
          <div className="line"><span className="sub">Sisa menuju target</span><b>{rp(Math.max(0, target - terkumpul))}</b></div>
        </div>
        <button className="btn block">Simpan target</button>
        <div className="foot">Hanya saldo rekening yang bisa ditandai; emas, saham, dan crypto tidak dihitung.</div>
      </form>
    </>
  );
}
