"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Beranda", d: "M3 11l9-8 9 8v10H3z" },
  { href: "/inbox", label: "Inbox", d: "M3 13h5l2 3h4l2-3h5M5 4h14l2 9v7H3v-7z" },
  { href: "/tambah", label: "Tambah", big: true },
  { href: "/evaluasi", label: "Evaluasi", d: "M4 20V10M10 20V4M16 20v-7M22 20H2" },
  { href: "/rencana", label: "Rencana", d: "M4 6h16M4 12h16M4 18h16M9 4v4M15 10v4M8 16v4" },
];

export default function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  const aktif = (href: string) => (href === "/" ? path === "/" : href === "/rencana" ? path.startsWith("/rencana") || path.startsWith("/aset") : path.startsWith(href));
  return (
    <nav className="tabs" aria-label="Navigasi utama">
      {ITEMS.map((i) =>
        i.big ? (
          <Link key={i.href} href={i.href} aria-label="Tambah transaksi">
            <span className="fab">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
            </span>
          </Link>
        ) : (
          <Link key={i.href} href={i.href} className={aktif(i.href) ? "on" : ""}>
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={i.d} /></svg>
            <span>{i.label}</span>
            {i.href === "/inbox" && pending > 0 && <span className="dot">{pending}</span>}
          </Link>
        ),
      )}
    </nav>
  );
}
