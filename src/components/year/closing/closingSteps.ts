// Les étapes de la clôture vues par la feuille : textes, boutons, compteur et question de fermeture.
import type { YearClosingButton, YearClosingStep } from '../../../lib/yearClosing';
import { stepFilledOnScreen, type ClosingDrafts, type ClosingSheetModel } from '../../../lib/yearClosingSheet';
import { eur2 } from './closingFields';

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;
/** Étapes saisies dans la feuille. */
const INLINE = new Set(['balances', 'interest', 'statements']);
export const isInlineStep = (stepId: string) => INLINE.has(stepId);

/** Étape où se saisit la valeur au 31 décembre d'un compte. */
export const valueStep = (model: ClosingSheetModel, id: string) =>
  model.balances.some(l => l.accountId === id) ? 'balances' : 'statements';

export const stepItem = (s: YearClosingStep, key: string) => s.items.find(i => i.key === key);

// Textes des étapes saisies ici (la liste renvoie vers Actualiser).
export const detailOf = (model: ClosingSheetModel, s: YearClosingStep): string => {
  const { year } = model;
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
export const doneSummary = (model: ClosingSheetModel, s: YearClosingStep): string => {
  const { year } = model;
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

/** Boutons sous l'étape : aucun pour une étape saisie ici, un seul pour la restitution à préparer. */
export const stepButtons = (model: ClosingSheetModel, s: YearClosingStep): YearClosingButton[] =>
  isInlineStep(s.id)
    ? []
    : s.id === 'restitution' && model.restitution
      ? [{ label: 'Préparer la restitution', action: { type: 'navigate', view: 'parental' } }]
      : s.buttons;

/** « Clôturer » est le seul bouton plein de la feuille. */
export const buttonVariant = (
  s: YearClosingStep,
  index: number,
  closedOn: string | null | undefined,
  somethingToSave: boolean,
): 'tonal' | 'outlined' | 'filled' =>
  s.id === 'close' && !closedOn && !somethingToSave ? 'filled' : index === 0 && !s.done ? 'tonal' : 'outlined';

// Compteur : une étape compte dès qu'elle est complète à l'écran (avant « Enregistrer »), et
// l'étape « Clôturer » est comptée.
export const closingProgress = (model: ClosingSheetModel, drafts: ClosingDrafts) => {
  const { closing } = model;
  const total = closing.steps.length;
  const filled =
    closing.steps.filter(
      s => s.id !== 'close' && (s.done || (INLINE.has(s.id) && stepFilledOnScreen(model, s.id, drafts))),
    ).length + (closing.closedOn ? 1 : 0);
  const summary = closing.closedOn
    ? 'Année clôturée : plus de rappel de clôture.'
    : `${filled} étape${filled > 1 ? 's' : ''} sur ${total} faite${filled > 1 ? 's' : ''}`;
  const percent = total > 0 ? Math.round((filled / total) * 100) : 0;
  return { total, percent, summary };
};

/** Ce qu'il faut dire avant de clôturer ; vide : rien à dire. */
export const closeYearWarning = (left: string[], somethingToSave: boolean): string =>
  [
    left.length > 0
      ? `Il reste ${left.length > 1 ? `${left.length} étapes` : 'une étape'} :\n${left.map(t => `• ${t}`).join('\n')}\nLes rappels de clôture s'arrêteront quand même ; vous pourrez rouvrir l'année.`
      : null,
    somethingToSave
      ? 'Des saisies ne sont pas encore enregistrées : elles ne compteront pas dans la clôture. Pour les garder, annulez, puis touchez « Enregistrer mes saisies ».'
      : null,
  ]
    .filter(Boolean)
    .join('\n\n');
