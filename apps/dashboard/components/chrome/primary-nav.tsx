"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

type NavItem = {
  label: string;
  href: string;
  isActive: (pathname: string) => boolean;
};

const NAV_ITEMS: readonly NavItem[] = [
  { label: "Workbench", href: "/", isActive: (p) => p === "/" },
  { label: "Patients", href: "#", isActive: () => false },
  {
    label: "Inbox",
    href: "/inbox",
    isActive: (p) => p === "/inbox" || p.startsWith("/inbox/"),
  },
  { label: "Reports", href: "#", isActive: () => false },
];

export function PrimaryNav() {
  const pathname = usePathname();
  return (
    <nav className="hidden items-center gap-0.5 lg:flex">
      {NAV_ITEMS.map((item) => {
        const active = item.isActive(pathname);
        return (
          <Link
            key={item.label}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
              active
                ? "bg-muted/70 text-foreground"
                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground",
            )}
          >
            {active && (
              <span
                aria-hidden
                className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--brand)] align-middle"
              />
            )}
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
