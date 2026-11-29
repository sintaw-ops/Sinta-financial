import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { wibTgl } from "@/lib/periode";

type Line = { id: string; kind: string; category_id: string | null; label: string; amount: number; ends_on: string | null; is_periodic: boolean; sort: number; trip_id: string | null };

const tambahHari = (d: string, n: number) => new Date(new Date(d).getTime() + n * 86_400_000).toISOString().slice(0, 10);

async function terapkan(sb: Awaited<ReturnType<typeof supabaseServer>>, dari: string, lines: Omit<Line, "id">[], alasan: string | null) {
  let { data: v } = await sb.from("budget_versions").select("id").eq("effective_from", dari).maybeSingle();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) throw new Error("Sesi habis, masuk lagi.");
  const rows = lines.map((l) => ({
    user_id: u.user!.id, kind: l.kind, category_id: l.category_id, label: l.label, amount: l.amount,
    ends_on: l.ends_on, is_periodic: l.is_periodic, sort: l.sort, trip_id: l.trip_id ?? null,
  }));
  let lamaIds: string[] = [];
  if (v) {
    const { data: lama } = await sb.from("budget_lines").select("id").eq("version_id", v.id);
    lamaIds = (lama ?? []).map((x) => x.id);
    if (alasan) await sb.from("budget_versions").update({ reason: alasan }).eq("id", v.id);
  } else {
    const r = await sb.from("budget_versions").insert({ effective_from: dari, reason: alasan }).select("id").single();
    if (r.error) throw new Error(r.error.message);
    v = r.data;
  }
  if (!v) throw new Error("Gagal membuat versi budget");
  // baris baru masuk dulu; baris lama baru dihapus kalau semuanya berhasil, jadi budget tidak pernah kosong
  const { error } = await sb.from("budget_lines").insert(rows.map((r) => ({ ...r, version_id: v!.id })));
  if (error) throw new Error(error.message);
  if (lamaIds.length) {
    const del = await sb.from("budget_lines").delete().in("id", lamaIds);
    if (del.error) throw new Error(del.error.message);
  }
}

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const today = wibTgl(new Date());
  const { data: p } = await sb.from("periods").select("*").lte("start_on", today).gte("end_on", today).single();
  const { data: ver } = await sb.from("budget_versions").select("id").lte("effective_from", p.start_on).order("effective_from", { ascending: false }).limit(1).single();
  const { data: lama } = await sb.from("budget_lines").select("*").eq("version_id", ver!.id).order("sort");
  const asal = (lama ?? []) as Line[];
  // ganti nama: kategori diubah di tabel kategori (berlaku ke riwayat juga), baris non-kategori lewat label versi baru
  for (const l of asal) {
    const n = ((formData.get("n_" + l.id) as string) || "").trim();
    if (n && l.category_id) {
      const { data: kat } = await sb.from("categories").select("name").eq("id", l.category_id).maybeSingle();
      if (kat && kat.name !== n) {
        const { data: dobel } = await sb.from("categories").select("id").ilike("name", n).neq("id", l.category_id).maybeSingle();
        if (dobel) redirect("/rencana/ubah?e=" + encodeURIComponent(`Nama "${n}" sudah dipakai kategori lain.`));
        const r = await sb.from("categories").update({ name: n }).eq("id", l.category_id);
        if (r.error) redirect("/rencana/ubah?e=" + encodeURIComponent(r.error.message));
      }
      l.label = n;
    } else if (n) l.label = n;
  }
  const baru = await Promise.all(asal.map(async ({ id, ...l }) => {
    const tid = formData.has("t_" + id) ? ((formData.get("t_" + id) as string) || null) : l.trip_id;
    let amount = Number(String(formData.get("l_" + id)).replace(/\D/g, "")) || 0;
    if (tid) {
      const { data: it } = await sb.from("trip_items").select("est_amount").eq("trip_id", tid);
      amount = (it ?? []).reduce((a, x) => a + Number(x.est_amount), 0);
    }
    return { ...l, amount, trip_id: tid };
  }));
  const namaBaru = ((formData.get("kat_nama") as string) || "").trim();
  if (namaBaru) {
    const { data: ada } = await sb.from("categories").select("id").ilike("name", namaBaru).maybeSingle();
    let kid = ada?.id as string | undefined;
    if (!kid) {
      const { data: urut } = await sb.from("categories").select("sort").order("sort", { ascending: false }).limit(1).maybeSingle();
      const r = await sb.from("categories").insert({ name: namaBaru, kind: "pengeluaran", sort: Number(urut?.sort ?? 0) + 1 }).select("id").single();
      if (r.error || !r.data) redirect("/rencana/ubah?e=" + encodeURIComponent(r.error?.message ?? "Gagal membuat kategori"));
      kid = r.data.id;
    }
    if (baru.some((l) => l.category_id === kid)) redirect("/rencana/ubah?e=" + encodeURIComponent("Kategori itu sudah ada di budget."));
    baru.push({ kind: "pengeluaran", category_id: kid!, label: namaBaru, amount: Number(String(formData.get("kat_jumlah")).replace(/\D/g, "")) || 0, ends_on: null, is_periodic: false, sort: Math.max(0, ...asal.map((l) => l.sort)) + 1, trip_id: null });
  }
  const lamaTanpaId = asal.map(({ id, ...l }) => { void id; return l; });
  const alasan = ((formData.get("alasan") as string) || "").trim() || null;
  const mode = String(formData.get("mode"));
  try {
    if (mode === "berikutnya") await terapkan(sb, tambahHari(p.end_on, 1), baru, alasan);
    else {
      await terapkan(sb, p.start_on, baru, alasan);
      if (mode === "sekali") await terapkan(sb, tambahHari(p.end_on, 1), lamaTanpaId, "Kembali ke budget awal setelah perubahan sekali");
    }
  } catch (e) {
    redirect("/rencana/ubah?e=" + encodeURIComponent(e instanceof Error ? e.message : "Gagal menyimpan"));
  }
  revalidatePath("/", "layout");
  redirect("/rencana");
}

