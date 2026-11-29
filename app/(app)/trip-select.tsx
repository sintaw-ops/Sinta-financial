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

/** Nilai awal pilihan pembagian dari data transaksi. */
export function bagiAwal(trips: TripOpt[], t: { trip_id?: string | null; split_with?: string[] | null }) {
  const trip = trips.find((x) => x.id === t.trip_id);
  const s = t.split_with ?? [];
  if (!trip || !s.length) return "";
  if (s.length === trip.members.length) return `rata:${trip.id}`;
  const satu = trip.members.find((m) => m.id === s[0]);
  if (s.length === 1 && satu && !satu.is_me) return `titip:${satu.id}`;
  return "";
}

/** Bagi porsi: sama rata anggota trip atau titipan ke satu anggota. */
export function BagiSelect({ trips, defaultValue, style }: { trips: TripOpt[]; defaultValue?: string; style?: React.CSSProperties }) {
  const dgAnggota = trips.filter((t) => t.members.length > 1 || t.members.some((m) => !m.is_me));
  if (!dgAnggota.length) return null;
  return (
    <select name="bagi" defaultValue={defaultValue ?? ""} aria-label="Pembagian porsi" className="fselect" style={{ width: "auto", ...style }}>
      <option value="">Porsi: semua milik saya</option>
      {dgAnggota.map((t) => (
        <optgroup key={t.id} label={`Bagi · ${t.name}`}>
          <option value={`rata:${t.id}`}>Sama rata {t.members.length} orang ({t.members.map((m) => m.name).join(", ")})</option>
          {t.members.filter((m) => !m.is_me).map((m) => <option key={m.id} value={`titip:${m.id}`}>Titipan {m.name} (porsiku 0)</option>)}
        </optgroup>
      ))}
    </select>
  );
}

/** Dari anggota trip yang mana uang kembali (untuk pengembalian patungan). */
export function DariAnggota({ trips, defaultValue, style }: { trips: TripOpt[]; defaultValue?: string | null; style?: React.CSSProperties }) {
  const ada = trips.filter((t) => t.members.some((m) => !m.is_me));
  if (!ada.length) return null;
  return (
    <select name="dari_anggota" defaultValue={defaultValue ?? ""} aria-label="Pengembalian dari anggota trip" className="fselect" style={{ width: "auto", ...style }}>
      <option value="">Bukan pengembalian trip</option>
      {ada.map((t) => (
        <optgroup key={t.id} label={t.name}>
          {t.members.filter((m) => !m.is_me).map((m) => <option key={m.id} value={m.id}>Dari {m.name}</option>)}
        </optgroup>
      ))}
    </select>
  );
}
