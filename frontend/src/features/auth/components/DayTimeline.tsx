import { describeDay } from "../day-progress";
import type { WeatherKind } from "../hooks/use-weather";

type DayTimelineProps = {
  now: Date;
  startHour: number;
  endHour: number;
  weather?: WeatherKind | null;
  /** Small version for the mobile header: no hour labels, no caption, thicker strokes. */
  compact?: boolean;
};

// Light grey cloud, opaque so it hides the sun behind it.
const CLOUD_PATH =
  "M6 22 H38 A7 7 0 0 0 38 8 A12 12 0 0 0 16 7 A9.5 9.5 0 0 0 6 22 Z";

function WeatherLayer({
  kind,
  x,
  y,
  k = 1,
}: {
  kind: WeatherKind;
  x: number;
  y: number;
  k?: number;
}) {
  if (kind === "clear") return null;
  if (kind === "fog") {
    return (
      <g
        className="stroke-brand-cloud/70"
        strokeWidth={1.5 * k}
        strokeLinecap="round"
      >
        {[0, 1, 2].map((i) => (
          <line
            key={i}
            x1={x + (-34 + i * 8) * k}
            x2={x + (30 + i * 8) * k}
            y1={y + (4 + i * 7) * k}
            y2={y + (4 + i * 7) * k}
          />
        ))}
      </g>
    );
  }
  const partly = kind === "partly";
  const scale = (partly ? 0.9 : 1.25) * k;
  const cloudX = partly ? x - 4 * k : x - 27 * k;
  const cloudY = partly ? y - 8 * k : y - 18 * k;
  return (
    <g transform={`translate(${cloudX} ${cloudY}) scale(${scale})`}>
      <path
        d={CLOUD_PATH}
        className="fill-brand-cloud stroke-brand-cloud-edge"
        strokeWidth={1.2}
        strokeLinejoin="round"
      />
      {(kind === "rain" || kind === "drizzle") && (
        <g
          className="stroke-brand-cloud"
          strokeWidth={1.2}
          strokeLinecap="round"
        >
          {[12, 22, 32].map((dx, i) => (
            <line
              key={dx}
              x1={dx}
              x2={dx - 2}
              y1={27 + (i % 2) * 2}
              y2={kind === "rain" ? 34 + (i % 2) * 2 : 30 + (i % 2) * 2}
            />
          ))}
        </g>
      )}
      {kind === "snow" &&
        [12, 22, 32].map((dx, i) => (
          <circle
            key={dx}
            cx={dx}
            cy={29 + (i % 2) * 4}
            r={1.4}
            className="fill-brand-cloud"
          />
        ))}
      {kind === "storm" && (
        <path
          d="M24 25 L19 32 H24 L21 39"
          fill="none"
          className="stroke-background/70"
          strokeWidth={1.3}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      )}
    </g>
  );
}

// Arc geometry (SVG units): the sun rises on the left, sets on the right.
const WIDTH = 400;
const CX = WIDTH / 2;
const HORIZON = 132;
const RX = 176;
const RY = 100;

function pointAt(t: number) {
  const angle = Math.PI * (1 - t);
  return { x: CX + RX * Math.cos(angle), y: HORIZON - RY * Math.sin(angle) };
}

/** The working day as the course of the sun: it rises at the start, sets at the end. */
export function DayTimeline({
  now,
  startHour,
  endHour,
  weather = null,
  compact = false,
}: DayTimelineProps) {
  const { ratio: t, caption } = describeDay(now, startHour, endHour);
  const k = compact ? 2.2 : 1;
  const sun = pointAt(t);
  const start = pointAt(0);
  const end = pointAt(1);
  const hourDots = Array.from({ length: endHour - startHour + 1 }, (_, i) => ({
    ...pointAt(i / (endHour - startHour)),
    isPast: i / (endHour - startHour) <= t,
  }));
  const middleHour = (startHour + endHour) / 2;

  return (
    <figure
      className={compact ? "w-full" : "max-w-md"}
      aria-label={`Journée de travail de ${startHour} h à ${endHour} h. ${caption}.`}
    >
      <svg
        viewBox={
          compact ? `-20 -20 ${WIDTH + 40} ${HORIZON + 30}` : `0 0 ${WIDTH} 160`
        }
        className="w-full overflow-visible"
        aria-hidden
      >
        <path
          d={`M${start.x} ${start.y} A${RX} ${RY} 0 0 1 ${end.x} ${end.y}`}
          fill="none"
          className="stroke-background/20"
          strokeWidth={1.5 * k}
          strokeDasharray={compact ? "4 12" : "2 6"}
          strokeLinecap="round"
        />
        {t > 0 && (
          <path
            d={`M${start.x} ${start.y} A${RX} ${RY} 0 0 1 ${sun.x} ${sun.y}`}
            fill="none"
            className="stroke-brand-mint/80"
            strokeWidth={1.5 * k}
            strokeLinecap="round"
          />
        )}

        {hourDots.map((dot, i) => (
          <circle
            key={i}
            cx={dot.x}
            cy={dot.y}
            r={2 * k}
            className={dot.isPast ? "fill-brand-mint/80" : "fill-background/25"}
          />
        ))}

        <line
          x1={0}
          x2={WIDTH}
          y1={HORIZON}
          y2={HORIZON}
          className="stroke-background/15"
          strokeWidth={k}
        />

        <g className="transition-transform duration-300 ease-out">
          <circle
            cx={sun.x}
            cy={sun.y}
            r={22 * k}
            className="fill-brand-gold/8"
          />
          <circle
            cx={sun.x}
            cy={sun.y}
            r={14 * k}
            className="fill-brand-gold/15"
          />
          <circle cx={sun.x} cy={sun.y} r={7 * k} className="fill-brand-gold" />
        </g>
        {weather && <WeatherLayer kind={weather} x={sun.x} y={sun.y} k={k} />}

        {!compact && (
          <>
            <text
              x={start.x}
              y={154}
              textAnchor="middle"
              className="fill-background/40 text-[10px] tabular-nums"
            >
              {startHour} h
            </text>
            <text
              x={CX}
              y={154}
              textAnchor="middle"
              className="fill-background/40 text-[10px] tabular-nums"
            >
              {Number.isInteger(middleHour) ? `${middleHour} h` : ""}
            </text>
            <text
              x={end.x}
              y={154}
              textAnchor="middle"
              className="fill-background/40 text-[10px] tabular-nums"
            >
              {endHour} h
            </text>
          </>
        )}
      </svg>

      {!compact && (
        <figcaption className="mt-3 text-center text-xs text-background/60 tabular-nums">
          {caption}
        </figcaption>
      )}
    </figure>
  );
}
