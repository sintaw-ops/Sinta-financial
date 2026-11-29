import Link from "next/link";
import { notFound, redirect, RedirectType } from "next/navigation";
import Tutup from "./tutup";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { JENIS_PEMASUKAN } from "@/lib/format";
import { muatTripOpsi, parseTripPos, parseBagi } from "@/lib/trip";
import { KategoriChips } from "../../kategori-keluar";
import { TripSelect, BagiSelect, DariAnggota, bagiAwal } from "../../trip-select";

async function simpan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const direction = String(formData.get("direction"));
  const aksi = String(formData.get("aksi"));
  const amount = Number(String(formData.get("amount")).replace(/\D/g, ""));
  const wkt = String(formData.get("waktu")); // YYYY-MM-DDTHH:mm (WIB)
  if (!amount || !wkt) redirect(`/transaksi/${id}?e=` + encodeURIComponent("Nominal dan waktu wajib diisi."), RedirectType.replace);
  const counter = (formData.get("counter_account_id") as string) || null;
  const account = String(formData.get("account_id"));
  if (direction === "transfer" && (!counter || counter === account))
    redirect(`/transaksi/${id}?e=` + encodeURIComponent("Pilih akun tujuan yang berbeda."), RedirectType.replace);
  const kategori = direction === "keluar" ? ((formData.get("category_id") as string) || null) : null;
  const jenis = direction === "masuk" ? ((formData.get("income_type") as string) || null) : null;
  if (aksi === "validasi" && direction === "keluar" && !kategori) redirect(`/transaksi/${id}?e=` + encodeURIComponent("Pilih kategori."), RedirectType.replace);
  if (aksi === "validasi" && direction === "masuk" && !jenis) redirect(`/transaksi/${id}?e=` + encodeURIComponent("Pilih jenis pemasukan."), RedirectType.replace);

  const upd: Record<string, unknown> = {
    direction, amount, account_id: account,
    counter_account_id: direction === "transfer" ? counter : null,
    occurred_at: new Date(wkt + ":00+07:00").toISOString(),
    merchant: (formData.get("merchant") as string) || null,
    note: (formData.get("note") as string) || null,
    category_id: kategori, income_type: jenis,
    fund_source_id: direction === "keluar" ? ((formData.get("fund_source_id") as string) || null) : null,
  };
  if (formData.has("trip_pos")) {
    if (direction === "keluar") {
      const tp = await parseTripPos(sb, formData.get("trip_pos"));
      const b = await parseBagi(sb, formData, amount, tp.trip_id);
      Object.assign(upd, tp, { trip_id: b.trip_id, split_with: b.split_with, my_share: b.my_share });
    } else Object.assign(upd, { trip_id: null, trip_item_id: null, split_with: null, my_share: null });
  }
  if (direction === "masuk" && formData.has("dari_anggota")) {
    const mid = (formData.get("dari_anggota") as string) || null;
    const { data: m } = mid ? await sb.from("trip_members").select("trip_id").eq("id", mid).maybeSingle() : { data: null };
    Object.assign(upd, { trip_member_id: mid, trip_id: m?.trip_id ?? null });
  }
  if (aksi === "validasi") { upd.status = "validated"; upd.validated_at = new Date().toISOString(); }
  let q = sb.from("transactions").update(upd).eq("id", id);
  if (aksi === "validasi") q = q.or("duplicate_state.is.null,duplicate_state.neq.kandidat");
  const { error } = await q;
  if (error) redirect(`/transaksi/${id}?e=` + encodeURIComponent(error.message), RedirectType.replace);
  revalidatePath("/", "layout");
  redirect(`/transaksi/${id}?ok=${aksi === "validasi" ? "validasi" : "simpan"}`, RedirectType.replace);
}

