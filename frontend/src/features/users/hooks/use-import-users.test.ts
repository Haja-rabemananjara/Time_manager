import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { apiFetch } from "@/lib/api-client";

import { ImportFileError, useImportUsers } from "./use-import-users";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
const mockedFetch = vi.mocked(apiFetch);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status });

const file = () => new File(["a;b"], "salaries.csv", { type: "text/csv" });

async function failure(response: Response) {
  mockedFetch.mockResolvedValueOnce(response);
  const { result } = renderHook(() => useImportUsers());
  return result.current.importUsers(file()).catch((error) => error);
}

describe("useImportUsers", () => {
  afterEach(() => mockedFetch.mockReset());

  it("sends the file as multipart form data and returns the report", async () => {
    const report = {
      created: 2,
      errors: [{ line: 3, field: "email", message: "Invalide." }],
    };
    mockedFetch.mockResolvedValue(json(report));
    const { result } = renderHook(() => useImportUsers());

    let received;
    await act(async () => {
      received = await result.current.importUsers(file());
    });

    expect(received).toEqual(report);
    const [path, init] = mockedFetch.mock.calls[0];
    expect(path).toBe("/v1/users/import/");
    expect(init?.method).toBe("POST");
    expect(init?.body).toBeInstanceOf(FormData);
    expect(((init?.body as FormData).get("file") as File).name).toBe(
      "salaries.csv",
    );
  });

  it("is pending only while the request runs", async () => {
    let finish: (response: Response) => void = () => {};
    mockedFetch.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { result } = renderHook(() => useImportUsers());
    expect(result.current.isPending).toBe(false);

    let call: Promise<unknown> = Promise.resolve();
    act(() => {
      call = result.current.importUsers(file());
    });
    expect(result.current.isPending).toBe(true);

    await act(async () => {
      finish(json({ created: 0, errors: [] }));
      await call;
    });
    expect(result.current.isPending).toBe(false);
  });

  it("explains a refusal for a non-admin", async () => {
    const error = await failure(json({}, 403));
    expect(error).toBeInstanceOf(ImportFileError);
    expect(error.message).toBe(
      "Seul un administrateur peut importer des comptes.",
    );
  });

  it("shows the message of the API error envelope", async () => {
    const error = await failure(
      json(
        {
          error: {
            code: "invalid",
            message: "Colonnes non autorisées : role.",
          },
        },
        400,
      ),
    );
    expect(error).toBeInstanceOf(ImportFileError);
    expect(error.message).toBe("Colonnes non autorisées : role.");
  });

  it("reads the message of a field error list", async () => {
    const error = await failure(json({ file: ["Le fichier est vide."] }, 400));
    expect(error.message).toBe("Le fichier est vide.");
  });

  it("falls back to a generic message for an unreadable 400", async () => {
    const error = await failure(new Response("pas du json", { status: 400 }));
    expect(error.message).toBe("Le fichier n'a pas pu être lu.");
  });

  it("explains a server error", async () => {
    const error = await failure(json({}, 500));
    expect(error.message).toBe(
      "Le serveur n'a pas pu traiter l'import. Réessayez.",
    );
  });
});
