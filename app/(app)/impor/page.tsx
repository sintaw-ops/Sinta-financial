import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { pdfRows } from "@/lib/pdf/extract";
import { bacaMutasi } from "@/lib/pdf";

export const maxDuration = 60;

async function baca(formData: FormData) {
  "use server";
  const gagal = (m: string) => redirect("/impor?e=" + encodeURIComponent(m));
  const file = formData.get("pdf");
  if (!(file instanceof File) || file.size === 0) return gagal("Pilih berkas PDF dulu.");
  if (file.size > 3_500_000) return gagal("Berkas terlalu besar (maks 3,5 MB).");
  const sandi = String(formData.get("sandi") ?? "").trim();

  let rows;
  try {
    rows = (await pdfRows(new Uint8Array(await file.arrayBuffer()), sandi || undefined)).rows;
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    return gagal(/password/i.test(m) ? "PDF ini terkunci atau sandinya salah." : "PDF tidak bisa dibaca.");
  }
  const h = bacaMutasi(rows);
  if (!h) return gagal("Format belum dikenali. Yang didukung: mutasi bulanan Jago, Jenius (Active Balance), dan Sinarmas.");

  const sb = await supabaseServer();
  const { data: u } = await sb.auth.getUser();
  if (!u.user) redirect("/login");
  const [{ data: akun }, { data: accs }] = await Promise.all([
    sb.from("accounts").select("id").eq("name", h.bank).single(),
    sb.from("accounts").select("id,name"),
  ]);
  if (!akun) return gagal(`Akun ${h.bank} tidak ditemukan.`);
  if (!h.tx.length) return gagal("Tidak ada transaksi terbaca di PDF ini.");
  const idByName = new Map((accs ?? []).map((a) => [a.name, a.id]));

  // transaksi sebelum periode pertama aplikasi tidak diimpor (saldo awal diisi manual)
  const { data: p0 } = await sb.from("periods").select("start_on").order("start_on", { ascending: true }).limit(1);
  const mulai = p0?.[0]?.start_on as string | undefined;
  const dilewati = mulai ? h.tx.filter((t) => t.occurredAt.slice(0, 10) < mulai).length : 0;
  const txImpor = mulai ? h.tx.filter((t) => t.occurredAt.slice(0, 10) >= mulai) : h.tx;
  if (!txImpor.length) return gagal(`Semua transaksi di PDF ini sebelum ${mulai} (awal periode pertama), jadi tidak ada yang diimpor.`);

  let baru = 0, sudahAda = 0, duplikat = 0;
  for (const t of txImpor) {
    const counter = t.counterBank ? idByName.get(t.counterBank) ?? null : null;
    // uang masuk dari rekening sendiri = transfer: akun asal berkurang, akun ini bertambah
    const masukDariSendiri = t.direction === "masuk" && t.incomeType === "transfer_antar_akun" && !!counter && counter !== akun.id;
    const { data: ins, error } = await sb.from("transactions").insert({
      user_id: u.user.id, account_id: masukDariSendiri ? counter : akun.id,
      counter_account_id: masukDariSendiri ? akun.id : t.direction === "transfer" ? counter : null,
      direction: masukDariSendiri ? "transfer" : t.direction, amount: t.amount,
      occurred_at: new Date(t.occurredAt).toISOString(), merchant: t.merchant, note: t.note || null,
      income_type: masukDariSendiri ? null : t.incomeType, status: "pending", source: "pdf", dedupe_key: t.dedupeKey, source_ref: file.name,
    }).select("id,occurred_at").single();
    if (error) { if (error.code === "23505") sudahAda++; continue; }
    baru++;
    // sudah ada versi email dengan akun, arah, dan jumlah sama (selisih 2 hari)? tandai kandidat duplikat, jangan gabung otomatis
    const ms = new Date(ins.occurred_at).getTime();
    const { data: email } = await sb.from("transactions").select("id")
      .neq("id", ins.id).eq("amount", t.amount).neq("status", "rejected").is("duplicate_of", null)
      .or(masukDariSendiri
        ? `and(account_id.eq.${counter},direction.eq.transfer,counter_account_id.eq.${akun.id}),and(account_id.eq.${akun.id},direction.eq.masuk)`
        : `and(account_id.eq.${akun.id},direction.eq.${t.direction})`)
      .gte("occurred_at", new Date(ms - 2 * 86_400_000).toISOString()).lte("occurred_at", new Date(ms + 2 * 86_400_000).toISOString()).limit(1);
    if (email?.length) { await sb.from("transactions").update({ duplicate_of: email[0].id, duplicate_state: "kandidat" }).eq("id", ins.id); duplikat++; }
  }

  const { data: per } = h.periode
    ? await sb.from("periods").select("id").lte("start_on", h.periode.sampai).gte("end_on", h.periode.dari).limit(1)
    : { data: null };
  await sb.from("statement_imports").insert({
    user_id: u.user.id, account_id: akun.id, period_id: per?.[0]?.id ?? null, file_name: file.name,
    rows_total: txImpor.length, rows_new: baru, rows_matched: sudahAda, rows_duplicate: duplikat,
    bank_ending_balance: h.saldoAkhir, status: "perlu_dicek",
    note: JSON.stringify({ dari: h.periode?.dari, sampai: h.periode?.sampai, saldoAwal: h.saldoAwal, gagal: h.gagal, abaikanNet: h.abaikanNet ?? 0, bank: h.bank, dikecualikan: h.dikecualikan ?? null }),
  });
  revalidatePath("/", "layout");
  redirect(`/impor?ok=1&lewat=${dilewati}&total=${txImpor.length}&baru=${baru}&ada=${sudahAda}&dup=${duplikat}&pindah=${h.pindahSendiri}&gagal=${h.gagal.length}&abaikan=${h.abaikan ?? 0}&bank=${h.bank}`);
}

