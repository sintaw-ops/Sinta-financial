import { createHash } from "crypto";
import { collapse } from "./text";

export type BankKey = "sinarmas" | "jago" | "jenius_cc" | "jenius" | "seabank";

export type Parsed = {
  bank: BankKey; // akun tempat transaksi dicatat
  direction: "keluar" | "masuk" | "transfer";
  amount: number;
  occurredAt: string; // ISO dengan offset +07:00 (WIB)
  merchant: string | null;
  note: string | null;
  dedupeKey: string;
  counterBank?: BankKey | null; // untuk transfer antar akun sendiri
  incomeType?: string; // jenis sudah pasti dari isi email (mis. pembayaran tagihan = transfer antar akun)
  saranJam?: boolean; // saran kategori dari aturan jam (GoPay/Grab, kartu debit tanpa merchant)
};

export type Ctx = { internalDate?: number; messageId?: string };

const OWN_NAME = (process.env.OWN_NAME ?? "SINTA WULANDARI").toUpperCase();

const MONTH: Record<string, number> = {
  jan: 1, feb: 2, mar: 3, apr: 4, mei: 5, may: 5, jun: 6, jul: 7,
  agu: 8, agt: 8, aug: 8, sep: 9, okt: 10, oct: 10, nov: 11, des: 12, dec: 12,
};

const pad = (n: number | string) => String(n).padStart(2, "0");

function wib(d: string, mon: string, y: string, hh = "12", mm = "00", ss = "00"): string | null {
  const m = MONTH[mon.toLowerCase().slice(0, 3)];
  if (!m) return null;
  return `${y}-${pad(m)}-${pad(d)}T${pad(hh)}:${pad(mm)}:${pad(ss)}+07:00`;
}

// "Rp250.000" (titik = ribuan)
const rpID = (s: string) => Number(s.replace(/\./g, "").replace(/,/g, "."));
// "IDR 14,510,423.00" (koma = ribuan)
const idrEN = (s: string) => Number(s.replace(/,/g, ""));

const hash = (...parts: (string | number)[]) =>
  createHash("sha1").update(parts.join("|")).digest("hex").slice(0, 24);

const BANKS = [
  "Bank SMBC Indonesia", "Bank Sinarmas", "Bank Jago", "Bank Mandiri", "Bank Syariah Indonesia",
  "Bank Neo Commerce", "Bank Mega", "Bank DKI", "CIMB Niaga", "Allo Bank", "SeaBank",
  "Jago", "Jenius", "BTPN", "BCA", "BNI", "BRI", "BSI", "BTN", "Mandiri", "Permata", "Danamon",
  "OCBC", "Maybank", "Blu", "GoPay", "OVO", "DANA", "ShopeePay",
];

function bankFromText(s: string | null | undefined): BankKey | null {
  const t = (s ?? "").toLowerCase();
  if (t.includes("smbc") || t.includes("jenius") || t.includes("btpn")) return "jenius";
  if (t.includes("sinarmas")) return "sinarmas";
  if (t.includes("jago")) return "jago";
  if (t.includes("seabank")) return "seabank";
  return null;
}

/** Notifikasi "Email Notifikasi" Bank Sinarmas CARE (transfer masuk). */
function sinarmasCare(t: string): Parsed | null {
  if (!/Email Notifikasi Bank Sinarmas/i.test(t)) return null;
  if (!/transfer masuk/i.test(t)) return null;
  const tgl = t.match(/Tanggal\s*:\s*(\d{2})-(\d{2})-(\d{4})/);
  const amt = t.match(/Nilai Transaksi\s*:\s*IDR\s*([\d.,]+)/);
  const ref = t.match(/Nomor Referensi\s*:\s*(\S+)/);
  const from = t.match(/Pengirim\s*:\s*(.+?)\s+Nilai Transaksi/);
  const jenis = t.match(/Jenis Transaksi\s*:\s*(.+?)\s+Nomor Referensi/);
  if (!tgl || !amt || !ref) return null;
  const amount = idrEN(amt[1]);
  if (!(amount > 0)) return null;
  const pengirim = from ? from[1].replace(/^\*+\d+\s*/, "").trim() : null;
  return {
    bank: "sinarmas",
    direction: "masuk",
    amount,
    occurredAt: `${tgl[3]}-${tgl[2]}-${tgl[1]}T12:00:00+07:00`,
    merchant: pengirim,
    note: jenis ? jenis[1].trim() : null,
    dedupeKey: "snm:" + ref[1],
  };
}

