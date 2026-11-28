import type { TripOpt } from "@/lib/trip";

/** Pilih trip / pos trip untuk pengeluaran Liburan. */
export function TripSelect({ trips, trip_id, trip_item_id, style }: { trips: TripOpt[]; trip_id?: string | null; trip_item_id?: string | null; style?: React.CSSProperties }) {
  if (!trips.length) return null;
  const def = trip_item_id ? `item:${trip_item_id}` : trip_id ? `trip:${trip_id}` : "";
  return (
    <select name="trip_pos" defaultValue={def} aria-label="Trip liburan" className="fselect" style={{ width: "auto", ...style }}>
      <option value="">Bukan trip / belum dipilih</option>
      {trips.map((t) => (
        <optgroup key={t.id} label={t.name}>
          <option value={`trip:${t.id}`}>{t.name} (tanpa pos)</option>
          {t.items.map((i) => <option key={i.id} value={`item:${i.id}`}>{t.name} · {i.label}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
