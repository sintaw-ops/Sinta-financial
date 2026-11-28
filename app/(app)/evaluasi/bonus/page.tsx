import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { wibTgl, type Periode } from "@/lib/periode";

export default async function EvalBonus({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p: pid } = await searchParams;
  const sb = await supabaseServer();
  const today = wibTgl(new Date());
  const { data: ps } = await sb.from("periods").select("*").order("start_on", { ascending: false });
  const daftar = (ps ?? []) as Periode[];
  const p = daftar.find((x) => x.id === pid) ?? daftar.find((x) => x.start_on <= today && x.end_on >= today) ?? daftar[0];
  if (!p) return <div className="card">Belum ada periode aktif.</div>;
  const awal = p.start_on + "T00:00:00+07:00", akhir = p.end_on + "T23:59:59+07:00";
  const [{ data: masuk }, { data: pakai }, { data: accs }] = await Promise.all([
    sb.from("transactions").select("id,amount,merchant,occurred_at,account_id").eq("status", "validated").eq("direction", "masuk").eq("income_type", "bonus").gte("occurred_at", awal).lte("occurred_at", akhir),
    sb.from("transactions").select("id,amount,merchant,occurred_at,account_id,categories(name),fund_sources!inner(kind)").eq("status", "validated").eq("direction", "keluar").eq("fund_sources.kind", "bonus").gte("occurred_at", awal).lte("occurred_at", akhir),
    sb.from("accounts").select("id,name"),
  ]);
  const [{ data: semuaMasuk }, { data: semuaPakai }] = await Promise.all([
    sb.from("transactions").select("amount").eq("status", "validated").eq("direction", "masuk").eq("income_type", "bonus"),
    sb.from("transactions").select("amount,fund_sources!inner(kind)").eq("status", "validated").eq("direction", "keluar").eq("fund_sources.kind", "bonus"),
  ]);
  const totalSemua = (semuaMasuk ?? []).reduce((a, t) => a + Number(t.amount), 0);
  const pakaiSemua = (semuaPakai ?? []).reduce((a, t) => a + Number(t.amount), 0);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const total = (masuk ?? []).reduce((a, t) => a + Number(t.amount), 0);
  const dipakai = (pakai ?? []).reduce((a, t) => a + Number(t.amount), 0);
  const belum = Math.max(0, total - dipakai);

  return (
    <>
      <div className="head"><div><h1>Evaluasi</h1><div className="sub">{tgl(p.start_on)} – {tgl(p.end_on)}</div></div>
        <form><select name="p" defaultValue={p.id} aria-label="Pilih periode" style={{ width: "auto", height: 40 }}>
          {daftar.map((x) => <option key={x.id} value={x.id}>{tgl(x.start_on)} – {tgl(x.end_on)}</option>)}
        </select><button className="btn pill" style={{ height: 40, marginLeft: 6 }}>Lihat</button></form></div>
      <div className="seg"><Link href={`/evaluasi?p=${p.id}`}>Bulanan</Link><Link href={`/evaluasi/bonus?p=${p.id}`} className="on">Bonus</Link><Link href={`/evaluasi/aset?p=${p.id}`}>Aset</Link><Link href="/evaluasi/liburan">Liburan</Link></div>
      <div className="hero"><div className="top"><span>Bonus masuk periode ini</span></div><div className="big">{rp(total)}</div>
        <div className="track"><i style={{ width: total ? Math.min(100, (dipakai / total) * 100) + "%" : "0%" }} /></div></div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Pemasukan bonus</h2>
        {(masuk ?? []).length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada bonus tervalidasi di periode ini. Pilih jenis "Bonus" saat memvalidasi pemasukan.</p>}
        {(masuk ?? []).map((t) => <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}><div><div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Bonus"}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)} · masuk ke {akun.get(t.account_id)}</div></div><b style={{ fontSize: 12 }}>{rp(t.amount)}</b></Link>)}
      </div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}><h2>Dipakai, di luar budget</h2><h2>{rp(dipakai)}</h2></div>
        {(pakai ?? []).map((t) => <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}><div><div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Pengeluaran"}</div><div className="sub" style={{ fontSize: 10 }}>{(t.categories as unknown as { name: string } | null)?.name ?? "Tanpa kategori"} · {akun.get(t.account_id)} · {tgl(t.occurred_at)}</div></div><b style={{ fontSize: 12 }}>{rp(t.amount)}</b></Link>)}
      </div>
      <div className="card">
        <h2>Total semua periode</h2>
        <div className="line" style={{ fontSize: 12 }}><span className="sub">Bonus masuk</span><b>{rp(totalSemua)}</b></div>
        <div className="line" style={{ fontSize: 12 }}><span className="sub">Dipakai (sumber dana Bonus)</span><b>{rp(pakaiSemua)}</b></div>
        <div className="line" style={{ fontSize: 12 }}><span className="sub">Belum dialokasikan</span><b>{rp(Math.max(0, totalSemua - pakaiSemua))}</b></div>
      </div>
      <div className="card warn"><div className="line"><h2>Belum dialokasikan</h2><h2>{rp(belum)}</h2></div>
        <div className="sub">Alokasikan dengan mencatat pembelian aset, transfer ke kantong tabungan, atau menandai pengeluaran sebagai Bayar dari bonus (pilih Sumber dana: Bonus).</div></div>
      <Link href="/evaluasi/liburan" className="sub" style={{ display: "block", textAlign: "center", color: "var(--teal)", fontWeight: 700 }}>Lihat total pengeluaran liburan ›</Link>
      <div className="foot">Pengeluaran bonus tidak mengurangi budget dan tidak masuk cashflow gaji, tetapi tetap tercatat di kategorinya.</div>
    </>
  );
}
