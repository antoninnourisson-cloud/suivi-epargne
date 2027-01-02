// ================================================
// FILE: src/types.ts
// ================================================

// Valeurs enregistrées telles quelles dans le fichier : ne jamais en renommer une. L'ordre
// est celui de la liste « Type » de la fiche d'un compte.
export enum AccountType {
  LIVRET_A = 'Livret A',
  LDDS = 'LDDS',
  LEP = 'LEP',
  // Livret d'une banque (souvent à taux promotionnel) : intérêts imposés chaque année.
  LIVRET_BANCAIRE = 'Livret bancaire',
  // Épargne logement : régime fiscal selon la date d'ouverture (voir lib/finance/capitalTax).
  CEL = 'CEL',
  PEL = 'PEL',
  // Argent placé jusqu'à une échéance (`contractEndDate`), intérêts imposés.
  COMPTE_A_TERME = 'Compte à terme',
  COMPTE_COURANT = 'Compte Courant',
  PEA = 'PEA',
  // Compte-titres ordinaire : plus-values imposées à la vente, versements suivis.
  CTO = 'Compte-titres',
  PER = 'PER',
  ASSURANCE_VIE = 'Assurance Vie',
  PEE = 'PEE',
  CRYPTO = 'Crypto',
  IMMOBILIER = 'Immobilier',
  // Dépôt de garantie, caution : compté dans le patrimoine, jamais dans l'argent disponible.
  // `contractEndDate` : le jour où le réclamer (rappel).
  A_RECUPERER = 'Argent à récupérer',
  AUTRE = 'Autre',
}

export interface AccountMovement {
  id: string;
  date: string;
  amount: number;
  label: string;
  type: 'IN' | 'OUT';
  linkId?: string;
  // 'valuation' : variation de valeur d'un placement (cours, gains) et non un versement ou
  // un retrait d'argent. Exclu du « placé ce mois-ci ».
  // 'parental' : mouvement de la PART DES PARENTS (ajout, correction, restitution). Exclu
  // de tout ce qui concerne votre part, mais compté pour reconstituer le solde total
  // passé (intérêts). Absent = argent de votre part réellement bougé.
  // 'adjustment' : correction de solde qui n'est PAS de l'épargne (ex. erreur de saisie,
  // intérêts crédités, argent qui n'a fait que transiter). Compte dans les soldes, pas dans
  // « Placé », le taux d'épargne ni les bilans.
  kind?: 'valuation' | 'parental' | 'adjustment';
  // Marque stable des mouvements spéciaux (le libellé, lui, peut être renommé).
  // 'initial' : solde à l'ajout du compte dans l'app, et sa correction à la baisse (sortie datée du
  // même jour, posée par la clôture) : jamais de l'épargne, ni versée, ni retirée.
  // 'interest' : intérêts crédités, posé par Actualiser, la clôture de l'année, l'ajout rapide
  // et la lecture d'un relevé (toujours avec `kind: 'adjustment'`).
  // 'reading' : écart constaté en lisant le solde à la banque (Actualiser, fiche du compte,
  // relevé, clôture), à la différence d'un dépôt marqué « Pas de l'épargne ».
  // 'deposit-correction' : versement noté en trop sur un placement (clôture de l'année) ; il
  // diminue les versements, ce n'est pas un retrait. En entrée : cette correction, reprise.
  // 'reread' : reprise, à la date d'un solde relu en janvier, de ce que la clôture apprend sur le
  // 31 décembre (ce solde le comprenait déjà). Elle se lit avec l'écart de cette relecture
  // (lib/finance : settledMovements), jamais comme un versement ou un retrait à part.
  // 'kept' : argent des parents gardé (leur part sort, la vôtre monte d'autant, le même jour et sur le
  // même compte) : rien n'a bougé à la banque, et ce n'est pas de l'épargne.
  // 'deposit' : « c'est de l'argent que j'ai versé (ou retiré) », répondu pour un mouvement dont le libellé parle
  // d'intérêts, ou pour l'écart d'un solde relu : il ne se demande plus.
  tag?: 'initial' | 'restitution' | 'kept' | 'interest' | 'reading' | 'deposit-correction' | 'reread' | 'deposit';
  // Lignes d'une même saisie qui se compensent (clôture : intérêts au 31 décembre et leur reprise
  // sur le solde relu) : supprimées ensemble, sinon le solde du jour deviendrait faux.
  groupId?: string;
  // Reprise ('reread') : les lectures de solde qu'elle corrige (AccountMovement.id). Elles se lisent, se
  // suppriment et changent de nature avec elle ; une autre lecture du même jour, non.
  rereadOf?: string[];
  // Correction de versements ('deposit-correction', ou 'initial' sur le solde de départ) : le mouvement
  // qu'elle corrige (AccountMovement.id). Elle se supprime et change de nature avec lui.
  correctionOf?: string;
  // Versement fait au titre d'une paie (PayRecord.id) : il compte dans l'épargne du mois de
  // cette paie, quelle que soit sa date (lib/payCalendar). Absent = rattaché par sa date.
  payId?: string;
  // Placement suivi : effet réel de ce mouvement sur `totalDeposits`. Toujours noté pour un retrait
  // (il emporte une part des gains) ; pour le reste, seulement si sa nature ne le dit pas (versement
  // marqué « Pas de l'épargne », correction arrêtée à 0 €). Retrait sans ce champ : enregistré avant cette règle.
  // `null` : il en a eu un, qu'on ne peut plus retrouver.
  depositsDelta?: number | null;
  // Argent venu d'un autre PER : un transfert, jamais un versement déductible, même une fois l'ancien PER supprimé.
  fromPer?: true;
}

