// Tes parser dengan contoh anonim (nama, nomor rekening, dan referensi sudah diganti).
import assert from "node:assert/strict";
import { parseEmail } from "../lib/email/parsers";

const sinarmasCare = `
Email Notifikasi
Kepada Bapak/Ibu Nasabah yang terhomat,
Terima Kasih atas kepercayaan Anda menggunakan Layanan Email Notifikasi Bank Sinarmas
Dengan ini kami beritahukan mengenai adanya transaksi transfer masuk dengan keterangan sebagai berikut :
 Tanggal                : 25-11-2026
 Ke Nomor Rekening      : ***0000
 Pengirim               : ***0001 PT CONTOH PERUSAHAAN
 Nilai Transaksi        : IDR 14,510,423.00
 Jenis Transaksi        : Auto Transfer Credit
 Nomor Referensi        : DT0000000000.0000001
Untuk informasi lebih lanjut, Silahkan menghubungi Bank Sinarmas CARE
 Date                    : 25-11-2026
`;

const sinarmasTf = (to: string) => `
Transfer berhasil!
Hi Sinta Wulandari,
ID transaksi
FT00000X00AA
Tanggal transaksi
25 Nov 2026 06:42:19 WIB
Dari
Sinta Wulandari - BANK SINARMAS - *****00000
Dibayarkan ke
${to}
Catatan
-
Nominal
Rp250.000
Total
Rp250.000
SimobiPlus adalah aplikasi mobile banking dari Bank Sinarmas.
`;

const jago = (ke: string, bank: string, jml: string) => `
Halo Sinta Wulandari,
Terima kasih sudah bertransaksi dengan Jago! Kamu baru saja melakukan transfer uang, berikut rinciannya:
Ringkasan transaksi
Dari              MA • 100000000001
Ke                ${ke}
                  ${bank} • 100000000002
Jumlah            ${jml}
Tanggal transaksi 26 November 2026 13:05 WIB
Cek detil riwayat transaksi di aplikasi Jago
Dari nabung, transaksi, hingga investasi, lakukan dengan caramu sendiri.
`;

const jenius = `
Hi Sinta Wulandari,
Thank you for using Jenius Credit Card. You've just made a transaction with
Card number: 400000******0000
Merchant: APPLE.COM/BILL ITUNES.COM IE
Transaction date & time: 27 NOV 2026 09:53:22 WIB
Total: IDR 75,000.00
If you not do this transaction, please immediately call 1500 365.
`;

let n = 0;
const ok = (name: string, fn: () => void) => { fn(); n++; console.log("ok", name); };

ok("Sinarmas transfer masuk (gaji)", () => {
  const p = parseEmail(sinarmasCare)!;
  assert.equal(p.bank, "sinarmas");
  assert.equal(p.direction, "masuk");
  assert.equal(p.amount, 14510423);
  assert.equal(p.merchant, "PT CONTOH PERUSAHAAN");
  assert.equal(p.dedupeKey, "snm:DT0000000000.0000001");
  assert.equal(p.occurredAt, "2026-11-25T12:00:00+07:00");
});

ok("Sinarmas transfer keluar", () => {
  const p = parseEmail(sinarmasTf("BUDI CONTOH - BANK SINARMAS - *****00001"))!;
  assert.equal(p.direction, "keluar");
  assert.equal(p.amount, 250000);
  assert.equal(p.merchant, "BUDI CONTOH");
  assert.equal(p.occurredAt, "2026-11-25T06:42:19+07:00");
  assert.equal(p.dedupeKey, "snm:FT00000X00AA");
});

ok("Sinarmas ke rekening sendiri = transfer", () => {
  const p = parseEmail(sinarmasTf("SINTA WULANDARI - BANK SMBC INDONESIA - *****00002"))!;
  assert.equal(p.direction, "transfer");
  assert.equal(p.counterBank, "jenius");
});

ok("Jago transfer ke orang lain", () => {
  const p = parseEmail(jago("INDAH CONTOH PURNAMA", "Jago", "Rp100.000"))!;
  assert.equal(p.bank, "jago");
  assert.equal(p.direction, "keluar");
  assert.equal(p.amount, 100000);
  assert.equal(p.merchant, "INDAH CONTOH PURNAMA");
  assert.equal(p.occurredAt, "2026-11-26T13:05:00+07:00");
});

