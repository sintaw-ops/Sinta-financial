export const BULAN: Record<string, string> = {
  jan: "01", feb: "02", mar: "03", apr: "04", mei: "05", may: "05", jun: "06", jul: "07",
  agu: "08", aug: "08", agt: "08", sep: "09", okt: "10", oct: "10", nov: "11", des: "12", dec: "12",
};
export const BULAN_PANJANG: Record<string, string> = {
  januari: "01", februari: "02", maret: "03", april: "04", mei: "05", juni: "06", juli: "07",
  agustus: "08", september: "09", oktober: "10", november: "11", desember: "12",
};
/** "1.234,56" (format Indonesia) → 1234.56 */
export const numId = (s: string) => Number(s.replace(/[+\-\s]/g, "").replace(/\./g, "").replace(",", "."));
/** "1,234.56" (format Inggris) → 1234.56 */
export const numEn = (s: string) => Number(s.replace(/[+\-\s]/g, "").replace(/,/g, ""));
export const tglIso = (d: string, m: string, y: string) => `${y}-${BULAN[m.toLowerCase()]}-${d}`;
export const hariTerakhir = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
export const counterDari = (teks: string): string | null =>
  /sinarmas|simas/i.test(teks) ? "Sinarmas" : /jago|jagbidja|105539358248/i.test(teks) ? "Jago" : /jenius|smbc|sumitomo|90400209669/i.test(teks) ? "Jenius" : null;
