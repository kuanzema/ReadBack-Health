import { Bell } from "lucide-react";
import Link from "next/link";

import { RidgelineLogo } from "@/components/brand/ridgeline-logo";
import { OrganizationSwitcher } from "@/components/chrome/organization-switcher";
import { PatientSearch, type PatientSearchEntry } from "@/components/chrome/patient-search";
import { UserButton } from "@/components/chrome/user-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { getAllPatients, deriveTask } from "@/lib/patients";

type NavItem = { label: string; href: string; active?: boolean };

const NAV_ITEMS: readonly NavItem[] = [
  { label: "Workbench", href: "/", active: true },
  { label: "Patients", href: "#" },
  { label: "Inbox", href: "#" },
  { label: "Reports", href: "#" },
];

export function AppHeader() {
  return (
    <header className="sticky top-0 z-40 flex h-14 shrink-0 items-center gap-4 border-b border-border/70 bg-background/85 px-4 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      {/* Brand */}
      <div className="flex items-center gap-3">
        <Link
          href="/"
          aria-label="Ridgeline Health — CareOps Workbench home"
          className="-mx-1 rounded-md px-1 py-0.5 transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
        >
          <RidgelineLogo showWordmark />
        </Link>
        <div className="hidden h-6 w-px bg-border lg:block" />
        <OrganizationSwitcher className="hidden lg:inline-flex" />
      </div>

      {/* Primary nav */}
      <nav className="hidden items-center gap-0.5 lg:flex">
        {NAV_ITEMS.map((item) => (
          <a
            key={item.label}
            href={item.href}
            aria-current={item.active ? "page" : undefined}
            className={
              "relative rounded-md px-2.5 py-1.5 text-[13px] font-medium transition-colors " +
              (item.active
                ? "bg-muted/70 text-foreground"
                : "text-muted-foreground hover:bg-muted/40 hover:text-foreground")
            }
          >
            {item.active && (
              <span
                aria-hidden
                className="mr-1.5 inline-block h-1.5 w-1.5 rounded-full bg-[var(--brand)] align-middle"
              />
            )}
            {item.label}
          </a>
        ))}
      </nav>

      {/* Search */}
      <div className="ml-auto flex max-w-md flex-1 items-center md:ml-6">
        <PatientSearch patients={buildSearchEntries()} />
      </div>

      {/* Right cluster */}
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label="Notifications"
          className="relative h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
        >
          <Bell className="h-4 w-4" />
          <span className="absolute right-2 top-2 inline-flex h-1.5 w-1.5 rounded-full bg-[var(--brand)] ring-2 ring-background" />
        </Button>
        <ThemeToggle />
        <div className="mx-1 h-6 w-px bg-border" />
        <UserButton
          name="Dr. Anita Rao"
          role="Attending, Internal Medicine"
          initials="AR"
          email="anita.rao@ridgelinehealth.org"
        />
      </div>
    </header>
  );
}

function buildSearchEntries(): PatientSearchEntry[] {
  return getAllPatients().map((p) => ({
    id: p.id,
    name: `${p.demographics.firstName} ${p.demographics.lastName}`,
    mrn: p.mrn,
    language: p.demographics.preferredLanguage,
    primaryCondition: p.problemList[0]?.condition ?? "",
    taskType: deriveTask(p).taskType,
  }));
}
