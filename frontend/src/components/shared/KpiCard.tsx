import type { ReactNode } from 'react';

export type KpiStatus = 'good' | 'warning' | 'critical' | 'neutral';

export interface KpiCardProps {
  label: string;
  value: number | null;
  format?: (v: number) => string;
  delta?: number | null;
  formatDelta?: (v: number) => string;
  higherIsBetter?: boolean;
  status?: KpiStatus;
  description?: string;
  icon?: ReactNode;
  isLoading?: boolean;
  error?: string | null;
}

const STATUS_LABEL: Record<KpiStatus, string> = {
  good: 'Bon',
  warning: 'À surveiller',
  critical: 'Critique',
  neutral: 'Neutre',
};

export function KpiCard({
  label,
  value,
  format = (v) => String(v),
  delta = null,
  formatDelta = (v) => v.toLocaleString('fr-FR'),
  higherIsBetter = true,
  status = 'neutral',
  description,
  icon,
  isLoading = false,
  error = null,
}: KpiCardProps) {
  const titleId = `kpi-${label.replace(/\s+/g, '-').toLowerCase()}`;

  return (
    <section
      className={`kpi-card kpi-card--${status}`}
      aria-labelledby={titleId}
      aria-busy={isLoading}
    >
      <h3 id={titleId} className="kpi-card__label">
        {icon && <span aria-hidden="true">{icon}</span>} {label}
      </h3>

      {isLoading && <p role="status">Chargement…</p>}
      {!isLoading && error && <p role="alert">{error}</p>}

      {!isLoading && !error && (
        <>
          <p className="kpi-card__value">{value === null ? 'N/A' : format(value)}</p>
          <p className="kpi-card__status">{STATUS_LABEL[status]}</p>

          {delta !== null && delta !== 0 && (
            <p className="kpi-card__delta">
              <span aria-hidden="true">{delta > 0 ? '▲' : '▼'}</span>{' '}
              {delta > 0 ? 'Hausse' : 'Baisse'} de {formatDelta(Math.abs(delta))} vs période précédente
              {(delta > 0) === higherIsBetter ? ' (favorable)' : ' (défavorable)'}
            </p>
          )}

          {description && <p className="kpi-card__desc">{description}</p>}
        </>
      )}
    </section>
  );
}
