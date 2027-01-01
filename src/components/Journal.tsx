// ================================================
// FILE: src/components/Journal.tsx
// Journal des modifications : tous les mouvements (votre part, part des parents,
// valorisations, soldes initiaux), changements de taux et restitution, du plus récent au
// plus ancien. Un seul champ de recherche, qui se cumule avec les filtres ; toucher une ligne
// ouvre son détail et ses actions (journal/EntrySheet). Dans Comptes › Mouvements, « Faire un
// virement » et les échéances récurrentes (toolsSlot) viennent avant la liste.
// ================================================
import { clockDate } from '../lib/clock';
import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { SavingsAccount, ParentalRestitution } from '../types';
import { formatEUR, formatSignedEUR, slashDay } from '../lib/format';
import { formatISODay as formatISODayLocal } from '../lib/dates';
import { ChevronDown, FileSpreadsheet, History } from 'lucide-react';
import { movementsCsvRows } from '../lib/yearClosing';
import { downloadCsv } from '../services/fileDownload';
import { useToast } from './Toast';
import { findCancellingGroups, CancellingGroup } from '../lib/accountOps';
import type { MovementNature } from '../lib/commands';
import { ownNet } from '../lib/movementSearch';
import { hasParentalHistory } from '../lib/parentalMode';
import { focusAfterRemoval } from './focusAfterRemoval';
import { EntrySheet } from './journal/EntrySheet';
import { InterestQuestion } from './journal/InterestQuestion';
import { JournalFilterBar } from './journal/JournalFilterBar';
import {
  entriesToAsk,
  filterEntries,
  isFiltered,
  journalEntries,
  movementKey,
  NO_FILTER,
  yearsOf,
  type JournalFilters,
} from './journal/journalEntries';
import { NATURE } from './journal/natures';
import type { JournalTarget } from './journal/target';
import { Badge, Button, EmptyState, ListItem, MoneyText, PageHeader, Section, TextField } from './ui';

interface Props {
  accounts: SavingsAccount[];
  /** Comptes supprimés de Pécule : dans l'export seulement. */
  closedAccounts?: SavingsAccount[];
  restitution?: ParentalRestitution;
  onDeleteMovement: (accountId: string, movementId: string) => void;
  onRenameMovement: (accountId: string, movementId: string, currentLabel: string) => void;
  onRevertRate: (accountId: string, entryDate: string) => void;
  onRemoveCancelling: (groups: CancellingGroup[]) => void;
  trackingStartDate?: string;
  onSetTrackingStart: (date: string | undefined) => void;
  onSetNature: (accountId: string, movementId: string, nature: MovementNature) => void;
  /** Comptes › Mouvements : « Faire un virement » et échéances récurrentes, entre l’en-tête et le journal. */
  toolsSlot?: React.ReactNode;
  /** Venu de la loupe : ce mouvement ouvert, ou cette recherche. Lu à l'arrivée seulement. */
  target?: JournalTarget | null;
  onTargetTaken?: () => void;
}

/** Lignes montrées d'abord (cinq écrans de téléphone), puis à chaque « Afficher plus » : ouvrir la liste ne fige pas l'écran. */
const FIRST = 60;
const PAGE = 150;
/** L'écran remonte en haut et prend le focus à son arrivée : le mouvement cherché s'ouvre juste après. */
const ARRIVAL_MS = 150;
const SEARCH_ID = 'journal-search';
const rowId = (key: string) => `journal-${key}`;

