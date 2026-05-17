"use client";

import { GripVertical } from "lucide-react";
import {
  Group,
  Panel,
  Separator,
  type GroupProps,
  type PanelProps,
  type SeparatorProps,
} from "react-resizable-panels";

import { cn } from "@/lib/utils";

export function ResizablePanelGroup({ className, ...props }: GroupProps) {
  return (
    <Group
      className={cn(
        "flex h-full w-full data-[orientation=vertical]:flex-col",
        className,
      )}
      {...props}
    />
  );
}

export const ResizablePanel = Panel;
export type { PanelProps as ResizablePanelProps };

export function ResizableHandle({
  className,
  withHandle,
  ...props
}: SeparatorProps & { withHandle?: boolean }) {
  return (
    <Separator
      className={cn(
        // Vertical bar between horizontal panels (default)
        "group relative flex w-px items-center justify-center bg-border transition-colors",
        "after:absolute after:inset-y-0 after:left-1/2 after:w-1.5 after:-translate-x-1/2",
        "hover:bg-foreground/30 data-[active=true]:bg-foreground/40",
        "cursor-col-resize",
        // Horizontal bar between vertical panels
        "data-[orientation=vertical]:h-px data-[orientation=vertical]:w-full",
        "data-[orientation=vertical]:after:left-0 data-[orientation=vertical]:after:h-1.5",
        "data-[orientation=vertical]:after:w-full data-[orientation=vertical]:after:-translate-y-1/2",
        "data-[orientation=vertical]:after:translate-x-0",
        "data-[orientation=vertical]:cursor-row-resize",
        className,
      )}
      {...props}
    >
      {withHandle && (
        <div className="z-10 flex h-7 w-3 items-center justify-center rounded-sm border bg-background shadow-sm group-hover:bg-accent">
          <GripVertical className="h-3 w-3 text-muted-foreground" />
        </div>
      )}
    </Separator>
  );
}
