import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { apiFetch } from "@/lib/api-client";

import { STORAGE_KEY } from "./appearance";
import { useAppearanceSync } from "./hooks";
import { SettingsPage } from "./SettingsPage";
import type { Preferences } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const saved: Preferences = {
  theme: "light",
  font_scale: 100,
  reduce_motion: false,
  wallpaper: "none",
  has_wallpaper_image: false,
  reminders_enabled: true,
  first_clock_in_reminder_min: null,
  second_clock_in_reminder_min: null,
  clock_out_reminder_min: null,
  reminder_defaults: { first: 30, second: 15, clock_out: 15 },
  channel_email: true,
};

/** Serves the preferences; PATCH merges the body unless `failPatch`. */
function serve({ failGet = false, failPatch = false } = {}) {
  let current = { ...saved };
  mockedFetch.mockImplementation(async (path, init) => {
    if (String(path).startsWith("/v1/auth/sessions")) return json([]);
    if (String(path).startsWith("/v1/auth/mfa")) {
      return json({ enabled: false, recovery_codes_left: 0 });
    }
    if (init?.method === "PATCH") {
      if (failPatch) return json({}, 500);
      current = { ...current, ...JSON.parse(String(init.body)) };
      return json(current);
    }
    return failGet ? json({}, 500) : json(current);
  });
}

function client() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function renderPage() {
  return render(
    <QueryClientProvider client={client()}>
      <SettingsPage />
    </QueryClientProvider>,
  );
}

const root = document.documentElement;
const patches = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => init?.method === "PATCH")
    .map(([, init]) => JSON.parse(String(init?.body)));

describe("SettingsPage", () => {
  beforeEach(() => mockedFetch.mockReset());
  afterEach(() => {
    localStorage.clear();
    delete root.dataset.theme;
  });

  it("shows the saved appearance", async () => {
    serve();
    renderPage();
    expect(
      await screen.findByRole("button", { name: "Clair" }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Normal" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(
      screen.getByRole("switch", { name: "Réduire les animations" }),
    ).not.toBeChecked();
  });

  it("offers to send feedback", async () => {
    serve();
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Feedback" }),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Votre message")).toBeInTheDocument();
  });

  it("switches to dark at once and saves it", async () => {
    serve();
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Sombre" }),
    );

    expect(root.dataset.theme).toBe("dark");
    await waitFor(() => expect(patches()).toEqual([{ theme: "dark" }]));
    expect(screen.getByRole("button", { name: "Sombre" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).theme).toBe("dark");
  });

  it("saves the text size and the motion setting", async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByRole("button", { name: "Grand" }));
    await userEvent.click(
      screen.getByRole("switch", { name: "Réduire les animations" }),
    );

    await waitFor(() =>
      expect(patches()).toEqual([{ font_scale: 115 }, { reduce_motion: true }]),
    );
    expect(root.style.fontSize).toBe("115%");
    expect(root.dataset.reduceMotion).toBe("true");
  });

  it("shows the catalogue with the saved wallpaper checked", async () => {
    serve();
    renderPage();
    const group = await screen.findByRole("group", { name: "Fond d'écran" });
    const choices = within(group).getAllByRole("radio");
    expect(choices).toHaveLength(6);
    expect(within(group).getByRole("radio", { name: "Aucun" })).toBeChecked();
  });

  it("picks a wallpaper and saves it", async () => {
    serve();
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Forêt" }));

    await waitFor(() => expect(patches()).toEqual([{ wallpaper: "forest" }]));
    expect(screen.getByRole("radio", { name: "Forêt" })).toBeChecked();
    expect(JSON.parse(localStorage.getItem(STORAGE_KEY)!).wallpaper).toBe(
      "forest",
    );
  });

  it("goes back to the previous wallpaper when saving fails", async () => {
    serve({ failPatch: true });
    renderPage();
    await userEvent.click(await screen.findByRole("radio", { name: "Dune" }));

    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Aucun" })).toBeChecked(),
    );
  });

  it("puts the old look back when saving fails", async () => {
    serve({ failPatch: true });
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: "Sombre" }),
    );

    await waitFor(() => expect(root.dataset.theme).toBe("light"));
    expect(screen.getByRole("button", { name: "Clair" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("offers to retry when the settings cannot load", async () => {
    serve({ failGet: true });
    renderPage();
    expect(
      await screen.findByText("Vos réglages n'ont pas pu être chargés."),
    ).toBeInTheDocument();

    serve();
    await userEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(await screen.findByRole("button", { name: "Clair" })).toBeVisible();
  });

  it("has no axe violations", async () => {
    serve();
    const { container } = renderPage();
    await screen.findByRole("button", { name: "Clair" });
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});

describe("useAppearanceSync", () => {
  beforeEach(() => mockedFetch.mockReset());
  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it("applies the saved theme and follows the device in Automatique", async () => {
    let listener: () => void = () => {};
    let dark = false;
    vi.spyOn(window, "matchMedia").mockImplementation(
      () =>
        ({
          get matches() {
            return dark;
          },
          addEventListener: (_: string, callback: () => void) => {
            listener = callback;
          },
          removeEventListener: vi.fn(),
        }) as unknown as MediaQueryList,
    );
    mockedFetch.mockResolvedValue(json({ ...saved, theme: "system" }));
    const queries = client();
    renderHook(() => useAppearanceSync(), {
      wrapper: ({ children }) => (
        <QueryClientProvider client={queries}>{children}</QueryClientProvider>
      ),
    });

    await waitFor(() => expect(root.dataset.theme).toBe("light"));
    dark = true;
    listener();
    expect(root.dataset.theme).toBe("dark");

    localStorage.setItem(STORAGE_KEY, JSON.stringify({ theme: "light" }));
    dark = false;
    root.dataset.theme = "dark";
    listener();
    expect(root.dataset.theme).toBe("dark");
  });
});
