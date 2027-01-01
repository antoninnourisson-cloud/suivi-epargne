// ================================================
// FILE: src/components/RegulatedRatesEditor.tsx
// Mise à jour des taux des livrets réglementés avec leur date d'effet (ex. Livret A à
// 1,7 % au 1er août 2025), appliquée à tous les livrets concernés d'un coup. Les intérêts
// sont recalculés avec l'ancien taux avant cette date et le nouveau après.
// Champs Material 3 (ui/TextField) : libellé visible et relié, erreur annoncée.
// ================================================
import React, { useMemo, useState } from 'react';
import { SavingsAccount } from '../types';
import type { RateChangesInput } from '../lib/commands/rates';
import { REGULATED_RATE_GROUPS, lastRateRevision, rateOn } from '../lib/finance';
import { formatRate } from '../lib/format';
import { useTodayDate } from '../hooks/useToday';
import { groupRatesText } from '../lib/rateChanges';
import { parseFrenchNumber } from '../lib/numbers';
import { formatISODay, isISODay } from '../lib/dates';
import { Percent, Check } from 'lucide-react';
import { Dialog, emptyDialog, type DialogState } from './Dialog';
import { Button, TextField, WhyDisabled } from './ui';

interface Props {
  accounts: SavingsAccount[];
  /** Applique les taux (message et « Annuler » compris) ; renvoie la phrase du refus, sinon `null`. */
  onApplyRates: (input: RateChangesInput, onUndo?: () => void) => string | null;
}

const MAX_RATE = 20;
const isUnusualRate = (rate: number, current: number | undefined): boolean =>
  rate > 6 || (current !== undefined && Math.abs(rate - current) > 2);

