// ================================================
// FILE: src/components/Yield.tsx
// Écran « Rendement » (Material 3) : intérêts de l'année, taux brut, net (frais, impôt et
// prélèvements sociaux) et après inflation (INSEE), performance des placements (gain et
// rendement annuel mesuré), avantage fiscal du PER, projection, plus-values latentes et net
// si l'on retirait ses gains. Les calculs viennent de lib (finance, projection, performance,
// inflation, retirement, freshness).
// ================================================
import { useTodayDate } from '../hooks/useToday';
import { nextRateText } from '../lib/rateChanges';
import { withClosedAccounts } from '../lib/closedAccounts';
import React, { useMemo, useState } from 'react';
import { SavingsAccount, AccountType, FiscalConfig, GlobalAppData } from '../types';
import { yearInterestByAccount } from '../lib/yearClosing';
import {
  nextRateChange,
  rateOn,
  withRateOn,
  depositRoom,
  afterBankTax,
  computeWeightedAnnualRate,
  computeGainsWithdrawal,
  computeAccruedInterest,
  computeCreditedInterest,
  ESTIMATED_NOTE,
  isInterestEstimated,
  CapitalTaxRegime,
  computeWithdrawalTax,
  AV_ANNUAL_ALLOWANCE,
  AV_REDUCED_INCOME_TAX_RATE,
  PFU_INCOME_TAX_RATE,
  socialChargesRateFor,
  tracksDeposits,
  PEA_DEPOSIT_CEILING,
  computeCreditedParentalInterest,
  cryptoDisposalsOfYear,
  adviseProgressiveOption,
  CRYPTO_EXEMPT_DISPOSALS,
  type CryptoThreshold,
} from '../lib/finance';
import { computeIdleCash, describeIdleDestinations } from '../lib/idleCash';
import {
  Coins,
  TrendingUp,
  AlertCircle,
  PiggyBank,
  FileDown,
  Landmark,
  Info,
  ExternalLink,
  LineChart,
  CheckCircle2,
} from 'lucide-react';
import { elideDe, formatEUR, formatFraction, formatRate, legalEUR, listFr } from '../lib/format';
import type { LoanOutflows } from '../lib/loan';
import { netAnnualRate } from '../lib/projection';
import { SplitProjectionCard } from './SplitProjectionCard';
import { round2 } from '../lib/money';
import { csvAmount } from '../lib/csv';
import { downloadCsv } from '../services/fileDownload';
import { Term } from './glossary/Term';
import { inflationOf, isInflationOutdated, realRate } from '../lib/inflation';
import { accountPerformance, livretAOverPeriod, withAssumedRates, type ProjectionHypotheses } from '../lib/performance';
import { ProjectionAssumptionsNote } from './ProjectionAssumptionsNote';
import { computePerAdvantage, marginalTaxRate, PER_CEILING_RATE } from '../lib/retirement';
import { CURRENT_ACCOUNT_FRESH_DAYS, balanceFreshness, describeCheckAge, isRecentlyChecked } from '../lib/freshness';
import { ACCOUNT_TYPE_LABELS } from '../lib/accountTypes';
import { parseISODate } from '../lib/dates';
import { NumberInput } from './NumberInput';
import { Button, Card, DataTable, MoneyText, PageHeader, StatTile, TextField, type Column } from './ui';

/** « 7,5 % », jamais coupé avant le signe. */
const solidRate = (fraction: number) => formatFraction(fraction).replace(' %', '\u00a0%');
const REGIME_LABEL: Record<CapitalTaxRegime, string> = {
  PFU: 'PFU',
  EXONERE_IR: 'Exonéré IR',
  AV_REDUIT: `IR réduit ${solidRate(AV_REDUCED_INCOME_TAX_RATE)}`,
  NON_MODELISE: 'Non calculé',
};

interface YieldProps {
  accounts: SavingsAccount[];
  fiscalConfig: FiscalConfig;
  monthPlan?: number;
  savingsSplit?: { accountId: string; pct: number }[];
  restitutionInMonths?: number;
  loanOut?: LoanOutflows;
  /** Revenu imposable estimé (salaires après l'abattement de 10 %), pour l'économie d'impôt du PER. */
  taxableIncome?: number;
  /** « Plafond épargne retraite » lu sur l'avis d'impôt. */
  retirementCeiling?: { year: number; amount: number };
  onSaveRetirementCeiling?: (ceiling: { year: number; amount: number } | undefined) => void;
  /** Dépenses du mois (charges fixes + argent plaisir) : coussin gardé sur le compte courant. */
  monthlySpending?: number;
  /** false : le LEP va fermer, il n'est plus proposé pour l'argent qui dort. */
  lepEligible?: boolean;
  /** « Confirmer le solde » : le solde affiché du compte est confirmé aujourd'hui (annulable). */
  onConfirmBalance?: (account: SavingsAccount) => void;
  /** Hypothèses de rendement (useDerivedData) ; calculées ici si absentes. */
  hypotheses?: ProjectionHypotheses;
  /** Clôtures d'année : intérêts notés, ou « rien crédité ». */
  yearClosings?: GlobalAppData['config']['yearClosings'];
  /** Comptes supprimés (lib/closedAccounts) : dans les intérêts de l'année passée, comme « Votre année ». */
  closedAccounts?: SavingsAccount[];
}