export interface RateChange {
  date: string; // date à laquelle ce taux est devenu actif
  rate: number; // taux (%) en vigueur à partir de cette date
}

export interface SavingsAccount {
  id: string;
  name: string;
  type: AccountType;
  institution: string;
  totalAmount: number;
  ownedAmount: number;
  parentalCapital: number;
  interestRate?: number;
  openingDate?: string;
  contractEndDate?: string;
  ceiling?: number;
  // Toujours présent (migrate() le crée vide) : jamais `undefined` après chargement.
  movements: AccountMovement[];
  isTaxable?: boolean;
  rateHistory?: RateChange[];
  tags?: string[];
  // Versements cumulés (PEA, Assurance Vie, Crypto…), distincts de la valeur du compte :
  // la différence est la plus-value latente, seule part imposée lors d'un retrait.
  // Absent = inconnu (l'app ne devine pas).
  totalDeposits?: number;
  // Frais de gestion annuels (%) d'un contrat (unités de compte). Le taux servi d'un fonds
  // euros est déjà net de frais : laisser vide. Absent = 0.
  managementFee?: number;
  // Assurance vie : part du contrat en fonds euros (%). Sur cette part, les prélèvements
  // sociaux sont déjà payés chaque année : un retrait n'en redoit pas. Absent = prudent
  // (tout compté au retrait).
  euroFundPct?: number;
  // Dernière vérification du taux (même inchangé) : éteint le rappel de révision.
  rateReviewedAt?: string;
  // Compte tenu par un établissement à l'étranger (néobanque, courtier, plateforme crypto) :
  // à déclarer chaque année (case 8UU, formulaire 3916 ou 3916-bis). Absent = non précisé.
  heldAbroad?: boolean;
  // Dernier solde constaté ('YYYY-MM-DD') : posé par « Actualiser » et par la fiche du compte,
  // jamais par un versement prévu (liste de paie, mouvement régulier). Absent = d'après les
  // mouvements (voir lib/freshness).
  balanceCheckedAt?: string;
  // Instant (temps universel) où ce solde a été noté : départage un solde et un virement coché le
  // même jour (lib/lowPoint). Absent = inconnu.
  balanceNotedAt?: string;
  // « Autre » : argent bloqué (retrait impossible avant une date). Absent = disponible.
  blocked?: boolean;
}

export interface PortfolioSnapshot {
  date: string;
  totalAmount: number;
  ownedAmount: number;
}

export interface ExpenseSnapshot {
  date: string;
  total: number;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  paymentMethod?: string;
}

// Champs extraits d'une fiche de paie par l'IA. Tous optionnels : une extraction
// partielle (fiche illisible, champ absent) ne doit jamais bloquer l'enregistrement,
// l'utilisateur complète/corrige à la main avant de valider.
/** Solde d'un avis d'imposition, tel qu'il est écrit sur l'avis (Pécule ne calcule rien). */
export interface TaxNoticeBalance {
  kind: 'due' | 'refund'; // due : reste à payer ; refund : remboursement
  amount: number; // en euros, positif
  date?: string; // AAAA-MM-JJ : date de prélèvement ou de versement écrite sur l'avis
}

