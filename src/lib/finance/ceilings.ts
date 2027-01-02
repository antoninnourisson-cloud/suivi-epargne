// Plafonds des comptes : la seule réponse à « jusqu'où puis-je verser sur ce compte ? ».
// Un compte ne porte un plafond que s'il est PERSONNEL ; sinon il suit le plafond légal des
// Paramètres, donc une hausse acceptée dans la veille fiscale atteint tous les comptes.
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import { AccountType, type FiscalConfig, type PastCeiling, type SavingsAccount } from '../../types';
import { sumEuros, signedAmount, round2 } from '../money';
import { isInterestMovement } from './interest';

/**
 * Plafonds légaux des versements de l'épargne logement (les intérêts peuvent les dépasser).
 * Vérifiés le 2026-10-21 : PEL 61 200 € (https://www.service-public.gouv.fr/particuliers/vosdroits/F16140),
 * CEL 15 300 € (https://www.service-public.gouv.fr/particuliers/vosdroits/F16136).
 */
export const PEL_DEPOSIT_CEILING = 61_200;
export const CEL_DEPOSIT_CEILING = 15_300;

/**
 * Plafond légal des VERSEMENTS sur un PEA : la valeur du plan peut le dépasser.
 * Vérifié le 2026-12-30 : https://www.service-public.gouv.fr/particuliers/vosdroits/F2385
 */
export const PEA_DEPOSIT_CEILING = 150_000;

/**
 * Jusqu'au 30 décembre 2026, la fiche d'un compte recopiait le plafond légal du jour dans le
 * compte. Ces copies ne sont pas un choix : lues comme « suivre la loi ». Valeurs FIGÉES : elles
 * disent ce que l'app a recopié, pas la loi d'aujourd'hui, et ne changent jamais.
 */
const COPIED_LEGAL_CEILINGS: Partial<Record<AccountType, number>> = {
  [AccountType.LIVRET_A]: 22_950,
  [AccountType.LDDS]: 12_000,
  [AccountType.LEP]: 10_000,
  [AccountType.PEL]: 61_200,
  [AccountType.CEL]: 15_300,
};

/** Le plafond a un sens pour ce type (livrets, épargne logement, compte « Autre »). */
export const hasCeiling = (type: AccountType): boolean =>
  [
    AccountType.LIVRET_A,
    AccountType.LDDS,
    AccountType.LEP,
    AccountType.LIVRET_BANCAIRE,
    AccountType.CEL,
    AccountType.PEL,
    AccountType.AUTRE,
  ].includes(type);

type Ceilings = Pick<FiscalConfig, 'ceilings'>;
type Capped = Pick<SavingsAccount, 'type' | 'ceiling'>;
type Holding = Capped &
  Pick<SavingsAccount, 'totalAmount' | 'totalDeposits'> &
  Partial<Pick<SavingsAccount, 'movements'>>;

const same = (a: number, b: number) => Math.abs(a - b) < 0.005;

/** Plafond légal d'un type de compte, comparé au SOLDE ; 0 : aucun (PEA compris, voir depositRoom). */
export const legalCeiling = (type: AccountType, cfg: Ceilings): number => {
  // Un réglage vide ou nul n'est pas un plafond : la valeur livrée avec l'app reprend sa place.
  const set = (k: keyof FiscalConfig['ceilings']) =>
    cfg.ceilings[k] > 0 ? cfg.ceilings[k] : DEFAULT_FISCAL_CONFIG.ceilings[k];
  switch (type) {
    case AccountType.LIVRET_A:
      return set('livretA');
    case AccountType.LDDS:
      return set('ldds');
    case AccountType.LEP:
      return set('lep');
    case AccountType.PEL:
      return PEL_DEPOSIT_CEILING;
    case AccountType.CEL:
      return CEL_DEPOSIT_CEILING;
    default:
      return 0;
  }
};

/**
 * Plafond que vous avez choisi pour ce compte ; `undefined` s'il suit simplement la loi.
 * Un compte sans champ « Plafond » (PEA, assurance vie…) n'en a pas : un compte qui a changé de type
 * a pu garder l'ancien, invisible à l'écran. Au-dessus de la loi, ce n'est pas un plafond non plus.
 */
export const personalCeiling = ({ type, ceiling }: Capped, cfg: Ceilings): number | undefined => {
  if (!hasCeiling(type) || ceiling === undefined || !(ceiling > 0)) return undefined;
  const legal = legalCeiling(type, cfg),
    copied = COPIED_LEGAL_CEILINGS[type];
  if ((legal > 0 && ceiling > legal - 0.005) || (copied !== undefined && same(ceiling, copied))) return undefined;
  return ceiling;
};

/** Plafond du compte, comparé à son solde : le vôtre, sinon celui de la loi ; 0 : aucun. */
export const accountCeiling = (account: Capped, cfg: Ceilings): number =>
  personalCeiling(account, cfg) ?? legalCeiling(account.type, cfg);

/** Nouveau plafond légal accepté : l'ancien reste avec sa date de fin (AUDIT-FIN-36). */
export const withNewCeiling = (
  cfg: FiscalConfig,
  key: PastCeiling['key'],
  amount: number,
  today: string,
): FiscalConfig => ({
  ...cfg,
  ceilings: { ...cfg.ceilings, [key]: amount },
  ceilingsHistory: [...(cfg.ceilingsHistory ?? []), { key, amount: cfg.ceilings[key], replacedOn: today }],
});

/** Les plafonds légaux en vigueur un jour donné (AAAA-MM-JJ). */
export const ceilingsOn = (cfg: Pick<FiscalConfig, 'ceilings' | 'ceilingsHistory'>, day: string): Ceilings => {
  const ceilings = { ...cfg.ceilings };
  // Du plus récent au plus ancien : le premier remplacement d'après ce jour donne le plafond d'alors.
  const replaced = (cfg.ceilingsHistory ?? [])
    .map((past, i) => ({ past, i }))
    .filter(({ past }) => past.replacedOn > day)
    .sort((a, b) => b.past.replacedOn.localeCompare(a.past.replacedOn) || b.i - a.i);
  for (const { past } of replaced) ceilings[past.key] = past.amount;
  return { ceilings };
};

/**
 * Ce que le compte a déjà pris de son plafond : son solde. PEL : sans les intérêts notés, qui
 * peuvent dépasser les 61 200 € (F16140, plus haut) ; un PEL n'accepte aucun retrait partiel, le
 * reste n'est donc que des versements. Des intérêts jamais notés y restent : la place annoncée
 * est alors plus petite que la vraie.
 */
const amountUnderCeiling = ({ type, totalAmount, movements = [] }: Holding): number =>
  type === AccountType.PEL
    ? round2(totalAmount - sumEuros(movements.filter(isInterestMovement).map(signedAmount)))
    : totalAmount;

/**
 * Ce qu'on peut encore verser. PEA : 150 000 € moins les versements cumulés, sans limite tant
 * qu'ils sont inconnus. Les autres : plafond moins solde (amountUnderCeiling). `Infinity` : aucun plafond.
 */
export const depositRoom = (account: Holding, cfg: Ceilings): number => {
  if (account.type === AccountType.PEA)
    return account.totalDeposits === undefined
      ? Infinity
      : Math.max(0, round2(PEA_DEPOSIT_CEILING - account.totalDeposits));
  const ceiling = accountCeiling(account, cfg);
  return ceiling > 0 ? Math.max(0, round2(ceiling - amountUnderCeiling(account))) : Infinity;
};
