import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";

const TAB = [
  ["valid", "Tervalidasi"],
  ["gabung", "Kembar digabung"],
  ["tolak", "Ditolak"],
] as const;
const LANGKAH = 100;

async function kembalikan(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const { data, error } = await sb.from("transactions")
    .update({ status: "pending", duplicate_state: "bukan_duplikat", duplicate_of: null })
    .eq("id", String(formData.get("id"))).eq("status", "rejected").select("id");
  if (error || !data?.length) redirect("/inbox?e=" + encodeURIComponent("Gagal mengembalikan transaksi."));
  revalidatePath("/", "layout");
  redirect("/inbox");
}

const wib = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(iso).toLocaleString("id-ID", { ...o, timeZone: "Asia/Jakarta" });
const jam = (iso: string) => wib(iso, { hour: "2-digit", minute: "2-digit" }).replace(":", ".");

export default async function Riwayat({ searchParams }: { searchParams: Promise<{ t?: string; q?: string; n?: string }> }) {
  const { t: tabRaw, q: qRaw, n } = await searchParams;
  const tab = TAB.some(([k]) => k === tabRaw) ? (tabRaw as string) : "valid";
  const q = (qRaw ?? "").trim();
  const batas = Math.min(Math.max(Number(n) || LANGKAH, LANGKAH), 1000);
  const sb = await supabaseServer();

  let query = sb.from("transactions")
    .select("id,merchant,direction,amount,occurred_at,validated_at,account_id,category_id,income_type", { count: "exact" })
    .eq("status", tab === "valid" ? "validated" : "rejected");
  if (tab === "gabung") query = query.eq("duplicate_state", "digabung");
  if (tab === "tolak") query = query.or("duplicate_state.is.null,duplicate_state.neq.digabung");
  if (q) query = query.ilike("merchant", `%${q.replace(/[%_\\]/g, "")}%`);
  query = tab === "valid"
    ? query.order("validated_at", { ascending: false, nullsFirst: false }).order("occurred_at", { ascending: false })
    : query.order("occurred_at", { ascending: false });

  const [{ data: rows, count, error }, { data: cats }, { data: accs }] = await Promise.all([
    query.order("id").limit(batas),
    sb.from("categories").select("id,name"),
    sb.from("accounts").select("id,name"),
  ]);
  const kat = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));

  const grup = new Map<string, NonNullable<typeof rows>>();
  for (const r of rows ?? []) {
    const d = tab === "valid" ? r.validated_at : r.occurred_at;
    const label = d ? `${tab === "valid" ? "Divalidasi" : "Transaksi"} ${wib(d, { day: "numeric", month: "short", year: "numeric" })}` : "Tanpa tanggal validasi";
    grup.set(label, [...(grup.get(label) ?? []), r]);
  }
  const tautan = (extra: Record<string, string>) => "/riwayat?" + new URLSearchParams({ t: tab, ...(q ? { q } : {}), ...extra });

  return (
    <>
      <div className="head">
        <div><h1>Riwayat</h1><div className="sub">{count ?? 0} transaksi · jam dalam WIB</div></div>
        <Link href="/inbox" className="btn link">Kembali</Link>
      </div>
      <div className="chips" role="group" aria-label="Jenis riwayat">
        {TAB.map(([k, l]) => <Link key={k} href={`/riwayat?t=${k}`} className={`chip sm ${tab === k ? "on" : ""}`}>{l}</Link>)}
      </div>
      <form action="/riwayat" className="actions">
        <input type="hidden" name="t" value={tab} />
        <input name="q" defaultValue={q} placeholder="Cari nama penerima…" aria-label="Cari nama penerima" className="fselect" style={{ flex: 1 }} />
        <button className="btn pill" style={{ height: 40 }}>Cari</button>
      </form>
      {error && <div className="note-warn" role="alert">Gagal memuat: {error.message}</div>}
      {!error && !rows?.length && <div className="card sub">Tidak ada transaksi.</div>}
      {[...grup].map(([label, list]) => (
        <div key={label} className="card" style={{ padding: "12px 16px 6px" }}>
          <h2 style={{ paddingBottom: 6 }}>{label} · {list.length}</h2>
          {list.map((r) => {
            const isi = (
              <>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{r.merchant ?? "Transaksi"}</div>
                  <div className="sub" style={{ fontSize: 10 }}>
                    {tgl(r.occurred_at)} {jam(r.occurred_at)} · {akun.get(r.account_id)} · {r.direction === "transfer" ? "Transfer" : r.direction === "masuk" ? (r.income_type ?? "Pemasukan").replace(/_/g, " ") : kat.get(r.category_id ?? "") ?? "Tanpa kategori"}
                    {tab === "valid" && r.validated_at ? ` · valid ${jam(r.validated_at)}` : ""}
                  </div>
                </div>
                <b style={{ fontSize: 12 }} className={r.direction === "masuk" ? "in" : ""}>{r.direction === "masuk" ? "+" : ""}{rp(r.amount)}</b>
              </>
            );
            return tab === "valid" ? (
              <Link key={r.id} href={`/transaksi/${r.id}`} className="trow">{isi}</Link>
            ) : (
              <div key={r.id}>
                <div className="trow">{isi}</div>
                <form action={kembalikan}>
                  <input type="hidden" name="id" value={r.id} />
                  <button className="btn link" style={{ fontSize: 10 }}>Kembalikan ke Inbox</button>
                </form>
              </div>
            );
          })}
        </div>
      ))}
      {(count ?? 0) > batas && batas < 1000 && <Link href={tautan({ n: String(batas + LANGKAH) })} className="btn outline">Tampilkan lebih banyak</Link>}
    </>
  );
}
