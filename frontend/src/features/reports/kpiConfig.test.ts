import { describe, expect, it } from 'vitest';
import { KPI_DEFS, formatHours, formatPercent } from './KpiConfig';

const def = (id: string) => KPI_DEFS.find((d) => d.id === id)!;

describe('formatHours', () => {
  it('convertit des heures décimales en h et minutes', () => {
    expect(formatHours(7.7)).toBe('7h42');
    expect(formatHours(8)).toBe('8h00');
    expect(formatHours(0)).toBe('0h00');
  });

  it('ne produit jamais 60 minutes', () => {
    expect(formatHours(7.999)).toBe('8h00');
  });
});

describe('formatPercent', () => {
  it('arrondit explicitement et utilise la virgule', () => {
    expect(formatPercent(0.082)).toBe('8,2 %');
    expect(formatPercent(0)).toBe('0,0 %');
    expect(formatPercent(1)).toBe('100,0 %');
  });
});

describe('seuils de statut', () => {
  it('heures hebdo : bon, à surveiller, critique', () => {
    const s = def('avgWeeklyHours').status;
    expect(s(35)).toBe('good');
    expect(s(40)).toBe('good'); // la limite elle-même reste "bon"
    expect(s(41)).toBe('warning');
    expect(s(48)).toBe('warning');
    expect(s(48.5)).toBe('critical');
  });

  it('taux de retards : bon, à surveiller, critique', () => {
    const s = def('lateRate').status;
    expect(s(0.02)).toBe('good');
    expect(s(0.1)).toBe('warning');
    expect(s(0.2)).toBe('critical');
  });

  it('chaque KPI a un id unique', () => {
    const ids = KPI_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});