import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { wibTgl } from "@/lib/periode";

type Tx = { id: string; amount: number; merchant: string | null; occurred_at: string; account_id: string; fund_sources: { kind: string; label: string } | null };

export default async function Kategori({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ p?: string }> }) {
  const { id } = await params;
  const { p: pid } = await searchParams;
  const sb = await supabaseServer();
  const { data: kat } = await sb.from("categories").select("id,name").eq("id", id).maybeSingle();
  if (!kat) notFound();
  const [{ data: txs }, { data: periods }, { data: accs }] = await Promise.all([
    sb.from("transactions").select("id,amount,merchant,occurred_at,account_id,fund_sources(kind,label)")
      .eq("status", "validated").eq("direction", "keluar").eq("category_id", id).order("occurred_at", { ascending: false }),
    sb.from("periods").select("id,start_on,end_on").order("start_on", { ascending: false }),
    sb.from("accounts").select("id,name"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const terpilih = (periods ?? []).find((x) => x.id === pid);
  const rows = ((txs ?? []) as unknown as Tx[]).filter((t) => !terpilih || (wibTgl(t.occurred_at) >= terpilih.start_on && wibTgl(t.occurred_at) <= terpilih.end_on));
  const grup = new Map<string, { label: string; rows: Tx[] }>();
  for (const t of rows) {
    const d = wibTgl(t.occurred_at);
    const p = (periods ?? []).find((x) => d >= x.start_on && d <= x.end_on);
    const key = p ? p.id : "lain";
    const g = grup.get(key) ?? { label: p ? `${tgl(p.start_on)} – ${tgl(p.end_on)}` : "Di luar periode", rows: [] };
    g.rows.push(t);
    grup.set(key, g);
  }
  const dariGaji = (t: Tx) => !t.fund_sources || t.fund_sources.kind === "gaji";
  const total = rows.reduce((a, t) => a + Number(t.amount), 0);

  return (
    <>
      <div className="head"><div><h1>{kat.name}</h1><div className="sub">{terpilih ? `Periode ${tgl(terpilih.start_on)} – ${tgl(terpilih.end_on)}` : "Riwayat transaksi tervalidasi"}</div></div><Link href={pid ? "/" : "/"} className="btn link" prefetch={false}>Kembali</Link></div>
      <div className="hero"><div className="top"><span>{terpilih ? "Total periode ini" : "Total seluruh riwayat"}</span></div><div className="big">{rp(total)}</div><div className="sub" style={{ color: "inherit", opacity: 0.8 }}>{rows.length} transaksi</div></div>
      {rows.length === 0 && <div className="card sub">{terpilih ? "Belum ada transaksi tervalidasi di kategori ini pada periode ini." : "Belum ada transaksi tervalidasi di kategori ini."}</div>}
      {[...grup.values()].map((g) => (
        <div key={g.label} className="card" style={{ padding: "12px 16px 6px" }}>
          <div className="line" style={{ paddingBottom: 6 }}><h2>Periode {g.label}</h2><h2>{rp(g.rows.reduce((a, t) => a + Number(t.amount), 0))}</h2></div>
          {g.rows.map((t) => (
            <Link key={t.id} href={`/transaksi/${t.id}`} className="trow">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Pengeluaran"}</div>
                <div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)} · {akun.get(t.account_id)}{dariGaji(t) ? "" : ` · ${t.fund_sources?.label}`}</div>
              </div>
              <b style={{ fontSize: 12 }}>{rp(t.amount)}</b>
            </Link>
          ))}
        </div>
      ))}
      {terpilih && <Link href={`/kategori/${id}`} className="sub" style={{ display: "block", textAlign: "center", color: "var(--teal)", fontWeight: 700 }}>Lihat semua periode ›</Link>}
      <div className="foot">Transaksi bersumber Bonus/pencairan ditandai dan tidak mengurangi budget bulanan.</div>
    </>
  );
}
