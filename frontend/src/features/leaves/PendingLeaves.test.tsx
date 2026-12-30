import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import {
  json,
  LEAVE,
  mockedFetch,
  refused,
  serve,
  writes,
} from "@/test/fixtures/leaves";
import { fakeToken } from "@/test/fake-token";

import { AdminLeaves } from "./AdminLeaves";
import { PendingLeaves } from "./PendingLeaves";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

function show(ui = <PendingLeaves />) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

const click = async (name: string) =>
  userEvent.click(await screen.findByRole("button", { name }));

const PERIOD = "du 7 janvier 2099 au 9 janvier 2099";

beforeEach(() => {
  vi.clearAllMocks();
  sessionStorage.clear();
});

describe("PendingLeaves", () => {
  it("asks for the team's pending requests", async () => {
    serve([]);
    show();
    expect(
      await screen.findByText("Aucune demande de congé en attente."),
    ).toBeInTheDocument();
    const [path] = mockedFetch.mock.calls[0];
    expect(path).toContain("/v1/leave-requests/?scope=team&status=pending");
  });

  it("says when the requests cannot be loaded", async () => {
    mockedFetch.mockResolvedValue(json({}, 500));
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Les demandes de congé n'ont pas pu être chargées.",
    );
  });

  it("shows who, which leave and which days", async () => {
    serve([
      LEAVE,
      {
        ...LEAVE,
        id: "l2",
        requester: { ...LEAVE.requester, first_name: "", last_name: "" },
        type: "absence",
        end_date: LEAVE.start_date,
      },
    ]);
    const { container } = show();
    const [first, second] = await screen.findAllByRole("listitem");
    expect(first).toHaveTextContent(`Léa MartinCongés payés${PERIOD}`);
    expect(second).toHaveTextContent("lea@demo.testAbsencele 7 janvier 2099");
    expect(await checkA11y(container)).toHaveNoViolations();
  });

  it("accepts a request", async () => {
    serve([LEAVE]);
    show();
    await click(`Accepter le congé de Léa Martin, ${PERIOD}`);
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Congé accepté pour Léa Martin.",
      ),
    );
    expect(writes()).toEqual([["POST", "/v1/leave-requests/l1/approve/", {}]]);
  });

  it("gives the server's reason when it cannot accept", async () => {
    serve([LEAVE], refused("Cette demande a déjà été traitée."));
    show();
    await click(`Accepter le congé de Léa Martin, ${PERIOD}`);
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "Cette demande a déjà été traitée.",
      ),
    );
  });

  it("refuses only with a reason", async () => {
    serve([LEAVE]);
    show();
    await click(`Refuser le congé de Léa Martin, ${PERIOD}`);
    const dialog = screen.getByRole("dialog", {
      name: "Refuser le congé de Léa Martin ?",
    });
    const send = () =>
      userEvent.click(within(dialog).getByRole("button", { name: "Refuser" }));
    await send();
    expect(within(dialog).getByRole("alert")).toHaveTextContent(
      "Expliquez en quelques mots pourquoi vous refusez.",
    );
    expect(writes()).toEqual([]);

    await userEvent.type(
      within(dialog).getByLabelText("Motif du refus"),
      " Trop d'absents ",
    );
    await send();
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        "Congé refusé pour Léa Martin.",
      ),
    );
    expect(writes()).toEqual([
      ["POST", "/v1/leave-requests/l1/reject/", { comment: "Trop d'absents" }],
    ]);
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
  });
});

describe("AdminLeaves", () => {
  it("shows the waiting requests to an admin", async () => {
    sessionStorage.setItem("tm.access", fakeToken("admin"));
    serve([LEAVE]);
    show(<AdminLeaves />);
    expect(
      await screen.findByRole("region", { name: "Demandes de congé" }),
    ).toHaveTextContent(/personnes sans manager.*Léa Martin/);
  });

  it("stays hidden while nothing waits", async () => {
    sessionStorage.setItem("tm.access", fakeToken("admin"));
    serve([]);
    const { container } = show(<AdminLeaves />);
    await waitFor(() => expect(mockedFetch).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("asks nothing for another role", () => {
    sessionStorage.setItem("tm.access", fakeToken("manager"));
    show(<AdminLeaves />);
    expect(mockedFetch).not.toHaveBeenCalled();
  });
});
