import type { SupabaseClient } from "@supabase/supabase-js";

export type Meta = { dari?: string; sampai?: string; saldoAwal?: number; gagal?: string[]; abaikanNet?: number; bank?: string };

/** Hitung selisih saldo bank vs aplikasi untuk satu impor statement. */
export async function hitungRekon(sb: SupabaseClient, i: { account_id: string; bank_ending_balance: number | null; note: string | null }, a: { id: string; opening_balance: number } | undefined) {
  const meta = (() => { try { return JSON.parse(i.note ?? "{}"); } catch { return {}; } })() as Meta;
  let aplikasi: number | null = null;
  if (a && meta.sampai) {
    const { data: tx } = await sb.from("transactions").select("direction,amount,account_id,counter_account_id")
      .eq("status", "validated").lte("occurred_at", meta.sampai + "T23:59:59+07:00").or(`account_id.eq.${a.id},counter_account_id.eq.${a.id}`);
    aplikasi = Number(a.opening_balance) + (tx ?? []).reduce((s, t) => {
      const n = Number(t.amount);
      if (t.account_id === a.id) return s + (t.direction === "masuk" ? n : -n);
      return s + n;
    }, 0);
  }
  const bank = i.bank_ending_balance === null ? null : Number(i.bank_ending_balance) - Number(meta.abaikanNet ?? 0);
  const selisih = bank !== null && aplikasi !== null ? Math.round((aplikasi - bank) * 100) / 100 : null;
  return { meta, bank, aplikasi, selisih };
}
