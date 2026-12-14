import { minutesOfDay } from "@/lib/day";

function formatDuration(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${String(m).padStart(2, "0")}` : `${m} min`;
}

/** Elapsed and remaining time of the working day, as a short sentence. */
export function describeDay(now: Date, startHour: number, endHour: number) {
  const totalMinutes = (endHour - startHour) * 60;
  const nowMinutes = minutesOfDay(now) - startHour * 60;
  const elapsed = Math.min(Math.max(nowMinutes, 0), totalMinutes);
  let caption: string;
  if (nowMinutes < 0) caption = `La journée commence à ${startHour} h`;
  else if (nowMinutes >= totalMinutes) caption = "Journée terminée, à demain";
  else
    caption = `${formatDuration(elapsed)} écoulées · ${formatDuration(totalMinutes - elapsed)} restantes`;
  return { ratio: elapsed / totalMinutes, caption };
}
