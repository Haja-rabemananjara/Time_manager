import { describe, expect, it } from "vitest";

import { kpiHints } from "./kpiConfig";

describe("kpiHints", () => {
  it("rates punctuality against the thresholds", () => {
    expect(kpiHints("punctuality", 98).status).toBe("good");
    expect(kpiHints("punctuality", 95).status).toBe("good");
    expect(kpiHints("punctuality", 90).status).toBe("warning");
    expect(kpiHints("punctuality", 80).status).toBe("critical");
  });

  it("tells that only a late arrival lowers punctuality", () => {
    expect(kpiHints("punctuality", 100).description).toBe(
      "Arrivées au plus tard 10 minutes après l'heure prévue.",
    );
  });

  it("gives no status without data", () => {
    expect(kpiHints("punctuality", null).status).toBeUndefined();
  });

  it("describes every backend KPI", () => {
    for (const key of [
      "punctuality",
      "completeness",
      "hours_balance",
      "planning_compliance",
    ]) {
      expect(kpiHints(key, 1).description).toBeTruthy();
    }
  });

  it("returns no hint for an unknown KPI", () => {
    expect(kpiHints("unknown", 1)).toEqual({ description: undefined });
  });
});
