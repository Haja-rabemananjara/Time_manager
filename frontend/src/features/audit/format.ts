const PARIS = "Europe/Paris";

const dateTime = new Intl.DateTimeFormat("fr-FR", {
  timeZone: PARIS,
  day: "2-digit",
  month: "2-digit",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
});

/** "2026-10-15T22:30:00Z" -> "16/10/2026 00:30:00", whatever the browser's zone. */
export function formatParis(iso: string): string {
  return dateTime.format(new Date(iso)).replace(",", "");
}

/** Payload as indented JSON; empty payloads read as "{}". */
export function formatDetails(details: Record<string, unknown>): string {
  return JSON.stringify(details ?? {}, null, 2);
}

/** First block of a UUID, enough to tell two targets apart in a table. */
export function shortId(id: string | null): string {
  return id ? id.slice(0, 8) : "";
}
