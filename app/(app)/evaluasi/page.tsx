import Link from "next/link";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { hitungRekon } from "@/lib/rekon";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { ringkas, juta, wibTgl, hariAntara, type Periode } from "@/lib/periode";

async function tutup(formData: FormData) {
  "use server";
  const sb = await supabaseServer();
  const id = String(formData.get("id"));
  const catatan = ((formData.get("catatan") as string) || "").trim();
  const balik = (m: string) => redirect(`/evaluasi?p=${id}&e=${encodeURIComponent(m)}`);
  const { data: per } = await sb.from("periods").select("*").eq("id", id).single();
  if (!per) return balik("Periode tidak ditemukan.");
  const { count } = await sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending")
    .gte("occurred_at", per.start_on + "T00:00:00+07:00").lte("occurred_at", per.end_on + "T23:59:59+07:00");
  if (count) return balik(`Masih ada ${count} transaksi Pending di periode ini. Validasi atau tolak dulu di Inbox.`);
  const [{ data: imps }, { data: accs }] = await Promise.all([
    sb.from("statement_imports").select("*").eq("period_id", id), sb.from("accounts").select("id,opening_balance"),
  ]);
  const akun = new Map((accs ?? []).map((a) => [a.id, a]));
  let beda = 0;
  for (const i of imps ?? []) { const h = await hitungRekon(sb, i, akun.get(i.account_id)); if (h.selisih !== 0) beda++; }
  if (beda > 0 && !catatan) return balik(`${beda} statement belum cocok. Cocokkan dulu, atau isi catatan alasan untuk tetap menutup.`);
  const { error } = await sb.from("periods").update({ status: "ditutup", closed_at: new Date().toISOString(), note: catatan || per.note }).eq("id", id);
  if (error) return balik(error.message);
  revalidatePath("/", "layout");
  redirect(`/evaluasi?p=${id}`);
}

