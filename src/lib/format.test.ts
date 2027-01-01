import { afterEach, describe, it, expect } from 'vitest';
import {
  capitalize,
  dayAndTime,
  frenchDay,
  longDay,
  monthInitial,
  monthName,
  monthYear,
  shortDay,
  weekdayShort,
  shortMonthYear,
  slashDay,
  timeOf,
  DISCREET_AMOUNT,
  elideDe,
  elideDu,
  elideLe,
  formatEUR,
  formatFraction,
  formatSignedEUR,
  legalEUR,
  listFr,
  isDiscreetAmounts,
  plainEUR,
  setDiscreetAmounts,
  formatMonth,
} from './format';

// Intl insère des espaces insécables : on les normalise pour comparer.
const norm = (s: string) => s.replace(/[  ]/g, ' ');

describe('formatEUR', () => {
  it('affiche les centimes sur deux chiffres seulement quand il y en a', () => {
    expect(norm(formatEUR(13.5))).toBe('13,50 €');
    expect(norm(formatEUR(250))).toBe('250 €');
    expect(norm(formatEUR(1250.4))).toBe('1 250,40 €');
  });
  it('arrondit ou force les centimes sur demande', () => {
    expect(norm(formatEUR(1249.6, 0))).toBe('1 250 €');
    // Une somme de montants au centime peut finir par …,49999 : elle vaut 50 centimes, arrondis comme eux.
    expect(norm(formatEUR(100000.01 + 100000.03 + 0.46, 0))).toBe(norm(formatEUR(200000.5, 0)));
    expect(norm(formatEUR(200000.5, 0))).toBe('200 001 €');
    expect(norm(formatEUR(-200000.49999999997, 0))).toBe(norm(formatEUR(-200000.5, 0)));
    expect(norm(formatEUR(250, 2))).toBe('250,00 €');
  });
  it('signe explicitement les écarts', () => {
    expect(norm(formatSignedEUR(13.5))).toBe('+13,50 €');
    expect(norm(formatSignedEUR(-250))).toBe('−250 €');
    expect(formatEUR(NaN)).toBe('—');
  });
});

describe('élision (« d’octobre », « l’Assurance vie »)', () => {
  it('élide devant une voyelle, accentuée ou en capitale', () => {
    expect(
      ['avril', 'août', 'octobre', 'Assurance vie', 'Épargne salariale', 'œuvre', 'LDDS', 'Ouragan'].map(elideDe),
    ).toEqual([
      "d'avril",
      "d'août",
      "d'octobre",
      "d'Assurance vie",
      "d'Épargne salariale",
      "d'œuvre",
      'de LDDS',
      "d'Ouragan",
    ]);
    expect(elideLe('Assurance vie')).toBe("l'Assurance vie");
    expect(elideDu('Assurance vie')).toBe("de l'Assurance vie");
  });
  it('garde « de », « le », « du » devant une consonne, un h ou un y', () => {
    expect(['septembre', 'mai', 'Livret A', 'Hello bank', 'Yomoni', 'janvier 2027'].map(elideDe)).toEqual([
      'de septembre',
      'de mai',
      'de Livret A',
      'de Hello bank',
      'de Yomoni',
      'de janvier 2027',
    ]);
    expect(elideLe('Livret A')).toBe('le Livret A');
    expect(elideDu('PEA')).toBe('du PEA');
  });
});

describe('taux et listes', () => {
  it('fraction en pourcentage, au dixième', () => {
    expect([0.186, 0.128, 0.3, 0.075, 0, 0.314].map(f => norm(formatFraction(f)))).toEqual([
      '18,6 %',
      '12,8 %',
      '30 %',
      '7,5 %',
      '0 %',
      '31,4 %',
    ]);
  });
  it('liste en français', () => {
    expect([[], ['PEA'], ['PEA', 'CTO'], ['PEA', 'CTO', 'PEL']].map(l => listFr(l))).toEqual([
      '',
      'PEA',
      'PEA et CTO',
      'PEA, CTO et PEL',
    ]);
  });
});

