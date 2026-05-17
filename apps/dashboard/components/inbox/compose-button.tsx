"use client";

import { Pencil } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/button";

import { ComposeDialog } from "./compose-dialog";

export function ComposeButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="default"
        size="sm"
        className="w-full justify-center"
        onClick={() => setOpen(true)}
      >
        <Pencil className="h-3.5 w-3.5" aria-hidden />
        Compose
      </Button>
      <ComposeDialog open={open} onOpenChange={setOpen} />
    </>
  );
}
