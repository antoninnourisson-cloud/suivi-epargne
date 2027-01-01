// Les mots de la finance et ceux de Pécule, expliqués court et avec vos propres chiffres. La règle ne
// contient aucun montant ; chaque chiffre vient des calculs déjà utilisés par les écrans, jamais d'un
// nouveau. Un mot qui peut être remplacé par un mot simple l'est, au lieu d'entrer ici (docs/LEXIQUE.md).
import type { GlobalAppData } from '../types';
import { AccountType } from '../types';
import { fromCents, plus, toCents } from './cents';
import { accountCeiling } from './finance/ceilings';
import { clockDate } from './clock';
import { computeIncomeTax, PFU_INCOME_TAX_RATE, rateOn, type SalaryTaxEstimate } from './finance';
import { approxEUR, elideDe, formatEUR, formatFraction, formatPeriod, formatRate, formatNumber } from './format';
import { inflationOf, realRate } from './inflation';
import type { EmergencyFund } from './planning';

export type WordId =
  | 'decote'
  | 'tranche'
  | 'abattement'
  | 'net-imposable'
  | 'rfr'
  | 'prelevements-sociaux'
  | 'pfu'
  | 'fonds-euros'
  | 'plafond'
  | 'precaution'
  | 'inflation'
  | 'quinzaine'
  | 'interets-composes'
  | 'valorisation'
  | 'part'
  | 'disponibilite'
  | 'correction'
  | 'synchronisation'
  | 'copie-secours'
  | 'ofx'
  | 'gemini'
  | 'cle-picker';

export interface WordContext {
  data: Pick<GlobalAppData, 'accounts' | 'payslips' | 'fiscalConfig' | 'config'>;
  taxEstimate?: SalaryTaxEstimate;
  emergency?: EmergencyFund | null;
}
export interface GlossaryWord {
  id: WordId;
  word: string;
  /** Mot de l'app (et non de la finance ou de l'impôt) : rangé à part dans la feuille. */
  app?: true;
  /** Mots tapés dans la loupe pour le trouver. */
  words: string;
  /** La règle, en une ou deux phrases. */
  rule: string;
  /** Chez vous : null quand Pécule n'a pas le chiffre. */
  mine: (c: WordContext) => string | null;
}

const BOOKLETS = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];
const rateOf = (a: Parameters<typeof rateOn>[0]): number => rateOn(a, clockDate());
const eur0 = (n: number) => formatEUR(n, 0);
/** Montant d'un exemple (« sur 100 € ») : rien de personnel, lisible même quand l'app masque les montants. */
const example = (n: number, digits: 0 | 2 = 2): string => `${formatNumber(n, digits, digits)} €`;

