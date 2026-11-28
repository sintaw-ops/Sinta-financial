import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { KIND, KELAS, kelasDari, nilai, qty, saldoAkun, type Aset } from "@/lib/aset";

/** Riwayat per jenis aset (emas_fisik, emas_digital, saham, crypto), kelas (emas) atau kas. */
export default async function JenisAset({ params }: { params: Promise<{ k: string }> }) {
  const { k } = await params;
  const label = KIND[k] ?? KELAS.find(([x]) => x === k)?.[1];
  if (!label) notFound();
  const sb = await supabaseServer();
  const kinds = k === "kas" ? [] : Object.keys(KIND).filter((x) => x === k || kelasDari(x) === k);

  if (k === "kas") {
    const { accs, saldo } = await saldoAkun(sb);
    const ada = accs.filter((a) => a.kind !== "kartu_kredit");
    return (
      <>
        <div className="head"><div><h1>Kas</h1><div className="sub">Saldo rekening, tanpa kartu kredit</div></div><Link href="/aset" className="btn link">Kembali</Link></div>
        <div className="card" style={{ padding: "12px 16px 6px" }}>
          {ada.map((a) => <div key={a.id} className="trow"><div><div style={{ fontSize: 12, fontWeight: 600 }}>{a.name}</div>{a.is_emergency_fund && <div className="sub" style={{ fontSize: 10 }}>Dana darurat</div>}</div><b style={{ fontSize: 12 }}>{rp(saldo.get(a.id) ?? 0)}</b></div>)}
        </div>
        <Link href="/aset/saldo" className="btn outline block">Atur saldo rekening</Link>
      </>
    );
  }

  const { data: assets } = await sb.from("assets").select("*").in("kind", kinds);
  const aset = (assets ?? []) as Aset[];
  const ids = aset.map((a) => a.id);
  const nama = new Map(aset.map((a) => [a.id, a]));
  const [{ data: beli }, { data: cair }] = ids.length
    ? await Promise.all([
        sb.from("transactions").select("id,amount,asset_id,asset_quantity,occurred_at,merchant").eq("status", "validated").eq("asset_action", "beli").in("asset_id", ids),
        sb.from("asset_disposals").select("id,asset_id,quantity,sale_price,fees,disposed_on,transactions(id)").in("asset_id", ids),
      ])
    : [{ data: [] }, { data: [] }];
  type Baris = { id: string; href?: string; at: string; aksi: string; nama: string; jumlah: string; nominal: number; masuk: boolean };
  const riwayat: Baris[] = [
    ...(beli ?? []).map((t) => ({ id: t.id, href: `/transaksi/${t.id}`, at: t.occurred_at, aksi: "Beli", nama: nama.get(t.asset_id)?.name ?? "", jumlah: `${qty(Number(t.asset_quantity ?? 0))} ${nama.get(t.asset_id)?.unit ?? ""}`, nominal: Number(t.amount), masuk: false })),
    ...(cair ?? []).map((d) => ({ id: d.id, href: ((d as unknown as { transactions: { id: string }[] | { id: string } | null }).transactions && [(d as unknown as { transactions: { id: string }[] | { id: string } }).transactions].flat()[0]?.id) ? `/transaksi/${[(d as unknown as { transactions: { id: string }[] | { id: string } }).transactions].flat()[0].id}` : undefined, at: d.disposed_on + "T12:00:00+07:00", aksi: "Cairkan", nama: nama.get(d.asset_id)?.name ?? "", jumlah: `${qty(Number(d.quantity))} ${nama.get(d.asset_id)?.unit ?? ""}`, nominal: Number(d.quantity) * Number(d.sale_price) - Number(d.fees), masuk: true })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  const totalNilai = aset.reduce((s, a) => s + nilai(a), 0);

  return (
    <>
      <div className="head"><div><h1>{label}</h1><div className="sub">Isi dan riwayat transaksi</div></div><Link href="/aset" className="btn link">Kembali</Link></div>
      <div className="hero"><div className="top"><span>Nilai sekarang</span></div><div className="big">{rp(totalNilai)}</div></div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Aset</h2>
        {aset.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada aset di jenis ini.</p>}
        {aset.map((a) => <div key={a.id} className="trow"><div><div style={{ fontSize: 12, fontWeight: 600 }}>{a.name}</div><div className="sub" style={{ fontSize: 10 }}>{a.platform} · {qty(a.quantity)} {a.unit}</div></div><b style={{ fontSize: 12 }}>{rp(nilai(a))}</b></div>)}
      </div>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Riwayat pembelian & pencairan</h2>
        {riwayat.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada transaksi tervalidasi. Di Inbox, pilih "Transfer / pembelian aset" lalu "Ini pembelian aset" untuk menghubungkan transaksi ke aset.</p>}
        {riwayat.map((r) => (
          r.href ? (
            <Link key={r.id} href={r.href} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
              <div><div style={{ fontSize: 12, fontWeight: 600 }}>{r.aksi} {r.nama}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(r.at)} · {r.jumlah}</div></div>
              <b style={{ fontSize: 12 }}>{r.masuk ? "+" : ""}{rp(r.nominal)}</b>
            </Link>
          ) : (
            <div key={r.id} className="trow">
              <div><div style={{ fontSize: 12, fontWeight: 600 }}>{r.aksi} {r.nama}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(r.at)} · {r.jumlah}</div></div>
              <b style={{ fontSize: 12 }}>{r.masuk ? "+" : ""}{rp(r.nominal)}</b>
            </div>
          )
        ))}
      </div>
      <div className="foot">Jumlah aset sekarang diatur di halaman Aset; riwayat ini tidak mengubahnya.</div>
    </>
  );
}