export const Journal: React.FC<Props> = ({
  accounts,
  closedAccounts,
  restitution,
  onDeleteMovement,
  onRenameMovement,
  onRevertRate,
  onRemoveCancelling,
  trackingStartDate,
  onSetTrackingStart,
  onSetNature,
  toolsSlot,
  target,
  onTargetTaken,
}) => {
  // Les parents n'apparaissent (filtre, sous-titre) que s'ils ont compté : capital, mouvements ou restitution.
  const withParents = useMemo(() => hasParentalHistory(accounts, restitution), [accounts, restitution]);
  const entries = useMemo(() => journalEntries(accounts, restitution), [accounts, restitution]);
  const [aimed] = useState(() =>
    target?.kind === 'movement' ? movementKey(target.accountId, target.movementId) : null,
  );
  const [filters, setFilters] = useState<JournalFilters>(() =>
    target?.kind === 'search' ? { ...NO_FILTER, query: target.query } : NO_FILTER,
  );
  const [limit, setLimit] = useState(
    () =>
      FIRST +
      Math.max(
        0,
        entries.findIndex(e => e.key === aimed),
      ),
  );
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [showCleanup, setShowCleanup] = useState(false);
  const [trackingDraft, setTrackingDraft] = useState(() => trackingStartDate || formatISODayLocal(clockDate()));
  // Date changée ailleurs (« Annuler » du message, autre appareil) : le champ la reprend.
  const [shownStart, setShownStart] = useState(trackingStartDate);
  if (shownStart !== trackingStartDate) {
    setShownStart(trackingStartDate);
    setTrackingDraft(trackingStartDate || formatISODayLocal(clockDate()));
  }
  const addToast = useToast();
  const exportMovements = () => {
    downloadCsv(
      `pecule-mouvements-${formatISODayLocal(clockDate())}.csv`,
      movementsCsvRows({ accounts, closedAccounts }),
    );
    addToast?.({
      message: "Fichier créé pour Excel ou Google Sheets. Il n'est pas chiffré : gardez-le à l'abri.",
      kind: 'success',
    });
  };
  const cancelling = useMemo(() => findCancellingGroups(accounts), [accounts]);
  const cancellingCount = cancelling.reduce((n, g) => n + g.movements.length, 0);

  // La liste suit la frappe sans la retenir : chaque lettre s'affiche d'abord, les lignes juste après.
  const asked = useDeferredValue(filters);
  const shown = useMemo(() => filterEntries(entries, asked), [entries, asked]);
  const net = useMemo(() => {
    const moves = shown.flatMap(e => (e.movement ? [{ m: e.movement }] : []));
    return isFiltered(asked) && moves.length > 0 ? ownNet(moves) : null;
  }, [shown, asked]);
  const years = useMemo(() => yearsOf(entries), [entries]);
  const toAsk = useMemo(() => entriesToAsk(entries), [entries]);
  const question = toAsk[0];

  const listRef = useRef<HTMLUListElement>(null);
  const opened = entries.find(e => e.key === openKey);
  // Ligne supprimée depuis son détail : la feuille se ferme, et le focus va à la ligne voisine.
  const openedAt = useRef(0);
  const open = (key: string, at: number) => {
    openedAt.current = at;
    setOpenKey(key);
  };
  const gone = openKey !== null && !opened;
  useEffect(() => {
    if (!gone) return;
    setOpenKey(null);
    focusAfterRemoval(
      () => listRef.current,
      openedAt.current,
      () => document.getElementById(SEARCH_ID),
    );
  }, [gone]);

  const hasTarget = !!target;
  useEffect(() => {
    if (hasTarget) onTargetTaken?.();
  }, [hasTarget, onTargetTaken]);
  useEffect(() => {
    if (!aimed) return;
    const timer = setTimeout(() => {
      const row = document.getElementById(rowId(aimed));
      if (!row) return;
      row.scrollIntoView({ block: 'center' });
      row.querySelector('button')?.focus({ preventScroll: true });
      openedAt.current = [...(row.parentElement?.children ?? [])].indexOf(row);
      setOpenKey(aimed);
    }, ARRIVAL_MS);
    return () => clearTimeout(timer);
  }, [aimed]);

  return (
    <div className="space-y-6 animate-fade-in">
      <PageHeader title="Journal" subtitle="Tout ce qui a changé sur vos comptes, du plus récent au plus ancien." />

      {toolsSlot}

      <details
        className="group rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low"
        open={!!trackingStartDate}
      >
        <summary className="list-none cursor-pointer min-h-12 px-4 py-3 flex items-center justify-between gap-3 text-sm font-medium text-on-surface [&::-webkit-details-marker]:hidden">
          {trackingStartDate
            ? `Suivi de l'épargne reparti du ${slashDay(trackingStartDate)}`
            : "Repartir de zéro pour le suivi de l'épargne"}
          <ChevronDown
            className="w-5 h-5 shrink-0 text-on-surface-variant transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="px-4 pb-4 space-y-3 text-sm text-on-surface-variant">
          <p>
            Seuls les mouvements à partir de cette date comptent dans « Placé depuis la paie », le taux d'épargne et les
            bilans. Vos soldes, leur historique et les intérêts ne changent pas, et rien n'est effacé.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <TextField
              label="Point de départ du suivi"
              type="date"
              value={trackingDraft}
              onChange={e => setTrackingDraft(e.target.value)}
              className="w-full sm:w-60"
            />
            <Button
              variant="tonal"
              onClick={() => {
                if (trackingDraft) onSetTrackingStart(trackingDraft);
              }}
            >
              {trackingStartDate ? 'Changer la date' : 'Repartir de cette date'}
            </Button>
            {trackingStartDate && (
              <Button variant="text" onClick={() => onSetTrackingStart(undefined)}>
                Retirer le point de départ
              </Button>
            )}
          </div>
          <p className="text-xs">
            Pour un seul mouvement qui n'était pas de l'épargne (correction, argent qui n'a fait que passer), touchez
            plutôt sa ligne, puis « Pas de l'épargne ».
          </p>
        </div>
      </details>

      {cancellingCount > 0 && (
        <section className="p-4 rounded-2xl bg-surface-container text-on-surface space-y-3">
          <p className="text-sm font-medium">
            {cancellingCount} mouvements s'annulent entre eux (même compte, même jour) : sans effet sur vos soldes, sans
            doute des tests.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outlined" aria-expanded={showCleanup} onClick={() => setShowCleanup(v => !v)}>
              {showCleanup ? 'Masquer' : 'Voir'}
            </Button>
            <Button variant="filled" onClick={() => onRemoveCancelling(cancelling)}>
              Les supprimer
            </Button>
          </div>
          {showCleanup && (
            <ul className="text-sm space-y-1">
              {cancelling.map(g => (
                <li key={g.accountId + g.date}>
                  <b className="font-medium">
                    {slashDay(g.date)} · {g.accountName}
                  </b>{' '}
                  :{' '}
                  {g.movements.map(m => `${m.label} (${m.type === 'IN' ? '+' : '−'}${formatEUR(m.amount)})`).join(', ')}
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {question?.account && question.movement && (
        <InterestQuestion
          size="lg"
          title={
            <>
              {question.title} · <MoneyText value={question.amount ?? 0} /> · {question.account.name}
              {toAsk.length > 1 && ` (1 sur ${toAsk.length})`}
            </>
          }
          onAnswer={nature => onSetNature(question.account?.id ?? '', question.movement?.id ?? '', nature)}
        />
      )}

      <JournalFilterBar
        searchId={SEARCH_ID}
        filters={filters}
        onChange={next => {
          setFilters(next);
          setLimit(FIRST);
        }}
        accounts={accounts}
        years={years}
        withParents={withParents}
      />

      <Section>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <p className="text-sm text-on-surface-variant" role="status">
            {shown.length} entrée{shown.length > 1 ? 's' : ''}
            {net !== null && (
              <>
                {' '}
                · solde net <b className="font-medium text-on-surface whitespace-nowrap">{formatSignedEUR(net)}</b>
              </>
            )}
          </p>
          {accounts.some(a => a.movements.length > 0) && (
            <Button variant="text" className="-mr-3" onClick={exportMovements}>
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" /> Vers un tableur
            </Button>
          )}
        </div>
        {shown.length === 0 ? (
          <EmptyState
            icon={History}
            title="Rien à afficher"
            action={
              entries.length > 0 ? (
                <Button variant="tonal" onClick={() => setFilters(NO_FILTER)}>
                  Tout afficher
                </Button>
              ) : undefined
            }
          >
            {entries.length === 0
              ? 'Vos mouvements apparaîtront ici dès le premier dépôt.'
              : 'Aucune entrée ne correspond à cette recherche et à ces filtres.'}
          </EmptyState>
        ) : (
          <ul ref={listRef} className="divide-y divide-outline-variant">
            {shown.slice(0, limit).map((e, at) => {
              const nature = NATURE[e.kind];
              return (
                <ListItem
                  key={e.key}
                  id={rowId(e.key)}
                  className={e.key === aimed ? 'bg-secondary-container' : ''}
                  onOpen={() => open(e.key, at)}
                  headline={e.title}
                  supporting={
                    <span className="flex flex-wrap items-center gap-x-2">
                      <time dateTime={e.date}>{slashDay(e.date)}</time>
                      {e.account && <span>{e.account.name}</span>}
                      {nature.label && <Badge tone={nature.tone}>{nature.label}</Badge>}
                    </span>
                  }
                  trailing={e.amount !== undefined ? <MoneyText value={e.amount} signed tone={e.tone} /> : undefined}
                />
              );
            })}
          </ul>
        )}
      </Section>
      {shown.length > limit && (
        <Button variant="outlined" className="w-full" onClick={() => setLimit(l => l + PAGE)}>
          Afficher plus ({shown.length - limit} restante{shown.length - limit > 1 ? 's' : ''})
        </Button>
      )}
      {opened && (
        <EntrySheet
          entry={opened}
          onClose={() => setOpenKey(null)}
          onDelete={onDeleteMovement}
          onRename={onRenameMovement}
          onSetNature={onSetNature}
          onRevertRate={onRevertRate}
        />
      )}
    </div>
  );
};
