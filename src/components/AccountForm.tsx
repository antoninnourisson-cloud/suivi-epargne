// ================================================
// FILE: src/components/AccountForm.tsx
// Fiche d'un compte (création et modification), en Material 3. Les règles (fiscalité,
// plafonds, performance) viennent de lib/accountDraft, lib/accountTypes, lib/finance et
// lib/performance ; chaque section vit dans accounts/form.
// ================================================
import React from 'react';
import type { SavingsAccount, FiscalConfig } from '../types';
import { Dialog, emptyDialog } from './Dialog';
import { PlusCircle, Save } from 'lucide-react';
import { Card } from './ui';
import { useAccountDraft, type AccountSaveMeta } from './accounts/form/useAccountDraft';
import { TypePresets } from './accounts/form/TypePresets';
import { IdentitySection } from './accounts/form/IdentitySection';
import { CapitalSection } from './accounts/form/CapitalSection';
import { YieldSection } from './accounts/form/YieldSection';
import { DatesSection } from './accounts/form/DatesSection';
import { AbroadSection } from './accounts/form/AbroadSection';
import { TagsSection } from './accounts/form/TagsSection';
import { FormActions } from './accounts/form/FormActions';

export type { AccountSaveMeta };

interface AccountFormProps {
  onSave: (account: SavingsAccount, meta?: AccountSaveMeta) => void;
  // Faux en mode solo (plus aucune part parentale) : le champ n'est plus proposé.
  showParental?: boolean;
  initialData?: SavingsAccount;
  onCancel?: () => void;
  fiscalConfig: FiscalConfig;
}

export const AccountForm: React.FC<AccountFormProps> = ({
  onSave,
  initialData,
  onCancel,
  fiscalConfig,
  showParental = true,
}) => {
  const draft = useAccountDraft({ onSave, initialData, fiscalConfig });
  const { question, setQuestion, handleSubmit, toRecover, whyDisabled } = draft;

  return (
    <Card
      title={initialData ? `Modifier « ${initialData.name} »` : 'Nouveau compte'}
      icon={initialData ? Save : PlusCircle}
      headingLevel={3}
    >
      <Dialog state={question} onClose={() => setQuestion(emptyDialog)} />
      <form onSubmit={handleSubmit} className="space-y-5">
        {!initialData && <TypePresets draft={draft} />}

        <IdentitySection draft={draft} />

        <CapitalSection draft={draft} initialData={initialData} showParental={showParental} />

        {!toRecover && <YieldSection draft={draft} initialData={initialData} fiscalConfig={fiscalConfig} />}

        <DatesSection draft={draft} />

        <AbroadSection draft={draft} />

        <TagsSection draft={draft} />

        <FormActions whyDisabled={whyDisabled} onCancel={onCancel} />
      </form>
    </Card>
  );
};
