import { act, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import {
  refreshPresence,
  stopPresencePolling,
  type Presence,
} from "@/lib/presence";

import { PresenceDot } from "./PresenceDot";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

async function knowing(rows: Presence[]) {
  mockedFetch.mockImplementation(
    async () => new Response(JSON.stringify(rows)),
  );
  await act(() => refreshPresence());
}

describe("PresenceDot", () => {
  afterEach(() => act(() => stopPresencePolling()));

  it("colours the dot and says what it means on hover", async () => {
    await knowing([
      {
        user_id: "u1",
        status: "office",
        label: "Au bureau",
        detail: "Pointé au bureau à 9h05",
      },
    ]);
    render(<PresenceDot userId="u1" />);

    const dot = screen.getByRole("img", {
      name: "Présence : Pointé au bureau à 9h05",
    });
    expect(dot).toHaveClass("bg-success");
    expect(dot).toHaveAttribute("title", "Pointé au bureau à 9h05");
  });

  it("falls back on the short word when the detail is hidden", async () => {
    await knowing([
      {
        user_id: "u2",
        status: "missing",
        label: "Pas encore pointé",
        detail: null,
      },
    ]);
    render(<PresenceDot userId="u2" />);

    expect(
      screen.getByRole("img", { name: "Présence : Pas encore pointé" }),
    ).toHaveClass("bg-danger");
  });

  it("shows nothing for someone whose presence is unknown", () => {
    const { container } = render(<PresenceDot userId="nobody" />);
    expect(container).toBeEmptyDOMElement();
  });
});
