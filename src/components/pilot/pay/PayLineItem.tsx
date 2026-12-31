// Une ligne à cocher de la répartition : case, montant corrigeable, compte crédité.
import React from 'react';
import type { PayChecklistLine } from '../../../types';
import { placementReason } from '../../../lib/pilotView';
import { parseAmount } from '../../../lib/payDraft';
import { isProjectsReduced } from '../../../lib/payDraftPlan';
import { MoneyText } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';

export const PayLineItem: React.FC<{ line: PayChecklistLine; plan: PayForm['plan']; ids: string }> = ({
  line: l,
  plan,
  ids,
}) => {
  const { doneBefore, rowOf, patchRow, dist, frozen, allocation, savingAccounts } = plan;
  const before = doneBefore[l.key];
  const row = rowOf(l);
  const invalid = !before && parseAmount(row.amount) === null;
  const checkId = `${ids}-c-${l.key}`;
  const statusId = `${ids}-s-${l.key}`;
  const placement = l.kind === 'saving' ? dist.steps.find(st => !st.alert && st.accountId === l.accountId) : undefined;
  const reason = placement && !frozen ? placementReason(placement, dist.customSplit) : undefined;
  return (
    <li className="py-2">
      <div className="flex items-start gap-3">
        <input
          id={checkId}
          type="checkbox"
          checked={!!before || row.checked}
          disabled={!!before}
          onChange={e => patchRow(l, { checked: e.target.checked })}
          aria-describedby={statusId}
          className="mt-3 w-5 h-5 shrink-0 accent-primary cursor-pointer disabled:cursor-not-allowed"
        />
        <div className="flex-1 min-w-0">
          <label
            htmlFor={checkId}
            className="block min-h-12 py-2.5 text-sm font-medium text-on-surface cursor-pointer break-words"
          >
            {l.label}
            {reason && <span className="block text-xs font-normal text-on-surface-variant mt-0.5">{reason}</span>}
          </label>
          <p
            id={statusId}
            className={`text-xs ${before ? 'text-primary' : invalid ? 'text-error' : 'text-on-surface-variant'}`}
          >
            {before ? (
              <>
                Déjà fait : <MoneyText value={before.amount} />
              </>
            ) : invalid ? (
              'Montant non reconnu (exemple : 1 234,56)'
            ) : (
              <>
                Conseillé : <MoneyText value={l.amount} />
                {l.key === 't:projects' && !frozen && isProjectsReduced(allocation.plannedProjects, l.amount) && (
                  <>
                    {' '}
                    (prévu <MoneyText value={allocation.plannedProjects} />)
                  </>
                )}
              </>
            )}
          </p>
          {!before && l.kind === 'saving' && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              {savingAccounts.length > 1 && (
                <label className="flex items-center gap-2 text-sm text-on-surface-variant">
                  sur
                  <select
                    value={row.accountId ?? ''}
                    onChange={e => patchRow(l, { accountId: e.target.value })}
                    aria-label={`Compte crédité pour ${l.label}`}
                    className="h-12 sm:h-10 px-2 rounded-xs bg-transparent border border-outline text-sm text-on-surface"
                  >
                    {savingAccounts.map(a => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label className="inline-flex items-center gap-2 min-h-12 sm:min-h-8 text-xs text-on-surface-variant cursor-pointer">
                <input
                  type="checkbox"
                  checked={row.already}
                  onChange={e => patchRow(l, { already: e.target.checked })}
                  className="w-4 h-4 accent-primary"
                />
                Déjà enregistré (ne pas l'ajouter une seconde fois)
              </label>
            </div>
          )}
        </div>
        {!before && (
          <label className="flex items-center gap-1 shrink-0 pt-1">
            <span className="sr-only">Montant fait pour {l.label}</span>
            <input
              type="text"
              inputMode="decimal"
              value={row.amount}
              onChange={e => patchRow(l, { amount: e.target.value })}
              aria-invalid={invalid || undefined}
              className="w-24 h-12 sm:h-10 px-2 text-right text-sm tabular-nums font-medium rounded-xs bg-transparent border border-outline text-on-surface hover:border-on-surface focus:border-primary focus:border-2 outline-none aria-[invalid=true]:border-error aria-[invalid=true]:border-2"
            />
            <span className="text-sm text-on-surface-variant" aria-hidden="true">
              €
            </span>
          </label>
        )}
      </div>
    </li>
  );
};
