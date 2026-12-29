import { getCurrentUser } from "@/features/auth/token-storage";
import { useMyClocks } from "@/features/clocks/hooks";
import { useWeekPlanning } from "@/features/planning/hooks/use-week-planning";
import { addDays, startOfWeek, type Day } from "@/lib/day";

import { describeCourse, type DayCourse } from "../day-course";

/**
 * Today's course of the sun: undefined while the planning loads, null on a
 * day off. The clocks are those the dashboard already reads (same query).
 */
export function useDayCourse(
  today: Day,
  now: Date,
): DayCourse | null | undefined {
  const userId = getCurrentUser()?.user_id;
  const { state } = useWeekPlanning(
    startOfWeek(today),
    userId ? { user: userId } : null,
  );
  const clocks = useMyClocks({ from: addDays(today, -6), to: today });

  if (state.status === "loading") return undefined;
  const slots = state.status === "ready" ? state.slots : [];
  return describeCourse(today, now, slots, clocks.data ?? []);
}
