// Réponses gardées par la clôture de l'année (`config.yearClosings[année].checked`), lues aussi par
// « Actualiser » et écrites par useAccountActions : à part de lib/yearClosing, pour ne pas charger
// toute la clôture avec eux.
import type { YearClosingRecord } from '../types';

export type YearClosings = Record<string, YearClosingRecord>;

/**
 * Coches à la main. Le « Taux inchangé » d'une assurance vie n'en est pas une : il est noté sur
 * le compte (`rateReviewedAt`), comme depuis l'Accueil.
 */
export const CLOSING_CHECKS = {
  interest: 'interest',
  review: 'review',
  taxReturn: 'tax-return',
  archiveJson: 'archive-json',
  archiveCsv: 'archive-csv',
} as const;

/** Une année modifiée ; les autres années et les champs inconnus sont gardés. */
export const withClosingRecord = (
  closings: YearClosings | undefined,
  year: number,
  update: (r: YearClosingRecord) => YearClosingRecord,
): YearClosings => {
  const key = String(year);
  const next = update({ ...(closings?.[key] ?? {}) });
  if (next.checked && next.checked.length === 0) delete next.checked;
  if (!next.closedOn) delete next.closedOn;
  return { ...(closings ?? {}), [key]: next };
};

/** Coche (ou décoche) à la main ; les autres années et les champs inconnus sont gardés. */
export const setClosingCheck = (
  closings: YearClosings | undefined,
  year: number,
  check: string,
  checked = true,
): YearClosings =>
  withClosingRecord(closings, year, r => {
    const rest = (r.checked ?? []).filter(c => c !== check);
    return { ...r, checked: checked ? [...rest, check] : rest };
  });

/** Plusieurs coches d'un coup (archive : JSON et CSV). */
export const addClosingChecks = (closings: YearClosings | undefined, year: number, checks: string[]): YearClosings =>
  withClosingRecord(closings, year, r => ({ ...r, checked: [...new Set([...(r.checked ?? []), ...checks])] }));

/** « La banque n'a rien crédité » sur ce compte (0 € saisi dans la clôture). */
export const noInterestCheck = (accountId: string): string => `no-interest:${accountId}`;

/** Les intérêts de cette année sont-ils tenus pour réglés sur ce compte, sans mouvement à créer ? */
export const interestAnswered = (closings: YearClosings | undefined, year: number, accountId: string): boolean => {
  const checked = closings?.[String(year)]?.checked ?? [];
  return checked.includes(CLOSING_CHECKS.interest) || checked.includes(noInterestCheck(accountId));
};
