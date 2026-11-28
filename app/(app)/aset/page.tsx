import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp } from "@/lib/format";
import { KIND, nilai, modal, qty, saldoAkun, type Aset } from "@/lib/aset";
import { ringkas, wibTgl, type Periode } from "@/lib/periode";

const pct = (n: number) => (n >= 0 ? "+" : "−") + Math.abs(n).toLocaleString("id-ID", { maximumFractionDigits: 1 }) + "%";

export default async function AsetPage() {
  const sb = await supabaseServer();
  const [{ data }, { accs, saldo }, { data: set }, { data: p }] = await Promise.all([
    sb.from("assets").select("*").order("created_at"),
    saldoAkun(sb),
    sb.from("app_settings").select("*").maybeSingle(),
    sb.from("periods").select("*").lte("start_on", wibTgl(new Date())).gte("end_on", wibTgl(new Date())).maybeSingle(),
  ]);
  const aset = (data ?? []) as Aset[];
  const kas = accs.reduce((a, x) => a + (saldo.get(x.id) ?? 0), 0);
  const totalAset = aset.reduce((a, x) => a + nilai(x), 0);
  const total = totalAset + kas;
  const totalModal = aset.reduce((a, x) => a + modal(x), 0);
  const untung = totalAset - totalModal;

  const kelompok = Object.keys(KIND).map((k) => {
    const isi = aset.filter((x) => x.kind === k);
    const n = isi.reduce((a, x) => a + nilai(x), 0);
    const m = isi.reduce((a, x) => a + modal(x), 0);
    return { k, isi, n, m };
  }).filter((g) => g.isi.length);
  const komposisi = [...kelompok.map((g) => ({ k: g.k, nama: KIND[g.k], n: g.n })), { k: "kas", nama: "Kas", n: kas }].filter((x) => x.n > 0);

  const darurat = accs.filter((a) => a.is_emergency_fund).reduce((s, a) => s + (saldo.get(a.id) ?? 0), 0);
  const pengeluaran = p ? (await ringkas(sb, p as Periode)).pengeluaran : 0;
  const target = set?.emergency_target_amount ? Number(set.emergency_target_amount) : Number(set?.emergency_target_months ?? 3) * pengeluaran;
  const terbaru = aset.map((a) => a.price_updated_at).filter(Boolean).sort().pop();

  return (
    <>
      <div>
        <h1>Aset</h1>
        <div className="sub">Kekayaan yang kamu kumpulkan, dihitung per {new Date().toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })}</div>
      </div>
      <div className="seg"><Link href="/rencana">Anggaran</Link><Link href="/aset" className="on">Aset</Link></div>

      <div className="hero">
        <div className="top"><span>Total aset</span></div>
        <div className="big">{rp(total)}</div>
        {aset.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 8, fontSize: 12, opacity: 0.95 }}>
            <div className="top"><span>Modal investasi</span><b>{rp(totalModal)}</b></div>
            <div className="top"><span>Nilai investasi sekarang</span><b>{rp(totalAset)}</b></div>
            <div className="top"><span>Untung / rugi</span><b>{untung >= 0 ? "+" : "−"}{rp(Math.abs(untung))} ({pct(totalModal ? (untung / totalModal) * 100 : 0)})</b></div>
            <Link href="/aset/saldo" className="top" style={{ opacity: 0.9, color: "inherit" }}><span>Kas di rekening ›</span><span>{rp(kas)}</span></Link>
          </div>
        )}
      </div>

      <Link href="/aset/insight" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Insight aset</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Lihat ›</span></Link>

      {komposisi.length > 0 && (
        <div className="card">
          <h2>Komposisi</h2>
          {komposisi.map((x) => (
            <Link key={x.nama} href={`/aset/jenis/${x.k}`} className="crow" style={{ display: "block", color: "inherit", textDecoration: "none" }}>
              <div className="line" style={{ fontSize: 12 }}><b style={{ fontWeight: 600 }}>{x.nama}</b><span className="sub">{Math.round((x.n / total) * 100)}% ›</span></div>
              <div className="bar"><i style={{ width: (x.n / total) * 100 + "%" }} /></div>
            </Link>
          ))}
        </div>
      )}

      <div className="card">
        <div className="line"><h2>Dana darurat</h2><Link href="/aset/dana-darurat" className="sub" style={{ color: "var(--teal)", fontWeight: 700 }}>Atur target ›</Link></div>
        <div className="title">{rp(darurat)}</div>
        <div className="sub">dari {rp(target)}{target ? ` · ${Math.min(100, Math.round((darurat / target) * 100))}%` : ""}</div>
        <div className="bar"><i style={{ width: Math.min(100, target ? (darurat / target) * 100 : 0) + "%" }} /></div>
        {accs.some((a) => a.is_emergency_fund) ? null : <div className="sub" style={{ fontSize: 10 }}>Belum ada rekening yang ditandai sebagai dana darurat.</div>}
      </div>

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Daftar aset per platform</h2>
        {kelompok.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada aset. Tambahkan dengan tombol di bawah.</p>}
        {kelompok.map((g) => (
          <div key={g.k} className="crow">
            <div className="line"><b style={{ fontSize: 12.5 }}>{KIND[g.k]}</b><b style={{ fontSize: 12.5 }}>{rp(g.n)}</b></div>
            <div className="sub" style={{ fontSize: 10 }}>{pct(g.m ? ((g.n - g.m) / g.m) * 100 : 0)} dari modal</div>
            {g.isi.map((a) => (
              <Link key={a.id} href={`/aset/form?id=${a.id}`} className="line" style={{ fontSize: 11, padding: "3px 0" }}>
                <span className="sub">{a.name}{a.platform ? ` · ${a.platform}` : ""} · {qty(a.quantity)} {a.unit}</span>
                <span>{rp(nilai(a))}</span>
              </Link>
            ))}
          </div>
        ))}
        <div className="crow">
          <div className="line"><Link href="/aset/saldo" style={{ fontSize: 12.5, fontWeight: 700 }}>Kas di rekening ›</Link><b style={{ fontSize: 12.5 }}>{rp(kas)}</b></div>
          <div className="sub" style={{ fontSize: 10 }}>{accs.map((a) => `${a.name} ${rp(saldo.get(a.id) ?? 0)}`).join(" · ")} · otomatis dari transaksi tervalidasi</div>
        </div>
      </div>

      <div className="actions" style={{ flexWrap: "wrap" }}>
        <Link href="/aset/cairkan" className="btn">Cairkan aset</Link>
        <Link href="/aset/riwayat" className="btn outline">Riwayat pencairan</Link>
      </div>
      <div className="actions" style={{ flexWrap: "wrap" }}>
        <Link href="/aset/harga" className="btn pill">Perbarui harga</Link>
        <Link href="/aset/form" className="btn pill">+ Tambah aset</Link>
      </div>
      <div className="foot">
        Harga diperbarui saat kamu mengisinya atau menekan ambil otomatis (crypto) di Perbarui harga{terbaru ? ` (terakhir ${new Date(terbaru).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Jakarta" })})` : ""}, dengan sumber yang tercatat. Kamu hanya mengisi harga beli. Kas dihitung dari saldo rekening.
      </div>
    </>
  );
}
