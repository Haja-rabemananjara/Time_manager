import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { CompanySettingsPage } from "./CompanySettingsPage";
import type { CompanySettings } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const saved: CompanySettings = {
  daily_max_hours: 10,
  weekly_max_hours: 48,
  weekly_average_max_hours: 44,
  daily_rest_hours: 11,
  weekly_rest_hours: 35,
  incomplete_after_hours: 14,
  long_shift_warning_min: 570,
  remote_max_days_per_week: 3,
  default_first_reminder_min: 30,
  default_second_reminder_min: 15,
  default_clock_out_reminder_min: 15,
  anonymize_after_years: 5,
  updated_at: "2026-12-21T10:00:00Z",
};

/** Serves the settings; PATCH merges the body, or answers `patchError`. */
function serve({ failGet = false, patchError = "" } = {}) {
  let current = { ...saved };
  mockedFetch.mockImplementation(async (_path, init) => {
    if (init?.method === "PATCH") {
      if (patchError) return json({ error: { message: patchError } }, 400);
      current = { ...current, ...JSON.parse(String(init.body)) };
      return json(current);
    }
    return failGet ? json({}, 500) : json(current);
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <CompanySettingsPage />
    </QueryClientProvider>,
  );
}

const patches = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([, init]) => JSON.parse(String(init?.body)));

async function setField(label: string, value: string) {
  const input = await screen.findByLabelText(label);
  await userEvent.clear(input);
  if (value) await userEvent.type(input, value);
}

describe("CompanySettingsPage", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
  });

  it("shows every setting with its saved value and passes axe", async () => {
    serve();
    const { container } = renderPage();
    expect(await screen.findByLabelText("Maximum par jour")).toHaveValue(10);
    expect(screen.getByLabelText("Conservation après départ")).toHaveValue(5);
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
    await checkA11y(container);
  });

  it("sends only what changed, then confirms", async () => {
    serve();
    renderPage();
    await setField("Maximum par jour", "8");
    await setField("Jours de télétravail par semaine", "");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("Paramètres enregistrés."),
    );
    expect(patches()).toEqual([
      { daily_max_hours: 8, remote_max_days_per_week: null },
    ]);
    expect(screen.getByRole("button", { name: "Enregistrer" })).toBeDisabled();
  });

  it("refuses a value out of range before sending it", async () => {
    serve();
    renderPage();
    await setField("Repos entre deux journées", "8");
    await setField("Rappel de départ", "");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Entre 9 et 24 h.")).toBeInTheDocument();
    expect(screen.getByText("Indiquez une valeur.")).toBeInTheDocument();
    expect(screen.getByLabelText("Repos entre deux journées")).toHaveAttribute(
      "aria-invalid",
      "true",
    );
    expect(patches()).toEqual([]);
  });

  it("keeps the average under the weekly maximum", async () => {
    serve();
    renderPage();
    await setField("Maximum par semaine", "40");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText("Pas plus que le maximum par semaine."),
    ).toBeInTheDocument();
    expect(patches()).toEqual([]);
  });

  it("keeps a forgotten clock beyond the daily maximum", async () => {
    serve();
    renderPage();
    await setField("Maximum par jour", "12");
    await setField("Pointage oublié après", "12");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(
      await screen.findByText("Plus que le maximum par jour."),
    ).toBeInTheDocument();
    expect(patches()).toEqual([]);
  });

  it("keeps personal data five years at most", async () => {
    serve();
    renderPage();
    await setField("Conservation après départ", "6");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Entre 1 et 5 ans.")).toBeInTheDocument();
    expect(patches()).toEqual([]);
  });

  it("shows the server's message when it refuses", async () => {
    serve({ patchError: "Durée maximale par jour : entre 1 et 12 h." });
    renderPage();
    await setField("Maximum par jour", "9");
    await userEvent.click(screen.getByRole("button", { name: "Enregistrer" }));

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Durée maximale par jour : entre 1 et 12 h.",
      ),
    );
  });

  it("puts the saved values back on cancel", async () => {
    serve();
    renderPage();
    await setField("Maximum par jour", "8");
    await userEvent.click(
      screen.getByRole("button", { name: "Annuler les modifications" }),
    );
    expect(screen.getByLabelText("Maximum par jour")).toHaveValue(10);
  });

  it("offers a retry when the settings cannot be loaded", async () => {
    serve({ failGet: true });
    renderPage();
    const retry = await screen.findByRole("button", { name: "Réessayer" });

    serve();
    await userEvent.click(retry);

    expect(await screen.findByLabelText("Maximum par jour")).toHaveValue(10);
  });
});
