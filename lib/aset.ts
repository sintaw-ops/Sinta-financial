import type { SupabaseClient } from "@supabase/supabase-js";

export const KIND: Record<string, string> = { emas_fisik: "Emas fisik", emas_digital: "Emas digital", saham: "Saham", crypto: "Crypto" };
/** Kelas untuk target komposisi (sesuai target_allocation: emas, saham, crypto, kas). */
export const KELAS: [string, string][] = [["emas", "Emas"], ["saham", "Saham"], ["crypto", "Crypto"], ["kas", "Kas"]];
export const kelasDari = (kind: string) => (kind === "emas_fisik" || kind === "emas_digital" ? "emas" : kind);

export const SATUAN: Record<string, string> = { emas_fisik: "gram", emas_digital: "gram", saham: "lembar", crypto: "koin" };

export type Aset = {
  id: string; kind: string; name: string; platform: string | null; unit: string; quantity: number;
  avg_buy_price: number; current_price: number | null; price_source: string | null; price_updated_at: string | null; note: string | null;
};
export const nilai = (a: Aset) => Number(a.quantity) * Number(a.current_price ?? a.avg_buy_price);
export const modal = (a: Aset) => Number(a.quantity) * Number(a.avg_buy_price);
export const qty = (n: number) => Number(n).toLocaleString("id-ID", { maximumFractionDigits: 4 });

/**
 * Saldo tiap rekening = saldo awal + transaksi tervalidasi.
 * Jika rekening punya anchor_at, saldo awal adalah saldo pada waktu itu dan hanya transaksi
 * bertanggal sesudahnya yang dihitung, sehingga memvalidasi transaksi lama tidak mengubah saldo.
 */
export async function saldoAkun(sb: SupabaseClient) {
  const [{ data: accs }, { data: tx }] = await Promise.all([
    sb.from("accounts").select("id,name,kind,opening_balance,anchor_at,is_emergency_fund").order("sort"),
    sb.from("transactions").select("account_id,counter_account_id,direction,amount,occurred_at").eq("status", "validated"),
  ]);
  const s = new Map<string, number>((accs ?? []).map((a) => [a.id, Number(a.opening_balance)]));
  const jangkar = new Map((accs ?? []).map((a) => [a.id, a.anchor_at ? new Date(a.anchor_at).getTime() : 0]));
  const dihitung = (id: string, at: string) => new Date(at).getTime() >= (jangkar.get(id) ?? 0);
  (tx ?? []).forEach((t) => {
    const amt = Number(t.amount);
    const sisiA = dihitung(t.account_id, t.occurred_at);
    if (t.direction === "masuk") { if (sisiA) s.set(t.account_id, (s.get(t.account_id) ?? 0) + amt); }
    else if (t.direction === "keluar") { if (sisiA) s.set(t.account_id, (s.get(t.account_id) ?? 0) - amt); }
    else {
      if (sisiA) s.set(t.account_id, (s.get(t.account_id) ?? 0) - amt);
      if (t.counter_account_id && dihitung(t.counter_account_id, t.occurred_at)) s.set(t.counter_account_id, (s.get(t.counter_account_id) ?? 0) + amt);
    }
  });
  return { accs: accs ?? [], saldo: s };
}
