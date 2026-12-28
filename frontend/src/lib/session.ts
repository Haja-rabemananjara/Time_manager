/** Sent when the API refuses the session: the router then shows the login page. */
export const SESSION_EXPIRED = "tm:session-expired";

export function announceSessionExpired(): void {
  window.dispatchEvent(new Event(SESSION_EXPIRED));
}
