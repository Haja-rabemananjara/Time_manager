import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { apiFetch } from "@/lib/api-client";

import { useAppearance } from "../hooks";
import type { Preferences } from "../types";
import { NotificationsSection } from "./NotificationsSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const START: Preferences = {
  theme: "light",
  font_scale: 100,
  reduce_motion: false,
  wallpaper: "none",
  has_wallpaper_image: false,
  reminders_enabled: true,
  first_clock_in_reminder_min: null,
  second_clock_in_reminder_min: null,
  clock_out_reminder_min: 20,
  reminder_defaults: { first: 30, second: 15, clock_out: 15 },
  channel_email: true,
};

const REFUSAL =
  "Le second rappel doit arriver plus près du début que le premier.";

/** PATCH merges the body; a second reminder of 60 min is refused. */
function serve() {
  let current = { ...START };
  mockedFetch.mockImplementation(async (_path, init) => {
    if (init?.method === "PATCH") {
      const changes = JSON.parse(String(init.body));
      if (changes.second_clock_in_reminder_min === 60) {
        return json({ error: { code: "invalid", message: REFUSAL } }, 400);
      }
      current = { ...current, ...changes };
    }
    return json(current);
  });
}

function Section() {
  const { data } = useAppearance();
  return data ? <NotificationsSection preferences={data} /> : null;
}

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Section />
    </QueryClientProvider>,
  );
}

const patches = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([, init]) => JSON.parse(String(init?.body)));

describe("NotificationsSection", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    vi.mocked(toast.error).mockReset();
    serve();
  });

  it("shows the company delays when no personal one is set", async () => {
    renderSection();
    const first = await screen.findByLabelText("Premier rappel d'arrivée");
    expect(first).toHaveDisplayValue("Entreprise : 30 min avant le début");
    expect(screen.getByLabelText("Rappel de départ")).toHaveDisplayValue(
      "20 min avant la fin",
    );
    expect(
      screen.getByRole("switch", { name: "Rappels de pointage" }),
    ).toBeChecked();
  });

  it("saves a personal delay and goes back to the company one", async () => {
    renderSection();
    const first = await screen.findByLabelText("Premier rappel d'arrivée");
    await userEvent.selectOptions(first, "45");
    await waitFor(() =>
      expect(first).toHaveDisplayValue("45 min avant le début"),
    );
    await userEvent.selectOptions(first, "");

    await waitFor(() =>
      expect(patches()).toEqual([
        { first_clock_in_reminder_min: 45 },
        { first_clock_in_reminder_min: null },
      ]),
    );
  });

  it("shows why the server refuses a delay and keeps the previous one", async () => {
    renderSection();
    const second = await screen.findByLabelText("Second rappel d'arrivée");
    await userEvent.selectOptions(second, "60");

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(REFUSAL));
    expect(second).toHaveDisplayValue("Entreprise : 15 min avant le début");
  });

  it("turning reminders off greys the delays out", async () => {
    renderSection();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Rappels de pointage" }),
    );
    await waitFor(() =>
      expect(screen.getByLabelText("Rappel de départ")).toBeDisabled(),
    );
    expect(patches()).toEqual([{ reminders_enabled: false }]);
  });

  it("turns e-mails off", async () => {
    renderSection();
    await userEvent.click(
      await screen.findByRole("switch", { name: "Recevoir aussi par e-mail" }),
    );
    await waitFor(() => expect(patches()).toEqual([{ channel_email: false }]));
  });

  it("has no axe violations", async () => {
    const { container } = renderSection();
    await screen.findByLabelText("Premier rappel d'arrivée");
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
