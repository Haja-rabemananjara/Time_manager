import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { AssistantPage } from "./AssistantPage";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("@/features/auth/token-storage", () => ({
  getCurrentUser: () => ({
    email: "paul.durand@primebank.fr",
    role: "manager",
    exp: 0,
    user_id: "u1",
  }),
}));

const mockedFetch = vi.mocked(apiFetch);

const respond = (body: unknown, status = 200) =>
  Promise.resolve(new Response(JSON.stringify(body), { status }));

const ANSWER = {
  answer: "Léa Martin a fait 8 h.",
  sources: [
    {
      label: "Détail par collaborateur",
      date_from: "2026-11-02",
      date_to: "2026-11-08",
    },
  ],
};

type Options = {
  enabled?: boolean;
  teams?: string[];
  answers?: (() => Promise<Response>)[];
};

function backend({
  enabled = true,
  teams = ["Support"],
  answers = [],
}: Options = {}) {
  mockedFetch.mockImplementation((path, options) => {
    if (String(path).startsWith("/v1/teams/")) {
      const results = teams.map((name, index) => ({
        id: `t${index + 1}`,
        name,
        manager: { id: "u1" },
      }));
      return respond({
        count: results.length,
        next: null,
        previous: null,
        results,
      });
    }
    if (options?.method === "POST") {
      return (answers.shift() ?? (() => respond(ANSWER)))();
    }
    return respond({ enabled });
  });
}

/** Bodies of the questions sent so far. */
const questions = () =>
  mockedFetch.mock.calls
    .filter(([, options]) => options?.method === "POST")
    .map(([, options]) => JSON.parse(String(options?.body)));

function renderPage() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <AssistantPage />
    </QueryClientProvider>,
  );
}

describe("AssistantPage", () => {
  beforeEach(() => mockedFetch.mockReset());

  it("answers a question and shows what was read", async () => {
    backend();
    const { container } = renderPage();
    const field = await screen.findByLabelText("Votre question");
    await userEvent.type(field, "Et Léa ?{Enter}");

    expect(
      await screen.findByText("Léa Martin a fait 8 h."),
    ).toBeInTheDocument();
    const read = screen.getByRole("list", { name: "Données lues" });
    expect(read).toHaveTextContent(
      "Détail par collaborateur · du 2 novembre au 8 novembre",
    );
    expect(field).toHaveValue("");
    expect(questions()).toEqual([
      { team: "t1", messages: [{ role: "user", content: "Et Léa ?" }] },
    ]);
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("sends the conversation with the next question", async () => {
    backend();
    renderPage();
    await userEvent.click(
      await screen.findByRole("button", { name: /Fais le point/ }),
    );
    await screen.findByText("Léa Martin a fait 8 h.");
    expect(
      screen.queryByRole("group", { name: "Exemples de questions" }),
    ).not.toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Votre question"), "Et avant ?");
    await userEvent.click(screen.getByRole("button", { name: "Envoyer" }));
    await waitFor(() => expect(questions()).toHaveLength(2));

    expect(questions()[1].messages).toEqual([
      { role: "user", content: "Fais le point sur l'équipe ce mois-ci." },
      { role: "assistant", content: "Léa Martin a fait 8 h." },
      { role: "user", content: "Et avant ?" },
    ]);
  });

  it("goes to a new line with Shift+Enter and ignores an empty question", async () => {
    backend();
    renderPage();
    const field = await screen.findByLabelText("Votre question");
    await userEvent.type(field, "{Enter}a{Shift>}{Enter}{/Shift}b");

    expect(field).toHaveValue("a\nb");
    expect(questions()).toEqual([]);
  });

  it("explains a failure, then asks the same question again", async () => {
    backend({
      answers: [
        () =>
          respond({ error: { message: "Réessayez dans 12 secondes." } }, 429),
      ],
    });
    renderPage();
    await userEvent.type(
      await screen.findByLabelText("Votre question"),
      "Et Léa ?{Enter}",
    );
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Réessayez dans 12 secondes.");

    await userEvent.click(
      within(alert).getByRole("button", { name: "Réessayer" }),
    );
    expect(
      await screen.findByText("Léa Martin a fait 8 h."),
    ).toBeInTheDocument();
    expect(questions()[1]).toEqual(questions()[0]);
  });

  it("has its own message when the server sends none", async () => {
    backend({
      answers: [() => Promise.resolve(new Response("<html>", { status: 504 }))],
    });
    renderPage();
    await userEvent.type(
      await screen.findByLabelText("Votre question"),
      "Et Léa ?{Enter}",
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "L'assistant ne répond pas.",
    );
  });

  it("says when the assistant is not configured", async () => {
    backend({ enabled: false });
    renderPage();

    expect(
      await screen.findByText(/L'assistant n'est pas encore activé/),
    ).toBeInTheDocument();
    expect(screen.queryByLabelText("Votre question")).not.toBeInTheDocument();
  });

  it("says when the manager has no team", async () => {
    backend({ teams: [] });
    renderPage();

    expect(
      await screen.findByText("Vous ne gérez aucune équipe."),
    ).toBeInTheDocument();
  });

  it("loads again after a failure", async () => {
    mockedFetch.mockImplementation(() => respond({}, 500));
    renderPage();
    const retry = await screen.findByRole("button", { name: "Réessayer" });
    backend({ enabled: false });
    await userEvent.click(retry);

    expect(
      await screen.findByText(/L'assistant n'est pas encore activé/),
    ).toBeInTheDocument();
  });
});
