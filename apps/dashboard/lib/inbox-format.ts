export interface ParsedAddress {
  name: string;
  email: string;
}

export function parseAddress(raw: string): ParsedAddress {
  const trimmed = raw.trim();
  const match = trimmed.match(/^(.*?)\s*<([^>]+)>$/);
  if (match) {
    const [, name, email] = match;
    return { name: name.trim().replace(/^"|"$/g, "") || email.trim(), email: email.trim() };
  }
  return { name: trimmed, email: trimmed };
}

export function displayName(raw: string | undefined): string {
  if (!raw) return "Unknown sender";
  const parsed = parseAddress(raw);
  return parsed.name || parsed.email;
}

export function shortAddress(raw: string | undefined): string {
  if (!raw) return "";
  return parseAddress(raw).email;
}

export function initialsFromAddress(raw: string | undefined): string {
  if (!raw) return "?";
  const { name } = parseAddress(raw);
  const parts = name.split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return (parts[0][0] ?? "?").toUpperCase();
  return ((parts[0][0] ?? "") + (parts[parts.length - 1][0] ?? "")).toUpperCase();
}

export function formatThreadTimestamp(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  }
  const sameYear = d.getFullYear() === now.getFullYear();
  if (sameYear) {
    return d.toLocaleDateString("en-US", { month: "short", day: "numeric" });
  }
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatMessageTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export function summarizeParticipants(
  senders: readonly string[],
  inboxAddress: string,
): string {
  if (senders.length === 0) return "(no participants)";
  const others = senders.filter(
    (s) => !s.toLowerCase().includes(inboxAddress.toLowerCase()),
  );
  const display = others.length > 0 ? others : senders;
  const names = display.map((s) => displayName(s));
  if (names.length <= 2) return names.join(", ");
  return `${names[0]}, ${names[1]} +${names.length - 2}`;
}