ok("Jago ke bank lain, nominal besar", () => {
  const p = parseEmail(jago("ANDI CONTOH", "BCA", "Rp5.000.000"))!;
  assert.equal(p.amount, 5000000);
  assert.equal(p.merchant, "ANDI CONTOH");
});

ok("Jago ke rekening sendiri di SMBC = transfer ke Jenius", () => {
  const p = parseEmail(jago("SINTA WULANDARI", "Bank SMBC Indonesia", "Rp3.000.000"))!;
  assert.equal(p.direction, "transfer");
  assert.equal(p.counterBank, "jenius");
});

ok("Jago ke Bank Sinarmas (orang lain)", () => {
  const p = parseEmail(jago("SITI CONTOH NIKMAH", "Bank Sinarmas", "Rp10.000.000"))!;
  assert.equal(p.merchant, "SITI CONTOH NIKMAH");
  assert.equal(p.amount, 10000000);
});

ok("Jenius kartu kredit", () => {
  const p = parseEmail(jenius)!;
  assert.equal(p.bank, "jenius_cc");
  assert.equal(p.direction, "keluar");
  assert.equal(p.amount, 75000);
  assert.equal(p.merchant, "APPLE.COM/BILL ITUNES.COM IE");
  assert.equal(p.occurredAt, "2026-11-27T09:53:22+07:00");
});

ok("Jenius CC: Gojek recurring", () => {
  const txt = `Hi Sinta Wulandari, Thank you for using Jenius Credit Card. You've just made a transaction with
Card number: 400000******0000
Merchant: GOJEK RECURRING NON3DS JAKARTA SELATID
Transaction date & time: 21 NOV 2026 13:21:18 WIB
Total: IDR 9,000.00`;
  const p = parseEmail(txt)!;
  assert.equal(p.bank, "jenius_cc");
  assert.equal(p.amount, 9000);
  assert.equal(p.merchant, "GOJEK RECURRING NON3DS JAKARTA SELATID");
  assert.equal(p.occurredAt, "2026-11-21T13:21:18+07:00");
  assert.equal(p.saranJam, undefined); // CC: tidak ditebak dari jam
});

ok("Jenius: pembayaran tagihan kartu kredit", () => {
  const txt = "Hi Sinta, Payment in the amount of IDR2,000,000 for your Jenius Credit Card bill has been received. You can check your transaction history on your app.";
  const when = Date.parse("2026-11-25T10:00:00+07:00");
  const p = parseEmail(txt, { internalDate: when, messageId: "m1" })!;
  assert.equal(p.bank, "jenius_cc");
  assert.equal(p.direction, "masuk");
  assert.equal(p.amount, 2000000);
  assert.equal(p.incomeType, "transfer_antar_akun");
  assert.equal(p.dedupeKey, "jccpay:m1");
});

ok("Jago kartu debit (tanpa merchant, waktu dari email)", () => {
  const txt = "Halo Sinta Wulandari, Kamu telah melakukan transaksi sebesar Rp8.000 menggunakan kartu debit Jago. Kamu bisa melihat riwayat transaksi di Rincian Kantong";
  const when = Date.parse("2026-11-26T08:12:00+07:00");
  const p = parseEmail(txt, { internalDate: when, messageId: "abc123" })!;
  assert.equal(p.amount, 8000);
  assert.equal(p.merchant, null);
  assert.equal(p.saranJam, true);
  assert.equal(p.dedupeKey, "jagod:abc123");
  assert.equal(new Date(p.occurredAt).getTime(), when);
  assert.equal(parseEmail(txt), null); // tanpa konteks email: tidak ditebak
});

