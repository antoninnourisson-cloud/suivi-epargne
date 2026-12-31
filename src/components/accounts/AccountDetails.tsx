// Fiche d'un compte dépliée (Comptes › Soldes) : banque et type, étiquettes, part des parents,
// disponibilité ou maturité fiscale, performance d'un placement. La ligne repliée ne garde que
// le nom, le montant et l'état du solde.
import React from 'react';
import { Clock, TrendingUp } from 'lucide-react';
import { AccountType, type FiscalConfig, type SavingsAccount } from '../../types';
import { ACCOUNT_TYPE_LABELS } from '../../lib/accountTypes';
import { parseISODate } from '../../lib/dates';
import { computeMaturityCountdown, computePeeAvailability, describeMaturity } from '../../lib/finance';
import { formatEUR, formatRate } from '../../lib/format';
import { accountPerformance, isMarketAccount } from '../../lib/performance';
import { AccountTotal } from '../AccountTotal';
import { MoneyText } from '../ui';

const monthYear = (iso: string) => parseISODate(iso).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
const pctText = (fraction: number) => formatRate(Math.round(fraction * 1000) / 10).replace(/^(?=\d)/, '+');

/** Ligne « performance » d'un placement (gain et rendement annuel), ou `null` si rien à dire. */
const PerformanceLine: React.FC<{ account: SavingsAccount }> = ({ account }) => {
  const perf = accountPerformance(account);
  if (!perf) return null;
  if (!perf.measured && account.totalDeposits === undefined) {
    return (
      <p className="mt-1 text-xs text-on-surface-variant">
        Performance : actualisez la valeur du compte pour la mesurer.
      </p>
    );
  }
  const rate =
    perf.annualized !== null
      ? `${pctText(perf.annualized)} par an depuis ${monthYear(perf.since)}`
      : perf.periodReturn !== null
        ? `${pctText(perf.periodReturn)} depuis ${monthYear(perf.since)}`
        : null;
  return (
    <p className="mt-1 text-xs text-on-surface-variant flex items-center gap-1 flex-wrap">
      <TrendingUp className="w-3.5 h-3.5 shrink-0 text-primary" aria-hidden="true" />
      <span>
        Gain <MoneyText value={perf.gain} signed tone="auto" className="font-medium" />
        {account.totalDeposits === undefined ? ' depuis son ajout' : ''}
        {rate ? ` · ${rate}` : ''}
      </span>
    </p>
  );
};

/** Disponibilité (PEE) ou compte à rebours fiscal (PEA, assurance vie), sinon rien. */
const Availability: React.FC<{ account: SavingsAccount; fiscalConfig: FiscalConfig }> = ({
  account: acc,
  fiscalConfig,
}) => {
  // PEE : déjà sans impôt sur le revenu, mais chaque versement est
  // bloqué 5 ans : on annonce le prochain déblocage.
  if (acc.type === AccountType.PEE) {
    const pee = computePeeAvailability(acc, fiscalConfig);
    const release = pee.nextRelease;
    if (!release) {
      // Dates de versement inconnues : on ne devine aucune date.
      if (!pee.undated || pee.blocked < 0.5) return null;
      return (
        <div className="mt-1 text-xs font-medium text-primary flex items-center gap-1">
          <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
          Date de déblocage inconnue
        </div>
      );
    }
    return (
      <div className="mt-1 text-xs font-medium text-primary flex items-center gap-1">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {release.last ? 'Disponible' : `${formatEUR(release.amount, 0)} disponibles`} dans {release.monthsRemaining}{' '}
        mois
      </div>
    );
  }
  // Compte à rebours de maturité fiscale (PEA/AV) : même calcul que
  // Rendement, pour ne jamais annoncer un régime différent d'un écran à
  // l'autre. Les prélèvements sociaux restent dus : on le dit.
  const maturity = computeMaturityCountdown(acc, fiscalConfig);
  if (!maturity) return null;
  const text = describeMaturity(acc, maturity, fiscalConfig);
  return (
    <div className="mt-1 text-xs">
      <div className="font-medium text-primary flex items-center gap-1">
        <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
        {text.short}
      </div>
      <div className="text-on-surface-variant">{text.detail}</div>
    </div>
  );
};

export const AccountDetails: React.FC<{ account: SavingsAccount; fiscalConfig: FiscalConfig }> = ({
  account,
  fiscalConfig,
}) => (
  <div className="space-y-1">
    <p className="text-sm text-on-surface-variant">
      {[account.institution, ACCOUNT_TYPE_LABELS[account.type]].filter(Boolean).join(' · ')}
    </p>
    {account.tags && account.tags.length > 0 && (
      <p className="flex flex-wrap gap-1">
        {account.tags.map(t => (
          <span
            key={t}
            className="text-xs bg-secondary-container text-on-secondary-container px-2 py-0.5 rounded-sm font-medium"
          >
            {t}
          </span>
        ))}
      </p>
    )}
    {account.parentalCapital > 0 && (
      <div className="md:hidden text-xs">
        <span className="font-medium text-parents whitespace-nowrap">
          Parents : {formatEUR(account.parentalCapital)}
        </span>
        <AccountTotal account={account} className="sm:hidden" />
      </div>
    )}
    <Availability account={account} fiscalConfig={fiscalConfig} />
    {isMarketAccount(account) && <PerformanceLine account={account} />}
  </div>
);
