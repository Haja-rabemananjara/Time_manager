import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";
import { lucas, mockedFetch } from "@/test/fixtures/manager";

import { YesterdayAnomalies } from "./YesterdayAnomalies";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));

const answer = (anomalies: unknown[], status = 200) =>
  vi.mocked(apiFetch).mockResolvedValue(
    new Response(JSON.stringify({ date: "2026-10-21", anomalies }), {
      status,
    }),
  );

function renderBlock() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <YesterdayAnomalies teamId="t1" />
    </QueryClientProvider>,
  );
}

describe("YesterdayAnomalies", () => {
  afterEach(() => {
    mockedFetch.mockReset();
  });

  it("lists each anomaly under its kind, with the day", async () => {
    answer([{ kind: "late_arrival", user: lucas, detail: "Arrivée à 09:20." }]);
    renderBlock();

    expect(
      await screen.findByText("Journée du mercredi 21 octobre"),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Arrivées tardives (1)" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("heading", { name: "Départs non pointés (0)" }),
    ).toBeInTheDocument();
    expect(screen.getByText("Lucas Martin")).toBeInTheDocument();
    expect(mockedFetch).toHaveBeenCalledWith("/v1/reports/team/t1/anomalies/");
  });

  it("says when there is nothing to report", async () => {
    answer([]);
    renderBlock();
    expect(await screen.findByText("Aucune anomalie.")).toBeInTheDocument();
  });

  it("offers a retry after a failure", async () => {
    answer([], 500);
    renderBlock();
    const retry = await screen.findByRole("button", { name: "Réessayer" });

    answer([]);
    await userEvent.click(retry);

    expect(await screen.findByText("Aucune anomalie.")).toBeInTheDocument();
  });
});
