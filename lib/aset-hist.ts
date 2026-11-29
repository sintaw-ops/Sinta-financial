import type { SupabaseClient } from "@supabase/supabase-js";
import type { Aset } from "./aset";

export type TitikPeriode = { id: string; start: string; end: string; total: number; beli: number; cair: number; harga: number; perKind: Record<string, number> };

/** Rekonstruksi nilai aset di akhir tiap periode dari jumlah sekarang, pembelian, pencairan, dan riwayat harga. Perkiraan. */
export async function riwayatAset(sb: SupabaseClient, aset: Aset[], periode: { id: string; start_on: string; end_on: string }[]) {
  const [{ data: beli }, { data: cair }, { data: hrg }] = await Promise.all([
    sb.from("transactions").select("asset_id,amount,asset_quantity,occurred_at").eq("status", "validated").eq("asset_action", "beli"),
    sb.from("asset_disposals").select("asset_id,quantity,sale_price,disposed_on"),
    sb.from("asset_price_history").select("asset_id,price,fetched_at").order("fetched_at"),
  ]);
  const hariIni = new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Jakarta" });
  const hargaPada = (a: Aset, tgl: string) => {
    if (tgl >= hariIni) return Number(a.current_price ?? a.avg_buy_price);
    const rows = (hrg ?? []).filter((h) => h.asset_id === a.id && h.fetched_at.slice(0, 10) <= tgl);
    return rows.length ? Number(rows[rows.length - 1].price) : Number(a.avg_buy_price);
  };
  const qtyPada = (a: Aset, tgl: string) => {
    let q = Number(a.quantity);
    (beli ?? []).filter((b) => b.asset_id === a.id && b.occurred_at.slice(0, 10) > tgl).forEach((b) => (q -= Number(b.asset_quantity ?? 0)));
    (cair ?? []).filter((c) => c.asset_id === a.id && c.disposed_on > tgl).forEach((c) => (q += Number(c.quantity)));
    return Math.max(0, q);
  };
  const nilaiPada = (tgl: string) => {
    const perKind: Record<string, number> = {};
    let total = 0;
    aset.forEach((a) => { const v = qtyPada(a, tgl) * hargaPada(a, tgl); total += v; perKind[a.kind] = (perKind[a.kind] ?? 0) + v; });
    return { total, perKind };
  };
  const hariSebelum = (d: string) => new Date(new Date(d).getTime() - 86_400_000).toISOString().slice(0, 10);
  return periode.map((p): TitikPeriode => {
    const akhir = p.end_on > hariIni ? hariIni : p.end_on;
    const n = nilaiPada(akhir), n0 = nilaiPada(hariSebelum(p.start_on));
    const inP = (d: string) => d >= p.start_on && d <= p.end_on;
    const b = (beli ?? []).filter((x) => inP(x.occurred_at.slice(0, 10))).reduce((s, x) => s + Number(x.amount), 0);
    const c = (cair ?? []).filter((x) => inP(x.disposed_on)).reduce((s, x) => s + Number(x.quantity) * Number(x.sale_price), 0);
    const perKind: Record<string, number> = {};
    Object.keys(n.perKind).forEach((k) => (perKind[k] = n.perKind[k] - (n0.perKind[k] ?? 0)));
    return { id: p.id, start: p.start_on, end: p.end_on, total: n.total, beli: b, cair: c, harga: n.total - n0.total - b + c, perKind };
  });
}
