import type { Row } from "./extract";
import { adalahSinarmas, parseSinarmas, type PdfHasil } from "./sinarmas";
import { adalahJago, parseJago } from "./jago";
import { adalahJenius, adalahJeniusBaru, parseJenius, parseJeniusBaru } from "./jenius";

export type { PdfHasil };
export function bacaMutasi(rows: Row[]): PdfHasil | null {
  if (adalahJago(rows)) return parseJago(rows);
  if (adalahJeniusBaru(rows)) return parseJeniusBaru(rows);
  if (adalahJenius(rows)) return parseJenius(rows);
  if (adalahSinarmas(rows)) return parseSinarmas(rows);
  return null;
}
