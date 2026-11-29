import Link from "next/link";
import { notFound } from "next/navigation";
import { supabaseServer } from "@/lib/supabase/server";
import { rp, tgl } from "@/lib/format";
import { porsi } from "@/lib/trip";
import { tambahPos, ubahPos, hapusPos, ubahTrip, hapusTrip, tambahAnggota, hapusAnggota, tambahLedger, hapusLedger, ubahLedger, tambahWon } from "../actions";

type Tx = { id: string; amount: number; my_share: number | null; split_with: string[] | null; merchant: string | null; occurred_at: string; trip_item_id: string | null; fund_sources: { label: string } | null };

export default async function TripDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ e?: string; tab?: string }> }) {
  const { id } = await params;
  const { e, tab } = await searchParams;
  const harian = tab === "harian";
  const sb = await supabaseServer();
  const { data: trip } = await sb.from("trips").select("*").eq("id", id).maybeSingle();
  if (!trip) notFound();
  const [{ data: items }, { data: txs }, { data: anggota }, { data: balik }, { data: ledger }, { data: wonRaw }] = await Promise.all([
    sb.from("trip_items").select("id,label,est_amount").eq("trip_id", id).order("sort").order("created_at"),
    sb.from("transactions").select("id,amount,my_share,split_with,merchant,occurred_at,trip_item_id,fund_sources(label)")
      .eq("trip_id", id).eq("status", "validated").eq("direction", "keluar").order("occurred_at", { ascending: false }),
    sb.from("trip_members").select("id,name,is_me").eq("trip_id", id).order("sort").order("created_at"),
    sb.from("transactions").select("id,trip_member_id,amount,merchant,occurred_at").eq("trip_id", id).eq("status", "validated").eq("direction", "masuk").eq("income_type", "pengembalian_patungan"),
    sb.from("trip_ledger").select("id,payer_member_id,occurred_on,item,trip_item_id,amount,amount_won,split_with,note").eq("trip_id", id).order("occurred_on", { ascending: false }),
    sb.from("trip_won").select("id,occurred_on,won,rupiah,sumber,note").eq("trip_id", id).order("occurred_on"),
  ]);
  const { data: pendingRaw } = await sb.from("transactions").select("id,merchant,amount,occurred_at,status,trip_item_id").eq("trip_id", id).eq("status", "pending").eq("direction", "keluar").order("occurred_at", { ascending: false });
  const pend = pendingRaw ?? [];
  const L = ledger ?? [];
  const W = wonRaw ?? [];
  const wonTukar = W.reduce((a, w) => a + Number(w.won), 0);
  const rpTukar = W.reduce((a, w) => a + Number(w.rupiah), 0);
  const kurs = wonTukar > 0 ? rpTukar / wonTukar : 0;
  const wonPakai = L.reduce((a, l) => a + Number(l.amount_won ?? 0), 0);
  const wonSisa = wonTukar - wonPakai;
  const won = (n: number) => "₩" + Math.round(n).toLocaleString("id-ID");
  const bagiAwalL = (l: { split_with: string[] | null }) => {
    const sw = l.split_with ?? [];
    const meM = (anggota ?? []).find((m) => m.is_me);
    if (sw.length === (anggota ?? []).length) return "rata";
    if (sw.length === 1) return sw[0] === meM?.id ? "saya" : `m:${sw[0]}`;
    return "rata";
  };
  const saya = (anggota ?? []).find((m) => m.is_me);
  const porsiL = (l: { amount: number; split_with: string[] }) => (saya && l.split_with.includes(saya.id) && l.split_with.length ? Number(l.amount) / l.split_with.length : 0);
  const rows = (txs ?? []) as unknown as Tx[];
  const real = (itemId: string | null) => rows.filter((t) => t.trip_item_id === itemId).reduce((a, t) => a + porsi(t), 0) + L.filter((l) => l.trip_item_id === itemId).reduce((a, l) => a + porsiL(l), 0);
  const est = (items ?? []).reduce((a, i) => a + Number(i.est_amount), 0);
  const realTotal = rows.reduce((a, t) => a + porsi(t), 0) + L.reduce((a, l) => a + porsiL(l), 0);
  const dibayar = rows.reduce((a, t) => a + Number(t.amount), 0) + L.reduce((a, l) => a + Number(l.amount), 0);
  // tagihan ke anggota: nominal ÷ jumlah yang ikut membagi (titipan = penuh), dikurangi pengembalian yang sudah masuk
  const tagih = (mid: string) =>
    rows.filter((t) => (t.split_with ?? []).includes(mid)).reduce((a, t) => a + Number(t.amount) / (t.split_with ?? [1]).length, 0) +
    L.filter((l) => saya && l.payer_member_id === saya.id && l.split_with.includes(mid)).reduce((a, l) => a + Number(l.amount) / l.split_with.length, 0);
  // yang dibayarin teman untuk saya: mengurangi tagihan ke teman itu
  const hutang = (mid: string) => L.filter((l) => l.payer_member_id === mid && saya && l.split_with.includes(saya.id)).reduce((a, l) => a + Number(l.amount) / l.split_with.length, 0);
  const sudah = (mid: string) => (balik ?? []).filter((b) => b.trip_member_id === mid).reduce((a, b) => a + Number(b.amount), 0);
  const grupSw = (sw: string[] | null) => (sw ?? []).some((x) => x !== saya?.id);
  const rowsGrup = rows.filter((t) => grupSw(t.split_with));
  const LGrup = L.filter((l) => grupSw(l.split_with));
  const sayaGrup = rowsGrup.reduce((a, t) => a + porsi(t), 0) + LGrup.reduce((a, l) => a + porsiL(l), 0);
  const dibayarGrup = rowsGrup.reduce((a, t) => a + Number(t.amount), 0) + LGrup.reduce((a, l) => a + Number(l.amount), 0);
  const tanpaPos = real(null);
  const teman = (anggota ?? []).filter((m) => !m.is_me);
  const tagihTeman = teman.reduce((a, m) => a + tagih(m.id), 0);
  const kembaliTeman = teman.reduce((a, m) => a + sudah(m.id), 0);
  const potongTeman = teman.reduce((a, m) => a + hutang(m.id), 0);
  const grupPos = (itemId: string | null) => rows.filter((t) => t.trip_item_id === itemId).reduce((a, t) => a + Number(t.amount), 0) + L.filter((l) => l.trip_item_id === itemId).reduce((a, l) => a + Number(l.amount), 0);
  const kpo = Number(trip.kas_per_orang ?? 0);
  const sayaSetor = trip.kas_saya_setor !== null && trip.kas_saya_setor !== undefined ? Number(trip.kas_saya_setor) : kpo;
  const selisih = est - realTotal;
  const hari = trip.start_on && trip.end_on ? Math.round((new Date(trip.end_on).getTime() - new Date(trip.start_on).getTime()) / 86_400_000) + 1 : 0;
  const periode = trip.start_on ? `${tgl(trip.start_on)}${trip.end_on && trip.end_on !== trip.start_on ? " – " + tgl(trip.end_on) : ""}${hari > 1 ? ` · ${hari} hari` : ""}` : "Tanggal belum diisi";

  return (
    <>
      <div className="head"><div><h1>{trip.name}</h1><div className="sub">{periode}</div></div><Link href="/liburan" className="btn link">Kembali</Link></div>
      {e && <p className="err">{e}</p>}

      <div className="hero">
        <div className="top"><span>Pengeluaran saya</span></div>
        <div className="big">{rp(realTotal)}</div>
        <div className="sub" style={{ color: "inherit", opacity: 0.85 }}>
          Estimasi {rp(est)} · {est > 0 ? (selisih >= 0 ? `sisa ${rp(selisih)}` : `lebih ${rp(-selisih)}`) : "belum ada estimasi"}
        </div>
        <div className="pair">
          <div className="box"><small>Total grup (yang kubayar)</small><b>{rp(dibayarGrup)}</b></div>
          <div className="box"><small>Ditagih ke teman</small><b>{rp(tagihTeman)}</b><em>{potongTeman > 0 ? `dikurangi dibayarin teman ${rp(potongTeman)} · ` : ""}{kembaliTeman > 0 ? `sudah diterima ${rp(kembaliTeman)} · ` : ""}sisa {rp(tagihTeman - potongTeman - kembaliTeman)}</em></div>
        </div>
      </div>

      <div className="card" style={{ padding: "12px 12px 10px" }}>
        <div className="line" style={{ paddingBottom: 2 }}><h2>Kas grup</h2><h2>{rp(kembaliTeman)}</h2></div>
        <div className="sub" style={{ fontSize: 10, paddingBottom: 8 }}>Uang bersama yang kamu pegang, bukan pemasukan. Disetor = sudah ditransfer ke kamu. Aktual = bagian tiap orang dari pengeluaran bersama saja (pengeluaran pribadi tidak masuk). Selisih = Disetor − Aktual.</div>
        {(() => {
          const n = (v: number) => Math.round(v).toLocaleString("id-ID");
          const warna = (sel: number) => (sel < 0 ? "var(--red, #c0392b)" : "var(--teal)");
          const sl = (sel: number) => (Math.abs(Math.round(sel)) < 1 ? "pas" : (sel < 0 ? "−" : "+") + n(Math.abs(sel)));
          const totAktual = sayaGrup + tagihTeman - potongTeman;
          const selTotal = kembaliTeman + sayaSetor - totAktual;
          const th = { textAlign: "right", fontWeight: 400, fontSize: 10, color: "var(--muted, #888)", padding: "0 0 4px" } as const;
          const td = { textAlign: "right", padding: "6px 0 2px", fontSize: 11, whiteSpace: "nowrap" } as const;
          return (
            <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
              <colgroup><col style={{ width: "19%" }} /><col style={{ width: "20%" }} /><col style={{ width: "20%" }} /><col style={{ width: "20%" }} /><col style={{ width: "21%" }} /></colgroup>
              <thead><tr><th style={{ ...th, textAlign: "left" }}>(Rp)</th><th style={th}>Plan</th><th style={th}>Disetor</th><th style={th}>Aktual</th><th style={th}>Selisih</th></tr></thead>
              <tbody>
                {saya && (
                  <tr style={{ borderTop: "1px solid var(--hair)" }}>
                    <td style={{ ...td, textAlign: "left" }}><b>Saya</b></td>
                    <td style={td}>{kpo > 0 ? n(kpo) : "-"}</td>
                    <td style={td}>{n(sayaSetor)}</td>
                    <td style={td}><b>{n(sayaGrup)}</b></td>
                    <td style={{ ...td, color: warna(sayaSetor - sayaGrup) }}><b>{sl(sayaSetor - sayaGrup)}</b></td>
                  </tr>
                )}
                {teman.map((m) => {
                  const aktual = tagih(m.id) - hutang(m.id);
                  const setor = sudah(m.id);
                  const sel = setor - aktual;
                  const setoran = (balik ?? []).filter((b) => b.trip_member_id === m.id);
                  return [
                    <tr key={m.id} style={{ borderTop: "1px solid var(--hair)" }}>
                      <td style={{ ...td, textAlign: "left" }}><b>{m.name}</b></td>
                      <td style={td}>{kpo > 0 ? n(kpo) : "-"}</td>
                      <td style={td}>{n(setor)}</td>
                      <td style={td}><b>{n(aktual)}</b></td>
                      <td style={{ ...td, color: warna(sel) }}><b>{sl(sel)}</b></td>
                    </tr>,
                    <tr key={m.id + "x"}>
                      <td colSpan={5} style={{ padding: "0 0 4px" }}>
                        {setoran.length > 0 && (
                          <details className="opsi">
                            <summary style={{ fontSize: 10 }}>Riwayat setoran ({setoran.length})</summary>
                            {setoran.map((b) => (
                              <Link key={b.id} href={`/transaksi/${b.id}`} className="trow" style={{ color: "inherit", textDecoration: "none", padding: "3px 0" }}>
                                <span className="sub" style={{ fontSize: 10 }}>Setor {tgl(b.occurred_at)}</span><span style={{ fontSize: 11 }}>+{rp(b.amount)}</span>
                              </Link>
                            ))}
                          </details>
                        )}
                      </td>
                    </tr>,
                  ];
                })}
                {teman.length > 0 && (
                  <tr style={{ borderTop: "2px solid var(--hair)" }}>
                    <td style={{ ...td, textAlign: "left" }}><b>Total</b></td>
                    <td style={td}><b>{kpo > 0 ? n(kpo * (teman.length + 1)) : "-"}</b></td>
                    <td style={td}><b>{n(kembaliTeman + sayaSetor)}</b></td>
                    <td style={td}><b>{n(totAktual)}</b></td>
                    <td style={{ ...td, color: warna(selTotal) }}><b>{sl(selTotal)}</b></td>
                  </tr>
                )}
              </tbody>
            </table>
          );
        })()}
        <div className="sub" style={{ fontSize: 10, paddingTop: 6 }}>Setoranmu dianggap sama dengan plan (bisa diubah di pengaturan trip: "Setoran saya"), baik uangmu dipegang sendiri atau dititip ke teman. Setoran baru: catat sebagai pemasukan, jenis "Uang dari teman", pilih nama temannya.</div>
      </div>

      <div className="seg" style={{ marginBottom: 8 }}>
        <Link href={`/liburan/${id}`} className={harian ? undefined : "on"}>Pos pengeluaran</Link>
        <Link href={`/liburan/${id}?tab=harian`} className={harian ? "on" : undefined}>Transaksi harian</Link>
      </div>

      {harian && (() => {
        const wib = (iso: string) => new Date(iso).toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
        const namaPos = (pid: string | null) => (items ?? []).find((i) => i.id === pid)?.label ?? "belum ada pos";
        type E = { key: string; tgl: string; judul: string; sub: string; nilai: number; dari?: number; masuk?: boolean; href?: string };
        const semuaE: E[] = [
          ...rows.map((t): E => ({ key: "t" + t.id, tgl: wib(t.occurred_at), judul: t.merchant ?? "Pengeluaran", sub: `${namaPos(t.trip_item_id)}${t.fund_sources ? ` · ${t.fund_sources.label}` : ""}`, nilai: porsi(t), dari: t.my_share !== null ? Number(t.amount) : undefined, href: `/transaksi/${t.id}` })),
          ...L.map((l): E => {
            const pb = (anggota ?? []).find((m) => m.id === l.payer_member_id);
            return { key: "l" + l.id, tgl: l.occurred_on, judul: l.item, sub: `${namaPos(l.trip_item_id)} · ${pb?.is_me ? "tunai olehmu" : `dibayarin ${pb?.name ?? "teman"}`}${Number(l.amount_won ?? 0) > 0 ? ` · ${won(Number(l.amount_won))}` : ""}`, nilai: porsiL(l), dari: Number(l.amount), href: `/liburan/${id}/ledger/${l.id}` };
          }),
          ...(balik ?? []).map((b): E => ({ key: "b" + b.id, tgl: wib(b.occurred_at), judul: b.merchant ?? "Uang dari teman", sub: `dari ${(anggota ?? []).find((m) => m.id === b.trip_member_id)?.name ?? "teman"} · bukan pengeluaran`, nilai: Number(b.amount), masuk: true, href: `/transaksi/${b.id}` })),
        ].sort((a, b) => a.tgl.localeCompare(b.tgl));
        const mulai = trip.start_on as string | null, selesai = trip.end_on as string | null;
        const bagian = [
          { nama: "Pre-holiday", ket: mulai ? `pembayaran sebelum ${tgl(mulai + "T12:00:00+07:00")}` : "", isi: semuaE.filter((x) => mulai && x.tgl < mulai) },
          { nama: "Selama liburan", ket: mulai ? `${tgl(mulai + "T12:00:00+07:00")}${selesai ? " – " + tgl(selesai + "T12:00:00+07:00") : ""}` : "semua transaksi (tanggal trip belum diisi)", isi: semuaE.filter((x) => !mulai || (x.tgl >= mulai && (!selesai || x.tgl <= selesai))) },
          { nama: "Setelah liburan", ket: selesai ? `setelah ${tgl(selesai + "T12:00:00+07:00")}` : "", isi: semuaE.filter((x) => selesai && x.tgl > selesai) },
        ].filter((b) => b.isi.length > 0);
        return (
          <>
            {bagian.map((b) => {
              const hari = [...new Set(b.isi.map((x) => x.tgl))];
              const total = b.isi.filter((x) => !x.masuk).reduce((a, x) => a + x.nilai, 0);
              return (
                <div key={b.nama} className="card" style={{ padding: "12px 16px 6px" }}>
                  <div className="line" style={{ paddingBottom: 2 }}><h2>{b.nama}</h2><h2>{rp(total)}</h2></div>
                  {b.ket && <div className="sub" style={{ fontSize: 10, paddingBottom: 6 }}>{b.ket} · porsiku</div>}
                  {hari.map((d) => {
                    const isi = b.isi.filter((x) => x.tgl === d);
                    const tot = isi.filter((x) => !x.masuk).reduce((a, x) => a + x.nilai, 0);
                    return (
                      <div key={d} style={{ borderTop: "1px solid var(--hair)", padding: "6px 0" }}>
                        <div className="line" style={{ fontSize: 11 }}><b>{tgl(d + "T12:00:00+07:00")}</b><span className="sub">{tot > 0 ? rp(tot) : ""}</span></div>
                        {isi.map((x) => {
                          const inner = (
                            <>
                              <div><div style={{ fontSize: 12 }}>{x.judul}</div><div className="sub" style={{ fontSize: 10 }}>{x.sub}</div></div>
                              <b style={{ fontSize: 12, color: x.masuk ? "var(--teal)" : undefined }}>{x.masuk ? "+" : ""}{rp(x.nilai)}{x.dari !== undefined && Math.round(x.dari) !== Math.round(x.nilai) ? <span className="sub" style={{ fontWeight: 400 }}> dari {rp(x.dari)}</span> : null}</b>
                            </>
                          );
                          return x.href
                            ? <Link key={x.key} href={x.href} className="trow" style={{ color: "inherit", textDecoration: "none" }}>{inner}</Link>
                            : <div key={x.key} className="trow">{inner}</div>;
                        })}
                      </div>
                    );
                  })}
                </div>
              );
            })}
            {bagian.length === 0 && <div className="card sub">Belum ada transaksi tervalidasi di trip ini.</div>}
            <div className="foot">Semua transaksi trip ini, urut tanggal: transaksi rekening, tunai/dibayarin teman, dan uang dari teman. Angka kanan = porsiku.</div>
          </>
        );
      })()}

      {!harian && (
        <>
      <div className="card" style={{ padding: "12px 16px 6px" }}>
        <h2 style={{ paddingBottom: 6 }}>Pos pengeluaran</h2>
        {(items ?? []).length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada pos. Tambahkan di bawah, mis. Tiket pesawat, Hotel, Makan, Transport.</p>}
        {(items ?? []).map((i) => {
          const r = real(i.id);
          const pct = Number(i.est_amount) > 0 ? Math.min(100, Math.round((r / Number(i.est_amount)) * 100)) : 0;
          const lebih = Number(i.est_amount) > 0 && r > Number(i.est_amount);
          const list = rows.filter((t) => t.trip_item_id === i.id);
          return (
            <details key={i.id} style={{ borderTop: "1px solid var(--hair)", padding: "8px 0" }}>
              <summary style={{ cursor: "pointer", listStyle: "none" }}>
                <div className="trow" style={{ border: 0, padding: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>{i.label}</span>
                  <b style={{ fontSize: 12, color: lebih ? "var(--red, #c0392b)" : undefined }}>{rp(r)} <span className="sub" style={{ fontWeight: 400 }}>/ {rp(i.est_amount)}</span></b>
                </div>
                {grupPos(i.id) !== r && <div className="sub" style={{ fontSize: 10, marginTop: 2 }}>Total grup {rp(grupPos(i.id))}</div>}
                <div style={{ height: 5, background: "var(--hair)", borderRadius: 3, marginTop: 5 }}>
                  <div style={{ width: `${pct}%`, height: 5, borderRadius: 3, background: lebih ? "var(--red, #c0392b)" : "var(--green, #2e8b57)" }} />
                </div>
              </summary>
              <div style={{ marginTop: 8 }}>
                {list.map((t) => (
                  <Link key={t.id} href={`/transaksi/${t.id}`} className="trow">
                    <div><div style={{ fontSize: 12 }}>{t.merchant ?? "Pengeluaran"}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)}{t.fund_sources ? ` · ${t.fund_sources.label}` : ""}</div></div>
                    <b style={{ fontSize: 12 }}>{rp(porsi(t))}{t.my_share !== null ? <span className="sub" style={{ fontWeight: 400 }}> dari {rp(t.amount)}</span> : null}</b>
                  </Link>
                ))}
                {L.filter((l) => l.trip_item_id === i.id).map((l) => {
                  const pb = (anggota ?? []).find((m) => m.id === l.payer_member_id);
                  return (
                    <Link key={l.id} href={`/liburan/${id}/ledger/${l.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
                      <div><div style={{ fontSize: 12 }}>{l.item}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(l.occurred_on)} · {pb?.is_me ? "tunai olehmu" : `dibayarin ${pb?.name ?? "teman"}`}</div></div>
                      <b style={{ fontSize: 12 }}>{rp(porsiL(l))}{Math.round(porsiL(l)) !== Math.round(Number(l.amount)) ? <span className="sub" style={{ fontWeight: 400 }}> dari {rp(l.amount)}</span> : null}</b>
                    </Link>
                  );
                })}
                {list.length === 0 && !L.some((l) => l.trip_item_id === i.id) && <p className="sub" style={{ fontSize: 10, margin: "0 0 6px" }}>Belum ada transaksi di pos ini.</p>}
              </div>
            </details>
          );
        })}
        {tanpaPos > 0 && (
          <div className="trow"><span style={{ fontSize: 12, fontWeight: 600 }}>Belum masuk pos</span><b style={{ fontSize: 12 }}>{rp(tanpaPos)}</b></div>
        )}
        {(items ?? []).length > 0 && (
          <details className="opsi" style={{ borderTop: "1px solid var(--hair)", paddingTop: 8 }}>
            <summary>Atur nama pos &amp; estimasi ▾</summary>
            {(items ?? []).map((i) => (
              <form key={i.id} action={ubahPos} style={{ display: "grid", gap: 6, padding: "8px 0", borderTop: "1px solid var(--hair)" }}>
                <input type="hidden" name="id" value={i.id} /><input type="hidden" name="trip_id" value={id} />
                <input name="label" defaultValue={i.label} className="fselect" style={{ width: "100%", minWidth: 0 }} aria-label="Nama pos" />
                <input name="est_amount" inputMode="numeric" defaultValue={Math.round(Number(i.est_amount))} className="fselect" style={{ width: "100%", minWidth: 0 }} aria-label="Estimasi (Rp)" placeholder="Estimasi Rp" />
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                  <button className="btn outline" style={{ width: "100%" }}>Simpan</button>
                  <button className="btn link" formAction={hapusPos} formNoValidate style={{ width: "100%" }}>Hapus pos</button>
                </div>
              </form>
            ))}
          </details>
        )}
        <form action={tambahPos} style={{ display: "grid", gap: 8, padding: "12px 0 8px", borderTop: "1px solid var(--hair)" }}>
          <input type="hidden" name="trip_id" value={id} />
          <div className="flabel">Tambah pos</div>
          <input name="label" placeholder="Nama pos (mis. Asuransi)" className="fselect" style={{ width: "100%", minWidth: 0 }} required />
          <input name="est_amount" inputMode="numeric" placeholder="Estimasi Rp" className="fselect" style={{ width: "100%", minWidth: 0 }} />
          <button className="btn block">Tambah pos</button>
        </form>
      </div>

      {tanpaPos > 0 && (
        <div className="card" style={{ padding: "12px 16px 6px" }}>
          <h2 style={{ paddingBottom: 6 }}>Transaksi belum masuk pos</h2>
          {rows.filter((t) => !t.trip_item_id).map((t) => (
            <Link key={t.id} href={`/transaksi/${t.id}`} className="trow">
              <div><div style={{ fontSize: 12 }}>{t.merchant ?? "Pengeluaran"}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)} · ketuk untuk pilih pos</div></div>
              <b style={{ fontSize: 12 }}>{rp(t.amount)}</b>
            </Link>
          ))}
        </div>
      )}

      {pend.length > 0 && (
        <div className="card" style={{ padding: "12px 16px 8px", border: "1px solid var(--amber, #c98a00)" }}>
          <div className="line" style={{ paddingBottom: 4 }}><h2>Belum divalidasi, belum dihitung</h2><h2>{rp(pend.reduce((a, t) => a + Number(t.amount), 0))}</h2></div>
          <div className="sub" style={{ fontSize: 10, paddingBottom: 6 }}>Transaksi yang sudah kamu arahkan ke trip ini tetapi masih Pending. Tekan untuk membuka, lalu Validasi supaya masuk perhitungan.</div>
          {pend.map((t) => (
            <Link key={t.id} href={`/transaksi/${t.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
              <div><div style={{ fontSize: 12, fontWeight: 600 }}>{t.merchant ?? "Pengeluaran"}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(t.occurred_at)} · {(items ?? []).find((i) => i.id === t.trip_item_id)?.label ?? "belum ada pos"}</div></div>
              <b style={{ fontSize: 12 }}>{rp(t.amount)}</b>
            </Link>
          ))}
        </div>
      )}

      {(W.length > 0 || wonPakai > 0) && (
        <div className="card" style={{ padding: "12px 16px 8px" }}>
          <div className="line" style={{ paddingBottom: 2 }}><h2>Uang tunai won</h2><h2 style={{ color: wonSisa < 0 ? "var(--red, #c0392b)" : undefined }}>{wonSisa < 0 ? "kurang " : "sisa "}{won(Math.abs(wonSisa))}</h2></div>
          <div className="sub" style={{ fontSize: 10, paddingBottom: 6 }}>Ditukar {won(wonTukar)} (Rp{Math.round(rpTukar).toLocaleString("id-ID")}{kurs > 0 ? ` · kurs rata-rata ${kurs.toLocaleString("id-ID", { maximumFractionDigits: 2 })}` : ""}) · terpakai {won(wonPakai)}{wonSisa > 0 && kurs > 0 ? ` · sisa setara ${rp(wonSisa * kurs)}` : ""}</div>
          <div className="flabel" style={{ paddingTop: 4 }}>Dari mana</div>
          {W.map((w) => (
            <Link key={w.id} href={`/liburan/${id}/won/${w.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
              <div><div style={{ fontSize: 12 }}>{w.sumber ?? "Penukaran won"}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(w.occurred_on + "T12:00:00+07:00")} · keluar {rp(w.rupiah)}</div></div>
              <b style={{ fontSize: 12, color: "var(--teal)" }}>+{won(Number(w.won))}</b>
            </Link>
          ))}
          <div className="flabel" style={{ paddingTop: 8 }}>Habis ke mana</div>
          {L.filter((l) => Number(l.amount_won ?? 0) > 0).map((l) => (
            <Link key={l.id} href={`/liburan/${id}/ledger/${l.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
              <div><div style={{ fontSize: 12 }}>{l.item}</div><div className="sub" style={{ fontSize: 10 }}>{tgl(l.occurred_on + "T12:00:00+07:00")} · {rp(l.amount)}</div></div>
              <b style={{ fontSize: 12 }}>−{won(Number(l.amount_won))}</b>
            </Link>
          ))}
          {wonPakai === 0 && <p className="sub" style={{ fontSize: 10, margin: "0 0 6px" }}>Belum ada belanja won. Isi "Nominal won" saat mencatat tunai di kartu di bawah.</p>}
          <details className="opsi">
            <summary>Tambah penukaran ▾</summary>
            <form action={tambahWon} style={{ display: "grid", gap: 8, paddingTop: 6 }}>
              <input type="hidden" name="trip_id" value={id} />
              <input name="won" inputMode="numeric" placeholder="Won yang didapat" className="fselect" required style={{ width: "100%" }} />
              <input name="rupiah" inputMode="numeric" placeholder="Rupiah yang keluar" className="fselect" required style={{ width: "100%" }} />
              <input name="sumber" placeholder="Sumber (mis. transfer ke Thesya)" className="fselect" style={{ width: "100%" }} />
              <input name="tanggal" type="date" required />
              <button className="btn outline block">Simpan</button>
            </form>
          </details>
        </div>
      )}

      <div className="card" style={{ padding: "12px 16px 8px" }}>
        <h2 style={{ paddingBottom: 6 }}>Dibayar tunai / dibayarin teman</h2>
        {L.length === 0 && <p className="sub" style={{ margin: "0 0 8px" }}>Belum ada. Untuk pengeluaran yang tidak lewat rekeningmu.</p>}
        {L.map((l) => {
          const pembayar = (anggota ?? []).find((m) => m.id === l.payer_member_id);
          return (
            <Link key={l.id} href={`/liburan/${id}/ledger/${l.id}`} className="trow" style={{ color: "inherit", textDecoration: "none" }}>
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{l.item}</div>
                <div className="sub" style={{ fontSize: 10 }}>{tgl(l.occurred_on)} · dibayar {pembayar?.is_me ? "tunai olehmu" : pembayar?.name}{porsiL(l) ? ` · porsiku ${rp(porsiL(l))}` : ""}</div>
              </div>
              <b style={{ fontSize: 12 }}>{rp(l.amount)}</b>
            </Link>
          );
        })}
        <details className="opsi">
          <summary>Tambah ▾</summary>
          <form action={tambahLedger} style={{ display: "grid", gap: 8, paddingTop: 6 }}>
            <input type="hidden" name="trip_id" value={id} />
            <input name="item" placeholder="Item (mis. Makan malam)" className="fselect" required style={{ width: "100%" }} />
            <input name="amount" inputMode="numeric" placeholder="Nominal Rp (kosongkan bila isi won)" className="fselect" style={{ width: "100%" }} />
            <input name="won" inputMode="numeric" placeholder="Nominal won (opsional)" className="fselect" style={{ width: "100%" }} />
            <select name="payer" required defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="" disabled>Dibayar oleh…</option>
              {(anggota ?? []).map((m) => <option key={m.id} value={m.id}>{m.is_me ? "Saya (tunai)" : m.name}</option>)}
            </select>
            <select name="bagi" defaultValue="rata" className="fselect" style={{ width: "100%" }}>
              <option value="rata">Dibagi sama rata semua anggota</option>
              <option value="saya">Hanya untuk saya</option>
            </select>
            <select name="trip_item_id" defaultValue="" className="fselect" style={{ width: "100%" }}>
              <option value="">Pos: belum dipilih</option>
              {(items ?? []).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
            </select>
            <input name="tanggal" type="date" required />
            <button className="btn outline block">Simpan</button>
          </form>
        </details>
        <div className="sub" style={{ fontSize: 10, paddingBottom: 6 }}>Tidak mengubah saldo rekening. Masuk ke porsimu dan mengurangi tagihan ke teman yang membayarkan.</div>
      </div>

      <div className="card" style={{ padding: "12px 16px 8px" }}>
        <h2 style={{ paddingBottom: 6 }}>Anggota & patungan</h2>
        {(anggota ?? []).map((m) => {
          const t = tagih(m.id) - hutang(m.id), b = sudah(m.id);
          return (
            <div key={m.id} className="trow">
              <div>
                <div style={{ fontSize: 12, fontWeight: 600 }}>{m.name}{m.is_me ? " (kamu)" : ""}</div>
                {!m.is_me && <div className="sub" style={{ fontSize: 10 }}>ditagih {rp(tagih(m.id))}{hutang(m.id) > 0 ? ` − dibayarin ${rp(hutang(m.id))}` : ""} · sudah dikirim teman {rp(b)}</div>}
              </div>
              {!m.is_me && (
                <form action={hapusAnggota} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <b style={{ fontSize: 12, color: t - b > 0 ? "var(--amber)" : "var(--green, #2e8b57)" }}>{t - b > 0 ? `sisa ${rp(t - b)}` : t - b < 0 ? `kamu utang ${rp(b - t)}` : "lunas"}</b>
                  <input type="hidden" name="id" value={m.id} /><input type="hidden" name="trip_id" value={id} />
                  <button className="btn link" aria-label={`Hapus ${m.name}`}>Hapus</button>
                </form>
              )}
            </div>
          );
        })}
        <form action={tambahAnggota} style={{ display: "grid", gap: 8, padding: "10px 0 6px", borderTop: "1px solid var(--hair)" }}>
          <input type="hidden" name="trip_id" value={id} />
          <input name="name" placeholder="Nama anggota (pisahkan koma: Nada, Thesya)" className="fselect" style={{ width: "100%", minWidth: 0 }} required />
          <button className="btn outline block">Tambah anggota</button>
        </form>
        <div className="sub" style={{ fontSize: 10, paddingBottom: 6 }}>Di Inbox pilih "Sama rata" untuk membagi, atau "Titipan" untuk belanjaan orang lain. Uang yang dikirim teman dicatat sebagai pemasukan jenis "Uang dari teman".</div>
      </div>

      <div className="card">
        <h2>Ubah trip</h2>
        <form action={ubahTrip} className="fgroup" style={{ gap: 8, marginTop: 8 }}>
          <input type="hidden" name="id" value={id} />
          <input name="name" defaultValue={trip.name} className="fselect" aria-label="Nama trip" />
          <div className="fgrid">
            <label>Mulai<input name="start_on" type="date" defaultValue={trip.start_on ?? ""} /></label>
            <label>Selesai<input name="end_on" type="date" defaultValue={trip.end_on ?? ""} /></label>
          </div>
          <label>Setoran saya (Rp, kosong = sama dengan plan)<input name="kas_saya_setor" inputMode="numeric" defaultValue={trip.kas_saya_setor !== null && trip.kas_saya_setor !== undefined ? Math.round(Number(trip.kas_saya_setor)) : ""} placeholder="mis. 2670000" /></label>
          <label>Kas per orang (Rp)<input name="kas_per_orang" inputMode="numeric" defaultValue={Math.round(Number(trip.kas_per_orang ?? 0)) || ""} placeholder="mis. 2670000" /></label>
          <button className="btn outline">Simpan</button>
          <button className="btn link" formAction={hapusTrip} formNoValidate>Hapus trip (transaksi tetap ada)</button>
        </form>
      </div>
      <div className="foot">Realisasi diambil dari transaksi tervalidasi yang dihubungkan ke trip ini di Inbox atau Edit transaksi.</div>
        </>
      )}
    </>
  );
}