export interface PayslipExtractedData {
  employer?: string;
  period?: string; // "2026-08" par ex.
  grossAmount?: number;
  // Cotisations et contributions salariales totales retenues sur le brut ce mois.
  socialCharges?: number;
  netAmount?: number; // Net à payer AVANT impôt sur le revenu
  netTaxable?: number; // Net imposable (assiette, différent du net à payer)
  navigoRefund?: number;
  mealVouchers?: number;
  // Part salariale de la mutuelle retenue ce mois.
  mutuelleCost?: number;
  // Prélèvement à la source réellement appliqué ce mois (pas une estimation de barème).
  incomeTaxWithheld?: number;
  // Net réellement viré en banque après impôt — la vérité de terrain à laquelle
  // comparer le "Super Net" théorique du Pilotage.
  netPaid?: number;
}

// Versement (ou retrait) qui revient chaque mois. L'app ne l'écrit JAMAIS toute seule :
// elle le propose le moment venu, l'utilisateur confirme (cohérent avec le reste de l'app,
// où aucun montant n'entre dans les données sans validation humaine).
export interface RecurringMovement {
  id: string;
  accountId: string;
  amount: number;
  type: 'IN' | 'OUT';
  label: string;
  dayOfMonth: number; // 1-31 ; ramené au dernier jour pour les mois plus courts
  active: boolean;
}

export type SubscriptionFrequency = 'weekly' | 'monthly' | 'quarterly' | 'semiannual' | 'yearly';

// Abonnement prélevé sur un compte (courant en général) : ne touche jamais aux soldes de
// l'app, sert uniquement aux rappels avant prélèvement.
export interface Subscription {
  id: string;
  name: string;
  amount: number;
  debitAccount: string; // texte libre : « Compte joint BP », « Carte Boursorama »…
  frequency: SubscriptionFrequency;
  anchorDate: string; // 'YYYY-MM-DD' d'un prélèvement connu : les suivants en découlent
  active: boolean;
  // Anciens prix (le plus récent en dernier) : repère les hausses.
  priceHistory?: { date: string; amount: number }[];
  // Dernière confirmation « toujours utile » (revue tous les 6 mois).
  reviewedAt?: string;
  // Préavis de résiliation en jours (abonnements trimestriels, semestriels, annuels).
  noticeDays?: number;
  // Abonnement partagé : ma part de chaque prélèvement, en euros. Le budget compte cette part,
  // l'agenda et les rappels annoncent `amount`, le prélèvement réel.
  share?: number;
  // Paiement en plusieurs fois : nombre de prélèvements, le premier à `anchorDate`. Absent : sans fin.
  payments?: number;
}

// Envie : un achat envisagé (onglet « Envies » du Pilotage). Ne touche jamais aux soldes ;
// n'est jamais envoyée à Gemini. La catégorie est le NOM d'une catégorie de
// `config.wishCategories` (ou des catégories par défaut, voir lib/wishes).
export interface Wish {
  id: string;
  name: string;
  /** Lien http ou https seulement (ouvert dans un nouvel onglet). */
  url?: string;
  /** Prix relevé, en euros. Absent : envie notée à la volée, prix à compléter. */
  price?: number;
  /** 'YYYY-MM-DD' : jour où ce prix a été relevé (à revérifier au-delà de 3 mois). Absent avec le prix. */
  priceDate?: string;
  category: string;
  note?: string;
  /** 'YYYY-MM-DD' : jour de l'achat (envie passée dans « Achetées »). */
  boughtAt?: string;
  /** Prix payé, au moment de l'achat. */
  boughtPrice?: number;
  /** 'YYYY-MM-DD' : jour où l'envie a été notée (« Encore envie ? » une semaine plus tard). */
  addedAt?: string;
  /** 'YYYY-MM-DD' : réponse « Toujours envie » ; la question n'est posée qu'une fois. */
  stillWantedAt?: string;
}

// Don à une association, noté pour la déclaration de revenus (réduction d'impôt).
export interface Donation {
  id: string;
  date: string; // 'YYYY-MM-DD' : l'année du don = l'année de revenus déclarée
  amount: number;
  organization: string;
  // 75 : organisme d'aide aux personnes en difficulté (repas, soins, logement) ;
  // 66 : tout autre organisme d'intérêt général.
  rate: 66 | 75;
  receiptReceived: boolean;
  receiptFileId?: string; // reçu fiscal choisi sur le Drive (Google Picker)
  receiptFileName?: string;
  note?: string;
}

