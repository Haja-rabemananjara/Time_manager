import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import GlobalReportPage from './GlobalReportPage';
import { useGlobalReport } from './useGlobalReport';

vi.mock('./useGlobalReport', () => ({ useGlobalReport: vi.fn() }));
const mockedHook = vi.mocked(useGlobalReport);

const REPORT = {
  period: { from: '2026-09-22', to: '2026-10-22' },
  avgDailyHours: 7.7,
  avgWeeklyHours: 41.5,
  lateRate: 0.082,
  previous: { lateRate: 0.11 },
};

describe('GlobalReportPage', () => {
  beforeEach(() => {
    mockedHook.mockReset();
    mockedHook.mockReturnValue({ data: REPORT, isLoading: false, error: null });
  });

  it('affiche une carte par KPI configuré, avec les valeurs formatées', () => {
    render(<GlobalReportPage />);
    expect(screen.getByRole('region', { name: /Heures moyennes \/ jour/ })).toBeInTheDocument();
    expect(screen.getByText('7h42')).toBeInTheDocument();
    expect(screen.getByText('41h30')).toBeInTheDocument();
    expect(screen.getByText('8,2 %')).toBeInTheDocument();
  });

  it('affiche la variation du taux de retards en points et la juge favorable', () => {
    render(<GlobalReportPage />);
    expect(screen.getByText(/2,8 points/)).toBeInTheDocument();
    expect(screen.getByText(/\(favorable\)/)).toBeInTheDocument();
  });

  it('affiche une alerte et désactive la requête si la période est inversée', () => {
    render(<GlobalReportPage />);
    fireEvent.change(screen.getByLabelText('Du'), { target: { value: '2099-01-01' } });

    expect(screen.getByRole('alert')).toHaveTextContent(/date de début/);
    expect(mockedHook).toHaveBeenLastCalledWith('2099-01-01', expect.any(String), false);
  });

  it("transmet l'erreur du hook à chaque carte", () => {
    mockedHook.mockReturnValue({ data: null, isLoading: false, error: 'Accès réservé aux managers.' });
    render(<GlobalReportPage />);
    expect(screen.getAllByRole('alert')).toHaveLength(3);
  });

  it('affiche N/A et non 0 quand il n’y a pas de données', () => {
    mockedHook.mockReturnValue({ data: null, isLoading: false, error: null });
    render(<GlobalReportPage />);
    expect(screen.getAllByText('N/A')).toHaveLength(3);
  });
});