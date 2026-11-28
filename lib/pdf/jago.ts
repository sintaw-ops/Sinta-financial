import type { Row } from "./extract";
import type { PdfHasil, PdfTx } from "./sinarmas";
import { BULAN_PANJANG, counterDari, hariTerakhir, numId, tglIso } from "./util";

const OWN_NAME = (process.env.OWN_NAME ?? "SINTA WULANDARI").toUpperCase();
const TGL = /^(\d{2}) ([A-Za-z]{3}) (\d{4})$/;
const JAM = /^(\d{2})\.(\d{2})$/;
const AMT = /^[+-]\d[\d.]*(,\d+)?$/;
const FOOTER = /Laporan Keuangan Bulanan|PT Bank Jago|merupakan peserta|www\.jago\.com|Tanggal & Waktu/i;

export const adalahJago = (rows: Row[]) =>
  rows.slice(0, 60).some((r) => r.some((i) => /Laporan Keuangan Bulanan/i.test(i.s))) && rows.slice(0, 80).some((r) => r.some((i) => /Jago/i.test(i.s)));

function parseJagoLama(rows: Row[]): PdfHasil {
  const h: PdfHasil = { bank: "Jago", rekening: null, periode: null, saldoAwal: null, saldoAkhir: null, tx: [], gagal: [], pindahSendiri: 0, abaikan: 0 };
  for (const r of rows.slice(0, 40)) {
    const t = r.map((i) => i.s).join(" ");
    const per = t.match(/Bulanan\s*-?\s*([A-Za-z]+)\s+(\d{4})/);
    if (per && BULAN_PANJANG[per[1].toLowerCase()]) {
      const m = Number(BULAN_PANJANG[per[1].toLowerCase()]), y = Number(per[2]);
      h.periode = { dari: `${y}-${String(m).padStart(2, "0")}-01`, sampai: `${y}-${String(m).padStart(2, "0")}-${hariTerakhir(y, m)}` };
    }
    if (/Saldo akhir pada/i.test(t)) { const n = [...r].reverse().find((i) => /^[\d.]+,\d{2}$/.test(i.s)); if (n) h.saldoAkhir = numId(n.s); }
  }

  type Blok = { tgl: string; jam: string | null; src: string[]; det: string[]; note: string[]; amt: string | null };
  const blok: Blok[] = [];
  let cur: Blok | null = null;
  for (const r of rows) {
    const teks = r.map((i) => i.s).join(" ");
    if (FOOTER.test(teks)) { continue; }
    const a = r[0];
    if (a && a.x < 30 && TGL.test(a.s) && r.some((i) => AMT.test(i.s) && i.x > 380 && i.x < 520)) {
      const m = a.s.match(TGL)!;
      cur = { tgl: tglIso(m[1], m[2], m[3]), jam: null, src: [], det: [], note: [], amt: null };
      blok.push(cur);
    } else if (a && a.x < 30 && !JAM.test(a.s)) { cur = null; continue; } // judul kantong / ringkasan
    if (!cur) continue;
    for (const it of r) {
      if (it.x < 30) { const j = it.s.match(JAM); if (j) cur.jam = `${j[1]}:${j[2]}`; }
      else if (AMT.test(it.s) && it.x > 380 && it.x < 520) cur.amt = it.s;
      else if (it.x >= 100 && it.x < 200) cur.src.push(it.s);
      else if (it.x >= 200 && it.x < 295) cur.det.push(it.s);
      else if (it.x >= 295 && it.x < 400) cur.note.push(it.s);
    }
  }

  for (const b of blok) {
    if (!b.amt) { h.gagal.push(`${b.tgl} ${b.src.join(" ")}`.trim()); continue; }
    const jenis = b.det.find((d) => !d.startsWith("ID#")) ?? "";
    const id = b.det.find((d) => d.startsWith("ID#"))?.slice(3).trim();
    if (/Kantong/i.test(jenis) || b.src.some((s) => /Pindah uang antar Kantong/i.test(s))) { h.abaikan = (h.abaikan ?? 0) + 1; h.abaikanNet = (h.abaikanNet ?? 0) + (b.amt.startsWith("+") ? 1 : -1) * numId(b.amt); continue; }
    const amount = numId(b.amt);
    const arah = b.amt.startsWith("+") ? "masuk" : "keluar";
    const nama = b.src[0] ?? "";
    const sisa = b.src.slice(1).join(" ");
    const sendiri = nama.toUpperCase() === OWN_NAME;
    const counter = sendiri ? counterDari(sisa) : null;
    let direction: PdfTx["direction"] = arah;
    let incomeType: string | null = null;
    if (sendiri) {
      h.pindahSendiri++;
      if (arah === "keluar" && counter) direction = "transfer";
      else if (arah === "masuk") incomeType = "transfer_antar_akun";
    }
    const merchant = /^Bunga$/i.test(nama) ? "Bunga Jago" : nama || jenis || "Transaksi";
    h.tx.push({
      direction, amount, merchant, note: b.note.join(" ").trim(), counterBank: sendiri ? counter : null, incomeType,
      occurredAt: `${b.tgl}T${b.jam ?? "12:00"}:00+07:00`, saldoSetelah: 0,
      dedupeKey: id ? `jagopdf:${id}` : `jagopdf:${b.tgl}:${b.jam}:${arah}:${amount}`,
    });
  }
  return h;
}

