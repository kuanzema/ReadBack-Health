"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

interface Props {
  href: string;
  folder: "inbox" | "sent";
  icon: ReactNode;
  label: string;
}

export function LabelRailItem({ href, folder, icon, label }: Props) {
  const params = useSearchParams();
  const current = params.get("folder") === "sent" ? "sent" : "inbox";
  const active = current === folder;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors",
        active
          ? "bg-accent text-accent-foreground"
          : "text-muted-foreground hover:bg-muted/60 hover:text-foreground",
      )}
    >
      {active && (
        <span
          aria-hidden
          className="absolute inset-y-1.5 left-0 w-[2px] rounded-full bg-[var(--brand)]"
        />
      )}
      {icon}
      {label}
    </Link>
  );
}
