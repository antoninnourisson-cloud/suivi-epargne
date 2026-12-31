// « Ce que Pécule a remarqué » : en tête de la relecture d'un relevé (lib/statementInsights).
// Chaque ligne est une proposition, faite d'un toucher et défaite du même bouton.
import React, { useMemo, useState } from 'react';
import { Check, Sparkles } from 'lucide-react';
import type { BankFee, Expense, PayRecord, Subscription } from '../../types';
import { parseISODate } from '../../lib/dates';
import { formatEUR, frenchDay, listFr } from '../../lib/format';
import {
  findBankFees,
  findPay,
  findPriceChanges,
  findUntrackedCharges,
  newBankFees,
  type FoundPay,
} from '../../lib/statementInsights';
import { feesOfYear } from '../../lib/bankFees';
import type { StatementData } from '../../lib/statementImport';
import { Button } from '../ui';

type Setter<T> = (update: (prev: T[]) => T[]) => void;
export interface StatementInsightsProps {
  data: StatementData;
  subscriptions: Subscription[];
  expenses: Expense[];
  pays: PayRecord[];
  bankFees: BankFee[];
  /** Paie habituelle, pour la reconnaître et dire si elle sort de l'ordinaire (0 : inconnue). */
  expectedPay: number;
  paydayDay?: number;
  today: string;
  onUpdateSubscriptions: Setter<Subscription>;
  onUpdateBankFees: Setter<BankFee>;
  /** Paie à noter une fois le relevé fermé (`null` : non). */
  payChosen: FoundPay | null;
  onChoosePay: (pay: FoundPay | null) => void;
  /** Au moins une ligne appliquée : la fenêtre se « ferme », elle ne s'« annule » plus. */
  onApplied: (any: boolean) => void;
}
const eur = (v: number) => formatEUR(v, Number.isInteger(v) ? 0 : 2);
const day = (iso: string) => frenchDay(parseISODate(iso));

const Row: React.FC<{
  text: React.ReactNode;
  detail?: React.ReactNode;
  label: string;
  done: boolean;
  doneLabel: string;
  name: string;
  onToggle: () => void;
}> = ({ text, detail, label, done, doneLabel, name, onToggle }) => (
  <li className="py-3">
    <p className="text-sm text-on-surface">{text}</p>
    {detail && <p className="text-xs text-on-surface-variant">{detail}</p>}
    <Button
      variant={done ? 'text' : 'tonal'}
      className={`mt-2 max-sm:h-12 ${done ? '-ml-3' : ''}`}
      onClick={onToggle}
      aria-pressed={done}
      aria-label={`${done ? `${doneLabel}, annuler` : label} : ${name}`}
    >
      {done && <Check className="w-4 h-4" aria-hidden="true" />} {done ? `${doneLabel} · Annuler` : label}
    </Button>
  </li>
);

