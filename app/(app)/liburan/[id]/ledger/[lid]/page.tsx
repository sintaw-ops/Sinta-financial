import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { ubahLedger, hapusLedger } from "../../../actions";
import Tutup from "../../../../transaksi/[id]/tutup";

export default async function EditLedger({ params, searchParams }: { params: Promise<{ id: string; lid: string }>; searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { id, lid } = await params;
  const { e, ok } = await searchParams;
  const sb = await supabaseServer();
  const [{ data: l }, { data: anggota }, { data: items }] = await Promise.all([
    sb.from("trip_ledger").select("id,trip_id,payer_member_id,occurred_on,item,trip_item_id,amount,amount_won,split_with,note").eq("id", lid).eq("trip_id", id).maybeSingle(),
    sb.from("trip_members").select("id,name,is_me").eq("trip_id", id).order("sort").order("created_at"),
    sb.from("trip_items").select("id,label").eq("trip_id", id).order("sort").order("created_at"),
  ]);
  if (!l) notFound();
  const ms = anggota ?? [];
  const sw = (l.split_with ?? []) as string[];
  const me = ms.find((m) => m.is_me);
  const bagiAwal = sw.length === ms.length ? "rata" : sw.length === 1 ? (sw[0] === me?.id ? "saya" : `m:${sw[0]}`) : "rata";

  return (
    <>
      <div className="head"><h1>Edit tunai / dibayarin teman</h1><Tutup cadangan={`/liburan/${id}`} /></div>
      {ok && !e && <p className="sub" style={{ color: "var(--teal)", fontWeight: 600, margin: "0 0 8px" }}>Perubahan tersimpan. Total trip, pos, dan tagihan teman sudah ikut berubah.</p>}
      <form action={ubahLedger} className="fgroup" style={{ gap: 12 }}>
        <input type="hidden" name="trip_id" value={id} /><input type="hidden" name="id" value={l.id} />
        <label className="nominal">Nominal (Rp)
          <input name="amount" type="text" inputMode="numeric" defaultValue={Math.round(Number(l.amount))} required />
        </label>
        <label className="fgroup"><span className="flabel">Nominal won (kalau dibayar pakai won tunai)</span><input name="won" type="text" inputMode="numeric" defaultValue={l.amount_won ? Math.round(Number(l.amount_won)) : ""} placeholder="mis. 12000" /></label>
        <div className="fgrid">
          <label>Keterangan<input name="item" type="text" defaultValue={l.item} required /></label>
          <label>Tanggal<input name="tanggal" type="date" defaultValue={l.occurred_on} required /></label>
        </div>
        <div className="fgroup"><div className="flabel">Dibayar oleh</div>
          <div className="chips">{ms.map((m) => (
            <label className="chip" key={m.id}><input type="radio" name="payer" value={m.id} defaultChecked={l.payer_member_id === m.id} required /><span>{m.is_me ? "Saya (tunai)" : m.name}</span></label>
          ))}</div></div>
        <div className="fgroup"><div className="flabel">Dibagi untuk</div>
          <select name="bagi" defaultValue={bagiAwal} className="fselect">
            <option value="rata">Sama rata semua anggota</option>
            <option value="saya">Hanya untuk saya</option>
            {ms.filter((m) => !m.is_me).map((m) => <option key={m.id} value={`m:${m.id}`}>Hanya untuk {m.name}</option>)}
          </select></div>
        <div className="fgroup"><div className="flabel">Pos</div>
          <select name="trip_item_id" defaultValue={l.trip_item_id ?? ""} className="fselect">
            <option value="">Belum dipilih</option>
            {(items ?? []).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </select></div>
        <label className="fgroup"><span className="flabel">Catatan</span><input name="note" type="text" defaultValue={l.note ?? ""} /></label>
        {e && <p className="err">{e}</p>}
        <div className="fgroup" style={{ gap: 6 }}>
          <button className="btn block">Simpan perubahan</button>
          <button className="btn link" formAction={hapusLedger} formNoValidate>Hapus baris ini</button>
        </div>
      </form>
    </>
  );
}