// ---------- Format baru (2026): kolom Tanggal | Sumber/Tujuan | Rincian Transaksi | Catatan | Jumlah | Saldo ----------
/** Kantong yang tidak ikut dihitung (bukan uang harian): saldo, transaksi, dan pindah dana ke/dari kantong ini dikeluarkan. */
export const KANTONG_DIKECUALIKAN = (process.env.JAGO_KANTONG_DIKECUALIKAN ?? "Regist,KMTR 25").split(",").map((x) => x.trim().toLowerCase()).filter(Boolean);
const dikecualikan = (n: string) => KANTONG_DIKECUALIKAN.includes(n.trim().toLowerCase());
const ADA_HEADER = (rows: Row[]) => rows.some((r) => r.some((i) => i.s === "Rincian Transaksi") && r.some((i) => i.s === "Jumlah"));
const AMT2 = /^[+-]\d[\d.]*(,\d+)?$/;
const REK = /\d{6,}|•|^(GoPay|OVO|Dana|ShopeePay|LinkAja)$|^(Bank |Jago |Seabank|Mandiri|BCA|BNI|BRI|Permata|BTPN|CIMB|Allo|Blu |Krom|Neo)/i;

export function parseJago(rows: Row[]): PdfHasil {
  if (!ADA_HEADER(rows)) return parseJagoLama(rows);
  const head = rows.find((r) => r.some((i) => i.s === "Rincian Transaksi") && r.some((i) => i.s === "Jumlah"))!;
  const D = head.find((i) => i.s === "Rincian Transaksi")!.x;
  const N = head.find((i) => i.s === "Catatan")?.x ?? D + 100;

  const h: PdfHasil = { bank: "Jago", rekening: null, periode: null, saldoAwal: null, saldoAkhir: null, tx: [], gagal: [], pindahSendiri: 0, abaikan: 0, abaikanNet: 0 };
  for (const r of rows.slice(0, 80)) {
    const t = r.map((i) => i.s).join(" ");
    const per = t.match(/Bulanan\s*-?\s*([A-Za-z]+)\s+(\d{4})/);
    if (per && BULAN_PANJANG[per[1].toLowerCase()] && !h.periode) {
      const m = Number(BULAN_PANJANG[per[1].toLowerCase()]), y = Number(per[2]);
      h.periode = { dari: `${y}-${String(m).padStart(2, "0")}-01`, sampai: `${y}-${String(m).padStart(2, "0")}-${hariTerakhir(y, m)}` };
    }
    if (/Saldo akhir pada/i.test(t) && h.saldoAkhir === null) { const n = [...r].reverse().find((i) => /^[\d.]+,\d{2}$/.test(i.s)); if (n) h.saldoAkhir = numId(n.s); }
    // baris total semua kantong: "saldo awal | saldo akhir" tanpa label di kolom kiri
    if (h.saldoAwal === null && r.length === 2 && r.every((i) => /^[\d.]+,\d{2}$/.test(i.s))) h.saldoAwal = numId(r[0].s);
  }

  // ringkasan per kantong: saldo awal/akhir kantong yang dikecualikan
  const NUM = /^[\d.]+,\d{2}$/;
  const kec = { nama: [] as string[], awal: 0, akhir: 0 };
  const sudah = new Set<string>();
  for (const r of rows) {
    if (r.length >= 5 && r[0].x < 40 && r[1]?.s === "IDR" && dikecualikan(r[0].s) && !sudah.has(r[0].s)) {
      const n = r.filter((i, k) => k >= 2 && NUM.test(i.s.replace(/^[+-]/, "")));
      if (n.length >= 2) { sudah.add(r[0].s); kec.nama.push(r[0].s); kec.awal += numId(n[0].s); kec.akhir += numId(n[n.length - 1].s); }
    }
  }
  if (kec.nama.length) {
    if (h.saldoAwal !== null) h.saldoAwal = Math.round((h.saldoAwal - kec.awal) * 100) / 100;
    if (h.saldoAkhir !== null) h.saldoAkhir = Math.round((h.saldoAkhir - kec.akhir) * 100) / 100;
    h.dikecualikan = kec;
  }

  type Blok = { tgl: string; jam: string | null; src: string[]; det: string[]; note: string[]; amt: string | null; kantong: string };
  const blok: Blok[] = [];
  let cur: Blok | null = null;
  let kantong = "";
  for (const r of rows) {
    const teks = r.map((i) => i.s).join(" ");
    if (r[0] && r[0].x < 40 && r.some((i) => i.s === "Saldo Sebelumnya") && !/^Nama Kantong$/i.test(r[0].s)) kantong = r[0].s;
    if (FOOTER.test(teks) && !TGL.test(r[0]?.s ?? "")) continue;
    const a = r[0];
    if (a && a.x < 40 && TGL.test(a.s) && r.some((i) => AMT2.test(i.s))) {
      const m = a.s.match(TGL)!;
      cur = { tgl: tglIso(m[1], m[2], m[3]), jam: null, src: [], det: [], note: [], amt: null, kantong };
      blok.push(cur);
    } else if (a && a.x < 40 && !JAM.test(a.s)) { cur = null; continue; }
    else if (a && a.x >= 40 && a.x < D - 10 && !cur) continue;
    if (!cur) continue;
    for (const it of r) {
      if (it.x < 40) { const j = it.s.match(JAM); if (j) cur.jam = `${j[1]}:${j[2]}`; }
      else if (AMT2.test(it.s) && it.x > N + 40) cur.amt = it.s;
      else if (/^[\d.]+,\d{2}$/.test(it.s) && it.x > N + 150) continue; // saldo
      else if (it.x < D - 5) cur.src.push(it.s);
      else if (it.x < N - 5) cur.det.push(it.s);
      else if (it.x < N + 100) cur.note.push(it.s);
    }
  }

  for (const b of blok) {
    if (!b.amt) { h.gagal.push(`${b.tgl} ${b.src.join(" ")}`.trim()); continue; }
    const jenis = b.det.find((d) => !d.startsWith("#ID") && !d.startsWith("ID#")) ?? "";
    const id = b.det.find((d) => d.startsWith("#ID"))?.slice(3).trim() ?? b.det.find((d) => d.startsWith("ID#"))?.slice(3).trim();
    const amount = numId(b.amt);
    const arah = b.amt.startsWith("+") ? "masuk" : "keluar";
    // semua yang terjadi di dalam kantong yang dikecualikan tidak dihitung
    if (dikecualikan(b.kantong)) { h.abaikan = (h.abaikan ?? 0) + 1; continue; }
    const pindah = /Uang Kantong/i.test(jenis) || b.src.some((s) => /Pindah uang antar Kantong/i.test(s));
    // pindah dana antara kantong yang dihitung dan kantong yang dikecualikan = uang keluar/masuk dari saldo yang dilacak
    if (pindah && dikecualikan(b.src[0] ?? "")) {
      const nm = b.src[0].trim();
      h.tx.push({
        direction: arah === "keluar" ? "transfer" : "masuk", amount, merchant: arah === "keluar" ? `Ke kantong ${nm}` : `Dari kantong ${nm}`,
        note: "Pindah antar kantong (dikecualikan)", counterBank: null, incomeType: arah === "masuk" ? "transfer_antar_akun" : null,
        occurredAt: `${b.tgl}T${b.jam ?? "12:00"}:00+07:00`, saldoSetelah: 0,
        dedupeKey: id ? `jagopdf:${id}` : `jagopdf:${b.tgl}:${b.jam}:${arah}:${amount}`,
      });
      continue;
    }
    if (pindah) {
      h.abaikan = (h.abaikan ?? 0) + 1; h.abaikanNet = (h.abaikanNet ?? 0) + (arah === "masuk" ? amount : -amount); continue;
    }
    // nama: baris pertama, plus lanjutan nama yang terpotong (bukan nomor rekening/bank)
    let nama = b.src[0] ?? "";
    let k = 1;
    while (k < b.src.length && k <= 2 && !REK.test(b.src[k]) && (nama.endsWith(",") || k === 1 && !/^(Transfer|Bunga)/i.test(jenis) && !REK.test(b.src[k]) && /QRIS|POS|Pembayaran/i.test(jenis))) { nama += " " + b.src[k]; k++; }
    const sisa = b.src.slice(k).join(" ");
    const sendiri = nama.trim().toUpperCase() === OWN_NAME;
    const counter = sendiri ? counterDari(sisa) : null;
    let direction: PdfTx["direction"] = arah;
    let incomeType: string | null = null;
    if (sendiri) {
      h.pindahSendiri++;
      if (arah === "keluar" && counter) direction = "transfer";
      else if (arah === "masuk") incomeType = "transfer_antar_akun";
    }
    h.tx.push({
      direction, amount, merchant: /^Bunga$/i.test(nama) ? "Bunga Jago" : nama.trim() || jenis || "Transaksi",
      note: [jenis !== "Transfer Masuk" && jenis !== "Transfer Keluar" ? jenis : "", ...b.note].filter(Boolean).join(" ").trim().slice(0, 160),
      counterBank: sendiri ? counter : null, incomeType,
      occurredAt: `${b.tgl}T${b.jam ?? "12:00"}:00+07:00`, saldoSetelah: 0,
      dedupeKey: id ? `jagopdf:${id}` : `jagopdf:${b.tgl}:${b.jam}:${arah}:${amount}`,
    });
  }
  return h;
}