/** SimobiPlus "Your Transfer Was Successful" (transfer keluar dari Sinarmas). */
function sinarmasTransfer(t: string): Parsed | null {
  if (!/Transfer berhasil/i.test(t) || !/ID transaksi/i.test(t)) return null;
  const id = t.match(/ID transaksi\s+(\S+)/);
  const tgl = t.match(/Tanggal transaksi\s+(\d{1,2})\s+(\w+)\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/);
  const to = t.match(/Dibayarkan ke\s+(.+?)\s+Catatan\s+(.+?)\s+Nominal\s+Rp\s?([\d.]+)/);
  if (!id || !tgl || !to) return null;
  const iso = wib(tgl[1], tgl[2], tgl[3], tgl[4], tgl[5], tgl[6]);
  const amount = rpID(to[3]);
  if (!iso || !(amount > 0)) return null;
  const [nama, bank] = to[1].split(/\s+-\s+/);
  const own = (nama ?? "").trim().toUpperCase() === OWN_NAME;
  const catatan = to[2].trim() === "-" ? null : to[2].trim();
  return {
    bank: "sinarmas",
    direction: own ? "transfer" : "keluar",
    amount,
    occurredAt: iso,
    merchant: (nama ?? "").trim() || null,
    note: [bank ? `ke ${bank.trim()}` : null, catatan].filter(Boolean).join(" · ") || null,
    dedupeKey: "snm:" + id[1],
    counterBank: own ? bankFromText(bank) : null,
  };
}

/** Jago "Kamu telah melakukan transfer". */
function jagoTransfer(t: string): Parsed | null {
  if (!/Kamu baru saja melakukan transfer/i.test(t)) return null;
  const head = t.match(/Ringkasan transaksi\s+Dari\s+(.+?)\s*•\s*(\d+)\s+Ke\s+(.+)$/);
  if (!head) return null;
  const rest = head[3];
  const tail = rest.match(/^(.+?)\s+Jumlah\s+Rp\s?([\d.]+)\s+Tanggal transaksi\s+(\d{1,2})\s+(\w+)\s+(\d{4})\s+(\d{2}):(\d{2})/);
  if (!tail) return null;
  const dest = tail[1]; // "NAMA Bank • 1234"
  const bankAlt = BANKS.map((b) => b.replace(/ /g, "\\s+")).join("|");
  const m = dest.match(new RegExp(`^(.+?)\\s+(${bankAlt})\\s*•\\s*(\\d+)$`, "i"));
  const nama = m ? m[1].trim() : dest.replace(/\s*•\s*\d+$/, "").trim();
  const bank = m ? m[2].trim() : null;
  const iso = wib(tail[3], tail[4], tail[5], tail[6], tail[7]);
  const amount = rpID(tail[2]);
  if (!iso || !(amount > 0)) return null;
  const own = nama.toUpperCase() === OWN_NAME;
  return {
    bank: "jago",
    direction: own ? "transfer" : "keluar",
    amount,
    occurredAt: iso,
    merchant: nama || null,
    note: [`kantong ${head[1].trim()}`, bank ? `ke ${bank}` : null].filter(Boolean).join(" · "),
    dedupeKey: "jago:" + hash(head[2], dest, amount, iso),
    counterBank: own ? bankFromText(bank) : null,
  };
}

/** Jago "Kamu baru saja mengirimkan uang" (bayar QRIS / merchant, mis. ShopeePay).
 *  Format beda dari transfer: "Dari" hanya nomor rekening, ada Acquirer, Lokasi Merchant, Tip. */
