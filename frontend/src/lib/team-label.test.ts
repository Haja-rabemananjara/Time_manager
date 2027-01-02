import { describe, expect, it } from "vitest";

import { teamLabel } from "./team-label";

describe("teamLabel", () => {
  it("adds the word when the name lacks it", () => {
    expect(teamLabel("Backend")).toBe("Équipe Backend");
  });

  it("does not repeat it, whatever the case or accent", () => {
    expect(teamLabel("Équipe démo 05")).toBe("Équipe démo 05");
    expect(teamLabel("équipe support")).toBe("équipe support");
    expect(teamLabel("Equipe Nord")).toBe("Equipe Nord");
  });

  it("keeps a name that only starts like the word", () => {
    expect(teamLabel("Équipement")).toBe("Équipe Équipement");
  });
});
