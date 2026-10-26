import { useState } from "react";

import { apiFetch } from "@/lib/api-client";

import type { UserFormValues } from "../schemas";
import type { User } from "../types";

/** Field errors sent back by Django REST Framework, e.g. { email: ["..."] }. */
export type FieldErrors = Partial<Record<keyof UserFormValues, string>>;
type NewUserValues = Omit<UserFormValues, "password"> & { password?: string };

export class ApiError extends Error {
  fields: FieldErrors;
  constructor(message: string, fields: FieldErrors = {}) {
    super(message);
    this.fields = fields;
  }
}

async function send(path: string, method: string, body?: unknown) {
  const response = await apiFetch(path, {
    method,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (response.ok) {
    return response.status === 204 ? null : ((await response.json()) as User);
  }
  if (response.status === 403) {
    throw new ApiError("Vous n'avez pas les droits pour cette action.");
  }
  if (response.status === 400) {
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      string[] | string
    >;
    const fields: FieldErrors = {};
    for (const [key, value] of Object.entries(data)) {
      fields[key as keyof UserFormValues] = Array.isArray(value)
        ? value[0]
        : value;
    }
    throw new ApiError("Certains champs sont à corriger.", fields);
  }
  throw new ApiError("Le serveur n'a pas pu enregistrer. Réessayez.");
}

/** Create, update, deactivate and reactivate users (POST/PATCH/DELETE /api/v1/users/). */
export function useUserActions() {
  const [isPending, setIsPending] = useState(false);

  async function run<T>(action: () => Promise<T>): Promise<T> {
    setIsPending(true);
    try {
      return await action();
    } finally {
      setIsPending(false);
    }
  }

  return {
    isPending,
    createUser: (values: NewUserValues) =>
      run(() => send("/v1/users/", "POST", values)),
    updateUser: (id: string, values: Partial<UserFormValues>) =>
      run(() => send(`/v1/users/${id}/`, "PATCH", values)),
    deactivateUser: (id: string) =>
      run(() => send(`/v1/users/${id}/`, "DELETE")),
    reactivateUser: (id: string) =>
      run(() => send(`/v1/users/${id}/`, "PATCH", { is_active: true })),
  };
}
