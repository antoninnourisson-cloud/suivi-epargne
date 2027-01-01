// « Vérifier mes données » (Paramètres, Sauvegardes et données) : l'historique explique-t-il chaque
// solde ? Le calcul est immédiat, sur les données de l'appareil : ni attente ni panne réseau. Rien
// n'est corrigé d'office, et chaque correction s'annule.
import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, CircleCheck, ListChecks, TriangleAlert } from 'lucide-react';
import type { GlobalAppData } from '../../types';
import type { View } from '../../navigation';
import { auditDocument, type DataGap } from '../../lib/audit/auditDocument';
import { auditSummary, gapText, noteText } from '../../lib/audit/auditText';
import type { CommandResult, CommandState } from '../../lib/commands';
import { isRepairedInBulk, repairGaps } from '../../lib/commands/repair';
import { Button } from '../ui';
import { focusAfterRemoval } from '../focusAfterRemoval';
import { CardSubheading, Hint } from './SettingsCard';

/** Écarts montrés d'un coup : au-delà, la suite est à la demande. */
const SHOWN = 10;
const SCREEN_OF: Record<Extract<DataGap, { kind: 'unreadable' }>['where'], { view: View; label: string }> = {
  account: { view: 'journal', label: 'Ouvrir les mouvements' },
  subscription: { view: 'subscriptions', label: 'Ouvrir les abonnements' },
  donation: { view: 'donations', label: 'Ouvrir les dons' },
};

export const DataCheckPanel: React.FC<{
  doc: Pick<GlobalAppData, 'accounts' | 'closedAccounts' | 'pays' | 'subscriptions' | 'donations'>;
  /** Applique la correction à l'état du moment ; `false` si rien n'a été fait. */
  onRepair: (repair: (state: CommandState) => CommandResult<{ repaired: string[] }>) => boolean;
  onOpen: (view: View) => void;
}> = ({ doc, onRepair, onOpen }) => {
  const [asked, setAsked] = useState(false);
  const [all, setAll] = useState(false);
  const listRef = useRef<HTMLUListElement>(null);
  const resultRef = useRef<HTMLParagraphElement>(null);
  const audit = useMemo(() => (asked ? auditDocument(doc) : null), [asked, doc]);
  const gaps = audit?.gaps ?? [];
  const bulk = gaps.filter(isRepairedInBulk);
  // Le bouton touché disparaît : le focus va à ce qu'il a fait apparaître (WCAG 2.4.3).
  const check = () => {
    setAsked(true);
    setTimeout(() => resultRef.current?.focus(), 0);
  };
  const showAll = () => {
    setAll(true);
    focusAfterRemoval(
      () => listRef.current,
      SHOWN,
      () => resultRef.current,
    );
  };
  const repair = (keys: readonly string[], index: number) => {
    if (onRepair(state => repairGaps(state, { keys })))
      focusAfterRemoval(
        () => listRef.current,
        index,
        () => resultRef.current,
      );
  };

  return (
    <div className="pt-5 mt-5 border-t border-outline-variant">
      <CardSubheading icon={ListChecks}>Vérifier mes données</CardSubheading>
      <Hint className="mt-1">
        Compare chaque solde à l'historique de ses mouvements, et cherche les virements ou les dates incomplets.
      </Hint>
      {!audit && (
        <Button variant="tonal" className="mt-3" onClick={check}>
          Vérifier mes données
        </Button>
      )}
      <p
        ref={resultRef}
        tabIndex={-1}
        role="status"
        className={audit ? 'mt-3 flex items-start gap-2 text-sm text-on-surface' : 'sr-only'}
      >
        {audit && (
          <>
            {gaps.length > 0 ? (
              <TriangleAlert className="w-5 h-5 shrink-0 text-attention" aria-hidden="true" />
            ) : (
              <CircleCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
            )}
            <span>{auditSummary(audit)}</span>
          </>
        )}
      </p>
      {gaps.length > 0 && (
        <ul ref={listRef} aria-label="Écarts trouvés" className="mt-3 space-y-2">
          {gaps.slice(0, all ? undefined : SHOWN).map((g, i) => {
            const t = gapText(g);
            const screen = g.kind === 'unreadable' ? SCREEN_OF[g.where] : null;
            return (
              <li key={g.key} className="rounded-xl bg-surface-container p-3">
                {(g.kind !== 'unreadable' || g.where === 'account') && (
                  <p className="text-xs text-on-surface-variant break-words">{g.name}</p>
                )}
                <p className="text-sm font-medium text-on-surface break-words">{t.title}</p>
                <p className="text-xs text-on-surface-variant mt-0.5">{t.detail}</p>
                {screen ? (
                  <Button
                    variant="outlined"
                    className="mt-2"
                    data-focus-after-removal
                    onClick={() => onOpen(screen.view)}
                  >
                    {screen.label}
                  </Button>
                ) : (
                  t.action && (
                    <Button
                      variant="outlined"
                      className="mt-2"
                      aria-label={`${t.action} : ${g.name}, ${t.title}`}
                      data-focus-after-removal
                      onClick={() => repair([g.key], i)}
                    >
                      {t.action}
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}
      {!all && gaps.length > SHOWN && (
        <Button variant="text" className="mt-2" onClick={showAll}>
          Voir les {gaps.length - SHOWN} autres
        </Button>
      )}
      {bulk.length > 1 && (
        <Button
          variant="tonal"
          className="mt-3"
          onClick={() =>
            repair(
              bulk.map(g => g.key),
              0,
            )
          }
        >
          Tout corriger ({bulk.length})
        </Button>
      )}
      {audit && audit.accounts.length > 0 && (
        <details className="group mt-2">
          <summary className="list-none cursor-pointer min-h-12 flex items-center justify-between gap-3 text-sm font-medium text-primary [&::-webkit-details-marker]:hidden">
            Détail par compte{' '}
            <ChevronDown className="w-5 h-5 shrink-0 transition-transform group-open:rotate-180" aria-hidden="true" />
          </summary>
          <ul className="space-y-2">
            {audit.accounts.map(a => (
              <li key={a.accountId} className="text-sm">
                <p className="text-on-surface break-words">{a.name}</p>
                <p className="text-xs text-on-surface-variant tabular-nums">
                  {[
                    a.movements === 0 ? 'aucun mouvement' : `${a.movements} mouvement${a.movements > 1 ? 's' : ''}`,
                    a.gaps === 0 ? 'aucun écart' : `${a.gaps} écart${a.gaps > 1 ? 's' : ''}`,
                    ...a.notes.map(noteText),
                  ].join(' · ')}
                </p>
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
};
