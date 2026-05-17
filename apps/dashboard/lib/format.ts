const DATE_ONLY_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

export function formatDate(iso: string): string {
  // Bare YYYY-MM-DD has no time/timezone — render the literal date in local
  // time. (new Date("1990-01-01") parses as UTC midnight and shifts a day west
  // in non-UTC locales, which made DOBs render off-by-one.)
  const match = DATE_ONLY_RE.exec(iso);
  if (match) {
    const [, y, m, d] = match;
    const local = new Date(Number(y), Number(m) - 1, Number(d));
    return local.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }
  // ISO timestamps with an explicit time/zone get the standard locale conversion.
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function formatPhone(raw: string): string {
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 10) {
    return `(${digits.slice(0, 3)}) ${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  return raw;
}

export function initials(firstName: string, lastName: string): string {
  return `${firstName[0] ?? ""}${lastName[0] ?? ""}`.toUpperCase();
}
