"use client";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";

export type HasilSync = { ok: boolean; pesan: string } | null;

function Tombol() {
  const { pending } = useFormStatus();
  return (
    <button className="btn pill" style={{ height: 44, display: "inline-flex", alignItems: "center", gap: 8 }} disabled={pending} aria-busy={pending}>
      {pending && <span className="spin" aria-hidden />}
      {pending ? "Memproses…" : "Refresh email"}
    </button>
  );
}

export function RefreshEmail({ aksi }: { aksi: (prev: HasilSync, fd: FormData) => Promise<HasilSync> }) {
  const [hasil, jalankan] = useActionState(aksi, null);
  return (
    <div style={{ display: "grid", gap: 8, justifyItems: "end" }}>
      <form action={jalankan}><Tombol /></form>
      {hasil && (
        <div className={hasil.ok ? "note-ok" : "note-warn"} role="status" style={{ maxWidth: 260 }}>
          {hasil.ok ? "✓ Berhasil. " : "✗ Gagal. "}{hasil.pesan}
        </div>
      )}
    </div>
  );
}
