// « Clôture de l'année » (phase 8, rituel 4) : la liste de lib/yearClosing dans une seule
// feuille, plein écran sur téléphone, chargée à la demande depuis la tâche de l'Accueil
// (janvier-février) et la carte de l'Historique. On y saisit sur place :
//  - les soldes au 31 décembre, les intérêts crédités par la banque (avec l'écart au calcul de
//    Pécule), les relevés annuels des placements et le taux servi du fonds euros ;
//  - l'objectif de l'année qui commence (prérempli avec le rythme prévu par le plan de l'app).
// Un champ prérempli n'est qu'une proposition : seul ce qui est tapé ou coché (« Inchangé », « C'est
// juste ») est enregistré, un champ vidé n'est pas une saisie, un montant illisible bloque
// l'enregistrement. La saisie en cours est gardée si la feuille se ferme (closingDrafts).
// Un seul « Enregistrer mes saisies » pour toutes ces saisies (une commande, un seul « Annuler ») :
// la feuille reste ouverte, sur la même étape. Une étape faite se replie en une ligne ; le compteur
// avance dès qu'une étape est complète à l'écran. Les autres étapes (restitution, « Votre année »,
// déclaration, paramètres fiscaux, archive, clôture) gardent leurs boutons, dans l'ordre de la
// liste. Calculs dans lib/yearClosingSheet.
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarCheck, Check, CheckCircle2, ChevronDown, Circle, Loader2, ScanText, X } from 'lucide-react';
import type { FiscalConfig, GlobalAppData } from '../../types';
import type { View } from '../../navigation';
import {
  addClosingChecks,
  noInterestCheck,
  remainingSteps,
  setClosingCheck,
  setYearClosed,
  yearArchiveCsv,
  CLOSING_CHECKS,
  type YearClosingAction,
  type YearClosingButton,
  type YearClosingStep,
} from '../../lib/yearClosing';
import {
  buildClosingSheet,
  closingQuestion,
  closingSheetInput,
  confirmedAmounts,
  creditedText,
  interestEntry,
  interestGap,
  likelyNoted,
  proposedValue,
  readGoal,
  restoreDrafts,
  setAsideCredited,
  stepFilledOnScreen,
  stepHasDraft,
  stillToTick,
  type ClosingSheetModel,
  type ClosingValueLine,
} from '../../lib/yearClosingSheet';
import { yearClosingSummary, type YearClosingInput } from '../../lib/commands';
import { applyTaxScale, ESTIMATED_NOTE, findFiscalReview } from '../../lib/finance';
import { formatISODay, parseISODate } from '../../lib/dates';
import { formatEUR, formatRate, frenchDay, toInputAmount } from '../../lib/format';
import { parseFrenchNumber } from '../../lib/numbers';
import { downloadCsv, downloadJSON } from '../../services/fileDownload';
import { extractAnnualStatement } from '../../services/geminiService';
import { checkAnnualStatement } from '../../lib/annualStatement';
import { useTodayDate } from '../../hooks/useToday';
import { revealElementById } from '../revealElement';
import { Dialog, emptyDialog, type DialogState } from '../Dialog';
import { Modal } from '../Modal';
import { NumberInput } from '../NumberInput';
import { Button, IconButton, TextField } from '../ui';
import {
  accountBeingRead,
  deliverReading,
  editDraft,
  emptyClosingEntry,
  isClosingEntryEmpty,
  listenToReadings,
  loadClosingEntry,
  saveClosingEntry,
  startReading,
  stillFilled,
  withReading,
  withReadingError,
  type ClosingEntry,
  type ReadNote,
  type TextField as DraftField,
} from './closingDrafts';
import { fileToBase64 } from '../../lib/readFile';

/** Objectif de l'année modifié : montant, ou `null` pour le retirer. */
export interface YearGoalChange {
  year: number;
  amount: number | null;
}

interface YearClosingSheetProps {
  /** Année clôturée (l'année écoulée). */
  year: number;
  data: GlobalAppData;
  /** Toutes les saisies en une fois ; refus renvoyé, sinon `null`. */
  onRecord: (input: YearClosingInput, goal: YearGoalChange | null) => string | null;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
  /** Nouveau barème appliqué, paramètres fiscaux de l'année confirmés. */
  onUpdateFiscalConfig: (update: (prev: FiscalConfig) => FiscalConfig) => void;
  onNavigate: (view: View) => void;
  /** Ce qui part dans l'archive JSON : le fichier sans ce qui reste propre à l'appareil. */
  getArchiveData: () => GlobalAppData;
  confirm: (title: string, message: string, onConfirm: () => void, danger?: boolean, confirmLabel?: string) => void;
  onClose: () => void;
  /** Clé Gemini de l'appareil : sans elle, pas de bouton « Lire le relevé ». Par défaut, celle des réglages. */
  geminiApiKey?: string;
  /** Date du jour (tests). */
  now?: Date;
}