// Virements de la paie du mois, cochés un par un (voir PayChecklist).
export interface PayChecklistLine {
  key: string; // 't:<libellé>' (virement sortant) ou 's:<compte>' (épargne)
  label: string;
  amount: number; // montant prévu
  kind: 'transfer' | 'saving';
  accountId?: string; // épargne : compte de l'app crédité
  detail?: string;
  added?: true; // ligne ajoutée à la main (« Autre compte »), hors plan conseillé
}
export interface PayChecklist {
  month: string; // 'YYYY-MM' : le plan est figé pour ce mois-là
  lines: PayChecklistLine[];
  // Virements faits : montant réel (peut différer du prévu) et mouvement enregistré ;
  // `accountId` : compte réellement crédité quand il diffère de celui de la ligne.
  // `on` : jour du virement d'une ligne sans mouvement ('YYYY-MM-DD'). `at` : instant de la coche
  // (temps universel), pour un virement du jour : comparé à celui du solde noté (lib/lowPoint).
  // Absents des coches d'avant le 31 décembre 2026.
  done: Record<
    string,
    { amount: number; movementId?: string; alreadyRecorded?: boolean; accountId?: string; on?: string; at?: string }
  >;
}

// Une paie reçue (ou un versement en plus : prime à part, deuxième employeur) et ce qu'on en
// a fait. Elle ouvre le « mois d'épargne » `savingsMonth` (lib/payCalendar) : du jour de
// réception à la paie suivante. Remplace l'ancienne liste unique `payChecklist`, les
// réglages `config.payAdjustment` et les points de paie validés (schéma v3).
export interface PayRecord {
  id: string;
  receivedOn: string; // 'YYYY-MM-DD' : arrivée sur le compte
  savingsMonth: string; // 'YYYY-MM' : savingsMonthOf(receivedOn), modifiable paie par paie
  amount: number; // net reçu, prime comprise
  bonus?: number; // dont prime ou exceptionnel (placé en entier par défaut)
  kind?: 'extra'; // versement en plus : s'ajoute au mois en cours, n'en ouvre pas
  nature?: ExtraNature; // versement en plus seulement : sa nature (absente : « Autre »)
  toSave?: number; // ancien « À placer sur cette paie » forcé, hors prime (ex-PayAdjustment.capacity) : lu, plus écrit
  // Compte courant au moment de la paie : `before` = ce qui restait avant la paie (négatif :
  // découvert), compté dans la répartition ; `seen` = solde lu, paie comprise. Absent (paies
  // plus anciennes) : 0, la répartition reste celle d'avant.
  balance?: PayBalance;
  lines: PayChecklistLine[]; // répartition conseillée, figée (vide : pas encore figée)
  // Épargne conseillée sans ligne, faute de compte (LDDS à ouvrir), figée avec `lines` : elle compte
  // dans l'objectif du mois. Absente : tout avait un compte, ou paie d'avant le 31 décembre 2026.
  unplaced?: number;
  done: PayChecklist['done']; // ce qui a été fait, lignes ajoutées comprises
  reviewedAt?: string; // 'YYYY-MM-DD' : bilan du mois d'épargne validé
  payslipId?: string; // fiche de paie liée, si importée
  // Frais avancés remboursés avec cette paie : hors de `amount` (pas du salaire), ils restent
  // sur le compte courant. `advanceIds` : les lignes réglées (lib/advances).
  reimbursed?: number;
  advanceIds?: string[];
  // Constat posé sur le compte courant par « Tout est fait » : permet d'y remettre (ou d'en
  // retirer) une ligne décochée ou recochée tant qu'aucun solde plus récent n'a été lu.
  currentReading?: {
    accountId: string;
    date: string;
    stays: number;
    movementId?: string;
    checkedBefore?: string;
  };
}

/** Frais pris par la banque, notés à la lecture d'un relevé (lib/statementInsights). */
export interface BankFee {
  id: string;
  date: string;
  label: string;
  amount: number;
}

// Argent avancé (lib/advances), sans effet sur les soldes : des frais pour le travail, remboursés
// avec une paie, ou un compte avec quelqu'un (`who`, un prénom).
export interface Advance {
  id: string;
  kind: 'work' | 'person';
  who?: string;
  /** Personne seulement : c'est vous qui devez. */
  iOwe?: true;
  amount: number;
  label?: string;
  date: string; // 'YYYY-MM-DD'
  /** Réglée à la main ; une paie qui la rembourse la règle aussi (PayRecord.advanceIds). */
  settledOn?: string;
}

// Nature de l'argent reçu en plus de la paie (lib/extraNature) : un remboursement reste sur
// le compte courant, une vente, un cadeau ou autre chose est placé.
export type ExtraNature = 'refund' | 'sale' | 'gift' | 'other';

