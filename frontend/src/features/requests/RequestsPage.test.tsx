import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { toast } from "sonner";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";
import { fakeToken } from "@/test/fake-token";
import { LEAVE } from "@/test/fixtures/leaves";

import { RequestsPage } from "./RequestsPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  Promise.resolve(
    new Response(status === 204 ? null : JSON.stringify(body), { status }),
  );
const page = (results: unknown[]) => ({
  count: results.length,
  next: null,
  results,
});

const remoteDay = {
  id: "s1",
  user: { id: "u1", email: "l@pb.fr", first_name: "Léa", last_name: "Martin" },
  date: "2026-11-02",
  planned_start: "09:00:00",
  planned_end: "17:00:00",
  type: "work",
  work_mode: "remote",
  remote_status: "pending",
};

type Answers = {
  slots?: unknown[];
  /** The day asked for, when the form checks it. */
  day?: unknown[];
  write?: () => Promise<Response>;
  failList?: boolean;
};

function backend({
  slots = [remoteDay],
  day = [],
  write,
  failList,
}: Answers = {}) {
  mockedFetch.mockImplementation((input, init) => {
    const url = String(input);
    if (url.startsWith("/v1/leave-requests/")) return json(page([LEAVE]));
    if (init?.method) return write ? write() : json(remoteDay, 201);
    if (url.startsWith("/v1/schedules/")) {
      if (failList) return json({}, 500);
      const oneDay = url.includes("date_from=2026-11-05");
      return json(page(oneDay ? day : slots));
    }
    return json({}, 404);
  });
}

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <RequestsPage />
    </QueryClientProvider>,
  );
}

async function askRemote(user: ReturnType<typeof userEvent.setup>) {
  const form = screen.getByRole("form", { name: "Demander le télétravail" });
  const date = within(form).getByLabelText("Jour");
  await user.clear(date);
  await user.type(date, "2026-11-05");
  await user.click(
    within(form).getByRole("button", { name: "Envoyer la demande" }),
  );
}

