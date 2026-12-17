import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { useAppearance } from "../hooks";
import type { Appearance } from "../types";
import { WallpaperSection } from "./WallpaperSection";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { error: vi.fn(), success: vi.fn() } }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const WALLPAPER = "/v1/users/me/wallpaper/";

/** A small server: preferences, and the imported image when there is one. */
function serve(start: Partial<Appearance> = {}, uploadStatus = 200) {
  let current: Appearance = {
    theme: "light",
    font_scale: 100,
    reduce_motion: false,
    wallpaper: "none",
    has_wallpaper_image: false,
    ...start,
  };
  mockedFetch.mockImplementation(async (path, init) => {
    const method = init?.method ?? "GET";
    if (path === WALLPAPER && method === "POST") {
      if (uploadStatus !== 200) {
        return json(
          { error: { code: "invalid", message: "L'image dépasse 5 Mo." } },
          uploadStatus,
        );
      }
      current = { ...current, wallpaper: "custom", has_wallpaper_image: true };
      return json(current);
    }
    if (path === WALLPAPER && method === "DELETE") {
      current = { ...current, wallpaper: "none", has_wallpaper_image: false };
      return json(current);
    }
    if (path === WALLPAPER) {
      return new Response("img", { headers: { "Content-Type": "image/png" } });
    }
    if (method === "PATCH") {
      current = { ...current, ...JSON.parse(String(init?.body)) };
    }
    return json(current);
  });
}

function Section() {
  const { data } = useAppearance();
  return data ? <WallpaperSection appearance={data} /> : null;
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

const picture = (type = "image/png") => new File(["img"], "fond.png", { type });

function decodesAs(width: number, height: number) {
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width, height, close: () => {} })),
  );
}

const calls = (method: string) =>
  mockedFetch.mock.calls.filter(
    ([path, init]) => path === WALLPAPER && init?.method === method,
  );

describe("WallpaperSection, own image", () => {
  beforeEach(() => {
    mockedFetch.mockReset();
    vi.mocked(toast.error).mockReset();
    vi.mocked(toast.success).mockReset();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    localStorage.clear();
  });

  it("states the rules and offers no Mon image before an import", async () => {
    serve();
    renderSection();
    expect(
      await screen.findByText(
        /JPG, PNG ou WebP · 5 Mo max · 1280 × 720 px min/,
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("radio", { name: "Mon image" })).toBeNull();
    expect(
      screen.queryByRole("button", { name: "Supprimer mon image" }),
    ).toBeNull();
  });

  it("uploads a valid image, selects it and previews it", async () => {
    serve();
    decodesAs(1920, 1080);
    renderSection();
    await screen.findByRole("button", { name: "Importer une image" });
    await userEvent.upload(screen.getByTestId("wallpaper-file"), picture());

    expect(
      await screen.findByRole("radio", { name: "Mon image" }),
    ).toBeChecked();
    const body = calls("POST")[0][1]?.body as FormData;
    expect((body.get("image") as File).name).toBe("fond.png");
    expect(toast.success).toHaveBeenCalledWith(
      "Votre image est maintenant votre fond.",
    );
    await waitFor(() =>
      expect(
        mockedFetch.mock.calls.some(
          ([path, init]) => path === WALLPAPER && !init?.method,
        ),
      ).toBe(true),
    );
  });

  it("refuses a too small image without sending it", async () => {
    serve();
    decodesAs(800, 600);
    renderSection();
    await screen.findByRole("button", { name: "Importer une image" });
    await userEvent.upload(screen.getByTestId("wallpaper-file"), picture());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "L'image doit faire au moins 1280 × 720 pixels.",
      ),
    );
    expect(calls("POST")).toHaveLength(0);
  });

  it("shows the server's reason when it refuses the file", async () => {
    serve({}, 400);
    decodesAs(1920, 1080);
    renderSection();
    await screen.findByRole("button", { name: "Importer une image" });
    await userEvent.upload(screen.getByTestId("wallpaper-file"), picture());

    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith("L'image dépasse 5 Mo."),
    );
    expect(screen.queryByRole("radio", { name: "Mon image" })).toBeNull();
  });

  it("goes back to Mon image after a catalogue choice, then deletes it", async () => {
    serve({ wallpaper: "forest", has_wallpaper_image: true });
    renderSection();
    await userEvent.click(
      await screen.findByRole("radio", { name: "Mon image" }),
    );
    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "Mon image" })).toBeChecked(),
    );

    await userEvent.click(
      screen.getByRole("button", { name: "Supprimer mon image" }),
    );
    const dialog = await screen.findByRole("dialog", {
      name: "Supprimer votre image ?",
    });
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Supprimer" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("radio", { name: "Mon image" })).toBeNull(),
    );
    expect(screen.getByRole("radio", { name: "Aucun" })).toBeChecked();
    expect(toast.success).toHaveBeenCalledWith("Votre image a été supprimée.");
  });

  it("keeps the image when the deletion is cancelled", async () => {
    serve({ wallpaper: "custom", has_wallpaper_image: true });
    renderSection();
    await userEvent.click(
      await screen.findByRole("button", { name: "Supprimer mon image" }),
    );
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(
      within(dialog).getByRole("button", { name: "Annuler" }),
    );
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(mockedFetch).not.toHaveBeenCalledWith(
      "/v1/users/me/wallpaper/",
      expect.objectContaining({ method: "DELETE" }),
    );
    expect(
      screen.getByRole("radio", { name: "Mon image" }),
    ).toBeInTheDocument();
  });
});
