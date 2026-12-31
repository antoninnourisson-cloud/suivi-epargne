// Fiche d'un compte : la section « Taux et plafond » ou « Rendement et versements ».
import { AccountType, type FiscalConfig, type SavingsAccount } from '../../../types';
import { hasCeiling } from '../../../lib/finance';
import { RateField } from './RateField';
import { CeilingField } from './CeilingField';
import { ManagementFeeField } from './ManagementFeeField';
import { EuroFundField } from './EuroFundField';
import { DepositsField } from './DepositsField';
import { DepositsChangeChoice } from './DepositsChangeChoice';
import { sectionClass } from './sectionClass';
import type { AccountDraft } from './useAccountDraft';

export const YieldSection = ({
  draft,
  initialData,
  fiscalConfig,
}: {
  draft: AccountDraft;
  initialData?: SavingsAccount;
  fiscalConfig: FiscalConfig;
}) => {
  const { type, market, showFee, showDeposits } = draft;
  return (
    <fieldset className={sectionClass}>
      <legend className="px-1 text-sm font-medium text-on-surface">
        {market ? 'Rendement et versements' : 'Taux et plafond'}
      </legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <RateField draft={draft} initialData={initialData} />
        {hasCeiling(type) && <CeilingField draft={draft} />}
        {showFee && <ManagementFeeField draft={draft} />}
        {type === AccountType.ASSURANCE_VIE && <EuroFundField draft={draft} />}
        {showDeposits && <DepositsField draft={draft} fiscalConfig={fiscalConfig} />}
        {draft.deposits.depositsMoved !== 0 && <DepositsChangeChoice draft={draft} />}
      </div>
    </fieldset>
  );
};
