import { useCallback, useEffect, useState } from "react";

import {
  fetchPublicKey,
  subscribeOnServer,
  unsubscribeOnServer,
  type PushSubscriptionPayload,
} from "./api";
import { urlBase64ToUint8Array } from "./vapid";

/** unsupported: browser cannot push. denied: user refused. default: not asked or off. */
export type PushStatus = "unsupported" | "denied" | "default" | "subscribed";

/** push: real web push. page: system notifications while the app is open. */
export type PushMode = "push" | "page";

export const SERVICE_WORKER_URL = "/service-worker.js";

const PAGE_MODE_KEY = "tm-native-notifications";

function readPageMode(): boolean {
  try {
    return localStorage.getItem(PAGE_MODE_KEY) === "1";
  } catch {
    return false;
  }
}

function writePageMode(on: boolean) {
  try {
    if (on) localStorage.setItem(PAGE_MODE_KEY, "1");
    else localStorage.removeItem(PAGE_MODE_KEY);
  } catch {
    // Storage unavailable: the mode simply will not survive a reload.
  }
}

export function isPushSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

/** System notifications while the app is open were switched on, and allowed. */
export function pageModeActive(): boolean {
  return (
    isPushSupported() && Notification.permission === "granted" && readPageMode()
  );
}

function initialStatus(): PushStatus {
  if (!isPushSupported()) return "unsupported";
  if (Notification.permission === "denied") return "denied";
  if (Notification.permission === "granted" && readPageMode()) {
    return "subscribed";
  }
  return "default";
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration =
    await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return registration ? registration.pushManager.getSubscription() : null;
}

export function usePush() {
  const [status, setStatus] = useState<PushStatus>(initialStatus);
  const [mode, setMode] = useState<PushMode>(readPageMode() ? "page" : "push");
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already subscribed on this browser? (async, so the setState is allowed)
  useEffect(() => {
    if (status === "unsupported" || status === "denied") return;
    let cancelled = false;
    currentSubscription()
      .then((sub) => {
        if (!cancelled && sub) {
          setMode("push");
          setStatus("subscribed");
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const enable = useCallback(async () => {
    if (!isPushSupported()) return;
    setPending(true);
    setError(null);
    let step = "permission";
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        // Refusal is a normal outcome: no error, the app keeps working.
        setStatus(permission === "denied" ? "denied" : "default");
        return;
      }
      step = "service worker";
      await navigator.serviceWorker.register(SERVICE_WORKER_URL);
      const registration = await navigator.serviceWorker.ready;
      step = "clé publique";
      const publicKey = await fetchPublicKey();
      step = "abonnement du navigateur";
      // A leftover subscription made with another key would block subscribe().
      const stale = await registration.pushManager.getSubscription();
      if (stale) await stale.unsubscribe();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      step = "enregistrement sur le serveur";
      await subscribeOnServer(subscription.toJSON() as PushSubscriptionPayload);
      writePageMode(false);
      setMode("push");
      setStatus("subscribed");
      // Confirmation visible ; un échec d'affichage n'annule pas l'abonnement.
      registration
        .showNotification?.("Time Manager", {
          body: "Notifications activées",
          icon: "/favicon.png",
        })
        ?.catch(() => undefined);
    } catch (cause) {
      console.error(`[push] échec à l'étape « ${step} »`, cause);
      if (
        step === "abonnement du navigateur" &&
        Notification.permission === "granted"
      ) {
        // The browser's push service is unreachable (network, VPN, antivirus):
        // fall back to system notifications while the app is open.
        writePageMode(true);
        setMode("page");
        setStatus("subscribed");
      } else {
        setError(
          "Impossible d'activer les notifications. Réessayez plus tard.",
        );
      }
    } finally {
      setPending(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setPending(true);
    setError(null);
    try {
      const subscription = await currentSubscription();
      if (subscription) {
        await unsubscribeOnServer(subscription.endpoint);
        await subscription.unsubscribe();
      }
      writePageMode(false);
      setMode("push");
      setStatus("default");
    } catch {
      setError("Impossible de désactiver les notifications. Réessayez.");
    } finally {
      setPending(false);
    }
  }, []);

  return { status, mode, isPending, error, enable, disable };
}