// Retrait prévu (« J'ai besoin d'argent », lib/needMoney) : `date` est le jour conseillé pour le
// faire (jamais après `needDate`, le jour du besoin) ; chaque ligne prend sur votre part d'un compte.
export interface PlannedWithdrawalLine {
  accountId: string;
  amount: number;
}
export interface PlannedWithdrawal {
  id: string;
  date: string;
  needDate: string;
  lines: PlannedWithdrawalLine[];
}

// D'où vient le solde : saisi, solde connu de Pécule, estimation (solde connu + paie), ou
// inconnu (« Je ne sais pas » : compté 0).
export type PayBalanceSource = 'typed' | 'known' | 'estimated' | 'unknown';
export interface PayBalance {
  seen?: number;
  before: number;
  source: PayBalanceSource;
  /** Le solde lu comprend la paie. Absent (avant le 31 décembre 2026) : déduit des montants. */
  withPay?: boolean;
  /** Prélèvements connus passés entre l'arrivée de la paie et ce solde, rendus à `before` (lib/knownDebits). */
  debited?: number;
}

// Ancien format (schéma v2), converti en PayRecord par migrate() puis retiré : réglages de
// la paie en cours. Lu seulement par migrate() (lib/payAdjustment, sanitizePayAdjustment).
export interface PayAdjustment {
  period: string; // 'YYYY-MM' : mois de la paie concernée (payPeriodOf)
  capacity?: number; // « Capacité d'épargne du mois » saisie (remplace le calcul)
  extra?: number; // « Somme en plus à placer » (prime, cadeau…)
}

// Restitution du capital parental (prévue fin 2026).
export interface ParentalRestitution {
  plannedDate?: string; // 'YYYY-MM-DD' : date prévue du retrait (rappels)
  done?: {
    /** Vos parents vous laissent leur capital : rien n'a été rendu, tout est devenu votre part. */
    kept?: true;
    date: string; // date du retrait réel, ou du jour où il devient le vôtre
    accounts: { accountId: string; name: string; amount: number }[]; // capital rendu par compte
    interestsOffered: { year: number; amount: number }[]; // intérêts de leur capital, offerts
  };
}

/** Prêt étudiant (lib/loan) : l'échéancier part du prochain prélèvement connu, puis suit le calendrier. */
/** Qui paie une mensualité : vos parents, votre paie, ou la somme réservée. */
export type LoanPayer = 'parents' | 'pay' | 'reserve';
export interface LoanPayment {
  date: string;
  amount: number;
  by: LoanPayer;
}

export interface StudentLoan {
  /** Mensualité prélevée, assurance comprise. */
  monthly: number;
  /** Jour civil du premier prélèvement compté dans `count`. */
  nextOn: string;
  /** Jour du mois voulu, quand `nextOn` tombe dans un mois trop court (le 31, noté le 28 février). */
  day?: number;
  /** Mensualités à partir de `nextOn`, comprise. */
  count: number;
  /** Dont les premières, payées par vos parents. */
  parents?: number;
  /** Part de votre épargne réservée à vos mensualités : elle reste sur vos comptes. */
  reserve?: number;
  /** Mois du prélèvement ('AAAA-MM') que vous payez avec la réserve ; les autres passent par la paie. */
  fromReserve?: string[];
  /** Capital restant dû juste avant `nextOn`, et taux annuel en % : facultatifs, pour simuler un remboursement d'avance. */
  capital?: number;
  rate?: number;
  /** Mensualités déjà prélevées quand la fiche a été modifiée : l'échéancier, lui, repart de `nextOn`. */
  past?: LoanPayment[];
}

// Clôture d'une année (voir lib/yearClosing). Les étapes que l'app constate d'après les
// données (soldes, intérêts, relevés, restitution) n'y sont pas : seules les coches à la main.
export interface YearClosingRecord {
  closedOn?: string; // 'YYYY-MM-DD' : année marquée comme clôturée
  checked?: string[]; // coches à la main (« review », « tax-return », « archive-json »…)
}

export interface PayslipRecord {
  id: string;
  // Fichier resté à sa place sur le Drive de l'utilisateur (sélectionné via Google
  // Picker) : jamais de copie, juste la référence pour le rouvrir depuis Drive.
  fileId: string;
  fileName: string;
  addedAt: string; // date ISO d'import dans l'app
  extracted: PayslipExtractedData;
  // L'utilisateur a relu/corrigé l'extraction avant de l'enregistrer : sert à distinguer
  // une extraction encore brute d'une donnée validée, avant tout usage (ex: pré-remplissage).
  reviewed: boolean;
  // Deuxième fiche du même mois enregistrée avec « Ajouter » (deuxième employeur, rappel
  // de salaire) : additionnée aux autres. Sans ce marquage, seule la fiche la plus récente
  // d'un mois compte dans les sommes (lib/payslipChecks, countedPayslips).
  addsToPeriod?: boolean;
}

