"use client";
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div style={{ padding: 24 }}>
      <h2>Terjadi kesalahan</h2>
      <p className="sub">{error.message || "Coba lagi."}{error.digest ? ` (kode ${error.digest})` : ""}</p>
      <button className="btn pill" onClick={() => reset()}>Coba lagi</button>
    </div>
  );
}
