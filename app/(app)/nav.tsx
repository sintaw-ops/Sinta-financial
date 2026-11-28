"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const ITEMS = [
  { href: "/", label: "Beranda" },
  { href: "/inbox", label: "Inbox" },
  { href: "/tambah", label: "+ Tambah", plus: true },
];

export default function Nav({ pending }: { pending: number }) {
  const path = usePathname();
  return (
    <nav className="tabs">
      {ITEMS.map((i) => (
        <Link key={i.href} href={i.href} className={`${path === i.href ? "on" : ""} ${i.plus ? "plus" : ""}`}>
          {i.label}
          {i.href === "/inbox" && pending > 0 && <span className="dot">{pending}</span>}
        </Link>
      ))}
    </nav>
  );
}
