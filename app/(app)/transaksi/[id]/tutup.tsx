"use client";
import { useRouter } from "next/navigation";

/** Kembali ke halaman asal (riwayat browser). Kalau dibuka langsung tanpa riwayat, pakai tujuan cadangan. */
export default function Tutup({ cadangan }: { cadangan: string }) {
  const router = useRouter();
  return (
    <a
      href={cadangan}
      className="btn link"
      onClick={(ev) => {
        ev.preventDefault();
        if (window.history.length > 1) router.back();
        else router.push(cadangan);
      }}
    >
      Tutup
    </a>
  );
}
