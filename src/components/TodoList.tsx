// Carte « À faire » de l'accueil : un seul modèle pour toutes les alertes. Repliée, trois lignes au
// plus, une phrase et une action chacune ; « Voir tout » montre le reste, rangé par échéance
// (lib/todoDue), avec l'explication, la seconde action et « Plus tard ».
import { clockMs } from '../lib/clock';
import React, { useRef, useState } from 'react';
import { CalendarClock } from 'lucide-react';
import { Badge, Button, Card, Chip } from './ui';
import { formatEUR } from '../lib/format';
import type { AlertGain } from '../lib/alerts';
import { localTodayISO } from '../lib/dates';
import { dueLabel, groupTodos, isUrgent, snoozeChoices, type SnoozeChoice } from '../lib/todoDue';
import { focusAfterRemoval } from './focusAfterRemoval';
import { useUndoToast } from './Toast';
import { useTodoSnooze, type TodoSnooze } from './useTodoSnooze';

export interface TodoSpec {
  key: string;
  icon: React.ComponentType<{ className?: string }>;
  /** 'action' = à traiter ; 'info' = à savoir. */
  tone: 'action' | 'info';
  text: React.ReactNode;
  detail?: React.ReactNode;
  primary?: { label: string; onClick: () => void };
  secondary?: { label: string; onClick: () => void };
  /** Contenu déplié sous l'alerte (ex. éditeur de taux). */
  extra?: React.ReactNode;
  /** « Plus tard » : demain, la semaine prochaine, le mois prochain. Absent = pas de « Plus tard » (l'alerte a sa propre sortie). */
  snoozable?: boolean;
  /** Date de retour propre à la tâche (AAAA-MM-JJ), proposée en plus par « Plus tard ». */
  snoozeUntil?: string;
  /** Ce que l'alerte vaut en euros : puce « +39 €/an », et rang dans la liste. */
  gain?: AlertGain;
  /** En tête de son groupe quel que soit son montant (lu par sortAlerts : clôture, retrait prévu, taux, restitution). */
  pinned?: boolean;
  /** Tout en haut de la liste (la paie à répartir). */
  lead?: boolean;
  /** Échéance (AAAA-MM-JJ) : le groupe et la date affichée (« dans 8 jours »). Absent : « Quand vous voulez ». */
  due?: string;
}

const PER: Record<AlertGain['per'], { short: string; long: string }> = {
  an: { short: '/an', long: 'par an' },
  mois: { short: '/mois', long: 'par mois' },
  once: { short: '', long: 'une fois' },
};

/** Puce verte « +39 €/an » : un gain ; le texte complet est lu par les lecteurs d'écran. */
const GainChip: React.FC<{ gain: AlertGain }> = ({ gain }) => {
  const amount = formatEUR(Math.round(gain.amount), 0);
  return (
    <Badge tone="gain" className="whitespace-nowrap">
      <span aria-hidden="true">
        +{amount}
        {PER[gain.per].short}
      </span>
      <span className="sr-only">
        Gain estimé : {amount} {gain.label || PER[gain.per].long}
      </span>
    </Badge>
  );
};

const SHOWN_BY_DEFAULT = 3;

/** Ce que la ligne repliée ne montre pas. */
const hasMore = (i: TodoSpec) => !!(i.detail || i.secondary || i.snoozable);

/**
 * `snooze` : les reports tenus par l'écran ; absent : ceux de la liste. `note` : à droite du titre,
 * où en est la routine du mois.
 */
