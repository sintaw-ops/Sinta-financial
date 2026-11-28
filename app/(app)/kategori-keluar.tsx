"use client";
import { useState } from "react";

/** Pilih kategori dulu; pilihan Liburan/Belanja baru membuka trip, porsi, dan sumber dana. */
export function KategoriKeluar({ cats, defaultValue, label, children }: {
  cats: { id: string; name: string }[]; defaultValue: string; label: string; children: React.ReactNode;
}) {
  const [v, setV] = useState(defaultValue);
  const nama = cats.find((c) => c.id === v)?.name ?? "";
  const buka = /liburan|belanja/i.test(nama);
  return (
    <>
      <span className="muted">{label}</span>
      <select name="category_id" required value={v} onChange={(e) => setV(e.target.value)} className="fselect" style={{ width: "auto", flex: 1 }}>
        <option value="" disabled>Pilih kategori…</option>
        {cats.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
      </select>
      {buka && <div style={{ display: "flex", flexWrap: "wrap", gap: 8, width: "100%" }}>{children}</div>}
    </>
  );
}

/** Versi chip untuk halaman Edit: kategori + blok yang hanya terbuka untuk Liburan/Belanja. */
export function KategoriChips({ cats, defaultValue, children }: {
  cats: { id: string; name: string }[]; defaultValue: string; children: React.ReactNode;
}) {
  const [v, setV] = useState(defaultValue);
  const buka = /liburan|belanja/i.test(cats.find((c) => c.id === v)?.name ?? "");
  return (
    <>
      <div className="fgroup"><div className="flabel">Kategori (pengeluaran)</div>
        <div className="chips">{cats.map((c) => (
          <label className="chip" key={c.id}><input type="radio" name="category_id" value={c.id} checked={v === c.id} onChange={() => setV(c.id)} /><span>{c.name}</span></label>
        ))}</div></div>
      {buka && children}
    </>
  );
}
