import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { ringkas, wibTgl, type Periode } from "@/lib/periode";
import { terapkanTrip } from "@/lib/budget";

export default async function Rencana() {
  const sb = await supabaseServer();
  const today = wibTgl(new Date());
  const { data: p } = await sb.from("periods").select("*").lte("start_on", today).gte("end_on", today).maybeSingle();
  if (!p) return <div className="card">Belum ada periode aktif.</div>;
  const per = p as Periode;

  const { data: ver } = await sb.from("budget_versions").select("id").lte("effective_from", per.start_on)
    .order("effective_from", { ascending: false }).limit(1).maybeSingle();
  const [{ data: lines }, { data: cats }, r] = await Promise.all([
    ver ? sb.from("budget_lines").select("*").eq("version_id", ver.id).order("sort") : Promise.resolve({ data: [] as never[] }),
    sb.from("categories").select("id,name"),
    ringkas(sb, per),
  ]);
  const nama = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const L = await terapkanTrip(sb, (lines ?? []) as { id: string; kind: string; category_id: string | null; label: string; amount: number; ends_on: string | null; is_periodic: boolean; trip_id: string | null }[]);
  const rencanaMasuk = L.filter((l) => l.kind === "pemasukan").reduce((a, l) => a + Number(l.amount), 0);
  const sisih = L.filter((l) => l.kind === "disisihkan");
  const keluar = L.filter((l) => l.kind === "pengeluaran");
  const totalKeluar = keluar.reduce((a, l) => a + Number(l.amount), 0);

  return (
    <>
      <div>
        <h1>Rencana</h1>
        <div className="sub">Periode {tgl(per.start_on)} – {tgl(per.end_on)} · mulai tiap tanggal 25</div>
      </div>
      <div className="seg">
        <Link href="/rencana" className="on">Anggaran</Link>
        <Link href="/aset">Aset</Link>
      </div>

      <div className="card">
        <div className="line"><span className="sub">Rencana pemasukan (gaji)</span><span className="title">{rp(rencanaMasuk)}</span></div>
        <div className="line"><span className="sub">Riil periode ini</span><span className="title in">{rp(r.pemasukan)}</span></div>
        <div className="sub" style={{ fontSize: 10 }}>bonus dicatat terpisah</div>
      </div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Disisihkan di awal periode</h2>
        {sisih.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada.</p>}
        {sisih.map((l) => <div key={l.id} className="trow"><span style={{ fontSize: 12 }}>{l.label}</span><b style={{ fontSize: 12 }}>{rp(l.amount)}</b></div>)}
      </div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}><h2>Budget pengeluaran</h2><h2>{rp(totalKeluar)}</h2></div>
        {keluar.map((l) => (
          <div key={l.id} className="trow">
            <div>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{(l.category_id && nama.get(l.category_id)) || l.label}</div>
              {l.is_periodic && <div className="sub" style={{ fontSize: 10 }}>dana berkala</div>}
              {l.ends_on && <div className="sub" style={{ fontSize: 10 }}>berakhir {tgl(l.ends_on)}</div>}
              {l.trip_id && <div className="sub" style={{ fontSize: 10 }}>dari estimasi trip · <Link href={`/liburan/${l.trip_id}`} style={{ color: "var(--teal)" }}>lihat</Link></div>}
            </div>
            <b style={{ fontSize: 12 }}>{Number(l.amount).toLocaleString("id-ID")}</b>
          </div>
        ))}
      </div>

      <div className="actions">
        <Link href="/rencana/ubah" className="btn" style={{ flex: 1 }}>Ubah budget</Link>
        <Link href="/rencana/riwayat" className="btn outline">Riwayat</Link>
      </div>
      <Link href="/liburan" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Rencana liburan</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Buka ›</span></Link>
    </>
  );
}