export const RegulatedRatesEditor: React.FC<Props> = ({ accounts, onApplyRates }) => {
  const today = useTodayDate();
  const groups = useMemo(
    () =>
      REGULATED_RATE_GROUPS.map(g => ({ ...g, accounts: accounts.filter(a => g.types.includes(a.type)) })).filter(
        g => g.accounts.length > 0,
      ),
    [accounts],
  );
  /** Taux d'un compte un jour donné, sans « 0 » pour un taux jamais noté. */
  const rateAt = (a: SavingsAccount | undefined, day: Date) =>
    a?.interestRate === undefined ? undefined : rateOn(a, day);
  const currentRate = (a: SavingsAccount) => rateAt(a, today);
  const revision = lastRateRevision(today).date;
  // Le taux de cette date, pas celui déjà annoncé pour la suivante.
  const defaultDraft = (g: { accounts: SavingsAccount[] }) => ({
    rate: String(rateAt(g.accounts[0], revision) ?? '').replace('.', ','),
    date: formatISODay(revision),
  });
  const [drafts, setDrafts] = useState<Record<string, { rate: string; date: string }>>(() =>
    Object.fromEntries(groups.map(g => [g.key, defaultDraft(g)])),
  );
  const [saved, setSaved] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<{ key: string; message: string } | null>(null);
  const [confirmDialog, setConfirmDialog] = useState<DialogState>(emptyDialog);

  if (groups.length === 0) return null;

  const edit = (key: string, field: 'rate' | 'date', value: string) => {
    const g = groups.find(x => x.key === key);
    if (!g) return;
    setDrafts(p => ({ ...p, [key]: { ...(p[key] ?? defaultDraft(g)), [field]: value } }));
    setSaved(null);
    setRefusal(null);
  };

  const commitApply = (key: string, rate: number, date: string) => {
    const message = onApplyRates({ groups: [{ key, rate, date }], accounts: [] }, () => setSaved(null));
    setSaved(message ? null : key);
    setRefusal(message ? { key, message } : null);
  };

  const apply = (key: string) => {
    const g = groups.find(x => x.key === key);
    if (!g) return;
    const d = drafts[key] ?? defaultDraft(g);
    const rate = parseFrenchNumber(d.rate);
    if (rate === null || rate < 0 || rate > MAX_RATE || !isISODay(d.date)) return;
    if (g.accounts.some(a => isUnusualRate(rate, currentRate(a)))) {
      const names = g.accounts.map(a => a.name).join(', ');
      const rates = new Set(g.accounts.map(currentRate));
      const [only] = rates;
      const current = rates.size === 1 ? only : undefined;
      setConfirmDialog({
        open: true,
        kind: 'confirm',
        title: 'Confirmer ce taux inhabituel',
        message:
          rates.size > 1
            ? `Passer à ${formatRate(rate)} ? Taux actuels : ${groupRatesText(g.accounts, today)}.`
            : current !== undefined
              ? `Passer ${g.label} de ${formatRate(current)} à ${formatRate(rate)} (${names}) ?`
              : `Appliquer un taux de ${formatRate(rate)} à ${g.label} (${names}) ?`,
        confirmLabel: `Appliquer ${formatRate(rate)}`,
        cancelLabel: 'Corriger',
        onConfirm: () => commitApply(key, rate, d.date),
      });
      return;
    }
    commitApply(key, rate, d.date);
  };

  return (
    <div className="space-y-3">
      {groups.map(g => {
        const d = drafts[g.key] ?? defaultDraft(g);
        const parsed = parseFrenchNumber(d.rate);
        const error =
          d.rate.trim() === ''
            ? 'Indiquez le nouveau taux'
            : parsed === null || parsed < 0
              ? 'Taux illisible'
              : parsed > MAX_RATE
                ? `Entre 0 et ${MAX_RATE} %`
                : undefined;
        return (
          <div
            key={g.key}
            className="flex flex-wrap items-start gap-3 p-4 rounded-xl bg-surface-container-low border border-outline-variant"
          >
            <div className="grow basis-full sm:basis-40 min-w-0">
              <p className="font-medium text-sm text-on-surface flex items-center gap-1.5">
                <Percent className="w-4 h-4 text-primary" aria-hidden="true" /> {g.label}
              </p>
              <p className="text-xs text-on-surface-variant">Actuel : {groupRatesText(g.accounts, today)}</p>
            </div>
            <TextField
              className="w-32"
              label="Nouveau taux"
              aria-label={`Nouveau taux, ${g.label}`}
              suffix="%"
              inputMode="decimal"
              value={d.rate}
              error={error}
              onChange={e => edit(g.key, 'rate', e.target.value)}
            />
            <TextField
              className="w-44 max-w-full"
              label="À partir du"
              aria-label={`À partir du, ${g.label}`}
              type="date"
              value={d.date}
              error={isISODay(d.date) ? undefined : 'Indiquez la date'}
              onChange={e => edit(g.key, 'date', e.target.value)}
            />
            <WhyDisabled
              reason={(error || !isISODay(d.date)) && "Indiquez un taux et une date lisibles pour l'appliquer."}
              className="order-last basis-full text-sm text-on-surface-variant"
            >
              <Button
                className="sm:mt-7.5"
                onClick={() => apply(g.key)}
                disabled={parsed === null || parsed < 0 || parsed > MAX_RATE || !isISODay(d.date)}
              >
                {saved === g.key ? (
                  <>
                    <Check className="w-4 h-4" aria-hidden="true" /> Appliqué
                  </>
                ) : (
                  'Appliquer'
                )}
              </Button>
            </WhyDisabled>
            {refusal?.key === g.key && (
              <p role="alert" className="basis-full text-sm font-medium text-error">
                {refusal.message}
              </p>
            )}
          </div>
        );
      })}
      <p className="text-xs text-on-surface-variant">
        Les intérêts sont recalculés avec l'ancien taux avant la date d'effet et le nouveau après. Les taux réglementés
        changent en général le 1er février ou le 1er août.
      </p>
      <Dialog state={confirmDialog} onClose={() => setConfirmDialog(emptyDialog)} />
    </div>
  );
};
