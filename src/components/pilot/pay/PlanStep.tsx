// Étape 2 du rituel « J'ai reçu ma paie » : « Que faire de votre paie » et l'enregistrement.
import React from 'react';
import { ArrowLeft, CheckCheck, Info, Wallet } from 'lucide-react';
import type { ExtraNature } from '../../../types';
import { Button, SheetFooter, TextField } from '../../ui';
import type { PayForm } from '../usePayReceivedForm';
import { StepHeading } from './StepHeading';
import { PlanSummary } from './PlanSummary';
import { FixedSection, ProjectsSection } from './TransferSections';
import { SavingsSection } from './SavingsSection';
import { LeisureSection } from './LeisureSection';

/** Titre de l'étape 2 d'un versement en plus, selon sa nature. */
const EXTRA_PLAN_TITLE: Record<ExtraNature, string> = {
  refund: 'Que faire de ce remboursement',
  sale: 'Que faire de cette vente',
  gift: 'Que faire de ce cadeau',
  other: 'Que faire de ce versement',
};

export const PlanStep: React.FC<{
  form: Omit<PayForm, 'headingRef'>;
  headingRef: PayForm['headingRef'];
  onClose: () => void;
}> = ({ form, headingRef, onClose }) => {
  const { ids, moment, pay, plan, transferDate, setTransferDate, error, submit } = form;
  const { kind, nature } = pay;
  const { fixedLines, loanAmount, projectLine, allocation } = plan;
  return (
    <>
      <StepHeading
        text={kind === 'extra' ? EXTRA_PLAN_TITLE[nature ?? 'other'] : 'Que faire de votre paie'}
        stepIndex={moment.stepIndex}
        stepCount={moment.stepCount}
        headingRef={headingRef}
        onClose={onClose}
      />
      <PlanSummary form={form} />

      {(fixedLines.length > 0 || loanAmount > 0) && <FixedSection plan={plan} ids={ids} />}

      <SavingsSection plan={plan} ids={ids} kind={kind} nature={nature} />

      {(projectLine || (kind !== 'extra' && allocation.plannedProjects > 0)) && (
        <ProjectsSection plan={plan} ids={ids} />
      )}

      <LeisureSection plan={plan} ids={ids} kind={kind} nature={nature} />

      <div className="mt-6 max-w-xs">
        <TextField
          label="Virements faits le"
          type="date"
          value={transferDate}
          onChange={e => setTransferDate(e.target.value)}
          supporting="Date des versements enregistrés sur vos comptes."
        />
      </div>

      {error && (
        <p role="alert" className="mt-4 text-sm text-error flex items-start gap-2">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          {error}
        </p>
      )}

      <p className="mt-6 text-sm text-on-surface-variant">
        « Enregistrer les cases cochées » garde seulement ce qui est coché ; le reste reste à faire dans la carte « Ma
        paie ». « Tout marquer fait » coche tout, comme conseillé.
      </p>
      <SheetFooter>
        <Button variant="text" onClick={() => moment.setStep(1)} className="mr-auto -ml-3 max-sm:h-12">
          <ArrowLeft className="w-4 h-4" aria-hidden="true" /> Retour
        </Button>
        <Button variant="tonal" onClick={() => submit(false)} className="max-sm:h-12">
          <Wallet className="w-4 h-4" aria-hidden="true" /> Enregistrer les cases cochées
        </Button>
        <Button onClick={() => submit(true)} className="max-sm:h-12">
          <CheckCheck className="w-4 h-4" aria-hidden="true" /> Tout marquer fait
        </Button>
      </SheetFooter>
    </>
  );
};