const eur0 = (n: number) => formatEUR(n, 0);
const eur2 = (n: number) => formatEUR(n, 2);
const rateText = (n: number) => String(n).replace('.', ',');
const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
/** Étapes saisies dans la feuille. */
const INLINE = new Set(['balances', 'interest', 'statements']);

const StepStatus: React.FC<{ done: boolean; small?: boolean }> = ({ done, small }) => {
  const size = small ? 'w-4 h-4' : 'w-6 h-6';
  return done ? (
    <>
      <CheckCircle2 className={`${size} shrink-0 text-primary`} aria-hidden="true" />
      <span className="sr-only">Fait : </span>
    </>
  ) : (
    <>
      <Circle className={`${size} shrink-0 text-outline`} aria-hidden="true" />
      <span className="sr-only">À faire : </span>
    </>
  );
};

/** Ligne d'un compte : nom, état, puis ses champs. */
const Line: React.FC<{ name: string; done: boolean; status?: string; children?: React.ReactNode }> = ({
  name,
  done,
  status,
  children,
}) => (
  <li className="py-3 first:pt-1" data-account={name}>
    <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      <StepStatus done={done} small />
      <span className="font-medium text-on-surface">{name}</span>
      {status && <span className="basis-full pl-6 text-on-surface-variant">{status}</span>}
    </p>
    {children && <div className="mt-2 space-y-2">{children}</div>}
  </li>
);

/**
 * Montant saisi, affiché comme ailleurs dans l'app (« 15 392,69 € ») : NumberInput, sur le
 * texte tapé gardé en brouillon. `name` : nom accessible complet (le même libellé revient pour
 * chaque compte). `typed` : `text` est une saisie, sinon la proposition de Pécule. Passer sur le champ
 * sans rien taper ne crée pas de saisie ; retaper ou coller le montant proposé en est une. `onClear` :
 * champ vidé, la saisie est retirée et la proposition revient. Un texte tapé illisible reste la
 * saisie, affichée avec son message : elle bloque l'enregistrement.
 */
const MoneyField: React.FC<{
  label: string;
  name: string;
  text: string;
  typed: boolean;
  onText: (text: string) => void;
  onClear: () => void;
  supporting?: React.ReactNode;
  aside?: React.ReactNode;
}> = ({ label, name, text, typed, onText, onClear, supporting, aside }) => {
  const parsed = parseFrenchNumber(text);
  const readable = parsed !== null && (parsed >= 0 || !typed);
  const current = readable ? parsed : Number.NaN;
  return (
    <TextField
      label={label}
      supporting={supporting}
      render={p => (
        <NumberInput
          id={p.id}
          describedBy={p.describedBy}
          invalid={p.invalid}
          value={current}
          min={0}
          suffix="€"
          className={`${p.className} tabular-nums`}
          inputRef={el => el?.setAttribute('aria-label', name)}
          onChange={n => onText(toInputAmount(n))}
          proposal={{
            typed,
            unreadable: readable || text.trim() === '' ? undefined : text,
            onEmpty: onClear,
            onUnreadable: onText,
          }}
          aside={aside}
        />
      )}
    />
  );
};

