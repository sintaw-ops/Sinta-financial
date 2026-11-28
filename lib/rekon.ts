import type { SupabaseClient } from "@supabase/supabase-js";

export type Meta = { dari?: string; sampai?: string; saldoAwal?: number; gagal?: string[]; abaikanNet?: number; bank?: string };

/** Hitung selisih saldo bank vs aplikasi untuk satu impor statement. */
export async function hitungRekon(sb: SupabaseClient, i: { account_id: string; bank_ending_balance: number | null; note: string | null }, a: { id: string; opening_balance: number; anchor_at?: string | null } | undefined) {
  const meta = (() => { try { return JSON.parse(i.note ?? "{}"); } catch { return {}; } })() as Meta;
  let aplikasi: number | null = null;
  if (a && meta.sampai) {
    const akhir = meta.sampai + "T23:59:59+07:00";
    // efek transaksi tervalidasi terhadap rekening ini
    const efek = (t: { direction: string; amount: number; account_id: string }) => {
      const n = Number(t.amount);
      if (t.account_id === a.id) return t.direction === "masuk" ? n : -n;
      return n;
    };
    const dasar = sb.from("transactions").select("direction,amount,account_id,counter_account_id")
      .eq("status", "validated").or(`account_id.eq.${a.id},counter_account_id.eq.${a.id}`);
    if (a.anchor_at) {
      // saldo pada akhir statement = saldo jangkar dikurangi efek transaksi antara akhir statement dan jangkar
      if (new Date(akhir) >= new Date(a.anchor_at)) {
        const { data: tx } = await dasar.gte("occurred_at", a.anchor_at).lte("occurred_at", akhir);
        aplikasi = Number(a.opening_balance) + (tx ?? []).reduce((x, t) => x + efek(t), 0);
      } else {
        const { data: tx } = await dasar.gt("occurred_at", akhir).lt("occurred_at", a.anchor_at);
        aplikasi = Number(a.opening_balance) - (tx ?? []).reduce((x, t) => x + efek(t), 0);
      }
    } else {
      const { data: tx } = await dasar.lte("occurred_at", akhir);
      aplikasi = Number(a.opening_balance) + (tx ?? []).reduce((x, t) => x + efek(t), 0);
    }
  }
  const bank = i.bank_ending_balance === null ? null : Number(i.bank_ending_balance) - Number(meta.abaikanNet ?? 0);
  const selisih = bank !== null && aplikasi !== null ? Math.round((aplikasi - bank) * 100) / 100 : null;
  return { meta, bank, aplikasi, selisih };
}
