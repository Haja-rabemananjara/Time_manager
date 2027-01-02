/**
 * "Backend" -> "Équipe Backend", but "Équipe démo 05" stays as it is:
 * never "Équipe Équipe démo 05".
 */
export function teamLabel(name: string): string {
  const trimmed = name.trim();
  return /^(é|e)quipe\b/i.test(trimmed) ? trimmed : `Équipe ${trimmed}`;
}
