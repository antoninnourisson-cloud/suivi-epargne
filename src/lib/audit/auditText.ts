// Ce que « Vérifier mes données » dit de chaque écart : ce qui ne va pas, et ce que la correction
// change. Textes seulement (calculs : auditDocument ; correction : commands/repair).
import { formatEUR, longDay } from '../format';
import type { AccountNote, DataAudit, DataGap } from './auditDocument';

const count = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`;

export interface GapText {
  title: string;
  detail: string;
  /** Libellé du bouton de correction ; absent : rien à corriger d'ici. */ action?: string;
}

export const gapText = (g: DataGap): GapText => {
  switch (g.kind) {
    case 'balance': {
      const whose = g.part === 'parental' ? ' sur la part des parents' : '';
      return {
        title: `Écart de ${formatEUR(Math.abs(g.amount), 2)}${whose}`,
        detail:
          g.amount > 0
            ? "L'historique donne moins que le solde affiché. Comparez d'abord ce solde avec votre banque : s'il est juste, corrigez l'historique."
            : "L'historique donne plus que le solde affiché. Comparez d'abord ce solde avec votre banque : s'il est juste, corrigez l'historique.",
        action: "Corriger l'historique",
      };
    }
    case 'transfer':
      return g.legs === 1
        ? {
            title: `Virement de ${formatEUR(g.amount, 2)} du ${longDay(g.date)} : l'autre moitié manque`,
            detail:
              "Gardé, il devient un mouvement ordinaire. S'il n'a pas eu lieu, supprimez-le plutôt dans Comptes › Mouvements.",
            action: 'Garder ce mouvement',
          }
        : {
            title: `Virement de ${formatEUR(g.amount, 2)} du ${longDay(g.date)} : ses moitiés ne concordent pas`,
            detail: 'Elles deviendraient des mouvements ordinaires, un sur chaque compte.',
            action: 'Séparer les mouvements',
          };
    case 'pay':
      return {
        title: `${count(g.count, 'mouvement rattaché', 'mouvements rattachés')} à une paie qui n'existe plus`,
        detail: `Depuis le ${longDay(g.date)}. ${g.count > 1 ? 'Ils restent' : 'Il reste'} dans l'historique, seul le lien disparaît.`,
        action: 'Détacher de la paie',
      };
    case 'deposits':
      return {
        title: `Versements cumulés : ${formatEUR(g.total, 2)} sur la fiche, ${formatEUR(g.noted, 2)} d'après vos mouvements`,
        detail:
          "Le chiffre de votre banque fait foi. Si la fiche est juste, un versement noté est en trop, ou n'en est pas un : corrigez-le dans Comptes › Mouvements.",
        action: `Passer la fiche à ${formatEUR(g.noted, 2)}`,
      };
    case 'unreadable': {
      const name =
        g.where === 'subscription'
          ? `Abonnement « ${g.name || 'sans nom'} »`
          : g.where === 'donation'
            ? `Don « ${g.name || 'sans nom'} »`
            : 'Mouvement';
      return {
        title: `${name} : ${g.what} illisible`,
        detail:
          g.what === 'date'
            ? 'Pécule ne peut pas la deviner : sans elle, ni rappel ni bilan juste. À corriger dans son écran.'
            : 'Pécule ne peut pas le deviner : il compte pour 0 € en attendant. À corriger dans son écran.',
      };
    }
  }
};

export const noteText = (n: AccountNote): string =>
  n.kind === 'start'
    ? `solde de départ jamais noté : ${formatEUR(n.amount, 2)}, déduit du solde affiché`
    : `${count(n.count, 'virement', 'virements')} avec un compte supprimé ou renommé, ${n.count > 1 ? 'comptés comme des mouvements ordinaires' : 'compté comme un mouvement ordinaire'}`;

/** Le résultat en une phrase. */
export const auditSummary = ({ gaps, accounts }: DataAudit): string => {
  if (gaps.length > 0)
    return `${count(gaps.length, 'écart trouvé', 'écarts trouvés')}. Rien n'est modifié tant que vous ne corrigez pas.`;
  if (accounts.length === 0)
    return 'Aucun compte à vérifier pour le moment. Ajoutez votre premier compte dans Comptes.';
  return accounts.length === 1
    ? "Aucun écart : l'historique de votre compte explique son solde."
    : `Aucun écart : l'historique de vos ${accounts.length} comptes explique leurs soldes.`;
};
