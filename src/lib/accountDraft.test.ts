// Règles de la fiche d'un compte : type, plafond, versements, contrôle de la saisie, compte à enregistrer.
import { describe, expect, it } from 'vitest';
import { AccountType } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { makeAccount } from '../test/factories';
import {
  accountToSave,
  accountTypeTraits,
  depositsChangeOf,
  hasUnreadableInput,
  heldAbroadOf,
  initialCeiling,
  initialInterestRate,
  isAbroadToCheck,
  isCeilingAboveLaw,
  isOwnedNegative,
  latentGain,
  observedPerformanceText,
  oddBalanceQuestion,
  presetReplacesName,
  previousServedRateOf,
  whySaveDisabled,
  withTag,
  type AccountDraftValues,
} from './accountDraft';

const nb = (s: string) => s.replace(/\s/g, ' ');

const draft = (over: Partial<AccountDraftValues> = {}): AccountDraftValues => ({
  type: AccountType.LIVRET_A,
  name: '  Mon   livret ',
  institution: ' Ma  banque ',
  totalAmount: 1000,
  ownedAmount: 700,
  parentalCapital: 300,
  interestRate: null,
  openingDate: '',
  contractEndDate: '2027-01-01',
  ceiling: null,
  tags: [],
  rateEffectiveDate: '',
  euroFundPct: 50,
  managementFee: 1,
  totalDeposits: 900,
  heldAbroad: undefined,
  blocked: true,
  ...over,
});
const save = (d: AccountDraftValues, initial?: Parameters<typeof accountToSave>[1]) =>
  accountToSave(d, initial, DEFAULT_FISCAL_CONFIG, { today: '2026-12-31', newId: () => 'neuf' });

describe('type de compte', () => {
  it('dit ce que la fiche montre', () => {
    expect(accountTypeTraits(AccountType.LIVRET_A)).toMatchObject({
      market: false,
      servedRate: true,
      showFee: false,
      showDeposits: false,
      toRecover: false,
      isTaxable: false,
    });
    expect(accountTypeTraits(AccountType.PEA)).toMatchObject({
      servedRate: false,
      assumedRateField: true,
      showFee: true,
      isTaxable: true,
    });
    expect(accountTypeTraits(AccountType.ASSURANCE_VIE)).toMatchObject({ market: true, servedRate: true });
    expect(accountTypeTraits(AccountType.A_RECUPERER).toRecover).toBe(true);
  });
});

describe('taux et plafond de départ', () => {
  it('un 0 % de placement veut dire « pas de taux », un 0 % de livret reste', () => {
    expect(initialInterestRate(undefined)).toBeNull();
    expect(initialInterestRate(makeAccount({ type: AccountType.PEA, interestRate: 0 }))).toBeNull();
    expect(initialInterestRate(makeAccount({ type: AccountType.LIVRET_A, interestRate: 0 }))).toBe(0);
    expect(previousServedRateOf(makeAccount({ type: AccountType.LIVRET_A, interestRate: 2 }))).toBe(2);
    expect(previousServedRateOf(makeAccount({ type: AccountType.PEA, interestRate: 5 }))).toBeUndefined();
    expect(previousServedRateOf(undefined)).toBeUndefined();
  });

  it('plafond personnel seulement, refusé au-dessus de la loi', () => {
    const cfg = DEFAULT_FISCAL_CONFIG;
    expect(initialCeiling(undefined, cfg)).toBeNull();
    expect(initialCeiling(makeAccount({ type: AccountType.LIVRET_A, ceiling: 5000 }), cfg)).toBe(5000);
    const legal = cfg.ceilings.livretA;
    expect(isCeilingAboveLaw(AccountType.LIVRET_A, legal, cfg)).toBe(false);
    expect(isCeilingAboveLaw(AccountType.LIVRET_A, legal + 0.01, cfg)).toBe(true);
    expect(isCeilingAboveLaw(AccountType.LIVRET_A, null, cfg)).toBe(false);
    expect(isCeilingAboveLaw(AccountType.COMPTE_COURANT, 1e7, cfg)).toBe(false);
  });
});

