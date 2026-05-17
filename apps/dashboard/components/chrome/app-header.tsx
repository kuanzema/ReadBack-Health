import { Bell } from "lucide-react";
import Link from "next/link";

import { RidgelineLogo } from "@/components/brand/ridgeline-logo";
import { OrganizationSwitcher } from "@/components/chrome/organization-switcher";
import { PatientSearch, type PatientSearchEntry } from "@/components/chrome/patient-search";
import { PrimaryNav } from "@/components/chrome/primary-nav";
import { UserButton } from "@/components/chrome/user-button";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { Button } from "@/components/ui/button";
import { getAllPatients, deriveTask } from "@/lib/patients";

export async function AppHeader() {
  const entries = await buildSearchEntries();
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

      <PrimaryNav />

      {/* Search */}
      <div className="ml-auto flex max-w-md flex-1 items-center md:ml-6">
        <PatientSearch patients={entries} />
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

async function buildSearchEntries(): Promise<PatientSearchEntry[]> {
  const patients = await getAllPatients();
  return patients.map((p) => ({
    id: p.id,
    name: `${p.demographics.firstName} ${p.demographics.lastName}`,
    mrn: p.mrn,
    language: p.demographics.preferredLanguage,
    primaryCondition: p.problemList[0]?.condition ?? "",
    taskType: deriveTask(p).taskType,
  }));
}