describe('mode discret', () => {
  it('un montant fixé par la loi reste lisible', () => {
    setDiscreetAmounts(true);
    expect(legalEUR(4600)).toMatch(/^4\s600\s€$/);
    expect(formatEUR(4600)).toBe(DISCREET_AMOUNT);
    expect(isDiscreetAmounts()).toBe(true);
  });
  afterEach(() => {
    setDiscreetAmounts(false);
  });
  it('masque tous les montants formatés, signe compris, et revient aux chiffres une fois coupé', () => {
    setDiscreetAmounts(true);
    expect(isDiscreetAmounts()).toBe(true);
    expect(formatEUR(1250.4)).toBe(DISCREET_AMOUNT);
    expect(formatEUR(13.5, 2)).toBe(DISCREET_AMOUNT);
    expect(formatEUR(1249.6, 0)).toBe(DISCREET_AMOUNT);
    expect(formatSignedEUR(-250)).toBe(`−${DISCREET_AMOUNT}`);
    expect(plainEUR(1250)).toBe(DISCREET_AMOUNT);
    // Valeur illisible : toujours le tiret, rien à cacher.
    expect(formatEUR(NaN)).toBe('—');
    setDiscreetAmounts(false);
    expect(norm(formatEUR(250))).toBe('250 €');
    expect(norm(plainEUR(1250))).toBe('1 250 €');
  });
});

describe('formatMonth', () => {
  it('nom du mois, avec l’année sur demande ; valeur illisible rendue telle quelle', () => {
    expect(formatMonth('2026-11')).toBe('novembre');
    expect(formatMonth('2027-01', true)).toBe('janvier 2027');
    expect(formatMonth('bientôt')).toBe('bientôt');
  });
});

describe('dates : une seule écriture dans toute l’app', () => {
  const DAYS = ['2026-12-31', '2027-01-01', '2028-02-29', '2026-10-04'];
  it('au 1er du mois, au changement d’année, un 29 février', () => {
    expect(DAYS.map(d => slashDay(d))).toEqual(['31/12/2026', '01/01/2027', '29/02/2028', '04/10/2026']);
    expect(DAYS.map(d => frenchDay(d))).toEqual(['31 décembre', '1er janvier', '29 février', '4 octobre']);
    expect(DAYS.map(d => longDay(d))).toEqual([
      '31 décembre 2026',
      '1er janvier 2027',
      '29 février 2028',
      '4 octobre 2026',
    ]);
    expect(DAYS.map(d => weekdayShort(d))).toEqual(['jeu. 31 déc.', 'ven. 1er janv.', 'mar. 29 févr.', 'dim. 4 oct.']);
    expect(DAYS.map(d => shortDay(d))).toEqual(['31 déc.', '1er janv.', '29 févr.', '4 oct.']);
    expect(shortDay('2027-01-01', true)).toBe('1er janv. 2027');
    expect(frenchDay('2026-10-04', true)).toBe('dimanche 4 octobre');
  });
  it('mois seul, long ou étroit', () => {
    expect(monthYear('2027-01')).toBe('janvier 2027');
    expect(shortMonthYear('2026-10-15')).toBe('oct. 26');
    expect(monthInitial('2026-08')).toBe('A');
    expect([0, 7, 11].map(monthName)).toEqual(['janvier', 'août', 'décembre']);
    expect(capitalize(monthYear('2026-08'))).toBe('Août 2026');
  });
  it("un instant s'écrit à l'heure de l'appareil, même juste après minuit", () => {
    const at = new Date(2027, 0, 1, 0, 5);
    expect(longDay(at.toISOString())).toBe('1er janvier 2027');
    expect(timeOf(at)).toBe('00:05');
    expect(dayAndTime(at)).toBe('1er janvier à 00:05');
    expect(dayAndTime(at.toISOString(), true)).toBe('vendredi 1er janvier à 00:05');
  });
  it('une date illisible se dit, sans mettre l’écran en panne', () => {
    for (const write of [
      slashDay,
      frenchDay,
      longDay,
      shortDay,
      timeOf,
      dayAndTime,
      monthYear,
      shortMonthYear,
      monthInitial,
    ])
      expect(write('n’importe quoi')).toBe('date inconnue');
  });
});
