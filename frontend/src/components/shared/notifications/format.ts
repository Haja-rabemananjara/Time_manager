/** "il y a 5 min", "il y a 2 h", "il y a 3 j" (French, short). */
export function timeAgo(iso: string, now: Date = new Date()): string {
  const minutes = Math.max(
    0,
    Math.floor((now.getTime() - new Date(iso).getTime()) / 60_000),
  );
  if (minutes < 1) return "À l'instant";
  if (minutes < 60) return `Il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `Il y a ${hours} h`;
  return `Il y a ${Math.floor(hours / 24)} j`;
}

/** Badge text: caps at 99+. */
export function badgeText(count: number): string {
  return count > 99 ? "99+" : String(count);
}