const fmt = (n: number) => formatEUR(n);
/** Seuil des 305 € de ventes de crypto de l'année (computeWithdrawalTax), en mots. */
const cryptoThresholdNote = (t?: CryptoThreshold) =>
  t === 'already-past'
    ? ` · vos ventes de l'année dépassent déjà ${legalEUR(CRYPTO_EXEMPT_DISPOSALS)}`
    : t === 'with-this-sale'
      ? ` · avec vos ventes de l'année, ce retrait dépasserait le seuil de ${legalEUR(CRYPTO_EXEMPT_DISPOSALS)}`
      : '';
const signedPct = (pctValue: number) => `${pctValue > 0 ? '+' : ''}${formatRate(round2(pctValue))}`;
const monthYear = (iso: string) => parseISODate(iso).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const linkClass =
  'inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2 hover:no-underline';

/** Saisie du plafond épargne retraite lu sur l'avis d'impôt. */
const CeilingInput: React.FC<{ year: number; current?: number; onSave: (amount: number | undefined) => void }> = ({
  year,
  current,
  onSave,
}) => {
  const [value, setValue] = useState<number>(current ?? Number.NaN);
  const [unreadable, setUnreadable] = useState(false);
  return (
    <div className="flex flex-wrap items-end gap-2">
      <TextField
        className="w-64 max-w-full"
        label={`Plafond épargne retraite ${year} (avis d'impôt)`}
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            value={value}
            onChange={setValue}
            onUnreadableChange={setUnreadable}
            min={0}
            suffix="€"
            className={`${p.className} tabular-nums`}
          />
        )}
      />
      <Button
        type="button"
        variant="tonal"
        className="h-14"
        disabled={unreadable}
        aria-describedby={unreadable ? 'ceiling-why' : undefined}
        onClick={() => onSave(value > 0 ? value : undefined)}
      >
        Enregistrer
      </Button>
      {unreadable && (
        <p id="ceiling-why" className="basis-full text-sm text-on-surface-variant">
          Corrigez ce montant pour l'enregistrer.
        </p>
      )}
    </div>
  );
};

