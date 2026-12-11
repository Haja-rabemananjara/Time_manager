import { QueryClientContext } from "@tanstack/react-query";
import { useContext, useEffect, useRef } from "react";

import { apiFetch } from "@/lib/api-client";

const POLL_MS = 4_000;

type Item = {
  id: string | number;
  title?: string;
  message?: string;
  body?: string;
};

/**
 * Shows an operating-system notification for each new unread notification,
 * while the app is open. It polls the API itself, so it does not depend on
 * the browser's push service.
 */
export function useNativeNotifications(enabled: boolean) {
  const seen = useRef<Set<string> | null>(null);
  // Optional on purpose: the toggle must also render without a provider.
  const queryClient = useContext(QueryClientContext);

  useEffect(() => {
    if (
      !enabled ||
      typeof Notification === "undefined" ||
      Notification.permission !== "granted"
    ) {
      return;
    }
    let cancelled = false;

    async function poll() {
      try {
        const response = await apiFetch(
          "/v1/notifications?unread=true&page_size=20",
        );
        if (!response.ok || cancelled) return;
        const data = (await response.json()) as Item[] | { results?: Item[] };
        const items = Array.isArray(data) ? data : (data.results ?? []);

        // First pass only records what is already there: no burst of old alerts.
        if (seen.current === null) {
          seen.current = new Set(items.map((item) => String(item.id)));
          return;
        }
        let fresh = false;
        for (const item of items) {
          const id = String(item.id);
          if (seen.current.has(id)) continue;
          seen.current.add(id);
          fresh = true;
          const notification = new Notification(item.title ?? "Time Manager", {
            body: item.message ?? item.body ?? "",
            tag: id,
          });
          notification.onclick = () => {
            window.focus();
            notification.close();
          };
        }
        // Refresh the bell right away instead of waiting for its own timer.
        if (fresh) {
          void queryClient?.invalidateQueries({
            predicate: (query) =>
              JSON.stringify(query.queryKey)
                .toLowerCase()
                .includes("notification"),
          });
        }
      } catch {
        // Network hiccup: try again at the next tick.
      }
    }

    void poll();
    const timer = setInterval(poll, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [enabled, queryClient]);
}
