// Modèle de « Rendement » : assemble les états et les calculs de l'écran (fonctions pures voisines).
import { useMemo } from 'react';
import { useTodayDate } from '../../hooks/useToday';
import { withClosedAccounts } from '../../lib/closedAccounts';
import type { FiscalConfig, GlobalAppData, SavingsAccount } from '../../types';
import { computeCreditedParentalInterest, cryptoDisposalsOfYear } from '../../lib/finance';
import { computeIdleCash } from '../../lib/idleCash';
import { inflationOf } from '../../lib/inflation';
import { withAssumedRates, type ProjectionHypotheses } from '../../lib/performance';
import { computePerAdvantage } from '../../lib/retirement';
import {
  buildLastYearRows,
  buildRateRows,
  isTaxedAtCredit,
  lastYearTotal,
  namesBeforeCharges,
  showsParentalShare,
  totalAnnualInterest,
} from './interestModel';
import { currentAccountStatus } from './cashModel';
import { accountsMissingDeposits, buildLatentRows, buildPerformanceRows } from './placementModel';
import { buildTaxRows, netTaxRows, progressiveOptionFor, taxTotals } from './taxModel';

interface YieldModelInput {
  accounts: SavingsAccount[];
  closedAccounts?: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  taxableIncome?: number;
  retirementCeiling?: { year: number; amount: number };
  monthlySpending?: number;
  lepEligible?: boolean;
  hypotheses?: ProjectionHypotheses;
  yearClosings?: GlobalAppData['config']['yearClosings'];
}

