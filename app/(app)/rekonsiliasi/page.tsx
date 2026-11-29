import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { hitungRekon } from "@/lib/rekon";

export default async function Rekon() {
  const sb = await supabaseServer();
  const [{ data: imps }, { data: accs }] = await Promise.all([
    sb.from("statement_imports").select("*").order("created_at", { ascending: false }),
    sb.from("accounts").select("id,name,opening_balance,anchor_at"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a]));

  const kartu = await Promise.all((imps ?? []).map(async (i) => {
    const a = akun.get(i.account_id);
    const h = await hitungRekon(sb, i, a);
    return { i, ...h, nama: a?.name ?? "-" };
  }));

  return (
    <>
      <div className="head"><div><h1>Rekonsiliasi statement</h1><div className="sub">Cocokkan dengan statement bank</div></div><Link href="/impor" className="btn link">Impor PDF</Link></div>
      <div className="sub">Sinkron email berjalan sepanjang periode. Di akhir periode, impor statement bank untuk memastikan tidak ada transaksi yang terlewat.</div>
      {kartu.length === 0 && <div className="card sub">Belum ada statement yang diimpor.</div>}
      {kartu.map(({ i, meta, nama, bank, aplikasi, selisih }) => (
        <div key={i.id} className={`card ${selisih === 0 ? "" : "warn"}`}>
          <div className="line"><span className="title">{nama}</span><span className={`tag ${selisih === 0 ? "" : "warn"}`}>{selisih === 0 ? "Cocok" : "Perlu dicek"}</span></div>
          <div className="sub">{meta.dari && meta.sampai ? `${tgl(meta.dari)} – ${tgl(meta.sampai)}` : i.file_name} · {i.rows_total} baris · {i.rows_new} baru, {i.rows_matched} sudah ada, {i.rows_duplicate} kemungkinan duplikat</div>
          <div className="line"><span className="sub">Saldo akhir menurut bank</span><b>{bank === null ? "-" : rp(bank)}</b></div>
          <div className="line"><span className="sub">Saldo aplikasi (tervalidasi)</span><b>{aplikasi === null ? "-" : rp(aplikasi)}</b></div>
          {selisih !== null && selisih !== 0 && (
            <div className="note-warn">Selisih {rp(Math.abs(selisih))}. Biasanya karena transaksi di statement belum divalidasi di Inbox, atau saldo awal rekening di aplikasi belum diisi. Validasi dulu transaksi Pending lalu cek lagi.</div>
          )}
          {(meta.gagal?.length ?? 0) > 0 && <div className="note-warn">{meta.gagal!.length} baris tidak terbaca: {meta.gagal!.slice(0, 3).join("; ")}</div>}
        </div>
      ))}
      <Link href="/inbox" className="btn">Buka Inbox</Link>
      <div className="foot">Tutup periode dilakukan dari tab Evaluasi setelah semua akun cocok atau diberi catatan.</div>
    </>
  );
}
