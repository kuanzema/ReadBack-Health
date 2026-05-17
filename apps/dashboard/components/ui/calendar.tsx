"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { DayPicker, type DayPickerProps } from "react-day-picker";

import { cn } from "@/lib/utils";

export type CalendarProps = DayPickerProps;

/**
 * Compact calendar styled to match the workbench. Built on react-day-picker v10.
 * Single-month, week-row layout sized for ~280px panels.
 */
export function Calendar({
  className,
  classNames,
  showOutsideDays = true,
  ...props
}: CalendarProps) {
  return (
    <DayPicker
      showOutsideDays={showOutsideDays}
      className={cn("w-full", className)}
      classNames={{
        root: "w-full text-foreground",
        months: "flex flex-col gap-2",
        month: "flex flex-col gap-2 w-full",
        month_caption: "flex h-8 items-center justify-center px-8 relative",
        caption_label: "text-[13px] font-medium",
        nav: "absolute inset-x-0 top-0 flex h-8 items-center justify-between px-1",
        button_previous:
          "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors",
        button_next:
          "inline-flex h-7 w-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted/60 hover:text-foreground transition-colors",
        month_grid: "w-full border-collapse",
        weekdays: "flex w-full",
        weekday:
          "flex-1 text-[10px] font-medium uppercase tracking-wider text-muted-foreground py-1",
        weeks: "",
        week: "flex w-full mt-0.5",
        day: "relative flex-1 p-0 text-center text-[12.5px] focus-within:relative focus-within:z-10",
        day_button:
          "inline-flex h-8 w-full items-center justify-center rounded-md hover:bg-muted/60 transition-colors",
        today: "font-semibold text-[var(--brand)]",
        selected:
          "[&_button]:bg-[var(--brand)] [&_button]:text-background [&_button]:hover:bg-[var(--brand-deep,var(--brand))]",
        outside: "[&_button]:text-muted-foreground/40",
        disabled: "[&_button]:text-muted-foreground/30 [&_button]:pointer-events-none",
        hidden: "invisible",
        ...classNames,
      }}
      components={{
        Chevron: ({ orientation }) =>
          orientation === "left" ? (
            <ChevronLeft className="h-4 w-4" aria-hidden />
          ) : (
            <ChevronRight className="h-4 w-4" aria-hidden />
          ),
      }}
      {...props}
    />
  );
}
