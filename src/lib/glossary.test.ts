import { describe, expect, it } from 'vitest';
import { DEFAULT_FISCAL_CONFIG, DEFAULT_WORK_BENEFITS } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { salaryTaxEstimate } from './finance';
import { setDiscreetAmounts } from './format';
import { findWord, GLOSSARY, type WordContext, type WordId } from './glossary';
import { SEARCH_ENTRIES } from './searchIndex';

const nb = (s: string | null) => (s === null ? null : s.replace(/\s/g, ' '));
const acc = (type: AccountType, over: Partial<SavingsAccount> = {}) =>
  ({
    id: type,
    name: type,
    institution: 'B',
    type,
    totalAmount: 10000,
    ownedAmount: 10000,
    parentalCapital: 0,
    interestRate: 1.5,
    movements: [],
    ...over,
  }) as unknown as SavingsAccount;
const estimate = salaryTaxEstimate(
  { grossAnnual: 32000, extraMonthlyIncome: 0, taxRateManual: 0 },
  DEFAULT_FISCAL_CONFIG,
  DEFAULT_WORK_BENEFITS,
  2026,
);
const context = (over: Partial<WordContext> = {}): WordContext => ({
  data: {
    accounts: [acc(AccountType.LIVRET_A)],
    payslips: [],
    fiscalConfig: DEFAULT_FISCAL_CONFIG,
    config: { rfrByYear: { 2024: 20000, 2025: 21500 } } as unknown as WordContext['data']['config'],
  },
  taxEstimate: estimate,
  emergency: { target: 6000, months: 3, reached: false, missing: 1500 } as WordContext['emergency'],
  ...over,
});
const mine = (id: WordId, c = context()) => nb(findWord(id)!.mine(c));

describe('les mots de la finance', () => {
  it('chaque mot est unique, expliqué, et se trouve avec la loupe', () => {
    expect(new Set(GLOSSARY.map(w => w.id)).size).toBe(GLOSSARY.length);
    for (const w of GLOSSARY) expect(w.rule.length, w.id).toBeGreaterThan(40);
    const indexed = SEARCH_ENTRIES.flatMap(e => (e.target.kind === 'word' ? [[e.target.word, e.label]] : []));
    expect(indexed).toEqual(GLOSSARY.map(w => [w.id, w.word]));
  });

  it('sans donnée : la règle seule, jamais un chiffre vide ou faux', () => {
    const empty: WordContext = {
      data: { accounts: [], payslips: [], fiscalConfig: undefined, config: {} as WordContext['data']['config'] },
    };
    for (const w of GLOSSARY) expect(w.mine(empty) ?? '', w.id).not.toMatch(/NaN|undefined|Infinity|null/);
    for (const id of ['decote', 'tranche', 'plafond', 'precaution', 'fonds-euros', 'quinzaine'] as const)
      expect(mine(id, empty), id).toBeNull();
  });

  it('impôt : les mêmes montants que l’estimation des autres écrans', () => {
    const due = nb(Math.round(estimate.taxDue).toLocaleString('fr-FR'));
    expect(mine('decote')).toContain(`${due} €`);
    expect(mine('tranche')).toMatch(/^Votre tranche la plus haute : 11 %/);
    expect(mine('abattement')).toMatch(/^Part retirée : 10 %, avec un minimum et un maximum\./);
    expect(mine('abattement')).toContain(`${nb(Math.round(estimate.taxableIncome).toLocaleString('fr-FR'))} €`);
  });

  it('épargne : place restante, quinzaine, intérêts composés, précaution', () => {
    expect(mine('plafond')).toBe('Livret A : encore 12 950 € de place (22 950 €).');
    expect(
      mine(
        'plafond',
        context({ data: { ...context().data, accounts: [acc(AccountType.LIVRET_A, { totalAmount: 23100 })] } }),
      ),
    ).toBe('Livret A : au plafond (22 950 €).');
    // 1 000 € × 1,5 % ÷ 24 quinzaines = 0,625 €.
    expect(mine('quinzaine')).toMatch(/coûte 0,6[23] €/);
    // 1 000 € × 1,015^10 = 1 160,54 € : 161 € d'intérêts, dont 11 € sur les intérêts.
    expect(mine('interets-composes')).toMatch(/161 € d'intérêts, dont 11 €/);
    expect(mine('precaution')).toBe('Votre objectif : 3 mois de dépenses, soit 6 000 €. Il manque 1 500 €.');
  });

  it('prélèvements : les taux des Paramètres, additionnés', () => {
    expect(mine('prelevements-sociaux')).toMatch(
      /18,6 % : sur 100 € de gains d'un PEA, 18,60 €\. L'assurance vie garde 17,2 %/,
    );
    expect(mine('pfu')).toMatch(/12,8 % d'impôt \+ 18,6 % de prélèvements sociaux = 31,4 %\. .*68,60 €/);
  });

  it('montants masqués : vos chiffres disparaissent, les exemples restent lisibles', () => {
    setDiscreetAmounts(true);
    try {
      expect(mine('rfr')).toBe('Le vôtre, sur les revenus 2025 : •••• €.');
      expect(mine('pfu')).toContain('68,60 €');
    } finally {
      setDiscreetAmounts(false);
    }
  });

  it('revenu fiscal de référence : l’avis le plus récent ; net imposable : la dernière fiche', () => {
    expect(mine('rfr')).toBe('Le vôtre, sur les revenus 2025 : 21 500 €.');
    const slip = (period: string, netTaxable: number) => ({
      id: period,
      fileId: '',
      fileName: '',
      addedAt: '',
      reviewed: true,
      extracted: { period, netTaxable, netAmount: 2100 },
    });
    expect(
      mine(
        'net-imposable',
        context({ data: { ...context().data, payslips: [slip('2026-10', 2250.5), slip('2026-08', 2200)] } }),
      ),
    ).toBe("Sur votre fiche d'octobre 2026 : 2 250,50 € imposables, pour 2 100 € nets.");
  });
});