async function tolak(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb.from("transactions").update({ status: "rejected" }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
  redirect("/inbox");
}

export default async function Edit({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string; ok?: string }> }) {
  const { id } = await params;
  const { e, ok } = await searchParams;
  const sb = await supabaseServer();
  const { data: t } = await sb.from("transactions").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: accs }, { data: cats }, { data: sumber }, tripOpsi] = await Promise.all([
    sb.from("accounts").select("id,name").order("sort"),
    sb.from("categories").select("id,name").eq("kind", "pengeluaran").order("sort"),
    sb.from("fund_sources").select("id,label").neq("kind", "gaji"),
    muatTripOpsi(sb),
  ]);
  const waktu = new Date(t.occurred_at).toLocaleString("sv-SE", { timeZone: "Asia/Jakarta" }).slice(0, 16).replace(" ", "T");
  const kunci = t.duplicate_state === "kandidat";

  return (
    <>
      <div className="head"><h1>Edit transaksi</h1><Tutup cadangan={t.status === "validated" ? "/" : "/inbox"} /></div>
      {ok && !e && <p className="sub" style={{ color: "var(--teal)", fontWeight: 600, margin: "0 0 8px" }}>{ok === "validasi" ? "Tersimpan dan tervalidasi." : "Perubahan tersimpan."} Kamu tetap di halaman ini; tekan Tutup untuk kembali ke halaman sebelumnya.</p>}
      <form action={simpan} className="fgroup" style={{ gap: 12 }}>
        <input type="hidden" name="id" value={t.id} />
        <div className="chips">
          {([["keluar", "Keluar"], ["masuk", "Masuk"], ["transfer", "Transfer"]] as const).map(([v, l]) => (
            <label className="chip" key={v}><input type="radio" name="direction" value={v} defaultChecked={t.direction === v} /><span>{l}</span></label>
          ))}
        </div>
        <label className="nominal">Nominal (Rp)
          <input name="amount" type="text" inputMode="numeric" defaultValue={Math.round(t.amount)} required />
        </label>
        <div className="fgrid">
          <label>Merchant / keterangan<input name="merchant" type="text" defaultValue={t.merchant ?? ""} /></label>
          <label>Tanggal dan jam<input name="waktu" type="datetime-local" defaultValue={waktu} required /></label>
        </div>

        <div className="fgroup"><div className="flabel">Akun</div>
          <div className="chips">{(accs ?? []).map((a) => (
            <label className="chip" key={a.id}><input type="radio" name="account_id" value={a.id} defaultChecked={t.account_id === a.id} /><span>{a.name}</span></label>
          ))}</div></div>

        <KategoriChips cats={cats ?? []} defaultValue={t.category_id ?? t.suggested_category_id ?? ""}>
        <div className="fgroup"><div className="flabel">Sumber dana</div>
          <div className="chips">
            <label className="chip sm"><input type="radio" name="fund_source_id" value="" defaultChecked={!t.fund_source_id} /><span>Gaji (bawaan)</span></label>
            {(sumber ?? []).map((s) => (
              <label className="chip sm" key={s.id}><input type="radio" name="fund_source_id" value={s.id} defaultChecked={t.fund_source_id === s.id} /><span>{s.label}</span></label>
            ))}
          </div>
          <div className="sub" style={{ fontSize: 10 }}>Selain Gaji, pengeluaran tidak mengurangi budget bulanan dan tercatat sebagai pemakaian dana itu.</div></div>

        {tripOpsi.length > 0 && (
          <div className="fgroup"><div className="flabel">Trip liburan (opsional)</div>
            <TripSelect trips={tripOpsi} trip_id={t.trip_id} trip_item_id={t.trip_item_id} style={{ width: "100%" }} />
            <BagiSelect trips={tripOpsi} defaultValue={bagiAwal(tripOpsi, t)} style={{ width: "100%" }} />
            {tripOpsi.filter((x) => x.members.length > 1).map((x) => (
              <div key={x.id} className="chips" style={{ marginTop: 4 }}>
                <span className="sub" style={{ fontSize: 10, width: "100%" }}>Atau pilih sendiri yang ikut membagi ({x.name}); porsiku = nominal ÷ jumlah dicentang:</span>
                {x.members.map((m) => (
                  <label className="chip sm" key={m.id}><input type="checkbox" name={`m_${m.id}`} defaultChecked={(t.split_with ?? []).includes(m.id) && bagiAwal(tripOpsi, t) === ""} /><span>{m.name}</span></label>
                ))}
              </div>
            ))}
            <div className="sub" style={{ fontSize: 10 }}>Hubungkan ke pos trip agar masuk realisasi. Pakai kategori Liburan agar tercatat di halaman Liburan.</div></div>
        )}

        </KategoriChips>

        <div className="fgroup"><div className="flabel">Jenis pemasukan (kalau Masuk)</div>
          <select name="income_type" defaultValue={t.income_type ?? ""} className="fselect">
            <option value="">Belum ditentukan</option>
            {JENIS_PEMASUKAN.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
          </select></div>

        <div className="fgroup"><div className="flabel">Akun tujuan (kalau Transfer)</div>
          <select name="counter_account_id" defaultValue={t.counter_account_id ?? ""} className="fselect">
            <option value="">—</option>
            {(accs ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </select></div>

        {tripOpsi.some((x) => x.members.some((m) => !m.is_me)) && (
          <div className="fgroup"><div className="flabel">Uang dari teman (kalau Masuk)</div>
            <DariAnggota trips={tripOpsi} defaultValue={t.trip_member_id} style={{ width: "100%" }} />
            <div className="sub" style={{ fontSize: 10 }}>Pilih jenis "Uang dari teman", lalu pilih siapa yang mengirim. Ini setoran kas atau pembayaran tagihan trip, bukan pemasukanmu.</div></div>
        )}

        <label className="fgroup"><span className="flabel">Catatan</span><input name="note" type="text" defaultValue={t.note ?? ""} /></label>
        {e && <p className="err">{e}</p>}
        {kunci && <div className="note-warn">Transaksi ini kandidat duplikat. <Link href={`/duplikat/${t.id}`}><b>Cek duplikat dulu</b></Link> sebelum validasi.</div>}
        <div className="fgroup" style={{ gap: 6 }}>
          <button className="btn block" name="aksi" value="validasi" disabled={kunci}>Validasi</button>
          <button className="btn block outline" name="aksi" value="simpan">Simpan perubahan</button>
          <button className="btn link" formAction={tolak} formNoValidate>Tolak transaksi</button>
        </div>
      </form>
    </>
  );
}
