import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { PersonalDataSection } from "./PersonalDataSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

describe("PersonalDataSection", () => {
  const saved: string[] = [];

  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"], shouldAdvanceTime: true });
    vi.setSystemTime(new Date("2027-01-02T10:00:00Z"));
    vi.stubGlobal("URL", {
      createObjectURL: () => "blob:data",
      revokeObjectURL: vi.fn(),
    });
    saved.length = 0;
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push(this.download);
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    vi.clearAllMocks();
  });

  const press = () =>
    userEvent.click(
      screen.getByRole("button", { name: "Télécharger mes données" }),
    );

  it("downloads the person's own data and passes axe", async () => {
    mockedFetch.mockResolvedValue(new Response("zip"));
    const { container } = render(<PersonalDataSection />);
    await checkA11y(container);
    await press();

    await waitFor(() =>
      expect(saved).toEqual(["donnees-personnelles-2027-01-02.zip"]),
    );
    expect(mockedFetch).toHaveBeenCalledWith("/v1/users/me/personal-data/");
    expect(toast.success).toHaveBeenCalledWith("Le fichier est téléchargé.");
  });

  it("says when the export failed and lets the person try again", async () => {
    mockedFetch.mockResolvedValue(new Response("", { status: 500 }));
    render(<PersonalDataSection />);
    await press();

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Les données n'ont pas pu être exportées. Réessayez.",
      ),
    );
    expect(saved).toEqual([]);
    expect(
      screen.getByRole("button", { name: "Télécharger mes données" }),
    ).toBeEnabled();
  });
});
