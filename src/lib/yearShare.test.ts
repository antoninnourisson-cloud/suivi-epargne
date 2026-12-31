import { describe, expect, it, vi } from 'vitest';
import { drawYearCard, shareLines, wrapText } from './yearShare';

const facts = {
  good: 9,
  counted: 11,
  bestStreak: 6,
  bestMonth: 10,
  rate: 24,
  milestones: ['good-month-1', 'streak-3', 'savings-10000', 'savings-25000', 'emergency-3'],
};

describe('image de l’année à partager', () => {
  it('aucun montant, le taux décoché au départ, un seul palier quel que soit leur nombre', () => {
    const lines = shareLines({ facts });
    expect(lines.map(l => [l.id, l.big, l.on])).toEqual([
      ['good', '9 bons mois', true],
      ['streak', "6 d'affilée", true],
      ['best', 'Novembre', true],
      ['milestones', '3 jalons', true],
      ['rate', '24 %', false],
    ]);
    expect(lines.find(l => l.id === 'milestones')?.small).toBe(
      "mon premier bon mois · 3 bons mois d'affilée · un nouveau palier d'épargne",
    );
    expect(JSON.stringify(lines)).not.toMatch(/€|000/);
  });
  it('rien à raconter : aucune ligne', () => {
    expect(shareLines({})).toEqual([]);
    expect(shareLines({ facts: { counted: 0 } })).toEqual([]);
    expect(shareLines({ facts: { good: 1, counted: 1, bestStreak: 1 } }).map(l => l.big)).toEqual(['1 bon mois']);
  });
  it('un texte long tient sur deux lignes', () => {
    const measure = (s: string) => s.length;
    expect(wrapText('un deux trois', 20, measure)).toEqual(['un deux trois']);
    expect(wrapText('un deux trois quatre', 9, measure)).toEqual(['un deux', 'trois…']);
    expect(wrapText('un deux trois', 8, measure)).toEqual(['un deux', 'trois']);
  });
  it('dessine chaque ligne cochée, et le dit quand l’appareil ne sait pas dessiner', () => {
    vi.stubGlobal('Path2D', class {});
    const fillText = vi.fn();
    const g = new Proxy(
      { fillText, measureText: (s: string) => ({ width: s.length * 18 }) } as Record<string, unknown>,
      { get: (t, k: string) => t[k] ?? vi.fn(), set: () => true },
    );
    const canvas = { width: 0, height: 0, getContext: () => g } as unknown as HTMLCanvasElement;
    expect(
      drawYearCard(
        canvas,
        2026,
        false,
        shareLines({ facts }).filter(l => l.on),
      ),
    ).toBe(true);
    const texts = fillText.mock.calls.map(c => c[0]);
    expect(texts).toEqual(expect.arrayContaining(['Mon année, à ce jour', '2026', '9 bons mois', 'Novembre']));
    expect(texts).not.toContain('24 %');
    expect([canvas.width, canvas.height]).toEqual([1080, 1350]);
    expect(drawYearCard({ getContext: () => null } as unknown as HTMLCanvasElement, 2026, true, [])).toBe(false);
    vi.unstubAllGlobals();
  });
});
