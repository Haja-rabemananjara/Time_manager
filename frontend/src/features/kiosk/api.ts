import { API_URL } from "@/lib/api-client";

/** GET /v1/kiosks/code: what the kiosk screen displays now. */
export type KioskCode = { code: string; expires_in: number; kiosk: string };

const STORAGE_KEY = "tm.kiosk";

/** The key was refused: the kiosk was disabled or its key changed. */
export class KioskRevoked extends Error {}

export function readKioskKey(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

export function saveKioskKey(key: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, key);
  } catch {
    return;
  }
}

export function forgetKioskKey(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    return;
  }
}

/** A plain fetch: a kiosk has no session to refresh, only its own key. */
export async function fetchKioskCode(key: string): Promise<KioskCode> {
  const response = await fetch(`${API_URL}/v1/kiosks/code`, {
    headers: { "X-Kiosk-Key": key },
    cache: "no-store",
  });
  if (response.status === 401) throw new KioskRevoked();
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return (await response.json()) as KioskCode;
}

/** The address the QR code opens on the phone. */
export const scanUrl = (code: string, origin = window.location.origin) =>
  `${origin}/scan?c=${code}`;

/** 482193 becomes 482 193, easier to read and to type. */
export const groupCode = (code: string) =>
  `${code.slice(0, 3)} ${code.slice(3)}`;
