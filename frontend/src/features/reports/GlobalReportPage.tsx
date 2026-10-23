import { useState } from 'react';
import { KpiCard } from '../../components/shared/KpiCard';
import { KPI_DEFS } from './KpiConfig';
import { useGlobalReport } from './useGlobalReport';

/** Date locale au format YYYY-MM-DD (toISOString donnerait la date UTC). */
const localIso = (d: Date) => d.toLocaleDateString('sv-SE');
const daysAgo = (n: number) => new Date(Date.now() - n * 86_400_000);

export default function GlobalReportPage() {
  const today = localIso(new Date());
  const [from, setFrom] = useState(localIso(daysAgo(30)));
  const [to, setTo] = useState(today);
  const invalid = from > to;

  const { data, isLoading, error } = useGlobalReport(from, to, !invalid);

  return (
    <main>
      <h1>Rapport global</h1>

      <form aria-label="Période du rapport" onSubmit={(e) => e.preventDefault()}>
        <label htmlFor="report-from">Du</label>
        <input
          id="report-from"
          type="date"
          value={from}
          max={to}
          onChange={(e) => setFrom(e.target.value)}
        />
        <label htmlFor="report-to">Au</label>
        <input
          id="report-to"
          type="date"
          value={to}
          min={from}
          max={today}
          onChange={(e) => setTo(e.target.value)}
        />
        {invalid && <p role="alert">La date de début doit précéder la date de fin.</p>}
      </form>

      <div className="kpi-grid">
        {KPI_DEFS.map((def) => {
          const value = data?.[def.id] ?? null;
          const prev = data?.previous?.[def.id];
          return (
            <KpiCard
              key={def.id}
              label={def.label}
              description={def.description}
              value={value}
              format={def.format}
              formatDelta={def.formatDelta}
              higherIsBetter={def.higherIsBetter}
              status={value === null ? 'neutral' : def.status(value)}
              delta={value !== null && prev != null ? value - prev : null}
              isLoading={isLoading}
              error={error}
            />
          );
        })}
      </div>
    </main>
  );
}