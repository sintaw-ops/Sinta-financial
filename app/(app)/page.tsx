import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

type Tx = {
  id: string; amount: number; category_id: string | null; account_id: string; merchant: string | null;
  occurred_at: string; fund_sources: { kind: string } | null;
};

const wib = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

export default async function Beranda() {
  const sb = await supabaseServer();
  const today = wib(new Date());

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

  const awal = period.start_on + "T00:00:00+07:00";
  const akhir = period.end_on + "T23:59:59+07:00";
  const [{ data: version }, { data: cats }, { data: txs }, { data: masuk }, { data: accs }, { count: pending }] = await Promise.all([
    sb.from("budget_versions").select("id").lte("effective_from", period.start_on)
      .order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("categories").select("id,name,sort").eq("kind", "pengeluaran").order("sort"),
    sb.from("transactions")
      .select("id,amount,category_id,account_id,merchant,occurred_at,fund_sources(kind)")
      .eq("status", "validated").eq("direction", "keluar")
      .gte("occurred_at", awal).lte("occurred_at", akhir)
      .order("occurred_at", { ascending: false }),
    sb.from("transactions").select("amount,income_type,occurred_at")
      .eq("status", "validated").eq("direction", "masuk")
      .gte("occurred_at", awal).lte("occurred_at", akhir),
    sb.from("accounts").select("id,name"),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const { data: lines } = version
    ? await sb.from("budget_lines").select("category_id,amount").eq("version_id", version.id).eq("kind", "pengeluaran")
    : { data: [] as { category_id: string; amount: number }[] };

  // Pengeluaran dari bonus/pencairan tidak mengurangi budget bulanan
  const semua = (txs ?? []) as unknown as Tx[];
  const dariGaji = semua.filter((t) => !t.fund_sources || t.fund_sources.kind === "gaji");
  const budget = new Map((lines ?? []).map((l) => [l.category_id, Number(l.amount)]));
  const terpakai = new Map<string, number>();
  dariGaji.forEach((t) => t.category_id && terpakai.set(t.category_id, (terpakai.get(t.category_id) ?? 0) + Number(t.amount)));
  const kat = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));

  const totalBudget = [...budget.values()].reduce((a, b) => a + b, 0);
  const totalPakai = dariGaji.reduce((a, t) => a + Number(t.amount), 0);
  const pemasukan = (masuk ?? [])
    .filter((m) => !["transfer_antar_akun", "pencairan_aset"].includes(m.income_type ?? ""))
    .reduce((a, m) => a + Number(m.amount), 0);
  const gaji = (masuk ?? []).find((m) => m.income_type === "gaji_bulanan");

  const msHari = 86_400_000;
  const total = Math.round((new Date(period.end_on).getTime() - new Date(period.start_on).getTime()) / msHari) + 1;
  const ke = Math.min(total, Math.max(1, Math.round((new Date(today).getTime() - new Date(period.start_on).getTime()) / msHari) + 1));
  const persen = totalBudget ? Math.min(100, Math.round((totalPakai / totalBudget) * 100)) : 0;
  const d = new Date();
  const tglPanjang = `${HARI[new Date(today + "T12:00:00+07:00").getUTCDay()]}, ${d.toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })}`;
  const hariIni = semua.filter((t) => wib(t.occurred_at) === today);
  const totalHariIni = hariIni.reduce((a, t) => a + Number(t.amount), 0);

  return (
    <>
      <div className="head">
        <div>
          <div className="sub">{tglPanjang} · periode {tgl(period.start_on)} – {tgl(period.end_on)}</div>
          <h1 style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-.3px", marginTop: 2 }}>Halo, Sinta</h1>
        </div>
      </div>

      {(pending ?? 0) > 0 && (
        <Link href="/inbox" className="banner">
          <span>{pending} transaksi menunggu validasi</span>
          <span style={{ fontSize: 12 }}>Buka Inbox ›</span>
        </Link>
      )}

      <div className="hero">
        <div className="top"><span>Sisa budget pengeluaran</span><span>Hari ke-{ke} dari {total}</span></div>
        <div className="big">{rp(totalBudget - totalPakai)}</div>
        <div className="track"><i style={{ width: persen + "%" }} /></div>
        <div className="pair">
          <div className="box"><small>Pemasukan riil</small><b>{rp(pemasukan)}</b><em>{gaji ? `gaji masuk ${tgl(gaji.occurred_at)}` : "gaji belum tercatat"}</em></div>
          <div className="box"><small>Budget bulanan</small><b>{rp(totalBudget)}</b><em>terpakai {rp(totalPakai)}</em></div>
        </div>
      </div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}>
          <h2>Per kategori</h2>
          <span className="sub">{rp(totalPakai)} / {rp(totalBudget)}</span>
        </div>
        {(cats ?? []).map((c) => {
          const b = budget.get(c.id) ?? 0;
          const u = terpakai.get(c.id) ?? 0;
          const pct = b ? Math.min(100, (u / b) * 100) : 0;
          const lunas = b > 0 && u >= b;
          return (
            <div key={c.id} className="crow">
              <div className="line" style={{ fontSize: 12 }}>
                <b style={{ fontWeight: 600 }}>{c.name}</b>
                {lunas && u === b ? <span className="lunas">Lunas</span>
                  : <span className="sub" style={u > b ? { color: "var(--red)", fontWeight: 600 } : undefined}>{u.toLocaleString("id-ID")} / {b.toLocaleString("id-ID")}</span>}
              </div>
              <div className={`bar ${u > b ? "over" : lunas ? "full" : ""}`}><i style={{ width: pct + "%" }} /></div>
            </div>
          );
        })}
      </div>

      <div className="card" style={{ padding: "12px 16px 4px" }}>
        <div className="line" style={{ paddingBottom: 6 }}><h2>Hari ini</h2><h2>{rp(totalHariIni)}</h2></div>
        {hariIni.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada transaksi tervalidasi hari ini.</p>}
        {hariIni.map((t) => (
          <div key={t.id} className="trow">
            <div>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Tanpa nama"}</div>
              <div className="sub" style={{ fontSize: 10 }}>{(t.category_id && kat.get(t.category_id)) || "Tanpa kategori"} · {akun.get(t.account_id)}</div>
            </div>
            <b style={{ fontSize: 12 }}>−{rp(t.amount)}</b>
          </div>
        ))}
      </div>
    </>
  );
}