export const TodoList: React.FC<{ items: TodoSpec[]; snooze?: TodoSnooze; note?: string }> = ({
  items,
  snooze,
  note,
}) => {
  const own = useTodoSnooze();
  const { isSnoozed, snooze: postpone, wake } = snooze ?? own;
  const undoToast = useUndoToast();
  const listRef = useRef<HTMLDivElement>(null);
  const [asking, setAsking] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const today = localTodayISO();
  const visible = items.filter(i => !isSnoozed(i.key));
  if (visible.length === 0) return null;
  // Par échéance ; à date égale : épinglées, puis actions avant informations, puis la plus
  // grosse somme en euros. Repliée, la liste montre les premières, sans titres de groupe.
  const groups = groupTodos(visible, today);
  const first = groups.flatMap(g => g.items).slice(0, SHOWN_BY_DEFAULT);
  const folded = [{ key: 'first', title: '', items: first }];
  const shown = (showAll ? groups : folded).flatMap(g => g.items);
  const putOff = (item: TodoSpec, choice: SnoozeChoice) => {
    setAsking(null);
    postpone(item.key, choice.until);
    focusAfterRemoval(() => listRef.current, shown.indexOf(item));
    undoToast(`Tâche reportée : ${choice.label.toLowerCase()}`, () => wake(item.key));
  };

  return (
    <Card variant="filled" padding="none" aria-labelledby="todo-title" className="px-3 pb-2 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 px-2 py-3">
        <h3 id="todo-title" className="text-base font-medium text-on-surface flex items-center gap-2">
          À faire
          <span className="min-w-6 h-6 px-2 rounded-full bg-primary text-on-primary text-xs font-medium tabular-nums inline-flex items-center justify-center">
            <span aria-hidden="true">{visible.length}</span>
            <span className="sr-only">{`${visible.length} élément${visible.length > 1 ? 's' : ''}`}</span>
          </span>
        </h3>
        {note && <p className="text-sm text-on-surface-variant tabular-nums">{note}</p>}
      </div>
      <div id="todo-list" ref={listRef}>
        {(showAll ? groups : folded).map(g => (
          <React.Fragment key={g.key}>
            {g.title && (
              <h4 id={`todo-group-${g.key}`} className="px-2 pt-3 pb-2 text-sm font-medium text-on-surface-variant">
                {g.title}
              </h4>
            )}
            <ul className="space-y-2" aria-labelledby={g.title ? `todo-group-${g.key}` : 'todo-title'}>
              {g.items.map(item => (
                <TodoRow
                  key={item.key}
                  item={item}
                  today={today}
                  full={showAll}
                  asking={asking === item.key}
                  onAsk={() => setAsking(k => (k === item.key ? null : item.key))}
                  onPostpone={choice => putOff(item, choice)}
                />
              ))}
            </ul>
          </React.Fragment>
        ))}
      </div>
      {(visible.length > SHOWN_BY_DEFAULT || first.some(hasMore)) && (
        <div className="mt-1 flex justify-center">
          <Button
            variant="text"
            onClick={() => {
              setAsking(null);
              setShowAll(s => !s);
            }}
            aria-expanded={showAll}
            aria-controls="todo-list"
          >
            {showAll ? 'Voir moins' : visible.length > SHOWN_BY_DEFAULT ? `Voir tout (${visible.length})` : 'Voir plus'}
          </Button>
        </div>
      )}
    </Card>
  );
};

/** Une tâche. Repliée : sa phrase, sa date, ce qu'elle rapporte et son action. `full` : tout. */
const TodoRow: React.FC<{
  item: TodoSpec;
  today: string;
  full: boolean;
  asking: boolean;
  onAsk: () => void;
  onPostpone: (choice: SnoozeChoice) => void;
}> = ({ item, today, full, asking, onAsk, onPostpone }) => {
  const isAction = item.tone === 'action';
  const secondary = full ? item.secondary : undefined;
  const snoozable = full && item.snoozable;
  return (
    <li className="px-4 py-3 rounded-xl bg-surface-container-lowest dark:bg-surface-container-low text-sm">
      <div className="flex items-start gap-3">
        <item.icon
          className={`w-5 h-5 shrink-0 ${isAction ? 'text-primary' : 'text-on-surface-variant'}`}
          aria-hidden="true"
        />
        <div className="grow min-w-0">
          <p tabIndex={-1} data-focus-after-removal className="font-medium text-on-surface break-words outline-none">
            {item.text}
          </p>
          {full && item.detail && <p className="text-xs mt-1 text-on-surface-variant">{item.detail}</p>}
          {(item.primary || secondary || snoozable || item.due || item.gain) && (
            // Action principale d'abord, puis la date et le gain sur la même ligne, puis les actions
            // discrètes ; à 412 px, tout passe à la ligne proprement, cibles de 48 px.
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
              {item.primary && (
                <Button size="sm" variant={isAction ? 'filled' : 'tonal'} onClick={item.primary.onClick}>
                  {item.primary.label}
                </Button>
              )}
              {item.due && (
                <p
                  className={`flex items-center gap-1 text-xs font-medium ${isUrgent(item, today) ? 'text-primary' : 'text-on-surface-variant'}`}
                  data-testid="todo-due"
                >
                  <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  {dueLabel(item.due, today)}
                </p>
              )}
              {item.gain && <GainChip gain={item.gain} />}
              {secondary && (
                <Button size="sm" variant="text" onClick={secondary.onClick}>
                  {secondary.label}
                </Button>
              )}
              {snoozable && (
                <Button
                  size="sm"
                  variant="text"
                  className="ml-auto text-on-surface-variant!"
                  aria-expanded={asking}
                  onClick={onAsk}
                >
                  Plus tard
                </Button>
              )}
            </div>
          )}
          {asking && (
            <div role="group" aria-label="Me le redemander" className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-xs text-on-surface-variant" aria-hidden="true">
                Me le redemander :
              </span>
              {snoozeChoices(item, clockMs()).map(c => (
                <Chip key={c.label} kind="suggestion" onClick={() => onPostpone(c)}>
                  {c.label}
                </Chip>
              ))}
            </div>
          )}
        </div>
      </div>
      {item.extra && <div className="mt-3">{item.extra}</div>}
    </li>
  );
};
