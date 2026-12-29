import { useEffect, useRef, useState } from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

import { useLogout } from "../hooks/use-logout";
import { IDLE_MINUTES, WARNING_SECONDS } from "../idle";

const IDLE_MS = IDLE_MINUTES * 60_000;
const LIMIT_MS = IDLE_MS + WARNING_SECONDS * 1000;
const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart"] as const;

/** Shared by the tabs of the browser: working in one keeps the others open. */
const KEY = "tm.activity";

const lastActivity = (mine: number) =>
  Math.max(mine, Number(localStorage.getItem(KEY)) || 0);

/**
 * Logs out a session left alone: a security measure, not a clock-out.
 * After IDLE_MINUTES without activity it warns, then ends the session
 * WARNING_SECONDS later unless the person stays. An open clock stays open.
 */
export function IdleLogout() {
  const { expire } = useLogout();
  const expireRef = useRef(expire);
  useEffect(() => {
    expireRef.current = expire;
  });

  const last = useRef(0);
  const warning = useRef(false);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    last.current = Date.now();
    let saved = 0;
    const mark = () => {
      if (warning.current) return;
      const now = Date.now();
      last.current = now;
      if (now - saved > 5_000) {
        saved = now;
        localStorage.setItem(KEY, String(now));
      }
    };
    for (const type of ACTIVITY) {
      window.addEventListener(type, mark, { passive: true });
    }

    const timer = window.setInterval(() => {
      const idle = Date.now() - lastActivity(last.current);
      if (idle >= LIMIT_MS) {
        window.clearInterval(timer);
        void expireRef.current();
      } else if (idle >= IDLE_MS) {
        warning.current = true;
        setLeft(Math.ceil((LIMIT_MS - idle) / 1000));
      } else if (warning.current) {
        // Another tab was used meanwhile.
        warning.current = false;
        setLeft(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      for (const type of ACTIVITY) window.removeEventListener(type, mark);
    };
  }, []);

  const stay = () => {
    warning.current = false;
    last.current = Date.now();
    localStorage.setItem(KEY, String(last.current));
    setLeft(null);
  };

  return (
    <Dialog open={left !== null} onOpenChange={(open) => !open && stay()}>
      <DialogContent className="sm:max-w-md" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>Votre session va se fermer</DialogTitle>
          <DialogDescription>
            Cette page n'a pas été utilisée depuis {IDLE_MINUTES} minutes. Pour
            protéger vos données, vous serez déconnecté(e) dans{" "}
            <span className="font-semibold tabular-nums">{left} s</span>. Votre
            pointage en cours reste ouvert.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex-row justify-between sm:justify-between">
          <Button onClick={stay}>Rester connecté</Button>
          <Button variant="outline" onClick={() => void expireRef.current()}>
            Se déconnecter
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
