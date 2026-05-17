"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import {
  type PanelImperativeHandle,
  type PanelSize,
} from "react-resizable-panels";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { cn } from "@/lib/utils";

interface Props {
  queue: ReactNode;
  main: ReactNode;
  calendar: ReactNode | null;
}

// Treat a panel as collapsed when it's at (or near) its collapsedSize of 48px.
const COLLAPSED_PX = 60;

export function WorkbenchShell({ queue, main, calendar }: Props) {
  const queueRef = useRef<PanelImperativeHandle | null>(null);
  const calendarRef = useRef<PanelImperativeHandle | null>(null);
  const [queueCollapsed, setQueueCollapsed] = useState(false);
  const [calendarCollapsed, setCalendarCollapsed] = useState(false);

  function onQueueResize(s: PanelSize) {
    setQueueCollapsed(s.inPixels <= COLLAPSED_PX);
  }

  function onCalendarResize(s: PanelSize) {
    setCalendarCollapsed(s.inPixels <= COLLAPSED_PX);
  }

  return (
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      <ResizablePanel
        id="queue"
        panelRef={queueRef}
        collapsible
        collapsedSize="48px"
        defaultSize="20%"
        minSize="14%"
        maxSize="40%"
        onResize={onQueueResize}
      >
        {queueCollapsed ? (
          <CollapsedRail
            label="Today's Calls"
            side="left"
            onExpand={() => queueRef.current?.expand()}
          />
        ) : (
          <div className="relative h-full">
            {queue}
            <CollapseTab
              side="left"
              ariaLabel="Collapse patient queue"
              onClick={() => queueRef.current?.collapse()}
            />
          </div>
        )}
      </ResizablePanel>

      <ResizableHandle withHandle />

      <ResizablePanel id="main" defaultSize={calendar ? "55%" : "80%"} minSize="30%">
        {main}
      </ResizablePanel>

      {calendar !== null && (
        <>
          <ResizableHandle withHandle />
          <ResizablePanel
            id="calendar"
            panelRef={calendarRef}
            collapsible
            collapsedSize="48px"
            defaultSize="25%"
            minSize="15%"
            maxSize="40%"
            onResize={onCalendarResize}
          >
            {calendarCollapsed ? (
              <CollapsedRail
                label="Scheduling"
                side="right"
                onExpand={() => calendarRef.current?.expand()}
              />
            ) : (
              <div className="relative h-full">
                {calendar}
                <CollapseTab
                  side="right"
                  ariaLabel="Collapse scheduling panel"
                  onClick={() => calendarRef.current?.collapse()}
                />
              </div>
            )}
          </ResizablePanel>
        </>
      )}
    </ResizablePanelGroup>
  );
}

/** Small chevron pinned to the panel's inside edge (closest to the main column). */
function CollapseTab({
  side,
  onClick,
  ariaLabel,
}: {
  side: "left" | "right";
  onClick: () => void;
  ariaLabel: string;
}) {
  const Icon = side === "left" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn(
        "group absolute top-1/2 z-20 flex h-12 w-5 -translate-y-1/2 items-center justify-center rounded-md border border-border/70 bg-background/85 text-muted-foreground opacity-60 shadow-sm backdrop-blur transition-all hover:bg-muted hover:text-foreground hover:opacity-100",
        side === "left" ? "right-1.5" : "left-1.5",
      )}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden />
    </button>
  );
}

/** Vertical rail shown when the panel is fully collapsed — expand button + label. */
function CollapsedRail({
  side,
  label,
  onExpand,
}: {
  side: "left" | "right";
  label: string;
  onExpand: () => void;
}) {
  const Icon = side === "left" ? ChevronRight : ChevronLeft;
  return (
    <aside
      className={cn(
        "flex h-full w-full flex-col items-center gap-3 bg-sidebar py-3",
        side === "left" ? "border-r" : "border-l",
        "border-border/70",
      )}
    >
      <button
        type="button"
        onClick={onExpand}
        aria-label={`Expand ${label}`}
        className="flex h-7 w-7 items-center justify-center rounded-md border border-border/60 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <Icon className="h-4 w-4" aria-hidden />
      </button>
      <span
        className="select-none text-[10px] font-medium uppercase tracking-[0.18em] text-muted-foreground"
        style={{ writingMode: "vertical-rl", transform: "rotate(180deg)" }}
      >
        {label}
      </span>
    </aside>
  );
}
