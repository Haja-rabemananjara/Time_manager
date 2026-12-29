import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { DevicesSection } from "./DevicesSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const session = (id: string, device: string, current = false) => ({
  id,
  device,
  created_at: "2026-12-10T08:00:00Z",
  last_seen_at: new Date(Date.now() - 5 * 60_000).toISOString(),
  current,
});

const THIS = session("s1", "Chrome sur Windows", true);
const PHONE = session("s2", "Safari sur iPhone");
const TABLET = session("s3", "Chrome sur Android");

/** GET gives `sessions`; DELETE answers with `deleted`. */
function serve(sessions: object[], deleted = json({ closed: 2 })) {
  mockedFetch.mockImplementation(async (_path, init) =>
    init?.method === "DELETE" ? deleted : json(sessions),
  );
}

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <DevicesSection />
    </QueryClientProvider>,
  );
}

const deletes = () =>
  mockedFetch.mock.calls.filter(([, init]) => init?.method === "DELETE");

describe("DevicesSection", () => {
  afterEach(() => vi.clearAllMocks());

  it("lists the devices, this one first and marked", async () => {
    serve([THIS, PHONE]);
    const { container } = renderSection();
    const rows = await screen.findAllByRole("listitem");
    expect(rows[0]).toHaveTextContent("Chrome sur Windows");
    expect(rows[0]).toHaveTextContent("Cet appareil");
    expect(rows[0]).toHaveTextContent("Connecté depuis le 10 décembre");
    expect(rows[0]).toHaveTextContent("Actif maintenant");
    expect(within(rows[0]).queryByRole("button")).not.toBeInTheDocument();
    expect(rows[1]).toHaveTextContent("Actif : il y a 5 min");
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("says when the list cannot be loaded", async () => {
    mockedFetch.mockResolvedValue(json({}, 500));
    renderSection();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "La liste des appareils n'a pas pu être chargée.",
    );
  });

  it("signs a device out after confirmation", async () => {
    serve([THIS, PHONE], new Response(null, { status: 204 }));
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Déconnecter Safari sur iPhone",
      }),
    );
    const dialog = screen.getByRole("dialog", {
      name: "Déconnecter Safari sur iPhone ?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Déconnecter" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Safari sur iPhone est déconnecté.",
      ),
    );
    expect(deletes()[0][0]).toBe("/v1/auth/sessions/s2");
  });

  it("signs every other device out at once", async () => {
    serve([THIS, PHONE, TABLET]);
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Déconnecter les autres appareils",
      }),
    );
    expect(screen.getByRole("dialog")).toHaveTextContent(
      "2 appareils devront se reconnecter. Celui-ci reste connecté.",
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Déconnecter",
      }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith("2 appareils déconnectés."),
    );
    expect(deletes()[0][0]).toBe("/v1/auth/sessions/others");
  });

  it("offers signing all others out only when there are several", async () => {
    serve([THIS, PHONE]);
    renderSection();
    await screen.findAllByRole("listitem");
    expect(
      screen.queryByRole("button", {
        name: "Déconnecter les autres appareils",
      }),
    ).not.toBeInTheDocument();
  });

  it("tells when signing out fails", async () => {
    serve([THIS, PHONE], json({}, 500));
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Déconnecter Safari sur iPhone",
      }),
    );
    await userEvent.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: "Déconnecter",
      }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La déconnexion a échoué. Réessayez.",
      ),
    );
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("closes the confirmation on cancel", async () => {
    serve([THIS, PHONE]);
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Déconnecter Safari sur iPhone",
      }),
    );
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(deletes()).toHaveLength(0);
  });
});
