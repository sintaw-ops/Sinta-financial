import type { Row } from "./extract";
import { counterDari } from "./util";

const OWN_NAME = (process.env.OWN_NAME ?? "SINTA WULANDARI").toUpperCase();
const BULAN: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", mei: "05", may: "05", jun: "06", jul: "07",
  agu: "08", aug: "08", agt: "08", sep: "09", okt: "10", oct: "10", nov: "11", des: "12", dec: "12",
};
const NOM = /^\d{1,3}(,\d{3})*\.\d{2}$/;
const num = (s: string) => Number(s.replace(/,/g, ""));

export type PdfTx = {
  direction: "keluar" | "masuk" | "transfer"; amount: number; occurredAt: string; merchant: string;
  note: string; dedupeKey: string; counterBank: string | null; incomeType: string | null; saldoSetelah: number;
};
export type PdfHasil = {
  bank: "Sinarmas" | "Jago" | "Jenius"; rekening: string | null; periode: { dari: string; sampai: string } | null;
  saldoAwal: number | null; saldoAkhir: number | null; tx: PdfTx[]; gagal: string[]; pindahSendiri: number; abaikan?: number; abaikanNet?: number; dikecualikan?: { nama: string[]; awal: number; akhir: number };
};

export const adalahSinarmas = (rows: Row[]) =>
  rows.slice(0, 30).some((r) => r.some((i) => /Tabungan Simas|STATEMEN\s*REKENING|Bank Sinarmas/i.test(i.s)));

export function parseSinarmas(rows: Row[]): PdfHasil {
  const hasil: PdfHasil = { bank: "Sinarmas", rekening: null, periode: null, saldoAwal: null, saldoAkhir: null, tx: [], gagal: [], pindahSendiri: 0 };
  // kepala: nomor rekening & periode
  for (const r of rows.slice(0, 30)) {
    const t = r.map((i) => i.s).join(" ");
    const per = t.match(/(\d{2})\/(\d{2})\/(\d{4})\s*s\/d\s*(\d{2})\/(\d{2})\/(\d{4})/);
    if (per) hasil.periode = { dari: `${per[3]}-${per[2]}-${per[1]}`, sampai: `${per[6]}-${per[5]}-${per[4]}` };
    const rek = r.find((i) => /^\d{9,12}$/.test(i.s) && i.x > 400);
    if (rek && !hasil.rekening) hasil.rekening = rek.s;
  }

  type Blok = { tgl: string; ket: string[]; det: string[]; nominal: number[] };
  const blok: Blok[] = [];
  let sekarang: Blok | null = null;
  let prev: number | null = null;
  for (const r of rows) {
    const teks = r.map((i) => i.s).join(" ");
    if (/MOVEMENT TOTALS/i.test(teks)) { sekarang = null; continue; }
    const aw = r.find((i) => /BALANCE AT PERIOD/i.test(i.s));
    if (aw) { const n = r.find((i) => NOM.test(i.s)); if (n) { hasil.saldoAwal = num(n.s); prev = hasil.saldoAwal; } continue; }
    const d = r[0] && r[0].x < 45 ? r[0].s.match(/^(\d{2}) ([A-Za-z]{3}) (\d{4})$/) : null;
    if (d && BULAN[d[2].toLowerCase()]) {
      sekarang = { tgl: `${d[3]}-${BULAN[d[2].toLowerCase()]}-${d[1]}`, ket: [], det: [], nominal: [] };
      blok.push(sekarang);
    }
    if (!sekarang) continue;
    for (const it of r) {
      if (NOM.test(it.s) && it.x > 330) sekarang.nominal.push(num(it.s));
      else if (it.x >= 60 && it.x < 200 && !/^\d{2} [A-Za-z]{3} \d{4}$/.test(it.s)) sekarang.ket.push(it.s);
      else if (it.x >= 200 && it.x < 330) sekarang.det.push(it.s);
    }
  }

  for (const b of blok) {
    if (b.nominal.length < 2 || prev === null) { hasil.gagal.push(`${b.tgl} ${b.ket.join(" ")}`.trim()); continue; }
    const saldo = b.nominal[b.nominal.length - 1];
    const amount = b.nominal[0];
    const delta = Math.round((saldo - prev) * 100) / 100;
    if (Math.abs(Math.abs(delta) - amount) > 0.01) { hasil.gagal.push(`${b.tgl} ${b.ket.join(" ")} (saldo tidak cocok)`.trim()); prev = saldo; continue; }
    prev = saldo;
    const arah = delta > 0 ? "masuk" : "keluar";
    const nama = b.det.find((x) => /[A-Za-z]/.test(x) && !/^PT |Bank/i.test(x)) ?? "";
    const bankLawan = b.det.join(" ");
    const milikSendiri = nama.toUpperCase() === OWN_NAME;
    const counter = counterDari(bankLawan);
    const ket = b.ket.join(" ").trim();
    let direction: PdfTx["direction"] = arah;
    let incomeType: string | null = null;
    if (milikSendiri) {
      hasil.pindahSendiri++;
      if (arah === "keluar" && counter) direction = "transfer";
      else if (arah === "masuk") incomeType = "transfer_antar_akun";
    }
    hasil.tx.push({
      direction, amount, occurredAt: `${b.tgl}T12:00:00+07:00`,
      merchant: nama || ket || "Transaksi", note: ket, counterBank: milikSendiri ? counter : null, incomeType,
      dedupeKey: `snmpdf:${b.tgl}:${saldo.toFixed(2)}:${amount.toFixed(2)}`, saldoSetelah: saldo,
    });
  }
  hasil.saldoAkhir = hasil.tx.length ? hasil.tx[hasil.tx.length - 1].saldoSetelah : hasil.saldoAwal;
  return hasil;
}
