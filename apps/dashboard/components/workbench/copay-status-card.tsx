"use client";

import { ExternalLink, ReceiptText } from "lucide-react";
import { useEffect, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type CopayDisplayStatus =
  | "sent"
  | "paid"
  | "updated"
  | "unavailable"
  | "void"
  | "uncollectible";

interface CopayStatus {
  paymentQuoteId: string;
  patientId: string;
  appointmentId: string;
  status: CopayDisplayStatus;
  statusLabel: string;
  amountDueCents: number;
  amountPaidCents: number;
  currency: string;
  paymentUrl?: string;
  provider?: string;
  providerInvoiceId?: string;
  providerCustomerId?: string;
  createdAt?: string;
  updatedAt?: string;
  paidAt?: string;
}

interface CopayStatusResponse {
  copay: CopayStatus | null;
}

interface CopayStatusCardProps {
  patientId: string;
}

const POLL_MS = 8_000;

export function CopayStatusCard({ patientId }: CopayStatusCardProps) {
  const [copay, setCopay] = useState<CopayStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();

    async function load() {
      try {
        setError(null);
        const response = await fetch(
          `/api/patients/${encodeURIComponent(patientId)}/copay-status`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
        const data = (await response.json()) as CopayStatusResponse;
        setCopay(data.copay);
      } catch (err) {
        if ((err as Error).name === "AbortError") {
          return;
        }
        setError(err instanceof Error ? err.message : "copay status failed");
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    }

    void load();
    const interval = window.setInterval(() => void load(), POLL_MS);
    return () => {
      controller.abort();
      window.clearInterval(interval);
    };
  }, [patientId]);

  const badge = copay ? badgeFor(copay.status) : null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-3">
          <CardTitle className="flex items-center gap-2 text-base">
            <ReceiptText className="size-4 text-muted-foreground" aria-hidden />
            Copay
          </CardTitle>
          {copay ? (
            <Badge className={cn("text-[10px]", badge?.className)}>
              {copay.statusLabel}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px]">
              {loading ? "Loading" : "None"}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        {error ? (
          <p className="text-sm text-muted-foreground">
            Copay status unavailable ({error})
          </p>
        ) : !copay ? (
          <p className="text-sm text-muted-foreground">
            {loading ? "Checking copay status..." : "No copay invoice on file."}
          </p>
        ) : (
          <div className="grid gap-3 text-sm md:grid-cols-[1fr_auto] md:items-start">
            <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
              <Field label="Due" value={formatMoney(copay.amountDueCents, copay.currency)} />
              <Field label="Paid" value={formatMoney(copay.amountPaidCents, copay.currency)} />
              <Field label="Updated" value={formatTimestamp(copay.updatedAt)} />
              <Field label="Paid at" value={formatTimestamp(copay.paidAt)} />
              <Field label="Invoice" value={copay.providerInvoiceId ?? "—"} wide />
            </div>
            {copay.paymentUrl && (
              <a
                href={copay.paymentUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                Open invoice
                <ExternalLink className="size-3.5" aria-hidden />
              </a>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function Field({
  label,
  value,
  wide = false,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <p className={cn("min-w-0 text-xs", wide && "col-span-2")}>
      <span className="text-muted-foreground">{label}: </span>
      <span className="break-words font-medium">{value}</span>
    </p>
  );
}

function badgeFor(status: CopayDisplayStatus): { className: string } {
  switch (status) {
    case "paid":
      return { className: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400" };
    case "sent":
      return { className: "bg-sky-500/15 text-sky-700 dark:text-sky-400" };
    case "unavailable":
    case "void":
    case "uncollectible":
      return { className: "bg-destructive/10 text-destructive" };
    case "updated":
      return { className: "bg-amber-500/15 text-amber-700 dark:text-amber-400" };
  }
}

function formatMoney(cents: number, currency: string): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
  }).format(cents / 100);
}

function formatTimestamp(value: string | undefined): string {
  if (!value) {
    return "—";
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
