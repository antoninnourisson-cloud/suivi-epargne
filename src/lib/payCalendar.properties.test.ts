// Propriétés du calendrier de paie (fast-check) : quels que soient le jour de paie, le jour où
// l'on regarde, les paies déclarées et les fiches enregistrées, les mois d'épargne
// - se suivent sans trou ni chevauchement (un versement n'est compté qu'une fois) ;
// - contiennent toujours aujourd'hui, dans le dernier ;
// - portent chacun un mois différent, dans l'ordre.
// Et déclarer la paie attendue à sa date ne change aucune fenêtre.
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { formatISODay, parseISODate } from './dates';
import {
  currentSavingsMonth,
  expectedPayDate,
  expectedSavingsMonth,
  isBankDay,
  payWindows,
  savingsMonthOf,
  shiftMonth,
  usualPayDate,
  type PayCalendarData,
} from './payCalendar';

const RUNS = { numRuns: 2000 };
/** Jour 0 = 1er janvier 2026 ; jusqu'à fin 2028 (29 février 2028 compris). */
const day = (n: number) => formatISODay(new Date(2026, 0, 1 + n));
const today = fc.integer({ min: 0, max: 1095 }).map(day);
const paydayDay = fc.option(fc.integer({ min: 1, max: 31 }), { nil: undefined });
/** Paies déclarées à leur date attendue, à quelques jours près (retard, avance, week-end). */
const calendar = fc.record({
  paydayDay,
  shifts: fc.array(fc.option(fc.integer({ min: -5, max: 5 }), { nil: undefined }), { minLength: 0, maxLength: 14 }),
});
const dataOf = (c: { paydayDay?: number; shifts: (number | undefined)[] }, at: string): PayCalendarData => ({
  paydayDay: c.paydayDay,
  pays: c.shifts.flatMap((s, i) => {
    if (s === undefined) return [];
    const expected = expectedPayDate(c.paydayDay, shiftMonth(at.slice(0, 7), -i));
    const [y, m, d] = expected.split('-').map(Number);
    const receivedOn = formatISODay(new Date(y, m - 1, d + s));
    // Mois d'épargne de la paie attendue, comme le propose « J'ai reçu ma paie » (modifiable).
    return receivedOn <= at
      ? [{ id: `p${i}`, receivedOn, savingsMonth: expectedSavingsMonth(c.paydayDay, shiftMonth(at.slice(0, 7), -i)) }]
      : [];
  }),
});

describe('payWindows : calendrier de paie', () => {
  it('ni trou ni chevauchement, un mois par fenêtre, aujourd’hui dans la dernière', () => {
    fc.assert(
      fc.property(calendar, today, (c, at) => {
        const windows = payWindows(dataOf(c, at), at, 12);
        expect(windows.length).toBeGreaterThan(0);
        windows.forEach((w, i) => {
          expect(w.start < w.end).toBe(true);
          const next = windows[i + 1];
          if (next) {
            expect(w.end).toBe(next.start);
            expect(next.key).toBe(shiftMonth(w.key, 1));
          }
        });
        const last = windows[windows.length - 1];
        expect(last.start <= at && at < last.end).toBe(true);
        expect(currentSavingsMonth(dataOf(c, at), at)).toEqual(last);
      }),
      RUNS,
    );
  });

  it('la paie attendue tombe un jour ouvré, au plus 4 jours avant le jour habituel, et garde son mois d’épargne', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 31 }), today, (d, at) => {
        const month = at.slice(0, 7);
        const expected = parseISODate(expectedPayDate(d, month)),
          usual = parseISODate(usualPayDate(d, month));
        expect(isBankDay(expected)).toBe(true);
        const early = Math.round((usual.getTime() - expected.getTime()) / 86_400_000);
        expect(early >= 0 && early <= 4).toBe(true);
        expect(savingsMonthOf(formatISODay(expected), d)).toBe(expectedSavingsMonth(d, month));
      }),
      RUNS,
    );
  });

  it('déclarer chaque paie le jour attendu ne déplace aucune fenêtre', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 31 }), today, (d, at) => {
        const bounds = (data: PayCalendarData) => payWindows(data, at, 6).map(w => [w.key, w.start, w.end]);
        const exact = dataOf({ paydayDay: d, shifts: Array.from({ length: 9 }, () => 0) }, at);
        expect(bounds(exact)).toEqual(bounds({ paydayDay: d }));
      }),
      RUNS,
    );
  });
});
