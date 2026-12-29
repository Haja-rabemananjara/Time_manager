import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

import { SESSION_EXPIRED } from "@/lib/session";

/** Only a page of the app: neither another site nor "//elsewhere". */
const isAppPath = (url: unknown): url is string =>
  typeof url === "string" && /^\/(?!\/)/.test(url);

/**
 * Page changes asked from outside React: a session refused by the API, or a
 * click on a system notification. They go through the router, so the page is
 * never reloaded.
 */
export function OutsideNavigation() {
  const navigate = useNavigate();

  useEffect(() => {
    const toLogin = () => {
      // Already there: a late answer must not erase "Session terminée".
      if (window.location.pathname === "/connexion") return;
      navigate("/connexion", { replace: true });
    };
    const onMessage = ({ data }: MessageEvent) => {
      if (data?.type === "navigate" && isAppPath(data.url)) navigate(data.url);
    };
    // Absent on an insecure address: the app then simply has no push.
    const worker = navigator.serviceWorker as
      ServiceWorkerContainer | undefined;

    window.addEventListener(SESSION_EXPIRED, toLogin);
    worker?.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener(SESSION_EXPIRED, toLogin);
      worker?.removeEventListener("message", onMessage);
    };
  }, [navigate]);

  return null;
}