export interface TaxBracket {
  limit: number;
  rate: number;
}

/** Un plafond légal remplacé le `replacedOn` (AAAA-MM-JJ) : il valait jusqu'à la veille. */
export interface PastCeiling {
  key: 'livretA' | 'ldds' | 'lep';
  amount: number;
  replacedOn: string;
}

export interface FiscalConfig {
  salaryChargesRate: number;
  // Prélèvements sociaux sur les revenus du capital (18,6 % depuis le 1er janvier 2026 :
  // dividendes, plus-values, PEA, PEE, crypto…).
  socialChargesCapital: number;
  // Prélèvements sociaux propres à l'assurance vie (restés à 17,2 % en 2026). Absent dans
  // les anciens fichiers : migré au chargement.
  socialChargesLifeInsurance?: number;
  // Décote de l'impôt pour une personne seule : impôt − (montant − taux × impôt) quand
  // l'impôt brut est sous le seuil. 2026 : 897 €, 45,25 %, seuil 1 982 €.
  decote?: { single: number; rate: number; threshold: number };
  // Minimum de l'abattement de 10 % (509 € pour les revenus 2025).
  standardAllowanceMin?: number;
  // Plafond LEP : ajout par demi-part au-delà de la 1re part (6 149 € en 2026).
  lepCeilingPerHalfPart?: number;
  // Dons : plafond des dons à 75 % (2 000 € depuis le 14 octobre 2025 ; 2025 garde 1 000 €
  // pour les dons d'avant, voir lib/finance/donations).
  donation75Ceiling?: number;
  // Remboursement transport : dernière année de revenus où la prise en charge facultative
  // (jusqu'à 75 % du prix) est exonérée. Absent = 2026, la date connue (lib/finance/income) ;
  // une prorogation votée la repousse (veille fiscale).
  transportExemptUntil?: number;
  standardAllowance: number;
  // Plafond légal de l'abattement forfaitaire. Optionnel : les fichiers de données
  // enregistrés avant son introduction n'ont pas ce champ, le calcul retombe alors
  // sur DEFAULT_STANDARD_ALLOWANCE_CAP.
  standardAllowanceCap?: number;
  ceilings: {
    livretA: number;
    ldds: number;
    lep: number;
  };
  // Plafonds remplacés par la veille fiscale : chaque mois passé se compare au plafond de ce mois.
  ceilingsHistory?: PastCeiling[];
  legalMaturity: {
    pea: number;
    assuranceVie: number;
    pee: number;
  };
  // Plafond de Revenu Fiscal de Référence ouvrant droit au LEP, pour UNE part fiscale.
  // Révisé chaque année. Optionnel : les fichiers antérieurs n'ont pas ce champ, l'alerte
  // d'éligibilité est alors simplement désactivée.
  lepIncomeCeiling?: number;
  // Nombre de parts du foyer fiscal, pour ajuster le plafond ci-dessus.
  lepHouseholdParts?: number;
  taxBrackets: TaxBracket[];
  // Année du barème officiel appliqué (ex. 2026 = barème publié en 2026, revenus 2025).
  // Absent = barème saisi à la main, ou fichier antérieur à ce suivi.
  taxScaleYear?: number;
  // Barèmes remplacés, conservés pour mémoire (le plus récent en dernier).
  taxBracketsHistory?: { year?: number; replacedOn: string; brackets: TaxBracket[] }[];
  // Dernière année pour laquelle les paramètres fiscaux ont été vérifiés (rappel de janvier).
  paramsReviewedYear?: number;
  // Inflation annuelle moyenne publiée par l'INSEE (indice des prix à la consommation), en %,
  // pour l'année `year`. Mise à jour par la veille fiscale ; absent = valeur livrée avec l'app
  // (DEFAULT_INFLATION de lib/inflation, datée et sourcée).
  inflation?: { rate: number; year: number; source?: string };
}

