// « Argent avancé » (Comptes) : frais de travail en attente et un solde par personne, avec un
// message prêt à envoyer. La carte n'existe que s'il y a quelque chose à régler.
import React, { useMemo, useState } from 'react';
import { Check, HandCoins, Pencil, Plus, Send, Trash2 } from 'lucide-react';
import type { Advance, PayRecord } from '../../types';
import { knownPeople, pendingAdvances, personBalances, settleMessage, type PersonBalance } from '../../lib/advances';
import { localTodayISO, parseISODate } from '../../lib/dates';
import { frenchDay } from '../../lib/format';
import { useToast, useUndoableRemove } from '../Toast';
import { Button, Card, IconButton, MoneyText } from '../ui';
import { AdvanceSheet } from './AdvanceSheet';
import { ignore } from '../../lib/ignore';

interface AdvancesCardProps {
  advances: Advance[];
  pays: PayRecord[];
  onUpdate: (update: Advance[] | ((prev: Advance[]) => Advance[])) => void;
}

export const AdvancesCard: React.FC<AdvancesCardProps> = ({ advances, pays, onUpdate }) => {
  const addToast = useToast();
  const removeWithUndo = useUndoableRemove();
  const [sheet, setSheet] = useState<{ advance?: Advance } | null>(null);
  const pending = useMemo(() => pendingAdvances(advances, pays), [advances, pays]);
  const work = pending.filter(a => a.kind === 'work');
  const people = useMemo(() => personBalances(pending), [pending]);

  const settle = (items: Advance[], message: string) => {
    const ids = new Set(items.map(a => a.id));
    const today = localTodayISO();
    onUpdate(prev => prev.map(a => (ids.has(a.id) ? { ...a, settledOn: today } : a)));
    addToast?.({
      message,
      kind: 'success',
      action: {
        label: 'Annuler',
        onClick: () =>
          onUpdate(prev =>
            prev.map(a => {
              if (!ids.has(a.id)) return a;
              const { settledOn: _s, ...open } = a;
              return open;
            }),
          ),
      },
    });
  };
  const send = async (b: PersonBalance) => {
    const text = settleMessage(b);
    if (navigator.share) {
      // Partage refermé sans rien choisir : rien à dire.
      try {
        await navigator.share({ text });
      } catch (e) {
        ignore('partage annulé')(e);
      }
      return;
    }
    try {
      await navigator.clipboard.writeText(text);
      addToast?.({ message: 'Message copié', kind: 'success' });
    } catch {
      addToast?.({ message: 'Copie impossible sur cet appareil', kind: 'error' });
    }
  };
  const save = (a: Advance) => {
    onUpdate(prev => (prev.some(x => x.id === a.id) ? prev.map(x => (x.id === a.id ? a : x)) : [...prev, a]));
    setSheet(null);
  };

  const row = (a: Advance) => (
    <li key={a.id} className="flex items-center gap-1 text-sm">
      <span className="min-w-0 flex-1 text-on-surface">
        {a.label ?? (a.kind === 'work' ? 'Frais' : 'Sans libellé')}{' '}
        <span className="text-on-surface-variant">· {frenchDay(parseISODate(a.date))}</span>
      </span>
      <MoneyText value={a.iOwe ? -a.amount : a.amount} signed={a.kind === 'person'} className="shrink-0" />
      <IconButton
        icon={Pencil}
        label={`Modifier ${a.label ?? a.who ?? 'les frais'}`}
        onClick={() => setSheet({ advance: a })}
      />
      <IconButton
        icon={Trash2}
        tone="danger"
        label={`Supprimer ${a.label ?? a.who ?? 'les frais'}`}
        onClick={() => removeWithUndo(advances, a, onUpdate, 'Ligne supprimée')}
      />
    </li>
  );

  if (pending.length === 0 && !sheet) return null;
  return (
    <>
      {pending.length > 0 && (
        <Card title="Argent avancé" icon={HandCoins} data-testid="advances">
          <div className="space-y-5">
            {work.length > 0 && (
              <section aria-label="Pour votre travail">
                <h4 className="text-base font-medium text-on-surface">
                  Votre travail vous doit <MoneyText value={work.reduce((s, a) => s + a.amount, 0)} />
                </h4>
                <ul className="mt-1">{work.map(row)}</ul>
                <Button variant="tonal" className="mt-1 max-sm:h-12" onClick={() => settle(work, 'Frais remboursés')}>
                  <Check className="w-4 h-4" aria-hidden="true" /> Remboursé
                </Button>
              </section>
            )}
            {people.map(b => (
              <section key={b.who} aria-label={b.who}>
                <h4 className="text-base font-medium text-on-surface">
                  {Math.abs(b.net) < 0.005 ? (
                    <>{b.who} et vous êtes quittes</>
                  ) : b.net > 0 ? (
                    <>
                      {b.who} vous doit <MoneyText value={b.net} />
                    </>
                  ) : (
                    <>
                      Vous devez <MoneyText value={-b.net} /> à {b.who}
                    </>
                  )}
                </h4>
                <ul className="mt-1">{b.items.map(row)}</ul>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button
                    variant="tonal"
                    className="max-sm:h-12"
                    onClick={() => settle(b.items, `Réglé avec ${b.who}`)}
                  >
                    <Check className="w-4 h-4" aria-hidden="true" /> Réglé
                  </Button>
                  {Math.abs(b.net) >= 0.005 && (
                    <Button variant="outlined" className="max-sm:h-12" onClick={() => void send(b)}>
                      <Send className="w-4 h-4" aria-hidden="true" /> Envoyer un message
                    </Button>
                  )}
                </div>
              </section>
            ))}
            <Button variant="text" className="-ml-3 max-sm:h-12" onClick={() => setSheet({})}>
              <Plus className="w-4 h-4" aria-hidden="true" /> Ajouter une ligne
            </Button>
          </div>
        </Card>
      )}
      {sheet && (
        <AdvanceSheet
          advance={sheet.advance}
          people={knownPeople(advances)}
          onSave={save}
          onClose={() => setSheet(null)}
        />
      )}
    </>
  );
};
