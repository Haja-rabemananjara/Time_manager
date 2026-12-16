import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { FeedbackPage } from "./FeedbackPage";
import type { Feedback } from "./types";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const BUG: Feedback = {
  id: "f1",
  category: "bug",
  message: "Le bouton Exporter reste grisé.\nSur Chrome.",
  page: "",
  status: "new",
  created_at: "2026-12-16T09:30:00Z",
  author: {
    id: "u1",
    first_name: "Ana",
    last_name: "Lopez",
    email: "ana@demoprimebank.test",
  },
};

const page = (results: Feedback[], extra = {}) => ({
  count: results.length,
  next: null,
  previous: null,
  results,
  ...extra,
});

/** GET answers from `list`; PATCH changes the remark it targets. */
function serve(list: (path: string) => Response, patchStatus = 200) {
  const items = new Map([[BUG.id, { ...BUG }]]);
  mockedFetch.mockImplementation(async (path, init) => {
    if (init?.method === "PATCH") {
      if (patchStatus !== 200) {
        return json({ error: { code: "x", message: "Refusé." } }, patchStatus);
      }
      const id = path.split("/").at(-2)!;
      const item = { ...items.get(id)!, ...JSON.parse(String(init.body)) };
      items.set(id, item);
      return json(item);
    }
    return list(path);
  });
  return items;
}

const listCalls = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => !init?.method)
    .map(([path]) => path);

function renderPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FeedbackPage />
    </QueryClientProvider>,
  );
}

describe("FeedbackPage", () => {
  beforeEach(() => vi.clearAllMocks());

  it("shows each remark with its subject, status, date and author", async () => {
    serve(() => json(page([BUG])));
    renderPage();

    const card = await screen.findByRole("article");
    expect(within(card).getByText("Problème")).toBeInTheDocument();
    expect(within(card).getByText("Nouveau")).toBeInTheDocument();
    expect(within(card).getByText(/16 déc\. 2026/)).toBeInTheDocument();
    expect(
      within(card).getByText(/Le bouton Exporter reste grisé/),
    ).toBeInTheDocument();
    expect(
      within(card).getByText("Ana Lopez · ana@demoprimebank.test"),
    ).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(
      "1 avis · page 1 sur 1",
    );
    expect(listCalls()).toEqual(["/v1/feedback/?page=1&page_size=20"]);
  });

  it("names a deleted author and the page it came from", async () => {
    serve(() => json(page([{ ...BUG, author: null, page: "/parametres" }])));
    renderPage();
    expect(
      await screen.findByText("Compte supprimé · depuis /parametres"),
    ).toBeInTheDocument();
  });

  it("marks a new remark as read, then done, then reopens it", async () => {
    const items = serve(() => json(page([...items.values()])));
    const user = userEvent.setup();
    renderPage();

    await user.click(
      await screen.findByRole("button", { name: "Marquer comme lu" }),
    );
    expect(
      await within(await screen.findByRole("article")).findByText("Lu"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Marquer comme lu" }),
    ).not.toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: "Marquer comme traité" }),
    );
    expect(
      await within(await screen.findByRole("article")).findByText("Traité"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Rouvrir" }));
    expect(
      await within(await screen.findByRole("article")).findByText("Nouveau"),
    ).toBeInTheDocument();
    expect(items.get("f1")!.status).toBe("new");
    expect(vi.mocked(toast.success).mock.calls.map(([text]) => text)).toEqual([
      "L'avis est marqué comme lu.",
      "L'avis est marqué comme traité.",
      "L'avis est de nouveau à traiter.",
    ]);
  });

  it("shows why a status change failed", async () => {
    serve(() => json(page([BUG])), 403);
    const user = userEvent.setup();
    renderPage();
    await user.click(
      await screen.findByRole("button", { name: "Marquer comme traité" }),
    );
    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Refusé."));
  });

  it("filters on the server and starts again at page 1", async () => {
    serve(() => json(page([BUG], { next: "more", count: 40 })));
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Suivant/ }));
    await user.selectOptions(screen.getByLabelText("Statut"), "done");
    await user.selectOptions(screen.getByLabelText("Sujet"), "idea");

    await waitFor(() =>
      expect(listCalls().at(-1)).toBe(
        "/v1/feedback/?page=1&page_size=20&status=done&category=idea",
      ),
    );
    expect(listCalls()).toContain("/v1/feedback/?page=2&page_size=20");
  });

  it("goes back a page", async () => {
    serve(() =>
      json(page([BUG], { previous: "less", next: "more", count: 60 })),
    );
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole("button", { name: /Suivant/ }));
    await user.click(screen.getByRole("button", { name: /Précédent/ }));
    await waitFor(() =>
      expect(listCalls().at(-1)).toBe("/v1/feedback/?page=1&page_size=20"),
    );
  });

  it("says when there is nothing yet, and when filters hide everything", async () => {
    serve(() => json(page([])));
    const user = userEvent.setup();
    renderPage();
    expect(
      await screen.findByText("Aucun avis pour l'instant"),
    ).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Statut"), "new");
    expect(
      await screen.findByText("Aucun avis ne correspond à ces filtres"),
    ).toBeInTheDocument();
  });

  it("offers to retry when the list cannot load", async () => {
    let fail = true;
    serve(() => (fail ? new Response("", { status: 500 }) : json(page([BUG]))));
    const user = userEvent.setup();
    renderPage();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    fail = false;
    await user.click(retry);
    expect(await screen.findByRole("article")).toBeInTheDocument();
  });

  it("has no accessibility violations", async () => {
    serve(() => json(page([BUG])));
    const { container } = renderPage();
    await screen.findByRole("article");
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
