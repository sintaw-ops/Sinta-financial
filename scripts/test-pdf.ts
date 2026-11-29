import assert from "node:assert/strict";
import { parseSinarmas, adalahSinarmas } from "../lib/pdf/sinarmas";
import type { Row } from "../lib/pdf/extract";

// baris sintetis (tanpa data asli) meniru posisi kolom mutasi Sinarmas
const r = (...x: [number, string][]): Row => x.map(([x, s]) => ({ x, s }));
const rows: Row[] = [
  r([393, "KCP Contoh"], [14, "STATEMEN"], [75, "REKENING"]),
  r([401, "Tanggal"], [442, "01/09/2026 s/d 30/09/2026"]),
  r([380, "No. Rekening"], [442, "0011223344"]),
  r([400, "Kategori"], [442, "Tabungan Simas Digital"]),
  r([74, "BALANCE AT PERIOD"], [548, "100,000.00"]),
  r([23, "04 Sep 2026"], [74, "BI Fast Payment Cr"], [216, "Budi Contoh"], [463, "50,000.00"], [548, "150,000.00"]),
  r([216, "PT Bank Contoh"]),
  r([23, "05 Sep 2026"], [74, "BI Fast Payment Dr"], [216, "SINTA WULANDARI"], [365, "100,000.00"], [548, "50,000.00"]),
  r([216, "PT Bank Jago Tbk"]),
  r([23, "06 Sep 2026"], [74, "Rusak"], [365, "999.00"], [548, "50,000.00"]),
  r([74, "MOVEMENT TOTALS"]),
];
assert.ok(adalahSinarmas(rows));
const h = parseSinarmas(rows);
assert.equal(h.saldoAwal, 100000);
assert.equal(h.tx.length, 2);
assert.equal(h.tx[0].direction, "masuk");
assert.equal(h.tx[1].direction, "transfer");
assert.equal(h.tx[1].counterBank, "Jago");
assert.equal(h.gagal.length, 1); // selisih saldo tidak cocok → ditandai, tidak ditebak
assert.deepEqual(h.periode, { dari: "2026-09-01", sampai: "2026-09-30" });
console.log("ok pdf sinarmas");

// ---- Jago & Jenius (data sintetis) ----
import { parseJago, adalahJago } from "../lib/pdf/jago";
import { parseJenius, adalahJenius } from "../lib/pdf/jenius";
const R = (...c: [number, string][]) => c.map(([x, s]) => ({ x, s }));
const ok2 = (c: boolean, m: string) => { if (!c) { console.error("GAGAL:", m); process.exit(1); } else console.log("ok -", m); };

const jago = [
  R([20, "Laporan Keuangan Bulanan Maret 2026"]), R([20, "Bank Jago"]),
  R([20, "Saldo akhir pada 31 Mar 2026"], [540, "1.000.000,00"]),
  R([20, "Kantong Utama"], [318, "Saldo Sebelumnya"], [538, "500.000,00"]),
  R([19, "03 Mar 2026"], [107, "WARUNG ABC"], [203, "Pembayaran dengan"], [450, "-25.000,00"], [540, "475.000,00"]),
  R([19, "12.30"], [203, "ID# 260303-AAAA-BBBBBB"]),
  R([19, "04 Mar 2026"], [107, "Pindah uang antar Kantong"], [203, "Tambah Uang Kantong"], [450, "-10.000,00"], [540, "465.000,00"]),
  R([19, "10.00"], [203, "ID# 260304-CCCC-DDDDDD"]),
  R([19, "05 Mar 2026"], [107, "TEMAN"], [203, "Transfer Masuk"], [450, "+100.000,00"], [540, "565.000,00"]),
  R([19, "09.15"], [203, "ID# 260305-EEEE-FFFFFF"]),
  R([20, "www.jago.com"]),
];
ok2(adalahJago(jago), "Jago terdeteksi");
const jh = parseJago(jago);
ok2(jh.tx.length === 2 && jh.abaikan === 1, "Jago: 2 transaksi, 1 pindah kantong dilewati");
ok2(jh.tx[0].direction === "keluar" && jh.tx[0].amount === 25000 && jh.tx[0].dedupeKey === "jagopdf:260303-AAAA-BBBBBB", "Jago: keluar 25.000 + ID");
ok2(jh.tx[1].direction === "masuk" && jh.tx[1].amount === 100000, "Jago: masuk 100.000");
ok2(jh.saldoAkhir === 1000000 && jh.periode?.sampai === "2026-03-31", "Jago: saldo akhir & periode");

const jen = [
  R([100, "E-STATEMENT March 2026"]), R([27, "Total Wealth"]),
  R([27, "Active Balance"], [250, "1,000"], [330, "500"], [410, "200"], [490, "1,300"]),
  R([27, "01 Mar 2026"], [107, "KOPI X"], [540, "-20,000"]),
  R([27, "10:05"], [107, "QR"]),
  R([107, "20260301|0001|ABCD|1234"], [287, "QR Payment Db"]),
  R([27, "02 Mar 2026"], [107, "SINTA WULANDARI"], [540, "+300,000"]),
  R([27, "11:00"], [107, "PT. BANK SINARMAS"]),
  R([107, "20260302|0001|EFGH|5678"], [287, "Cr Bifast Incoming"]),
  R([27, "03 Mar 2026"], [107, "Top Up SUBCARD"], [540, "-50,000"]),
  R([27, "12:00"], [107, "x"]),
  R([107, "20260303|0001|IJKL|9"], [287, "Card Top up"]),
];
ok2(adalahJenius(jen), "Jenius terdeteksi");
const nh = parseJenius(jen);
ok2(nh.tx.length === 2 && nh.abaikan === 1, "Jenius: 2 transaksi, 1 top up kartu dilewati");
ok2(nh.tx[1].incomeType === "transfer_antar_akun" && nh.tx[1].amount === 300000, "Jenius: masuk dari Sinarmas = transfer antar akun");
ok2(nh.saldoAwal === 1000 && nh.saldoAkhir === 1300, "Jenius: saldo awal/akhir");
