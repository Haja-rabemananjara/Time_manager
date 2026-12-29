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

/** The screen each notification opens. A type absent here has none yet. */
const ROUTES: Record<string, string> = {
  account_created: "/profil",
  role_changed: "/profil",
  team_changed: "/planning",
  remote_decided: "/planning",
  remote_requested: "/manager",
  compliance_alert: "/manager",
  feedback_received: "/feedback",
  long_shift_warning: "/pointages",
  incomplete_clock: "/pointages",
  clock_needs_review: "/manager",
  missing_setup: "/profil",
  setup_needs_review: "/utilisateurs",
  leave_requested: "/manager",
  leave_decided: "/planning",
  correction_submitted: "/manager",
  corrections_reminder: "/manager",
  correction_decided: "/pointages",
};

export function routeFor(type: string): string | null {
  return ROUTES[type] ?? null;
}
