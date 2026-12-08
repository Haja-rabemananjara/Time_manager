import { renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { getTeamReport, type MemberStats, type TeamReport } from "../api";

import { useComparedWeeks } from "./use-compared-weeks";

vi.mock("../api", () => ({ getTeamReport: vi.fn() }));
const mockedReport = vi.mocked(getTeamReport);

const RANGE = { from: "2025-11-01", to: "2025-11-30" };

/** A member with only the fields the hook reads. */
const member = (id: string) =>
  ({ user: { id }, weeks: [] }) as unknown as MemberStats;

const report = (...members: MemberStats[]) =>
  ({ per_member: members }) as unknown as TeamReport;

describe("useComparedWeeks", () => {
  beforeEach(() => mockedReport.mockReset());

  it("waits until the view is opened", () => {
    const { result } = renderHook(() => useComparedWeeks(["t1"], RANGE, false));
    expect(result.current).toEqual({ status: "loading" });
    expect(mockedReport).not.toHaveBeenCalled();
  });

  it("merges the teams and keeps each member once", async () => {
    mockedReport
      .mockResolvedValueOnce(report(member("u1"), member("u2")))
      .mockResolvedValueOnce(report(member("u2"), member("u3")));
    const { result } = renderHook(() =>
      useComparedWeeks(["t1", "t2"], RANGE, true),
    );
    await waitFor(() => expect(result.current.status).toBe("ready"));
    const ready = result.current as { members: MemberStats[] };
    expect(ready.members.map((m) => m.user.id)).toEqual(["u1", "u2", "u3"]);
    expect(mockedReport).toHaveBeenCalledWith("t1", RANGE.from, RANGE.to);
  });

  it("reports an error when a team report cannot be read", async () => {
    // A report without its members breaks the merge, like a bad answer would.
    mockedReport.mockResolvedValue({} as TeamReport);
    const { result } = renderHook(() => useComparedWeeks(["t1"], RANGE, true));
    await waitFor(() => expect(result.current).toEqual({ status: "error" }));
  });

  it("asks nothing without a range", () => {
    const { result } = renderHook(() => useComparedWeeks(["t1"], null, true));
    expect(result.current).toEqual({ status: "loading" });
    expect(mockedReport).not.toHaveBeenCalled();
  });
});
