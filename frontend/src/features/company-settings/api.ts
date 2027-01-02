import { apiFetch } from "@/lib/api-client";

import type { CompanySettings, SettingKey } from "./types";

const URL = "/v1/system/settings";

export async function getCompanySettings(): Promise<CompanySettings> {
  const response = await apiFetch(URL);
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as CompanySettings;
}

export async function updateCompanySettings(
  changes: Partial<Record<SettingKey, number | null>>,
): Promise<CompanySettings> {
  const response = await apiFetch(URL, {
    method: "PATCH",
    body: JSON.stringify(changes),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as CompanySettings;
}

/** The server's own message, so the admin reads which setting was refused. */
async function failure(response: Response): Promise<Error> {
  try {
    const body = (await response.json()) as { error?: { message?: string } };
    if (body.error?.message) return new Error(body.error.message);
  } catch {
    // Not JSON: fall back to the status.
  }
  return new Error(`HTTP ${response.status}`);
}
