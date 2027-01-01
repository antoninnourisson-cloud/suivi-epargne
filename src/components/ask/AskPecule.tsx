// « Demander à Pécule » : questions en français sur ses propres données, réponses de Google
// Gemini (clé de l'utilisateur). Lecture seule. La conversation ne vit que dans cette fenêtre :
// jamais enregistrée (ni Drive, ni appareil, ni serveur), effacée à la fermeture et à la
// déconnexion (la fenêtre est alors retirée). Le verrou la recouvre sans l'effacer.
import { clockDate } from '../../lib/clock';
import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, MessageCircleQuestion, Send, Square } from 'lucide-react';
import type { GlobalAppData } from '../../types';
import type { SalaryTaxEstimate } from '../../lib/finance';
import { buildAskSnapshot } from '../../lib/askSnapshot';
import { askDateLabel, askPecule, describeAskError, ASK_QUESTION_MAX, type ChatTurn } from '../../services/askPecule';
import { describeKeyError, GeminiError } from '../../services/geminiService';
import { GeminiKeyLink } from '../GeminiKeyLink';
import { Modal } from '../Modal';
import { useCloseGuard } from '../useCloseGuard';
import { Button, Chip, fieldClass, SheetHeader, Notice } from '../ui';

/** Quatre questions de toute l'année ; les deux dernières places suivent le mois (askSuggestions). */
const BASE_SUGGESTIONS = [
  'Combien ai-je épargné ce trimestre ?',
  'Quel compte me rapporte le plus ?',
  'Où en est mon Livret A par rapport au plafond ?',
  'Quels prélèvements arrivent dans les 30 prochains jours ?',
];
/** Le reste de l'année. */
const USUAL_SUGGESTIONS = ["Combien d'intérêts cette année ?", 'Combien me coûtent mes abonnements par an ?'];

/**
 * Suggestions du moment. Chaque question trouve sa réponse dans le résumé (askSnapshot) :
 * impôt estimé et revenu fiscal de référence, intérêts de l'année entière, épargne depuis le
 * 1er janvier, épargne sur 12 mois, soldes de fin de mois.
 * - avril à juin (déclaration de revenus) : impôt estimé, revenu fiscal de référence ;
 * - novembre et décembre (fin d'année) : intérêts attendus, épargne depuis janvier ;
 * - janvier (clôture de l'année) : épargne des 12 derniers mois, solde de fin décembre.
 */
export const askSuggestions = (today: Date = clockDate()): string[] => {
  const month = today.getMonth();
  if (month >= 3 && month <= 5)
    return [
      ...BASE_SUGGESTIONS,
      'Quel impôt est estimé pour cette année ?',
      'Quel revenu fiscal de référence est enregistré ?',
    ];
  if (month >= 10)
    return [
      ...BASE_SUGGESTIONS,
      "Combien d'intérêts vais-je toucher d'ici la fin de l'année ?",
      'Combien ai-je épargné depuis le 1er janvier ?',
    ];
  if (month === 0)
    return [
      ...BASE_SUGGESTIONS,
      'Combien ai-je épargné sur les 12 derniers mois ?',
      'Quel était mon solde total fin décembre ?',
    ];
  return [...BASE_SUGGESTIONS, ...USUAL_SUGGESTIONS];
};

interface AskPeculeProps {
  data: GlobalAppData;
  geminiApiKey: string;
  taxEstimate?: SalaryTaxEstimate;
  monthPlan?: number;
  onClose: () => void;
  /** Ouvre Paramètres à la rubrique demandée (« Clés et services » quand la clé manque). */
  onOpenSettings: (section: 'keys') => void;
}

