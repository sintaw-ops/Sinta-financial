import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { KIND, qty, type Aset } from "@/lib/aset";

const PENGGUNAAN = ["Kebutuhan keluarga", "Dana darurat", "Beli aset lain", "Belum ditentukan"];

async function catat(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const n = (k: string) => Number(String(formData.get(k) ?? "").replace(",", ".").replace(/[^\d.]/g, "")) || 0;
  const aid = String(formData.get("asset_id"));
  const jumlah = n("quantity"), harga = n("sale_price"), biaya = n("fees");
  const akun = String(formData.get("account_id"));
  const tanggal = String(formData.get("tanggal"));
  const err = (m: string) => redirect("/aset/cairkan?e=" + encodeURIComponent(m));

  const { data: a } = await sb.from("assets").select("*").eq("id", aid).single();
  if (!a) return err("Pilih aset yang dicairkan.");
  if (!jumlah || !harga) return err("Isi jumlah dan harga jual.");
  if (jumlah > Number(a.quantity)) return err(`Jumlah melebihi yang kamu punya (${qty(a.quantity)} ${a.unit}).`);

  const modal = jumlah * Number(a.avg_buy_price);
  const { data: d, error: e1 } = await sb.from("asset_disposals").insert({
    asset_id: aid, quantity: jumlah, sale_price: harga, fees: biaya, proceeds_account_id: akun,
    disposed_on: tanggal, cost_basis: modal, purpose: String(formData.get("purpose") || ""), note: (formData.get("note") as string) || null,
  }).select("id").single();
  if (e1 || !d) return err(e1?.message ?? "Gagal mencatat pencairan.");

  const label = `Pencairan ${a.name}, ${new Date(tanggal).toLocaleDateString("id-ID", { day: "numeric", month: "short" })}`;
  await sb.from("fund_sources").insert({ kind: "pencairan", label, disposal_id: d.id });
  const { error: e2 } = await sb.from("transactions").insert({
    account_id: akun, direction: "masuk", amount: jumlah * harga - biaya, occurred_at: new Date(tanggal + "T12:00:00+07:00").toISOString(),
    merchant: label, income_type: "pencairan_aset", status: "validated", validated_at: new Date().toISOString(),
    source: "manual", asset_id: aid, asset_action: "cairkan", asset_quantity: jumlah, disposal_id: d.id,
  });
  if (e2) return err(e2.message);
  await sb.from("assets").update({ quantity: Number(a.quantity) - jumlah }).eq("id", aid);
  revalidatePath("/", "layout");
  redirect("/aset/riwayat");
}

export default async function Cairkan({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const sb = await supabaseServer();
  const [{ data }, { data: accs }] = await Promise.all([
    sb.from("assets").select("*").gt("quantity", 0).order("created_at"),
    sb.from("accounts").select("id,name").neq("kind", "kartu_kredit").order("sort"),
  ]);
  const aset = (data ?? []) as Aset[];
  const hari = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });

  return (
    <>
      <div className="head"><h1>Cairkan aset</h1><Link href="/aset" className="btn link">Batal</Link></div>
      {aset.length === 0 ? <div className="card sub">Belum ada aset yang bisa dicairkan.</div> : (
        <form action={catat} className="fgroup" style={{ gap: 12 }}>
          <div className="fgroup"><div className="flabel">Aset yang dicairkan</div>
            <div className="chips">{aset.map((a, i) => (
              <label className="chip" key={a.id}><input type="radio" name="asset_id" value={a.id} required defaultChecked={i === 0} /><span>{KIND[a.kind]} · {a.platform ?? a.name} ({qty(a.quantity)} {a.unit})</span></label>
            ))}</div></div>
          <div className="fgrid">
            <label>Jumlah dicairkan<input name="quantity" type="text" inputMode="decimal" required /></label>
            <label>Harga jual per satuan (Rp)<input name="sale_price" type="text" inputMode="numeric" required /></label>
          </div>
          <label className="fgroup"><span className="flabel">Biaya atau potongan (opsional)</span><input name="fees" type="text" inputMode="numeric" defaultValue="0" /></label>
          <div className="fgroup"><div className="flabel">Dana masuk ke akun</div>
            <div className="chips">{(accs ?? []).map((a, i) => (
              <label className="chip" key={a.id}><input type="radio" name="account_id" value={a.id} required defaultChecked={i === 0} /><span>{a.name}</span></label>
            ))}</div></div>
          <label className="fgroup"><span className="flabel">Tanggal</span><input name="tanggal" type="date" defaultValue={hari} required /></label>
          <div className="fgroup"><div className="flabel">Rencana penggunaan</div>
            <div className="chips">{PENGGUNAAN.map((p, i) => (
              <label className="chip sm" key={p}><input type="radio" name="purpose" value={p} defaultChecked={i === PENGGUNAAN.length - 1} /><span>{p}</span></label>
            ))}</div></div>
          <label className="fgroup"><span className="flabel">Catatan</span><input name="note" type="text" /></label>
          <div className="sub" style={{ fontSize: 10 }}>Pencairan dicatat sebagai transfer dari aset ke rekening, bukan pemasukan, jadi tidak masuk cashflow gaji. Saat mengeluarkan uang itu, pilih Sumber dana: Pencairan agar penggunaannya terlacak.</div>
          {e && <p className="err">{e}</p>}
          <button className="btn block">Catat pencairan</button>
        </form>
      )}
    </>
  );
}
