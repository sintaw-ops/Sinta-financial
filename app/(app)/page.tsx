import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { nilai, saldoAkun, type Aset } from "@/lib/aset";
import { terapkanTrip } from "@/lib/budget";

type Tx = {
  id: string; amount: number; category_id: string | null; account_id: string; merchant: string | null;
  occurred_at: string; asset_id?: string | null; fund_sources: { kind: string } | null;
};

const wib = (d: Date | string) => new Date(d).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
const HARI = ["Min", "Sen", "Sel", "Rab", "Kam", "Jum", "Sab"];

const aset = (n: number) => (
  <Link href="/aset" className="banner" style={{ background: "#fff", color: "var(--ink)", border: "1px solid rgba(27,26,23,.05)", borderRadius: 16, boxShadow: "var(--shadow)", fontWeight: 400 }}>
    <span className="muted">Total aset <b style={{ color: "var(--ink)", fontWeight: 800 }}>{rp(n)}</b></span>
    <span style={{ fontWeight: 700, color: "var(--teal)" }}>Lihat ›</span>
  </Link>
);

export default async function Beranda() {
  const sb = await supabaseServer();
  const today = wib(new Date());

  const { data: period } = await sb
    .from("periods").select("*").lte("start_on", today).gte("end_on", today).maybeSingle();

  if (!period) {
    return (
      <div className="card">
        <h1>Belum ada periode aktif</h1>
        <p className="muted">Periode dibuat otomatis saat pendaftaran. Cek tabel periods di Supabase.</p>
      </div>
    );
  }

  const awal = period.start_on + "T00:00:00+07:00";
  const akhir = period.end_on + "T23:59:59+07:00";
  const [{ data: version }, { data: cats }, { data: txs }, { data: masuk }, { data: accs }, { count: pending }] = await Promise.all([
    sb.from("budget_versions").select("id").lte("effective_from", period.start_on)
      .order("effective_from", { ascending: false }).limit(1).maybeSingle(),
    sb.from("categories").select("id,name,sort").eq("kind", "pengeluaran").order("sort"),
    sb.from("transactions")
      .select("id,amount,category_id,account_id,merchant,occurred_at,asset_id,fund_sources(kind)")
      .eq("status", "validated").eq("direction", "keluar")
      .gte("occurred_at", awal).lte("occurred_at", akhir)
      .order("occurred_at", { ascending: false }),
    sb.from("transactions").select("amount,income_type,occurred_at,account_id")
      .eq("status", "validated").eq("direction", "masuk")
      .gte("occurred_at", awal).lte("occurred_at", akhir),
    sb.from("accounts").select("id,name,kind,is_emergency_fund"),
    sb.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending"),
  ]);

  const [{ data: asetRaw }, kasInfo] = await Promise.all([sb.from("assets").select("*"), saldoAkun(sb)]);
  const totalAset = ((asetRaw ?? []) as Aset[]).reduce((a, x) => a + nilai(x), 0) + kasInfo.accs.reduce((a, x) => a + (kasInfo.saldo.get(x.id) ?? 0), 0);

  const { data: linesRaw } = version
    ? await sb.from("budget_lines").select("category_id,amount,trip_id").eq("version_id", version.id).eq("kind", "pengeluaran")
    : { data: [] as { category_id: string; amount: number; trip_id: string | null }[] };
  const lines = await terapkanTrip(sb, linesRaw ?? []);

  // Pengeluaran dari bonus/pencairan tidak mengurangi budget bulanan
  const semua = (txs ?? []) as unknown as Tx[];
  const dariGaji = semua.filter((t) => !t.fund_sources || t.fund_sources.kind === "gaji");
  const budget = new Map((lines ?? []).map((l) => [l.category_id, Number(l.amount)]));
  const terpakai = new Map<string, number>();
  dariGaji.forEach((t) => t.category_id && terpakai.set(t.category_id, (terpakai.get(t.category_id) ?? 0) + Number(t.amount)));
  const kat = new Map((cats ?? []).map((c) => [c.id, c.name]));
  const akun = new Map((accs ?? []).map((a) => [a.id, a.name]));

  const totalBudget = [...budget.values()].reduce((a, b) => a + b, 0);
  const totalPakai = dariGaji.reduce((a, t) => a + Number(t.amount), 0);
  const pemasukan = (masuk ?? [])
    .filter((m) => !["transfer_antar_akun", "pencairan_aset", "pengembalian_patungan"].includes(m.income_type ?? ""))
    .reduce((a, m) => a + Number(m.amount), 0);
  const gaji = (masuk ?? []).find((m) => m.income_type === "gaji_bulanan");

  // transaksi aset periode ini (pembelian/pencairan): bukan pengeluaran, tidak mengurangi budget
  const [{ data: txAset }, { data: asetNama }] = await Promise.all([
    sb.from("transactions").select("id,amount,occurred_at,asset_id,asset_action,asset_quantity,merchant")
      .eq("status", "validated").not("asset_id", "is", null).gte("occurred_at", awal).lte("occurred_at", akhir)
      .order("occurred_at", { ascending: false }),
    sb.from("assets").select("id,name,unit"),
  ]);
  const asetMap = new Map((asetNama ?? []).map((x) => [x.id, x]));
  const totalBeli = (txAset ?? []).filter((t) => t.asset_action === "beli").reduce((x, t) => x + Number(t.amount), 0);

  // ke mana uang masuk periode ini: pengeluaran, pembelian aset, tabungan dana darurat, sisa
  const { data: pindah } = await sb.from("transactions").select("amount,account_id,counter_account_id")
    .eq("status", "validated").eq("direction", "transfer").not("counter_account_id", "is", null)
    .gte("occurred_at", awal).lte("occurred_at", akhir);
  const darurat = new Set((accs ?? []).filter((a) => a.is_emergency_fund).map((a) => a.id));
  // bersih: yang masuk dana darurat dikurangi yang ditarik lagi (negatif = lebih banyak ditarik)
  const keDarurat = (pindah ?? []).reduce((a, t) => {
    const ke = darurat.has(t.counter_account_id as string), dari = darurat.has(t.account_id as string);
    return a + (ke === dari ? 0 : ke ? Number(t.amount) : -Number(t.amount));
  }, 0);
  // bayar tagihan kartu kredit: uang kas yang keluar, menutup belanja kartu periode lalu (tidak dihitung sebagai pengeluaran baru)
  const kartu = new Set((accs ?? []).filter((a) => a.kind === "kartu_kredit").map((a) => a.id));
  const bayarTransfer = (pindah ?? []).filter((t) => kartu.has(t.counter_account_id as string));
  const bayarMasuk = (masuk ?? []).filter((m) => m.income_type === "transfer_antar_akun" && kartu.has(m.account_id as string))
    .filter((m) => !bayarTransfer.some((t) => Number(t.amount) === Number(m.amount)));
  const bayarKartu = bayarTransfer.reduce((a, t) => a + Number(t.amount), 0) + bayarMasuk.reduce((a, m) => a + Number(m.amount), 0);
  const keluarNyata = semua.filter((t) => !t.asset_id);
  const dariBonus = keluarNyata.filter((t) => t.fund_sources && t.fund_sources.kind !== "gaji");
  const dariGajiNyata = keluarNyata.filter((t) => !t.fund_sources || t.fund_sources.kind === "gaji");
  const dalamBudget = dariGajiNyata.filter((t) => (t.category_id ? budget.get(t.category_id) ?? 0 : 0) > 0);
  const luarBudget = dariGajiNyata.filter((t) => !((t.category_id ? budget.get(t.category_id) ?? 0 : 0) > 0));
  const jml = (a: Tx[]) => a.reduce((x, t) => x + Number(t.amount), 0);
  const perNama = (a: Tx[]) => {
    const m = new Map<string, number>();
    a.forEach((t) => { const k = t.category_id ? kat.get(t.category_id) ?? "Lainnya" : "Tanpa kategori"; m.set(k, (m.get(k) ?? 0) + Number(t.amount)); });
    return [...m.entries()].sort((x, y) => y[1] - x[1]);
  };
  const rDalam = perNama(dalamBudget), rLuar = perNama(luarBudget), rBonus = perNama(dariBonus);
  // belanja pakai kartu periode ini belum mengeluarkan uang kas sampai tagihannya dibayar
  const belanjaKartu = jml([...dalamBudget, ...luarBudget].filter((t) => kartu.has(t.account_id)));
  const sisaUang = pemasukan - (jml(dalamBudget) + jml(luarBudget) - belanjaKartu) - totalBeli - keDarurat - bayarKartu;
  const pctMasuk = (v: number) => (pemasukan > 0 ? Math.max(0, Math.min(100, (v / pemasukan) * 100)) : 0);

  const msHari = 86_400_000;
  const total = Math.round((new Date(period.end_on).getTime() - new Date(period.start_on).getTime()) / msHari) + 1;
  const ke = Math.min(total, Math.max(1, Math.round((new Date(today).getTime() - new Date(period.start_on).getTime()) / msHari) + 1));
  const pakaiBudget = jml(dalamBudget);
  const persen = totalBudget ? Math.min(100, Math.round((pakaiBudget / totalBudget) * 100)) : 0;
  const d = new Date();
  const tglPanjang = `${HARI[new Date(today + "T12:00:00+07:00").getUTCDay()]}, ${d.toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" })}`;
  const hariIni = semua.filter((t) => wib(t.occurred_at) === today);
  const totalHariIni = hariIni.reduce((a, t) => a + Number(t.amount), 0);


  // grafik harian: di luar kategori tetap (keluarga, arisan, kuota)
  const TETAP = new Set(["Keluarga", "Arisan", "Kuota"]);
  const bukanTetap = (id: string | null) => !id || !TETAP.has(kat.get(id) ?? "");
  const budgetHarian = [...budget.entries()].filter(([id]) => bukanTetap(id)).reduce((a, [, v]) => a + v, 0) / total;
  const perHari = Array.from({ length: ke }, (_, i) => {
    const tglI = new Date(new Date(period.start_on).getTime() + i * msHari).toISOString().slice(0, 10);
    return dariGaji.filter((t) => bukanTetap(t.category_id) && wib(t.occurred_at) === tglI).reduce((a, t) => a + Number(t.amount), 0);
  });
  const yMax = Math.max(budgetHarian * 1.4, ...perHari, 1);
  const px = (i: number) => 12 + (total > 1 ? (294 / (total - 1)) * i : 0);
  const py = (v: number) => 90 - (v / yMax) * 70;
  const mb = (cats ?? []).find((c) => c.name.startsWith("Makan"));
  const mbBudget = mb ? budget.get(mb.id) ?? 0 : 0;
  const mbHariIni = mb ? hariIni.filter((t) => t.category_id === mb.id).reduce((a, t) => a + Number(t.amount), 0) : 0;
  const mbSebelum = mb ? (terpakai.get(mb.id) ?? 0) - mbHariIni : 0;
  const sisaHari = Math.max(1, total - ke + 1);
  const mbMaks = Math.max(0, Math.round((mbBudget - mbSebelum) / sisaHari));

  return (
    <>
      <div className="head">
        <div>
          <div className="sub">{tglPanjang} · periode {tgl(period.start_on)} – {tgl(period.end_on)}</div>
          <h1 style={{ fontSize: 19, fontWeight: 800, letterSpacing: "-.3px", marginTop: 2 }}>Halo, Sinta</h1>
        </div>
      </div>

      {(pending ?? 0) > 0 && (
        <Link href="/inbox" className="banner">
          <span>{pending} transaksi menunggu validasi</span>
          <span style={{ fontSize: 12 }}>Buka Inbox ›</span>
        </Link>
      )}

      <div className="hero">
        <div className="top"><span>Sisa budget pengeluaran</span><span>Hari ke-{ke} dari {total}</span></div>
        <div className="big">{rp(totalBudget - pakaiBudget)}</div>
        <div className="track"><i style={{ width: persen + "%" }} /></div>
        <div className="pair">
          <div className="box"><small>Pemasukan riil</small><b>{rp(pemasukan)}</b><em>{gaji ? `gaji masuk ${tgl(gaji.occurred_at)}` : "gaji belum tercatat"}</em></div>
          <div className="box"><small>Budget bulanan</small><b>{rp(totalBudget)}</b><em>terpakai {rp(pakaiBudget)}{jml(luarBudget) > 0 ? ` · di luar budget ${rp(jml(luarBudget))}` : ""}</em></div>
        </div>
      </div>

      <div className="card" style={{ padding: "12px 16px 8px" }}>
        <div className="line" style={{ paddingBottom: 6 }}>
          <h2>Sisa uang di rekening</h2>
          <h2>{rp(kasInfo.accs.filter((a) => a.kind !== "kartu_kredit").reduce((x, a) => x + (kasInfo.saldo.get(a.id) ?? 0), 0))}</h2>
        </div>
        {kasInfo.accs.map((a) => {
          const v = kasInfo.saldo.get(a.id) ?? 0;
          const cc = a.kind === "kartu_kredit";
          return (
            <div key={a.id} className="trow">
              <span style={{ fontSize: 12 }}>{a.name}{cc ? " (tagihan, belum dikurangkan)" : a.is_emergency_fund ? " (dana darurat)" : ""}</span>
              <b style={{ fontSize: 12, color: v < 0 ? "var(--red)" : undefined }}>{rp(v)}</b>
            </div>
          );
        })}
        <Link href="/aset/saldo" className="sub" style={{ display: "block", paddingTop: 6, fontWeight: 700, color: "var(--teal)" }}>Cocokkan saldo ›</Link>
      </div>

      {aset(totalAset)}

      {(totalBudget > 0) && (
        <div className="card">
          <div className="line"><h2>Pengeluaran harian</h2><span className="sub" style={{ fontSize: 10 }}>di luar keluarga, arisan, kuota</span></div>
          <svg viewBox="0 0 318 112" width="100%" role="img" aria-label={`Grafik pengeluaran harian, batas harian ${rp(budgetHarian)}`} style={{ display: "block" }}>
            <line x1="12" y1="90" x2="306" y2="90" stroke="#CFC9BA" strokeWidth="1" />
            <line x1="12" y1={py(budgetHarian)} x2="306" y2={py(budgetHarian)} stroke="#B3261E" strokeWidth="1.2" strokeDasharray="4 4" />
            <text x="306" y={py(budgetHarian) - 5} textAnchor="end" fontSize="9.5" fontWeight="600" fill="#B3261E">Batas harian {rp(budgetHarian)}</text>
            <polyline points={perHari.map((v, i) => `${px(i)},${py(v)}`).join(" ")} fill="none" stroke="#0B6B5D" strokeWidth="2" strokeLinejoin="round" />
            {perHari.map((v, i) => <circle key={i} cx={px(i)} cy={py(v)} r={i === ke - 1 ? 5 : 3} fill="#0B6B5D" stroke={i === ke - 1 ? "#fff" : "none"} strokeWidth="2" />)}
            <text x="12" y="106" fontSize="9.5" fill="#67635A">{tgl(period.start_on)}</text>
            <text x="306" y="106" textAnchor="end" fontSize="9.5" fill="#67635A">{tgl(period.end_on)}</text>
          </svg>
        </div>
      )}

      {mb && mbBudget > 0 && (
        <div className="card warn" style={{ background: "var(--amber-bg)", color: "var(--amber)" }}>
          <div className="line"><h2 style={{ color: "var(--amber)" }}>{mb.name}</h2><span className="tag" style={{ background: "#fff", color: "var(--amber)" }}>Pengingat harian</span></div>
          <div className="line"><span>Maks hari ini <b>{rp(mbMaks)}</b></span><span>Terpakai {rp(mbHariIni)}</span></div>
          <div className="bar" style={{ background: "#fff", height: 8 }}><i style={{ width: Math.min(100, mbMaks ? (mbHariIni / mbMaks) * 100 : 100) + "%", background: "#8A5A00" }} /></div>
          <div className="sub" style={{ color: "var(--amber)" }}>{mbHariIni > mbMaks ? `Lewat ${rp(mbHariIni - mbMaks)} dari batas hari ini.` : `Sisa ${rp(mbMaks - mbHariIni)} hari ini.`} Dihitung dari sisa budget {rp(mbBudget - mbSebelum)} ÷ {sisaHari} hari.</div>
        </div>
      )}

      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <div className="line" style={{ paddingBottom: 6 }}>
          <h2>Per kategori</h2>
          <span className="sub">{rp(pakaiBudget)} / {rp(totalBudget)}</span>
        </div>
        {(cats ?? []).map((c) => {
          const b = budget.get(c.id) ?? 0;
          const u = terpakai.get(c.id) ?? 0;
          const pct = b ? Math.min(100, (u / b) * 100) : 0;
          const lunas = b > 0 && u >= b;
          return (
            <Link key={c.id} href={`/kategori/${c.id}?p=${period.id}`} className="crow" style={{ display: "block", color: "inherit", textDecoration: "none" }}>
              <div className="line" style={{ fontSize: 12 }}>
                <b style={{ fontWeight: 600 }}>{c.name}</b>
                {lunas && u === b ? <span className="lunas">Lunas</span>
                  : <span className="sub" style={u > b ? { color: "var(--red)", fontWeight: 600 } : undefined}>{u.toLocaleString("id-ID")} / {b.toLocaleString("id-ID")}</span>}
              </div>
              <div className={`bar ${u > b ? "over" : lunas ? "full" : ""}`}><i style={{ width: pct + "%" }} /></div>
            </Link>
          );
        })}
      </div>

      <div className="card" style={{ padding: "12px 16px 8px" }}>
        <div className="line" style={{ paddingBottom: 6 }}><h2>Uang masuk, ke mana?</h2><span className="sub">periode ini</span></div>
        <div className="line" style={{ fontSize: 12 }}><b style={{ fontWeight: 600 }}>Pemasukan riil</b><b>{rp(pemasukan)}</b></div>
        <div className="line" style={{ fontSize: 12, paddingTop: 6 }}>
          <b>Total pengeluaran</b>
          <b>{rp(jml(dalamBudget) + jml(luarBudget))} <span className="sub">· {Math.round(pctMasuk(jml(dalamBudget) + jml(luarBudget)))}%</span></b>
        </div>
        <div className="sub" style={{ fontSize: 10 }}>Budget bulanan + di luar budget</div>
        {[
          { l: "Budget bulanan", v: jml(dalamBudget), c: "var(--teal)", n: "" },
          { l: "Di luar budget", v: jml(luarBudget), c: "#B3261E", n: rLuar.map(([k]) => k).join(", ") },
          { l: "Bayar kartu kredit", v: bayarKartu, c: "#6b4aa3", n: "tagihan belanja periode lalu" },
          { l: "Pembelian aset", v: totalBeli, c: "#8A5A00", n: "" },
          { l: keDarurat < 0 ? "Diambil dari dana darurat" : "Ditabung ke dana darurat", v: keDarurat, c: "#3b6fb6", n: keDarurat < 0 ? "menambah sisa" : "bersih, setelah dikurangi yang ditarik" },
        ].map((r) => (
          <div key={r.l} className="crow">
            <div className="line" style={{ fontSize: 12, alignItems: "baseline", gap: 8 }}><span style={{ minWidth: 0 }}>{r.l}{r.n && <span className="sub" style={{ display: "block", fontSize: 10 }}>{r.n}</span>}</span><b style={{ fontWeight: 600, whiteSpace: "nowrap", flexShrink: 0 }}>{rp(Math.abs(r.v))} <span className="sub">· {Math.round(pctMasuk(r.v))}%</span></b></div>
            <div className="bar"><i style={{ width: pctMasuk(r.v) + "%", background: r.c }} /></div>
          </div>
        ))}
        <div className="line" style={{ fontSize: 12, paddingTop: 8, borderTop: "1px solid var(--hair)", marginTop: 6 }}>
          <b>{sisaUang >= 0 ? "Sisa belum dialokasikan" : "Melebihi pemasukan periode ini"}</b>
          <b style={{ color: sisaUang >= 0 ? "var(--teal)" : "var(--red)" }}>{rp(Math.abs(sisaUang))}</b>
        </div>
        {belanjaKartu > 0 && (
          <div className="sub" style={{ fontSize: 10, paddingTop: 4 }}>Belanja pakai kartu {rp(belanjaKartu)} sudah masuk Budget bulanan tapi belum mengeluarkan uang, jadi tidak mengurangi sisa sampai tagihannya dibayar.</div>
        )}
        {jml(dariBonus) > 0 && (
          <div className="line" style={{ fontSize: 12, paddingTop: 6 }}>
            <span className="sub">Dibiayai bonus ({rBonus.map(([k]) => k).join(", ")}), tidak mengurangi sisa</span>
            <b style={{ fontWeight: 600 }}>{rp(jml(dariBonus))}</b>
          </div>
        )}
        <details className="opsi">
          <summary>Rincian pengeluaran ▾</summary>
          {([["Dalam budget bulanan", rDalam], ["Di luar budget", rLuar], ["Dibiayai bonus", rBonus]] as [string, [string, number][]][]).filter(([, r]) => r.length > 0).map(([jdl, r]) => (
            <div key={jdl}>
              <div className="sub" style={{ paddingTop: 6, fontWeight: 600 }}>{jdl}</div>
              {r.map(([n, v]) => <div key={n} className="trow"><span style={{ fontSize: 12 }}>{n}</span><b style={{ fontSize: 12 }}>{rp(v)}</b></div>)}
            </div>
          ))}
          {keluarNyata.length === 0 && <p className="sub" style={{ margin: "6px 0" }}>Belum ada pengeluaran.</p>}
        </details>
        <div className="sub" style={{ fontSize: 10, paddingTop: 6 }}>Pemasukan riil tidak termasuk transfer antar rekening, pencairan aset, dan uang kiriman teman untuk trip.</div>
      </div>

      <div>
        <div className="card" style={{ padding: "12px 16px 4px" }}>
          <div className="line" style={{ paddingBottom: 6 }}><h2>Transaksi aset</h2><h2>{rp(totalBeli)}</h2></div>
          {(txAset ?? []).length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada pembelian atau pencairan aset periode ini.</p>}
          {(txAset ?? []).map((t) => {
            const a = asetMap.get(t.asset_id as string);
            const beli = t.asset_action === "beli";
            return (
              <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
                <div>
                  <div style={{ fontSize: 12, fontWeight: 600 }}>{beli ? "Beli" : "Cairkan"} {a?.name ?? "aset"}</div>
                  <div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)}{t.asset_quantity ? ` · ${Number(t.asset_quantity)} ${a?.unit ?? ""}` : ""}</div>
                </div>
                <b style={{ fontSize: 12 }}>{beli ? "" : "+"}{rp(t.amount)}</b>
              </Link>
            );
          })}
          <div className="sub" style={{ fontSize: 10, paddingBottom: 8 }}>Tidak dihitung sebagai pengeluaran.</div>
        </div>
      </div>

      <div className="card" style={{ padding: "12px 16px 4px" }}>
        <div className="line" style={{ paddingBottom: 6 }}><h2>Hari ini</h2><h2>{rp(totalHariIni)}</h2></div>
        {hariIni.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada transaksi tervalidasi hari ini.</p>}
        {hariIni.map((t) => (
          <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
            <div>
              <div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Tanpa nama"}</div>
              <div className="sub" style={{ fontSize: 10 }}>{(t.category_id && kat.get(t.category_id)) || "Tanpa kategori"} · {akun.get(t.account_id)}</div>
            </div>
            <b style={{ fontSize: 12 }}>−{rp(t.amount)}</b>
          </Link>
        ))}
      </div>
    </>
  );
}
