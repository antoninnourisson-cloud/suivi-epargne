import { describe, it, expect } from 'vitest';
import { daysBetween, parseISODate, formatISODay, localMonthKey, monthsEarlier, parisDayOf, utcDayKey } from './dates';

describe('parseISODate', () => {
  it("parse 'YYYY-MM-DD' en date locale à minuit (pas de décalage de fuseau)", () => {
    const d = parseISODate('2026-08-31');
    expect(d.getFullYear()).toBe(2026);
    expect(d.getMonth()).toBe(7); // août
    expect(d.getDate()).toBe(31);
    expect(d.getHours()).toBe(0);
  });
});

describe('daysBetween', () => {
  it('compte 1 jour entre le 31/08 et le 01/09 (bascule de mois)', () => {
    expect(daysBetween(parseISODate('2026-08-31'), parseISODate('2026-09-01'))).toBe(1);
  });

  it('compte 2 jours entre le 31/08 et le 02/09', () => {
    expect(daysBetween(parseISODate('2026-08-31'), parseISODate('2026-09-02'))).toBe(2);
  });

  it('ignore l’heure de la journée', () => {
    const from = new Date(2026, 7, 31, 23, 59);
    const to = new Date(2026, 8, 1, 0, 1);
    expect(daysBetween(from, to)).toBe(1);
  });

  it('traverse un changement d’heure sans perdre de jour', () => {
    // Passage à l'heure d'hiver en France : nuit du 24 au 25 octobre 2026.
    expect(daysBetween(parseISODate('2026-10-24'), parseISODate('2026-10-26'))).toBe(2);
  });
});

describe('formatISODay', () => {
  it('formate en jour LOCAL, pas UTC', () => {
    // 00h30 heure locale : toISOString() aurait donne LA VEILLE dans un fuseau positif.
    const d = new Date(2026, 7, 31, 0, 30);
    expect(formatISODay(d)).toBe('2026-08-31');
  });
  it('zero-pad mois et jour', () => {
    expect(formatISODay(new Date(2026, 0, 5))).toBe('2026-01-05');
  });
  it('est l inverse de parseISODate', () => {
    expect(formatISODay(parseISODate('2025-10-26'))).toBe('2025-10-26');
  });
});

describe('monthsEarlier', () => {
  it('le même jour, quelques mois plus tôt ; une fin de mois donne une fin de mois', () => {
    const at = (iso: string, n: number) => formatISODay(monthsEarlier(parseISODate(iso), n));
    expect(at('2026-10-20', 3)).toBe('2026-07-20');
    expect(at('2027-01-15', 3)).toBe('2026-10-15');
    expect(at('2026-05-31', 3)).toBe('2026-02-28');
    expect(at('2028-05-31', 3)).toBe('2028-02-29');
    expect(at('2028-02-29', 12)).toBe('2027-02-28');
    expect(at('2027-02-28', 12)).toBe('2026-02-28');
    expect(at('2026-04-30', 3)).toBe('2026-01-31');
    expect(at('2026-05-30', 3)).toBe('2026-02-28');
    expect(at('2026-03-29', 0)).toBe('2026-03-29');
  });
});

describe('localMonthKey', () => {
  it("donne 'YYYY-MM' en heure locale, avec un zéro devant les mois courts", () => {
    expect(localMonthKey(new Date(2026, 0, 1, 0, 30))).toBe('2026-01');
    expect(localMonthKey(new Date(2026, 10, 30, 23, 59))).toBe('2026-11');
  });
});

describe('jour civil d’un instant technique', () => {
  it('à Paris, jamais en temps universel : minuit passé, hiver comme été', () => {
    expect(parisDayOf('2026-12-31T23:30:00.000Z')).toBe('2027-01-01');
    expect(parisDayOf('2026-07-26T22:30:00.000Z')).toBe('2026-07-27');
    expect(parisDayOf('2026-07-26T21:59:59.999Z')).toBe('2026-07-26');
    // Changements d'heure : 29 mars et 25 octobre 2026.
    expect([
      parisDayOf('2026-03-28T23:00:00Z'),
      parisDayOf('2026-10-24T22:00:00Z'),
      parisDayOf('2026-10-25T22:59:00Z'),
    ]).toEqual(['2026-03-29', '2026-10-25', '2026-10-25']);
    expect(parisDayOf('2028-02-29')).toBe('2028-02-29');
    expect([parisDayOf('hier'), parisDayOf('')]).toEqual([undefined, undefined]);
  });
  it('clé technique : jour universel', () => {
    expect(utcDayKey(new Date('2026-12-31T23:30:00.000Z'))).toBe('2026-12-31');
  });
});
