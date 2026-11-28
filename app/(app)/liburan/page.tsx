import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { buatTrip } from "./actions";

export default async function Liburan({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const sb = await supabaseServer();
  const [{ data: trips }, { data: tItems }, { data: tTx }] = await Promise.all([
    sb.from("trips").select("id,name,start_on,end_on").order("start_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    sb.from("trip_items").select("trip_id,est_amount"),
    sb.from("transactions").select("trip_id,amount").not("trip_id", "is", null).eq("status", "validated").eq("direction", "keluar"),
  ]);
  return (
    <>
      <div className="head"><div><h1>Rencana liburan</h1><div className="sub">Rencanakan trip dan estimasi per pos</div></div><Link href="/rencana" className="btn link">Kembali</Link></div>
      {e && <p className="err">{e}</p>}
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Trip</h2>
        {(trips ?? []).length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada trip. Buat trip untuk merencanakan estimasi per pos dan membandingkannya dengan realisasi.</p>}
        {(trips ?? []).map((t) => {
          const est = (tItems ?? []).filter((i) => i.trip_id === t.id).reduce((a, i) => a + Number(i.est_amount), 0);
          const real = (tTx ?? []).filter((x) => x.trip_id === t.id).reduce((a, x) => a + Number(x.amount), 0);
          return (
            <Link key={t.id} href={`/liburan/${t.id}`} className="trow">
              <div><div style={{ fontSize: 12, fontWeight: 600 }}>{t.name}</div><div className="sub" style={{ fontSize: 10 }}>{t.start_on ? tgl(t.start_on) : "Tanggal belum diisi"}</div></div>
              <b style={{ fontSize: 12 }}>{rp(real)} <span className="sub" style={{ fontWeight: 400 }}>/ {rp(est)}</span></b>
            </Link>
          );
        })}
        <form action={buatTrip} style={{ display: "flex", gap: 6, padding: "10px 0 8px", borderTop: "1px solid var(--hair)", flexWrap: "wrap" }}>
          <input name="name" placeholder="Trip baru (mis. Korea Okt 2026)" className="fselect" style={{ flex: 1, minWidth: 160 }} required />
          <input name="start_on" type="date" className="fselect" aria-label="Mulai" />
          <button className="btn">Buat</button>
        </form>
      </div>

      <Link href="/evaluasi/liburan" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Evaluasi liburan</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Lihat ›</span></Link>
      <div className="foot">Budget bulanan kategori Liburan bisa mengambil estimasi trip: Rencana → Ubah budget → pilih trip.</div>
    </>
  );
}