export const YearClosingSheet: React.FC<YearClosingSheetProps> = ({
  year,
  data,
  onRecord,
  onPatchConfig,
  onUpdateFiscalConfig,
  onNavigate,
  getArchiveData,
  confirm,
  onClose,
  geminiApiKey,
  now: nowProp,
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
  const goalText = entry.goal ?? String(model.goal.current ?? model.goal.suggested);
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
  // Lecture d'un relevé par Gemini : compte en cours ; ce qui a été lu est gardé avec la saisie.
  const apiKey = geminiApiKey ?? data.config?.geminiApiKey ?? '';
  const [reading, setReading] = useState<string | null>(() => accountBeingRead(year));
  const fileRef = useRef<HTMLInputElement>(null);
  const readFor = useRef<ClosingValueLine | null>(null);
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
  const valueStep = (id: string) => (model.balances.some(l => l.accountId === id) ? 'balances' : 'statements');
  /** Texte saisi dans un champ ; `null` ou vide : la saisie est retirée, la proposition revient. */
  const edit = (field: DraftField, id: string, value: string | null) => {
    touch(field === 'credited' || field === 'claims' ? 'interest' : field === 'values' ? valueStep(id) : 'statements');
    setEntry(e => ({ ...e, drafts: editDraft(e.drafts, field, id, value) }));
  };
  const toggleUnchanged = (id: string, on: boolean) => {
    touch(valueStep(id));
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

  // Ce que « Enregistrer » ferait : rien de grisé si une saisie est illisible (le message le dit).
  const prepared = closingSheetInput(model, accounts, drafts, today);
  const goal = readGoal(goalText);
  // Un objectif seulement proposé n'est pas un objectif choisi : tapé, ou « Garder cet objectif ».
  const goalChange: YearGoalChange | null =
    entry.goal === null || goal === undefined || goal === (model.goal.current ?? null)
      ? null
      : { year: model.goal.year, amount: goal };
  const unreadableGoal = entry.goal !== null && goal === undefined;
  const somethingToSave =
    'error' in prepared ||
    prepared.input.updates.length > 0 ||
    prepared.input.rates.length > 0 ||
    !!prepared.input.noInterest ||
    !!goalChange ||
    unreadableGoal;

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
    const said = [
      yearClosingSummary(prepared.input),
      goalChange
        ? goalChange.amount === null
          ? `Objectif ${goalChange.year} retiré`
          : `Objectif ${goalChange.year} enregistré`
        : null,
    ]
      .filter(Boolean)
      .join(' · ');
    setSavedNote(said || 'Enregistré');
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
  const leave = (view: View) => {
    close();
    onNavigate(view);
  };
  const run = (a: YearClosingAction) => {
    anchor.current = null;
    switch (a.type) {
      case 'navigate':
        leave(a.view);
        break;
      // L'aide est en bas de l'écran « Dons et impôts » : on l'amène à l'écran.
      case 'show-tax-return':
        leave('donations');
        revealElementById('tax-return');
        break;
      case 'open-review':
        // « Votre année » (Analyses › Évolution) s'ouvre sur l'année, comme depuis sa notification.
        if (!closings?.[String(year)]?.checked?.includes(CLOSING_CHECKS.review))
          onPatchConfig({ yearClosings: setClosingCheck(closings, year, CLOSING_CHECKS.review) });
        window.history.replaceState(window.history.state, '', `${window.location.pathname}?year=${year}`);
        window.dispatchEvent(new CustomEvent('pecule:open-year', { detail: year }));
        leave('history');
        break;
      case 'download-json':
        downloadJSON(`pecule-archive-${year}.json`, getArchiveData());
        onPatchConfig({
          yearClosings: addClosingChecks(closings, year, [CLOSING_CHECKS.archiveJson]),
          lastExportAt: today,
        });
        break;
      case 'download-csv': {
        const csv = yearArchiveCsv(data, year);
        downloadCsv(csv.fileName, csv.rows);
        onPatchConfig({ yearClosings: addClosingChecks(closings, year, [CLOSING_CHECKS.archiveCsv]) });
        break;
      }
      // Le taux servi se saisit dans la feuille (« Taux inchangé » remplit le champ).
      case 'confirm-rate':
        break;
      case 'apply-tax-scale':
        onUpdateFiscalConfig(prev => {
          const scale = findFiscalReview(prev, now).newScale;
          return scale ? applyTaxScale(prev, scale, now) : prev;
        });
        break;
      case 'confirm-fiscal-params':
        onUpdateFiscalConfig(prev => ({ ...prev, paramsReviewedYear: Math.max(prev.paramsReviewedYear ?? 0, a.year) }));
        break;
      case 'close': {
        const closeYear = () => onPatchConfig({ yearClosings: setYearClosed(latest.current.closings, year, today) });
        const left = remainingSteps(closing);
        const said = [
          left.length > 0
            ? `Il reste ${left.length > 1 ? `${left.length} étapes` : 'une étape'} :\n${left.map(t => `• ${t}`).join('\n')}\nLes rappels de clôture s'arrêteront quand même ; vous pourrez rouvrir l'année.`
            : null,
          somethingToSave
            ? 'Des saisies ne sont pas encore enregistrées : elles ne compteront pas dans la clôture. Pour les garder, annulez, puis touchez « Enregistrer mes saisies ».'
            : null,
        ]
          .filter(Boolean)
          .join('\n\n');
        if (!said) {
          closeYear();
          break;
        }
        confirm(`Clôturer l'année ${year} ?`, said, closeYear, false, `Clôturer ${year}`);
        break;
      }
      case 'reopen':
        onPatchConfig({ yearClosings: setYearClosed(closings, year, null) });
        break;
    }
  };
  // « Clôturer » est le seul bouton plein de la feuille.
  const button = (b: YearClosingButton, variant: 'tonal' | 'outlined' | 'text' | 'filled', key?: string) => (
    <Button key={key ?? b.label} variant={variant} className="max-sm:h-12" onClick={() => run(b.action)}>
      {b.label}
    </Button>
  );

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

  /** Lit le relevé choisi et préremplit les champs du compte ; l'utilisateur relit et enregistre comme d'habitude. */
  const readStatement = async (line: ClosingValueLine, file: File) => {
    const failed = (error: string) => ({
      steps: [],
      update: (e: ClosingEntry) => withReadingError(e, line.accountId, error),
    });
    if (file.size > 15 * 1024 * 1024) {
      setEntry(failed('Fichier trop lourd (15 Mo au plus).').update);
      return;
    }
    const atStart = drafts;
    startReading(year, line.accountId);
    setReading(line.accountId);
    try {
      const read = await extractAnnualStatement(apiKey, await fileToBase64(file), file.type || 'application/pdf');
      const { fill, warnings } = checkAnnualStatement(read, year);
      const said: string[] = [];
      const steps = [valueStep(line.accountId)];
      const filled: NonNullable<ReadNote['filled']> = {};
      if (fill.valueAtYearEnd !== undefined) {
        filled.values = toInputAmount(fill.valueAtYearEnd);
        said.push(`valeur ${eur2(fill.valueAtYearEnd)}`);
      }
      if (fill.deposits !== undefined && line.depositsOfYear !== undefined) {
        filled.deposits = toInputAmount(fill.deposits);
        said.push(`versements ${eur2(fill.deposits)}`);
      }
      if (fill.rate !== undefined && line.rate && !line.rate.done) {
        filled.rates = rateText(fill.rate);
        said.push(`taux ${formatRate(fill.rate)}`);
      }
      if (fill.interest !== undefined) {
        const due = model.interest.some(i => i.accountId === line.accountId && !i.done);
        if (due) {
          filled.credited = toInputAmount(fill.interest);
          steps.push('interest');
        }
        said.push(`intérêts ${eur2(fill.interest)}${due ? '' : ' (non reportés : à noter si besoin)'}`);
      }
      const summary = said.length ? `Lu sur le relevé : ${said.join(', ')}. Vérifiez avant d'enregistrer.` : '';
      deliverReading(year, {
        steps,
        update: e => withReading(e, line.accountId, { summary, warnings, filled }, atStart),
      });
    } catch (err) {
      deliverReading(
        year,
        failed(err instanceof Error ? `Lecture impossible : ${err.message.slice(0, 160)}` : 'Lecture impossible.'),
      );
    }
  };
  const onStatementFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    const line = readFor.current;
    if (file && line) void readStatement(line, file);
  };

  /**
   * Solde ou valeur au 31 décembre : celui de Pécule, plus les intérêts crédités ce jour-là et le
   * versement corrigé, tels que saisis (corriger l'intérêt corrige le solde proposé). Un solde tapé
   * à la main (`drafts.values`) n'est jamais écrasé.
   */
  const valueField = (l: ClosingValueLine, label: string, aside?: React.ReactNode) => {
    const typed = drafts.values[l.accountId];
    const proposed = proposedValue(model, l, drafts);
    return (
      <MoneyField
        label={label}
        name={`${label}, ${l.name}`}
        aside={aside}
        typed={typed !== undefined}
        text={typed ?? toInputAmount(proposed)}
        onText={t => edit('values', l.accountId, t)}
        onClear={() => edit('values', l.accountId, null)}
        supporting={
          typed === undefined && proposed < 0
            ? "D'après Pécule, le compte serait en négatif : un versement n'a sans doute pas été noté. Tapez le montant de votre relevé."
            : undefined
        }
      />
    );
  };
  const stepItem = (s: YearClosingStep, key: string) => s.items.find(i => i.key === key);
  /** Solde relu depuis le 31 décembre : on le dit dès que quelque chose est saisi pour ce compte. */
  const rereadNote = (l: ClosingValueLine | undefined, shown: boolean, text: (day: string) => string) =>
    shown &&
    l?.reread && (
      <p className="text-sm text-on-surface-variant" data-reread={l.accountId}>
        {text(frenchDay(parseISODate(l.reread.date)))}
      </p>
    );
  const keepsToday = (day: string) => `Solde relu à la banque le ${day} : celui d'aujourd'hui ne changera pas.`;

  // --- Étapes saisies dans la feuille ---
  /** Case qui confirme le montant affiché à côté d'elle. */
  const confirmBox = (label: string, name: string, checked: boolean, onToggle: (on: boolean) => void) => (
    <label className="flex items-center gap-2 h-14 text-sm text-on-surface cursor-pointer shrink-0">
      <input
        type="checkbox"
        className="w-5 h-5 accent-primary"
        checked={checked}
        onChange={e => onToggle(e.target.checked)}
        aria-label={`${label}, ${name}`}
      />
      {label}
    </label>
  );
  const unchangedBox = (l: ClosingValueLine) =>
    confirmBox('Inchangé', l.name, drafts.unchanged.includes(l.accountId), on => toggleUnchanged(l.accountId, on));

  const balancesBody = (s: YearClosingStep) => (
    <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
      {model.balances.map(l => (
        <Line key={l.accountId} name={l.name} done={l.done} status={stepItem(s, l.accountId)?.detail}>
          {valueField(l, 'Solde au 31 décembre', !l.done && unchangedBox(l))}
          {/* Solde seulement confirmé avant le crédit de la banque : les intérêts s'y ajouteront, on ne promet rien. */}
          {rereadNote(l, drafts.values[l.accountId] !== undefined && !!l.reread?.withInterest, keepsToday)}
        </Line>
      ))}
    </ul>
  );

  const interestBody = (s: YearClosingStep) => (
    <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
      {model.interest.map(l => {
        // Intérêts déjà réglés : fait, jamais d'écart reproposé. « Rien crédité » se corrige ici.
        if (l.done) {
          const aside = setAsideCredited(l, drafts);
          const { noted } = interestEntry(model, l, drafts);
          return (
            <Line
              key={l.accountId}
              name={l.name}
              done
              status={noted ? `${l.status} : « ${noted.label} », ${eur2(noted.amount)}` : l.status}
            >
              {aside !== undefined && (
                <div className="flex flex-wrap items-center gap-x-3 pl-6" data-set-aside={l.accountId}>
                  <p className="text-sm text-on-surface">
                    Montant tapé ({aside}) : il ne sera pas enregistré, à cause de cette coche.
                  </p>
                  <Button
                    variant="text"
                    className="-ml-3 max-sm:h-12"
                    aria-label={`Effacer le montant tapé, ${l.name}`}
                    onClick={() => edit('credited', l.accountId, null)}
                  >
                    Effacer
                  </Button>
                </div>
              )}
              {l.none && (
                <Button
                  variant="text"
                  className="ml-3 max-sm:h-12"
                  aria-label={`Corriger les intérêts, ${l.name}`}
                  onClick={() => {
                    touch('interest');
                    onPatchConfig({
                      yearClosings: setClosingCheck(closings, year, noInterestCheck(l.accountId), false),
                    });
                  }}
                >
                  Corriger
                </Button>
              )}
            </Line>
          );
        }
        const { amount: credited, entered, noted } = interestEntry(model, l, drafts);
        const typed = drafts.credited[l.accountId] !== undefined;
        const gap = credited !== null && !noted ? interestGap(l.computed, credited, l.taxed) : null;
        // Un mouvement déjà noté ressemble à ces intérêts : c'est à l'utilisateur de le dire.
        const likely = noted ?? likelyNoted(model, l, drafts);
        return (
          <Line key={l.accountId} name={l.name} done={false}>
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
                  (typed || !entered) &&
                  confirmBox("C'est juste", l.name, typed && credited !== null, on =>
                    edit(
                      'credited',
                      l.accountId,
                      on ? (drafts.credited[l.accountId] ?? creditedText(credited ?? l.computed)) : null,
                    ),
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
                    Il sera rangé dans les intérêts {year}, au 31 décembre, et ne comptera plus comme de l'argent mis de
                    côté. Rien ne s'ajoute à votre solde.
                  </p>
                )}
              </div>
            )}
            {!noted && !typed && entered && (
              <p className="text-sm text-on-surface-variant">
                Compris dans le solde que vous avez saisi ou coché à l'étape des soldes.
              </p>
            )}
            {rereadNote(
              model.balances.find(b => b.accountId === l.accountId && b.reread?.withInterest),
              true,
              day =>
                `Solde relu à la banque le ${day} : il comprend déjà ces intérêts et ne changera pas. Sinon, passez d'abord par « Actualiser ».`,
            )}
            {gap?.text && (
              <p className="text-sm text-on-surface" aria-live="polite" data-gap={l.accountId}>
                <span className="font-medium">{gap.text}.</span>
                {gap.causes && <span className="text-on-surface-variant"> {gap.causes}</span>}
              </p>
            )}
          </Line>
        );
      })}
    </ul>
  );

  /** Ce que la lecture d'un relevé a dit de ce compte. */
  const readNote = (accountId: string) => {
    const note = entry.notes[accountId];
    return (
      note && (
        <div aria-live="polite" data-read-note={accountId} className="space-y-1">
          {note.summary && <p className="text-sm text-on-surface">{note.summary}</p>}
          {note.warnings.map(w => (
            <p key={w} role="alert" className="text-sm font-medium text-error">
              {w}
            </p>
          ))}
          {note.error && (
            <p role="alert" className="text-sm font-medium text-error">
              {note.error}
              {stillFilled(entry, accountId) && ' Les montants déjà lus restent en place.'}
            </p>
          )}
        </div>
      )
    );
  };

  const statementsBody = (s: YearClosingStep) => (
    <ul className="mt-2 divide-y divide-outline-variant" aria-label={s.title}>
      {model.statements.map(l => (
        <Line key={l.accountId} name={l.name} done={l.done} status={stepItem(s, l.accountId)?.detail}>
          <div className="grid grid-cols-2 items-end gap-3">
            {valueField(l, 'Valeur au 31 décembre')}
            {l.depositsOfYear !== undefined && (
              <MoneyField
                label={`Versements ${year}`}
                name={`Versements ${year}, ${l.name}`}
                typed={drafts.deposits[l.accountId] !== undefined}
                text={drafts.deposits[l.accountId] ?? toInputAmount(l.depositsOfYear)}
                onText={t => edit('deposits', l.accountId, t)}
                onClear={() => edit('deposits', l.accountId, null)}
              />
            )}
          </div>
          {l.depositsUnknown && (
            <p className="text-sm text-on-surface-variant">
              Versements {year} : Pécule ne peut pas les retrouver pour ce compte, à cause d'un retrait. Si le total de
              vos versements est faux, corrigez-le dans la fiche du compte.
            </p>
          )}
          {l.depositsSince && (
            <p className="text-sm text-on-surface-variant">
              Versements {year} : comptés depuis l'ajout du compte, le {frenchDay(parseISODate(l.depositsSince))}. Ceux
              d'avant sont déjà dans son solde de départ.
            </p>
          )}
          {(l.withdrawalsOfYear ?? 0) >= 0.005 && (
            <p className="text-sm text-on-surface-variant">
              Retraits {year} : <span className="tabular-nums">{eur2(l.withdrawalsOfYear ?? 0)}</span>, notés à part. Ne
              les déduisez pas des versements.
            </p>
          )}
          {!l.done && unchangedBox(l)}
          {rereadNote(
            l,
            drafts.values[l.accountId] !== undefined || drafts.deposits[l.accountId] !== undefined,
            keepsToday,
          )}
          {apiKey && (
            <div>
              <Button
                variant="text"
                className="-ml-3 max-sm:h-12"
                disabled={reading !== null}
                aria-label={`Lire le relevé, ${l.name}`}
                onClick={() => {
                  readFor.current = l;
                  fileRef.current?.click();
                }}
              >
                {reading === l.accountId ? (
                  <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                ) : (
                  <ScanText className="w-4 h-4" aria-hidden="true" />
                )}
                {reading === l.accountId ? 'Lecture du relevé…' : 'Lire le relevé'}
              </Button>
            </div>
          )}
          {readNote(l.accountId)}
          {l.rate &&
            (l.rate.done ? (
              <p className="text-sm text-on-surface-variant flex items-center gap-2">
                <StepStatus done small /> Taux servi {year} vérifié
              </p>
            ) : (
              <div className="flex items-end gap-2">
                <TextField
                  className="flex-1 min-w-0"
                  label={`Taux servi ${year}`}
                  aria-label={`Taux servi ${year}, ${l.name}`}
                  suffix="%"
                  inputMode="decimal"
                  placeholder={rateText(l.rate.current)}
                  value={drafts.rates[l.accountId] ?? ''}
                  supporting={`Actuel : ${formatRate(l.rate.current)}. Vide : rien ne change.`}
                  onChange={e => edit('rates', l.accountId, e.target.value)}
                />
                <Button
                  variant="text"
                  className="h-14 shrink-0"
                  onClick={() => edit('rates', l.accountId, rateText(l.rate!.current))}
                >
                  Taux inchangé
                </Button>
              </div>
            ))}
        </Line>
      ))}
    </ul>
  );

  const restitutionBody = () =>
    model.restitution && (
      <div className="mt-2 space-y-1 text-sm">
        <p className="text-on-surface" data-restitution-accounts>
          {model.restitution.accounts.map(a => `${a.name} : ${eur0(a.amount)}`).join(' · ')}
        </p>
        <p className="text-on-surface">
          Total à rendre : <span className="font-medium tabular-nums">{eur0(model.restitution.total)}</span>
        </p>
        {model.restitution.parentalInterest >= 1 && (
          <p className="text-on-surface-variant">
            Les intérêts {year} vous restent, y compris les {eur0(model.restitution.parentalInterest)} produits par le
            capital de vos parents.
          </p>
        )}
      </div>
    );

  const goalBody = () => {
    const { current, saved, monthly, loan, suggested } = model.goal;
    return (
      <div className="mt-3">
        <MoneyField
          label={`Objectif ${model.goal.year}`}
          name={`Objectif ${model.goal.year}`}
          typed={entry.goal !== null}
          text={goalText}
          onText={editGoal}
          onClear={() => editGoal(null)}
          supporting={
            current === undefined
              ? `${
                  monthly !== undefined
                    ? `Proposé d'après le rythme prévu par votre plan : ${eur0(monthly)} par mois,${loan ? ` moins ${eur0(loan)} de prêt étudiant,` : ''} soit ${eur0(suggested)} sur l'année. `
                    : "Proposé d'après ce que vous avez mis de côté. "
                }En ${year} : ${eur0(saved)} mis de côté. Une fois enregistré, il s'affiche sur l'Accueil.`
              : `En ${year} : ${eur0(saved)} mis de côté. Saisissez 0 pour retirer l'objectif.`
          }
        />
        {current === undefined && suggested >= 1 && (
          <label className="flex items-center gap-2 min-h-12 px-2 text-sm text-on-surface cursor-pointer">
            <input
              type="checkbox"
              className="w-5 h-5 shrink-0 accent-primary"
              checked={entry.goal !== null && goal === suggested}
              onChange={e => editGoal(e.target.checked ? String(suggested) : null)}
            />
            Garder cet objectif
          </label>
        )}
      </div>
    );
  };

  // Textes des étapes saisies ici (la liste renvoie vers Actualiser).
  const detailOf = (s: YearClosingStep): string => {
    if (s.done) return s.detail;
    switch (s.id) {
      case 'balances':
        return 'Comparez avec votre banque et corrigez au besoin. Même sans changement, cochez « Inchangé » : le solde est noté comme vérifié.';
      case 'interest':
        return "Ces comptes ont reçu leurs intérêts le 31 décembre. Tapez ce que la banque a crédité, ou cochez « C'est juste » (0 si elle n'a rien versé) : Pécule ne les compte pas comme de l'argent mis de côté.";
      case 'statements':
        return `Reportez la valeur au 31 décembre et les versements de chaque relevé : les plus-values restent justes. Cochez « Inchangé » si les chiffres de Pécule sont déjà bons.${model.statements.some(l => l.rate) ? ` Le taux servi ${year} du fonds euros est publié par l'assureur en janvier.` : ''}`;
      default:
        return s.detail;
    }
  };

  /** Une étape faite se replie en une ligne : ce qui a été fait, en peu de mots. */
  const doneSummary = (s: YearClosingStep): string => {
    switch (s.id) {
      case 'balances':
        return plural(model.balances.length, 'solde vérifié', 'soldes vérifiés');
      case 'interest': {
        const recorded = model.interest.reduce((sum, l) => sum + l.recorded, 0);
        return recorded > 0 ? `Intérêts enregistrés : ${eur2(recorded)}` : s.detail;
      }
      case 'statements':
        return plural(model.statements.length, 'relevé reporté', 'relevés reportés');
      case 'review':
        return `Votre année ${year} a été consultée`;
      case 'tax-return':
        return "C'est noté";
      case 'fiscal-params':
        return `Paramètres vérifiés pour ${year + 1}`;
      case 'archive':
        return 'JSON et CSV téléchargés';
      default:
        return s.detail;
    }
  };

  const renderStep = (s: YearClosingStep, index: number) => {
    const inline = INLINE.has(s.id);
    // Une saisie pas encore enregistrée ne se cache jamais : elle partirait, ou bloquerait, sans être vue.
    const collapsible = s.done && s.id !== 'close' && !hasDraft(s.id);
    const expanded = !collapsible || (opened[s.id] ?? false);
    const buttons = inline
      ? []
      : s.id === 'restitution' && model.restitution
        ? [{ label: 'Préparer la restitution', action: { type: 'navigate', view: 'parental' } } as YearClosingButton]
        : s.buttons;
    return (
      <li key={s.id} className="relative py-4 first:pt-2 flex gap-3" data-step={s.id}>
        {/* Pastille en direct, comme le compteur ; le repli, lui, attend l'enregistrement. */}
        <StepStatus done={s.done || (inline && stepFilledOnScreen(model, s.id, drafts))} />
        <div className="min-w-0 flex-1">
          <h4 className="text-sm font-medium text-on-surface">
            {collapsible ? (
              // Toute la ligne se touche (la zone du bouton couvre la ligne, sous les champs de l'étape ouverte).
              <button
                type="button"
                aria-expanded={expanded}
                onClick={() => setOpened(o => ({ ...o, [s.id]: !expanded }))}
                className="text-left rounded-xs outline-offset-4 after:absolute after:inset-0 after:content-['']"
              >
                {index + 1}. {s.title}
              </button>
            ) : (
              <>
                {index + 1}. {s.title}
              </>
            )}
          </h4>
          <p className="mt-0.5 text-sm text-on-surface-variant">{expanded ? detailOf(s) : doneSummary(s)}</p>
          {expanded && (
            <div className="relative">
              {s.id === 'balances' && balancesBody(s)}
              {s.id === 'interest' && interestBody(s)}
              {s.id === 'statements' && statementsBody(s)}
              {s.id === 'restitution' && restitutionBody()}
              {!inline && s.items.length > 0 && (
                <ul className="mt-2 space-y-1" aria-label={s.title}>
                  {s.items.map(it => (
                    <li key={it.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                      <StepStatus done={it.done} small />
                      <span className="font-medium text-on-surface">{it.label}</span>
                      <span className="basis-full pl-6 text-on-surface-variant">{it.detail}</span>
                      {it.button && <span className="ml-auto">{button(it.button, 'text')}</span>}
                    </li>
                  ))}
                </ul>
              )}
              {(buttons.length > 0 || s.check) && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {buttons.map((b, i) =>
                    button(
                      b,
                      s.id === 'close' && !closing.closedOn && !somethingToSave
                        ? 'filled'
                        : i === 0 && !s.done
                          ? 'tonal'
                          : 'outlined',
                      `${s.id}-${i}`,
                    ),
                  )}
                  {s.check && (
                    <div className={s.check.hint ? 'basis-full' : undefined}>
                      <label className="flex items-center gap-2 min-h-12 px-2 text-sm text-on-surface cursor-pointer">
                        <input
                          type="checkbox"
                          className="w-5 h-5 shrink-0 accent-primary"
                          checked={s.check.checked}
                          aria-describedby={s.check.hint ? `${s.id}-check-hint` : undefined}
                          onChange={e =>
                            onPatchConfig({
                              yearClosings: setClosingCheck(closings, year, s.check!.key, e.target.checked),
                            })
                          }
                        />
                        {s.check.label}
                      </label>
                      {s.check.hint && (
                        <p id={`${s.id}-check-hint`} className="px-2 pl-9 -mt-2 text-xs text-on-surface-variant">
                          {s.check.hint}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
              {s.id === 'review' && goalBody()}
            </div>
          )}
        </div>
        {collapsible && (
          <ChevronDown
            className={`w-5 h-5 shrink-0 text-on-surface-variant transition-transform ${expanded ? 'rotate-180' : ''}`}
            aria-hidden="true"
          />
        )}
      </li>
    );
  };

  const title = `Clôture de l'année ${year}`;
  const toTick = stillToTick(model, changed, drafts);
  // Compteur : une étape compte dès qu'elle est complète à l'écran (avant « Enregistrer »), et
  // l'étape « Clôturer » est comptée.
  const total = closing.steps.length;
  const filled =
    closing.steps.filter(
      s => s.id !== 'close' && (s.done || (INLINE.has(s.id) && stepFilledOnScreen(model, s.id, drafts))),
    ).length + (closing.closedOn ? 1 : 0);
  const summary = closing.closedOn
    ? 'Année clôturée : plus de rappel de clôture.'
    : `${filled} étape${filled > 1 ? 's' : ''} sur ${total} faite${filled > 1 ? 's' : ''}`;

  return (
    <>
      <Modal
        open
        onClose={close}
        label={title}
        variant="page"
        closeOnScrim={false}
        className="sm:max-w-xl p-0 pb-[env(safe-area-inset-bottom)]!"
        initialFocusRef={titleRef}
      >
        {apiKey && (
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/*"
            onChange={onStatementFile}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-statement-input
          />
        )}
        <div className="px-4 sm:px-6 pt-4 sm:pt-6">
          <div className="flex items-start justify-between gap-2">
            <h2
              ref={titleRef}
              tabIndex={-1}
              className="text-xl font-normal text-on-surface flex items-center gap-2 outline-hidden"
            >
              <CalendarCheck className="w-5 h-5 shrink-0 text-primary" aria-hidden="true" /> {title}
            </h2>
            <IconButton icon={X} label="Fermer" onClick={close} className="-mr-3 -mt-2" />
          </div>
          <p className="mt-1 text-sm text-on-surface-variant" aria-live="polite">
            {summary}
          </p>
          {!closing.closedOn && total > 0 && (
            <div className="mt-3 h-1.5 rounded-full bg-surface-container-highest overflow-hidden" aria-hidden="true">
              <div
                className="h-full bg-primary rounded-full"
                style={{ width: `${Math.round((filled / total) * 100)}%` }}
              />
            </div>
          )}
          <ol
            ref={listRef}
            aria-label={`Étapes de la clôture ${year}`}
            className="mt-2 divide-y divide-outline-variant"
          >
            {closing.steps.map(renderStep)}
          </ol>
        </div>
        <div className="sticky bottom-0 px-4 sm:px-6 py-3 border-t border-outline-variant bg-surface-container-high">
          {error && (
            <p
              role="alert"
              className="mb-3 bg-error-container text-on-error-container p-3 rounded-xl text-sm font-medium"
            >
              {error}
            </p>
          )}
          {/* Écran étroit : la phrase passe au-dessus du bouton plutôt que de s'écraser à côté. */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p
              id="closing-save-note"
              className="flex-1 basis-32 text-xs text-on-surface-variant"
              aria-live="polite"
              data-saved-note={savedNote ? '' : undefined}
            >
              {savedNote ??
                (!somethingToSave
                  ? "Rien à enregistrer pour l'instant : tapez un montant, ou cochez ceux qui sont justes."
                  : restored
                    ? 'Saisie restaurée : relisez-la, puis enregistrez.'
                    : 'Soldes, intérêts, relevés et objectif : enregistrés ensemble.')}
              {!savedNote &&
                toTick.length > 0 &&
                ` ${toTick.map(l => l.name).join(', ')} : le montant a changé depuis, recochez « Inchangé » s'il est juste.`}
            </p>
            <Button
              onClick={() => save()}
              disabled={!somethingToSave}
              aria-describedby="closing-save-note"
              className="max-sm:h-12 shrink-0"
            >
              <Check className="w-4 h-4" aria-hidden="true" /> Enregistrer mes saisies
            </Button>
          </div>
        </div>
      </Modal>
      <Dialog state={question} onClose={() => setQuestion(emptyDialog)} />
    </>
  );
};