export default async function Evaluasi({ searchParams }: { searchParams: Promise<{ p?: string; e?: string }> }) {
  const { p: pid, e } = await searchParams;
  const sb = await supabaseServer();
  const { data: ps } = await sb.from("periods").select("*").order("start_on", { ascending: false });
  const daftar = (ps ?? []) as Periode[];
  const today = wibTgl(new Date());
  const p = daftar.find((x) => x.id === pid) ?? daftar.find((x) => x.start_on <= today && x.end_on >= today) ?? daftar[0];
  if (!p) return <div className="card">Belum ada periode.</div>;

  const [{ data: cats }, r] = await Promise.all([
    sb.from("categories").select("id,name,sort").eq("kind", "pengeluaran").order("sort"),
    ringkas(sb, p),
  ]);
  const [{ data: imps }, { data: accs }, { count: pendingN }] = await Promise.all([
    sb.from("statement_imports").select("*").eq("period_id", p.id),
    sb.from("accounts").select("id,name,opening_balance"),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending")
      .gte("occurred_at", p.start_on + "T00:00:00+07:00").lte("occurred_at", p.end_on + "T23:59:59+07:00"),
  ]);
  const akunMap = new Map((accs ?? []).map((a) => [a.id, a]));
  const rekon = await Promise.all((imps ?? []).map(async (i) => ({ nama: akunMap.get(i.account_id)?.name ?? "-", ...(await hitungRekon(sb, i, akunMap.get(i.account_id))) })));
  const ditutup = p.status === "ditutup";
  // tiga periode terakhir yang sudah punya data, untuk perbandingan
  const idx = daftar.findIndex((x) => x.id === p.id);
  const tiga = daftar.slice(idx, idx + 3).reverse();
  const banding = await Promise.all(tiga.map(async (x) => ({ x, r: x.id === p.id ? r : await ringkas(sb, x) })));

  const total = hariAntara(p.start_on, p.end_on) + 1;
  const berjalan = p.start_on <= today && today <= p.end_on;
  const ke = berjalan ? hariAntara(p.start_on, today) + 1 : total;
  const proyeksi = ke > 0 ? Math.round((r.pengeluaran / ke) * total) : 0;
  const tabungan = r.pemasukan ? Math.round((r.cashflow / r.pemasukan) * 100) : 0;
  const pct = r.totalBudget ? Math.round((r.pengeluaran / r.totalBudget) * 100) : 0;
  const maks = Math.max(1, ...banding.map((b) => Math.abs(b.r.cashflow)));

  return (
    <>
      <div className="head">
        <div>
          <h1>Evaluasi</h1>
          <div className="sub">{tgl(p.start_on)} – {tgl(p.end_on)}{berjalan && " · berjalan"}</div>
        </div>
        <form>
          <select name="p" defaultValue={p.id} aria-label="Pilih periode" style={{ width: "auto", height: 40 }}>
            {daftar.map((x) => <option key={x.id} value={x.id}>{tgl(x.start_on)} – {tgl(x.end_on)}</option>)}
          </select>
          <button className="btn pill" style={{ height: 40, marginLeft: 6 }}>Lihat</button>
        </form>
      </div>

      <div className="seg"><Link href="/evaluasi" className="on">Gaji dan budget</Link><Link href="/evaluasi/bonus">Bonus</Link><Link href="/evaluasi/aset">Aset</Link></div>

      {!r.adaData && <div className="note-warn">Belum ada transaksi tervalidasi di periode ini, jadi angka masih nol.</div>}

      <div className="hero">
        <div className="pair">
          <div className="box"><small>Pemasukan riil</small><b>{juta(r.pemasukan)}</b></div>
          <div className="box"><small>Pengeluaran riil</small><b>{juta(r.pengeluaran)}</b></div>
        </div>
        <div className="top" style={{ opacity: 1 }}><span>Cashflow</span></div>
        <div className="big">{r.cashflow >= 0 ? "+" : "−"}{rp(Math.abs(r.cashflow))}</div>
      </div>

      {banding.length > 1 && (
        <div className="card">
          <h2>Bandingkan {banding.length} periode</h2>
          {banding.map(({ x, r: b }) => (
            <div key={x.id} className="crow">
              <div className="line" style={{ fontSize: 12 }}>
                <span>{tgl(x.start_on)}</span>
                <b style={{ color: b.cashflow >= 0 ? "var(--teal)" : "var(--red)" }}>{b.cashflow >= 0 ? "+" : "−"}{juta(b.cashflow)}</b>
              </div>
              <div className={`bar ${b.cashflow < 0 ? "over" : ""}`}><i style={{ width: Math.round((Math.abs(b.cashflow) / maks) * 100) + "%" }} /></div>
            </div>
          ))}
          <div className="sub" style={{ fontSize: 10 }}>Bonus tidak dihitung di sini.</div>
        </div>
      )}

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}>
          <h2>Aktual vs budget bulanan</h2>
          <span className="sub">{juta(r.pengeluaran)} / {juta(r.totalBudget)} · {pct}%</span>
        </div>
        {(cats ?? []).map((c) => {
          const b = r.budget.get(c.id) ?? 0;
          const u = r.pakai.get(c.id) ?? 0;
          if (!b && !u) return null;
          const lewat = u > b;
          return (
            <div key={c.id} className="crow">
              <div className="line" style={{ fontSize: 12 }}>
                <b style={{ fontWeight: 600 }}>{c.name}</b>
                <span className="sub" style={lewat ? { color: "var(--red)", fontWeight: 600 } : undefined}>
                  {juta(u)} / {juta(b)}{lewat && ` · lebih ${juta(u - b)}`}
                </span>
              </div>
              <div className={`bar ${lewat ? "over" : ""}`}><i style={{ width: Math.min(100, b ? (u / b) * 100 : 100) + "%" }} /></div>
            </div>
          );
        })}
      </div>

      <div className="card warn">
        <h2>Proyeksi akhir periode</h2>
        <div className="title">{proyeksi > r.totalBudget ? `Lebih ${rp(proyeksi - r.totalBudget)}` : `Sisa ${rp(r.totalBudget - proyeksi)}`}</div>
        <div className="sub">Dengan laju sekarang ({ke} dari {total} hari), pengeluaran diperkirakan {rp(proyeksi)} dari budget {rp(r.totalBudget)}.</div>
      </div>

      <div className="card">
        <h2>Tingkat tabungan</h2>
        <div className="title" style={{ fontSize: 22 }}>{tabungan}%</div>
        <div className="sub">{rp(r.cashflow)} dari pemasukan {rp(r.pemasukan)} tersisih.</div>
      </div>

      <div className="card">
        <h2>Bonus</h2>
        <div className="line"><span className="sub">Masuk periode ini</span><b>{rp(r.bonus)}</b></div>
        <div className="line"><span className="sub">Dipakai, di luar budget bulanan</span><b>{rp(r.bonusDipakai)}</b></div>
        <div className="sub" style={{ fontSize: 10 }}>Pengeluaran bonus tidak mengurangi budget dan tidak masuk cashflow gaji, tetapi tetap tercatat di kategorinya.</div>
      </div>

      <Link href="/liburan" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Pengeluaran liburan</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Lihat total ›</span></Link>
      <Link href="/kualitas" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)" }}><span>Kebersihan data</span><span style={{ color: "var(--teal)", fontWeight: 700 }}>Cek kualitas data ›</span></Link>

      <div className="card">
        <div className="line"><h2>{ditutup ? "Periode ditutup" : "Tutup periode ini"}</h2>{ditutup && <span className="tag">Ditutup</span>}</div>
        {ditutup ? (
          <div className="sub">Ditutup {p.closed_at ? tgl(p.closed_at.slice(0, 10)) : ""}.{p.note ? ` Catatan: ${p.note}` : ""}</div>
        ) : (
          <form action={tutup} className="fgroup" style={{ gap: 8 }}>
            <input type="hidden" name="id" value={p.id} />
            <div className="line"><span className="sub">Transaksi Pending di periode</span><b>{pendingN ?? 0}</b></div>
            {rekon.length === 0 && <div className="sub">Belum ada statement diimpor untuk periode ini. <Link href="/impor" style={{ color: "var(--teal)", fontWeight: 700 }}>Impor PDF</Link></div>}
            {rekon.map((r, k) => (
              <div className="line" key={k}><span className="sub">{r.nama}</span><b>{r.selisih === 0 ? "Cocok" : r.selisih === null ? "Belum bisa dicek" : `Selisih ${rp(Math.abs(r.selisih))}`}</b></div>
            ))}
            <label className="fgroup"><span className="flabel">Catatan (wajib bila ada yang belum cocok)</span><input name="catatan" type="text" placeholder="mis. selisih karena saldo awal Jenius belum diisi" /></label>
            {e && <p className="err">{e}</p>}
            <button className="btn block">Tutup periode</button>
          </form>
        )}
      </div>
    </>
  );
}
