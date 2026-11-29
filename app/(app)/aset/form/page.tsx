import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { KIND, SATUAN } from "@/lib/aset";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = (formData.get("id") as string) || null;
  const angka = (k: string) => Number(String(formData.get(k)).replace(",", ".").replace(/[^\d.]/g, ""));
  const kind = String(formData.get("kind"));
  const row = {
    kind, name: String(formData.get("name")).trim(), platform: ((formData.get("platform") as string) || "").trim() || null,
    unit: String(formData.get("unit") || SATUAN[kind] || "unit").trim(), quantity: angka("quantity"),
    avg_buy_price: angka("avg_buy_price"), note: (formData.get("note") as string) || null,
  };
  if (!row.name) redirect("/aset/form?e=" + encodeURIComponent("Nama aset wajib diisi.") + (id ? "&id=" + id : ""));
  const { error } = id ? await sb.from("assets").update(row).eq("id", id) : await sb.from("assets").insert(row);
  if (error) redirect("/aset/form?e=" + encodeURIComponent(error.message) + (id ? "&id=" + id : ""));
  revalidatePath("/", "layout");
  redirect("/aset");
}

async function hapus(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { error } = await sb.from("assets").delete().eq("id", String(formData.get("id")));
  if (error) redirect("/aset/form?id=" + formData.get("id") + "&e=" + encodeURIComponent("Aset sudah punya riwayat, tidak bisa dihapus. Ubah jumlahnya jadi 0 saja."));
  revalidatePath("/", "layout");
  redirect("/aset");
}

export default async function FormAset({ searchParams }: { searchParams: Promise<{ id?: string; e?: string }> }) {
  const { id, e } = await searchParams;
  const sb = await supabaseServer();
  const { data: a } = id ? await sb.from("assets").select("*").eq("id", id).maybeSingle() : { data: null };

  return (
    <>
      <div className="head"><h1>{a ? "Ubah aset" : "Tambah aset"}</h1><Link href="/aset" className="btn link">Batal</Link></div>
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        {a && <input type="hidden" name="id" value={a.id} />}
        <div className="fgroup"><div className="flabel">Jenis aset</div>
          <div className="chips">{Object.entries(KIND).map(([v, l], i) => (
            <label className="chip" key={v}><input type="radio" name="kind" value={v} defaultChecked={a ? a.kind === v : i === 0} /><span>{l}</span></label>
          ))}</div></div>
        <label className="fgroup"><span className="flabel">Nama aset</span><input name="name" type="text" required defaultValue={a?.name ?? ""} placeholder="Mis. Emas Antam di rumah" /></label>
        <label className="fgroup"><span className="flabel">Platform atau tempat simpan</span><input name="platform" type="text" defaultValue={a?.platform ?? ""} placeholder="Mis. Tring, Stockbit, Rumah" /></label>
        <div className="fgrid">
          <label>Jumlah<input name="quantity" type="text" inputMode="decimal" required defaultValue={a?.quantity ?? ""} /></label>
          <label>Satuan<input name="unit" type="text" defaultValue={a?.unit ?? ""} placeholder="gram / lembar / koin" /></label>
        </div>
        <label className="fgroup"><span className="flabel">Harga beli rata-rata per satuan (Rp)</span><input name="avg_buy_price" type="text" inputMode="decimal" required defaultValue={a ? Math.round(a.avg_buy_price) : ""} /></label>
        <label className="fgroup"><span className="flabel">Catatan (opsional)</span><input name="note" type="text" defaultValue={a?.note ?? ""} /></label>
        <div className="sub" style={{ fontSize: 10 }}>Harga sekarang tidak perlu diisi di sini: diperbarui lewat Perbarui harga di layar Aset, beserta sumbernya. Membeli aset dari rekening dicatat sebagai transfer ke aset, bukan pengeluaran. Uang di rekening tidak perlu diisi di sini; saldonya otomatis.</div>
        {e && <p className="err">{e}</p>}
        <button className="btn block">Simpan aset</button>
        {a && <button className="btn link" formAction={hapus} formNoValidate>Hapus aset</button>}
      </form>
    </>
  );
}
