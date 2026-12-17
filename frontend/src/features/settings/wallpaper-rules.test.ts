import { afterEach, describe, expect, it, vi } from "vitest";

import { RULES, checkWallpaperFile } from "./wallpaper-rules";

const file = (type = "image/jpeg", size = 1000) =>
  new File([new Uint8Array(size)], "fond", { type });

function imageOf(width: number, height: number) {
  const close = vi.fn();
  vi.stubGlobal(
    "createImageBitmap",
    vi.fn(async () => ({ width, height, close })),
  );
  return close;
}

describe("checkWallpaperFile", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("accepts a large enough JPG, PNG or WebP and frees the decoded image", async () => {
    for (const type of RULES.types) {
      const close = imageOf(1920, 1080);
      expect(await checkWallpaperFile(file(type))).toBeNull();
      expect(close).toHaveBeenCalled();
    }
  });

  it("refuses other formats before reading them", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    expect(await checkWallpaperFile(file("image/gif"))).toBe(
      "Formats acceptés : JPG, PNG ou WebP.",
    );
    expect(decode).not.toHaveBeenCalled();
  });

  it("refuses a file over 5 MB", async () => {
    expect(
      await checkWallpaperFile(file("image/png", RULES.maxBytes + 1)),
    ).toBe("L'image dépasse 5 Mo.");
  });

  it("refuses a file the browser cannot decode", async () => {
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => {
        throw new Error("broken");
      }),
    );
    expect(await checkWallpaperFile(file())).toBe(
      "Le fichier n'est pas une image lisible.",
    );
  });

  it.each([
    [1279, 1080],
    [1920, 719],
  ])("refuses a %i × %i image", async (width, height) => {
    imageOf(width, height);
    expect(await checkWallpaperFile(file())).toBe(
      "L'image doit faire au moins 1280 × 720 pixels.",
    );
  });
});
