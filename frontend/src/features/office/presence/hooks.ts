import { useQuery } from "@tanstack/react-query";

import { getPresenceToday } from "./api";

/** Presence changes through the day: refresh every minute while the page is open. */
const REFRESH_MS = 60_000;

export const PRESENCE_KEY = ["presence", "today"] as const;

export const usePresenceToday = () =>
  useQuery({
    queryKey: PRESENCE_KEY,
    queryFn: getPresenceToday,
    refetchInterval: REFRESH_MS,
  });
