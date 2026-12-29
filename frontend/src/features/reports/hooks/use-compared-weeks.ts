import { useEffect, useState } from "react";

import { getTeamReport, type MemberStats } from "../api";

type Result = { key: string; members: MemberStats[] | null };

/**
 * The members' weeks over the compared period, from the same team reports as
 * the weekly chart. `enabled` waits until the view is opened.
 */
export function useComparedWeeks(
  teamIds: string[],
  range: { from: string; to: string } | null,
  enabled: boolean,
) {
  const key = range ? `${teamIds.join(",")}|${range.from}|${range.to}` : "";
  const [result, setResult] = useState<Result | null>(null);

  useEffect(() => {
    if (!enabled || !range || teamIds.length === 0) return;
    let cancelled = false;
    Promise.all(teamIds.map((id) => getTeamReport(id, range.from, range.to)))
      .then((reports) => {
        const seen = new Map<string, MemberStats>();
        for (const report of reports) {
          for (const member of report.per_member) {
            if (!seen.has(member.user.id)) seen.set(member.user.id, member);
          }
        }
        if (!cancelled) setResult({ key, members: [...seen.values()] });
      })
      .catch(() => !cancelled && setResult({ key, members: null }));
    return () => {
      cancelled = true;
    };
    // `key` sums up teamIds and range.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);

  if (result?.key !== key) return { status: "loading" as const };
  return result.members
    ? { status: "ready" as const, members: result.members }
    : { status: "error" as const };
}
