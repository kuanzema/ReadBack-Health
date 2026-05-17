"use client";

import { Search } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

export interface PatientSearchEntry {
  id: string;
  name: string;
  mrn: string;
  language: string;
  primaryCondition: string;
  taskType: string;
}

interface Props {
  patients: PatientSearchEntry[];
}

const MAX_RESULTS = 8;

export function PatientSearch({ patients }: Props) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [highlighted, setHighlighted] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const matches = useMemo(() => {
    const t = query.trim().toLowerCase();
    if (!t) return [];
    return patients
      .filter((p) => {
        return (
          p.name.toLowerCase().includes(t) ||
          p.mrn.toLowerCase().includes(t) ||
          p.primaryCondition.toLowerCase().includes(t) ||
          p.language.toLowerCase().includes(t)
        );
      })
      .slice(0, MAX_RESULTS);
  }, [query, patients]);

  useEffect(() => {
    setHighlighted(0);
  }, [query]);

  // ⌘K / Ctrl+K focuses the search.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        inputRef.current?.select();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function navigate(id: string) {
    router.push(`/?patient=${id}`);
    setQuery("");
    setOpen(false);
    inputRef.current?.blur();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      setQuery("");
      setOpen(false);
      inputRef.current?.blur();
      return;
    }
    if (!matches.length) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlighted((h) => Math.min(h + 1, matches.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlighted((h) => Math.max(h - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const m = matches[highlighted];
      if (m) navigate(m.id);
    }
  }

  const showDropdown = open && query.trim().length > 0;
  const showEmpty = showDropdown && matches.length === 0;

  return (
    <div className="relative w-full">
      <label className="group relative flex w-full items-center">
        <Search
          aria-hidden
          className="absolute left-2.5 h-3.5 w-3.5 text-muted-foreground/80 transition-colors group-focus-within:text-foreground"
        />
        <input
          ref={inputRef}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={onKeyDown}
          onFocus={() => setOpen(true)}
          onBlur={() => {
            // delay so a click on a dropdown item registers before close
            window.setTimeout(() => setOpen(false), 120);
          }}
          type="search"
          placeholder="Search patients, MRN, or notes…"
          aria-label="Search patients"
          aria-expanded={showDropdown}
          aria-controls="patient-search-results"
          autoComplete="off"
          className="h-8 w-full rounded-md border border-border/70 bg-muted/40 pl-8 pr-12 text-[12.5px] text-foreground placeholder:text-muted-foreground/80 transition-colors hover:bg-muted/60 focus:bg-card focus:outline-none focus:ring-[3px] focus:ring-ring/30"
        />
        <kbd className="pointer-events-none absolute right-1.5 hidden h-5 select-none items-center gap-1 rounded border border-border/60 bg-background px-1.5 font-mono text-[10px] font-medium text-muted-foreground sm:flex">
          ⌘K
        </kbd>
      </label>

      {showDropdown && (
        <div
          id="patient-search-results"
          role="listbox"
          className="absolute left-0 right-0 top-9 z-50 overflow-hidden rounded-md border border-border/70 bg-popover shadow-lg"
        >
          {showEmpty ? (
            <p className="px-3 py-3 text-xs text-muted-foreground">
              No patients match &ldquo;{query}&rdquo;
            </p>
          ) : (
            <ul className="scrollbar-thin max-h-80 overflow-y-auto">
              {matches.map((m, i) => {
                const active = i === highlighted;
                return (
                  <li
                    key={m.id}
                    role="option"
                    aria-selected={active}
                    onMouseEnter={() => setHighlighted(i)}
                    onMouseDown={(e) => {
                      // mousedown fires before input blur; this keeps the click working
                      e.preventDefault();
                      navigate(m.id);
                    }}
                    className={
                      "cursor-pointer border-b border-border/40 px-3 py-2 last:border-b-0 " +
                      (active ? "bg-accent text-accent-foreground" : "")
                    }
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="truncate text-sm font-medium">
                        {highlightMatch(m.name, query)}
                      </span>
                      <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        {m.mrn}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-muted-foreground">
                      <span>{m.language}</span>
                      {m.primaryCondition && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="truncate">{m.primaryCondition}</span>
                        </>
                      )}
                      {m.taskType && (
                        <>
                          <span aria-hidden>·</span>
                          <span className="truncate text-muted-foreground/80">
                            {m.taskType}
                          </span>
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="flex items-center justify-between border-t border-border/40 bg-muted/30 px-3 py-1.5 text-[10px] text-muted-foreground">
            <span>
              {matches.length > 0
                ? `${matches.length} match${matches.length === 1 ? "" : "es"}`
                : "Type to search"}
            </span>
            <span className="font-mono">↑↓ Enter · Esc</span>
          </div>
        </div>
      )}
    </div>
  );
}

function highlightMatch(text: string, query: string) {
  const q = query.trim();
  if (!q) return text;
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0) return text;
  return (
    <>
      {text.slice(0, i)}
      <mark className="rounded-sm bg-[var(--brand)]/30 px-0.5 text-foreground">
        {text.slice(i, i + q.length)}
      </mark>
      {text.slice(i + q.length)}
    </>
  );
}