describe('versements cumulés', () => {
  const initial = makeAccount({ type: AccountType.PEA, totalAmount: 1200, ownedAmount: 1200, totalDeposits: 1000 });
  const base = { initial, showDeposits: true, unreadable: false, totalDeposits: 1100, ownedAmount: 1350 };

  it('écart, argent versé et variation du placement', () => {
    expect(depositsChangeOf(base)).toEqual({ depositsMoved: 100, cash: 100, valueMove: 50, valueMoveSize: 50 });
    expect(depositsChangeOf({ ...base, ownedAmount: 1300 }).valueMove).toBe(0);
    expect(depositsChangeOf({ ...base, ownedAmount: 1250 })).toMatchObject({ valueMove: -50, valueMoveSize: 50 });
  });

  it('rien sans changement, sans compte d’origine ou saisie illisible', () => {
    const none = { depositsMoved: 0, cash: 0, valueMove: 0, valueMoveSize: 0 };
    expect(depositsChangeOf({ ...base, totalDeposits: 1000 })).toEqual(none);
    expect(depositsChangeOf({ ...base, totalDeposits: null })).toEqual(none);
    expect(depositsChangeOf({ ...base, initial: undefined })).toEqual(none);
    expect(depositsChangeOf({ ...base, unreadable: true })).toEqual(none);
    expect(depositsChangeOf({ ...base, showDeposits: false })).toEqual(none);
  });

  it('plus-value latente, négative comprise', () => {
    expect(latentGain(1200, 1000)).toBe(200);
    expect(latentGain(800, 1000)).toBe(-200);
  });
});

describe('étranger', () => {
  it('« oui » proposé pour une nouvelle crypto seulement, la réponse l’emporte', () => {
    expect(heldAbroadOf(undefined, undefined, AccountType.CRYPTO)).toBe(true);
    expect(heldAbroadOf(false, undefined, AccountType.CRYPTO)).toBe(false);
    expect(heldAbroadOf(undefined, makeAccount(), AccountType.CRYPTO)).toBeUndefined();
    expect(heldAbroadOf(undefined, undefined, AccountType.PEA)).toBeUndefined();
  });

  it('à vérifier seulement sans réponse', () => {
    const revolut = { type: AccountType.COMPTE_COURANT, institution: 'Revolut', name: '' };
    expect(isAbroadToCheck(undefined, revolut)).toBe(true);
    expect(isAbroadToCheck(false, revolut)).toBe(false);
    expect(isAbroadToCheck(undefined, { ...revolut, institution: 'Banque' })).toBe(false);
  });
});

