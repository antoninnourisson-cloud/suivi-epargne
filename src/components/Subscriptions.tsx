// ================================================
// FILE: src/components/Subscriptions.tsx
// Abonnements prélevés sur un compte (texte libre, en général le compte courant). Ils ne
// touchent jamais aux soldes de l'app : ils servent aux rappels avant prélèvement
// (notification la veille sous 100 €, une semaine avant au-delà — voir findDueSubscriptions).
// ================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BankFee, Subscription, SubscriptionFrequency } from '../types';
import {
  CalendarClock,
  Camera,
  ChevronDown,
  Landmark,
  Plus,
  Trash2,
  AlertCircle,
  Pause,
  Play,
  Pencil,
  X,
  ListChecks,
  Check,
} from 'lucide-react';
import { parseFrenchNumber } from '../lib/numbers';
import { formatISODay, localTodayISO, daysBetween } from '../lib/dates';
import {
  isMonthlyCharge,
  isSubscriptionRunning,
  lastPaymentDate,
  nextSubscriptionDate,
  remainingPayments,
  SUBSCRIPTION_BIG_AMOUNT,
  subscriptionLeadDays,
  subscriptionMonthlyCost,
  subscriptionShare,
  subscriptionYearCost,
} from '../lib/finance';
import { isOldISODay } from '../lib/statementDates';
import { useTodayDate } from '../hooks/useToday';
import { isBackendEnabled } from '../services/backendService';
import { formatEUR, frenchDay, slashDay } from '../lib/format';
import { useUndoableRemove } from './Toast';
import { focusAfterRemoval } from './focusAfterRemoval';
import { reviewSubscriptions } from '../lib/planning';
import { billToForm, type BillData } from '../lib/captures';
import { feesOfYear } from '../lib/statementInsights';
import { readBill } from '../services/captureReader';
import { CaptureReader } from './capture/CaptureReader';
import { Button, Card, IconButton, ListItem, MoneyText, PageHeader, StatTile, TextField } from './ui';

interface SubscriptionsProps {
  subscriptions: Subscription[];
  onUpdate: React.Dispatch<React.SetStateAction<Subscription[]>>;
  monthlyPay?: number;
  /** Frais de la banque notés à la lecture des relevés. */
  bankFees?: BankFee[];
  onUpdateBankFees?: React.Dispatch<React.SetStateAction<BankFee[]>>;
  geminiApiKey?: string;
  onOpenKeys?: () => void;
  /** Facture partagée vers Pécule, à lire dès l'ouverture. */
  sharedBill?: File | null;
  onSharedBillTaken?: () => void;
}

const NO_FEES: BankFee[] = [];
const fmt = (n: number) => formatEUR(n);
const NAME_FIELD_ID = 'subscription-name';

const FREQUENCY_LABEL: Record<SubscriptionFrequency, string> = {
  weekly: 'Hebdomadaire',
  monthly: 'Mensuel',
  quarterly: 'Trimestriel',
  semiannual: 'Semestriel',
  yearly: 'Annuel',
};

/** Formulaire vide, à la date du jour où il s'ouvre. */
const emptyForm = () => ({
  name: '',
  amount: '',
  debitAccount: '',
  frequency: 'monthly' as SubscriptionFrequency,
  anchorDate: localTodayISO(),
  noticeDays: '',
  share: '',
  payments: '',
});
type SubscriptionForm = ReturnType<typeof emptyForm>;
/** Au-delà, ce n'est plus un paiement en plusieurs fois. */
const MAX_PAYMENTS = 60;
/** Au-delà d'un an, c'est une faute de frappe. */
const MAX_NOTICE_FORM = 365;

