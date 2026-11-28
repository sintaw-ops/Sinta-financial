import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

export default async function Rekon() {
  const sb = await supabaseServer();
  const [{ data: imps }, { data: accs }] = await Promise.all([
    sb.from("statement_imports").select("*").order("created_at", { ascending: false }),
    sb.from("accounts").select("id,name,opening_balance"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a]));

  const kartu = await Promise.all((imps ?? []).map(async (i) => {
    const meta = (() => { try { return JSON.parse(i.note ?? "{}"); } catch { return {}; } })() as { dari?: string; sampai?: string; saldoAwal?: number; gagal?: string[]; abaikanNet?: number };
    const a = akun.get(i.account_id);
    let aplikasi: number | null = null;
    if (a && meta.sampai) {
      const { data: tx } = await sb.from("transactions").select("direction,amount,account_id,counter_account_id")
        .eq("status", "validated").lte("occurred_at", meta.sampai + "T23:59:59+07:00").or(`account_id.eq.${a.id},counter_account_id.eq.${a.id}`);
      aplikasi = Number(a.opening_balance) + (tx ?? []).reduce((s, t) => {
        const n = Number(t.amount);
        if (t.account_id === a.id) return s + (t.direction === "masuk" ? n : -n);
        return s + n; // sisi tujuan transfer
      }, 0);
    }
    const bank = i.bank_ending_balance === null ? null : Number(i.bank_ending_balance) - Number(meta.abaikanNet ?? 0); // pindah kantong/kartu yang dilewati tidak ada di aplikasi
    const selisih = bank !== null && aplikasi !== null ? Math.round((aplikasi - bank) * 100) / 100 : null;
    return { i, meta, nama: a?.name ?? "-", bank, aplikasi, selisih };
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
      <div className="foot">Penutupan periode menyusul setelah semua akun cocok atau diberi catatan.</div>
    </>
  );
}
