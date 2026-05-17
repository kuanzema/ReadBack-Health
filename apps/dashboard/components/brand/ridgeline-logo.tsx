import { cn } from "@/lib/utils";

interface RidgelineLogoProps {
  className?: string;
  /** When true, render the wordmark beside the glyph. */
  showWordmark?: boolean;
}

/**
 * Ridgeline Health brand mark — a softened squircle holding a peak/ridge
 * with an inset cardiogram pulse. Uses currentColor so it inherits the
 * accent class applied at the call site.
 */
export function RidgelineLogo({ className, showWordmark = false }: RidgelineLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <span
        aria-hidden
        className="relative inline-flex h-8 w-8 items-center justify-center rounded-[9px] bg-gradient-to-br from-[var(--brand)] to-[var(--brand-deep)] text-white shadow-sm ring-1 ring-[var(--brand-deep)]/30"
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="h-[18px] w-[18px]"
        >
          {/* Ridgeline peaks */}
          <path d="M3 17 L9 9 L13 13 L16 10 L21 17" />
          {/* Pulse blip across the base */}
          <path
            d="M3 20 H8 L9.5 17.5 L11 22 L13 19 H21"
            strokeWidth="1.4"
            opacity="0.55"
          />
        </svg>
      </span>
      {showWordmark && (
        <span className="flex flex-col leading-none">
          <span className="text-[15px] font-semibold tracking-tight text-foreground">
            Ridgeline Health
          </span>
          <span className="mt-0.5 text-[10px] font-medium uppercase tracking-[0.14em] text-muted-foreground">
            CareOps Workbench
          </span>
        </span>
      )}
    </span>
  );
}
