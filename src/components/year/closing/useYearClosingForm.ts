// La saisie de la clôture : modèle de l'année, brouillons, enregistrement et fermeture.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { formatISODay } from '../../../lib/dates';
import {
  buildClosingSheet,
  closingQuestion,
  confirmedAmounts,
  restoreDrafts,
  stepHasDraft,
  stillToTick,
  type ClosingSheetModel,
} from '../../../lib/yearClosingSheet';
import type { YearClosingInput } from '../../../lib/commands';
import { useTodayDate } from '../../../hooks/useToday';
import type { GlobalAppData } from '../../../types';
import { emptyDialog, type DialogState } from '../../Dialog';
import {
  accountBeingRead,
  editDraft,
  emptyClosingEntry,
  listenToReadings,
  isClosingEntryEmpty,
  loadClosingEntry,
  saveClosingEntry,
  type ClosingEntry,
  type TextField as DraftField,
} from '../closingDrafts';
import { pendingSave, savedSentence, type YearGoalChange } from './closingSave';
import { valueStep } from './closingSteps';

export const useYearClosingForm = ({
  year,
  data,
  onRecord,
  onClose,
  now: nowProp,
}: {
  year: number;
  data: GlobalAppData;
  onRecord: (input: YearClosingInput, goal: YearGoalChange | null) => string | null;
  onClose: () => void;
  now?: Date;
}) => {
  // La feuille peut rester ouverte après minuit : la date suit.
  const day = useTodayDate();
  const now = nowProp ?? day;
  const today = formatISODay(now);
  const model: ClosingSheetModel = useMemo(() => buildClosingSheet(data, year, now), [data, year, now]);
  const { closing } = model;
  const closings = data.config?.yearClosings;
  const accounts = data.accounts || [];
  // Saisie en cours, reprise si la feuille avait été fermée sans enregistrer ; `goal` : objectif
  // tapé ou gardé (`null` : la proposition n'a pas été touchée).
  const [start] = useState(() => {
    const { entry: stored, amounts } = loadClosingEntry(year);
    const { drafts, changed } = restoreDrafts(model, stored.drafts, amounts);
    return { entry: { ...stored, drafts }, changed };
  });
  const [entry, setEntry] = useState(start.entry);
  /** Comptes dont « Inchangé » confirmait un autre montant (saisie reprise, ou synchronisation) : à recocher. */
  const [changed, setChanged] = useState(start.changed);
  // Les comptes changent sous la feuille ouverte : « Inchangé » ne vaut que pour le montant qu'on voyait.
  const [seen, setSeen] = useState(model);
  if (seen !== model) {
    setSeen(model);
    const moved = restoreDrafts(model, entry.drafts, confirmedAmounts(seen, entry.drafts)).changed;
    if (moved.length > 0) {
      const ids = moved.map(l => l.accountId);
      setEntry({
        ...entry,
        drafts: { ...entry.drafts, unchanged: entry.drafts.unchanged.filter(id => !ids.includes(id)) },
      });
      setChanged([...changed.filter(l => !ids.includes(l.accountId)), ...moved]);
    }
  }
  const [restored, setRestored] = useState(() => !isClosingEntryEmpty(start.entry));
  const { drafts } = entry;
  useEffect(() => {
    saveClosingEntry(year, entry, confirmedAmounts(model, entry.drafts));
  }, [year, entry, model]);
  const [error, setError] = useState<string | null>(null);
  /** « Vraiment ce montant ? » avant d'enregistrer. */
  const [question, setQuestion] = useState<DialogState>(emptyDialog);
  /** Ce que le dernier « Enregistrer » a enregistré (une phrase), jusqu'à la prochaine saisie. */
  const [savedNote, setSavedNote] = useState<string | null>(null);
  /** L'étape contient une saisie pas encore enregistrée (l'objectif est dans « Votre année »). */
  const hasDraft = (stepId: string) =>
    stepId === 'review' ? entry.goal !== null : stepHasDraft(model, stepId, drafts);
  /** Étapes ouvertes ou repliées à la main, ou pendant une saisie (sinon : repliée dès qu'elle est faite). */
  const [opened, setOpened] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(model.closing.steps.filter(s => hasDraft(s.id)).map(s => [s.id, true])),
  );
  // Aucun champ n'a le focus à l'ouverture (pas de clavier d'office) : c'est le titre.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLOListElement>(null);
  /** « Oui, c'est juste » : le bouton qui avait le focus devient inactif, le titre le reprend. */
  const answered = useRef(false);
  useEffect(() => {
    if (question.open || !answered.current) return;
    answered.current = false;
    titleRef.current?.focus({ preventScroll: true });
  }, [question.open]);
  /** Étape en vue au moment d'enregistrer : les étapes faites se replient, on la garde à l'écran. */
  const anchor = useRef<{ id: string; model: ClosingSheetModel } | null>(null);

  /** Une saisie dans cette étape : l'ancien message s'en va, et l'étape reste ouverte même si le champ est vidé. */
  const touch = (stepId: string) => {
    anchor.current = null;
    setError(null);
    setSavedNote(null);
    setOpened(o => (o[stepId] ? o : { ...o, [stepId]: true }));
  };
  /** Texte saisi dans un champ ; `null` ou vide : la saisie est retirée, la proposition revient. */
  const edit = (field: DraftField, id: string, value: string | null) => {
    touch(
      field === 'credited' || field === 'claims'
        ? 'interest'
        : field === 'values'
          ? valueStep(model, id)
          : 'statements',
    );
    setEntry(e => ({ ...e, drafts: editDraft(e.drafts, field, id, value) }));
  };
  const toggleUnchanged = (id: string, on: boolean) => {
    touch(valueStep(model, id));
    setEntry(e => {
      const others = e.drafts.unchanged.filter(x => x !== id);
      const { [id]: _typed, ...values } = e.drafts.values;
      return {
        ...e,
        drafts: { ...e.drafts, unchanged: on ? [...others, id] : others, values: on ? values : e.drafts.values },
      };
    });
  };
  const editGoal = (goal: string | null) => {
    touch('review');
    setEntry(e => ({ ...e, goal }));
  };
  // Lecture d'un relevé par Gemini : compte en cours ; ce qui a été lu est gardé avec la saisie.
  const [reading, setReading] = useState<string | null>(() => accountBeingRead(year));
  // Ce que « Enregistrer » ferait, recalculé à chaque saisie.
  const pending = pendingSave(model, accounts, entry, today);
  const { prepared, goal, goalChange } = pending;

  /** `asked` : la question à laquelle on vient de répondre « Oui », et la saisie sur laquelle elle portait. */
  const save = (asked?: { entry: ClosingEntry; message: string }) => {
    if ('error' in prepared) {
      setError(prepared.error);
      return;
    }
    if (goal === undefined) {
      setError(`Objectif ${model.goal.year} non reconnu (exemple : 9 000).`);
      return;
    }
    // Faute de frappe probable, compte ramené à zéro, retrait supposé, argent déjà noté : on demande.
    const doubt = closingQuestion(model, accounts, drafts);
    if (doubt && !asked) {
      // « Oui » enregistre sur les comptes du moment : un versement synchronisé entre-temps n'est pas perdu.
      setQuestion({
        open: true,
        kind: 'confirm',
        ...doubt,
        onConfirm: () => latest.current.save({ entry, message: doubt.message }),
      });
      return;
    }
    if (asked && (asked.entry !== entry || (doubt && doubt.message !== asked.message))) {
      setError('Vos comptes ou votre saisie ont changé pendant la question. Relisez, puis enregistrez de nouveau.');
      return;
    }
    const inView = Array.from(listRef.current?.children ?? [])
      .find(li => li.getBoundingClientRect().bottom > 120)
      ?.getAttribute('data-step');
    const refused = onRecord(prepared.input, goalChange);
    if (refused) {
      setError(refused);
      return;
    }
    answered.current = !!asked;
    // La feuille reste ouverte, sur la même étape ; les saisies sont devenues des données.
    const said = savedSentence(prepared.input, goalChange);
    setSavedNote(said);
    setEntry(emptyClosingEntry());
    setRestored(false);
    setOpened({});
    setError(null);
    anchor.current = inView ? { id: inView, model } : null;
  };
  // Une fenêtre de confirmation répond plus tard : elle agit sur l'état du moment, pas sur celui où elle s'est ouverte.
  const latest = useRef({ save, closings });
  latest.current = { save, closings };
  // Les étapes faites se replient une fois les données à jour : l'étape en vue reste en vue.
  useLayoutEffect(() => {
    const a = anchor.current;
    if (!a || a.model === model) return;
    anchor.current = null;
    (listRef.current?.querySelector(`[data-step="${a.id}"]`) as HTMLElement | null)?.scrollIntoView?.({
      block: 'start',
    });
  }, [model]);

  /** Fermer, d'où que ça vienne : la saisie à l'écran est gardée à compter de maintenant, pas de la dernière frappe. */
  const close = () => {
    saveClosingEntry(year, entry, confirmedAmounts(model, entry.drafts));
    onClose();
  };
  // Un relevé lu arrive ici, même s'il a été demandé avant de fermer puis de rouvrir la feuille.
  useEffect(
    () =>
      listenToReadings(year, ({ update, steps }) => {
        setReading(null);
        steps.forEach(touch);
        setEntry(update);
      }),
    [year],
  );
  const form = {
    reading,
    setReading,
    year,
    today,
    now,
    model,
    closing,
    closings,
    entry,
    drafts,
    setEntry,
    pending,
    toTick: stillToTick(model, changed, drafts),
    restored,
    error,
    savedNote,
    question,
    closeQuestion: () => setQuestion(emptyDialog),
    hasDraft,
    opened,
    setOpened,
    touch,
    edit,
    toggleUnchanged,
    editGoal,
    save,
    close,
    /** Un bouton d'étape agit : plus d'étape à garder en vue. */
    forgetAnchor: () => {
      anchor.current = null;
    },
    /** Les clôtures au moment d'agir, et non à l'ouverture d'une confirmation. */
    latestClosings: () => latest.current.closings,
  };
  return { form, titleRef, listRef };
};

export type ClosingForm = ReturnType<typeof useYearClosingForm>['form'];