describe("RequestsPage", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 9, 22, 10, 0));
    sessionStorage.setItem(
      "tm.access",
      fakeToken("employee", "l@pb.fr", { user_id: "u1" }),
    );
  });
  afterEach(() => {
    vi.useRealTimers();
    mockedFetch.mockReset();
    vi.mocked(toast.success).mockReset();
    vi.mocked(toast.error).mockReset();
    sessionStorage.clear();
  });

  it("offers both requests outside the Planning", async () => {
    backend();
    renderPage();
    expect(
      screen.getByRole("heading", { level: 1, name: "Mes demandes" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Demander un congé" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("form", { name: "Demander le télétravail" }),
    ).toBeInTheDocument();
    expect(await screen.findByText("Congés payés")).toBeInTheDocument();
  });

  it("lists the remote requests with their answer, office days left out", async () => {
    backend({
      slots: [
        {
          ...remoteDay,
          id: "s3",
          date: "2026-11-09",
          remote_status: "approved",
        },
        remoteDay,
        { ...remoteDay, id: "s2", work_mode: "office", remote_status: "" },
        {
          ...remoteDay,
          id: "s4",
          date: "2026-11-10",
          remote_status: "rejected",
        },
      ],
    });
    renderPage();
    const section = screen.getByRole("region", {
      name: "Mes demandes de télétravail",
    });
    const rows = await within(section).findAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent("En attente");
    expect(rows[0]).toHaveTextContent("lundi 2 novembre 2026, 09:00 - 17:00");
    expect(rows[1]).toHaveTextContent("Acceptée");
    expect(rows[2]).toHaveTextContent("Refusée");
  });

  it("says when there is no remote request", async () => {
    backend({ slots: [] });
    renderPage();
    expect(
      await screen.findByText("Aucune demande de télétravail."),
    ).toBeInTheDocument();
  });

  it("offers to retry when the remote requests cannot be loaded", async () => {
    backend({ failList: true });
    const user = userEvent.setup();
    renderPage();
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Vos demandes n'ont pas pu être chargées.");
    backend({ slots: [] });
    await user.click(within(alert).getByRole("button", { name: "Réessayer" }));
    expect(
      await screen.findByText("Aucune demande de télétravail."),
    ).toBeInTheDocument();
  });

  it("asks for a remote day on an empty day", async () => {
    backend();
    const user = userEvent.setup();
    renderPage();
    await askRemote(user);
    const post = mockedFetch.mock.calls.find(
      ([, init]) => init?.method === "POST",
    );
    expect(post?.[0]).toBe("/v1/schedules/");
    expect(toast.success).toHaveBeenCalledWith(
      "Votre demande de télétravail a été envoyée.",
    );
  });

  it("says when the remote day is recorded at once", async () => {
    backend({ write: () => json({ ...remoteDay, remote_status: "approved" }) });
    const user = userEvent.setup();
    renderPage();
    await askRemote(user);
    expect(toast.success).toHaveBeenCalledWith(
      "Votre journée de télétravail est enregistrée.",
    );
  });

  it("shows why a remote day is refused", async () => {
    backend({ day: [remoteDay] });
    const user = userEvent.setup();
    renderPage();
    await askRemote(user);
    expect(toast.error).toHaveBeenCalledWith(
      "Ce jour est déjà en télétravail ou demandé.",
    );
  });

  it("explains a network failure on the remote request", async () => {
    backend({ write: () => Promise.reject(new TypeError("offline")) });
    const user = userEvent.setup();
    renderPage();
    await askRemote(user);
    expect(toast.error).toHaveBeenCalledWith(
      "La demande n'a pas pu être envoyée. Réessayez.",
    );
  });

  it.each(["2026-10-21", "2026-10-24"])(
    "refuses a past day or a weekend: %s",
    async (day) => {
      backend();
      renderPage();
      const form = screen.getByRole("form", {
        name: "Demander le télétravail",
      });
      fireEvent.change(within(form).getByLabelText("Jour"), {
        target: { value: day },
      });
      expect(
        within(form).getByText(
          "Choisissez un jour à venir, du lundi au vendredi, hors jour férié.",
        ),
      ).toBeInTheDocument();
      expect(
        within(form).getByRole("button", { name: "Envoyer la demande" }),
      ).toBeDisabled();
    },
  );

  it("starts on Monday when opened on a weekend", () => {
    vi.setSystemTime(new Date(2026, 9, 24, 10, 0));
    backend();
    renderPage();
    expect(screen.getByLabelText("Jour")).toHaveValue("2026-10-26");
  });

  it("refuses an end before the start", async () => {
    backend();
    const user = userEvent.setup();
    renderPage();
    const form = screen.getByRole("form", { name: "Demander le télétravail" });
    const end = within(form).getByLabelText("Fin");
    await user.clear(end);
    await user.type(end, "08:00");
    expect(
      within(form).getByText("La fin doit venir après le début."),
    ).toBeInTheDocument();
    expect(
      within(form).getByRole("button", { name: "Envoyer la demande" }),
    ).toBeDisabled();
  });

  it("withdraws a pending remote request after confirmation", async () => {
    backend({ write: () => json(null, 204) });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", {
        name: /Retirer le télétravail du lundi/,
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Retirer la demande" }),
    );
    expect(mockedFetch).toHaveBeenCalledWith(
      "/v1/schedules/s1/remote-request/",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "Votre demande de télétravail a été retirée.",
    );
  });

  it("shows why a withdrawal failed", async () => {
    backend({
      write: () => json({ error: { message: "Déjà acceptée." } }, 409),
    });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", {
        name: /Retirer le télétravail du lundi/,
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Retirer la demande" }),
    );
    expect(toast.error).toHaveBeenCalledWith("Déjà acceptée.");
  });

  it("explains a network failure on the withdrawal", async () => {
    backend({ write: () => Promise.reject(new TypeError("offline")) });
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", {
        name: /Retirer le télétravail du lundi/,
      }),
    );
    await user.click(
      screen.getByRole("button", { name: "Retirer la demande" }),
    );
    expect(toast.error).toHaveBeenCalledWith(
      "La demande n'a pas pu être retirée. Réessayez.",
    );
  });

  it("an answered request cannot be withdrawn", async () => {
    backend({ slots: [{ ...remoteDay, remote_status: "rejected" }] });
    renderPage();
    await screen.findByText("Refusée");
    expect(
      screen.queryByRole("button", { name: /Retirer le télétravail du/ }),
    ).toBeNull();
  });

  it("has no axe violations", async () => {
    backend();
    const { container } = renderPage();
    await screen.findByText("Congés payés");
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
