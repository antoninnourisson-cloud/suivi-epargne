import { describe, expect, it } from 'vitest';
import { readLoanTable, sanitizeLoanTable, type LoanTable } from './loanTable';

/** 6 000 € à 1,2 % en 24 fois, 256,14 € assurance comprise, à partir du 5 octobre 2026. */
const table = (over: Partial<LoanTable> = {}): LoanTable => {
  let left = 600000;
  const rows = Array.from({ length: 24 }, (_, i) => {
    const interest = Math.round((left * 1.2) / 1200);
    const paid = i === 23 ? left + interest : 25314;
    left -= paid - interest;
    return {
      date: `${2026 + Math.floor((9 + i) / 12)}-${String(((9 + i) % 12) + 1).padStart(2, '0')}-05`,
      amount: (paid + 300) / 100,
      left: left / 100,
    };
  });
  return { rows, borrowed: 6000, rate: 1.2, ...over };
};
const read = (t: LoanTable, today = '2026-12-30') => {
  const r = readLoanTable(t, today);
  if (!r.ok) throw new Error(r.error);
  return r.reading;
};

describe("tableau d'amortissement lu", () => {
  it("prochain prélèvement, nombre de mensualités et capital, vus d'aujourd'hui", () => {
    expect(read(table())).toEqual({
      monthly: 256.14,
      nextOn: '2027-01-05',
      count: 21,
      capital: table().rows[2].left,
      rate: 1.2,
      warnings: [],
    });
    // Le jour du prélèvement, il est encore à venir ; avant la première échéance, le capital est la somme empruntée.
    expect(read(table(), '2027-01-05')).toMatchObject({ nextOn: '2027-01-05', count: 21 });
    expect(read(table(), '2026-09-01')).toMatchObject({ nextOn: '2026-10-05', count: 24, capital: 6000 });
  });

  it("page manquante au milieu ou à la fin : dit avant d'enregistrer", () => {
    const full = table();
    const warned = /Des échéances semblent manquer/;
    expect(read({ ...full, rows: full.rows.filter((_, i) => i !== 10) }).warnings.join()).toMatch(warned);
    expect(read({ ...full, rows: full.rows.slice(0, 12) }).warnings.join()).toMatch(warned);
  });

  it("page manquante autour d'aujourd'hui, ou toute première page : dit aussi", () => {
    const full = table();
    const warned = /vérifiez le prochain prélèvement et le nombre de mensualités/;
    // Sans décembre 2026 à mai 2027, puis sans rien avant juin 2027 : le prochain prélèvement lu serait en juin.
    for (const rows of [full.rows.filter((_, i) => i < 2 || i > 7), full.rows.slice(8)]) {
      expect(read({ ...full, rows })).toMatchObject({ nextOn: '2027-06-05', count: 16 });
      expect(read({ ...full, rows }).warnings.join()).toMatch(warned);
    }
  });

  it("mensualité qui change, ou capital qui n'explique pas la mensualité : dit, et rien d'inventé", () => {
    const full = table();
    const steps = read({ rows: full.rows.map((r, i) => (i > 12 && i < 23 ? { ...r, amount: 300 } : r)) });
    expect(steps.warnings[0].replace(/\s/g, ' ')).toBe(
      'La mensualité change en cours de route (256,14 €, puis 300 €) : Pécule compte toujours la première.',
    );
    const wrong = read({ ...full, rate: 25 });
    expect([wrong.capital, wrong.rate]).toEqual([undefined, undefined]);
    expect(wrong.warnings[0]).toMatch(/n'expliquent pas la mensualité/);
    expect(read({ rows: full.rows })).toMatchObject({ warnings: [] });
  });

  it('rien de lisible, ou tout est passé : une phrase, pas une fiche vide', () => {
    expect(readLoanTable({ rows: [] }, '2026-12-30')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/Aucune échéance lisible/),
    });
    expect(readLoanTable(table(), '2029-01-01')).toMatchObject({
      ok: false,
      error: expect.stringMatching(/sont passées/),
    });
  });

  it('réponse de Gemini : ligne sans vraie date ou sans montant écartée, doublon gardé une fois, ordre rétabli', () => {
    expect(
      sanitizeLoanTable({
        borrowed: 6000,
        rate: 1.23456,
        rows: [
          { date: '2027-02-05', amount: 256.14, left: 5000 },
          { date: '2027-01-05', amount: 256.141, left: -3 },
          { date: '2027-02-30', amount: 256.14 },
          { date: '2027-03-05', amount: '256,14' },
          { date: '2027-04-05', amount: 0 },
          null,
          'x',
          { date: '2027-02-05', amount: 256.14, left: 5001 },
        ],
      }),
    ).toEqual({
      borrowed: 6000,
      rate: 1.235,
      rows: [
        { date: '2027-01-05', amount: 256.14 },
        { date: '2027-02-05', amount: 256.14, left: 5001 },
      ],
    });
    expect(sanitizeLoanTable({ rows: 'non', rate: 45, borrowed: -1 })).toEqual({ rows: [] });
  });
});
