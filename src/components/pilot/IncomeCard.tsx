// Réglages de la paie › Paie habituelle : le salaire, son détail et le jour de paie.
import { useState } from 'react';
import { Calculator, Info, FileCheck2, Wand2 } from 'lucide-react';
import type { FiscalConfig, PayslipRecord, SavingsAccount, WorkBenefits } from '../../types';
import { Disclosure } from './Disclosure';
import { Button } from '../ui';
import { elideDe, formatPeriod } from '../../lib/format';
import { PAY_SETTINGS_INCOME_ID } from './paySettingsRequest';
import { IncomeFields } from './IncomeFields';
import { SalaryDetail } from './SalaryDetail';
import { PaydaySettings } from './PaydaySettings';
import { incomeSummaryOf, type AutoValues, type IncomeDisplay } from './pilotModel';
import type { PilotConfig, PatchPilotConfig } from './pilotConfig';

export const IncomeCard = ({
  open,
  onOpenChange,
  accounts,
  config,
  onPatchConfig,
  fiscalConfig,
  workBenefits,
  activePayslip,
  onClearActivePayslip,
  onOpenNotifications,
  autoValues,
  display,
  effectiveSuperNet,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accounts: SavingsAccount[];
  config: PilotConfig;
  onPatchConfig: PatchPilotConfig;
  fiscalConfig: FiscalConfig;
  workBenefits: WorkBenefits;
  activePayslip?: PayslipRecord;
  onClearActivePayslip: () => void;
  onOpenNotifications?: () => void;
  autoValues: AutoValues;
  display: IncomeDisplay;
  effectiveSuperNet: number | undefined;
}) => {
  const [showDetails, setShowDetails] = useState(false);
  const incomeSummary = incomeSummaryOf(effectiveSuperNet, config.paydayDay);

  return (
    <Disclosure
      id={PAY_SETTINGS_INCOME_ID}
      open={open}
      onOpenChange={onOpenChange}
      appearance="plain"
      headingLevel={4}
      title="Paie habituelle"
      icon={Calculator}
      summary={incomeSummary}
    >
      {activePayslip && (
        <div className="mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl bg-tertiary-container text-on-tertiary-container p-3">
          <p className="flex items-start gap-2 text-sm">
            <FileCheck2 className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            Chiffres exacts de votre fiche{' '}
            {elideDe(activePayslip.extracted.period ? formatPeriod(activePayslip.extracted.period) : 'paie')} (
            {activePayslip.extracted.employer || activePayslip.fileName}) — recopiés tels quels, sans calcul.
          </p>
          <Button variant="text" onClick={onClearActivePayslip} className="shrink-0">
            <Wand2 className="w-4 h-4" aria-hidden="true" /> Repasser en estimation
          </Button>
        </div>
      )}

      {activePayslip && display.effectiveMonthlyTax === undefined && (
        <p className="mb-4 text-sm text-error flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          Cette fiche n'a pas encore l'impôt réellement prélevé / le net payé (extraite avant l'ajout de ces champs) : «
          Net réel perçu » affiche « — » plutôt qu'une estimation. Réimportez-la depuis Drive pour compléter.
        </p>
      )}

      <IncomeFields
        config={config}
        onPatchConfig={onPatchConfig}
        fiscalConfig={fiscalConfig}
        activePayslip={activePayslip}
        autoValues={autoValues}
        display={display}
        effectiveSuperNet={effectiveSuperNet}
      />

      <Button
        type="button"
        variant="text"
        onClick={() => setShowDetails(!showDetails)}
        aria-expanded={showDetails}
        aria-controls="pilot-salary-detail"
        className="mt-3 -ml-3"
      >
        <Info className="w-4 h-4" aria-hidden="true" />{' '}
        {showDetails ? 'Masquer le détail du salaire' : 'Voir le détail du salaire'}
      </Button>

      {showDetails && (
        <SalaryDetail
          config={config}
          onPatchConfig={onPatchConfig}
          fiscalConfig={fiscalConfig}
          workBenefits={workBenefits}
          activePayslip={activePayslip}
          autoValues={autoValues}
          display={display}
          effectiveSuperNet={effectiveSuperNet}
        />
      )}

      <PaydaySettings
        accounts={accounts}
        config={config}
        onPatchConfig={onPatchConfig}
        onOpenNotifications={onOpenNotifications}
      />
    </Disclosure>
  );
};
