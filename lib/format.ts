export const rp = (n: number | string | null | undefined) =>
  "Rp " + Math.round(Number(n ?? 0)).toLocaleString("id-ID");

export const tgl = (iso: string) =>
  new Date(iso).toLocaleDateString("id-ID", { day: "numeric", month: "short", timeZone: "Asia/Jakarta" });

export const JENIS_PEMASUKAN = [
  ["gaji_bulanan", "Gaji bulanan"],
  ["bonus", "Bonus"],
  ["thr_hadiah", "THR/hadiah"],
  ["hasil_investasi", "Hasil investasi"],
  ["pencairan_aset", "Pencairan aset"],
  ["transfer_antar_akun", "Transfer antar akun"],
  ["pengembalian_patungan", "Uang dari teman (kas trip / bayar tagihan)"],
  ["lainnya", "Lainnya"],
] as const;
