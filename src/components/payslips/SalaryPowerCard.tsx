// Préparer une demande d'augmentation : le brut face aux prix (INSEE), et ce qu'une hausse
// laisse vraiment sur le compte (calculs dans lib/salaryPower).
import { clockDate } from '../../lib/clock';
import React, { useId, useMemo, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { FiscalConfig, PayslipRecord, WorkBenefits } from '../../types';
import type { IncomeInput } from '../../lib/finance';
import { netOfRaise, salaryVsPrices } from '../../lib/salaryPower';
import { NumberInput } from '../NumberInput';
import { Card, fieldClass, MoneyText } from '../ui';
import { formatRate } from '../../lib/format';

interface Props {
  payslips: PayslipRecord[];
  income: IncomeInput;
  fiscalConfig: FiscalConfig;
  workBenefits: WorkBenefits;
}
const pct = (n: number) => `${n >= 0 ? '+' : '−'}${formatRate(Math.abs(n), 1)}`;

export const SalaryPowerCard: React.FC<Props> = ({ payslips, income, fiscalConfig, workBenefits }) => {
  const id = useId();
  const [raise, setRaise] = useState(100);
  const { result, waitingFor } = useMemo(() => salaryVsPrices(payslips, fiscalConfig), [payslips, fiscalConfig]);
  const hasSalary = income.grossAnnual > 0;
  const net = hasSalary
    ? netOfRaise(Math.max(0, raise), income, fiscalConfig, workBenefits, clockDate().getFullYear())
    : 0;
  if (!result && !waitingFor && !hasSalary) return null;
  return (
    <Card title="Préparer une augmentation" icon={TrendingUp}>
      {result && (
        <p className="text-base text-on-surface">
          De {result.fromYear} à {result.toYear}, votre salaire brut : {pct(result.salary)}. Les prix :{' '}
          {pct(result.prices)}.{' '}
          {Math.abs(result.realGain) < 5 ? (
            <>Votre pouvoir d'achat n'a presque pas bougé.</>
          ) : result.realGain > 0 ? (
            <>
              Vous avez gagné <MoneyText value={result.realGain} decimals={0} className="font-medium" /> brut par mois
              de pouvoir d'achat.
            </>
          ) : (
            <>
              Pour suivre les prix, il manque{' '}
              <MoneyText value={-result.realGain} decimals={0} className="font-medium" /> brut par mois.
            </>
          )}
        </p>
      )}
      {waitingFor && (
        <p className={`text-sm text-on-surface-variant ${result ? 'mt-2' : ''}`}>
          La comparaison avec {waitingFor} attend l'inflation de l'année, que l'INSEE publie en janvier {waitingFor + 1}
          .
        </p>
      )}
      {hasSalary && (
        <div className={result || waitingFor ? 'mt-5' : ''}>
          <label htmlFor={`${id}-raise`} className="block text-sm font-medium text-on-surface-variant mb-1">
            Augmentation brute par mois
          </label>
          <NumberInput
            id={`${id}-raise`}
            value={raise}
            onChange={setRaise}
            min={0}
            suffix="€"
            className={fieldClass}
            describedBy={`${id}-net`}
          />
          <p id={`${id}-net`} aria-live="polite" className="mt-3 text-base text-on-surface">
            Il vous en resterait environ <MoneyText value={net} decimals={0} className="font-medium text-primary" /> par
            mois, après cotisations et impôt.
          </p>
        </div>
      )}
      <p className="mt-4 text-xs text-on-surface-variant">
        {(result || waitingFor) &&
          "Inflation : moyenne annuelle de l'INSEE. Salaire : mois habituel de chaque année, primes à part. "}
        Estimation, sans comparaison au marché.
      </p>
    </Card>
  );
};
