import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { toast } from "sonner";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { checkA11y } from "@/test/axe";
import { json, marie, mockedFetch, page } from "@/test/fixtures/users";
import { queryWrapper } from "@/test/query";

import type { User } from "../types";
import { DeactivateUserDialog } from "./DeactivateUserDialog";

vi.mock("@/lib/api-client", () => ({ apiFetch: vi.fn() }));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const leader: User = { ...marie, role: "manager" };
const person = (
  id: string,
  first_name: string,
  fields: Partial<User> = {},
) => ({
  ...marie,
  id,
  first_name,
  role: "manager",
  ...fields,
});
const team = (id: string, name: string, manager: string) => ({
  id,
  name,
  description: "",
  manager: { id: manager },
  member_count: 3,
});

/** Marie leads two teams; `refuse` turns a write to this address into a 400. */
function serve(refuse?: string) {
  mockedFetch.mockImplementation(async (path, init) => {
    const url = String(path);
    if (init?.method) {
      if (url === refuse) return json({ error: { message: "Refusé." } }, 400);
      return init.method === "DELETE"
        ? new Response(null, { status: 204 })
        : json({});
    }
    return url.startsWith("/v1/teams/")
      ? json(
          page([
            team("t1", "Support", "u1"),
            team("t2", "Finance", "u2"),
            team("t3", "Nuit", "u1"),
          ]),
        )
      : json(
          page([
            leader,
            person("u2", "Paul"),
            person("u3", "Zoé", { is_active: false }),
            person("u4", "Luc", { role: "employee" }),
          ]),
        );
  });
}

function show(user = leader) {
  const props = { onClose: vi.fn(), onDone: vi.fn() };
  render(<DeactivateUserDialog user={user} {...props} />, {
    wrapper: queryWrapper(),
  });
  return props;
}

const confirm = async () =>
  userEvent.click(await screen.findByRole("button", { name: "Désactiver" }));

const writes = () =>
  mockedFetch.mock.calls
    .filter(([, init]) => init?.method)
    .map(([path, init]) => [
      init?.method,
      path,
      init?.body ? JSON.parse(String(init.body)).manager_id : undefined,
    ]);

async function choosePaul() {
  await userEvent.click(
    await screen.findByLabelText("Nouveau manager pour : Support, Nuit"),
  );
  await userEvent.click(
    await screen.findByRole("option", { name: "Paul Dupont" }),
  );
}

describe("DeactivateUserDialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    // jsdom misses what the Radix select listens to.
    Element.prototype.hasPointerCapture = () => false;
    Element.prototype.scrollIntoView = () => {};
  });

  it("closes the account of an employee without another question", async () => {
    serve();
    const { onDone, onClose } = show(marie);
    await confirm();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onDone).toHaveBeenCalled();
    expect(writes()).toEqual([["DELETE", "/v1/users/u1/", undefined]]);
    expect(mockedFetch).toHaveBeenCalledOnce();
  });

  it("asks who takes the teams over", async () => {
    serve();
    show();
    await screen.findByLabelText("Nouveau manager pour : Support, Nuit");
    await confirm();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "Choisissez qui reprend l'équipe.",
    );
    expect(writes()).toEqual([]);
    expect(await checkA11y(document.body)).toHaveNoViolations();
  });

  it("offers the active managers, then hands over before closing", async () => {
    serve();
    const { onDone, onClose } = show();
    await userEvent.click(
      await screen.findByLabelText("Nouveau manager pour : Support, Nuit"),
    );
    expect(
      screen.getAllByRole("option").map((option) => option.textContent),
    ).toEqual(["Paul Dupont"]);
    await userEvent.keyboard("{Escape}");
    await choosePaul();
    await confirm();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(writes()).toEqual([
      ["PATCH", "/v1/teams/t1/", "u2"],
      ["PATCH", "/v1/teams/t3/", "u2"],
      ["DELETE", "/v1/users/u1/", undefined],
    ]);
    expect(onDone).toHaveBeenCalled();
    expect(toast.success).toHaveBeenCalledWith("Marie Dupont a été désactivé.");
  });

  it("keeps the account open when a team cannot change hands", async () => {
    serve("/v1/teams/t1/");
    const { onDone, onClose } = show();
    await choosePaul();
    await confirm();
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(toast.error).toHaveBeenCalledWith("Refusé.");
    expect(writes()).toHaveLength(1);
    expect(onDone).not.toHaveBeenCalled();
  });

  it("explains a network failure", async () => {
    mockedFetch.mockRejectedValue(new TypeError("offline"));
    show(marie);
    await confirm();
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        "L'action n'a pas abouti. Réessayez.",
      ),
    );
  });
});
