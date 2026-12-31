// « Argent à récupérer » : dans le patrimoine, jamais dans l'argent disponible ni dans l'épargne.
import { describe, it, expect } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { AccountType, type SavingsAccount } from '../types';
import { buildAgenda } from './agenda';
import { depositsDue } from './deposits';
import { accountAvailabilityStatus, computeMonthSavedAmount, computeRecentSavingsRate } from './finance';
import { findStaleBalances } from './freshness';
import { prepareProjection } from './projectionEngine';
import { emptyData, migrate } from './schema';

const caution = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'c',
  name: 'Caution appartement',
  type: AccountType.A_RECUPERER,
  institution: 'Agence',
  totalAmount: 600,
  ownedAmount: 600,
  parentalCapital: 0,
  contractEndDate: '2027-01-15',
  movements: [{ id: 'm', date: '2026-12-10', amount: 600, label: 'Caution', type: 'IN' }],
  ...over,
});
const now = new Date(2026, 11, 24, 12);

describe('Argent à récupérer', () => {
  it('bloqué, hors épargne du mois, hors projection, jamais « à vérifier »', () => {
    expect(accountAvailabilityStatus(caution(), DEFAULT_FISCAL_CONFIG, now)).toBe('HARD_LOCKED');
    expect(accountAvailabilityStatus(caution({ contractEndDate: '2026-01-01' }), DEFAULT_FISCAL_CONFIG, now)).toBe(
      'HARD_LOCKED',
    );
    expect(computeMonthSavedAmount([caution()], now)).toBe(0);
    expect(computeRecentSavingsRate([caution()], 3, now)).toBeNull();
    expect(prepareProjection([caution()], now, () => () => 0).base).toEqual([]);
    expect(
      findStaleBalances(
        [caution({ movements: [{ id: 'm', date: '2020-01-01', amount: 600, label: 'Solde initial', type: 'IN' }] })],
        now,
      ),
    ).toEqual([]);
  });

  it('à réclamer : deux semaines avant, et tant que ce n’est pas revenu', () => {
    expect(depositsDue([caution()], '2026-12-31')).toEqual([]);
    expect(depositsDue([caution()], '2027-01-01')).toHaveLength(1);
    expect(depositsDue([caution()], '2027-03-01')).toHaveLength(1);
    expect(depositsDue([caution({ ownedAmount: 0, totalAmount: 0 })], '2027-03-01')).toEqual([]);
    expect(
      depositsDue(
        [caution({ contractEndDate: undefined }), caution({ type: AccountType.COMPTE_A_TERME })],
        '2027-03-01',
      ),
    ).toEqual([]);
  });

  it("dans l'agenda, et relu tel quel depuis le fichier", () => {
    const data = migrate({ ...emptyData(), accounts: [caution()] });
    expect(data.accounts[0]).toMatchObject({ type: AccountType.A_RECUPERER, contractEndDate: '2027-01-15' });
    expect(buildAgenda(data, now).events).toContainEqual({
      date: '2027-01-15',
      kind: 'maturity',
      title: 'À récupérer : Caution appartement',
      detail: 'Agence',
      amount: 600,
      view: 'accounts',
    });
  });
});
