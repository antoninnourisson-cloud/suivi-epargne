// Rituel « J'ai reçu ma paie », bloc « Compte courant » : solde saisi ou proposé, prélèvements
// déjà passés, solde d'avant la paie et phrase d'aide. Fonctions pures.
import type { GlobalAppData, PayBalance, PayRecord } from '../types';
import { knownDebits } from './knownDebits';
import { beforePay, type CurrentAccountPrefill } from './payDistribution';
import { dayLabel } from './payDraft';
import { parseFrenchNumber } from './numbers';
import { formatEUR, toInputAmount } from './format';

/** Solde du compte courant : peut être négatif (« −50 », signe moins typographique accepté). */
export const parseBalance = (text: string): number | null => parseFrenchNumber(text.replace(/[−–]/g, '-'));
const ageLabel = (days: number) => (days <= 0 ? "aujourd'hui" : days === 1 ? 'hier' : `il y a ${days} jours`);

/** Solde lu d'une paie déjà déclarée, tel que le champ le montre ; vide s'il est inconnu. */
export const savedSeenTextOf = (saved: PayBalance | undefined): string =>
  saved && saved.source !== 'unknown' && saved.seen !== undefined ? toInputAmount(saved.seen) : '';

/** Champ vide : « Je ne sais pas » (`undefined`) ; texte illisible : `null`. */
export const readBalanceField = (shown: string): number | null | undefined =>
  shown.trim() === '' ? undefined : parseBalance(shown);

/** Avec la paie déclarée ici, comme si elle était déjà notée : elle ouvre son mois d'épargne. */
export const docWithDraftPay = ({
  doc,
  existingId,
  kind,
  dateOk,
  receivedOn,
  month,
  amount,
}: {
  doc: GlobalAppData;
  existingId: string | undefined;
  kind: 'extra' | undefined;
  dateOk: boolean;
  receivedOn: string;
  month: string;
  amount: number | null;
}): GlobalAppData => {
  const pays: PayRecord[] = doc.pays ?? [];
  return kind === 'extra' || !dateOk
    ? doc
    : {
        ...doc,
        pays: [
          ...pays.filter(p => p.id !== existingId),
          {
            id: existingId ?? 'en-cours',
            receivedOn,
            savingsMonth: month,
            amount: amount ?? 0,
            lines: [],
            done: {},
          },
        ],
      };
};

/** Prélèvements connus entre la réception de la paie et le jour du solde lu. */
export const debitsSinceReceipt = ({
  docWithPay,
  kind,
  dateOk,
  readOn,
  receivedOn,
  month,
}: {
  docWithPay: GlobalAppData;
  kind: 'extra' | undefined;
  dateOk: boolean;
  readOn: string | undefined;
  receivedOn: string;
  month: string;
}) =>
  kind === 'extra' || !dateOk || !readOn
    ? { total: 0, labels: [] }
    : knownDebits(docWithPay, { from: receivedOn, to: readOn, savingsMonth: month });

/** Solde enregistré avec la paie : ce qui restait avant elle, et d'où vient le chiffre. */
export const draftBalance = ({
  seen,
  includesPay,
  typed,
  debited,
  balanceText,
  prefillSource,
  savedUntouched,
  savedSource,
}: {
  seen: number | undefined;
  includesPay: boolean;
  typed: number | null;
  debited: number;
  /** `null` : champ pas touché. */
  balanceText: string | null;
  prefillSource: CurrentAccountPrefill['source'];
  savedUntouched: boolean;
  savedSource: PayBalance['source'] | undefined;
}): PayBalance =>
  seen === undefined
    ? { before: 0, source: 'unknown' }
    : {
        seen,
        before: beforePay(seen, includesPay ? (typed ?? 0) : 0, debited),
        source:
          balanceText === null ? (prefillSource ?? 'typed') : savedUntouched && savedSource ? savedSource : 'typed',
        withPay: includesPay,
        ...(debited > 0 ? { debited } : {}),
      };

/** D'où vient le chiffre proposé, et son âge (un solde trop ancien n'est pas proposé). */
export const balanceHelpText = ({
  seen,
  balanceText,
  editing,
  prefill,
  today,
}: {
  seen: number | undefined;
  balanceText: string | null;
  editing: boolean;
  prefill: CurrentAccountPrefill;
  today: string;
}): string =>
  seen === undefined
    ? balanceText === '' || editing
      ? 'Sans votre solde, Pécule suppose que le compte courant était vide avant la paie.'
      : prefill.checkedOn && prefill.days !== undefined
        ? `Dernier solde connu ${ageLabel(prefill.days)} : trop ancien. Regardez votre banque.`
        : 'Le solde affiché par votre banque, maintenant.'
    : balanceText === null && prefill.source === 'known' && prefill.checkedOn
      ? `Solde enregistré le ${dayLabel(prefill.checkedOn, today)}.`
      : balanceText === null &&
          prefill.source === 'estimated' &&
          prefill.checkedOn &&
          prefill.days !== undefined &&
          prefill.known !== undefined
        ? `Estimation : ${formatEUR(prefill.known)} le ${dayLabel(prefill.checkedOn, today)} (${ageLabel(prefill.days)}), plus votre paie. Vérifiez dans votre banque.`
        : 'Le solde affiché par votre banque, maintenant.';

/** Ce qui restait avant la paie : un reste, un découvert, ou rien (au demi-centime). */
export const restTone = (before: number): 'left' | 'overdraft' | 'none' =>
  before >= 0.005 ? 'left' : before <= -0.005 ? 'overdraft' : 'none';
