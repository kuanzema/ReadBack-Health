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
  labels: ReactNode;
  list: ReactNode;
  view: ReactNode;
}

const COLLAPSED_PX = 60;

export function InboxShell({ labels, list, view }: Props) {
  const labelsRef = useRef<PanelImperativeHandle | null>(null);
  const [labelsCollapsed, setLabelsCollapsed] = useState(false);

  function onLabelsResize(s: PanelSize) {
    setLabelsCollapsed(s.inPixels <= COLLAPSED_PX);
  }

  return (
    <ResizablePanelGroup orientation="horizontal" className="h-full">
      <ResizablePanel
        id="inbox-labels"
        panelRef={labelsRef}
        collapsible
        collapsedSize="48px"
        defaultSize="14%"
        minSize="10%"
        maxSize="22%"
        onResize={onLabelsResize}
      >
        {labelsCollapsed ? (
          <CollapsedRail
            label="Folders"
            side="left"
            onExpand={() => labelsRef.current?.expand()}
          />
        ) : (
          <div className="relative h-full">
            {labels}
            <CollapseTab
              side="left"
              ariaLabel="Collapse folder rail"
              onClick={() => labelsRef.current?.collapse()}
            />
          </div>
        )}
      </ResizablePanel>

      <ResizableHandle withHandle />

      <ResizablePanel id="inbox-list" defaultSize="30%" minSize="22%" maxSize="45%">
        {list}
      </ResizablePanel>

      <ResizableHandle withHandle />

      <ResizablePanel id="inbox-view" defaultSize="56%" minSize="30%">
        {view}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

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
