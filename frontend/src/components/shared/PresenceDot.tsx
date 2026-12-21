import { cn } from "@/lib/utils";
import { usePresence, type PresenceStatus } from "@/lib/presence";

const COLOURS: Record<PresenceStatus, string> = {
  office: "bg-success",
  remote: "bg-info",
  absent: "bg-muted-foreground",
  idle: "bg-muted-foreground",
  forgotten: "bg-danger",
  missing: "bg-danger",
};

type PresenceDotProps = {
  userId: string | undefined;
  className?: string;
};

/**
 * Teams-like dot at the bottom right of a profile picture, whose parent
 * must be `relative`. The colour comes with its meaning on hover, so it is
 * never the only way to tell; nothing shows until the presence is known.
 */
export function PresenceDot({ userId, className }: PresenceDotProps) {
  const presence = usePresence(userId);
  if (!presence) return null;
  const text = presence.detail ?? presence.label;
  return (
    <span
      data-presence={presence.status}
      title={text}
      aria-label={`Présence : ${text}`}
      role="img"
      className={cn(
        "absolute -right-0.5 -bottom-0.5 size-3 rounded-full ring-2 ring-card",
        COLOURS[presence.status],
        className,
      )}
    />
  );
}