function jagoQris(t: string): Parsed | null {
  if (!/Kamu baru saja mengirimkan uang/i.test(t)) return null;
  if (!/Status Transaksi\s+Berhasil/i.test(t)) return null;
  const m = t.match(
    /Ringkasan transaksi\s+Dari\s+(\d+)\s+Ke\s+(.+?)\s+(\d{10,})\s+Jumlah\s+Rp\s?([\d.]+)\s+Tanggal Transaksi\s+(\d{1,2})\s+(\w+)\s+(\d{4}),?\s+(\d{2}):(\d{2})/i
  );
  if (!m) return null;
  const iso = wib(m[5], m[6], m[7], m[8], m[9]);
  const amount = rpID(m[4]);
  if (!iso || !(amount > 0)) return null;
  const acquirer = t.match(/Nama Acquirer\s+(.+?)\s+Lokasi Merchant/i)?.[1].trim();
  const lokasi = t.match(/Lokasi Merchant\s+(.+?)\s+ID Terminal/i)?.[1].trim();
  const tip = Number((t.match(/Jumlah Tip\s+Rp\s?([\d.]+)/i)?.[1] ?? "0").replace(/\./g, ""));
  return {
    bank: "jago",
    direction: "keluar",
    amount,
    occurredAt: iso,
    merchant: m[2].trim(),
    note: ["QRIS", acquirer, lokasi, tip > 0 ? `tip Rp${tip.toLocaleString("id-ID")}` : null].filter(Boolean).join(" · "),
    dedupeKey: "jagoq:" + hash(m[1], m[3], amount, iso),
  };
}

/** Jago "Kantong Jago-mu telah menerima sejumlah uang" (uang masuk).
 *  Dari rekening sendiri di bank yang dikenal = transfer ke Jago, bukan pemasukan. */
function jagoMasuk(t: string): Parsed | null {
  if (!/telah menerima sejumlah uang/i.test(t)) return null;
  const m = t.match(
    /Ringkasan transaksi\s+Dari\s+(.+?)\s+Ke\s+(.+?)\s*•\s*(\d+)\s+Jumlah\s+Rp\s?([\d.]+)\s+Tanggal transaksi\s+(\d{1,2})\s+(\w+)\s+(\d{4}),?\s+(\d{2}):(\d{2})/i
  );
  if (!m) return null;
  const iso = wib(m[5], m[6], m[7], m[8], m[9]);
  const amount = rpID(m[4]);
  if (!iso || !(amount > 0)) return null;
  const bankAlt = BANKS.map((b) => b.replace(/ /g, "\\s+")).join("|");
  const d = m[1].match(new RegExp(`^(.+?)\\s+(${bankAlt})\\s*•\\s*(\\d+)$`, "i"));
  const nama = d ? d[1].trim() : m[1].replace(/\s*•\s*\d+$/, "").trim();
  const bank = d ? d[2].trim() : null;
  const own = nama.toUpperCase() === OWN_NAME;
  const asal = own ? bankFromText(bank) : null;
  const antarAkun = asal !== null && asal !== "jago";
  return {
    bank: antarAkun ? asal : "jago",
    direction: antarAkun ? "transfer" : "masuk",
    amount,
    occurredAt: iso,
    merchant: nama || null,
    note: [`masuk ke kantong ${m[2].trim()}`, bank ? `dari ${bank}` : null].filter(Boolean).join(" · "),
    dedupeKey: "jagoin:" + hash(m[3], m[1], amount, iso),
    counterBank: antarAkun ? "jago" : null,
    incomeType: own && !antarAkun ? "transfer_antar_akun" : undefined,
  };
}