describe('contrôle de la saisie', () => {
  const nothing = { rate: undefined, fee: undefined, euroFund: undefined, deposits: undefined, fields: {} };

  it('un champ illisible compte seulement s’il est affiché', () => {
    expect(hasUnreadableInput({ ...nothing, type: AccountType.LIVRET_A })).toBe(false);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.LIVRET_A, rate: 'x' })).toBe(true);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.LIVRET_A, fee: 'x', deposits: 'x' })).toBe(false);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.PEA, fee: 'x' })).toBe(true);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.PEA, euroFund: 'x' })).toBe(false);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.ASSURANCE_VIE, euroFund: 'x' })).toBe(true);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.A_RECUPERER, rate: 'x' })).toBe(false);
    expect(hasUnreadableInput({ ...nothing, type: AccountType.A_RECUPERER, fields: { total: true } })).toBe(true);
  });

  it('dit la première raison qui bloque l’enregistrement', () => {
    const ok = { hasUnreadable: false, ceilingAboveLaw: false, openingAhead: false, ownedNegative: false };
    expect(whySaveDisabled(ok)).toBeNull();
    expect(whySaveDisabled({ ...ok, ceilingAboveLaw: true, openingAhead: true })).toMatch(/montant/);
    expect(whySaveDisabled({ ...ok, openingAhead: true, ownedNegative: true })).toMatch(/date/);
    expect(whySaveDisabled({ ...ok, ownedNegative: true })).toMatch(/négative/);
    expect(isOwnedNegative(0)).toBe(false);
    expect(isOwnedNegative(-0.01)).toBe(true);
  });

  it('demande confirmation d’un solde très différent, seulement s’il a été touché', () => {
    const initial = makeAccount({ name: 'Livret', ownedAmount: 5000 });
    const input = {
      initial,
      touched: new Set(['owned'] as const),
      type: AccountType.LIVRET_A,
      name: '',
      ownedAmount: 50,
      parentalCapital: 10,
    };
    expect(nb(oddBalanceQuestion(input)?.message ?? '')).toMatch(/Livret, votre part : 50.*Il y avait 5 000/);
    expect(oddBalanceQuestion({ ...input, touched: new Set() })).toBeNull();
    expect(oddBalanceQuestion({ ...input, initial: undefined })).toBeNull();
    expect(oddBalanceQuestion({ ...input, ownedAmount: 5100 })).toBeNull();
  });

  it('nom de raccourci et étiquettes', () => {
    expect(presetReplacesName('  ')).toBe(true);
    expect(presetReplacesName('LDDS')).toBe(true);
    expect(presetReplacesName('Vacances')).toBe(false);
    expect(withTag(['a'], ' b ')).toEqual(['a', 'b']);
    expect(withTag(['a'], 'a')).toBeNull();
    expect(withTag([], '  ')).toBeNull();
  });
});

describe('compte à enregistrer', () => {
  it('nettoie les textes et retire les champs étrangers au type', () => {
    const { account, effectiveDate } = save(draft());
    expect(effectiveDate).toBe('2026-12-31');
    expect(account).toMatchObject({
      id: 'neuf',
      name: 'Mon livret',
      institution: 'Ma banque',
      ownedAmount: 700,
      parentalCapital: 300,
      interestRate: 0,
      movements: [],
      isTaxable: false,
    });
    for (const key of ['contractEndDate', 'euroFundPct', 'managementFee', 'totalDeposits', 'blocked', 'tags'] as const)
      expect(account[key]).toBeUndefined();
  });

  it('garde les champs du type, et le nom par défaut si vide', () => {
    const pea = save(draft({ type: AccountType.PEA, name: ' ', institution: 'B', tags: ['x'] })).account;
    expect(pea).toMatchObject({ name: 'PEA - B', managementFee: 1, totalDeposits: 900, tags: ['x'] });
    expect(pea.interestRate).toBeUndefined();
    expect(save(draft({ type: AccountType.AUTRE })).account.blocked).toBe(true);
    expect(save(draft({ type: AccountType.A_RECUPERER })).account.contractEndDate).toBe('2027-01-01');
  });

  it('un taux servi changé est historisé à la date choisie', () => {
    const initial = makeAccount({ id: 'a', type: AccountType.LIVRET_A, interestRate: 2 });
    const { account, effectiveDate } = save(draft({ interestRate: 1.5, rateEffectiveDate: '2027-02-01' }), initial);
    expect(effectiveDate).toBe('2027-02-01');
    expect(account.id).toBe('a');
    expect(account.rateHistory?.map(r => r.date)).toContain('2027-02-01');
    expect(save(draft({ interestRate: 2 }), initial).account.rateHistory).toBeUndefined();
  });
});

describe('performance observée', () => {
  it('annualisée, sinon sur la période, sinon rien', () => {
    const since = '2025-01-01';
    expect(nb(observedPerformanceText({ annualized: 0.0512, periodReturn: 0.1, since }) ?? '')).toMatch(
      /5,1 % par an depuis le/,
    );
    expect(observedPerformanceText({ annualized: null, periodReturn: 0, since })).toMatch(/pas encore annualisée/);
    expect(observedPerformanceText({ annualized: null, periodReturn: null, since })).toBeNull();
    expect(observedPerformanceText(null)).toBeNull();
  });
});