ok("Jago via Mitra GoPay", () => {
  const txt = `Halo Sinta Wulandari, Terima kasih! Kamu baru saja melakukan transaksi melalui Mitra Jago, berikut rinciannya:
    Ringkasan transaksi Sumber dana: MA • 100000000001 Mitra Jago: GoPay Jumlah: Rp43.834
    Tanggal transaksi: 19 November 2026 09:02 WIB Cek detail riwayat transaksi di aplikasi Jago`;
  const p = parseEmail(txt)!;
  assert.equal(p.bank, "jago");
  assert.equal(p.amount, 43834);
  assert.equal(p.merchant, "GoPay");
  assert.equal(p.occurredAt, "2026-11-19T09:02:00+07:00");
  assert.equal(p.saranJam, true);
});

const jagoQr = (ke: string, nmid: string, jml: string, tgl: string, acq: string, lok: string) => `
Halo Sinta Wulandari,
Terima kasih sudah bertransaksi dengan Jago! Kamu baru saja mengirimkan uang, berikut rinciannya:
Ringkasan transaksi
Dari 100000000001
Ke ${ke} ${nmid}
Jumlah ${jml}
Tanggal Transaksi ${tgl} WIB
Status Transaksi Berhasil
Nama Acquirer ${acq}
Lokasi Merchant ${lok}
ID Terminal A01
PAN Nasabah 9360000000000000000
Jumlah Tip Rp 0
`;

ok("Jago QRIS ke merchant (format 'mengirimkan uang')", () => {
  const p = parseEmail(jagoQr("TOKO BUAH CONTOH", "936000000000000001", "Rp 62.000", "30 November 2026, 11:35", "Bank Mandiri", "Berau (Kab)"))!;
  assert.equal(p.bank, "jago");
  assert.equal(p.direction, "keluar");
  assert.equal(p.amount, 62000);
  assert.equal(p.merchant, "TOKO BUAH CONTOH");
  assert.equal(p.occurredAt, "2026-11-30T11:35:00+07:00");
  assert.match(p.note ?? "", /Bank Mandiri/);
});

ok("Jago QRIS ShopeePay", () => {
  const p = parseEmail(jagoQr("Shopee Indonesia", "936000000000000002", "Rp 131.960", "29 November 2026, 17:15", "ShopeePay", "KOTA JAKARTA SE"))!;
  assert.equal(p.amount, 131960);
  assert.equal(p.merchant, "Shopee Indonesia");
  assert.equal(p.occurredAt, "2026-11-29T17:15:00+07:00");
});

ok("Jago QRIS gagal tidak dicatat", () => {
  const txt = jagoQr("TOKO CONTOH", "936000000000000003", "Rp 10.000", "30 November 2026, 09:00", "Bank Mandiri", "Berau (Kab)").replace("Berhasil", "Gagal");
  assert.equal(parseEmail(txt), null);
});

ok("dedupe key stabil untuk email yang sama", () => {
  assert.equal(parseEmail(jenius)!.dedupeKey, parseEmail(jenius)!.dedupeKey);
});

ok("email tak dikenal diabaikan", () => {
  assert.equal(parseEmail("Promo akhir tahun dari Jago! Cashback 50%"), null);
});

const jagoIn = (dari: string) => `Halo Sinta Wulandari, Kantong Jago-mu telah menerima sejumlah uang dan berikut rinciannya:
Ringkasan transaksi Dari ${dari} Ke MA • 100000000001 Jumlah Rp3.005.000
Tanggal transaksi 06 December 2026 16:53 WIB Kamu bisa melihat riwayat transaksi di Rincian Kantong`;

ok("Jago menerima dari SeaBank sendiri = transfer", () => {
  const p = parseEmail(jagoIn("SINTA WULANDARI Seabank • 900000000000"))!;
  assert.equal(p.bank, "seabank");
  assert.equal(p.counterBank, "jago");
  assert.equal(p.direction, "transfer");
  assert.equal(p.amount, 3005000);
  assert.equal(p.occurredAt, "2026-12-06T16:53:00+07:00");
});

ok("Jago menerima dari orang lain = masuk", () => {
  const p = parseEmail(jagoIn("BUDI CONTOH BCA • 900000000000"))!;
  assert.equal(p.bank, "jago");
  assert.equal(p.direction, "masuk");
  assert.equal(p.merchant, "BUDI CONTOH");
  assert.equal(p.incomeType, undefined);
});

console.log(`\n${n} tes lulus`);
