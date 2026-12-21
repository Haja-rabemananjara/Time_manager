import type { OpenClock } from "./hooks/use-clock";

const time = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  hour: "2-digit",
  minute: "2-digit",
});

/** What the person reads once the server has saved their punch. */
export function punchMessage(clock: OpenClock): string {
  if (clock.clock_out) {
    return `Départ enregistré à ${time.format(new Date(clock.clock_out))}.`;
  }
  const where = clock.work_mode === "remote" ? " en télétravail" : "";
  return `Arrivée enregistrée à ${time.format(new Date(clock.clock_in))}${where}.`;
}