export const StatementInsights: React.FC<StatementInsightsProps> = ({
  data,
  subscriptions,
  expenses,
  pays,
  bankFees,
  expectedPay,
  paydayDay,
  today,
  onUpdateSubscriptions,
  onUpdateBankFees,
  payChosen,
  onChoosePay,
  onApplied,
}) => {
  // Calculé une fois, sur ce qui était connu à l'ouverture : une ligne faite reste affichée, avec « Annuler ».
  const [known] = useState({ subscriptions, expenses, pays, bankFees });
  const found = useMemo(() => {
    const fees = findBankFees(data);
    return {
      charges: findUntrackedCharges(data, known),
      prices: findPriceChanges(data, known.subscriptions),
      fees,
      freshFees: newBankFees(fees, known.bankFees),
      pay: findPay(data, { pays: known.pays, expected: expectedPay, today, paydayDay }),
    };
  }, [data, known, expectedPay, today, paydayDay]);
  // Identifiant de ce qui a été ajouté, par ligne : c'est lui que « Annuler » retire.
  const [added, setAdded] = useState<Record<string, string>>({});
  const mark = (key: string, id: string | null) => {
    const next = Object.fromEntries(Object.entries(added).filter(([k]) => k !== key));
    if (id) next[key] = id;
    setAdded(next);
    onApplied(Object.keys(next).length > 0);
  };

  const { charges, prices, fees, freshFees, pay } = found;
  if (charges.length + prices.length + fees.length === 0 && !pay) return null;
  const feeYears = [...new Set(fees.map(f => Number(f.date.slice(0, 4))))].sort((a, b) => a - b);
  const feesDone = !!added.fees;
  const allFeesAfterAdd = [...known.bankFees, ...freshFees];
  const totalForYear = (y: number) => feesOfYear(feesDone ? allFeesAfterAdd : known.bankFees, y);
  const singleYear = feeYears.length === 1 ? (feeYears[0] ?? null) : null;
  const feesByYearText = listFr(
    feeYears.map(y => `${eur(fees.filter(f => f.date.startsWith(`${y}-`)).reduce((s, f) => s + f.amount, 0))} en ${y}`),
  );
  const totalsByYearText = listFr(feeYears.map(y => `${eur(totalForYear(y))} en ${y}`));

  return (
    <section
      aria-labelledby="statement-insights"
      className="rounded-2xl bg-surface-container p-4"
      data-testid="statement-insights"
    >
      <h3 id="statement-insights" className="text-base font-medium text-on-surface flex items-center gap-2">
        <Sparkles className="w-4 h-4 text-primary shrink-0" aria-hidden="true" /> Ce que Pécule a remarqué
      </h3>
      <ul className="mt-1 divide-y divide-outline-variant">
        {pay && (
          <Row
            name={`paie du ${day(pay.date)}`}
            label="Noter ma paie ensuite"
            done={!!payChosen}
            doneLabel="S'ouvrira après"
            onToggle={() => onChoosePay(payChosen ? null : pay)}
            text={
              <>
                Votre paie du {day(pay.date)} : {eur(pay.amount)}.
              </>
            }
            detail={
              pay.unusual === undefined
                ? `« ${pay.label} »`
                : `${eur(Math.abs(pay.unusual))} de ${pay.unusual > 0 ? "plus que d'habitude : prime, 13e mois ou remboursement ?" : "moins que d'habitude : absence, ou acompte déjà versé ?"}`
            }
          />
        )}
        {prices.map(p => (
          <Row
            key={p.sub.id}
            name={p.sub.name}
            label="Mettre à jour le prix"
            done={!!added[`p-${p.sub.id}`]}
            doneLabel="Prix à jour"
            text={
              <>
                {p.sub.name} : {eur(p.to)} au lieu de {eur(p.from)}.
              </>
            }
            detail={`Prélevé le ${day(p.date)}. L'ancien prix est gardé.`}
            onToggle={() => {
              const done = !!added[`p-${p.sub.id}`];
              onUpdateSubscriptions(prev =>
                prev.map(s =>
                  s.id !== p.sub.id
                    ? s
                    : done
                      ? { ...s, amount: p.from, priceHistory: p.sub.priceHistory }
                      : {
                          ...s,
                          amount: p.to,
                          priceHistory: [...(s.priceHistory ?? []), { date: p.date, amount: p.from }],
                        },
                ),
              );
              mark(`p-${p.sub.id}`, done ? null : p.sub.id);
            }}
          />
        ))}
        {charges.map(c => (
          <Row
            key={c.key}
            name={c.name}
            label="Suivre cet abonnement"
            done={!!added[c.key]}
            doneLabel="Suivi"
            text={
              <>
                {c.name} : {eur(c.amount)}, pas suivi.
              </>
            }
            detail={
              c.repeated
                ? `Revient chaque mois, vu le ${day(c.date)}.`
                : `Prélevé le ${day(c.date)}. Est-ce un abonnement ?`
            }
            onToggle={() => {
              const id = added[c.key];
              if (id) {
                onUpdateSubscriptions(prev => prev.filter(s => s.id !== id));
                mark(c.key, null);
                return;
              }
              const next = crypto.randomUUID();
              onUpdateSubscriptions(prev => [
                ...prev,
                {
                  id: next,
                  name: c.name,
                  amount: c.amount,
                  debitAccount: '',
                  frequency: 'monthly',
                  anchorDate: c.date,
                  active: true,
                },
              ]);
              mark(c.key, next);
            }}
          />
        ))}
        {fees.length > 0 &&
          (freshFees.length > 0 ? (
            <Row
              name="frais de la banque"
              label={singleYear !== null ? `Ajouter au total de ${singleYear}` : 'Ajouter ces frais'}
              done={feesDone}
              doneLabel="Ajoutés"
              text={
                <>
                  Frais de la banque sur ce relevé :{' '}
                  {singleYear !== null ? eur(fees.reduce((s, f) => s + f.amount, 0)) : feesByYearText}.
                </>
              }
              detail={`${singleYear !== null ? `Total noté en ${singleYear} : ${eur(totalForYear(singleYear))}` : `Total noté : ${totalsByYearText}`}. À retrouver dans Pilotage › Abonnements.`}
              onToggle={() => {
                if (added.fees) {
                  const ids = new Set(added.fees.split(' '));
                  onUpdateBankFees(prev => prev.filter(f => !ids.has(f.id)));
                  mark('fees', null);
                  return;
                }
                const next = freshFees.map(f => ({ ...f, id: crypto.randomUUID() }));
                onUpdateBankFees(prev => [...prev, ...next]);
                mark('fees', next.map(f => f.id).join(' '));
              }}
            />
          ) : (
            <li className="py-3 text-sm text-on-surface">
              {singleYear !== null ? (
                <>
                  Frais de la banque sur ce relevé : déjà notés. Total de {singleYear} : {eur(totalForYear(singleYear))}
                  .
                </>
              ) : (
                <>Frais de la banque sur ce relevé : déjà notés ({totalsByYearText}).</>
              )}
            </li>
          ))}
      </ul>
    </section>
  );
};
