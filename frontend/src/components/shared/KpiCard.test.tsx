import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { KpiCard } from './KpiCard';

describe('KpiCard', () => {
  it('affiche la valeur formatée', () => {
  render(<KpiCard label="Retards" value={0.082} format={() => '8,2 %'} />);
  expect(screen.getByText('8,2 %')).toBeInTheDocument();
});

  it("affiche N/A quand il n'y a pas de donnée, et pas 0", () => {
    render(<KpiCard label="Retards" value={null} />);
    expect(screen.getByText('N/A')).toBeInTheDocument();
    expect(screen.queryByText('0')).not.toBeInTheDocument();
  });

  it('exprime le statut en texte, pas seulement en couleur', () => {
    render(<KpiCard label="Heures" value={50} status="critical" />);
    expect(screen.getByText('Critique')).toBeInTheDocument();
  });

  it('signale une hausse de retards comme défavorable', () => {
    render(<KpiCard label="Retards" value={0.1} delta={0.02} higherIsBetter={false} />);
    expect(screen.getByText(/Hausse/)).toBeInTheDocument();
    expect(screen.getByText(/\(défavorable\)/)).toBeInTheDocument();
  });

  it('signale une hausse d\'heures comme favorable', () => {
    render(<KpiCard label="Heures" value={8} delta={0.5} higherIsBetter />);
    expect(screen.getByText(/\(favorable\)/)).toBeInTheDocument();
  });

  it('signale une baisse de retards comme favorable', () => {
    render(<KpiCard label="Retards" value={0.05} delta={-0.03} higherIsBetter={false} />);
    expect(screen.getByText(/Baisse/)).toBeInTheDocument();
    expect(screen.getByText(/\(favorable\)/)).toBeInTheDocument();
  });

  it("n'affiche pas de variation quand delta est nul ou absent", () => {
    const { rerender } = render(<KpiCard label="X" value={1} delta={0} />);
    expect(screen.queryByText(/période précédente/)).not.toBeInTheDocument();
    rerender(<KpiCard label="X" value={1} />);
    expect(screen.queryByText(/période précédente/)).not.toBeInTheDocument();
  });

  it('affiche un état de chargement annoncé aux lecteurs d\'écran', () => {
    render(<KpiCard label="X" value={1} isLoading />);
    expect(screen.getByRole('status')).toHaveTextContent('Chargement');
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it("affiche l'erreur avec role=alert", () => {
    render(<KpiCard label="X" value={1} error="Boom" />);
    expect(screen.getByRole('alert')).toHaveTextContent('Boom');
    expect(screen.queryByText('1')).not.toBeInTheDocument();
  });

  it('relie la section à son titre pour les lecteurs d\'écran', () => {
    render(<KpiCard label="Heures moyennes" value={7} />);
    expect(screen.getByRole('region', { name: /Heures moyennes/ })).toBeInTheDocument();
  });
});


it('utilise formatDelta pour afficher la variation', () => {
  render(<KpiCard label="X" value={1} delta={-0.03} formatDelta={() => '3,0 points'} />);
  expect(screen.getByText(/3,0 points/)).toBeInTheDocument();
});
