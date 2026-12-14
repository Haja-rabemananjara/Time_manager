import { addDays, startOfWeek, type Day } from "@/lib/day";

/** 392 -> "6 h 32", 480 -> "8 h", 0 -> "0 h". */
export function formatMinutes(total: number): string {
  const hours = Math.floor(total / 60);
  const minutes = Math.round(total % 60);
  return minutes === 0
    ? `${hours} h`
    : `${hours} h ${String(minutes).padStart(2, "0")}`;
}

/** Monday to Friday of the week containing `day`. */
export function workWeek(day: Day): Day[] {
  const monday = startOfWeek(day);
  return Array.from({ length: 5 }, (_, index) => addDays(monday, index));
}