export const Subscriptions: React.FC<SubscriptionsProps> = ({
  subscriptions,
  onUpdate,
  monthlyPay = 0,
  bankFees = NO_FEES,
  onUpdateBankFees,
  geminiApiKey = '',
  onOpenKeys,
  sharedBill,
  onSharedBillTaken,
}) => {
  const [bill, setBill] = useState<{ file?: File } | null>(() => (sharedBill ? { file: sharedBill } : null));
  useEffect(() => {
    if (!sharedBill) return;
    setBill({ file: sharedBill });
    onSharedBillTaken?.();
  }, [sharedBill, onSharedBillTaken]);
  const [fromBill, setFromBill] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // L'app reste ouverte plusieurs jours sur un téléphone : le jour change, l'écran suit. Une date déjà
  // préremplie et pas touchée suit aussi.
  const today = useTodayDate();
  const todayISO = formatISODay(today);
  const [formDay, setFormDay] = useState(todayISO);
  if (formDay !== todayISO) {
    setFormDay(todayISO);
    if (!editingId && form.anchorDate === formDay) setForm({ ...form, anchorDate: todayISO });
  }
  const formNext = nextSubscriptionDate({ frequency: form.frequency, anchorDate: form.anchorDate }, today);
  const rows = useMemo(
    () =>
      subscriptions
        .map(s => {
          const next = nextSubscriptionDate(s, today);
          return {
            s,
            next,
            inDays: next ? daysBetween(today, next) : 0,
            running: isSubscriptionRunning(s, today),
            end: lastPaymentDate(s),
          };
        })
        .sort(
          (a, b) =>
            Number(b.running) - Number(a.running) ||
            (a.next?.getTime() ?? Infinity) - (b.next?.getTime() ?? Infinity) ||
            0,
        ),
    [subscriptions, today],
  );

  const active = subscriptions.filter(s => isSubscriptionRunning(s, today));
  const review = useMemo(
    () => reviewSubscriptions(subscriptions, monthlyPay, today),
    [subscriptions, monthlyPay, today],
  );
  // Même règle que le Pilotage : seuls les mensuels (et hebdomadaires) pèsent chaque mois ;
  // les autres sont payés quand ils tombent.
  const monthly = active.filter(isMonthlyCharge).reduce((sum, s) => sum + subscriptionMonthlyCost(s), 0);
  const occasionalPerYear = active
    .filter(s => !isMonthlyCharge(s))
    .reduce((sum, s) => sum + subscriptionYearCost(s, today), 0);
  const perYear = active.reduce((sum, s) => sum + subscriptionYearCost(s, today), 0);
  // Comptes déjà saisis, proposés à la saisie pour éviter « BP » / « Banque Pop » / « bp ».
  const knownAccounts = Array.from(new Set(subscriptions.map(s => s.debitAccount).filter(Boolean)));

  const set = (patch: Partial<SubscriptionForm>) => {
    setForm(f => ({ ...f, ...patch }));
    setError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const name = form.name.trim();
    if (!name) {
      setError("Donnez un nom à l'abonnement.");
      return;
    }
    const amount = parseFrenchNumber(form.amount);
    if (amount === null || amount <= 0) {
      setError('Saisissez un montant supérieur à 0.');
      return;
    }
    if (!isOldISODay(form.anchorDate)) {
      setError("Indiquez la date d'un prélèvement.");
      return;
    }
    const share = form.share.trim() ? parseFrenchNumber(form.share) : undefined;
    if (share === null || (share !== undefined && (share <= 0 || share >= amount))) {
      setError('Votre part doit être plus petite que le montant prélevé.');
      return;
    }
    const payments = form.payments.trim() ? parseFrenchNumber(form.payments) : undefined;
    if (
      payments === null ||
      (payments !== undefined && (!Number.isInteger(payments) || payments < 2 || payments > MAX_PAYMENTS))
    ) {
      setError(`Paiement en plusieurs fois : indiquez un nombre entre 2 et ${MAX_PAYMENTS}.`);
      return;
    }
    const hasNotice = !isMonthlyCharge({ frequency: form.frequency }) && !!form.noticeDays.trim();
    const notice = hasNotice ? parseFrenchNumber(form.noticeDays) : undefined;
    if (
      notice === null ||
      (notice !== undefined && (!Number.isInteger(notice) || notice < 1 || notice > MAX_NOTICE_FORM))
    ) {
      setError(`Préavis : indiquez un nombre de jours entre 1 et ${MAX_NOTICE_FORM}, ou laissez vide.`);
      return;
    }
    const entry: Omit<Subscription, 'id' | 'active'> = {
      name,
      amount,
      debitAccount: form.debitAccount.trim(),
      frequency: form.frequency,
      anchorDate: form.anchorDate,
      noticeDays: notice,
      share,
      payments,
    };
    if (editingId) {
      // Prix changé : l'ancien est gardé (repère les hausses dans la revue).
      onUpdate(
        subscriptions.map(s =>
          s.id === editingId
            ? {
                ...s,
                ...entry,
                priceHistory:
                  Math.abs(s.amount - amount) > 0.004
                    ? [...(s.priceHistory || []), { date: localTodayISO(), amount: s.amount }]
                    : s.priceHistory,
              }
            : s,
        ),
      );
    } else {
      onUpdate([...subscriptions, { ...entry, id: crypto.randomUUID(), active: true }]);
    }
    setForm({ ...emptyForm(), debitAccount: form.debitAccount });
    setEditingId(null);
    setFromBill(false);
  };
  const onBillRead = (b: BillData): string | null => {
    if (!b.name && b.amount === undefined)
      return "Ni nom ni montant lisibles sur ce document. Remplissez l'abonnement à la main.";
    setEditingId(null);
    setForm({ ...emptyForm(), ...billToForm(b) });
    setError(null);
    setFromBill(true);
    setBill(null);
    window.setTimeout(() => document.getElementById(NAME_FIELD_ID)?.focus(), 0);
    return null;
  };
  const feeYear = today.getFullYear();
  const yearFees = bankFees.filter(f => f.date.startsWith(`${feeYear}-`)).sort((a, b) => b.date.localeCompare(a.date));

  const edit = (s: Subscription) => {
    setEditingId(s.id);
    setForm({
      name: s.name,
      amount: String(s.amount),
      debitAccount: s.debitAccount,
      frequency: s.frequency,
      anchorDate: s.anchorDate,
      noticeDays: s.noticeDays ? String(s.noticeDays) : '',
      share: s.share ? String(s.share).replace('.', ',') : '',
      payments: s.payments ? String(s.payments) : '',
    });
    setError(null);
  };
  const cancelEdit = () => {
    setEditingId(null);
    setForm(emptyForm());
    setError(null);
  };
  const toggle = (id: string) => onUpdate(subscriptions.map(s => (s.id === id ? { ...s, active: !s.active } : s)));
  const removeWithUndo = useUndoableRemove();
  const listRef = useRef<HTMLUListElement>(null);
  // Le focus va sur l'abonnement voisin, sinon sur le champ « Nom de l'abonnement » (WCAG 2.4.3).
  const remove = (id: string) => {
    const sub = subscriptions.find(s => s.id === id);
    if (!sub) return;
    removeWithUndo(subscriptions, sub, onUpdate, `Abonnement « ${sub.name} » supprimé`);
    if (editingId === id) cancelEdit();
    focusAfterRemoval(
      () => listRef.current,
      rows.findIndex(r => r.s.id === id),
      () => document.getElementById(NAME_FIELD_ID),
    );
  };

  const when = (inDays: number) => (inDays === 0 ? "aujourd'hui" : inDays === 1 ? 'demain' : `dans ${inDays} jours`);
  const parsedAmount = parseFrenchNumber(form.amount);

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      <PageHeader
        title="Abonnements"
        subtitle={
          <>
            Rappel la veille du prélèvement, ou une semaine avant à partir de {fmt(SUBSCRIPTION_BIG_AMOUNT)}.
            {isBackendEnabled()
              ? " Les notifications doivent être activées sur l'appareil (Paramètres)."
              : ' Les rappels nécessitent le serveur de notifications.'}{' '}
            Vos soldes ne sont jamais modifiés.
          </>
        }
      />

      {active.length > 0 && (
        <Card>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
            <StatTile
              label="Mensuels"
              value={
                <>
                  {fmt(monthly)}
                  <span className="text-base text-on-surface-variant"> /mois</span>
                </>
              }
              hint="Comptés dans les charges fixes du Pilotage"
            />
            {occasionalPerYear > 0 && (
              <StatTile
                label="Annuels et autres"
                value={
                  <>
                    {fmt(occasionalPerYear)}
                    <span className="text-base text-on-surface-variant"> /an</span>
                  </>
                }
                hint="Payés à l'échéance, rappel avant"
              />
            )}
            <StatTile label="Total sur un an" value={fmt(perYear)} />
          </div>
        </Card>
      )}

      {rows.length > 0 && (
        <Card padding="none" title="Vos abonnements" icon={CalendarClock} className="pb-1">
          <ul ref={listRef} className="divide-y divide-outline-variant">
            {rows.map(({ s, next, inDays, running, end }) => (
              <ListItem
                key={s.id}
                className="px-4 sm:px-6"
                headline={
                  <>
                    {s.name}
                    {!s.active && (
                      <span className="ml-2 inline-flex items-center h-6 px-2 rounded-sm text-xs font-medium bg-surface-container-highest text-on-surface-variant align-middle">
                        En pause
                      </span>
                    )}
                    {s.active && !running && (
                      <span className="ml-2 inline-flex items-center h-6 px-2 rounded-sm text-xs font-medium bg-surface-container-highest text-on-surface-variant align-middle">
                        Terminé
                      </span>
                    )}
                  </>
                }
                supporting={
                  <>
                    {FREQUENCY_LABEL[s.frequency]}
                    {s.debitAccount && <> · {s.debitAccount}</>}
                    {subscriptionShare(s) < s.amount && <> · ma part : {fmt(subscriptionShare(s))}</>}
                    {s.payments && (
                      <>
                        {' '}
                        · {s.payments} fois
                        {end && (
                          <>
                            {running && <>, encore {remainingPayments(s, today)}</>}, fini le{' '}
                            <span className="whitespace-nowrap">{slashDay(formatISODay(end))}</span>
                          </>
                        )}
                      </>
                    )}
                    {!next && (
                      <>
                        {' '}
                        · <span className="font-medium text-on-surface">date du prélèvement à préciser</span> : pas de
                        rappel sans elle
                      </>
                    )}
                    {running && next && (
                      <>
                        {' '}
                        · prochain le <span className="whitespace-nowrap">{frenchDay(next)}</span> ({when(inDays)}) ·
                        rappel {subscriptionLeadDays(s.amount) === 1 ? 'la veille' : '7 jours avant'}
                      </>
                    )}
                  </>
                }
                trailing={
                  <MoneyText
                    value={-s.amount}
                    signed
                    tone={running ? 'auto' : 'neutral'}
                    className={running ? '' : 'text-on-surface-variant'}
                  />
                }
                actions={
                  <>
                    <IconButton
                      icon={Pencil}
                      label={`Modifier ${s.name}`}
                      onClick={() => edit(s)}
                      data-focus-after-removal
                    />
                    <IconButton
                      icon={s.active ? Pause : Play}
                      label={s.active ? `Mettre en pause ${s.name}` : `Réactiver ${s.name}`}
                      onClick={() => toggle(s.id)}
                    />
                    <IconButton
                      icon={Trash2}
                      tone="danger"
                      label={`Supprimer ${s.name}`}
                      onClick={() => remove(s.id)}
                    />
                  </>
                }
              />
            ))}
          </ul>
        </Card>
      )}

      {review.length > 0 && (
        <Card title="Revue des abonnements" icon={ListChecks}>
          <p className="-mt-2 text-sm text-on-surface-variant">
            Du plus cher au moins cher sur un an. Tous les six mois, confirmez ceux qui vous servent encore.
          </p>
          <ul className="mt-3 divide-y divide-outline-variant">
            {review.map(r => (
              <ListItem
                key={r.sub.id}
                headline={
                  <>
                    {r.sub.name} · <span className="whitespace-nowrap">{fmt(r.yearly)} par an</span>
                    {r.shareOfPay !== undefined && (
                      <span className="font-normal text-on-surface-variant">
                        {' '}
                        ({r.shareOfPay.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}
                        {' '}% de la paie)
                      </span>
                    )}
                  </>
                }
                supporting={
                  r.priceIncrease || r.cancel ? (
                    <>
                      {r.priceIncrease && (
                        <span className="block font-medium text-error">
                          Hausse : {fmt(r.priceIncrease.from)} → {fmt(r.priceIncrease.to)} depuis le{' '}
                          {slashDay(r.priceIncrease.date)}
                        </span>
                      )}
                      {r.cancel && (
                        <span className="block">
                          {r.cancel.missed ? (
                            <>
                              Trop tard pour le prélèvement du{' '}
                              <span className="whitespace-nowrap">{slashDay(r.cancel.missed)}</span>. Pour éviter le
                              suivant :{' '}
                            </>
                          ) : (
                            'Pour ne pas renouveler : '
                          )}
                          résiliez au plus tard le{' '}
                          <b className="font-medium text-on-surface">{slashDay(r.cancel.by)}</b>.
                        </span>
                      )}
                    </>
                  ) : undefined
                }
                trailing={
                  r.reviewDue ? undefined : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                      <Check className="w-4 h-4" aria-hidden="true" /> Vérifié
                    </span>
                  )
                }
                actions={
                  r.reviewDue ? (
                    <Button
                      variant="tonal"
                      className="max-sm:h-12"
                      onClick={() =>
                        onUpdate(
                          subscriptions.map(x => (x.id === r.sub.id ? { ...x, reviewedAt: localTodayISO() } : x)),
                        )
                      }
                    >
                      Toujours utile
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </ul>
        </Card>
      )}

      {yearFees.length > 0 && (
        <Card title="Frais de la banque" icon={Landmark}>
          <p className="-mt-2 text-sm text-on-surface">
            Votre banque vous a pris <MoneyText value={feesOfYear(yearFees, feeYear)} className="font-medium" /> en{' '}
            {feeYear}, d'après les relevés lus.
          </p>
          <details className="group mt-2">
            <summary className="list-none cursor-pointer min-h-12 flex items-center justify-between gap-3 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
              Voir le détail{' '}
              <ChevronDown className="w-5 h-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
            </summary>
            <ul className="divide-y divide-outline-variant">
              {yearFees.map(f => (
                <ListItem
                  key={f.id}
                  headline={f.label}
                  supporting={slashDay(f.date)}
                  trailing={<MoneyText value={-f.amount} signed tone="auto" />}
                  actions={
                    onUpdateBankFees && (
                      <IconButton
                        icon={Trash2}
                        tone="danger"
                        label={`Supprimer ${f.label} du ${slashDay(f.date)}`}
                        onClick={() => removeWithUndo(bankFees, f, onUpdateBankFees, 'Frais supprimé')}
                      />
                    )
                  }
                />
              ))}
            </ul>
          </details>
        </Card>
      )}

      {bill && (
        <CaptureReader
          title="Lire une facture"
          file={bill.file}
          accept="image/*,application/pdf"
          geminiApiKey={geminiApiKey}
          read={readBill}
          intro="Internet, assurance, énergie : Pécule lit le nom, le montant et la régularité, et remplit l'abonnement. Vous relisez, puis vous l'ajoutez."
          privacy="Le document part chez Google Gemini avec votre clé : votre nom, votre adresse et votre numéro de client peuvent y figurer. Sur une image, coupez-les avant l'envoi."
          onRead={onBillRead}
          onClose={() => setBill(null)}
          onOpenKeys={onOpenKeys}
        />
      )}

      <Card
        title={editingId ? "Modifier l'abonnement" : 'Nouvel abonnement'}
        action={
          editingId ? (
            <Button variant="text" className="max-sm:h-12" onClick={cancelEdit}>
              <X className="w-4 h-4" aria-hidden="true" /> Annuler
            </Button>
          ) : undefined
        }
      >
        <form onSubmit={submit} className="space-y-4">
          {!editingId &&
            (fromBill ? (
              <p role="status" className="text-sm text-on-surface-variant">
                Rempli d'après la facture. Relisez, puis ajoutez l'abonnement.
              </p>
            ) : (
              <Button variant="tonal" className="max-sm:w-full max-sm:h-12" onClick={() => setBill({})}>
                <Camera className="w-4 h-4" aria-hidden="true" /> Remplir avec une facture
              </Button>
            ))}
          <TextField
            id={NAME_FIELD_ID}
            label="Nom de l'abonnement"
            value={form.name}
            onChange={e => set({ name: e.target.value })}
            placeholder="Netflix, assurance auto…"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Montant"
              suffix="€"
              inputMode="decimal"
              value={form.amount}
              onChange={e => set({ amount: e.target.value })}
              placeholder="0,00"
            />
            <TextField
              label="Régularité"
              render={p => (
                <select
                  id={p.id}
                  className={p.className}
                  value={form.frequency}
                  onChange={e => set({ frequency: e.target.value as SubscriptionFrequency })}
                >
                  {(Object.keys(FREQUENCY_LABEL) as SubscriptionFrequency[]).map(f => (
                    <option key={f} value={f}>
                      {FREQUENCY_LABEL[f]}
                    </option>
                  ))}
                </select>
              )}
            />
            <TextField
              label={form.payments.trim() ? 'Date du premier prélèvement' : "Date d'un prélèvement"}
              type="date"
              value={form.anchorDate}
              onChange={e => set({ anchorDate: e.target.value })}
              supporting={
                formNext && parsedAmount !== null
                  ? `Prochain prélèvement : ${slashDay(formatISODay(formNext))}`
                  : undefined
              }
            />
            <TextField
              label="Compte prélevé"
              list="subscription-accounts"
              value={form.debitAccount}
              onChange={e => set({ debitAccount: e.target.value })}
              placeholder="Ex : compte courant BP"
            />
            <datalist id="subscription-accounts">
              {knownAccounts.map(a => (
                <option key={a} value={a} />
              ))}
            </datalist>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <TextField
              label="Ma part, si c'est partagé (facultatif)"
              suffix="€"
              inputMode="decimal"
              value={form.share}
              onChange={e => set({ share: e.target.value })}
              placeholder="0,00"
              supporting="Le budget compte votre part, le rappel annonce le prélèvement entier."
            />
            <TextField
              label="Payé en plusieurs fois (facultatif)"
              suffix="fois"
              inputMode="numeric"
              value={form.payments}
              onChange={e => set({ payments: e.target.value })}
              placeholder="4"
              supporting="La charge sort du budget toute seule après la dernière."
            />
          </div>
          {!isMonthlyCharge({ frequency: form.frequency }) && (
            <TextField
              label="Préavis de résiliation (jours, facultatif)"
              inputMode="numeric"
              value={form.noticeDays}
              onChange={e => set({ noticeDays: e.target.value })}
              placeholder="30"
            />
          )}
          {error && (
            <p role="alert" className="text-sm font-medium text-error flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" /> {error}
            </p>
          )}
          <Button type="submit" className="w-full h-12!">
            <Plus className="w-4 h-4" aria-hidden="true" /> {editingId ? 'Enregistrer' : "Ajouter l'abonnement"}
          </Button>
        </form>
      </Card>
    </div>
  );
};
