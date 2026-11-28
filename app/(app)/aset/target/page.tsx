import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { KIND } from "@/lib/aset";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect("/login");
  const t: Record<string, number> = {};
  let jumlah = 0;
  for (const k of Object.keys(KIND)) { const v = Math.max(0, Math.round(Number(String(formData.get(k) ?? "0").replace(",", ".")) || 0)); t[k] = v; jumlah += v; }
  if (jumlah !== 100 && jumlah !== 0) redirect("/aset/target?e=" + encodeURIComponent(`Total harus 100% (sekarang ${jumlah}%).`));
  const { data: ada } = await sb.from("app_settings").select("user_id").maybeSingle();
  const r = ada ? await sb.from("app_settings").update({ target_allocation: t }).eq("user_id", u.user.id) : await sb.from("app_settings").insert({ user_id: u.user.id, target_allocation: t });
  if (r.error) redirect("/aset/target?e=" + encodeURIComponent(r.error.message));
  revalidatePath("/", "layout");
  redirect("/aset/insight");
}

export default async function Target({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const sb = await supabaseServer();
  const { data: st } = await sb.from("app_settings").select("target_allocation").maybeSingle();
  const t = (st?.target_allocation ?? {}) as Record<string, number>;
  return (
    <>
      <div className="head"><div><h1>Target komposisi</h1><div className="sub">Porsi tiap jenis aset dari total aset</div></div><Link href="/aset/insight" className="btn link">Batal</Link></div>
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <div className="card" style={{ padding: "12px 16px 8px" }}>
          {Object.entries(KIND).map(([k, l]) => (
            <label key={k} className="trow" style={{ gap: 10 }}>
              <span style={{ fontSize: 12 }}>{l}</span>
              <span><input name={k} type="text" inputMode="numeric" defaultValue={t[k] ?? 0} style={{ width: 70, textAlign: "right" }} /> %</span>
            </label>
          ))}
        </div>
        {e && <p className="err">{e}</p>}
        <button className="btn block">Simpan target</button>
        <div className="foot">Total harus 100%. Isi 0 semua untuk mengosongkan. Target ini hanya pembanding di Evaluasi dan Insight, bukan saran investasi.</div>
      </form>
    </>
  );
}
