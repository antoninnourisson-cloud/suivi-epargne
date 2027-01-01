// Paie habituelle : le détail du salaire, le taux de prélèvement et un second salaire.
import type React from 'react';
import type { FiscalConfig, PayslipRecord, WorkBenefits } from '../../types';
import { NumberInput } from '../NumberInput';
import { TextField } from '../ui';
import { Term } from '../glossary/Term';
import { pendingTaxScale } from '../../lib/finance';
import { formatRate } from '../../lib/format';
import { showEUR, shownRate, type AutoValues, type IncomeDisplay } from './pilotModel';
import type { PilotConfig, PatchPilotConfig } from './pilotConfig';

const detailRow = (label: React.ReactNode, value: React.ReactNode, strong = false, ruled = strong) => (
  <div
    className={`flex justify-between gap-4 py-1.5 ${strong ? 'font-medium text-on-surface' : 'text-on-surface-variant'} ${ruled ? 'border-t border-outline-variant mt-1 pt-2' : ''}`}
  >
    <dt>{label}</dt>
    <dd className="tabular-nums text-right whitespace-nowrap text-on-surface">{value}</dd>
  </div>
);

export const SalaryDetail = ({
  config,
  onPatchConfig,
  fiscalConfig,
  workBenefits,
  activePayslip,
  autoValues,
  display,
  effectiveSuperNet,
}: {
  config: PilotConfig;
  onPatchConfig: PatchPilotConfig;
  fiscalConfig: FiscalConfig;
  workBenefits: WorkBenefits;
  activePayslip?: PayslipRecord;
  autoValues: AutoValues;
  display: IncomeDisplay;
  effectiveSuperNet: number | undefined;
}) => {
  const { taxRateManual, extraMonthlyIncome } = config;
  const setTaxRateManual = (taxRateManual: number) => onPatchConfig({ taxRateManual });
  const setExtraMonthlyIncome = (extraMonthlyIncome: number) => onPatchConfig({ extraMonthlyIncome });

  return (
    <div id="pilot-salary-detail" className="mt-2 rounded-xl bg-surface-container p-4 text-sm max-w-xl">
      <dl>
        {detailRow('Salaire brut mensuel', showEUR(display.grossMonth), true, false)}
        {detailRow(
          <>
            Charges salariales
            {!activePayslip && ` (${formatRate(fiscalConfig.salaryChargesRate * 100)})`}
          </>,
          <>− {showEUR(display.socialCharges)}</>,
        )}
        {detailRow('Remboursement Navigo', <>+ {showEUR(display.navigoGain)}</>)}
        {!activePayslip && extraMonthlyIncome > 0 && detailRow('Autre salaire', <>+ {showEUR(extraMonthlyIncome)}</>)}
        {(activePayslip ? display.mutuelleCost !== undefined : workBenefits.mutuelle.active) &&
          detailRow('Mutuelle (part salarié)', <>− {showEUR(display.mutuelleCost)}</>)}
        {(activePayslip ? display.swileCost !== undefined : workBenefits.mealVouchers.active) &&
          detailRow('Titres-restaurant (part salarié)', <>− {showEUR(display.swileCost)}</>)}
        {detailRow('= Net cash avant impôt', showEUR(display.superNetRaw), true)}
        {detailRow(
          activePayslip ? 'Impôt réellement prélevé' : 'Impôt à la source',
          <>− {showEUR(display.effectiveMonthlyTax)}</>,
        )}
        {activePayslip && detailRow('= Net réel perçu', showEUR(effectiveSuperNet), true)}
      </dl>
      {activePayslip ? (
        <p className="mt-3 text-xs text-on-surface-variant">
          Taux réel constaté :{' '}
          <strong className="font-medium text-on-surface">
            {display.autoRate !== undefined ? formatRate(shownRate(display.autoRate)) : '—'}
          </strong>{' '}
          (montant tel que retenu sur la fiche, pas une estimation)
        </p>
      ) : (
        <div className="mt-3 pt-3 border-t border-outline-variant flex flex-wrap items-end justify-between gap-4">
          {/* Taux du prélèvement à la source : celui du barème (calcul) ou celui que
                        l'utilisateur a saisi. Les deux s'appliquent au net imposable du mois
                        (avant l'abattement de 10 %), comme sur la fiche de paie : voir computeIncome. */}
          <div className="text-xs text-on-surface-variant max-w-sm space-y-0.5">
            <p>
              Taux utilisé :{' '}
              <strong className="font-medium text-on-surface">
                {formatRate(taxRateManual > 0 ? taxRateManual : shownRate(autoValues.autoRate))}
              </strong>
              {taxRateManual > 0
                ? ', saisi par vous.'
                : `, calculé automatiquement avec le ${pendingTaxScale(fiscalConfig) ?? "barème de l'impôt"}.`}
            </p>
            {taxRateManual > 0 && <p>Taux calculé avec le barème : {formatRate(shownRate(autoValues.autoRate))}.</p>}
            <p>
              Il s'applique à votre <Term id="net-imposable">salaire imposable</Term> du mois, comme le prélèvement à la
              source sur votre fiche de paie.
            </p>
          </div>
          <TextField
            label="Votre taux de prélèvement (%)"
            supporting="Celui de votre fiche de paie. 0 = calcul automatique."
            className="w-56 max-w-full"
            render={p => (
              <NumberInput
                id={p.id}
                describedBy={p.describedBy}
                invalid={p.invalid}
                value={taxRateManual}
                onChange={setTaxRateManual}
                min={0}
                suffix="%"
                placeholder="Auto"
                className={`${p.className} tabular-nums`}
              />
            )}
          />
          {/* Second salaire (autre employeur), net par mois : il s'ajoute à la paie nette après impôt
                        et aux salaires imposables, avec l'abattement de 10 % propre aux salaires
                        (voir computeIncome). Revenus d'indépendant et loyers suivent d'autres règles
                        (pas cet abattement) : le texte d'aide les écarte de ce champ. Longtemps lu
                        sans pouvoir être modifié : une valeur reprise d'un ancien fichier se corrige ici. */}
          <TextField
            label="Autre salaire (net par mois)"
            supporting="Salaire d'un autre employeur, avant impôt. Il compte dans l'impôt estimé. Revenus d'indépendant ou loyers : ne les mettez pas ici, ils ne sont pas imposés comme un salaire. 0 = aucun."
            className="w-full sm:w-72"
            render={p => (
              <NumberInput
                id={p.id}
                describedBy={p.describedBy}
                invalid={p.invalid}
                value={extraMonthlyIncome}
                onChange={setExtraMonthlyIncome}
                min={0}
                suffix="€"
                className={`${p.className} tabular-nums`}
              />
            )}
          />
        </div>
      )}
    </div>
  );
};
