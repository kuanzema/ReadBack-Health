"use client";

import { Check, ChevronsUpDown, Plus, Settings2 } from "lucide-react";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface Org {
  name: string;
  monogram: string;
  tone: "brand" | "indigo" | "amber" | "teal";
}

const TONE_CLASSES: Record<Org["tone"], string> = {
  brand: "bg-gradient-to-br from-[var(--brand)] to-[var(--brand-deep)] text-white",
  indigo: "bg-gradient-to-br from-indigo-500 to-indigo-700 text-white",
  amber: "bg-gradient-to-br from-amber-400 to-amber-600 text-white",
  teal: "bg-gradient-to-br from-teal-500 to-teal-700 text-white",
};

const CURRENT_ORG: Org = {
  name: "Ridgeline Health",
  monogram: "RH",
  tone: "brand",
};

const OTHER_ORGS: Org[] = [
  { name: "Northbay Medical Center", monogram: "NM", tone: "indigo" },
  { name: "Cascade Family Practice", monogram: "CF", tone: "teal" },
  { name: "Summit Cardiology", monogram: "SC", tone: "amber" },
];

function OrgMonogram({ org, size = "sm" }: { org: Org; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-flex shrink-0 items-center justify-center rounded-md font-semibold tracking-tight ring-1 ring-foreground/10",
        size === "sm" ? "size-5 text-[9px]" : "size-7 text-[11px]",
        TONE_CLASSES[org.tone],
      )}
    >
      {org.monogram}
    </span>
  );
}

interface OrganizationSwitcherProps {
  className?: string;
}

export function OrganizationSwitcher({ className }: OrganizationSwitcherProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(
              "group flex items-center gap-2 rounded-full border border-border/80 bg-card/60 py-1 pr-2.5 pl-1.5 text-left shadow-sm backdrop-blur transition-all hover:border-border hover:bg-card hover:shadow-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-expanded:border-border aria-expanded:bg-card aria-expanded:shadow-md",
              className,
            )}
          />
        }
      >
        <OrgMonogram org={CURRENT_ORG} />
        <span className="hidden text-[12px] font-semibold tracking-tight text-foreground md:inline">
          {CURRENT_ORG.name}
        </span>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-aria-expanded:text-foreground" />
      </DropdownMenuTrigger>

      <DropdownMenuContent align="start" sideOffset={8} className="w-72 p-0">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 pt-3 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground/80">
            Current organization
          </DropdownMenuLabel>
          <div className="flex items-center gap-2.5 px-3 pb-2">
            <OrgMonogram org={CURRENT_ORG} size="md" />
            <div className="flex min-w-0 flex-col leading-tight">
              <span className="truncate text-[13px] font-semibold text-foreground">
                {CURRENT_ORG.name}
              </span>
              <span className="text-[10px] text-muted-foreground">Admin · 84 members</span>
            </div>
            <Check className="ml-auto size-4 text-[var(--brand)]" />
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="mx-0 my-0" />

        <DropdownMenuGroup>
          <DropdownMenuLabel className="px-3 pt-2 pb-1 text-[10px] uppercase tracking-wider text-muted-foreground/80">
            Switch organization
          </DropdownMenuLabel>
          <div className="p-1">
            {OTHER_ORGS.map((org) => (
              <DropdownMenuItem
                key={org.name}
                className="gap-2.5 px-2 py-1.5 text-[12.5px]"
              >
                <OrgMonogram org={org} />
                <span className="truncate">{org.name}</span>
              </DropdownMenuItem>
            ))}
          </div>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="mx-0 my-0" />

        <DropdownMenuGroup className="p-1">
          <DropdownMenuItem className="gap-2 px-2 py-1.5 text-[12.5px]">
            <Plus className="size-4 text-muted-foreground" />
            <span>Create organization</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 px-2 py-1.5 text-[12.5px]">
            <Settings2 className="size-4 text-muted-foreground" />
            <span>Manage organization</span>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
