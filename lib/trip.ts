import type { SupabaseClient } from "@supabase/supabase-js";

export type TripOpt = { id: string; name: string; items: { id: string; label: string }[] };

/** Ambil daftar trip beserta pos-posnya untuk dropdown. */
export async function muatTripOpsi(sb: SupabaseClient): Promise<TripOpt[]> {
  const [{ data: trips }, { data: items }] = await Promise.all([
    sb.from("trips").select("id,name").order("start_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    sb.from("trip_items").select("id,trip_id,label").order("sort").order("created_at"),
  ]);
  return (trips ?? []).map((t) => ({
    id: t.id, name: t.name,
    items: (items ?? []).filter((i) => i.trip_id === t.id).map((i) => ({ id: i.id, label: i.label })),
  }));
}

/** Nilai dropdown: "" (tidak ada) | "trip:<id>" | "item:<id>" → kolom transaksi. */
export async function parseTripPos(sb: SupabaseClient, v: FormDataEntryValue | null): Promise<{ trip_id: string | null; trip_item_id: string | null }> {
  const s = typeof v === "string" ? v : "";
  if (s.startsWith("trip:")) return { trip_id: s.slice(5), trip_item_id: null };
  if (s.startsWith("item:")) {
    const { data } = await sb.from("trip_items").select("trip_id").eq("id", s.slice(5)).maybeSingle();
    return { trip_id: data?.trip_id ?? null, trip_item_id: data ? s.slice(5) : null };
  }
  return { trip_id: null, trip_item_id: null };
}
