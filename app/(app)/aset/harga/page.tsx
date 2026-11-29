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

async function otomatis() {
  "use server";
  const sb = await supabaseServer();
  const { data: aset } = await sb.from("assets").select("id,name,kind,current_price").eq("kind", "crypto");
  if (!aset?.length) redirect("/aset/harga?m=" + encodeURIComponent("Belum ada aset crypto."));
  const get = async (u: string) => { const r = await fetch(u, { signal: AbortSignal.timeout(8000), cache: "no-store", headers: { accept: "application/json" } }); if (!r.ok) throw new Error("CoinGecko " + r.status); return r.json(); };
  let ok = 0; const gagal: string[] = [];
  for (const a of aset) {
    try {
      const nama = a.name.replace(/\(.*?\)/g, "").trim();
      const cari = await get("https://api.coingecko.com/api/v3/search?query=" + encodeURIComponent(nama));
      const koin = (cari.coins ?? []).find((c: { name: string; symbol: string }) => [c.name, c.symbol].some((x) => x.toLowerCase() === nama.toLowerCase())) ?? cari.coins?.[0];
      if (!koin) { gagal.push(a.name); continue; }
      const h = await get(`https://api.coingecko.com/api/v3/simple/price?ids=${koin.id}&vs_currencies=idr`);
      const harga = Number(h[koin.id]?.idr);
      if (!harga) { gagal.push(a.name); continue; }
      const sumber = `CoinGecko (${koin.name})`;
      await sb.from("assets").update({ current_price: harga, price_source: sumber, price_updated_at: new Date().toISOString() }).eq("id", a.id);
      await sb.from("asset_price_history").insert({ asset_id: a.id, price: harga, source: sumber });
      ok++;
    } catch { gagal.push(a.name); }
  }
  revalidatePath("/", "layout");
  redirect("/aset/harga?m=" + encodeURIComponent(`${ok} harga crypto diperbarui.${gagal.length ? " Gagal: " + gagal.join(", ") + ". Isi manual di bawah." : ""}`));
}

export default async function Harga({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  const sb = await supabaseServer();
  const { data } = await sb.from("assets").select("*").order("created_at");
  const aset = (data ?? []) as Aset[];
  return (
    <>
      <div className="head"><div><h1>Perbarui harga</h1><div className="sub">Isi harga terbaru per satuan; yang dikosongkan tidak berubah</div></div><Link href="/aset" className="btn link">Batal</Link></div>
      {m && <div className="note-warn">{m}</div>}
      {aset.some((a) => a.kind === "crypto") && (
        <form action={otomatis}><button className="btn block outline">Ambil harga crypto otomatis (CoinGecko)</button></form>
      )}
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
          <div className="foot">Otomatis hanya untuk crypto (CoinGecko, dicocokkan dari nama aset). Emas dan saham tetap diisi manual karena tidak ada sumber gratis yang andal.</div>
        </form>
      )}
    </>
  );
}
