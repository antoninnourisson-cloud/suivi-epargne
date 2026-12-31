// « Vraiment ce montant ? » : la question posée avant d'enregistrer un montant invraisemblable
// (un chiffre en trop, une virgule oubliée, un compte ramené à zéro). Partagée par « Actualiser
// les soldes » et la clôture de l'année. Une question, jamais un refus.
import { AccountType } from '../types';
import { formatEUR } from './format';
import { must } from './must';

/**
 * Montant invraisemblable face à celui que Pécule connaît : un chiffre en trop ou en moins
 * (1 250 → 12 500), une virgule oubliée (1 250,30 → 125 030). Cinq fois plus ou cinq fois
 * moins, avec au moins 1 000 € d'écart ; le compte courant, qui reçoit la paie, est jugé plus
 * largement. Ramener à 0 € un compte qui contient de l'argent est toujours demandé. Un compte
 * neuf (0 €) ne demande rien.
 */
export const isUnlikelyBalance = (type: AccountType, before: number, after: number): boolean => {
  if (!(before > 0)) return false;
  if (after < 0.005) return before >= 1;
  const [factor, gap] = type === AccountType.COMPTE_COURANT ? [8, 3000] : [5, 1000];
  return Math.abs(after - before) >= gap && (after >= before * factor || after * factor <= before);
};

export interface OddAmount {
  /** Ce qui est saisi : « Livret A », « Livret A, votre part ». */
  name: string;
  amount: number;
  /** Ce que Pécule connaît, en une phrase : « Il y avait 1 250 € (vérifié hier). » */
  known: string;
}

/** Textes de la question : titre, une ligne par montant, et les deux réponses. */
export const oddAmountsQuestion = (
  odd: OddAmount[],
): { title: string; message: string; cancelLabel: string; confirmLabel: string } => ({
  title:
    odd.length === 1 ? `Vraiment ${formatEUR(must(odd[0], 'le montant douteux').amount)} ?` : 'Vraiment ces montants ?',
  message: odd.map(o => `${o.name} : ${formatEUR(o.amount)}. ${o.known}`).join('\n'),
  cancelLabel: 'Corriger',
  confirmLabel: "Oui, c'est juste",
});