export const useYieldModel = ({
  accounts,
  closedAccounts,
  fiscalConfig,
  taxableIncome,
  retirementCeiling,
  monthlySpending,
  lepEligible,
  hypotheses,
  yearClosings,
}: YieldModelInput) => {
  // Le jour change même si l'app reste ouverte : tous les calculs de l'écran le suivent.
  const today = useTodayDate();
  const currentYear = today.getFullYear();
  const inflation = inflationOf(fiscalConfig);

  const rows = useMemo(
    () => buildRateRows(accounts, currentYear, fiscalConfig, inflation.rate, today),
    [accounts, currentYear, fiscalConfig, inflation.rate, today],
  );

  // Totaux via computeCreditedParentalInterest (partagé avec le rappel de fin d'année du
  // Dashboard) plutôt que recalculés ici : les deux écrans ne doivent jamais pouvoir diverger.
  // Intérêts produits par le capital de mes parents : ils me les offrent en fin d'année,
  // donc le TOTAL est bien ce qui me revient (je ne touche pas à leur capital, mais
  // j'encaisse 100 % des intérêts).
  // Intérêts de l'année complète (acquis + reste de l'année aux soldes actuels) : ce qui
  // sera réellement crédité au 31 décembre si rien ne bouge d'ici là.
  // Un compte supprimé en cours d'année en a gagné aussi : compté comme dans « Votre année », et dit.
  const yearAccounts = useMemo(() => withClosedAccounts({ accounts, closedAccounts }), [accounts, closedAccounts]);
  const expected = useMemo(
    () => computeCreditedParentalInterest(yearAccounts, currentYear, fiscalConfig),
    [yearAccounts, currentYear, fiscalConfig],
  );
  const accruedTotal = useMemo(
    () => computeCreditedParentalInterest(yearAccounts, currentYear, fiscalConfig, today).total,
    [yearAccounts, currentYear, fiscalConfig, today],
  );
  const closedTotal = useMemo(
    () => computeCreditedParentalInterest(closedAccounts ?? [], currentYear, fiscalConfig).total,
    [closedAccounts, currentYear, fiscalConfig],
  );
  // Au premier trimestre, l'année en cours repart de zéro alors que la clôture demande les
  // intérêts de l'année passée : ils restent affichés, compte par compte, avec le même montant
  // que la clôture et « Votre année » (yearInterestByAccount : le montant noté, sinon le calcul).
  const lastYear = currentYear - 1;
  const lastYearRows = useMemo(
    () => buildLastYearRows({ accounts, closedAccounts, fiscalConfig, yearClosings }, lastYear, today),
    [accounts, closedAccounts, lastYear, fiscalConfig, yearClosings, today],
  );
  const taxedAtCredit = useMemo(
    () => isTaxedAtCredit(accounts, currentYear, fiscalConfig),
    [accounts, currentYear, fiscalConfig],
  );
  const beforeCharges = namesBeforeCharges(rows);
  const totalAnnual = totalAnnualInterest(rows);

  // Manque à gagner : argent qui dort sur le compte courant. Même calcul que l'alerte de
  // l'Accueil (lib/idleCash) : coussin d'un mois et demi de dépenses gardé, livrets dans
  // l'ordre du plan de placement, plafond de chaque compte respecté.
  const { staleCurrent, hasCash } = currentAccountStatus(accounts, today);
  const idle = useMemo(
    () => computeIdleCash({ accounts, fiscalConfig, today, monthlySpending, lepEligible }),
    [accounts, fiscalConfig, monthlySpending, lepEligible, today],
  );

  // --- PERFORMANCE DES PLACEMENTS (valeur, versements, gain, rendement annuel mesuré) ---
  const performance = useMemo(() => buildPerformanceRows(accounts, today), [accounts, today]);

  // --- PROJECTION : un placement sans taux saisi prend sa performance observée (deux ans de
  // suivi au moins, hors crypto, plafonnée), sinon il est signalé. Elle ne change que ses
  // intérêts : la répartition des versements reste celle du vrai plan. ---
  const projection = useMemo(() => hypotheses ?? withAssumedRates(accounts, today), [hypotheses, accounts, today]);

  // --- PER : économie d'impôt des versements de l'année ---
  const per = useMemo(
    () => computePerAdvantage({ accounts, year: currentYear, fiscalConfig, taxableIncome, notice: retirementCeiling }),
    [accounts, currentYear, fiscalConfig, taxableIncome, retirementCeiling],
  );

  // --- GAINS NETS SI RETRAIT (comptes à fiscalité différée) ---
  // PEA et Assurance Vie ne sont PAS imposés chaque année : l'impôt n'intervient qu'au
  // retrait (seuls les prélèvements sociaux du fonds euros sont retenus annuellement, par
  // l'assureur lui-même). Il n'y a donc en général rien à déclarer sur ces lignes. Cette
  // section répond à une autre question : « combien toucherais-je net si je retirais
  // maintenant les gains de l'année ».
  // Versements cumulés connus : vrai retrait de ce montant, seule sa part de gains est
  // imposée (computeGainsWithdrawal) ; sinon tout le montant compte comme gain. Utile pour
  // se projeter, pas pour remplir une déclaration.
  // Crypto : l'exonération des 305 € porte sur le total des ventes de l'année (retraits notés).
  const cryptoSold = useMemo(() => cryptoDisposalsOfYear(accounts, currentYear), [accounts, currentYear]);
  const taxableRows = useMemo(
    () => buildTaxRows(accounts, fiscalConfig, currentYear, cryptoSold, today),
    [accounts, fiscalConfig, currentYear, cryptoSold, today],
  );
  const netRows = useMemo(() => netTaxRows(taxableRows), [taxableRows]);
  const progressiveOption = useMemo(
    () => progressiveOptionFor(netRows, taxableIncome, fiscalConfig),
    [netRows, taxableIncome, fiscalConfig],
  );

  // --- PLUS-VALUES LATENTES (placements dont on connaît les versements cumulés) ---
  const latentRows = useMemo(
    () => buildLatentRows(accounts, fiscalConfig, cryptoSold, today),
    [accounts, fiscalConfig, cryptoSold, today],
  );

  return {
    today,
    currentYear,
    inflation,
    rows,
    expected,
    accruedTotal,
    closedTotal,
    showParental: showsParentalShare(expected.parental, accounts),
    taxedAtCredit,
    beforeCharges,
    totalAnnual,
    lastYear,
    lastYearRows,
    lastYearTotal: lastYearTotal(lastYearRows),
    staleCurrent,
    hasCash,
    idle,
    performance,
    projection,
    per,
    latentRows,
    missingDeposits: accountsMissingDeposits(accounts),
    taxableRows,
    netRows,
    totals: taxTotals(taxableRows, netRows),
    progressiveOption,
  };
};

export type YieldModel = ReturnType<typeof useYieldModel>;
