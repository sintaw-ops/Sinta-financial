import type { Row } from "./extract";
import type { PdfHasil, PdfTx } from "./sinarmas";
import { BULAN_PANJANG, counterDari, hariTerakhir, numEn, tglIso } from "./util";

const OWN_NAME = (process.env.OWN_NAME ?? "SINTA WULANDARI").toUpperCase();
const TGL = /^(\d{2}) ([A-Za-z]{3}) (\d{4})$/;
const JAM = /^(\d{2}):(\d{2})$/;
const AMT = /^[+-]\d[\d,]*$/;
const ID = /^\d{8}\|\d{4}\|/;
const FOOTER = /E-STATEMENT|PT Bank SMBC|Indonesia \(BI\)|DATE & TIME|Transaction ID \|/i;

export const adalahJenius = (rows: Row[]) =>
  rows.slice(0, 10).some((r) => r.some((i) => /E-STATEMENT/i.test(i.s))) && rows.slice(0, 40).some((r) => r.some((i) => /Total Wealth|Cashtag/i.test(i.s)));

export function parseJenius(rows: Row[]): PdfHasil {
  const h: PdfHasil = { bank: "Jenius", rekening: null, periode: null, saldoAwal: null, saldoAkhir: null, tx: [], gagal: [], pindahSendiri: 0, abaikan: 0 };
  for (const r of rows.slice(0, 40)) {
    const t = r.map((i) => i.s).join(" ");
    const per = t.match(/E-STATEMENT\s+([A-Za-z]+)\s+(\d{4})/i);
    if (per && BULAN_PANJANG[per[1].toLowerCase()] === undefined) {
      const en: Record<string, string> = { january: "01", february: "02", march: "03", april: "04", may: "05", june: "06", july: "07", august: "08", september: "09", october: "10", november: "11", december: "12" };
      const m = en[per[1].toLowerCase()];
      if (m) { const y = Number(per[2]); h.periode = { dari: `${y}-${m}-01`, sampai: `${y}-${m}-${hariTerakhir(y, Number(m))}` }; }
    }
    if (r[0]?.s === "Active Balance" && r.length >= 5) {
      const nom = r.filter((i) => /^[+-]?[\d,]+$/.test(i.s) && i.x > 200);
      if (nom.length >= 4) { h.saldoAwal = numEn(nom[0].s); h.saldoAkhir = numEn(nom[nom.length - 1].s); }
    }
  }

  type Blok = { tgl: string; jam: string | null; det: string[]; sisa: string[]; id: string | null; jenis: string | null; amt: string | null };
  const blok: Blok[] = [];
  let cur: Blok | null = null;
  for (const r of rows) {
    const teks = r.map((i) => i.s).join(" ");
    if (FOOTER.test(teks)) continue;
    const a = r[0];
    if (a && a.x < 40 && TGL.test(a.s) && r.some((i) => AMT.test(i.s) && i.x > 500)) {
      const m = a.s.match(TGL)!;
      cur = { tgl: tglIso(m[1], m[2], m[3]), jam: null, det: [], sisa: [], id: null, jenis: null, amt: null };
      blok.push(cur);
    } else if (a && a.x < 40 && !JAM.test(a.s)) { cur = null; continue; }
    if (!cur) continue;
    for (const it of r) {
      if (it.x < 40) { const j = it.s.match(JAM); if (j) cur.jam = `${j[1]}:${j[2]}`; }
      else if (AMT.test(it.s) && it.x > 500) cur.amt = it.s;
      else if (it.x >= 280 && it.x < 500) cur.jenis = (cur.jenis ? cur.jenis + " " : "") + it.s;
      else if (ID.test(it.s)) cur.id = it.s;
      else if (it.x >= 100 && it.x < 280) {
        if (cur.det.length === 0 || r[0].x < 40 && r.indexOf(it) <= 1) cur.det.push(it.s); else cur.sisa.push(it.s);
      }
    }
  }

  for (const b of blok) {
    if (!b.amt) { h.gagal.push(`${b.tgl} ${b.det.join(" ")}`.trim()); continue; }
    const jenis = (b.jenis ?? "").trim();
    const nama = b.det[0] ?? "";
    // pemindahan ke kartu/subkartu sendiri bukan transaksi di Active Balance yang perlu dihitung
    if (/Card Top up/i.test(jenis) || /Top Up SUBCARD/i.test(nama)) { h.abaikan = (h.abaikan ?? 0) + 1; h.abaikanNet = (h.abaikanNet ?? 0) + (b.amt.startsWith("+") ? 1 : -1) * numEn(b.amt); continue; }
    const amount = numEn(b.amt);
    const arah = b.amt.startsWith("+") ? "masuk" : "keluar";
    const sendiri = nama.toUpperCase() === OWN_NAME;
    const counter = sendiri ? counterDari(b.sisa.join(" ") + " " + b.det.join(" ")) : null;
    let direction: PdfTx["direction"] = arah;
    let incomeType: string | null = null;
    if (sendiri) {
      h.pindahSendiri++;
      if (arah === "keluar" && counter) direction = "transfer";
      else if (arah === "masuk") incomeType = "transfer_antar_akun";
    }
    h.tx.push({
      direction, amount, merchant: /Feesible/i.test(jenis) ? "Biaya Jenius" : nama || jenis || "Transaksi",
      note: [jenis, ...b.sisa.filter((s) => !/^\d+$/.test(s))].join(" ").trim().slice(0, 160),
      counterBank: direction === "transfer" ? counter : null, incomeType,
      occurredAt: `${b.tgl}T${b.jam ?? "12:00"}:00+07:00`, saldoSetelah: 0,
      dedupeKey: b.id ? `jenpdf:${b.id}` : `jenpdf:${b.tgl}:${b.jam}:${arah}:${amount}`,
    });
  }
  return h;
}
