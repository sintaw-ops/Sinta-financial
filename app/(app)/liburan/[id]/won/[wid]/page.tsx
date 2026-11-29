import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ubahWon, hapusWon } from "../../../actions";
import Tutup from "../../../../transaksi/[id]/tutup";

export default async function EditWon({ params, searchParams }: { params: Promise<{ id: string; wid: string }>; searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { id, wid } = await params;
  const { e, ok } = await searchParams;
  const sb = await supabaseServer();
  const { data: w } = await sb.from("trip_won").select("id,occurred_on,won,rupiah,sumber,note").eq("id", wid).eq("trip_id", id).maybeSingle();
  if (!w) notFound();
  return (
    <>
      <div className="head"><h1>Edit penukaran won</h1><Tutup cadangan={`/liburan/${id}`} /></div>
      {ok && !e && <p className="sub" style={{ color: "var(--teal)", fontWeight: 600, margin: "0 0 8px" }}>Perubahan tersimpan. Saldo won dan kurs rata-rata sudah ikut berubah.</p>}
      <form action={ubahWon} className="fgroup" style={{ gap: 12 }}>
        <input type="hidden" name="trip_id" value={id} /><input type="hidden" name="id" value={w.id} />
        <div className="fgrid">
          <label>Won yang didapat<input name="won" type="text" inputMode="numeric" defaultValue={Math.round(Number(w.won))} required /></label>
          <label>Rupiah yang keluar<input name="rupiah" type="text" inputMode="numeric" defaultValue={Math.round(Number(w.rupiah))} required /></label>
        </div>
        <label className="fgroup"><span className="flabel">Tanggal</span><input name="tanggal" type="date" defaultValue={w.occurred_on} required /></label>
        <label className="fgroup"><span className="flabel">Sumber uangnya dari mana</span><input name="sumber" type="text" defaultValue={w.sumber ?? ""} placeholder="mis. Transfer ke Thesya, tukar di money changer" /></label>
        <label className="fgroup"><span className="flabel">Catatan</span><input name="note" type="text" defaultValue={w.note ?? ""} /></label>
        {e && <p className="err">{e}</p>}
        <div className="fgroup" style={{ gap: 6 }}>
          <button className="btn block">Simpan perubahan</button>
          <button className="btn link" formAction={hapusWon} formNoValidate>Hapus penukaran ini</button>
        </div>
      </form>
    </>
  );
}
