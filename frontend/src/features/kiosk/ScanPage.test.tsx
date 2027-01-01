import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
import { queryWrapper } from "@/test/query";

import ScanPage from "./ScanPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const OPEN = {
  id: "c1",
  clock_in: "2026-12-30T08:02:00Z",
  clock_out: null,
  work_mode: "office",
  status: "active",
  source: "qr",
};

const json = (body: unknown, status = 200) =>
  new Response(body === null ? "" : JSON.stringify(body), { status });

/** Current clock, and the answer to any punch. */
function serve(current: unknown, punch: () => Response) {
  mockedFetch.mockImplementation(async (_path, init) =>
    init?.method === "POST" ? punch() : json(current),
  );
}

const show = (entry = "/scan?c=482193") => {
  const Wrapper = queryWrapper();
  return render(
    <Wrapper>
      <MemoryRouter initialEntries={[entry]}>
        <ScanPage />
      </MemoryRouter>
    </Wrapper>,
  );
};

async function punchButton(name: string) {
  const button = await screen.findByRole("button", { name });
  await waitFor(() => expect(button).toBeEnabled());
  return button;
}

describe("ScanPage", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("records the arrival with the scanned code", async () => {
    serve(null, () => json(OPEN, 201));
    const { container } = show();

    expect(screen.getByLabelText("Code affiché sur la borne")).toHaveValue(
      "482193",
    );
    expect(await checkA11y(container)).toHaveNoViolations();
    await userEvent.click(await punchButton("Pointer mon arrivée"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Arrivée enregistrée à 09:02.",
    );
    expect(mockedFetch).toHaveBeenCalledWith("/v1/clocks/in", {
      method: "POST",
      body: JSON.stringify({ kiosk_code: "482193" }),
    });
    expect(
      screen.getByRole("link", { name: "Retour à l'accueil" }),
    ).toBeVisible();
  });

  it("records the departure when a clock is open", async () => {
    serve(OPEN, () => json({ ...OPEN, clock_out: "2026-12-30T17:00:00Z" }));
    show();

    expect(
      await screen.findByText(/ce scan enregistre votre départ/),
    ).toBeVisible();
    await userEvent.click(await punchButton("Pointer mon départ"));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Départ enregistré à 18:00.",
    );
    expect(mockedFetch).toHaveBeenCalledWith("/v1/clocks/out", {
      method: "POST",
      body: JSON.stringify({ kiosk_code: "482193" }),
    });
  });

  it("accepts a code typed by hand, spaces included", async () => {
    serve(null, () => json(OPEN, 201));
    show("/scan");

    await userEvent.type(
      screen.getByLabelText("Code affiché sur la borne"),
      "482 193",
    );
    await userEvent.click(await punchButton("Pointer mon arrivée"));

    expect(await screen.findByRole("status")).toBeVisible();
    expect(mockedFetch).toHaveBeenCalledWith("/v1/clocks/in", {
      method: "POST",
      body: JSON.stringify({ kiosk_code: "482193" }),
    });
  });

  it("asks for six digits before calling the server", async () => {
    serve(null, () => json(OPEN, 201));
    show("/scan?c=12");

    await userEvent.click(await punchButton("Pointer mon arrivée"));

    expect(screen.getByRole("alert")).toHaveTextContent(
      "Saisissez les 6 chiffres affichés sur la borne.",
    );
    expect(mockedFetch).not.toHaveBeenCalledWith(
      "/v1/clocks/in",
      expect.anything(),
    );
  });

  it("explains an expired code and how to fix it", async () => {
    serve(null, () =>
      json(
        {
          error: {
            code: "invalid_kiosk_code",
            message: "Code de borne invalide ou expiré.",
          },
        },
        400,
      ),
    );
    show();

    await userEvent.click(await punchButton("Pointer mon arrivée"));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Code de borne invalide ou expiré. Scannez à nouveau le QR code de la borne.",
    );
  });

  it("says when the clock state cannot be loaded", async () => {
    mockedFetch.mockResolvedValue(json({}, 500));
    show();

    expect(
      await screen.findByText("Votre état de pointage n'a pas pu être chargé."),
    ).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Pointer mon arrivée" }),
    ).toBeDisabled();
  });
});