export const GLOSSARY: readonly GlossaryWord[] = [
  {
    id: 'decote',
    word: 'Décote',
    words: 'decote reduction petit impot',
    rule: "Une réduction automatique pour les impôts modestes : sous un certain montant, l'État en efface une partie. Rien à demander.",
    mine: ({ data: { fiscalConfig: cfg }, taxEstimate: t }) => {
      if (!cfg || !t || !(t.taxableIncome > 0)) return null;
      const gross = computeIncomeTax(t.taxableIncome, cfg.taxBrackets),
        cut = gross - t.taxDue;
      return cut >= 0.5
        ? `Sur votre salaire : ${eur0(gross)} d'impôt avant décote, ${eur0(cut)} effacés, ${eur0(t.taxDue)} à payer pour l'année.`
        : gross > 0
          ? `Avec ${eur0(gross)} d'impôt sur votre salaire, vous êtes au-dessus du seuil : pas de décote.`
          : null;
    },
  },
  {
    id: 'tranche',
    word: "Tranche d'impôt",
    words: 'tranche marginal taux bareme progressif tmi',
    rule: "Le revenu est découpé en tranches, chacune avec son taux. Gagner plus ne fait jamais payer plus sur les tranches d'avant : seul ce qui dépasse est taxé au taux du dessus.",
    mine: ({ data: { fiscalConfig: cfg }, taxEstimate: t }) => {
      if (!cfg || !t || !(t.taxableIncome > 0)) return null;
      const sorted = [...cfg.taxBrackets]
        .map(b => ({ limit: b.limit || Infinity, rate: b.rate }))
        .sort((a, b) => a.limit - b.limit);
      const top = sorted.find(b => t.taxableIncome <= b.limit);
      return top
        ? `Votre tranche la plus haute : ${formatFraction(top.rate)}. L'impôt réel, lui, fait ${formatFraction(t.taxDue / t.beforeAllowance)} de votre net imposable.`
        : null;
    },
  },
  {
    id: 'abattement',
    word: 'Abattement forfaitaire',
    words: 'abattement 10 % frais professionnels forfait',
    rule: "Avant de calculer l'impôt, l'État retire une part fixe de votre salaire imposable pour vos frais de travail (trajets, repas). C'est automatique, sauf si vous choisissez les frais réels.",
    mine: ({ data: { fiscalConfig: cfg }, taxEstimate: t }) =>
      (cfg ? `Part retirée : ${formatFraction(cfg.standardAllowance)}, avec un minimum et un maximum.` : '') +
      (t && t.beforeAllowance > 0
        ? ` Chez vous : ${eur0(t.beforeAllowance)} de salaire imposable, dont ${eur0(t.beforeAllowance - t.taxableIncome)} retirés. L'impôt se calcule sur ${eur0(t.taxableIncome)}.`
        : ''),
  },
  {
    id: 'net-imposable',
    word: 'Net imposable',
    words: 'net imposable fiscal salaire',
    rule: "Le salaire sur lequel l'impôt est calculé. Il dépasse le net versé : une partie des cotisations et la mutuelle payée par l'employeur y sont ajoutées.",
    mine: ({ data }) => {
      const last = [...(data.payslips ?? [])]
        .filter(p => p.extracted.netTaxable && p.extracted.period)
        .sort((a, b) => b.extracted.period!.localeCompare(a.extracted.period!))[0];
      const net = last?.extracted.netAmount ?? last?.extracted.netPaid;
      return last
        ? `Sur votre fiche ${elideDe(formatPeriod(last.extracted.period!))} : ${formatEUR(last.extracted.netTaxable!)} imposables${net ? `, pour ${formatEUR(net)} nets` : ''}.`
        : null;
    },
  },
  {
    id: 'rfr',
    word: 'Revenu fiscal de référence',
    words: 'rfr revenu fiscal reference avis lep aides',
    rule: "Le chiffre de votre avis d'imposition qui ouvre ou ferme des droits : le LEP, certaines aides, des tarifs réduits.",
    mine: ({ data }) => {
      const years = Object.entries(data.config?.rfrByYear ?? {})
        .filter(([, v]) => v > 0)
        .sort((a, b) => Number(b[0]) - Number(a[0]));
      return years[0]
        ? `Le vôtre, sur les revenus ${years[0][0]} : ${eur0(years[0][1])}.`
        : "Lisez votre avis dans Paramètres, « Avis d'imposition (LEP) » : Pécule le retiendra.";
    },
  },
  {
    id: 'prelevements-sociaux',
    word: 'Prélèvements sociaux',
    words: 'prelevements sociaux csg crds gains',
    rule: "Une part retenue sur les gains d'épargne, en plus de l'impôt. Le Livret A, le LDDS et le LEP n'en paient jamais.",
    mine: ({ data: { fiscalConfig: cfg } }) =>
      cfg
        ? `Aujourd'hui ${formatFraction(cfg.socialChargesCapital)} : sur 100 € de gains d'un PEA, ${example(cfg.socialChargesCapital * 100)}.${cfg.socialChargesLifeInsurance !== undefined ? ` L'assurance vie garde ${formatFraction(cfg.socialChargesLifeInsurance)}.` : ''}`
        : null,
  },
  {
    id: 'pfu',
    word: 'Prélèvement forfaitaire (flat tax)',
    words: 'pfu flat tax forfaitaire unique 30 %',
    rule: "Le taux unique appliqué d'office à la plupart des gains de placement : une part d'impôt et une part de prélèvements sociaux, sans tenir compte de vos revenus.",
    mine: ({ data: { fiscalConfig: cfg } }) =>
      cfg
        ? `${formatFraction(PFU_INCOME_TAX_RATE)} d'impôt + ${formatFraction(cfg.socialChargesCapital)} de prélèvements sociaux = ${formatFraction(PFU_INCOME_TAX_RATE + cfg.socialChargesCapital)}. Sur 100 € de gains, il reste ${example(100 * (1 - PFU_INCOME_TAX_RATE - cfg.socialChargesCapital))}.`
        : null,
  },
  {
    id: 'fonds-euros',
    word: 'Fonds en euros',
    words: 'fonds euros assurance vie garanti unites de compte',
    rule: "La partie d'une assurance vie dont l'assureur garantit le capital, parfois avant ses frais de gestion. Le taux de l'année est annoncé en début d'année suivante. Le reste, les « unités de compte », peut monter ou baisser.",
    mine: ({ data }) => {
      const av = (data.accounts ?? []).find(a => a.type === AccountType.ASSURANCE_VIE && rateOf(a) > 0);
      return av ? `Le vôtre : ${formatRate(rateOf(av))} sur « ${av.name} ».` : null;
    },
  },
  {
    id: 'plafond',
    word: "Plafond d'un livret",
    words: 'plafond livret a ldds lep maximum',
    rule: 'Le maximum que vous pouvez verser. Les intérêts, eux, peuvent le faire dépasser et continuent de rapporter.',
    mine: ({ data }) => {
      const cfg = data.fiscalConfig;
      if (!cfg) return null;
      const rows = (data.accounts ?? [])
        .filter(a => BOOKLETS.includes(a.type))
        .map(a => {
          const ceiling = accountCeiling(a, cfg),
            room = ceiling - a.totalAmount;
          return `${a.name} : ${room >= 1 ? `encore ${eur0(room)} de place` : 'au plafond'} (${eur0(ceiling)})`;
        });
      return rows.length ? `${rows.join('. ')}.` : null;
    },
  },
  {
    id: 'precaution',
    word: 'Épargne de précaution',
    words: 'precaution matelas securite imprevu mois de depenses',
    rule: "L'argent gardé disponible pour un coup dur : panne, soin, perte de revenu. Il reste sur des livrets, avant tout placement qui peut baisser.",
    mine: ({ emergency: e }) =>
      e && e.target > 0
        ? `Votre objectif : ${e.months} mois de dépenses, soit ${eur0(e.target)}. ${e.reached ? 'Il est atteint.' : `Il manque ${approxEUR(e.missing)}.`}`
        : null,
  },
  {
    id: 'inflation',
    word: 'Inflation',
    words: 'inflation prix pouvoir d achat reel insee',
    rule: "La hausse moyenne des prix. Un placement qui rapporte moins que l'inflation augmente en euros, mais achète moins.",
    mine: ({ data }) => {
      if (!data.fiscalConfig) return null;
      const i = inflationOf(data.fiscalConfig);
      const la = (data.accounts ?? []).find(a => a.type === AccountType.LIVRET_A && rateOf(a) > 0);
      const base = `${formatRate(i.rate)} en ${i.year} selon l'INSEE.`;
      if (!la) return base;
      const real = realRate(rateOf(la), i.rate);
      return `${base} Votre Livret A à ${formatRate(rateOf(la))} ${real >= 0 ? 'gagne donc' : 'perd donc'} ${formatRate(Math.round(Math.abs(real) * 10) / 10)} de pouvoir d'achat par an.`;
    },
  },
  {
    id: 'quinzaine',
    word: 'Quinzaine',
    words: 'quinzaine interets livret 1er 16 du mois date',
    rule: 'Les livrets comptent les intérêts par quinzaine : du 1er au 15, puis du 16 à la fin du mois. Un dépôt rapporte à partir de la quinzaine suivante ; un retrait fait perdre celle en cours. Versez juste avant le 1er ou le 16, retirez juste après.',
    mine: ({ data }) => {
      const la = (data.accounts ?? []).find(a => a.type === AccountType.LIVRET_A && rateOf(a) > 0);
      return la
        ? `Sur votre Livret A, une quinzaine de retard sur 1 000 € coûte ${example((1000 * rateOf(la)) / 100 / 24)}.`
        : null;
    },
  },
  {
    id: 'interets-composes',
    word: 'Intérêts composés',
    words: 'interets composes boule de neige annees',
    rule: "Les intérêts d'une année rapportent à leur tour l'année d'après. L'effet est faible au début, net après dix ans.",
    mine: ({ data }) => {
      const best = [...(data.accounts ?? [])]
        .filter(a => rateOf(a) > 0 && a.ownedAmount > 0)
        .sort((a, b) => b.ownedAmount - a.ownedAmount)[0];
      if (!best) return null;
      const r = rateOf(best) / 100,
        plain = 1000 * r * 10,
        compound = 1000 * ((1 + r) ** 10 - 1);
      return `1 000 € à ${formatRate(rateOf(best))} (« ${best.name} ») pendant 10 ans : ${example(compound, 0)} d'intérêts, dont ${example(compound - plain, 0)} gagnés sur les intérêts eux-mêmes.`;
    },
  },
  {
    id: 'valorisation',
    word: 'Variation de valeur',
    words: 'valorisation plus value moins value cours bourse variation',
    rule: "Un placement en bourse vaut plus ou moins selon les cours. Ce n'est pas de l'argent mis de côté, ni une perte tant que vous ne vendez pas : Pécule le compte à part de votre épargne.",
    mine: () => null,
  },
  {
    id: 'part',
    app: true,
    word: 'Votre part',
    words: 'votre part capital de vos parents moi rendre restitution',
    rule: 'Ce qui est à vous sur un compte. Le reste est le capital de vos parents : Pécule ne le compte jamais dans votre épargne et ne le propose jamais pour un retrait. Ses intérêts, eux, sont à vous.',
    mine: ({ data }) => {
      const accounts = data.accounts ?? [];
      const total = (of: (a: (typeof accounts)[number]) => number) =>
        fromCents(plus(...accounts.map(a => toCents(of(a)))));
      const parents = total(a => a.parentalCapital);
      return parents > 0
        ? `Votre part : ${formatEUR(total(a => a.ownedAmount))}. Capital de vos parents : ${formatEUR(parents)}.`
        : null;
    },
  },
  {
    id: 'disponibilite',
    app: true,
    word: 'Disponible, retirable avec impôt, bloqué',
    words: 'disponible retirable avec impot bloque retrait hachures',
    rule: "Disponible : vous le retirez quand vous voulez, sans rien perdre. Retirable avec impôt : vous pouvez le retirer aujourd'hui, mais l'impôt est plus lourd avant une certaine date (PEA, assurance vie). Bloqué : il ne peut pas sortir avant sa date (épargne salariale, retraite, PEL).",
    mine: () => null,
  },
  {
    id: 'correction',
    app: true,
    word: 'Correction de solde',
    words: 'correction solde ecart pas de l epargne',
    rule: 'Un écart entre Pécule et votre banque, remis juste sans dire que vous avez épargné. Elle change le solde, jamais le total de votre épargne du mois. Pour un vrai versement ou des intérêts, passez par « Actualiser ».',
    mine: () => null,
  },
  {
    id: 'synchronisation',
    app: true,
    word: 'Synchronisation',
    words: 'synchronisation synchroniser drive enregistrer appareils hors ligne',
    rule: "Pécule écrit chaque changement dans un fichier de votre Google Drive, et le relit à l'ouverture : vos appareils montrent ainsi la même chose. Sans réseau, le changement attend sur cet appareil, puis part tout seul.",
    mine: () => null,
  },
  {
    id: 'copie-secours',
    app: true,
    word: 'Sauvegarde de secours chiffrée',
    words: 'sauvegarde copie secours chiffree code de secours cle serveur',
    rule: 'Une copie de vos données gardée par le serveur de Pécule, au cas où votre fichier Drive serait perdu. Elle est rendue illisible avant de partir : seul votre code de secours la rouvre. Sans ce code, personne ne le peut, Pécule compris.',
    mine: () => null,
  },
  {
    id: 'ofx',
    app: true,
    word: 'Relevé OFX ou CSV',
    words: 'ofx csv releve banque fichier import telecharger',
    rule: "Deux formats de fichier que le site de votre banque propose au téléchargement, souvent dans « Télécharger mes opérations ». Pécule les lit sur votre appareil, sans rien envoyer. Un CSV s'ouvre aussi dans Excel.",
    mine: () => null,
  },
  {
    id: 'gemini',
    app: true,
    word: 'Gemini',
    words: 'gemini google ia intelligence artificielle cle quota',
    rule: "L'intelligence artificielle de Google. Pécule s'en sert pour lire un document (fiche de paie, relevé, avis d'impôt) ou répondre à une question, quand vous le demandez, et parfois pour vérifier les taux et plafonds officiels. C'est votre propre clé qui sert, et rien ne s'enregistre sans votre accord.",
    mine: () => null,
  },
  {
    id: 'cle-picker',
    app: true,
    word: 'Clé Google Picker',
    words: 'cle picker google drive choisir fichier',
    rule: "Un code gratuit, créé une fois chez Google, qui ouvre la fenêtre où vous choisissez un fichier de votre Drive. Sans elle, vous pouvez toujours prendre le fichier sur l'appareil.",
    mine: () => null,
  },
];

export const findWord = (id: string): GlossaryWord | undefined => GLOSSARY.find(w => w.id === id);
