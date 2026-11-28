import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

export default async function RiwayatBudget() {
  const sb = await supabaseServer();
  const [{ data: vs }, { data: ls }, { data: cats }] = await Promise.all([
    sb.from("budget_versions").select("*").order("effective_from", { ascending: false }),
    sb.from("budget_lines").select("version_id,kind,category_id,label,amount"),
    sb.from("categories").select("id,name"),
  ]);
  const nama = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const per = (id: string) => (ls ?? []).filter((l) => l.version_id === id);
  const jml = (a: { amount: number }[]) => a.reduce((s, l) => s + Number(l.amount), 0);
  const daftar = vs ?? [];

  return (
    <>
      <div className="head"><div><h1>Riwayat budget</h1></div><Link href="/rencana" className="btn link">Kembali</Link></div>
      <div className="sub">Perubahan hanya berlaku ke depan. Laporan periode yang sudah lewat tidak ikut berubah.</div>
      {daftar.map((v, i) => {
        const sebelum = daftar[i + 1];
        const baru = per(v.id), lama = sebelum ? per(sebelum.id) : [];
        const keluar = baru.filter((l) => l.kind === "pengeluaran");
        const beda = sebelum ? keluar.map((l) => {
          const o = lama.find((x) => x.kind === "pengeluaran" && x.category_id === l.category_id && x.label === l.label);
          return { l, d: Number(l.amount) - Number(o?.amount ?? 0) };
        }).filter((x) => x.d !== 0) : [];
        return (
          <div className="card" key={v.id}>
            <div className="line"><span className="title">Berlaku {tgl(v.effective_from)}</span></div>
            {!sebelum && <div className="sub">Budget awal</div>}
            {beda.map(({ l, d }) => (
              <div key={l.label} className="line" style={{ fontSize: 12 }}>
                <span>{(l.category_id && nama.get(l.category_id)) || l.label}</span>
                <b style={{ color: d > 0 ? "var(--teal)" : "var(--red)" }}>{d > 0 ? "+" : "−"}{Math.abs(d).toLocaleString("id-ID")}</b>
              </div>
            ))}
            {sebelum && beda.length === 0 && <div className="sub">Tidak ada perubahan angka pengeluaran.</div>}
            <div className="line"><span className="sub">Budget pengeluaran</span><b>{rp(jml(keluar))}</b></div>
            <div className="line"><span className="sub">Disisihkan dan cadangan</span><b>{rp(jml(baru.filter((l) => l.kind === "disisihkan")))}</b></div>
            <div className="line"><span className="sub">Rencana pemasukan (gaji)</span><b>{rp(jml(baru.filter((l) => l.kind === "pemasukan")))}</b></div>
            {v.reason && <div className="note-warn">Alasan: {v.reason}</div>}
          </div>
        );
      })}
    </>
  );
}
