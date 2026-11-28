import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp } from "@/lib/format";
import { KIND, KELAS, kelasDari, nilai, modal, saldoAkun, type Aset } from "@/lib/aset";
import { ringkas, juta, wibTgl, type Periode } from "@/lib/periode";

const pct = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(n).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "%";

export default async function Insight() {
  const sb = await supabaseServer();
  const [{ data }, { accs, saldo }, { data: p }, { data: st }] = await Promise.all([
    sb.from("assets").select("*"),
    saldoAkun(sb),
    sb.from("periods").select("*").lte("start_on", wibTgl(new Date())).gte("end_on", wibTgl(new Date())).maybeSingle(),
    sb.from("app_settings").select("target_allocation").maybeSingle(),
  ]);
  const aset = (data ?? []) as Aset[];
  const kas = accs.reduce((a, x) => a + (saldo.get(x.id) ?? 0), 0);
  const darurat = accs.filter((a) => a.is_emergency_fund).reduce((s, a) => s + (saldo.get(a.id) ?? 0), 0);
  const nilaiAset = aset.reduce((a, x) => a + nilai(x), 0);
  const modalAset = aset.reduce((a, x) => a + modal(x), 0);
  const untung = nilaiAset - modalAset;
  const total = nilaiAset + kas;
  const bulanan = p ? (await ringkas(sb, p as Periode)).pengeluaran : 0;
  const likuid = kas + aset.filter((a) => a.kind !== "emas_fisik").reduce((s, a) => s + nilai(a), 0);

  const kelas = Object.keys(KIND).map((k) => {
    const isi = aset.filter((a) => a.kind === k);
    return { k, n: isi.reduce((s, a) => s + nilai(a), 0), m: isi.reduce((s, a) => s + modal(a), 0) };
  }).filter((x) => x.m > 0 || x.n > 0);
  const platform = new Map<string, number>();
  aset.forEach((a) => platform.set(a.platform ?? a.name, (platform.get(a.platform ?? a.name) ?? 0) + nilai(a)));
  const top = [...platform.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3);

  const target = (st?.target_allocation ?? {}) as Record<string, number>;
  const nilaiKelas = new Map<string, number>(KELAS.map(([k]) => [k, 0]));
  aset.forEach((a) => nilaiKelas.set(kelasDari(a.kind), (nilaiKelas.get(kelasDari(a.kind)) ?? 0) + nilai(a)));
  nilaiKelas.set("kas", kas);
  const sumAset = [...nilaiKelas.values()].reduce((s, v) => s + v, 0) || 1;
  const adaTarget = Object.values(target).some((v) => Number(v) > 0);

  return (
    <>
      <div className="head"><div><h1>Insight aset</h1><div className="sub">Dari data aset yang kamu catat</div></div><Link href="/aset" className="btn link">Kembali</Link></div>
      {aset.length === 0 && <div className="note-warn">Belum ada aset tercatat, jadi insight masih kosong.</div>}

      <div className="card">
        <h2>Asal pertumbuhan aset</h2>
        <div className="line"><span className="sub">Modal (setoran)</span><b>{rp(modalAset)}</b></div>
        <div className="line"><span className="sub">Kenaikan/penurunan harga</span><b style={{ color: untung >= 0 ? "var(--teal)" : "var(--red)" }}>{untung >= 0 ? "+" : "−"}{rp(Math.abs(untung))}</b></div>
        <div className="line"><span className="sub">Nilai investasi sekarang</span><b>{rp(nilaiAset)}</b></div>
      </div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Performa per aset</h2>
        {kelas.sort((a, b) => (b.n - b.m) / (b.m || 1) - (a.n - a.m) / (a.m || 1)).map((x) => (
          <div key={x.k} className="trow">
            <span style={{ fontSize: 12, fontWeight: 600 }}>{KIND[x.k]}</span>
            <b style={{ fontSize: 12, color: x.n >= x.m ? "var(--teal)" : "var(--red)" }}>{pct(x.m ? ((x.n - x.m) / x.m) * 100 : 0)} · {x.n >= x.m ? "+" : "−"}{juta(Math.abs(x.n - x.m))}</b>
          </div>
        ))}
      </div>

      <div className="card">
        <h2>Ketahanan</h2>
        <div className="line"><span className="sub">Aset likuid (tanpa emas fisik)</span><b>{rp(likuid)}</b></div>
        <div className="line"><span className="sub">Setara pengeluaran</span><b>{bulanan ? (likuid / bulanan).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " bulan" : "-"}</b></div>
        <div className="line"><span className="sub">Dana darurat saja</span><b>{bulanan ? (darurat / bulanan).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " bulan" : "-"}</b></div>
      </div>

      <div className="card">
        <div className="line"><h2>Komposisi vs target</h2><Link href="/aset/target" className="btn link">{adaTarget ? "Ubah target" : "Atur target"}</Link></div>
        {KELAS.map(([k, label]) => { const real = Math.round(((nilaiKelas.get(k) ?? 0) / sumAset) * 100); const tg = Number(target[k] ?? 0); return (
          <Link key={k} href={`/aset/jenis/${k}`} className="line" style={{ fontSize: 12, color: "inherit", textDecoration: "none" }}><span>{label} ›</span><b style={{ color: adaTarget && Math.abs(real - tg) >= 5 ? "var(--red)" : "inherit" }}>{real}%{adaTarget ? ` · target ${tg}%` : ""}</b></Link>
        ); })}
        {!adaTarget && <div className="sub" style={{ fontSize: 10 }}>Belum ada target. Atur supaya selisihnya terlihat di sini dan di Evaluasi.</div>}
      </div>

      {top.length > 0 && (
        <div className="card">
          <h2>Konsentrasi platform</h2>
          {top.map(([n, v]) => <div key={n} className="line" style={{ fontSize: 12 }}><span>{n}</span><b>{total ? Math.round((v / total) * 100) : 0}% · {juta(v)}</b></div>)}
        </div>
      )}
      <div className="foot">Insight bersifat deskriptif dari data yang kamu catat, bukan rekomendasi investasi.</div>
    </>
  );
}