export const AskPecule: React.FC<AskPeculeProps> = ({
  data,
  geminiApiKey,
  taxEstimate,
  monthPlan,
  onClose,
  onOpenSettings,
}) => {
  // Résumé figé à l'ouverture : toute la conversation porte sur la même photographie.
  const [snapshot] = useState(() =>
    geminiApiKey ? buildAskSnapshot(data, clockDate(), { taxEstimate, monthPlan }) : null,
  );
  // Suggestions du mois, figées à l'ouverture comme le résumé.
  const [suggestions] = useState(() => askSuggestions());
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [question, setQuestion] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<{ message: string; question: string; key: boolean } | null>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Fenêtre fermée : la requête s'arrête, et sa réponse est ignorée.
  const alive = useRef(true);
  const request = useRef<AbortController | null>(null);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);
  const [stopped, setStopped] = useState(false);
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'nearest' });
  }, [turns, pending, error]);

  const ask = async (text: string) => {
    const q = text.trim();
    if (!q || pending || !snapshot) return;
    const controller = new AbortController();
    request.current = controller;
    setPending(true);
    setStopped(false);
    setError(null);
    setQuestion('');
    const history = turns;
    setTurns([...history, { role: 'user', text: q }]);
    try {
      const answer = await askPecule(geminiApiKey, snapshot, history, q, { signal: controller.signal });
      if (alive.current) setTurns([...history, { role: 'user', text: q }, { role: 'model', text: answer }]);
    } catch (e) {
      if (!alive.current) return;
      // La question sans réponse est retirée : elle reste proposée pour réessayer.
      setTurns(history);
      setQuestion(q);
      if (e instanceof GeminiError && e.code === 'STOPPED') {
        setStopped(true);
        inputRef.current?.focus();
        return;
      }
      console.error('Demander à Pécule : échec', e);
      setError({ message: describeAskError(e), question: q, key: describeKeyError(e) !== null });
    } finally {
      if (alive.current) setPending(false);
    }
  };

  const unsent = question.trim() !== '';
  const guard = useCloseGuard({
    dirty: pending || unsent,
    onClose,
    title: pending ? 'Partir avant la réponse ?' : 'Abandonner votre question ?',
    message: pending
      ? 'La question a déjà compté dans votre quota Gemini : la réponse sera perdue.'
      : "Elle n'a pas été envoyée et sera perdue.",
    confirmLabel: pending ? 'Partir' : 'Abandonner',
    cancelLabel: pending ? 'Attendre la réponse' : 'Revenir à la question',
  });

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Rien d'écrit : le bouton reste actif et mène au champ, au lieu d'être gris sans raison.
    if (!question.trim()) inputRef.current?.focus();
    else void ask(question);
  };

  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label="Demander à Pécule"
        variant="sheet"
        className="max-w-2xl p-4 sm:p-6"
        initialFocusRef={snapshot ? inputRef : undefined}
        // Une conversation commencée ne s'efface pas d'un toucher à côté.
        closeOnScrim={!pending && !unsent && turns.length === 0}
      >
        <SheetHeader title="Demander à Pécule" onClose={guard.close} />

        {!snapshot ? (
          <div className="mt-4 space-y-4">
            <p className="text-sm text-on-surface-variant">
              Pour répondre à vos questions, Pécule envoie un résumé de vos données à Google Gemini avec votre propre
              clé. Ajoutez-la dans Paramètres, rubrique « Clés et services » : elle est gratuite et reste sur cet
              appareil.
            </p>
            <div className="flex flex-wrap justify-end gap-2">
              <Button variant="text" onClick={guard.close}>
                Fermer
              </Button>
              <Button
                variant="tonal"
                onClick={() => {
                  onOpenSettings('keys');
                  onClose();
                }}
              >
                <KeyRound className="w-4 h-4" aria-hidden="true" /> Ajouter ma clé Gemini
              </Button>
            </div>
          </div>
        ) : (
          <>
            <p className="mt-1 text-sm text-on-surface-variant">
              Posez une question sur vos comptes, votre épargne ou vos échéances. Pécule ne modifie rien.
            </p>

            <div className="mt-4 space-y-3" aria-live="polite">
              {turns.length === 0 && !pending && (
                <div>
                  <p className="text-xs font-medium text-on-surface-variant mb-2">Suggestions</p>
                  <div className="flex flex-wrap gap-2">
                    {suggestions.map(s => (
                      <Chip key={s} kind="suggestion" onClick={() => void ask(s)}>
                        {s}
                      </Chip>
                    ))}
                  </div>
                </div>
              )}
              {turns.map((t, i) =>
                t.role === 'user' ? (
                  <p
                    key={i}
                    className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary-container text-on-primary-container px-4 py-2 text-sm break-words"
                  >
                    <span className="sr-only">Vous : </span>
                    {t.text}
                  </p>
                ) : (
                  <div
                    key={i}
                    className="max-w-[95%] rounded-2xl rounded-bl-sm bg-surface-container-high text-on-surface px-4 py-3 text-sm whitespace-pre-line break-words"
                  >
                    <span className="sr-only">Pécule : </span>
                    {t.text}
                  </div>
                ),
              )}
              {pending && (
                <p className="text-sm text-on-surface-variant" role="status">
                  Pécule réfléchit… Une minute et demie au plus.
                </p>
              )}
              {stopped && !pending && (
                <p className="text-sm text-on-surface-variant" role="status">
                  Arrêté. Votre question est toujours là.
                </p>
              )}
              {error && (
                <Notice tone="error">
                  <p>{error.message}</p>
                  {error.key && <GeminiKeyLink />}
                </Notice>
              )}
              <div ref={endRef} />
            </div>

            <form onSubmit={onSubmit} className="mt-4 flex items-end gap-2">
              <label htmlFor="ask-question" className="sr-only">
                Votre question
              </label>
              <textarea
                id="ask-question"
                ref={inputRef}
                rows={2}
                maxLength={ASK_QUESTION_MAX}
                value={question}
                onChange={e => setQuestion(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    void ask(question);
                  }
                }}
                placeholder="Votre question…"
                className={`${fieldClass} h-auto min-h-14 py-3 resize-none flex-1 min-w-0`}
              />
              {pending ? (
                <Button variant="tonal" size="lg" className="shrink-0" onClick={() => request.current?.abort()}>
                  <Square className="w-4 h-4" aria-hidden="true" /> Arrêter
                </Button>
              ) : (
                <Button type="submit" size="lg" className="shrink-0" aria-label="Envoyer la question">
                  <Send className="w-4 h-4" aria-hidden="true" /> <span className="hidden sm:inline">Envoyer</span>
                </Button>
              )}
            </form>

            <p className="mt-3 text-xs text-on-surface-variant">
              Réponses de Google Gemini, d'après vos données du {askDateLabel(snapshot.asOf)}
              {snapshot.truncated ? ' (résumé raccourci)' : ''}. Elles peuvent contenir des erreurs et ne sont pas un
              conseil financier. La conversation n'est pas enregistrée.
            </p>
          </>
        )}
      </Modal>
      {guard.question}
    </>
  );
};

/**
 * Entrée de l'Accueil : le bouton et sa fenêtre. La fenêtre (donc la conversation) disparaît
 * à sa fermeture, en quittant l'Accueil et à la déconnexion.
 */
export const AskPeculeEntry: React.FC<Omit<AskPeculeProps, 'onClose'>> = props => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        className="w-full min-h-14 flex items-center gap-3 rounded-full bg-secondary-container text-on-secondary-container px-5 py-2 text-left hover:shadow-sm transition-shadow focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      >
        <MessageCircleQuestion className="w-5 h-5 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-sm font-medium">Demander à Pécule</span>
          <span className="block text-xs">Une question à l'IA sur vos comptes</span>
        </span>
      </button>
      {open && <AskPecule {...props} onClose={() => setOpen(false)} />}
    </>
  );
};
