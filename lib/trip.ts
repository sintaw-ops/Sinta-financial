import type { SupabaseClient } from "@supabase/supabase-js";

export type Anggota = { id: string; name: string; is_me: boolean };
export type TripOpt = { id: string; name: string; items: { id: string; label: string }[]; members: Anggota[] };

/** Ambil daftar trip beserta pos dan anggotanya untuk dropdown. */
export async function muatTripOpsi(sb: SupabaseClient): Promise<TripOpt[]> {
  const [{ data: trips }, { data: items }, { data: members }] = await Promise.all([
    sb.from("trips").select("id,name").order("start_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    sb.from("trip_items").select("id,trip_id,label").order("sort").order("created_at"),
    sb.from("trip_members").select("id,trip_id,name,is_me").order("sort").order("created_at"),
  ]);
  return (trips ?? []).map((t) => ({
    id: t.id, name: t.name,
    items: (items ?? []).filter((i) => i.trip_id === t.id).map((i) => ({ id: i.id, label: i.label })),
    members: (members ?? []).filter((m) => m.trip_id === t.id).map((m) => ({ id: m.id, name: m.name, is_me: m.is_me })),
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

/**
 * Pembagian porsi. Nilai `bagi`: "" (semua milikku) | "rata:<tripId>" (sama rata semua anggota) | "titip:<memberId>" (titipan, porsiku 0).
 * Anggota yang dicentang manual (m_<id>) menimpa pilihan di atas. Mengembalikan kolom transaksi.
 */
export async function parseBagi(sb: SupabaseClient, fd: FormData, amount: number, tripId: string | null) {
  const manual = [...fd.keys()].filter((k) => k.startsWith("m_")).map((k) => k.slice(2));
  const bagi = String(fd.get("bagi") ?? "");
  let trip = tripId;
  let ids: string[] = [];
  if (manual.length) {
    const { data } = await sb.from("trip_members").select("id,trip_id").in("id", manual);
    ids = (data ?? []).map((m) => m.id);
    trip = trip ?? data?.[0]?.trip_id ?? null;
    if (trip) ids = (data ?? []).filter((m) => m.trip_id === trip).map((m) => m.id);
  } else if (bagi.startsWith("rata:")) {
    trip = trip ?? bagi.slice(5);
    const { data } = await sb.from("trip_members").select("id").eq("trip_id", bagi.slice(5));
    ids = (data ?? []).map((m) => m.id);
  } else if (bagi.startsWith("titip:")) {
    const { data } = await sb.from("trip_members").select("id,trip_id").eq("id", bagi.slice(6)).maybeSingle();
    if (data) { trip = trip ?? data.trip_id; ids = [data.id]; }
  }
  if (!trip || !ids.length) return { trip_id: tripId, split_with: null as string[] | null, my_share: null as number | null };
  const { data: me } = await sb.from("trip_members").select("id").eq("trip_id", trip).eq("is_me", true).maybeSingle();
  const termasukAku = !!me && ids.includes(me.id);
  return { trip_id: trip, split_with: ids, my_share: termasukAku ? Math.round(amount / ids.length) : 0 };
}

/** Porsi yang dihitung sebagai biaya trip: porsi saya kalau diisi, jika tidak seluruh nominal. */
export const porsi = (t: { amount: number | string; my_share?: number | string | null }) =>
  t.my_share === null || t.my_share === undefined ? Number(t.amount) : Number(t.my_share);

/** Porsiku dari pengeluaran tunai / dibayarin teman (trip_ledger), per trip. */
export async function porsiLedgerPerTrip(sb: SupabaseClient): Promise<Map<string, number>> {
  const [{ data: ms }, { data: led }] = await Promise.all([
    sb.from("trip_members").select("id,trip_id,is_me").eq("is_me", true),
    sb.from("trip_ledger").select("trip_id,amount,split_with"),
  ]);
  const meOf = new Map((ms ?? []).map((m) => [m.trip_id as string, m.id as string]));
  const out = new Map<string, number>();
  for (const l of led ?? []) {
    const me = meOf.get(l.trip_id as string);
    const sw = (l.split_with ?? []) as string[];
    if (me && sw.includes(me) && sw.length) out.set(l.trip_id as string, (out.get(l.trip_id as string) ?? 0) + Number(l.amount) / sw.length);
  }
  return out;
}
