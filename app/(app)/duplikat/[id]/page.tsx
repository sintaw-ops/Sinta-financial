import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

async function gabung(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb.from("transactions").update({ status: "rejected", duplicate_state: "digabung" }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
  redirect("/inbox");
}
async function bukanDuplikat(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  await sb.from("transactions").update({ duplicate_state: "bukan_duplikat" }).eq("id", String(formData.get("id")));
  revalidatePath("/", "layout");
  redirect("/inbox");
}

const SUMBER: Record<string, string> = { email: "Dari email bank", pdf: "Dari PDF", manual: "Kamu catat sendiri", resi: "Dari resi" };
const jam = (iso: string) => new Date(iso).toLocaleTimeString("id-ID", { hour: "2-digit", minute: "2-digit", timeZone: "Asia/Jakarta" }).replace(":", ".");

export default async function Cek({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const sb = await supabaseServer();
  const { data: t } = await sb.from("transactions").select("*").eq("id", id).maybeSingle();
  if (!t) notFound();
  const [{ data: lain }, { data: accs }] = await Promise.all([
    t.duplicate_of ? sb.from("transactions").select("*").eq("id", t.duplicate_of).maybeSingle() : Promise.resolve({ data: null }),
    sb.from("accounts").select("id,name"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));
  const selisih = lain ? Math.abs(new Date(t.occurred_at).getTime() - new Date(lain.occurred_at).getTime()) / 3_600_000 : null;
  const tanda = (x: { direction: string; amount: number }) => (x.direction === "masuk" ? "+" : x.direction === "keluar" ? "−" : "") + rp(x.amount);

  const arah = (x: { direction: string; account_id: string; counter_account_id: string | null }) =>
    x.direction === "transfer"
      ? `Transfer ${akun.get(x.account_id)} → ${x.counter_account_id ? akun.get(x.counter_account_id) : "tujuan belum dipilih"}`
      : `${x.direction === "masuk" ? "Masuk ke" : "Keluar dari"} ${akun.get(x.account_id)}`;
  const Kartu = ({ x, label }: { x: typeof t; label: string }) => (
    <div className="card">
      <span className="sub">{label}</span>
      <div className="line"><span className="title">{x.direction === "transfer" ? arah(x) : x.merchant ?? "Transaksi"}</span><span className="title">{tanda(x)}</span></div>
      <div className="sub">{tgl(x.occurred_at)} · {jam(x.occurred_at)} · {x.direction === "transfer" ? "" : akun.get(x.account_id) + " · "}{x.status === "pending" ? "Belum divalidasi" : x.status === "validated" ? "Sudah divalidasi" : "Ditolak"}</div>
      <div className="sub" style={{ fontSize: 10 }}>
        {x.source === "pdf" ? "Impor PDF" : x.source === "email" ? "Email bank" : x.source === "manual" ? "Input manual" : x.source}
        {x.source_ref ? ` · ${x.source_ref}` : ""}{x.note ? ` · “${x.note}”` : ""} · tercatat {tgl(x.created_at)} {jam(x.created_at)}
      </div>
    </div>
  );

  return (
    <>
      <div className="head"><h1>Cek duplikat</h1><Link href="/inbox" className="btn link">Nanti</Link></div>
      <div className="sub">Dua catatan ini tampak sama. Kalau keduanya divalidasi, uangmu akan terhitung dua kali.</div>
      {lain && <Kartu x={lain} label={SUMBER[lain.source] ?? lain.source} />}
      <Kartu x={t} label={SUMBER[t.source] ?? t.source} />

      {lain && (
        <div className="card">
          <h2>Kenapa dianggap sama</h2>
          <div className="line"><span className="sub">Akun</span><b>{t.account_id === lain.account_id && t.counter_account_id === lain.counter_account_id ? `Sama · ${arah(t)}` : "Beda"}</b></div>
          <div className="line"><span className="sub">Nominal</span><b>{Number(t.amount) === Number(lain.amount) ? "Sama persis" : "Beda"}</b></div>
          <div className="line"><span className="sub">Arah</span><b>{t.direction === lain.direction ? "Sama" : "Berlawanan (dua sisi transfer)"}</b></div>
          <div className="line"><span className="sub">Selisih waktu</span><b>{selisih! < 24 ? "Kurang dari 1 hari" : `${Math.round(selisih! / 24)} hari`}</b></div>
        </div>
      )}

      <div className="card">
        <h2>Kalau digabung</h2>
        <div className="sub">Catatan ini ditolak dan tidak dihitung lagi, sehingga hanya satu yang tercatat. ID dari bank tetap tersimpan, jadi email serupa yang datang lagi tidak muncul sebagai transaksi baru.</div>
      </div>

      <form className="fgroup" style={{ gap: 6 }}>
        <input type="hidden" name="id" value={t.id} />
        <button className="btn block" formAction={gabung}>Gabungkan <span style={{ fontWeight: 400, marginLeft: 6, fontSize: 11 }}>tolak catatan ini</span></button>
        <button className="btn block outline" formAction={bukanDuplikat}>Bukan duplikat <span style={{ fontWeight: 400, marginLeft: 6, fontSize: 11 }}>simpan keduanya</span></button>
      </form>
    </>
  );
}
