// ================================================
// FILE: src/components/Subscriptions.tsx
// Abonnements prélevés sur un compte (texte libre, en général le compte courant). Ils ne
// touchent jamais aux soldes de l'app : ils servent aux rappels avant prélèvement
// (notification la veille sous 100 €, une semaine avant au-delà — voir findDueSubscriptions).
// ================================================
import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { BankFee, Subscription } from '../types';
import { Camera, ChevronDown, Plus, Trash2, Pause, Play, Pencil, Check } from 'lucide-react';
import { formatISODay, localTodayISO, daysBetween } from '../lib/dates';
import { createKeptState, useKeptState } from '../lib/keptState';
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
import { useTodayDate } from '../hooks/useToday';
import { isBackendEnabled } from '../services/backendService';
import { formatEUR, frenchDay, slashDay, formatNumber } from '../lib/format';
import { useUndoableRemove, useUndoToast } from './Toast';
import { focusAfterRemoval } from './focusAfterRemoval';
import { reviewSubscriptions } from '../lib/subscriptionReview';
import { billToForm, type BillData } from '../lib/captures';
import { feesOfYear } from '../lib/bankFees';
import { readBill } from '../services/captureReader';
import { CaptureReader } from './capture/CaptureReader';
import { SubscriptionFields } from './subscriptions/SubscriptionFields';
import { SubscriptionSheet } from './subscriptions/SubscriptionSheet';
import {
  EMPTY_FORM,
  FREQUENCY_LABEL,
  readForm,
  type SubscriptionError,
  type SubscriptionForm,
} from './subscriptions/subscriptionForm';
import { Button, Card, IconButton, ListItem, MoneyText, PageHeader, StatTile, Badge, Section } from './ui';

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

/** Abonnement en cours de saisie, gardé d'un écran à l'autre : une facture lue a coûté du quota (AUDIT-UX-22). */
const newSubscription = createKeptState<{ form: SubscriptionForm; fromBill: boolean } | null>(null);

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
  const { form, fromBill } = useKeptState(newSubscription) ?? { form: EMPTY_FORM, fromBill: false };
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<SubscriptionError | null>(null);

  const today = useTodayDate();
  const todayISO = formatISODay(today);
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
    newSubscription.set({ form: { ...form, ...patch }, fromBill });
    setError(null);
  };

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const read = readForm(form, todayISO);
    if ('error' in read) {
      setError(read.error);
      return;
    }
    const added: Subscription = { ...read.entry, id: crypto.randomUUID(), active: true };
    onUpdate(prev => [...prev, added]);
    newSubscription.set({ form: { ...EMPTY_FORM, debitAccount: form.debitAccount }, fromBill: false });
  };
  const onBillRead = (b: BillData): string | null => {
    if (!b.name && b.amount === undefined)
      return "Ni nom ni montant lisibles sur ce document. Remplissez l'abonnement à la main.";
    newSubscription.set({ form: { ...EMPTY_FORM, ...billToForm(b) }, fromBill: true });
    setError(null);
    setBill(null);
    window.setTimeout(() => document.getElementById(NAME_FIELD_ID)?.focus(), 0);
    return null;
  };
  const feeYear = today.getFullYear();
  const yearFees = bankFees.filter(f => f.date.startsWith(`${feeYear}-`)).sort((a, b) => b.date.localeCompare(a.date));

  const undoToast = useUndoToast();
  const change = (id: string, next: (s: Subscription) => Subscription) =>
    onUpdate(prev => prev.map(s => (s.id === id ? next(s) : s)));
  const editing = subscriptions.find(s => s.id === editingId);
  const saveEdit = (next: Subscription) => {
    const before = editing;
    setEditingId(null);
    if (!before) return;
    change(next.id, () => next);
    undoToast('Abonnement modifié', () => change(before.id, () => before));
  };
  const toggle = (id: string) => change(id, s => ({ ...s, active: !s.active }));
  const removeWithUndo = useUndoableRemove();
  const listRef = useRef<HTMLUListElement>(null);
  // Le focus va sur l'abonnement voisin, sinon sur le champ « Nom de l'abonnement » (WCAG 2.4.3).
  const remove = (id: string) => {
    const sub = subscriptions.find(s => s.id === id);
    if (!sub) return;
    removeWithUndo(subscriptions, sub, onUpdate, `Abonnement « ${sub.name} » supprimé`);
    focusAfterRemoval(
      () => listRef.current,
      rows.findIndex(r => r.s.id === id),
      () => document.getElementById(NAME_FIELD_ID),
    );
  };

  const when = (inDays: number) => (inDays === 0 ? "aujourd'hui" : inDays === 1 ? 'demain' : `dans ${inDays} jours`);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader
        title="Abonnements"
        subtitle={
          <>
            Rappel la veille du prélèvement, ou une semaine avant à partir de {fmt(SUBSCRIPTION_BIG_AMOUNT)}.
            {isBackendEnabled() ? ' À activer dans Paramètres › Notifications.' : ''}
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
        <Section title="Vos abonnements">
          <ul ref={listRef} className="divide-y divide-outline-variant">
            {rows.map(({ s, next, inDays, running, end }) => (
              <ListItem
                key={s.id}
                headline={
                  <>
                    {s.name}
                    {!s.active && <Badge className="ml-2 align-middle">En pause</Badge>}
                    {s.active && !running && <Badge className="ml-2 align-middle">Terminé</Badge>}
                  </>
                }
                supporting={
                  <>
                    {FREQUENCY_LABEL[s.frequency]}
                    {s.debitAccount && <> · {s.debitAccount}</>}
                    {subscriptionShare(s) < s.amount && <> · votre part : {fmt(subscriptionShare(s))}</>}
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
                trailing={<MoneyText value={-s.amount} signed className={running ? '' : 'text-on-surface-variant'} />}
                actions={
                  <>
                    <IconButton
                      icon={Pencil}
                      label={`Modifier ${s.name}`}
                      onClick={() => setEditingId(s.id)}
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
        </Section>
      )}

      {review.length > 0 && (
        <Card title="Revue des abonnements">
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
                        ({formatNumber(r.shareOfPay, 1)}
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
                      onClick={() => change(r.sub.id, x => ({ ...x, reviewedAt: localTodayISO() }))}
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
        <Card title="Frais de la banque">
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
                  trailing={<MoneyText value={-f.amount} signed />}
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

      {editing && (
        <SubscriptionSheet
          key={editing.id}
          subscription={editing}
          today={today}
          knownAccounts={knownAccounts}
          onSave={saveEdit}
          onClose={() => setEditingId(null)}
        />
      )}

      <Card title="Nouvel abonnement">
        <form onSubmit={submit} className="space-y-4" noValidate>
          {fromBill ? (
            <p role="status" className="text-sm text-on-surface-variant">
              Rempli d'après la facture. Relisez, puis ajoutez l'abonnement.
            </p>
          ) : (
            <Button variant="tonal" className="max-sm:w-full" onClick={() => setBill({})}>
              <Camera className="w-4 h-4" aria-hidden="true" /> Remplir avec une facture
            </Button>
          )}
          <SubscriptionFields
            form={form}
            onChange={set}
            error={error}
            today={today}
            knownAccounts={knownAccounts}
            nameId={NAME_FIELD_ID}
          />
          <Button type="submit" className="w-full">
            <Plus className="w-4 h-4" aria-hidden="true" /> Ajouter l'abonnement
          </Button>
        </form>
      </Card>
    </div>
  );
};
