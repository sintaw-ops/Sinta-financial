"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";

type Toast = { tipe: "ok" | "err"; teks: string } | null;
const BATAS = 25_000;

/** Pop up "Memproses" saat form dikirim, lalu toast berhasil/gagal. Berlaku untuk semua form POST di aplikasi. */
export default function Feedback({ stamp }: { stamp: number }) {
  const [proses, setProses] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast>(null);
  const label = useRef("Berhasil disimpan");
  const mulai = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const path = usePathname();
  const sp = useSearchParams();
  const kunci = path + "?" + sp.toString();

  const selesai = (t: Toast) => {
    if (timer.current) clearTimeout(timer.current);
    setProses(null);
    if (t) { setToast(t); setTimeout(() => setToast((x) => (x === t ? null : x)), t.tipe === "ok" ? 2800 : 5000); }
  };

  useEffect(() => {
    const onSubmit = (ev: Event) => {
      const f = ev.target as HTMLFormElement;
      if (!(f instanceof HTMLFormElement) || ev.defaultPrevented) return;
      const s = (ev as SubmitEvent).submitter as HTMLElement | null;
      // form server action: method POST, atau tombolnya membawa formaction (action ada di tombol)
      if (f.method.toLowerCase() !== "post" && !s?.hasAttribute("formaction")) return;
      const t = (s?.textContent ?? "").trim();
      label.current = t && t.length <= 28 && !/^(simpan|ya)$/i.test(t) ? `${t} berhasil` : "Berhasil disimpan";
      mulai.current = Date.now();
      setToast(null);
      setProses("Memproses…");
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => selesai({ tipe: "err", teks: "Proses terlalu lama. Cek koneksi lalu coba lagi." }), BATAS);
    };
    document.addEventListener("submit", onSubmit, true);
    return () => document.removeEventListener("submit", onSubmit, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // halaman dirender ulang oleh server (stamp berubah) atau URL berubah = proses selesai
  useEffect(() => {
    if (!mulai.current || Date.now() - mulai.current < 150) return;
    mulai.current = 0;
    const sync = sp.get("sync");
    const e = sp.get("e") ?? (sync?.startsWith("Gagal") ? sync : null);
    selesai(e ? { tipe: "err", teks: e } : { tipe: "ok", teks: sync ?? label.current });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, kunci]);

  return (
    <>
      {proses && (
        <div role="status" aria-live="polite" style={{ position: "fixed", inset: 0, zIndex: 50, background: "rgba(27,26,23,.35)", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <div style={{ background: "#fff", borderRadius: 20, padding: "20px 28px", display: "flex", alignItems: "center", gap: 12, boxShadow: "0 16px 40px -12px rgba(27,26,23,.4)", fontWeight: 600, fontSize: 14 }}>
            <span style={{ width: 20, height: 20, borderRadius: "50%", border: "3px solid #E3F1EE", borderTopColor: "#0B6B5D", animation: "fb-spin .8s linear infinite" }} />
            {proses}
          </div>
        </div>
      )}
      {toast && (
        <div role="alert" onClick={() => setToast(null)} style={{ position: "fixed", left: 16, right: 16, bottom: 96, zIndex: 60, margin: "0 auto", maxWidth: 358, padding: "12px 16px", borderRadius: 16, fontSize: 13, fontWeight: 600, color: "#fff", background: toast.tipe === "ok" ? "linear-gradient(135deg,#12806F,#0A5A4E)" : "#B3261E", boxShadow: "0 12px 28px -10px rgba(27,26,23,.45)" }}>
          {toast.tipe === "ok" ? "✓ " : "⚠ "}{toast.teks}
        </div>
      )}
      <style>{"@keyframes fb-spin{to{transform:rotate(360deg)}}"}</style>
    </>
  );
}
