import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { KIND, qty, type Aset } from "@/lib/aset";

async function perbarui(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const sumber = String(formData.get("sumber") || "isi manual").trim();
  const { data: aset } = await sb.from("assets").select("id,current_price");
  for (const a of aset ?? []) {
    const raw = String(formData.get("h_" + a.id) ?? "").replace(/[^\d.]/g, "");
    const harga = Number(raw);
    if (!harga || harga === Number(a.current_price)) continue;
    await sb.from("assets").update({ current_price: harga, price_source: sumber, price_updated_at: new Date().toISOString() }).eq("id", a.id);
    await sb.from("asset_price_history").insert({ asset_id: a.id, price: harga, source: sumber });
  }
  revalidatePath("/", "layout");
  redirect("/aset");
}

export default async function Harga() {
  const sb = await supabaseServer();
  const { data } = await sb.from("assets").select("*").order("created_at");
  const aset = (data ?? []) as Aset[];
  return (
    <>
      <div className="head"><div><h1>Perbarui harga</h1><div className="sub">Isi harga terbaru per satuan; yang dikosongkan tidak berubah</div></div><Link href="/aset" className="btn link">Batal</Link></div>
      {aset.length === 0 ? <div className="card sub">Belum ada aset.</div> : (
        <form action={perbarui} className="fgroup" style={{ gap: 12 }}>
          {aset.map((a) => (
            <label key={a.id} className="card">
              <span className="title">{KIND[a.kind]} · {a.name}</span>
              <span className="sub">{qty(a.quantity)} {a.unit} · harga beli rata-rata Rp {Math.round(a.avg_buy_price).toLocaleString("id-ID")}{a.current_price ? ` · harga sekarang Rp ${Math.round(a.current_price).toLocaleString("id-ID")}` : ""}</span>
              <input name={"h_" + a.id} type="text" inputMode="numeric" placeholder="Harga baru per satuan" />
            </label>
          ))}
          <label className="fgroup"><span className="flabel">Sumber harga</span><input name="sumber" type="text" placeholder="Mis. Tring, Antam, Stockbit" /></label>
          <button className="btn block">Simpan harga</button>
          <div className="foot">Pembaruan harga otomatis dari internet belum tersedia, jadi harga diisi manual dan sumbernya dicatat.</div>
        </form>
      )}
    </>
  );
}
