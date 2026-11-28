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

/** Saldo tiap rekening = saldo awal + transaksi tervalidasi. */
export async function saldoAkun(sb: SupabaseClient) {
  const [{ data: accs }, { data: tx }] = await Promise.all([
    sb.from("accounts").select("id,name,kind,opening_balance,is_emergency_fund").order("sort"),
    sb.from("transactions").select("account_id,counter_account_id,direction,amount").eq("status", "validated"),
  ]);
  const s = new Map<string, number>((accs ?? []).map((a) => [a.id, Number(a.opening_balance)]));
  (tx ?? []).forEach((t) => {
    const amt = Number(t.amount);
    if (t.direction === "masuk") s.set(t.account_id, (s.get(t.account_id) ?? 0) + amt);
    else if (t.direction === "keluar") s.set(t.account_id, (s.get(t.account_id) ?? 0) - amt);
    else {
      s.set(t.account_id, (s.get(t.account_id) ?? 0) - amt);
      if (t.counter_account_id) s.set(t.counter_account_id, (s.get(t.counter_account_id) ?? 0) + amt);
    }
  });
  return { accs: accs ?? [], saldo: s };
}
