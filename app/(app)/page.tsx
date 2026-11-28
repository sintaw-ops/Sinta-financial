import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

type Tx = {
  id: string; amount: number; category_id: string | null; merchant: string | null;
  occurred_at: string; fund_sources: { kind: string } | null;
};

export default async function Beranda() {
  const sb = await supabaseServer();
  const today = new Date().toISOString().slice(0, 10);

  const { data: period } = await sb
    .from("periods").select("*").lte("start_on", today).gte("end_on", today).maybeSingle();

  if (!period) {
    return (
      <div className="card">
        <h1>Belum ada periode aktif</h1>
        <p className="muted">Periode dibuat otomatis saat pendaftaran. Cek tabel periods di Supabase.</p>
      </div>
    );
  }

  const [{ data: version }, { data: cats }, { data: txs }, { count: pending }] = await Promise.all([
    sb.from("budget_versions").select("id").lte("effective_from", period.start_on)
      .order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("categories").select("id,name,sort").eq("kind", "pengeluaran").order("sort"),
    sb.from("transactions")
      .select("id,amount,category_id,merchant,occurred_at,fund_sources(kind)")
      .eq("status", "validated").eq("direction", "keluar")
      .gte("occurred_at", period.start_on).lte("occurred_at", period.end_on + "T23:59:59+07:00")
      .order("occurred_at", { ascending: false }),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const { data: lines } = version
    ? await sb.from("budget_lines").select("category_id,amount").eq("version_id", version.id).eq("kind", "pengeluaran")
    : { data: [] as { category_id: string; amount: number }[] };

  // Pengeluaran dari bonus/pencairan tidak mengurangi budget bulanan
  const dariGaji = ((txs ?? []) as unknown as Tx[]).filter((t) => !t.fund_sources || t.fund_sources.kind === "gaji");
  const budget = new Map((lines ?? []).map((l) => [l.category_id, Number(l.amount)]));
  const terpakai = new Map<string, number>();
  dariGaji.forEach((t) => t.category_id && terpakai.set(t.category_id, (terpakai.get(t.category_id) ?? 0) + Number(t.amount)));

  const totalBudget = [...budget.values()].reduce((a, b) => a + b, 0);
  const totalPakai = dariGaji.reduce((a, t) => a + Number(t.amount), 0);

  return (
    <>
      <div className="hero">
        <small>Halo, Sinta · {tgl(period.start_on)} – {tgl(period.end_on)}</small>
        <div className="big">{rp(totalBudget - totalPakai)}</div>
        <small>sisa dari budget {rp(totalBudget)}</small>
        {(pending ?? 0) > 0 && (
          <Link href="/inbox" style={{ display: "block", marginTop: 12 }}>
            <span className="badge">{pending} transaksi menunggu validasi →</span>
          </Link>
        )}
      </div>

      <div className="card">
        <h2>Per kategori</h2>
        {(cats ?? []).map((c) => {
          const b = budget.get(c.id) ?? 0;
          const u = terpakai.get(c.id) ?? 0;
          const pct = b ? Math.min(100, (u / b) * 100) : 0;
          return (
            <div key={c.id} style={{ padding: "8px 0" }}>
              <div style={{ display: "flex", justifyContent: "space-between" }}>
                <b>{c.name}</b>
                <span className={u > b ? "" : "muted"} style={u > b ? { color: "var(--red)" } : undefined}>
                  {rp(u)} / {rp(b)}
                </span>
              </div>
              <div className={`bar ${u > b ? "over" : ""}`}><i style={{ width: pct + "%" }} /></div>
            </div>
          );
        })}
      </div>

      <div className="card">
        <h2>Terbaru (tervalidasi)</h2>
        {dariGaji.length === 0 && <p className="muted">Belum ada transaksi tervalidasi di periode ini.</p>}
        {dariGaji.slice(0, 8).map((t) => (
          <div key={t.id} className="row">
            <span>{t.merchant ?? "Tanpa nama"} <span className="muted">· {tgl(t.occurred_at)}</span></span>
            <b>−{rp(t.amount)}</b>
          </div>
        ))}
      </div>
    </>
  );
}
