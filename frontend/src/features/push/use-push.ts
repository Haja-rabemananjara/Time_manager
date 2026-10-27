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

export const SERVICE_WORKER_URL = "/service-worker.js";

export function isPushSupported(): boolean {
  return (
    typeof navigator !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

function initialStatus(): PushStatus {
  if (!isPushSupported()) return "unsupported";
  return Notification.permission === "denied" ? "denied" : "default";
}

async function currentSubscription(): Promise<PushSubscription | null> {
  const registration =
    await navigator.serviceWorker.getRegistration(SERVICE_WORKER_URL);
  return registration ? registration.pushManager.getSubscription() : null;
}

export function usePush() {
  const [status, setStatus] = useState<PushStatus>(initialStatus);
  const [isPending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Already subscribed on this browser? (async, so the setState is allowed)
  useEffect(() => {
    if (status === "unsupported" || status === "denied") return;
    let cancelled = false;
    currentSubscription()
      .then((sub) => {
        if (!cancelled && sub) setStatus("subscribed");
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
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        // Refusal is a normal outcome: no error, the app keeps working.
        setStatus(permission === "denied" ? "denied" : "default");
        return;
      }
      await navigator.serviceWorker.register(SERVICE_WORKER_URL);
      const registration = await navigator.serviceWorker.ready;
      const publicKey = await fetchPublicKey();
      const subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(publicKey),
      });
      await subscribeOnServer(
        subscription.toJSON() as PushSubscriptionPayload,
      );
      setStatus("subscribed");
    } catch (e) {
      console.error("push enable failed", e);
      setError("Impossible d'activer les notifications. Réessayez plus tard.");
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
      setStatus("default");
    } catch {
      setError("Impossible de désactiver les notifications. Réessayez.");
    } finally {
      setPending(false);
    }
  }, []);

  return { status, isPending, error, enable, disable };
}

