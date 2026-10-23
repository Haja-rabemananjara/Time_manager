import type { GlobalReport } from './types';

const USE_MOCK = import.meta.env.VITE_USE_MOCK_REPORTS === 'true';

/** Données simulées, au format exact de GlobalReport. À supprimer quand le backend existe. */
function mockReport(from: string, to: string): GlobalReport {
  return {
    period: { from, to },
    avgDailyHours: 7.7,
    avgWeeklyHours: 41.5,
    lateRate: 0.082,
    previous: { avgDailyHours: 7.5, avgWeeklyHours: 39, lateRate: 0.11 },
  };
}

export async function fetchGlobalReport(
  from: string,
  to: string,
  signal: AbortSignal,
): Promise<GlobalReport> {
  if (USE_MOCK) {
    await new Promise((r) => setTimeout(r, 400));
    return mockReport(from, to);
  }

  const params = new URLSearchParams({ from, to });
  const res = await fetch(`/api/v1/reports/global?${params}`, {
    signal,
    headers: {
      // TODO : remplacer par ton mécanisme existant (client API / token)
      Authorization: `Bearer ${localStorage.getItem('access_token') ?? ''}`,
    },
  });

  if (res.status === 401) throw new Error('Session expirée, reconnecte-toi.');
  if (res.status === 403) throw new Error('Accès réservé aux managers.');
  if (!res.ok) throw new Error('Impossible de charger le rapport.');
  return (await res.json()) as GlobalReport;
}