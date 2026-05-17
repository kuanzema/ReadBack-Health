"use client";

import { Moon, Sun } from "lucide-react";

import { Button } from "@/components/ui/button";
import { useTheme } from "@/components/theme/theme-provider";

export function ThemeToggle() {
  const { resolvedTheme, toggle } = useTheme();
  const isDark = resolvedTheme === "dark";

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={isDark ? "Switch to light mode" : "Switch to dark mode"}
      onClick={toggle}
      className="relative h-9 w-9 rounded-full text-muted-foreground hover:text-foreground"
    >
      <Sun
        className={
          "absolute h-4 w-4 transition-all duration-300 " +
          (isDark ? "scale-0 rotate-90 opacity-0" : "scale-100 rotate-0 opacity-100")
        }
      />
      <Moon
        className={
          "absolute h-4 w-4 transition-all duration-300 " +
          (isDark ? "scale-100 rotate-0 opacity-100" : "scale-0 -rotate-90 opacity-0")
        }
      />
      <span className="sr-only">Toggle theme</span>
    </Button>
  );
}
