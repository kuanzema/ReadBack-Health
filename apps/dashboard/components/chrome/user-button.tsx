"use client";

import { ChevronsUpDown, Cog, LogOut, Repeat2, UserCog } from "lucide-react";

import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

interface UserButtonProps {
  name: string;
  role: string;
  initials: string;
  email: string;
  className?: string;
}

export function UserButton({ name, role, initials, email, className }: UserButtonProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <button
            type="button"
            className={cn(
              "group flex items-center gap-2.5 rounded-full border border-border/80 bg-card/60 py-1 pr-2.5 pl-1 text-left shadow-sm backdrop-blur transition-all hover:border-border hover:bg-card hover:shadow-md focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40 aria-expanded:border-border aria-expanded:bg-card aria-expanded:shadow-md",
              className,
            )}
          />
        }
      >
        <Avatar size="sm" className="size-7">
          <AvatarFallback className="bg-gradient-to-br from-[var(--brand)] to-[var(--brand-deep)] text-[11px] font-semibold text-white">
            {initials}
          </AvatarFallback>
        </Avatar>
        <div className="hidden flex-col leading-tight sm:flex">
          <span className="text-[12px] font-semibold tracking-tight text-foreground">
            {name}
          </span>
          <span className="text-[10px] font-medium text-muted-foreground">
            {role}
          </span>
        </div>
        <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-foreground group-aria-expanded:text-foreground" />
      </DropdownMenuTrigger>

      <DropdownMenuContent
        align="end"
        sideOffset={8}
        className="w-72 p-0"
      >
        <div className="flex items-center gap-3 px-3 py-3">
          <Avatar size="lg" className="size-10">
            <AvatarFallback className="bg-gradient-to-br from-[var(--brand)] to-[var(--brand-deep)] text-sm font-semibold text-white">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex min-w-0 flex-col leading-tight">
            <span className="truncate text-[13px] font-semibold text-foreground">
              {name}
            </span>
            <span className="truncate text-[11px] text-muted-foreground">
              {email}
            </span>
            <span className="mt-0.5 truncate text-[10px] font-medium text-muted-foreground/80">
              {role}
            </span>
          </div>
        </div>

        <DropdownMenuSeparator className="mx-0 my-0" />

        <DropdownMenuGroup className="p-1">
          <DropdownMenuItem className="gap-2 px-2 py-1.5 text-[12.5px]">
            <UserCog className="size-4 text-muted-foreground" />
            <span>Manage account</span>
          </DropdownMenuItem>
          <DropdownMenuItem className="gap-2 px-2 py-1.5 text-[12.5px]">
            <Repeat2 className="size-4 text-muted-foreground" />
            <span>Switch account</span>
            <ChevronsUpDown className="ml-auto size-3 text-muted-foreground/70" />
          </DropdownMenuItem>
        </DropdownMenuGroup>

        <DropdownMenuSeparator className="mx-0 my-0" />

        <div className="p-1">
          <DropdownMenuItem
            variant="destructive"
            className="gap-2 px-2 py-1.5 text-[12.5px]"
          >
            <LogOut className="size-4" />
            <span>Sign out</span>
          </DropdownMenuItem>
        </div>

        <div className="flex items-center justify-between border-t border-border/70 px-3 py-2 text-[10px] text-muted-foreground/80">
          <span>Secured by Ridgeline ID</span>
          <Cog className="size-3" />
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
