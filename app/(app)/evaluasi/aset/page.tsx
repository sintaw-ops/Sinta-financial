import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { KIND, KELAS, kelasDari, nilai, modal, saldoAkun, type Aset } from "@/lib/aset";
import { riwayatAset } from "@/lib/aset-hist";
import { ringkas, juta, wibTgl, type Periode } from "@/lib/periode";

const pct = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(n).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "%";
const sg = (n: number) => (n >= 0 ? "+" : "−") + rp(Math.abs(n));

export default async function EvaluasiAset({ searchParams }: { searchParams: Promise<{ p?: string }> }) {
  const { p: pid } = await searchParams;
  const sb = await supabaseServer();
  const { data: ps } = await sb.from("periods").select("*").order("start_on", { ascending: false });
  const daftar = (ps ?? []) as Periode[];
  const today = wibTgl(new Date());
  const p = daftar.find((x) => x.id === pid) ?? daftar.find((x) => x.start_on <= today && x.end_on >= today) ?? daftar[0];
  if (!p) return <div className="card">Belum ada periode.</div>;

  const [{ data }, { accs, saldo }, { data: st }] = await Promise.all([
    sb.from("assets").select("*"), saldoAkun(sb), sb.from("app_settings").select("target_allocation,emergency_target_amount").maybeSingle(),
  ]);
  const aset = (data ?? []) as Aset[];
  const idx = daftar.findIndex((x) => x.id === p.id);
  const enam = daftar.slice(idx, idx + 6).reverse();
  // periode sebelum aset pertama dicatat tidak punya riwayat harga sungguhan, jadi tidak ditampilkan
  const awalCatat = aset.map((a) => wibTgl((a as Aset & { created_at: string }).created_at)).sort()[0] ?? today;
  const titik = (await riwayatAset(sb, aset, enam)).filter((x) => x.end >= awalCatat);
  const t = titik[titik.length - 1] ?? { id: p.id, start: p.start_on, end: p.end_on, total: 0, beli: 0, cair: 0, harga: 0, perKind: {} as Record<string, number> };
  const sebelum = titik.length > 1 ? titik[titik.length - 2].total : null;
  const naik = sebelum === null ? null : t.total - sebelum;
  const modalAset = aset.reduce((a, x) => a + modal(x), 0), nilaiAset = aset.reduce((a, x) => a + nilai(x), 0);
  const ret = modalAset ? ((nilaiAset - modalAset) / modalAset) * 100 : 0;
  const maks = Math.max(1, ...titik.map((x) => x.total));
  const berturut = titik.slice(1).filter((x, i) => x.total > titik[i].total).length;

  const setoran = t.beli - t.cair;
  const absTot = Math.abs(setoran) + Math.abs(t.harga) || 1;
  const kinds = Object.keys(KIND).filter((k) => Math.abs(t.perKind[k] ?? 0) > 0);
  const maksK = Math.max(1, ...kinds.map((k) => Math.abs(t.perKind[k])));

  const kas = accs.reduce((a, x) => a + (saldo.get(x.id) ?? 0), 0);
  const total = nilaiAset + kas;
  const target = (st?.target_allocation ?? {}) as Record<string, number>;
  const kelasNilai = KELAS.map(([k, label]) => ({ k, label, n: k === "kas" ? kas : aset.filter((a) => kelasDari(a.kind) === k).reduce((s, a) => s + nilai(a), 0) }));
  const sumAset = kelasNilai.reduce((s, x) => s + x.n, 0) || 1;
  const adaTarget = Object.values(target).some((v) => Number(v) > 0);
  const geser = kelasNilai.map((x) => ({ ...x, real: (x.n / sumAset) * 100, tgt: Number(target[x.k] ?? 0) })).filter((x) => x.tgt > 0 || x.n > 0).sort((a, b) => Math.abs(b.real - b.tgt) - Math.abs(a.real - a.tgt));
  const terjauh = geser[0];
  const bulanan = (await ringkas(sb, p)).pengeluaran;
  const darurat = accs.filter((a) => a.is_emergency_fund).reduce((s, a) => s + (saldo.get(a.id) ?? 0), 0);
  const tDarurat = Number(st?.emergency_target_amount ?? 0);
  const likuid = kas + aset.filter((a) => a.kind !== "emas_fisik").reduce((s, a) => s + nilai(a), 0);

  return (
    <>
      <div className="head">
        <div><h1>Evaluasi</h1><div className="sub">{tgl(p.start_on)} – {tgl(p.end_on)}</div></div>
        <form><select name="p" defaultValue={p.id} aria-label="Pilih periode" style={{ width: "auto", height: 40 }}>
          {daftar.map((x) => <option key={x.id} value={x.id}>{tgl(x.start_on)} – {tgl(x.end_on)}</option>)}
        </select><button className="btn pill" style={{ height: 40, marginLeft: 6 }}>Lihat</button></form>
      </div>
      <div className="seg"><Link href={`/evaluasi?p=${p.id}`}>Bulanan</Link><Link href={`/evaluasi/bonus?p=${p.id}`}>Bonus</Link><Link href="/evaluasi/aset" className="on">Aset</Link><Link href="/evaluasi/liburan">Liburan</Link></div>
      {aset.length === 0 && <div className="note-warn">Belum ada aset tercatat. Tambahkan di tab Rencana.</div>}

      <div className="card" style={{ display: "flex", flexDirection: "row", alignItems: "stretch", padding: "14px 0", gap: 0 }}>
        <div style={{ flex: 1, textAlign: "center" }}><div className="sub">Total aset</div><b>{juta(t.total)}</b></div>
        <div style={{ flex: 1, textAlign: "center", borderLeft: "1px solid #E6E2D9", borderRight: "1px solid #E6E2D9" }}><div className="sub">Naik periode ini</div><b style={{ color: (naik ?? 0) >= 0 ? "var(--teal)" : "var(--red)" }}>{naik === null ? "-" : (naik >= 0 ? "+" : "−") + juta(Math.abs(naik))}</b></div>
        <div style={{ flex: 1, textAlign: "center" }}><div className="sub">Return total</div><b style={{ color: ret >= 0 ? "var(--teal)" : "var(--red)" }}>{pct(ret)}</b></div>
      </div>

      <div className="card">
        <div className="line"><h2>Total aset {titik.length} periode</h2>{titik.length > 1 && <span className="sub" style={{ color: "var(--teal)", fontWeight: 600 }}>Naik {berturut} dari {titik.length - 1} periode</span>}</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-around", height: 118, borderBottom: "1px solid #E6E2D9" }}>
          {titik.map((x, i) => (
            <div key={x.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, flex: 1 }}>
              <div style={{ fontSize: 10, fontWeight: 700 }}>{(x.total / 1e6).toLocaleString("id-ID", { maximumFractionDigits: 1 })}</div>
              <div style={{ width: 26, height: Math.max(3, (x.total / maks) * 80), borderRadius: "6px 6px 0 0", background: i === titik.length - 1 ? "linear-gradient(135deg,#12806F,#0A5A4E)" : "#C9C1AE" }} />
              <div style={{ fontSize: 10, color: "var(--muted)" }}>{new Date(x.end).toLocaleDateString("id-ID", { month: "short", timeZone: "UTC" })}</div>
            </div>
          ))}
        </div>
        <div className="sub" style={{ fontSize: 10 }}>Dalam jutaan rupiah. Nilai periode lampau dihitung ulang dari jumlah aset, pembelian, pencairan, dan riwayat harga yang tersimpan, jadi berupa perkiraan.</div>
      </div>

      {naik === null && aset.length > 0 && <div className="note-warn">Aset baru mulai dicatat {tgl(awalCatat)}, jadi perubahan nilai per periode baru terlihat mulai periode berikutnya.</div>}
      {naik !== null && (<>
      <div className="card">
        <h2>Dari mana perubahan {naik === null ? "" : sg(naik)}</h2>
        <div style={{ display: "flex", height: 10, borderRadius: 5, overflow: "hidden", gap: 2 }}>
          <div style={{ width: `${(Math.abs(setoran) / absTot) * 100}%`, background: "#0B6B5D" }} />
          <div style={{ width: `${(Math.abs(t.harga) / absTot) * 100}%`, background: t.harga >= 0 ? "#E3C77A" : "#B3261E" }} />
        </div>
        <div className="line" style={{ fontSize: 12 }}><b>Setoran bersih</b><span className="sub">{sg(setoran)} · {Math.round((Math.abs(setoran) / absTot) * 100)}%</span></div>
        <div className="line" style={{ fontSize: 12 }}><b>Perubahan harga</b><span style={{ color: t.harga >= 0 ? "#8A5A00" : "var(--red)", fontWeight: 700 }}>{sg(t.harga)} · {Math.round((Math.abs(t.harga) / absTot) * 100)}%</span></div>
      </div>

      {kinds.length > 0 && (
        <div className="card">
          <h2>Perubahan nilai per jenis aset, periode ini</h2>
          {kinds.sort((a, b) => t.perKind[b] - t.perKind[a]).map((k) => (
            <Link key={k} href={`/aset/jenis/${k}`} style={{ display: "block", color: "inherit", textDecoration: "none" }}>
              <div className="line" style={{ fontSize: 12 }}><b>{KIND[k]} ›</b><b style={{ color: t.perKind[k] >= 0 ? "var(--teal)" : "var(--red)" }}>{sg(t.perKind[k])}</b></div>
              <div style={{ height: 5, borderRadius: 3, background: "#E6E2D9", margin: "2px 0 8px" }}><div style={{ height: 5, borderRadius: 3, width: `${(Math.abs(t.perKind[k]) / maksK) * 100}%`, background: t.perKind[k] >= 0 ? "#0B6B5D" : "#B3261E" }} /></div>
            </Link>
          ))}
          <div className="sub" style={{ fontSize: 10 }}>Termasuk setoran dan perubahan harga.</div>
        </div>
      )}

      </>)}

      <div className="card">
        <h2>Aktivitas periode ini</h2>
        <div className="line" style={{ fontSize: 12 }}><b>Pembelian aset</b><span className="sub">{t.beli ? rp(t.beli) : "Tidak ada"}</span></div>
        <div className="line" style={{ fontSize: 12 }}><b>Pencairan</b><span className="sub">{t.cair ? rp(t.cair) : "Tidak ada"}</span></div>
        <Link href={terjauh ? `/aset/jenis/${terjauh.k}` : "/aset/insight"} className="line" style={{ fontSize: 12, color: "inherit", textDecoration: "none" }}><b>Komposisi vs target ›</b>
          <span style={{ color: adaTarget && terjauh && Math.abs(terjauh.real - terjauh.tgt) >= 5 ? "var(--red)" : "var(--muted)", textAlign: "right" }}>
            {!adaTarget ? <Link href="/aset/target" style={{ color: "var(--teal)", fontWeight: 700 }}>Atur target</Link> : terjauh ? `${terjauh.label} ${Math.round(terjauh.real)}% (target ${Math.round(terjauh.tgt)}%)` : "-"}
          </span></Link>
        <div className="line" style={{ fontSize: 12 }}><b>Ketahanan</b><span className="sub">{bulanan ? (likuid / bulanan).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + " bulan pengeluaran" : "-"}</span></div>
        <div className="line" style={{ fontSize: 12 }}><b>Dana darurat</b><span className="sub">{tDarurat ? Math.round((darurat / tDarurat) * 100) + "% dari target" : <Link href="/aset/dana-darurat" style={{ color: "var(--teal)", fontWeight: 700 }}>Atur target</Link>}</span></div>
      </div>

      <Link href="/aset/insight" className="btn outline block">Lihat insight aset lengkap</Link>
      <div className="foot">Deskriptif dari data yang kamu catat, bukan rekomendasi investasi. Total kas dan aset: {rp(total)}.</div>
    </>
  );
}
