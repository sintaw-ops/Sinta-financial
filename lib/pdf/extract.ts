import { getDocumentProxy } from "unpdf";

export type Item = { x: number; s: string };
export type Row = Item[];

/** Baca PDF jadi baris-baris teks (urut dari atas ke bawah, kiri ke kanan) lengkap dengan posisi x. */
export async function pdfRows(buf: Uint8Array, password?: string): Promise<{ pages: number; rows: Row[] }> {
  const pdf = await getDocumentProxy(buf, password ? { password } : {});
  const rows: Row[] = [];
  for (let p = 1; p <= pdf.numPages; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    const items = tc.items
      .filter((i) => "str" in i && i.str.trim())
      .map((i) => ({ s: (i as { str: string }).str.trim(), x: Math.round((i as { transform: number[] }).transform[4]), y: (i as { transform: number[] }).transform[5] }))
      .sort((a, b) => b.y - a.y);
    let cur: { y: number; items: Item[] } | null = null;
    for (const it of items) {
      if (cur && Math.abs(cur.y - it.y) <= 2.5) cur.items.push({ x: it.x, s: it.s });
      else {
        if (cur) rows.push(cur.items.sort((a, b) => a.x - b.x));
        cur = { y: it.y, items: [{ x: it.x, s: it.s }] };
      }
    }
    if (cur) rows.push(cur.items.sort((a, b) => a.x - b.x));
  }
  return { pages: pdf.numPages, rows };
}
