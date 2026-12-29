import {
  ARC_HORIZON,
  ARC_WIDTH,
  arcPath,
  pointAt,
} from "@/components/shared/sun-arc";

import { formatClock, type DayCourse } from "../day-course";

/** Whole hours inside the day, as positions along the arc. */
function hourMarks({ start, end }: DayCourse) {
  const marks: number[] = [];
  for (let hour = Math.ceil(start / 60) * 60; hour <= end; hour += 60) {
    marks.push((hour - start) / (end - start));
  }
  return marks;
}

/**
 * The working day as the course of the sun, the same as on the login page:
 * it rises at the planned start and sets at the planned end. The times
 * clocked in are drawn along its path.
 */
export function DayCourseCard({ course }: Readonly<{ course: DayCourse }>) {
  const sun = pointAt(course.now);
  const arrival = course.arrival === null ? null : pointAt(course.arrival);
  const hours = `de ${formatClock(course.start)} à ${formatClock(course.end)}`;

  return (
    <figure
      aria-label={`Ma journée, ${hours}${course.planned ? "" : " (horaires habituels)"}. ${course.caption}.`}
      className="w-full max-w-xs"
    >
      <svg
        viewBox={`-12 -24 ${ARC_WIDTH + 24} ${ARC_HORIZON + 50}`}
        className="w-full overflow-visible"
        aria-hidden
      >
        <path
          d={arcPath(0, 1)}
          fill="none"
          className="stroke-foreground/20"
          strokeWidth={2}
          strokeDasharray="2 7"
          strokeLinecap="round"
        />
        {hourMarks(course).map((t) => {
          const dot = pointAt(t);
          return (
            <circle
              key={t}
              cx={dot.x}
              cy={dot.y}
              r={2.5}
              className={
                t <= course.now ? "fill-primary/70" : "fill-foreground/20"
              }
            />
          );
        })}
        {course.worked.map((stretch) =>
          stretch.to > stretch.from ? (
            <path
              key={stretch.from}
              data-testid="worked"
              d={arcPath(stretch.from, stretch.to)}
              fill="none"
              className="stroke-primary"
              strokeWidth={5}
              strokeLinecap="round"
            />
          ) : null,
        )}
        <line
          x1={0}
          x2={ARC_WIDTH}
          y1={ARC_HORIZON}
          y2={ARC_HORIZON}
          className="stroke-border"
          strokeWidth={1.5}
        />
        {arrival && (
          <circle
            cx={arrival.x}
            cy={arrival.y}
            r={5}
            className="fill-card stroke-primary"
            strokeWidth={2.5}
          />
        )}
        <g className="transition-transform duration-300 ease-out motion-reduce:transition-none">
          <circle cx={sun.x} cy={sun.y} r={22} className="fill-brand-gold/15" />
          <circle cx={sun.x} cy={sun.y} r={14} className="fill-brand-gold/30" />
          <circle cx={sun.x} cy={sun.y} r={8} className="fill-brand-gold" />
        </g>
        {[0, 1].map((t) => (
          <text
            key={t}
            x={pointAt(t).x}
            y={ARC_HORIZON + 20}
            textAnchor="middle"
            className="fill-muted-foreground text-[13px] tabular-nums"
          >
            {formatClock(t === 0 ? course.start : course.end)}
          </text>
        ))}
      </svg>
      <figcaption className="mt-1 text-center text-xs text-muted-foreground tabular-nums">
        {course.caption}
      </figcaption>
    </figure>
  );
}