export default async function Impor({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const q = await searchParams;
  return (
    <>
      <div className="head"><div><h1>Impor PDF</h1></div><Link href="/tambah" className="btn link">Kembali</Link></div>
      <div className="sub">Untuk mengisi riwayat awal, impor mutasi PDF per bulan. Email dibaca mulai November.</div>

      {q.ok && (
        <div className="card warn">
          <h2>Hasil pembacaan{q.bank ? ` · ${q.bank}` : ""}</h2>
          <div className="line"><span className="sub">Transaksi terbaca</span><b>{q.total}</b></div>
          {q.lewat && q.lewat !== "0" && <div className="line"><span className="sub">Dilewati (sebelum periode pertama)</span><b>{q.lewat}</b></div>}
          <div className="line"><span className="sub">Masuk ke Inbox sebagai Pending</span><b>{q.baru}</b></div>
          <div className="line"><span className="sub">Duplikat dilewati (ID sama)</span><b>{q.ada}</b></div>
          <div className="line"><span className="sub">Kemungkinan duplikat email (perlu dicek)</span><b>{q.dup}</b></div>
          <div className="line"><span className="sub">Pindah antar akun sendiri</span><b>{q.pindah}</b></div>
          {Number(q.abaikan) > 0 && <div className="line"><span className="sub">Pindah kantong/kartu sendiri, dilewati</span><b>{q.abaikan}</b></div>}
          <div className="line"><span className="sub">Perlu dicek manual (baris tidak terbaca)</span><b>{q.gagal}</b></div>
          <Link href="/inbox" className="btn">Buka Inbox</Link>
        </div>
      )}

      <form action={baca} className="fgroup" style={{ gap: 12 }}>
        <label className="fgroup"><span className="flabel">Berkas mutasi (PDF)</span><input name="pdf" type="file" accept="application/pdf" required style={{ height: "auto", padding: 10 }} /></label>
        <label className="fgroup"><span className="flabel">Sandi, jika PDF terkunci (contoh format tanggal lahir DDMMYYYY)</span><input name="sandi" type="password" autoComplete="off" /></label>
        <div className="sub" style={{ fontSize: 10 }}>Sandi hanya dipakai untuk membuka berkas dan tidak disimpan. Yang didukung: mutasi bulanan Jago (per kantong), Jenius (Active Balance), dan Sinarmas. Bank dikenali otomatis dari isi PDF.</div>
        {q.e && <p className="err">{q.e}</p>}
        <button className="btn block">Baca dan masukkan ke Inbox</button>
        <div className="foot">Semuanya tetap harus divalidasi sebelum masuk dashboard.</div>
      </form>
      <Link href="/rekonsiliasi" className="btn outline">Lihat rekonsiliasi statement</Link>
    </>
  );
}