// Avantages salariaux (Paramètres) : comptés dans la paie nette du Pilotage.
export interface WorkBenefits {
  navigo: {
    active: boolean;
    basePrice: number; // ex: 90.80
    refundRate: number; // ex: 67.24
  };
  mutuelle: {
    active: boolean;
    totalCost: number; // Coût total mensuel contrat
    employerRate: number; // % prise en charge employeur
  };
  mealVouchers: {
    active: boolean;
    faceValue: number; // Valeur faciale titre
    employerRate: number; // % prise en charge employeur
    daysPerMonth: number; // Nb jours moyen
  };
}

export interface GlobalAppData {
  // Version du format (voir src/lib/schema.ts). Absent = fichier antérieur à la v2.
  schemaVersion?: number;
  accounts: SavingsAccount[];
  // Comptes supprimés, à 0 € : seulement pour les bilans du passé (voir src/lib/closedAccounts.ts).
  closedAccounts?: SavingsAccount[];
  expenses: Expense[];
  history: PortfolioSnapshot[];
  expensesHistory?: ExpenseSnapshot[];
  fiscalConfig?: FiscalConfig;
  workBenefits?: WorkBenefits;
  config: {
    grossAnnual: number;
    // « Solde de départ du mois » : ce que le compte courant doit avoir juste après la paie
    // (l'argent plaisir du mois ; ancien « budget argent plaisir », même clé, même montant).
    leisureBudget: number;
    projectSavings: number;
    taxRateManual: number;
    extraMonthlyIncome: number;
    // Clés API saisies par l'utilisateur, stockées en clair dans son propre fichier Drive
    // (même logique de confiance que le CLIENT_ID applicatif) : jamais transmises ailleurs
    // qu'à l'API du fournisseur concerné (Google Picker / Gemini) depuis le navigateur.
    geminiApiKey?: string;
    pickerApiKey?: string;
    // Rappel push le jour de paie avec le plan de placement du Pilotage. Absent = désactivé.
    paydayDay?: number; // 1-31 (ramené au dernier jour des mois plus courts)
    // Épargne visée par paie, montant fixe. Absent = calculée par le Pilotage (lib/payDistribution).
    paydayAmount?: number;
    // Fiche de paie (PayslipRecord.id) dont la hausse a été ajoutée ou ignorée. Dans le fichier, avec le
    // montant qu'elle change : gardé sur un appareil, un autre reproposait la même hausse, ajoutée deux fois.
    payRaiseSeen?: string;
    // Compte courant où arrive la paie (SavingsAccount.id). Absent = le seul compte courant.
    payAccountId?: string;
    // Répartition personnalisée de l'épargne (ex. 50 % Livret A, 50 % Assurance Vie) au
    // lieu du plan automatique « meilleur taux d'abord ». Facultative.
    savingsSplit?: { accountId: string; pct: number }[];
    savingsSplitFrom?: string; // 'YYYY-MM-DD' : appliquée à partir de cette date
    // « Repartir de zéro » : seuls les mouvements à partir de cette date comptent comme
    // épargne (Placé, taux d'épargne, bilans). Soldes, intérêts et historique inchangés.
    trackingStartDate?: string;
    // Types de notifications désactivés (id de catégorie → false). Voir lib/notificationPrefs.
    notificationPrefs?: Record<string, boolean>;
    // Notifications sans montant (écran verrouillé) : appliqué par le serveur.
    discreetNotifications?: boolean;
    // Épargne de précaution : nombre de mois de dépenses à garder sur les livrets.
    emergencyMonths?: number;
    // Revenu fiscal de référence relevé sur les avis d'imposition, par année de revenus
    // (éligibilité au LEP). Absent = estimé à partir des fiches de paie ou du salaire.
    rfrByYear?: Record<string, number>;
    // Solde écrit sur l'avis d'imposition (reste à payer ou remboursement), par année de revenus.
    // Lu par Gemini puis validé par l'utilisateur ; absent = pas d'avis lu.
    taxNoticeBalances?: Record<string, TaxNoticeBalance>;
    // Dernière déclaration de revenus marquée faite (« C'est déclaré »), par année de revenus :
    // gardée dans le fichier pour que le serveur n'envoie plus les rappels de mai.
    taxReturnFiledYear?: number;
    // Dernier export JSON téléchargé (rappel trimestriel).
    lastExportAt?: string;
    // Motivation (voir src/lib/motivation.ts) : bons mois, séries, jalons, point de paie.
    // Absent = activé ; false = tout est masqué.
    gamification?: boolean;
    // Seuil d'un « bon mois » : argent mis de côté sur une paie (défaut 500 €).
    goodMonthThreshold?: number;
    // Mois de répit ('YYYY-MM', mois d'épargne) : deux par an, la série continue et les rappels
    // d'épargne se taisent jusqu'à la paie suivante (lib/motivation).
    respiteMonths?: string[];
    // Jalons déjà montrés comme « nouveaux » (célébrés une seule fois, sur tous les appareils).
    milestonesSeen?: string[];
    // Parcours guidé : étape en cours, `done` une fois terminé ou passé. Absent : jamais proposé (app déjà
    // installée), ou pas encore de compte (lib/guidedTour).
    guidedTour?: { step: number; done?: true };
    // Points de paie validés : clés 'YYYY-MM' du mois d'épargne (lib/payCalendar). Avant le
    // schéma v3, mois de versement de la paie : converties par migrate().
    payReviewsDone?: string[];
    // Ancien format (schéma v2) : capacité d'épargne et somme en plus de la paie en cours.
    // Converti par migrate() en `toSave` / `bonus` de la paie (PayRecord), puis retiré.
    payAdjustment?: PayAdjustment;
    // « Plafond épargne retraite » imprimé sur l'avis d'impôt : versements PER déductibles
    // l'année `year` (l'avis 2026, sur les revenus 2025, donne le plafond des versements 2026).
    retirementCeiling?: { year: number; amount: number };
    // Clôture de l'année (lib/yearClosing), par année (« 2026 ») : étapes cochées à la main et
    // date de clôture. Une année clôturée n'a plus de rappel de clôture (Accueil, agenda, serveur).
    yearClosings?: Record<string, YearClosingRecord>;
    // Objectif d'épargne de l'année (« 2027 » → 9000 €), fixé à la clôture de l'année d'avant :
    // une ligne dans la carte de l'objectif du mois (Accueil). Nombres positifs seulement.
    yearGoals?: Record<string, number>;
    // Retraits prévus par « J'ai besoin d'argent » (lib/needMoney) pour une date future : une
    // tâche de l'Accueil le jour venu, retirée une fois faite ou supprimée.
    plannedWithdrawals?: PlannedWithdrawal[];
    // Catégories des envies (lib/wishes), dans l'ordre d'affichage. Absent = catégories par défaut.
    wishCategories?: string[];
    // « Avant la paie » (lib/lowPoint) : prévenir si le compte courant doit passer sous ce
    // montant avant la paie. Absent ou 0 : seulement en cas de découvert.
    lowPointFloor?: number;
  };
  // Les anciens fichiers peuvent contenir `goals` (objectifs d'épargne) : jamais lu, gardé tel
  // quel par migrate() comme tout champ inconnu.
  lastView?: string;
  payslips?: PayslipRecord[];
  recurringMovements?: RecurringMovement[];
  subscriptions?: Subscription[];
  donations?: Donation[];
  // Envies d'achats (lib/wishes). Facultative : absente = aucune envie.
  wishes?: Wish[];
  // Argent avancé (lib/advances) : frais pour le travail, carnet « qui me doit quoi ».
  advances?: Advance[];
  // Prêt étudiant suivi au Pilotage (lib/loan). Absent = aucun.
  loan?: StudentLoan;
  // Frais de la banque relevés dans les relevés lus : total de l'année.
  bankFees?: BankFee[];
  // Paies reçues (lib/payRecords) : une par mois d'épargne, plus les versements en plus.
  pays?: PayRecord[];
  // Ancien format (schéma v2) : liste unique de la paie en cours. Convertie en PayRecord par
  // migrate(), puis retirée ; les écrans lisent la paie ouverte (lib/payRecords, payChecklistOf).
  payChecklist?: PayChecklist;
  parentalRestitution?: ParentalRestitution;
  // Fiche de paie actuellement utilisée comme référence exacte dans le Pilotage Budgétaire
  // (bascule le détail charges/impôt sur les vrais chiffres au lieu de la formule
  // théorique). `undefined` = mode estimation (comportement historique, pour simuler des
  // salaires hypothétiques).
  activePayslipId?: string;
}

/**
 * Données une fois passées par migrate() (src/lib/schema.ts), seule conversion depuis un
 * fichier, un import ou une copie locale : ces listes et réglages y sont toujours présents.
 * `GlobalAppData`, lui, décrit le fichier tel qu'il peut arriver (champs facultatifs).
 */
export type AppDoc = GlobalAppData &
  Required<
    Pick<
      GlobalAppData,
      | 'expensesHistory'
      | 'fiscalConfig'
      | 'workBenefits'
      | 'payslips'
      | 'recurringMovements'
      | 'subscriptions'
      | 'donations'
      | 'pays'
    >
  >;
