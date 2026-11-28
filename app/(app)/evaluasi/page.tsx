import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { ringkas, juta, wibTgl, hariAntara, type Periode } from "@/lib/periode";

export default async function Evaluasi({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p: pid } = await searchParams;
  const sb = await supabaseServer();
  const { data: ps } = await sb.from("periods").select("*").order("start_on", { ascending: false });
  const daftar = (ps ?? []) as Periode[];
  const today = wibTgl(new Date());
  const p = daftar.find((x) => x.id === pid) ?? daftar.find((x) => x.start_on <= today && x.end_on >= today) ?? daftar[0];
  if (!p) return <div className="card">Belum ada periode.</div>;

  const [{ data: cats }, r] = await Promise.all([
    sb.from("categories").select("id,name,sort").eq("kind", "pengeluaran").order("sort"),
    ringkas(sb, p),
  ]);
  // tiga periode terakhir yang sudah punya data, untuk perbandingan
  const idx = daftar.findIndex((x) => x.id === p.id);
  const tiga = daftar.slice(idx, idx + 3).reverse();
  const banding = await Promise.all(tiga.map(async (x) => ({ x, r: x.id === p.id ? r : await ringkas(sb, x) })));

  const total = hariAntara(p.start_on, p.end_on) + 1;
  const berjalan = p.start_on <= today && today <= p.end_on;
  const ke = berjalan ? hariAntara(p.start_on, today) + 1 : total;
  const proyeksi = ke > 0 ? Math.round((r.pengeluaran / ke) * total) : 0;
  const tabungan = r.pemasukan ? Math.round((r.cashflow / r.pemasukan) * 100) : 0;
  const pct = r.totalBudget ? Math.round((r.pengeluaran / r.totalBudget) * 100) : 0;
  const maks = Math.max(1, ...banding.map((b) => Math.abs(b.r.cashflow)));

  return (
    <>
      <div className="head">
        <div>
          <h1>Evaluasi</h1>
          <div className="sub">{tgl(p.start_on)} – {tgl(p.end_on)}{berjalan && " · berjalan"}</div>
        </div>
        <form>
          <select name="p" defaultValue={p.id} aria-label="Pilih periode" style={{ width: "auto", height: 40 }}>
            {daftar.map((x) => <option key={x.id} value={x.id}>{tgl(x.start_on)} – {tgl(x.end_on)}</option>)}
          </select>
          <button className="btn pill" style={{ height: 40, marginLeft: 6 }}>Lihat</button>
        </form>
      </div>

      <div className="seg"><Link href="/evaluasi" className="on">Gaji dan budget</Link><Link href="/evaluasi/bonus">Bonus</Link><Link href="/aset/insight">Aset</Link></div>

      {!r.adaData && <div className="note-warn">Belum ada transaksi tervalidasi di periode ini, jadi angka masih nol.</div>}

      <div className="hero">
        <div className="pair">
          <div className="box"><small>Pemasukan riil</small><b>{juta(r.pemasukan)}</b></div>
          <div className="box"><small>Pengeluaran riil</small><b>{juta(r.pengeluaran)}</b></div>
        </div>
        <div className="top" style={{ opacity: 1 }}><span>Cashflow</span></div>
        <div className="big">{r.cashflow >= 0 ? "+" : "−"}{rp(Math.abs(r.cashflow))}</div>
      </div>

      {banding.length > 1 && (
        <div className="card">
          <h2>Bandingkan {banding.length} periode</h2>
          {banding.map(({ x, r: b }) => (
            <div key={x.id} className="crow">
              <div className="line" style={{ fontSize: 12 }}>
                <span>{tgl(x.start_on)}</span>
                <b style={{ color: b.cashflow >= 0 ? "var(--teal)" : "var(--red)" }}>{b.cashflow >= 0 ? "+" : "−"}{juta(b.cashflow)}</b>
              </div>
              <div className={`bar ${b.cashflow < 0 ? "over" : ""}`}><i style={{ width: Math.round((Math.abs(b.cashflow) / maks) * 100) + "%" }} /></div>
            </div>
          ))}
          <div className="sub" style={{ fontSize: 10 }}>Bonus tidak dihitung di sini.</div>
        </div>
      )}

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}>
          <h2>Aktual vs budget bulanan</h2>
          <span className="sub">{juta(r.pengeluaran)} / {juta(r.totalBudget)} · {pct}%</span>
        </div>
        {(cats ?? []).map((c) => {
          const b = r.budget.get(c.id) ?? 0;
          const u = r.pakai.get(c.id) ?? 0;
          if (!b && !u) return null;
          const lewat = u > b;
          return (
            <div key={c.id} className="crow">
              <div className="line" style={{ fontSize: 12 }}>
                <b style={{ fontWeight: 600 }}>{c.name}</b>
                <span className="sub" style={lewat ? { color: "var(--red)", fontWeight: 600 } : undefined}>
                  {juta(u)} / {juta(b)}{lewat && ` · lebih ${juta(u - b)}`}
                </span>
              </div>
              <div className={`bar ${lewat ? "over" : ""}`}><i style={{ width: Math.min(100, b ? (u / b) * 100 : 100) + "%" }} /></div>
            </div>
          );
        })}
      </div>

      <div className="card warn">
        <h2>Proyeksi akhir periode</h2>
        <div className="title">{proyeksi > r.totalBudget ? `Lebih ${rp(proyeksi - r.totalBudget)}` : `Sisa ${rp(r.totalBudget - proyeksi)}`}</div>
        <div className="sub">Dengan laju sekarang ({ke} dari {total} hari), pengeluaran diperkirakan {rp(proyeksi)} dari budget {rp(r.totalBudget)}.</div>
      </div>

      <div className="card">
        <h2>Tingkat tabungan</h2>
        <div className="title" style={{ fontSize: 22 }}>{tabungan}%</div>
        <div className="sub">{rp(r.cashflow)} dari pemasukan {rp(r.pemasukan)} tersisih.</div>
      </div>

      <div className="card">
        <h2>Bonus</h2>
        <div className="line"><span className="sub">Masuk periode ini</span><b>{rp(r.bonus)}</b></div>
        <div className="line"><span className="sub">Dipakai, di luar budget bulanan</span><b>{rp(r.bonusDipakai)}</b></div>
        <div className="sub" style={{ fontSize: 10 }}>Pengeluaran bonus tidak mengurangi budget dan tidak masuk cashflow gaji, tetapi tetap tercatat di kategorinya.</div>
      </div>

      <Link href="/kualitas" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Kebersihan data</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Cek kualitas data ›</span></Link>

      <div className="card">
        <div className="line"><h2>Tutup periode ini</h2></div>
        <div className="sub">Penutupan periode memerlukan pencocokan dengan statement bank. Fitur ini menyusul bersama impor PDF.</div>
        <Link href="/segera?f=Tutup periode" className="btn outline">Lihat rencana</Link>
      </div>
    </>
  );
}
