"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "Factory" },
  { href: "/library", label: "Library" },
  { href: "/rules", label: "Rules" },
  { href: "/demo", label: "Try it" },
  { href: "/districts", label: "Districts", wide: true },
];

export function Nav({ brand }: { brand: React.ReactNode }) {
  const path = usePathname();
  return (
    <nav className="nav-in glass" aria-label="Main">
      <Link href="/" className="brand" aria-label="RELIEF, home">
        {brand}
        <span className="brand-word" aria-hidden="true">RELIEF</span>
      </Link>
      <div className="nav-links">
        {LINKS.map((l) => {
          const on = l.href === "/" ? path === "/" : path.startsWith(l.href);
          return (
            <Link key={l.href} href={l.href} aria-current={on ? "page" : undefined} className={"wide" in l && l.wide ? "wide-only" : undefined}>
              {l.label}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
