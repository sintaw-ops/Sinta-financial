import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

type Tx = {
  id: string; amount: number; merchant: string | null; occurred_at: string; account_id: string;
  fund_sources: { kind: string; label: string } | null;
};

const BULAN = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
const bulanWib = (iso: string) => {
  const d = new Date(new Date(iso).getTime() + 7 * 3_600_000);
  return { key: `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`, label: `${BULAN[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
};

export default async function Liburan() {
  const sb = await supabaseServer();
  const { data: kat } = await sb.from("categories").select("id,name").ilike("name", "liburan").maybeSingle();
  if (!kat) {
    return (
      <>
        <div className="head"><div><h1>Liburan</h1></div><Link href="/evaluasi" className="btn link">Kembali</Link></div>
        <div className="card sub">Belum ada kategori Liburan. Tambahkan lewat Rencana → Ubah budget.</div>
      </>
    );
  }
  const [{ data }, { data: accs }] = await Promise.all([
    sb.from("transactions").select("id,amount,merchant,occurred_at,account_id,fund_sources(kind,label)")
      .eq("status", "validated").eq("direction", "keluar").eq("category_id", kat.id).order("occurred_at", { ascending: false }),
    sb.from("accounts").select("id,name"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const rows = (data ?? []) as unknown as Tx[];
  const total = rows.reduce((a, t) => a + Number(t.amount), 0);

  const sumber = new Map<string, number>();
  const bulan = new Map<string, { label: string; total: number }>();
  rows.forEach((t) => {
    const s = t.fund_sources ? t.fund_sources.label : "Dari gaji";
    sumber.set(s, (sumber.get(s) ?? 0) + Number(t.amount));
    const b = bulanWib(t.occurred_at);
    const cur = bulan.get(b.key) ?? { label: b.label, total: 0 };
    cur.total += Number(t.amount);
    bulan.set(b.key, cur);
  });
  const perBulan = [...bulan.entries()].sort((a, b) => b[0].localeCompare(a[0]));

  return (
    <>
      <div className="head"><div><h1>Liburan</h1><div className="sub">Semua pengeluaran kategori Liburan yang sudah divalidasi</div></div><Link href="/evaluasi" className="btn link">Kembali</Link></div>
      <div className="hero"><div className="top"><span>Total biaya liburan</span></div><div className="big">{rp(total)}</div><div className="sub" style={{ color: "inherit", opacity: 0.8 }}>{rows.length} transaksi</div></div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Dibayar dari</h2>
        {sumber.size === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada pengeluaran Liburan tervalidasi. Pilih kategori Liburan saat memvalidasi di Inbox.</p>}
        {[...sumber.entries()].map(([s, v]) => <div key={s} className="trow"><span style={{ fontSize: 12, fontWeight: 600 }}>{s}</span><b style={{ fontSize: 12 }}>{rp(v)}</b></div>)}
      </div>

      {perBulan.length > 0 && (
        <div className="card" style={{ padding: "12px 16px 6px" }}>
          <h2 style={{ paddingBottom: 6 }}>Per bulan</h2>
          {perBulan.map(([k, b]) => <div key={k} className="trow"><span style={{ fontSize: 12, fontWeight: 600 }}>{b.label}</span><b style={{ fontSize: 12 }}>{rp(b.total)}</b></div>)}
        </div>
      )}

      {rows.length > 0 && (
        <div className="card" style={{ padding: "12px 16px 6px" }}>
          <h2 style={{ paddingBottom: 6 }}>Rincian</h2>
          {rows.map((t) => (
            <Link key={t.id} href={`/transaksi/${t.id}`} className="trow">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Pengeluaran"}</div>
                <div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)} · {akun.get(t.account_id)} · {t.fund_sources ? t.fund_sources.label : "Dari gaji"}</div>
              </div>
              <b style={{ fontSize: 12 }}>{rp(t.amount)}</b>
            </Link>
          ))}
        </div>
      )}
      <div className="foot">Pengeluaran bersumber Bonus tidak mengurangi budget bulanan, tapi tetap dihitung di sini.</div>
    </>
  );
}