/** Jenius "Credit Card Transaction Notification". */
function jeniusCc(t: string): Parsed | null {
  if (!/Jenius Credit Card/i.test(t) || !/Merchant:/i.test(t)) return null;
  const card = t.match(/Card number:\s*(\d{4,6}\*+\d{4})/i);
  const merch = t.match(/Merchant:\s*(.+?)\s+Transaction date/i);
  const tgl = t.match(/Transaction date\s*&\s*time:\s*(\d{1,2})\s+(\w+)\s+(\d{4})\s+(\d{2}):(\d{2}):(\d{2})/i);
  const tot = t.match(/Total:\s*IDR\s*([\d.,]+)/i);
  if (!merch || !tgl || !tot) return null;
  const iso = wib(tgl[1], tgl[2], tgl[3], tgl[4], tgl[5], tgl[6]);
  const amount = idrEN(tot[1]);
  if (!iso || !(amount > 0)) return null;
  return {
    bank: "jenius_cc",
    direction: "keluar",
    amount,
    occurredAt: iso,
    merchant: merch[1].trim(),
    note: card ? `kartu ${card[1].slice(-4)}` : null,
    dedupeKey: "jcc:" + hash(card?.[1] ?? "", merch[1], iso, amount),
  };
}

/** Jago "transaksi melalui Mitra Jago" (mis. GoPay). Memuat mitra, jumlah, dan jam. */
function jagoMitra(t: string): Parsed | null {
  const m = t.match(
    /transaksi melalui Mitra Jago.*?Sumber dana:?\s*(.+?)\s*•\s*(\d+)\s+Mitra Jago:?\s*(.+?)\s+Jumlah:?\s*Rp\s?([\d.]+)\s+Tanggal transaksi:?\s*(\d{1,2})\s+(\w+)\s+(\d{4})\s+(\d{2}):(\d{2})/i
  );
  if (!m) return null;
  const iso = wib(m[5], m[6], m[7], m[8], m[9]);
  const amount = rpID(m[4]);
  if (!iso || !(amount > 0)) return null;
  return {
    bank: "jago",
    direction: "keluar",
    amount,
    occurredAt: iso,
    merchant: m[3].trim(),
    note: `kantong ${m[1].trim()} · via mitra ${m[3].trim()}`,
    dedupeKey: "jagom:" + hash(m[2], m[3], amount, iso),
    saranJam: true,
  };
}

/** Jago "Kamu telah melakukan transaksi sebesar RpX menggunakan kartu debit Jago".
 *  Email ini hanya memuat jumlah: waktu diambil dari saat email diterima. */
function jagoDebit(t: string, ctx?: Ctx): Parsed | null {
  const m = t.match(/Kamu telah melakukan transaksi sebesar\s+Rp\s?([\d.]+)\s+menggunakan kartu debit Jago/i);
  if (!m || !ctx?.internalDate || !ctx.messageId) return null;
  const amount = rpID(m[1]);
  if (!(amount > 0)) return null;
  return {
    bank: "jago",
    direction: "keluar",
    amount,
    occurredAt: new Date(ctx.internalDate).toISOString(),
    merchant: null,
    note: "kartu debit",
    dedupeKey: "jagod:" + ctx.messageId,
    saranJam: true,
  };
}

/** Jenius "You Just Paid Your Jenius Credit Card Bills". Bukan pengeluaran baru:
 *  belanjanya sudah tercatat saat transaksi, ini hanya pelunasan dari akun lain. */
function jeniusBill(t: string, ctx?: Ctx): Parsed | null {
  const m = t.match(/Payment in the amount of\s+IDR\s?([\d.,]+)\s+for your Jenius Credit Card bill has been received/i);
  if (!m || !ctx?.internalDate || !ctx.messageId) return null;
  const amount = idrEN(m[1]);
  if (!(amount > 0)) return null;
  return {
    bank: "jenius_cc",
    direction: "masuk",
    amount,
    occurredAt: new Date(ctx.internalDate).toISOString(),
    merchant: "Pembayaran tagihan kartu kredit",
    note: "pelunasan dari akun lain",
    dedupeKey: "jccpay:" + ctx.messageId,
    incomeType: "transfer_antar_akun",
  };
}

export function parseEmail(rawText: string, ctx?: Ctx): Parsed | null {
  const t = collapse(rawText);
  return sinarmasCare(t) ?? sinarmasTransfer(t) ?? jagoTransfer(t) ?? jagoMasuk(t) ?? jagoQris(t) ?? jagoMitra(t) ?? jagoDebit(t, ctx) ?? jeniusBill(t, ctx) ?? jeniusCc(t);
}
