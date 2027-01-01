// Saisie d'un abonnement : les mêmes champs et les mêmes contrôles pour l'ajout et la modification.
import type { Subscription, SubscriptionFrequency } from '../../types';
import { isOldISODay } from '../../lib/dates';
import { isMonthlyCharge } from '../../lib/finance';
import { toInputAmount } from '../../lib/format';
import { parseFrenchNumber } from '../../lib/numbers';

export const FREQUENCY_LABEL: Record<SubscriptionFrequency, string> = {
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
  quarterly: 'Trimestriel',
  semiannual: 'Semestriel',
  yearly: 'Annuel',
};

export interface SubscriptionForm {
  name: string;
  amount: string;
  debitAccount: string;
  frequency: SubscriptionFrequency;
  /** `null` : pas encore choisie, c'est le jour même (l'app reste ouverte plusieurs jours, le jour change). */
  anchorDate: string | null;
  noticeDays: string;
  share: string;
  payments: string;
}

export const EMPTY_FORM: SubscriptionForm = {
  name: '',
  amount: '',
  debitAccount: '',
  frequency: 'monthly',
  anchorDate: null,
  noticeDays: '',
  share: '',
  payments: '',
};

export const formOf = (s: Subscription): SubscriptionForm => ({
  name: s.name,
  amount: toInputAmount(s.amount),
  debitAccount: s.debitAccount,
  frequency: s.frequency,
  anchorDate: s.anchorDate,
  noticeDays: s.noticeDays ? String(s.noticeDays) : '',
  share: s.share ? toInputAmount(s.share) : '',
  payments: s.payments ? String(s.payments) : '',
});

/** Au-delà, ce n'est plus un paiement en plusieurs fois. */
const MAX_PAYMENTS = 60;
/** Au-delà d'un an, c'est une faute de frappe. */
const MAX_NOTICE = 365;
const isCount = (n: number, min: number, max: number) => Number.isInteger(n) && n >= min && n <= max;

type Entry = Omit<Subscription, 'id' | 'active'>;

/** Ce qui empêche d'enregistrer, et le champ à corriger. */
export interface SubscriptionError {
  field: keyof SubscriptionForm;
  message: string;
}
const wrong = (field: SubscriptionError['field'], message: string) => ({ error: { field, message } });

/** L'abonnement saisi, ou ce qui empêche de l'enregistrer. */
export const readForm = (form: SubscriptionForm, todayISO: string): { entry: Entry } | { error: SubscriptionError } => {
  const name = form.name.trim();
  if (!name) return wrong('name', "Donnez un nom à l'abonnement.");
  const amount = parseFrenchNumber(form.amount);
  if (amount === null || amount <= 0) return wrong('amount', 'Saisissez un montant supérieur à 0.');
  const anchorDate = form.anchorDate ?? todayISO;
  if (!isOldISODay(anchorDate)) return wrong('anchorDate', "Indiquez la date d'un prélèvement.");
  const share = form.share.trim() ? parseFrenchNumber(form.share) : undefined;
  if (share === null || (share !== undefined && (share <= 0 || share >= amount)))
    return wrong('share', 'Votre part doit être plus petite que le montant prélevé.');
  const payments = form.payments.trim() ? parseFrenchNumber(form.payments) : undefined;
  if (payments === null || (payments !== undefined && !isCount(payments, 2, MAX_PAYMENTS)))
    return wrong('payments', `Paiement en plusieurs fois : indiquez un nombre entre 2 et ${MAX_PAYMENTS}.`);
  const hasNotice = !isMonthlyCharge({ frequency: form.frequency }) && !!form.noticeDays.trim();
  const noticeDays = hasNotice ? parseFrenchNumber(form.noticeDays) : undefined;
  if (noticeDays === null || (noticeDays !== undefined && !isCount(noticeDays, 1, MAX_NOTICE)))
    return wrong('noticeDays', `Préavis : indiquez un nombre de jours entre 1 et ${MAX_NOTICE}, ou laissez vide.`);
  return {
    entry: {
      name,
      amount,
      debitAccount: form.debitAccount.trim(),
      frequency: form.frequency,
      anchorDate,
      noticeDays,
      share,
      payments,
    },
  };
};

/** Abonnement corrigé. Prix changé : l'ancien est gardé (repère les hausses dans la revue). */
export const withEntry = (s: Subscription, entry: Entry, todayISO: string): Subscription => ({
  ...s,
  ...entry,
  priceHistory:
    Math.abs(s.amount - entry.amount) > 0.004
      ? [...(s.priceHistory || []), { date: todayISO, amount: s.amount }]
      : s.priceHistory,
});
