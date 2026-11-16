import { cn } from "@/lib/utils";

type LiquidOrbProps = {
  /** Size and position, e.g. "size-72 -right-20 top-10". */
  className?: string;
  /** "liquid": glossy green sphere like the logo. "glass": frosted bubble. */
  variant?: "liquid" | "glass";
  /** Adds a slow drift. Turned off when the user prefers reduced motion. */
  drift?: boolean;
};

/**
 * Decorative sphere echoing the liquid green PrimeBank logo.
 * Purely visual: hidden from screen readers, never catches clicks.
 */
export function LiquidOrb({
  className,
  variant = "liquid",
  drift = false,
}: LiquidOrbProps) {
  return (
    <span
      aria-hidden
      className={cn(
        "pointer-events-none absolute rounded-full",
        variant === "liquid" ? "orb-liquid" : "orb-glass",
        drift && "motion-safe:animate-[orb-drift_18s_ease-in-out_infinite]",
        className,
      )}
    />
  );
}
