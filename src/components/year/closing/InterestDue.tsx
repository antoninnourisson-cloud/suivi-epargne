// Intérêts à saisir : le calcul de Pécule, le montant de la banque, l'écart et le mouvement déjà noté.
import React from 'react';
import { parseISODate } from '../../../lib/dates';
import { ESTIMATED_NOTE } from '../../../lib/finance';
import { frenchDay } from '../../../lib/format';
import {
  creditedText,
  interestEntry,
  interestGap,
  likelyNoted,
  type ClosingInterestLine,
} from '../../../lib/yearClosingSheet';
import { eur2 } from './closingFields';
import { ConfirmBox } from './ConfirmBox';
import { MoneyField } from './MoneyField';
import { RereadNote } from './RereadNote';
import type { ClosingForm } from './useYearClosingForm';

export const InterestDue: React.FC<{ form: ClosingForm; line: ClosingInterestLine }> = ({ form, line: l }) => {
  const { model, drafts, edit, year } = form;
  const { amount: credited, entered, noted } = interestEntry(model, l, drafts);
  const typed = drafts.credited[l.accountId] !== undefined;
  const gap = credited !== null && !noted ? interestGap(l.computed, credited, l.taxed) : null;
  // Un mouvement déjà noté ressemble à ces intérêts : c'est à l'utilisateur de le dire.
  const likely = noted ?? likelyNoted(model, l, drafts);
  return (
    <>
      <p className="text-sm text-on-surface-variant">
        Calculé par Pécule{l.taxNote ? `, ${l.taxNote}` : ''} :{' '}
        <span className="font-medium text-on-surface tabular-nums">{eur2(l.computed)}</span>
        {l.estimated && ESTIMATED_NOTE}
      </p>
      {/* La case : cochée dès qu'un montant est retenu ; inutile si le solde saisi à l'étape 1 les comprend. */}
      {!noted && (
        <MoneyField
          label="Crédité par la banque"
          name={`Crédité par la banque, ${l.name}`}
          typed={typed}
          text={drafts.credited[l.accountId] ?? creditedText(credited ?? l.computed)}
          onText={t => edit('credited', l.accountId, t)}
          onClear={() => edit('credited', l.accountId, null)}
          aside={
            (typed || !entered) && (
              <ConfirmBox
                label="C'est juste"
                name={l.name}
                checked={typed && credited !== null}
                onToggle={on =>
                  edit(
                    'credited',
                    l.accountId,
                    on ? (drafts.credited[l.accountId] ?? creditedText(credited ?? l.computed)) : null,
                  )
                }
              />
            )
          }
        />
      )}
      {likely && (
        <div data-likely-interest={l.accountId}>
          <p className="text-sm text-on-surface break-words">
            « {likely.label} », {eur2(likely.amount)}, est déjà noté le {frenchDay(parseISODate(likely.date))}.
          </p>
          <label className="flex items-center gap-2 min-h-12 text-sm text-on-surface cursor-pointer">
            <input
              type="checkbox"
              className="w-5 h-5 shrink-0 accent-primary"
              checked={!!noted}
              aria-label={`Ce sont ces intérêts, ${l.name}`}
              onChange={e => edit('claims', l.accountId, e.target.checked ? likely.id : null)}
            />
            Ce sont ces intérêts
          </label>
          {noted && (
            <p className="text-sm text-on-surface-variant">
              Il sera rangé dans les intérêts {year}, au 31 décembre, et ne comptera plus comme de l'argent mis de côté.
              Rien ne s'ajoute à votre solde.
            </p>
          )}
        </div>
      )}
      {!noted && !typed && entered && (
        <p className="text-sm text-on-surface-variant">
          Compris dans le solde que vous avez saisi ou coché à l'étape des soldes.
        </p>
      )}
      <RereadNote
        line={model.balances.find(b => b.accountId === l.accountId && b.reread?.withInterest)}
        shown
        text={day =>
          `Solde relu à la banque le ${day} : il comprend déjà ces intérêts et ne changera pas. Sinon, passez d'abord par « Actualiser ».`
        }
      />
      {gap?.text && (
        <p className="text-sm text-on-surface" aria-live="polite" data-gap={l.accountId}>
          <span className="font-medium">{gap.text}.</span>
          {gap.causes && <span className="text-on-surface-variant"> {gap.causes}</span>}
        </p>
      )}
    </>
  );
};
