// Fabriques de données pour les tests : des objets complets et typés. Un champ renommé dans types.ts casse
// alors les tests qui le visent, au lieu de les laisser vérifier une situation qui n'existe plus.
// Montants et noms inventés, jamais de vraies données.
import {
  AccountType,
  type AccountMovement,
  type Donation,
  type GlobalAppData,
  type PayRecord,
  type PayslipExtractedData,
  type PayslipRecord,
  type SavingsAccount,
} from '../types';
import { migrate } from '../lib/schema';

/** Un compte. Sans `totalAmount`, le total est la part propre plus celle des parents. */
export const makeAccount = (over: Partial<SavingsAccount> = {}): SavingsAccount => {
  const ownedAmount = over.ownedAmount ?? 0;
  const parentalCapital = over.parentalCapital ?? 0;
  return {
    id: 'compte',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'Banque',
    interestRate: 0,
    movements: [],
    ...over,
    ownedAmount,
    parentalCapital,
    totalAmount: over.totalAmount ?? ownedAmount + parentalCapital,
  };
};

export const makeMovement = (over: Partial<AccountMovement> = {}): AccountMovement => ({
  id: 'mouvement',
  date: '2026-09-15',
  amount: 100,
  type: 'IN',
  label: 'Versement',
  ...over,
});

export const makePayRecord = (over: Partial<PayRecord> = {}): PayRecord => ({
  id: 'paie',
  receivedOn: '2026-09-25',
  savingsMonth: '2026-10',
  amount: 2000,
  lines: [],
  done: {},
  ...over,
});

/** Une fiche de paie lue, relue par l'utilisateur. */
export const makePayslip = (
  period: string,
  extracted: PayslipExtractedData = {},
  over: Partial<PayslipRecord> = {},
): PayslipRecord => ({
  id: period,
  fileId: `drive-${period}`,
  fileName: `${period}.pdf`,
  addedAt: `${period}-28T10:00:00.000Z`,
  reviewed: true,
  extracted: { period, ...extracted },
  ...over,
});

export const makeDonation = (over: Partial<Donation> = {}): Donation => ({
  id: 'don',
  date: '2026-05-01',
  amount: 100,
  organization: 'Association',
  rate: 75,
  receiptReceived: false,
  ...over,
});

/** Le document entier, passé par migrate() comme au chargement. */
export const makeDoc = (over: Partial<GlobalAppData> = {}): GlobalAppData =>
  migrate({ accounts: [], config: {}, ...over });
