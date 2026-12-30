import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "@/lib/api-client";

/** GET /v1/auth/mfa: is the two-step sign-in on for this account? */
export type MfaStatus = { enabled: boolean; recovery_codes_left: number };

const URL = "/v1/auth/mfa";
const FALLBACK = "Une erreur est survenue. Réessayez dans un instant.";

/** The message of the API error body, or a general one. */
async function failure(response: Response): Promise<Error> {
  const body = (await response.json().catch(() => null)) as {
    error?: { message?: string };
  } | null;
  return new Error(body?.error?.message ?? FALLBACK);
}

async function post<T>(path: string, body?: object): Promise<T> {
  const response = await apiFetch(`${URL}${path}`, {
    method: "POST",
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!response.ok) throw await failure(response);
  return (response.status === 204 ? undefined : await response.json()) as T;
}

export const getMfaStatus = async (): Promise<MfaStatus> => {
  const response = await apiFetch(URL);
  if (!response.ok) throw await failure(response);
  return (await response.json()) as MfaStatus;
};

/** The secret's key, read from the otpauth address, in groups of four. */
export function secretOf(uri: string): string {
  const secret = new URLSearchParams(uri.split("?")[1] ?? "").get("secret");
  return (secret ?? "").replace(/(.{4})(?=.)/g, "$1 ");
}

export const mfaKey = ["settings", "mfa"] as const;

export const useMfaStatus = () =>
  useQuery({ queryKey: mfaKey, queryFn: getMfaStatus });

export const useStartMfaSetup = () =>
  useMutation({
    mutationFn: () => post<{ otpauth_uri: string }>("/setup"),
  });

type Codes = { recovery_codes: string[] };

function useMfaMutation<V>(fn: (values: V) => Promise<Codes | undefined>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => client.invalidateQueries({ queryKey: mfaKey }),
  });
}

export const useConfirmMfa = () =>
  useMfaMutation((code: string) => post<Codes>("/confirm", { code }));

export const useNewRecoveryCodes = () =>
  useMfaMutation((code: string) => post<Codes>("/recovery-codes", { code }));

export const useDisableMfa = () =>
  useMfaMutation((values: { password: string; code: string }) =>
    post<undefined>("/disable", values),
  );