export const Yield: React.FC<YieldProps> = ({
  accounts,
  closedAccounts,
  fiscalConfig,
  monthPlan,
  savingsSplit,
  restitutionInMonths,
  loanOut,
  taxableIncome,
  retirementCeiling,
  onSaveRetirementCeiling,
  monthlySpending,
  lepEligible,
  onConfirmBalance,
  hypotheses,
  yearClosings,
}) => {
  // Le jour change même si l'app reste ouverte : tous les calculs de l'écran le suivent.
  const today = useTodayDate();
  const currentYear = today.getFullYear();
  const inflation = inflationOf(fiscalConfig);

  const rows = useMemo(
    () =>
      accounts
        .filter(a => (a.interestRate || 0) > 0 && a.totalAmount > 0)
        .map(a => {
          const weightedRate = computeWeightedAnnualRate(a.interestRate || 0, a.rateHistory, currentYear);
          const net = netAnnualRate(withRateOn(a, today), fiscalConfig, today);
          return {
            id: a.id,
            name: a.name,
            type: a.type,
            rate: rateOn(a, today),
            next: nextRateChange(a, today),
            euroUnknown: a.euroFundPct === undefined,
            net,
            real: realRate(net, inflation.rate),
            weightedRate,
            hasRateHistory: !!(a.rateHistory && a.rateHistory.length > 0),
            base: a.totalAmount,
            // Tous ces montants sont ceux que la banque verse, impôt déjà retiré quand elle le retient.
            // `annual` = rythme annualisé sur le solde actuel (projection).
            annual: afterBankTax(a, a.totalAmount * (weightedRate / 100), currentYear, fiscalConfig).amount,
            // `accrued` = ce qui est VRAIMENT acquis depuis le 1er janvier, en tenant compte
            // de la date d'arrivée de chaque euro. Les deux cohabitent volontairement : le
            // premier répond à « combien ça rapporte », le second à « combien j'ai gagné ».
            accrued: computeCreditedInterest(a, currentYear, fiscalConfig, today).amount,
            // Année complète si les soldes ne bougent plus d'ici le 31 décembre.
            expected: computeCreditedInterest(a, currentYear, fiscalConfig).amount,
            estimated: isInterestEstimated(a, currentYear),
          };
        })
        .sort((x, y) => y.annual - x.annual),
    [accounts, currentYear, fiscalConfig, inflation.rate, today],
  );
  type Row = (typeof rows)[number];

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
    () =>
      today.getMonth() < 3
        ? yearInterestByAccount({ accounts, closedAccounts, fiscalConfig, config: { yearClosings } }, lastYear, today)
            .filter(r => r.amount >= 0.005)
            .sort((x, y) => y.amount - x.amount)
            .map(({ account: a, amount, noted }) => ({
              id: a.id,
              name: closedAccounts?.includes(a) ? `${a.name} (supprimé)` : a.name,
              amount,
              note: noted
                ? 'noté à la clôture'
                : [
                    computeCreditedInterest(a, lastYear, fiscalConfig).taxNote,
                    isInterestEstimated(a, lastYear) ? ESTIMATED_NOTE.trim() : null,
                  ]
                    .filter(Boolean)
                    .join(' · '),
            }))
        : [],
    [accounts, closedAccounts, lastYear, fiscalConfig, yearClosings, today],
  );
  /** Un compte au moins est imposé à la source chaque année : les montants sont ceux d'après l'impôt. */
  const taxedAtCredit = useMemo(
    () => accounts.some(a => computeCreditedInterest(a, currentYear, fiscalConfig).taxNote?.startsWith('après')),
    [accounts, currentYear, fiscalConfig],
  );
  /** Assurance vie dont la part en fonds euros n'est pas notée : ses intérêts sont montrés avant les prélèvements de l'assureur. */
  const beforeCharges = rows.filter(r => r.type === AccountType.ASSURANCE_VIE && r.euroUnknown).map(r => r.name);
  const totalAnnual = rows.reduce((s, r) => s + r.annual, 0);

  // Manque à gagner : argent qui dort sur le compte courant. Même calcul que l'alerte de
  // l'Accueil (lib/idleCash) : coussin d'un mois et demi de dépenses gardé, livrets dans
  // l'ordre du plan de placement, plafond de chaque compte respecté. Seulement sur un solde
  // de compte courant constaté depuis moins de 15 jours (sinon il a pu fondre depuis : on
  // demande de le vérifier).
  const currentAccounts = accounts.filter(a => a.type === AccountType.COMPTE_COURANT);
  const staleCurrent = currentAccounts
    .filter(a => !isRecentlyChecked(a, CURRENT_ACCOUNT_FRESH_DAYS))
    .map(a => ({ a, f: balanceFreshness(a) }))[0];
  const hasCash = currentAccounts.some(a => a.ownedAmount > 0);
  const idle = useMemo(
    () => computeIdleCash({ accounts, fiscalConfig, today, monthlySpending, lepEligible }),
    [accounts, fiscalConfig, monthlySpending, lepEligible, today],
  );

  // --- PERFORMANCE DES PLACEMENTS (valeur, versements, gain, rendement annuel mesuré) ---
  // Comparaison au Livret A sur la même période que chaque mesure (taux datés du Livret A).
  const performance = useMemo(
    () =>
      accounts
        .filter(a => tracksDeposits(a.type) && a.totalAmount > 0)
        .map(a => {
          const perf = accountPerformance(a, today);
          return { account: a, perf, livretA: perf ? livretAOverPeriod(perf, accounts, today) : null };
        }),
    [accounts, today],
  );
  type PerfRow = (typeof performance)[number];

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
    () =>
      accounts
        .filter(a => a.isTaxable)
        .map(a => {
          const base = a.totalAmount;
          const rate = rateOn(a, today);
          // Intérêts RÉELLEMENT acquis sur l'année (règle des quinzaines pour les livrets,
          // prorata journalier sinon) et non `taux × solde du jour`.
          // Assurance vie : les prélèvements du fonds euros sont déjà partis, ces gains n'y sont plus.
          const estimatedAnnualInterest =
            a.type === AccountType.ASSURANCE_VIE
              ? computeCreditedInterest(a, currentYear, fiscalConfig, today).amount
              : computeAccruedInterest(a, currentYear);
          const tax = computeGainsWithdrawal(a, estimatedAnnualInterest, fiscalConfig, today, {
            cryptoDisposalsThisYear: cryptoSold,
          });
          return {
            id: a.id,
            name: a.name,
            type: a.type,
            institution: a.institution,
            base,
            rate,
            estimatedAnnualInterest,
            openingDate: a.openingDate || '',
            tax,
          };
        }),
    [accounts, fiscalConfig, currentYear, cryptoSold, today],
  );
  type TaxRow = (typeof taxableRows)[number];

  const totalGrossTaxable = taxableRows.reduce((s, r) => s + r.estimatedAnnualInterest, 0);
  // Total net = somme des seules lignes réellement calculées : ni « Non calculé », ni un PEA que ce retrait fermerait.
  const netRows = useMemo(
    () => taxableRows.filter(r => r.tax.regime !== 'NON_MODELISE' && !r.tax.closesPea),
    [taxableRows],
  );
  const totalNetTaxable = netRows.reduce((s, r) => s + r.tax.netInterest, 0);
  const hasClosing = taxableRows.some(r => r.tax.closesPea);
  /** Impôt forfaitaire et prélèvements sociaux réunis, d'après vos paramètres fiscaux. */
  const flatRate = (type: AccountType) =>
    solidRate(PFU_INCOME_TAX_RATE + socialChargesRateFor({ type }, fiscalConfig, today));
  const hasUnmodeled = taxableRows.some(r => r.tax.regime === 'NON_MODELISE');
  const hasProRata = taxableRows.some(r => r.tax.proRata);
  // Option pour le barème : peut coûter moins que 12,8 % si votre tranche est à 0 ou 11 %.
  const progressiveOption = useMemo(
    () =>
      adviseProgressiveOption(
        netRows.map(r => ({ type: r.type, incomeTax: r.tax.incomeTax, taxableGain: r.tax.taxableGain })),
        taxableIncome !== undefined && taxableIncome > 0
          ? marginalTaxRate(taxableIncome, fiscalConfig.taxBrackets)
          : undefined,
        taxableIncome !== undefined && taxableIncome > 0 ? { taxableIncome, fiscalConfig } : undefined,
      ),
    [netRows, taxableIncome, fiscalConfig],
  );

  // --- PLUS-VALUES LATENTES (placements dont on connaît les versements cumulés) ---
  // Impôt si l'on retirait TOUT le compte aujourd'hui : c'est la plus-value entière qui est
  // imposée (versements rendus sans impôt), selon l'ancienneté du compte.
  const trackedAccounts = accounts.filter(a => tracksDeposits(a.type) && a.totalAmount > 0);
  const latentRows = useMemo(
    () =>
      accounts
        .filter(a => tracksDeposits(a.type) && a.totalAmount > 0 && a.totalDeposits !== undefined)
        .map(a => {
          const tax = computeWithdrawalTax(a, a.totalAmount, fiscalConfig, today, {
            cryptoDisposalsThisYear: cryptoSold,
          });
          return { account: a, gain: a.totalAmount - (a.totalDeposits || 0), tax };
        }),
    [accounts, fiscalConfig, cryptoSold, today],
  );
  type LatentRow = (typeof latentRows)[number];
  const missingDeposits = trackedAccounts.filter(a => a.totalDeposits === undefined);

  // Format d'Excel en français (voir lib/csv).
  const exportFiscalCsv = () =>
    downloadCsv(`gains-nets-si-retrait-${currentYear}.csv`, [
      [
        'Compte',
        'Type',
        'Établissement',
        'Solde (€)',
        'Taux (%)',
        `Intérêts bruts acquis ${currentYear} (€)`,
        'Prélèvements sociaux (€)',
        'Impôt sur le revenu (€)',
        'Net si retiré (€)',
        'Régime',
        "Date d'ouverture",
      ],
      ...taxableRows.map(r => [
        r.name,
        r.type,
        r.institution,
        csvAmount(r.base),
        r.rate,
        csvAmount(r.estimatedAnnualInterest),
        ...(r.tax.closesPea
          ? ['', '', '', 'Ferme le PEA']
          : [
              ...(r.tax.regime === 'NON_MODELISE'
                ? ['', '', '']
                : [csvAmount(r.tax.socialCharges), csvAmount(r.tax.incomeTax), csvAmount(r.tax.netInterest)]),
              REGIME_LABEL[r.tax.regime],
            ]),
        r.openingDate,
      ]),
    ]);

  const rateColumns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: r => (
        <>
          <span className="block">{r.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">{ACCOUNT_TYPE_LABELS[r.type]}</span>
        </>
      ),
    },
    {
      // Téléphone (320 px) : les lignes de détail passent à la ligne entre les mots, jamais
      // au milieu d'un taux, pour que le tableau tienne sans glisser de côté.
      key: 'rate',
      header: 'Taux',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: r => (
        <>
          <span className="block whitespace-nowrap">{formatRate(r.rate)}</span>
          {r.next && <span className="block text-xs text-on-surface-variant">puis {nextRateText(r.next, today)}</span>}
          {Math.abs(r.net - r.rate) > 0.005 && (
            <span className="block text-xs text-on-surface-variant">
              net <span className="whitespace-nowrap">{formatRate(round2(r.net))}</span>
            </span>
          )}
          <span className={`block text-xs font-medium ${r.real < 0 ? 'text-loss' : 'text-gain'}`}>
            après inflation <span className="whitespace-nowrap">{signedPct(r.real)}</span>
          </span>
          {r.hasRateHistory && Math.abs(r.weightedRate - r.rate) > 0.01 && (
            <span className="block text-xs text-on-surface-variant">
              <span className="whitespace-nowrap">≈ {formatRate(round2(r.weightedRate))}</span> sur l'année
            </span>
          )}
        </>
      ),
    },
    {
      key: 'base',
      header: 'Solde',
      numeric: true,
      className: 'max-sm:hidden',
      cell: r => <MoneyText value={r.base} />,
    },
    {
      // Téléphone : l'attendu au 31/12 passe sous l'acquis (sa propre colonne est masquée).
      key: 'accrued',
      header: `Acquis ${currentYear}`,
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: r => (
        <>
          <MoneyText value={r.accrued} className="block font-medium text-gain" />
          <span className="sm:hidden block text-xs text-on-surface-variant">
            attendu <MoneyText value={r.expected} />
            {r.estimated && ESTIMATED_NOTE}
          </span>
        </>
      ),
    },
    {
      key: 'expected',
      header: 'Attendu 31/12',
      numeric: true,
      className: 'max-sm:hidden',
      cell: r => (
        <>
          <MoneyText value={r.expected} />
          {r.estimated && <span className="block text-xs text-on-surface-variant">{ESTIMATED_NOTE.trim()}</span>}
        </>
      ),
    },
    {
      key: 'annual',
      header: 'Rythme / an',
      numeric: true,
      className: 'max-sm:hidden',
      cell: r => <MoneyText value={r.annual} className="text-on-surface-variant" />,
    },
  ];

  const perfColumns: Column<PerfRow>[] = [
    {
      key: 'name',
      header: 'Placement',
      cell: ({ account: a }) => (
        <>
          <span className="block">{a.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">{ACCOUNT_TYPE_LABELS[a.type]}</span>
        </>
      ),
    },
    {
      key: 'value',
      header: 'Valeur',
      numeric: true,
      className: 'max-sm:hidden',
      cell: ({ account: a }) => <MoneyText value={a.totalAmount} />,
    },
    {
      key: 'deposits',
      header: 'Versé',
      numeric: true,
      className: 'max-sm:hidden',
      cell: ({ account: a, perf }) =>
        a.totalDeposits !== undefined ? (
          <MoneyText value={a.totalDeposits} />
        ) : perf ? (
          <>
            <MoneyText value={perf.contributions} />
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}</span>
          </>
        ) : (
          '—'
        ),
    },
    {
      key: 'gain',
      header: 'Gain',
      numeric: true,
      cell: ({ account: a, perf }) =>
        perf && (perf.measured || a.totalDeposits !== undefined) ? (
          <MoneyText value={perf.gain} signed tone="auto" className="font-medium" />
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
    {
      // Téléphone : « depuis … » passe à la ligne entre les mots, le taux reste d'un bloc.
      key: 'perf',
      header: 'Rendement',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: ({ perf, livretA }) =>
        !perf || !perf.measured || perf.periodReturn === null ? (
          <span className="text-xs text-on-surface-variant whitespace-nowrap">à mesurer</span>
        ) : perf.annualized !== null ? (
          <>
            <span className="block font-medium">
              <span className="whitespace-nowrap">{signedPct(perf.annualized * 100)}</span>{' '}
              <span className="whitespace-nowrap">/ an</span>
            </span>
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}</span>
            {livretA && (
              <span className="block text-xs text-on-surface-variant">
                Livret A : {formatRate(round2(livretA.annualRate))} / an
              </span>
            )}
          </>
        ) : (
          <>
            <span className="block font-medium whitespace-nowrap">{signedPct(perf.periodReturn * 100)}</span>
            <span className="block text-xs text-on-surface-variant">depuis {monthYear(perf.since)}, moins d'un an</span>
            {livretA && (
              <span className="block text-xs text-on-surface-variant">
                Livret A : {signedPct(livretA.periodReturn * 100)}
              </span>
            )}
          </>
        ),
    },
  ];

  const latentColumns: Column<LatentRow>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: ({ account: a }) => (
        <>
          <span className="block">{a.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">
            {ACCOUNT_TYPE_LABELS[a.type]} · valeur {fmt(a.totalAmount)}
          </span>
          {a.type === AccountType.PEA && a.totalDeposits !== undefined && (
            <span
              className={`block text-xs ${depositRoom(a, fiscalConfig) <= PEA_DEPOSIT_CEILING * 0.1 ? 'font-medium text-tertiary' : 'font-normal text-on-surface-variant'}`}
            >
              Plafond de versements : {fmt(depositRoom(a, fiscalConfig))} restants
            </span>
          )}
        </>
      ),
    },
    {
      key: 'deposits',
      header: 'Versé',
      numeric: true,
      className: 'max-sm:hidden',
      cell: ({ account: a }) => <MoneyText value={a.totalDeposits || 0} />,
    },
    {
      key: 'gain',
      header: 'Plus-value',
      numeric: true,
      cell: ({ gain }) => <MoneyText value={gain} signed tone="auto" className="font-medium" />,
    },
    {
      key: 'net',
      header: 'Gain net si tout retiré',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: ({ account: a, gain, tax }) =>
        tax.known ? (
          <>
            <MoneyText value={gain - tax.socialCharges - tax.incomeTax} className="block font-medium" />
            <span className="block text-xs text-on-surface-variant">
              impôt {fmt(tax.socialCharges + tax.incomeTax)}
              {tax.closesPea ? ` · ferme le PEA${a.openingDate ? '' : " (date d'ouverture à renseigner)"}` : ''}
              {cryptoThresholdNote(tax.cryptoThreshold)}
            </span>
          </>
        ) : (
          <span className="text-on-surface-variant">—</span>
        ),
    },
  ];

  const taxColumns: Column<TaxRow>[] = [
    {
      key: 'name',
      header: 'Compte',
      cell: r => (
        <>
          <span className="block">{r.name}</span>
          <span className="block text-xs font-normal text-on-surface-variant">
            {[r.institution, ACCOUNT_TYPE_LABELS[r.type]].filter(Boolean).join(' · ')}
          </span>
        </>
      ),
    },
    {
      key: 'base',
      header: 'Solde',
      numeric: true,
      className: 'max-sm:hidden',
      cell: r => <MoneyText value={r.base} />,
    },
    {
      key: 'gross',
      header: `Brut acquis ${currentYear}`,
      numeric: true,
      cell: r => <MoneyText value={r.estimatedAnnualInterest} className="text-on-surface-variant" />,
    },
    {
      key: 'net',
      header: 'Net si retiré',
      numeric: true,
      className: 'max-sm:whitespace-normal',
      cell: r =>
        r.tax.closesPea ? (
          <>
            <span className="block font-medium">Ferme le PEA</span>
            <span className="block text-xs text-on-surface-variant">
              {r.tax.closesPea.tax === null ? (
                "versements à renseigner pour chiffrer l'impôt"
              ) : (
                <>
                  impôt <MoneyText value={r.tax.closesPea.tax} /> sur tout son gain
                </>
              )}
            </span>
          </>
        ) : (
          <>
            <span className="block font-medium">{r.tax.regime === 'NON_MODELISE' ? '—' : fmt(r.tax.netInterest)}</span>
            <span className="block text-xs text-on-surface-variant">
              {REGIME_LABEL[r.tax.regime]}
              {cryptoThresholdNote(r.tax.cryptoThreshold)}
            </span>
          </>
        ),
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in pb-20">
      <PageHeader
        title="Rendement"
        subtitle={
          <>
            « Net » : après frais, impôt et <Term id="prelevements-sociaux">prélèvements sociaux</Term>. «&nbsp;Après{' '}
            <Term id="inflation">inflation</Term>&nbsp;» : ce que gagne vraiment votre pouvoir d'achat. « Acquis » :
            gagné depuis le 1er janvier (règle des <Term id="quinzaine">quinzaines</Term> pour les livrets) ; « Attendu
            » : l'année complète si vos soldes ne bougent plus.
          </>
        }
      />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card variant="filled">
          <StatTile
            size="hero"
            label={
              <span className="inline-flex items-center gap-2">
                <TrendingUp className="w-4 h-4" aria-hidden="true" /> Intérêts attendus sur {currentYear}
              </span>
            }
            value={<MoneyText value={expected.total} className="text-gain" />}
            hint={
              <>
                Dont {fmt(accruedTotal)} déjà acquis. Si vos soldes ne bougent plus, c'est ce qui sera crédité au 31
                décembre (versé début janvier pour les livrets)
                {taxedAtCredit
                  ? ", après l'impôt et les prélèvements sociaux que la banque ou l'assureur retient sur certains comptes"
                  : ''}
                {beforeCharges.length > 0
                  ? `. ${listFr(beforeCharges)} : avant prélèvements sociaux, sa part en fonds euros n'est pas notée dans sa fiche`
                  : ''}
                {expected.parental >= 0.5 || accounts.some(a => a.parentalCapital > 0)
                  ? ', capital parental inclus'
                  : ''}
                {closedTotal >= 0.005 ? `, et ${fmt(closedTotal)} sur des comptes supprimés depuis` : ''}. Rythme actuel
                : ≈ {fmt(totalAnnual)}/an.
              </>
            }
          />
        </Card>
        {(expected.parental >= 0.5 || accounts.some(a => a.parentalCapital > 0)) && (
          <Card>
            <StatTile
              label={
                <span className="inline-flex items-center gap-2">
                  <PiggyBank className="w-4 h-4" aria-hidden="true" /> Dont offerts par vos parents
                </span>
              }
              value={<MoneyText value={expected.parental} className="text-parents" />}
              hint={
                <>
                  Intérêts attendus sur {currentYear} grâce à leur capital, qu'ils vous offrent en fin d'année. Le reste
                  ({fmt(expected.own)}) vient de votre part propre.
                </>
              }
            />
          </Card>
        )}
      </div>

      {lastYearRows.length > 0 && (
        <Card title={`Intérêts de ${lastYear}`} icon={Coins}>
          <ul aria-label={`Intérêts de ${lastYear} par compte`} className="divide-y divide-outline-variant">
            {lastYearRows.map(r => (
              <li key={r.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                <span className="min-w-0 text-on-surface">
                  <span className="block truncate">{r.name}</span>
                  {r.note && <span className="block text-xs text-on-surface-variant">{r.note}</span>}
                </span>
                <MoneyText value={r.amount} className="font-medium" />
              </li>
            ))}
            <li className="flex items-center justify-between gap-3 pt-3 text-sm font-medium text-on-surface">
              <span>Total</span>
              <MoneyText value={lastYearRows.reduce((s, r) => s + r.amount, 0)} className="text-gain" />
            </li>
          </ul>
          <p className="mt-3 text-xs text-on-surface-variant">
            Le montant que vous notez à la clôture de l'année (Analyses › Évolution) ; sinon, un calcul d'après vos
            soldes et les taux de {lastYear}.
          </p>
        </Card>
      )}

      {staleCurrent
        ? hasCash && (
            <div className="text-sm text-on-surface-variant flex flex-wrap items-center gap-x-3 gap-y-2">
              <p className="flex items-start gap-2 flex-1 min-w-[16rem]">
                <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Solde de « {staleCurrent.a.name} » {describeCheckAge(staleCurrent.f.days)} : s'il est toujours de{' '}
                  {fmt(staleCurrent.a.totalAmount)}, confirmez-le pour chiffrer l'argent qui dort sur le compte courant
                  ; sinon, corrigez-le avec « Actualiser ».
                </span>
              </p>
              {onConfirmBalance && (
                <Button
                  type="button"
                  variant="tonal"
                  className="max-sm:h-12"
                  onClick={() => onConfirmBalance(staleCurrent.a)}
                >
                  <CheckCircle2 className="w-4 h-4" aria-hidden="true" /> Confirmer le solde
                  <span className="sr-only"> {elideDe(staleCurrent.a.name)} : il est à jour aujourd'hui</span>
                </Button>
              )}
            </div>
          )
        : idle && (
            <div
              role="note"
              className="bg-tertiary-container text-on-tertiary-container rounded-2xl p-5 flex items-start gap-3"
            >
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="text-sm">
                <p className="font-medium mb-1">Manque à gagner</p>
                <p>
                  Vous avez <b className="font-medium">{formatEUR(idle.cash, 0)}</b> sur compte courant. Pécule y garde{' '}
                  {formatEUR(idle.buffer, 0)} pour les dépenses du quotidien (un mois et demi de dépenses). En plaçant{' '}
                  <b className="font-medium">{formatEUR(idle.placed, 0)}</b> sur {describeIdleDestinations(idle)}{' '}
                  (jusqu'à {formatRate(idle.bestRate)}), vous gagneriez environ{' '}
                  <b className="font-medium">{formatEUR(idle.gain, 0)}/an</b> d'intérêts en plus.
                </p>
              </div>
            </div>
          )}

      <Card title="Taux de vos comptes" icon={Coins} padding="none">
        {rows.length > 0 ? (
          <DataTable
            caption="Taux brut, net et après inflation de chaque compte rémunéré"
            columns={rateColumns}
            rows={rows}
            rowKey={r => r.id}
            className="px-5 sm:px-6"
          />
        ) : (
          <p className="px-5 sm:px-6 pb-4 text-sm text-on-surface-variant">
            Aucun compte rémunéré : renseignez un taux d'intérêt sur vos comptes.
          </p>
        )}
        <p className="px-5 sm:px-6 py-4 text-xs text-on-surface-variant flex items-start gap-1.5">
          <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
          <span>
            Après inflation : taux net corrigé de la hausse des prix de {inflation.year}, {formatRate(inflation.rate)}{' '}
            selon l'INSEE
            {inflation.source && (
              <>
                {' '}
                (
                <a href={inflation.source} target="_blank" rel="noopener noreferrer" className={linkClass}>
                  source
                  <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  <span className="sr-only"> (nouvel onglet)</span>
                </a>
                )
              </>
            )}
            . Négatif : l'épargne perd du pouvoir d'achat.
            {isInflationOutdated(inflation) &&
              ` Le chiffre de ${currentYear - 1} est attendu : la veille fiscale vous le proposera.`}
          </span>
        </p>
      </Card>

      {performance.length > 0 && (
        <Card title="Performance de vos placements" icon={LineChart} padding="none">
          <DataTable
            caption="Valeur, versements, gain et rendement annuel de chaque placement"
            columns={perfColumns}
            rows={performance}
            rowKey={r => r.account.id}
            className="px-5 sm:px-6"
          />
          <p className="px-5 sm:px-6 py-4 text-xs text-on-surface-variant flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
            <span>
              Rendement : gain annuel moyen tenant compte de la date de chaque versement et retrait (taux de rendement
              interne), mesuré depuis le premier mouvement noté dans Pécule, avant impôt. Il se mesure dès qu'une valeur
              est actualisée ; il n'est annualisé qu'après un an.
              {performance.some(r => r.livretA) &&
                " Sous chaque rendement : ce qu'aurait rapporté le Livret A sur la même période, sans impôt, d'après les taux notés sur votre Livret A."}
            </span>
          </p>
        </Card>
      )}

      {per && (
        <Card title={`PER : économie d'impôt ${currentYear}`} icon={Landmark}>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-5">
            <StatTile
              label={`Versé en ${currentYear}`}
              value={<MoneyText value={per.contributions} />}
              hint="Versements volontaires notés dans Pécule (case 6NS)"
            />
            <StatTile
              label="Impôt en moins (estimé)"
              value={per.saving !== undefined ? <MoneyText value={per.saving} className="text-gain" /> : '—'}
              hint={
                per.marginalRate !== undefined
                  ? `Votre tranche : ${formatFraction(per.marginalRate)}`
                  : 'Renseignez votre salaire dans le Pilotage pour le chiffrer'
              }
            />
            <StatTile
              label="Encore déductible"
              value={per.room !== undefined ? <MoneyText value={per.room} /> : '—'}
              hint={
                per.savingPer100 !== undefined && per.room !== 0
                  ? `100 € de plus ≈ ${fmt(per.savingPer100)} d'impôt en moins`
                  : undefined
              }
            />
          </div>
          <p className="mt-5 text-sm text-on-surface">
            {per.ceilingSource === 'notice' && (
              <>
                Plafond de déduction : <b className="font-medium">{fmt(per.ceiling ?? 0)}</b>, lu sur votre avis
                d'impôt.
              </>
            )}
            {per.ceilingSource === 'estimate' && (
              <>
                Plafond estimé : <b className="font-medium">{fmt(per.ceiling ?? 0)}</b> (
                {formatFraction(PER_CEILING_RATE)} de vos revenus d'activité, au moins le minimum légal, sans les
                plafonds non utilisés des années passées). Celui de votre avis d'impôt (rubrique « Plafond épargne
                retraite ») fait foi.
              </>
            )}
            {per.ceilingSource === 'unknown' && (
              <>
                Plafond de déduction inconnu pour {currentYear} : reportez celui de votre avis d'impôt (rubrique «
                Plafond épargne retraite »).
              </>
            )}
            {per.overCeiling > 0 && <> {fmt(per.overCeiling)} versés au-delà ne sont pas déduits.</>}
          </p>
          <p className="mt-2 text-xs text-on-surface-variant">
            À la sortie, les sommes déduites sont imposées : c'est surtout un report d'impôt, intéressant si votre
            tranche est plus basse à la retraite. L'argent reste bloqué jusque-là, sauf cas prévus par la loi.
          </p>
          {onSaveRetirementCeiling && (
            <div className="mt-4">
              <CeilingInput
                key={`${retirementCeiling?.year}-${retirementCeiling?.amount}`}
                year={currentYear}
                current={retirementCeiling?.year === currentYear ? retirementCeiling.amount : undefined}
                onSave={amount =>
                  onSaveRetirementCeiling(amount === undefined ? undefined : { year: currentYear, amount })
                }
              />
            </div>
          )}
        </Card>
      )}

      <ProjectionAssumptionsNote assumptions={projection.assumptions} />
      <SplitProjectionCard
        loanOut={loanOut}
        accounts={accounts}
        assumedRates={projection.rates}
        fiscalConfig={fiscalConfig}
        monthPlan={monthPlan}
        savingsSplit={savingsSplit}
        restitutionInMonths={restitutionInMonths}
      />

      {(latentRows.length > 0 || missingDeposits.length > 0) && (
        <Card title="Plus-values latentes" icon={TrendingUp} padding="none">
          <p className="px-5 sm:px-6 -mt-2 mb-3 text-xs text-on-surface-variant">
            Valeur − versements cumulés. En cas de retrait, seule cette part est imposée ; « Gain net si tout retiré »
            donne ce qu'il resterait de la plus-value en vidant le compte aujourd'hui, en plus de vos versements.
          </p>
          {latentRows.length > 0 && (
            <DataTable
              caption="Plus-values latentes et net si tout était retiré"
              columns={latentColumns}
              rows={latentRows}
              rowKey={r => r.account.id}
              className="px-5 sm:px-6"
            />
          )}
          {missingDeposits.length > 0 && (
            <p className="px-5 sm:px-6 py-4 text-xs text-on-surface-variant flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
              Versements cumulés à renseigner (fiche du compte ou Actualiser) :{' '}
              {missingDeposits.map(a => a.name).join(', ')}.
            </p>
          )}
        </Card>
      )}

      {taxableRows.length > 0 && (
        <Card
          title={`Si vous retiriez vos gains de ${currentYear}`}
          icon={Landmark}
          padding="none"
          action={
            <Button variant="tonal" onClick={exportFiscalCsv}>
              <FileDown className="w-4 h-4" aria-hidden="true" /> Exporter (CSV)
            </Button>
          }
        >
          <div className="px-5 sm:px-6 space-y-3">
            <p className="text-xs text-on-surface-variant">
              <b className="font-medium text-on-surface">Rien à déclarer tant que vous ne retirez rien</b> : le PEA,
              l'assurance vie et le compte-titres ne sont imposés qu'au moment d'un retrait ou d'une vente (les
              prélèvements sociaux du fonds euros sont déjà retenus chaque année par l'assureur). Ce tableau estime le
              net que vous toucheriez si vous retiriez maintenant les gains acquis cette année.
            </p>
            <div className="flex flex-wrap gap-x-8 gap-y-3">
              <StatTile
                label={`Brut acquis ${currentYear}`}
                value={<MoneyText value={totalGrossTaxable} className="text-on-surface-variant" />}
              />
              <StatTile
                label="Net si retiré maintenant"
                value={netRows.length > 0 ? <MoneyText value={totalNetTaxable} className="text-gain" /> : '—'}
              />
            </div>
            <p className="text-xs text-on-surface-variant flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
              <span>
                <Term id="pfu">Taux forfaitaire</Term> ({flatRate(AccountType.CTO)} prélèvements sociaux compris,{' '}
                {flatRate(AccountType.ASSURANCE_VIE)} sur l'assurance vie) ou régime réduit selon l'ancienneté du
                compte.
                {hasProRata
                  ? ` Quand vos versements cumulés sont connus, c'est un vrai retrait de ce montant : seule sa part de gains est imposée, avec l'abattement annuel de ${legalEUR(AV_ANNUAL_ALLOWANCE)} après ${fiscalConfig.legalMaturity.assuranceVie} ans pour l'assurance vie, et sans les prélèvements sociaux du fonds euros, déjà payés chaque année. Sinon, tout le montant compte comme un gain : le vrai net peut être meilleur.`
                  : " Tout le montant compte ici comme un gain : lors d'un vrai retrait, seule la part de gains qu'il contient est imposée. Renseignez vos versements cumulés (fiche du compte) pour un calcul plus juste."}
                {hasClosing &&
                  ` Avant ${fiscalConfig.legalMaturity.pea} ans, tout retrait d'un PEA, même petit, le ferme : tout son gain devient imposable. Il est exclu du total net.`}
                {hasUnmodeled &&
                  ' Certains comptes (immobilier, PER…) ont un régime trop particulier pour être calculé ici : ils sont exclus du total net.'}
              </span>
            </p>
            {progressiveOption && (
              <p role="note" className="text-xs text-on-surface flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
                <span>
                  Votre <Term id="tranche">tranche d'impôt</Term> est estimée à{' '}
                  {formatFraction(progressiveOption.marginalRate)}, sous le taux forfaitaire de{' '}
                  {formatFraction(PFU_INCOME_TAX_RATE)}.
                  {progressiveOption.securities && (
                    <>
                      {' '}
                      Imposés au barème (case 2OP de la déclaration), ces gains coûteraient environ{' '}
                      <b className="font-medium">{fmt(progressiveOption.securities.progressive)}</b> d'impôt sur le
                      revenu au lieu de {fmt(progressiveOption.securities.flat)}. Ce choix vaut pour tous vos revenus de
                      placement de l'année (intérêts, dividendes, plus-values) : comparez les deux calculs au moment de
                      déclarer.
                    </>
                  )}
                  {progressiveOption.crypto && (
                    <>
                      {' '}
                      Plus-values de crypto : leur option pour le barème est distincte (case 3CN), environ{' '}
                      {fmt(progressiveOption.crypto.progressive)} au lieu de {fmt(progressiveOption.crypto.flat)}.
                    </>
                  )}{' '}
                  Calcul au barème complet, <Term id="decote">décote</Term> comprise : si ces gains font passer une
                  partie de vos revenus dans la tranche suivante, c'est compté. Non compté : avec l'option, une partie
                  de la CSG se déduit l'année suivante, ce qui la rend encore un peu plus avantageuse. Le simulateur
                  officiel des impôts donne le montant exact.
                </span>
              </p>
            )}
          </div>
          <DataTable
            caption={`Gains ${currentYear} bruts et nets si retirés`}
            columns={taxColumns}
            rows={taxableRows}
            rowKey={r => r.id}
            className="px-5 sm:px-6 pb-2"
          />
        </Card>
      )}
    </div>
  );
};