export default async function Ubah({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  const sb = await supabaseServer();
  const today = wibTgl(new Date());
  const { data: p } = await sb.from("periods").select("*").lte("start_on", today).gte("end_on", today).maybeSingle();
  if (!p) return <div className="card">Belum ada periode aktif.</div>;
  const { data: ver } = await sb.from("budget_versions").select("id").lte("effective_from", p.start_on).order("effective_from", { ascending: false }).limit(1).maybeSingle();
  const [{ data: lines }, { data: cats }, { data: trips }, { data: tItems }] = await Promise.all([
    ver ? sb.from("budget_lines").select("*").eq("version_id", ver.id).order("sort") : Promise.resolve({ data: [] as never[] }),
    sb.from("categories").select("id,name"),
    sb.from("trips").select("id,name").order("start_on", { ascending: false, nullsFirst: false }),
    sb.from("trip_items").select("trip_id,est_amount"),
  ]);
  const estTrip = (id: string) => (tItems ?? []).filter((i) => i.trip_id === id).reduce((a, i) => a + Number(i.est_amount), 0);
  const nama = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const L = (lines ?? []) as Line[];
  const grup: [string, string][] = [["pemasukan", "Pemasukan"], ["disisihkan", "Disisihkan di awal periode"], ["pengeluaran", "Budget pengeluaran"]];
  const sisih = L.filter((l) => l.kind !== "pengeluaran" && l.kind !== "pemasukan").reduce((a, l) => a + Number(l.amount), 0);
  const keluar = L.filter((l) => l.kind === "pengeluaran").reduce((a, l) => a + Number(l.amount), 0);
  const gaji = L.filter((l) => l.kind === "pemasukan").reduce((a, l) => a + Number(l.amount), 0);

  return (
    <>
      <div className="head"><h1>Edit master budget</h1><Link href="/rencana" className="btn link">Batal</Link></div>
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <div className="fgroup"><div className="flabel">Perubahan berlaku</div>
          <div className="chips">
            <label className="chip"><input type="radio" name="mode" value="sekali" /><span>Hanya periode ini</span></label>
            <label className="chip"><input type="radio" name="mode" value="mulai" defaultChecked /><span>Mulai periode ini ({tgl(p.start_on)})</span></label>
            <label className="chip"><input type="radio" name="mode" value="berikutnya" /><span>Mulai berikutnya ({tgl(tambahHari(p.end_on, 1))})</span></label>
          </div>
          <div className="sub" style={{ fontSize: 10 }}>"Hanya periode ini" tidak mengubah master. Periode berikutnya kembali ke angka lama.</div></div>
        {grup.map(([k, judul]) => (
          <div key={k} className="card" style={{ padding: "12px 16px 8px" }}>
            <h2>{judul}</h2>
            {L.filter((l) => l.kind === k).map((l) => (
              <div key={l.id}>
              <label className="trow" style={{ gap: 10 }}>
                <span style={{ fontSize: 12, flex: 1 }}>
                  <input name={"n_" + l.id} type="text" defaultValue={(l.category_id && nama.get(l.category_id)) || l.label} aria-label="Nama" style={{ width: "100%", fontSize: 12 }} />
                  {(l.is_periodic || l.ends_on) && <span className="sub" style={{ fontSize: 10 }}>{l.is_periodic && "dana berkala"}{l.is_periodic && l.ends_on && " · "}{l.ends_on && `berakhir ${tgl(l.ends_on)}`}</span>}
                </span>
                <input name={"l_" + l.id} type="text" inputMode="numeric" defaultValue={Math.round(l.amount)} style={{ width: 130, textAlign: "right" }} />
              </label>
              {l.kind === "pengeluaran" && l.category_id && /^liburan$/i.test(nama.get(l.category_id) ?? "") && (
                <div className="saran" style={{ paddingBottom: 6 }}>
                  <span className="muted">Budget dari trip:</span>
                  <select name={"t_" + l.id} defaultValue={l.trip_id ?? ""} className="fselect" style={{ width: "auto", flex: 1 }}>
                    <option value="">Isi manual (angka di atas)</option>
                    {(trips ?? []).map((t) => <option key={t.id} value={t.id}>{t.name} · {rp(estTrip(t.id))}</option>)}
                  </select>
                </div>
              )}
              </div>
            ))}
          </div>
        ))}
        <div className="card" style={{ padding: "12px 16px" }}>
          <h2>Tambah kategori</h2>
          <div className="fgrid">
            <label>Nama kategori<input name="kat_nama" type="text" placeholder="mis. Hobi" /></label>
            <label>Budget (Rp)<input name="kat_jumlah" type="text" inputMode="numeric" placeholder="0" /></label>
          </div>
          <div className="sub" style={{ fontSize: 10 }}>Kosongkan kalau tidak menambah. Kategori langsung muncul di Tambah dan Inbox. Nama di atas juga bisa diubah; nama kategori berlaku untuk seluruh riwayat.</div>
        </div>
        <label className="fgroup"><span className="flabel">Alasan perubahan (opsional, tersimpan di riwayat)</span><input name="alasan" type="text" /></label>
        <div className="card">
          <div className="line"><span className="sub">Total alokasi saat ini</span><b>{rp(sisih + keluar)}</b></div>
          <div className="sub" style={{ fontSize: 10 }}>{sisih + keluar === gaji ? "pas dengan rencana gaji" : `rencana gaji ${rp(gaji)}; selisih ${rp(gaji - sisih - keluar)} (dihitung dari angka sebelum diubah)`}</div>
        </div>
        {e && <p className="err">{e}</p>}
        <button className="btn block">Simpan perubahan</button>
        <div className="foot">Perubahan hanya berlaku ke depan; laporan periode lampau tidak berubah.</div>
      </form>
    </>
  );
}
