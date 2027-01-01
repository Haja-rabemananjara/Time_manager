import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { checkA11y } from "@/test/axe";

import { MfaSection } from "./MfaSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });
const apiError = (message: string, status = 400) =>
  json({ error: { code: "invalid", message } }, status);

const URI =
  "otpauth://totp/Time%20Manager:haja%40primebank.com?secret=JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP&issuer=Time%20Manager";
const CODES = ["abcd-efghjk", "mnpq-rstuvw", "xyz2-345678", "9abc-defghj"];

type Answers = Record<string, Response | undefined>;

/** GET /mfa gives the status; each POST path answers from the answers. */
function serve(
  status: Response | { enabled: boolean; recovery_codes_left: number },
  answers: Answers = {},
) {
  mockedFetch.mockImplementation(async (path, init) => {
    if (init?.method === "POST") {
      const answer = answers[String(path).replace("/v1/auth/mfa", "")];
      return answer ? answer.clone() : json({}, 500);
    }
    return status instanceof Response ? status.clone() : json(status);
  });
}

const posts = (path: string) =>
  mockedFetch.mock.calls.filter(
    ([url, init]) => init?.method === "POST" && url === `/v1/auth/mfa${path}`,
  );

function renderSection() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MfaSection />
    </QueryClientProvider>,
  );
}

const OFF = { enabled: false, recovery_codes_left: 0 };
const ON = { enabled: true, recovery_codes_left: 8 };

describe("MfaSection", () => {
  afterEach(() => vi.clearAllMocks());

  it("offers to turn it on", async () => {
    serve(OFF);
    const { container } = renderSection();
    expect(
      await screen.findByRole("button", {
        name: "Activer la double authentification",
      }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Activée")).not.toBeInTheDocument();
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("says when the state cannot be loaded", async () => {
    serve(json({}, 500));
    renderSection();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "L'état de la double authentification n'a pas pu être chargé.",
    );
  });

  it("shows the QR code and the key, then the recovery codes", async () => {
    serve(OFF, {
      "/setup": json({ otpauth_uri: URI }),
      "/confirm": json({ recovery_codes: CODES }),
    });
    const { container } = renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Activer la double authentification",
      }),
    );
    expect(
      await screen.findByRole("img", { name: /QR code d'activation/ }),
    ).toBeInTheDocument();
    expect(screen.getByTestId("mfa-secret")).toHaveTextContent(
      "JBSW Y3DP EHPK 3PXP JBSW Y3DP EHPK 3PXP",
    );
    expect(await checkA11y(container)).toHaveNoViolations();

    await userEvent.type(
      screen.getByLabelText(/Saisissez le code à 6 chiffres/),
      "123456",
    );
    await userEvent.click(screen.getByRole("button", { name: "Activer" }));

    const list = await screen.findByRole("list", { name: "Codes de secours" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(4);
    expect(posts("/confirm")[0][1]?.body).toBe(
      JSON.stringify({ code: "123456" }),
    );
    expect(toast.success).toHaveBeenCalledWith(
      "La double authentification est activée.",
    );

    await userEvent.click(
      screen.getByRole("button", { name: "J'ai noté mes codes" }),
    );
    expect(
      screen.queryByRole("list", { name: "Codes de secours" }),
    ).not.toBeInTheDocument();
  });

  it("asks for the first code before sending anything", async () => {
    serve(OFF, { "/setup": json({ otpauth_uri: URI }) });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Activer la double authentification",
      }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Activer" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Saisissez le code affiché par l'application.",
    );
    expect(posts("/confirm")).toHaveLength(0);
  });

  it("explains a refused first code, and can be cancelled", async () => {
    serve(OFF, {
      "/setup": json({ otpauth_uri: URI }),
      "/confirm": apiError("Code invalide ou expiré."),
    });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Activer la double authentification",
      }),
    );
    await userEvent.type(
      await screen.findByLabelText(/Saisissez le code à 6 chiffres/),
      "000000",
    );
    await userEvent.click(screen.getByRole("button", { name: "Activer" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Code invalide ou expiré.",
    );
    await userEvent.click(screen.getByRole("button", { name: "Annuler" }));
    expect(
      screen.queryByRole("img", { name: /QR code/ }),
    ).not.toBeInTheDocument();
  });

  it("explains when the activation cannot start", async () => {
    serve(OFF, {
      "/setup": apiError("La double authentification est déjà activée."),
    });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", {
        name: "Activer la double authentification",
      }),
    );
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "La double authentification est déjà activée.",
      ),
    );
  });

  it("copies the recovery codes", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    serve(ON, { "/recovery-codes": json({ recovery_codes: CODES }) });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Nouveaux codes de secours" }),
    );
    await userEvent.type(
      screen.getByLabelText("Code de l'application ou de secours"),
      "123456",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Créer les codes" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Copier les codes" }),
    );
    expect(writeText).toHaveBeenCalledWith(CODES.join("\n"));
    expect(
      await screen.findByRole("button", { name: "Codes copiés" }),
    ).toBeInTheDocument();
  });

  it("keeps the button as it was when copying fails", async () => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: vi.fn().mockRejectedValue(new Error("denied")) },
      configurable: true,
    });
    serve(ON, { "/recovery-codes": json({ recovery_codes: CODES }) });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Nouveaux codes de secours" }),
    );
    await userEvent.type(
      screen.getByLabelText("Code de l'application ou de secours"),
      "123456",
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Créer les codes" }),
    );
    await userEvent.click(
      await screen.findByRole("button", { name: "Copier les codes" }),
    );
    expect(
      screen.getByRole("button", { name: "Copier les codes" }),
    ).toBeInTheDocument();
  });

  it("shows how many recovery codes are left", async () => {
    serve(ON);
    renderSection();
    expect(await screen.findByText("Activée")).toBeInTheDocument();
    expect(
      screen.getByText("8 codes de secours restants."),
    ).toBeInTheDocument();
  });

  it("suggests new codes when only a few are left", async () => {
    serve({ enabled: true, recovery_codes_left: 1 });
    renderSection();
    expect(
      await screen.findByText(
        "1 code de secours restant. Pensez à en créer de nouveaux.",
      ),
    ).toBeInTheDocument();
  });

  it("asks for a code before creating new recovery codes", async () => {
    serve(ON);
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Nouveaux codes de secours" }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Créer les codes" }),
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Saisissez un code.");
    expect(posts("/recovery-codes")).toHaveLength(0);
  });

  it("turns it off with the password and a code", async () => {
    serve(ON, { "/disable": new Response(null, { status: 204 }) });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Désactiver" }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Désactiver" }),
    );
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Saisissez votre mot de passe et un code.",
    );
    await userEvent.type(within(dialog).getByLabelText("Mot de passe"), "pw");
    await userEvent.type(
      within(dialog).getByLabelText("Code de l'application ou de secours"),
      "123456",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Désactiver" }),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "La double authentification est désactivée.",
      ),
    );
    expect(posts("/disable")[0][1]?.body).toBe(
      JSON.stringify({ password: "pw", code: "123456" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });

  it("keeps the dialog open with the reason of a refusal", async () => {
    serve(ON, { "/disable": apiError("Mot de passe incorrect.") });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Désactiver" }),
    );
    const dialog = screen.getByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Mot de passe"), "x");
    await userEvent.type(
      within(dialog).getByLabelText("Code de l'application ou de secours"),
      "123456",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Désactiver" }),
    );
    expect(await within(dialog).findByRole("alert")).toHaveTextContent(
      "Mot de passe incorrect.",
    );
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});
