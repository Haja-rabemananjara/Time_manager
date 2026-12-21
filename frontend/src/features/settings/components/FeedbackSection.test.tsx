import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { apiFetch } from "@/lib/api-client";

import { FeedbackSection } from "./FeedbackSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <FeedbackSection />
    </QueryClientProvider>,
  );
}

const sentBody = () => JSON.parse(String(mockedFetch.mock.calls[0][1]?.body));

describe("FeedbackSection", () => {
  beforeEach(() => vi.clearAllMocks());

  it("sends the chosen subject and the trimmed message, then thanks", async () => {
    mockedFetch.mockResolvedValue(json({ id: "f1" }, 201));
    const user = userEvent.setup();
    renderSection();

    await user.click(screen.getByRole("radio", { name: "Un problème" }));
    await user.type(
      screen.getByLabelText("Votre message"),
      "  Le bouton reste gris  ",
    );
    await user.click(screen.getByRole("button", { name: "Envoyer" }));

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Merci ! Votre message a bien été envoyé.",
    );
    expect(sentBody()).toEqual({
      category: "bug",
      message: "Le bouton reste gris",
    });
    expect(screen.getByLabelText("Votre message")).toHaveValue("");
  });

  it("starts on an idea and waits for a message", () => {
    renderSection();
    expect(screen.getByRole("radio", { name: "Une idée" })).toBeChecked();
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
  });

  it("does not send blank text", async () => {
    const user = userEvent.setup();
    renderSection();
    await user.type(screen.getByLabelText("Votre message"), "   ");
    expect(screen.getByRole("button", { name: "Envoyer" })).toBeDisabled();
    await user.keyboard("{Enter}");
    expect(mockedFetch).not.toHaveBeenCalled();
  });

  it("counts the characters against the limit", async () => {
    const user = userEvent.setup();
    renderSection();
    const box = screen.getByLabelText("Votre message");
    expect(box).toHaveAttribute("maxLength", "2000");
    await user.type(box, "Merci");
    expect(screen.getByText("5 / 2000 caractères")).toBeInTheDocument();
  });

  it("shows the server's refusal and keeps the message", async () => {
    const message = "Trop de requêtes. Réessayez plus tard.";
    mockedFetch.mockResolvedValue(
      json({ error: { code: "throttled", message } }, 429),
    );
    const user = userEvent.setup();
    renderSection();
    await user.type(screen.getByLabelText("Votre message"), "Encore");
    await user.click(screen.getByRole("button", { name: "Envoyer" }));

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith(message));
    expect(screen.getByLabelText("Votre message")).toHaveValue("Encore");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("hides the thanks once the person writes again", async () => {
    mockedFetch.mockResolvedValue(json({ id: "f1" }, 201));
    const user = userEvent.setup();
    renderSection();
    await user.type(screen.getByLabelText("Votre message"), "Bravo");
    await user.click(screen.getByRole("button", { name: "Envoyer" }));
    await screen.findByText("Merci ! Votre message a bien été envoyé.");
    await user.type(screen.getByLabelText("Votre message"), "A");
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("has no accessibility violations", async () => {
    const { container } = renderSection();
    expect(await checkA11y(container)).toHaveNoViolations();
  });
});
