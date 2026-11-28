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
