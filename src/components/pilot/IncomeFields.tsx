// Paie habituelle : brut annuel et mensuel, net avant impôt, net après impôt.
import type React from 'react';
import type { FiscalConfig, PayslipRecord } from '../../types';
import { NumberInput } from '../NumberInput';
import { TextField } from '../ui';
import { round2 } from '../../lib/money';
import {
  annualFromGross,
  annualFromGrossMonth,
  annualFromNet,
  showEUR,
  wholeEuros,
  type AutoValues,
  type IncomeDisplay,
} from './pilotModel';
import type { PilotConfig, PatchPilotConfig } from './pilotConfig';

const readOnlyValue = (label: string, value: React.ReactNode) => (
  <div>
    <p className="text-sm font-medium text-on-surface-variant mb-1.5">{label}</p>
    <p className="h-14 px-4 flex items-center rounded-xs bg-surface-container text-base text-on-surface tabular-nums">
      {value}
    </p>
  </div>
);

export const IncomeFields = ({
  config,
  onPatchConfig,
  fiscalConfig,
  activePayslip,
  autoValues,
  display,
  effectiveSuperNet,
}: {
  config: PilotConfig;
  onPatchConfig: PatchPilotConfig;
  fiscalConfig: FiscalConfig;
  activePayslip?: PayslipRecord;
  autoValues: AutoValues;
  display: IncomeDisplay;
  effectiveSuperNet: number | undefined;
}) => {
  const { grossAnnual, extraMonthlyIncome } = config;
  const setGrossAnnual = (grossAnnual: number) => onPatchConfig({ grossAnnual });
  const updateFromGrossAnnual = (val: number) => setGrossAnnual(annualFromGross(val));
  const updateFromGrossMonth = (val: number) => setGrossAnnual(annualFromGrossMonth(val));
  const updateFromNet = (val: number) => {
    const gross = annualFromNet(val, autoValues, extraMonthlyIncome, fiscalConfig.salaryChargesRate);
    if (gross !== undefined) setGrossAnnual(gross);
  };

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
      <TextField
        label="Brut annuel"
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            invalid={p.invalid}
            value={wholeEuros(grossAnnual)}
            onChange={updateFromGrossAnnual}
            emptyBehavior="keep"
            min={0}
            suffix="€"
            className={`${p.className} tabular-nums`}
          />
        )}
      />
      {activePayslip ? (
        readOnlyValue('Brut mensuel', showEUR(display.grossMonth))
      ) : (
        <TextField
          label="Brut mensuel"
          render={p => (
            <NumberInput
              id={p.id}
              describedBy={p.describedBy}
              invalid={p.invalid}
              value={wholeEuros(autoValues.grossMonth)}
              onChange={updateFromGrossMonth}
              emptyBehavior="keep"
              min={0}
              suffix="€"
              className={`${p.className} tabular-nums`}
            />
          )}
        />
      )}
      {activePayslip ? (
        readOnlyValue('Net avant impôt', showEUR(display.netBeforeTax))
      ) : (
        <TextField
          label="Net avant impôt"
          render={p => (
            <NumberInput
              id={p.id}
              describedBy={p.describedBy}
              invalid={p.invalid}
              value={round2(autoValues.netBeforeTax)}
              onChange={updateFromNet}
              emptyBehavior="keep"
              min={0}
              suffix="€"
              className={`${p.className} tabular-nums`}
            />
          )}
        />
      )}
      {readOnlyValue(activePayslip ? 'Net réel perçu' : 'Paie nette après impôt', showEUR(effectiveSuperNet))}
    </div>
  );
};
