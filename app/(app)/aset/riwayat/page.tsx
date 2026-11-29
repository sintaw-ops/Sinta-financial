import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

export default async function Riwayat() {
  const sb = await supabaseServer();
  const [{ data: ds }, { data: assets }, { data: accs }, { data: fs }, { data: tx }] = await Promise.all([
    sb.from("asset_disposals").select("*").order("disposed_on", { ascending: false }),
    sb.from("assets").select("id,name,unit"),
    sb.from("accounts").select("id,name"),
    sb.from("fund_sources").select("id,disposal_id").not("disposal_id", "is", null),
    sb.from("transactions").select("id,amount,merchant,occurred_at,fund_source_id,category_id,categories(name)").eq("status", "validated").eq("direction", "keluar").not("fund_source_id", "is", null),
  ]);
  const aset = new Map((assets ?? []).map((a) => [a.id, a]));
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const fsBy = new Map((fs ?? []).map((f) => [f.disposal_id, f.id]));
  const list = ds ?? [];
  const totalCair = list.reduce((a, d) => a + Number(d.quantity) * Number(d.sale_price) - Number(d.fees), 0);
  const totalUntung = list.reduce((a, d) => a + Number(d.realized_gain ?? 0), 0);

  return (
    <>
      <div className="head"><div><h1>Riwayat pencairan</h1><div className="sub">Ke mana uang dari aset yang dicairkan pergi</div></div><Link href="/aset" className="btn link">Kembali</Link></div>
      <div className="hero"><div className="pair">
        <div className="box"><small>Total dicairkan</small><b>{rp(totalCair)}</b></div>
        <div className="box"><small>Untung terealisasi</small><b>{totalUntung >= 0 ? "+" : "−"}{rp(Math.abs(totalUntung))}</b></div>
      </div></div>
      {list.length === 0 && <div className="card sub">Belum ada pencairan.</div>}
      {list.map((d) => {
        const diterima = Number(d.quantity) * Number(d.sale_price) - Number(d.fees);
        const pakai = (tx ?? []).filter((t) => t.fund_source_id === fsBy.get(d.id));
        const dipakai = pakai.reduce((a, t) => a + Number(t.amount), 0);
        const belum = Math.max(0, diterima - dipakai);
        const a = aset.get(d.asset_id);
        return (
          <div className="card" key={d.id}>
            <div className="line"><span className="title">{a?.name ?? "Aset"} · {Number(d.quantity).toLocaleString("id-ID")} {a?.unit}</span></div>
            <div className="sub">{tgl(d.disposed_on)} · masuk ke {d.proceeds_account_id ? akun.get(d.proceeds_account_id) : "-"}{d.purpose ? ` · ${d.purpose}` : ""}</div>
            <div className="sub">Diterima {rp(diterima)} · modal {rp(d.cost_basis)} · {Number(d.realized_gain) >= 0 ? "+" : "−"}{rp(Math.abs(Number(d.realized_gain)))}</div>
            <div className="bar"><i style={{ width: Math.min(100, diterima ? (dipakai / diterima) * 100 : 0) + "%" }} /></div>
            <div className="line"><span className="tag">Dipakai {rp(dipakai)}</span><span className="tag warn">Belum dialokasikan {rp(belum)}</span></div>
            {pakai.map((t) => (
              <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
                <div><div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Pengeluaran"}</div><div className="sub" style={{ fontSize: 10 }}>{(t.categories as unknown as { name: string } | null)?.name ?? "Tanpa kategori"} · {tgl(t.occurred_at)}</div></div>
                <b style={{ fontSize: 12 }}>{rp(t.amount)}</b>
              </Link>
            ))}
          </div>
        );
      })}
      <div className="foot">Pengeluaran dari pencairan tidak mengurangi budget bulanan dan tidak masuk cashflow gaji.</div>
    </>
  );
}
