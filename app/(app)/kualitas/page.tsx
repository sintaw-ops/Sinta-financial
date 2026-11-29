import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";

function Baris({ ok, judul, ket, nilai }: { ok: boolean; judul: string; ket: string; nilai: string }) {
  return (
    <div className="trow">
      <div><div style={{ fontSize: 12, fontWeight: 600 }}>{ok ? "✓" : "!"} {judul}</div><div className="sub" style={{ fontSize: 10 }}>{ket}</div></div>
      <span className={`tag ${ok ? "" : "warn"}`}>{nilai}</span>
    </div>
  );
}

export default async function Kualitas() {
  const sb = await supabaseServer();
  const tujuh = new Date(Date.now() - 7 * 86_400_000).toISOString();
  const [dup, tanpa, lama, { data: harga }] = await Promise.all([
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending").eq("duplicate_state", "kandidat"),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "validated").eq("direction", "keluar").is("category_id", null),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending").lt("created_at", tujuh),
    sb.from("assets").select("price_updated_at"),
  ]);
  const nDup = dup.count ?? 0, nTanpa = tanpa.count ?? 0, nLama = lama.count ?? 0;
  const tglHarga = (harga ?? []).map((a) => a.price_updated_at).filter(Boolean).sort().pop();
  const hargaLama = (harga ?? []).length > 0 && (!tglHarga || Date.now() - new Date(tglHarga).getTime() > 30 * 86_400_000);
  const masalah = [nDup > 0, nTanpa > 0, nLama > 0, hargaLama].filter(Boolean).length;

  return (
    <>
      <div className="head"><div><h1>Kualitas data</h1><div className="sub">Pemeriksaan otomatis sebelum angka dipercaya</div></div><Link href="/evaluasi" className="btn link">Kembali</Link></div>
      <div className={`card ${masalah ? "warn" : ""}`}>
        <h2>{masalah ? "Yang perlu kamu bereskan" : "Data bersih"}</h2>
        <div className="sub">{masalah ? `${masalah} hal perlu dicek.` : "Tidak ada temuan dari pemeriksaan di bawah."}</div>
      </div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Duplikat</h2>
        <Baris ok={nDup === 0} judul="Kemungkinan duplikat" ket="Menunggu pengecekan di Inbox" nilai={nDup ? `${nDup} menunggu` : "Bersih"} />
        <Baris ok judul="ID bank sama" ket="Email dengan ID yang sama otomatis diabaikan" nilai="Otomatis" />
      </div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Rekonsiliasi saldo</h2>
        <Baris ok={false} judul="Statement akhir periode" ket="Pencocokan saldo hitung dengan saldo bank menyusul bersama impor PDF" nilai="Belum" />
      </div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Kelengkapan</h2>
        <Baris ok={nTanpa === 0} judul="Transaksi tanpa kategori" ket="Yang sudah divalidasi" nilai={String(nTanpa)} />
        <Baris ok={nLama === 0} judul="Pending lebih dari 7 hari" ket="Inbox tidak boleh menumpuk" nilai={String(nLama)} />
        <Baris ok={!hargaLama} judul="Harga aset terbaru" ket={tglHarga ? `diperbarui ${new Date(tglHarga).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })}` : "belum ada aset atau harga"} nilai={hargaLama ? "Lama" : "Baru"} />
      </div>
      <div className="foot">Pemeriksaan ini mendeteksi masalah, bukan menjamin bebas salah.</div>
    </>
  );
}
