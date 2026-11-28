import type { SupabaseClient } from "@supabase/supabase-js";

type L = { amount: number; trip_id?: string | null };

/** Baris budget yang terhubung ke trip memakai total estimasi trip itu (selalu terbaru). */
export async function terapkanTrip<T extends L>(sb: SupabaseClient, lines: T[]): Promise<T[]> {
  const ids = [...new Set(lines.map((l) => l.trip_id).filter(Boolean))] as string[];
  if (!ids.length) return lines;
  const { data } = await sb.from("trip_items").select("trip_id,est_amount").in("trip_id", ids);
  const est = new Map<string, number>();
  (data ?? []).forEach((i) => est.set(i.trip_id, (est.get(i.trip_id) ?? 0) + Number(i.est_amount)));
  return lines.map((l) => (l.trip_id ? { ...l, amount: est.get(l.trip_id) ?? 0 } : l));
}
