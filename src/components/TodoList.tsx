// Carte « À faire » de l'accueil : un seul modèle pour toutes les alertes (une phrase, une
// action principale, « Plus tard »), les deux plus proches d'abord, le reste derrière
// « Voir tout », rangé par échéance (lib/todoDue).
import { clockMs } from '../lib/clock';
import React, { useState } from 'react';
import { lsGet, lsSet } from '../lib/storage';
import { CalendarClock, ChevronDown, ListTodo } from 'lucide-react';
import { Button, Card, Chip } from './ui';
import { formatEUR } from '../lib/format';
import type { AlertGain } from '../lib/alerts';
import { localTodayISO } from '../lib/dates';
import { dueLabel, groupTodos, isUrgent, snoozeChoices } from '../lib/todoDue';
import { storageKey } from '../lib/storageKeys';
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
    <span
      className="inline-flex items-center h-6 px-2 rounded-sm bg-gain-container text-on-gain-container text-xs font-medium tabular-nums whitespace-nowrap"
      data-testid="gain-chip"
    >
      <span aria-hidden="true">
        +{amount}
        {PER[gain.per].short}
      </span>
      <span className="sr-only">
        Gain estimé : {amount} {gain.label || PER[gain.per].long}
      </span>
    </span>
  );
};

const OPEN_KEY = storageKey('todoOpen');
const SHOWN_BY_DEFAULT = 2;

/** `snooze` : les reports tenus par l'écran, qui en a besoin pour son ordre ; absent : ceux de la liste. */
export const TodoList: React.FC<{ items: TodoSpec[]; snooze?: TodoSnooze }> = ({ items, snooze }) => {
  const own = useTodoSnooze();
  const { isSnoozed, snooze: postpone } = snooze ?? own;
  const [asking, setAsking] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [open, setOpen] = useState(() => lsGet(OPEN_KEY) !== '0');
  const today = localTodayISO();
  const visible = items.filter(i => !isSnoozed(i.key));
  if (visible.length === 0) return null;
  // Par échéance ; à date égale : épinglées, puis actions avant informations, puis la plus
  // grosse somme en euros. Repliée, la liste montre les deux premières, sans titres de groupe.
  const groups = groupTodos(visible, today);
  const folded = [{ key: 'first', title: '', items: groups.flatMap(g => g.items).slice(0, SHOWN_BY_DEFAULT) }];

  const toggle = () =>
    setOpen(o => {
      lsSet(OPEN_KEY, o ? '0' : '1');
      return !o;
    });
  const count = `${visible.length} élément${visible.length > 1 ? 's' : ''}`;

  return (
    <Card variant="filled" padding="none" aria-labelledby="todo-title">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-controls="todo-list"
        className="w-full flex items-center justify-between gap-3 px-5 py-4 sm:px-6 text-left rounded-2xl hover:bg-on-surface/4 transition-colors"
      >
        <span className="flex items-center gap-2 min-w-0">
          <ListTodo className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" />
          <span id="todo-title" className="text-base font-medium text-on-surface">
            À faire
          </span>
          <span className="min-w-6 h-6 px-2 rounded-full bg-primary text-on-primary text-xs font-medium tabular-nums inline-flex items-center justify-center">
            <span aria-hidden="true">{visible.length}</span>
            <span className="sr-only">{count}</span>
          </span>
        </span>
        <ChevronDown
          className={`w-5 h-5 shrink-0 text-on-surface-variant transition-transform ${open ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div id="todo-list" className="px-3 pb-3 sm:px-4 sm:pb-4">
          {(showAll ? groups : folded).map(g => (
            <React.Fragment key={g.key}>
              {g.title && (
                <h3 id={`todo-group-${g.key}`} className="px-2 pt-3 pb-2 text-sm font-medium text-on-surface-variant">
                  {g.title}
                </h3>
              )}
              <ul className="space-y-2" aria-labelledby={g.title ? `todo-group-${g.key}` : undefined}>
                {g.items.map(item => {
                  const isAction = item.tone === 'action';
                  return (
                    <li
                      key={item.key}
                      className="p-4 rounded-xl bg-surface-container-lowest dark:bg-surface-container-low text-sm"
                    >
                      <div className="flex flex-wrap items-start gap-3">
                        <span
                          className={`w-9 h-9 shrink-0 rounded-full flex items-center justify-center ${isAction ? 'bg-primary-container text-on-primary-container' : 'bg-surface-container-high text-on-surface-variant'}`}
                        >
                          <item.icon className="w-[18px] h-[18px]" aria-hidden="true" />
                        </span>
                        <div className="flex-1 min-w-48 pt-1.5">
                          <p className="font-medium text-on-surface">{item.text}</p>
                          {item.due && (
                            <p
                              className={`mt-1 flex items-center gap-1 text-xs font-medium ${isUrgent(item, today) ? 'text-primary' : 'text-on-surface-variant'}`}
                              data-testid="todo-due"
                            >
                              <CalendarClock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                              {dueLabel(item.due, today)}
                            </p>
                          )}
                          {item.gain && (
                            <p className="mt-1.5">
                              <GainChip gain={item.gain} />
                            </p>
                          )}
                          {item.detail && <p className="text-xs mt-1 text-on-surface-variant">{item.detail}</p>}
                        </div>
                      </div>
                      {(item.primary || item.secondary || item.snoozable) && (
                        // Action principale pleine d'abord, puis les actions discrètes ; à 412 px, trois
                        // boutons passent à la ligne proprement, alignés à gauche, cibles de 48 px.
                        <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1">
                          {item.primary && (
                            <Button size="sm" variant="filled" className="px-5!" onClick={item.primary.onClick}>
                              {item.primary.label}
                            </Button>
                          )}
                          {item.secondary && (
                            <Button size="sm" variant="text" onClick={item.secondary.onClick}>
                              {item.secondary.label}
                            </Button>
                          )}
                          {item.snoozable && (
                            <Button
                              size="sm"
                              variant="text"
                              className="ml-auto text-on-surface-variant!"
                              aria-expanded={asking === item.key}
                              onClick={() => setAsking(k => (k === item.key ? null : item.key))}
                            >
                              Plus tard
                            </Button>
                          )}
                        </div>
                      )}
                      {asking === item.key && (
                        <div
                          role="group"
                          aria-label="Me le redemander"
                          className="mt-2 flex flex-wrap items-center gap-2"
                        >
                          <span className="text-xs text-on-surface-variant" aria-hidden="true">
                            Me le redemander :
                          </span>
                          {snoozeChoices(item, clockMs()).map(c => (
                            <Chip
                              key={c.label}
                              kind="suggestion"
                              className="max-sm:h-12"
                              onClick={() => {
                                setAsking(null);
                                postpone(item.key, c.until);
                              }}
                            >
                              {c.label}
                            </Chip>
                          ))}
                        </div>
                      )}
                      {item.extra && <div className="mt-3">{item.extra}</div>}
                    </li>
                  );
                })}
              </ul>
            </React.Fragment>
          ))}
          {visible.length > SHOWN_BY_DEFAULT && (
            <div className="mt-2 flex justify-center">
              <Button variant="text" onClick={() => setShowAll(s => !s)} aria-expanded={showAll}>
                {showAll ? 'Voir moins' : `Voir tout (${visible.length})`}
              </Button>
            </div>
          )}
        </div>
      )}
    </Card>
  );
};
