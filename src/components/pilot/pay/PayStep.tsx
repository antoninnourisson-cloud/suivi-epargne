// Étape 1 du rituel « J'ai reçu ma paie » : « Votre paie », ou l'argent reçu en plus.
import React from 'react';
import { Trash2 } from 'lucide-react';
import { EXTRA_NATURE_TITLE } from '../../../lib/extraNature';
import { Button, SheetFooter } from '../../ui';
import type { PayForm, SheetProps } from '../usePayReceivedForm';
import { StepHeading } from './StepHeading';
import { ExtraNatureField, GiftOccasionField } from './ExtraNatureFields';
import { AmountFields, BonusField } from './AmountFields';
import { RefundFields } from './RefundFields';
import { PayKindField, SavingsMonthField } from './MonthFields';
import { CurrentAccountSection } from './CurrentAccountSection';
import { PayslipSection } from './PayslipSection';

export const PayStep: React.FC<{
  form: Omit<PayForm, 'headingRef'>;
  headingRef: PayForm['headingRef'];
  sheet: SheetProps;
  /** Fermer la feuille (avec la question, si une saisie est commencée). */
  onClose: () => void;
}> = ({ form, headingRef, sheet, onClose }) => {
  const { today, existing, ids, moment, pay, account, step1Ok, goToPlan } = form;
  const { geminiApiKey, pickerApiKey, onDeletePay, onOpenKeys } = sheet;
  const { kind, nature, suggestion, kindChoice, workAdvances, imp } = pay;
  return (
    <>
      <StepHeading
        text={
          kind === 'extra'
            ? nature
              ? EXTRA_NATURE_TITLE[nature]
              : 'Argent reçu'
            : existing
              ? 'Modifier la paie'
              : 'Votre paie'
        }
        stepIndex={moment.stepIndex}
        stepCount={moment.stepCount}
        headingRef={headingRef}
        onClose={onClose}
      />
      <div className="space-y-5">
        {kind === 'extra' && <ExtraNatureField pay={pay} ids={ids} />}

        {nature === 'gift' && <GiftOccasionField pay={pay} ids={ids} />}

        <AmountFields pay={pay} moment={moment} />

        {workAdvances.length > 0 && <RefundFields pay={pay} today={today} />}

        {kind !== 'extra' && <BonusField pay={pay} ids={ids} />}

        <SavingsMonthField pay={pay} ids={ids} today={today} dateOk={moment.dateOk} />

        {!existing && (suggestion === 'extra' || kindChoice !== undefined) && <PayKindField pay={pay} ids={ids} />}

        {kind !== 'extra' && <CurrentAccountSection account={account} ids={ids} />}

        {kind !== 'extra' && (
          <PayslipSection
            pay={pay}
            ids={ids}
            geminiApiKey={geminiApiKey}
            pickerApiKey={pickerApiKey}
            onOpenKeys={onOpenKeys}
          />
        )}
      </div>

      <SheetFooter
        reason={
          imp.draft
            ? 'Enregistrez la fiche de paie lue plus haut, ou abandonnez-la, pour voir la répartition.'
            : !step1Ok &&
              (pay.amountText.trim() === ''
                ? 'Indiquez le montant reçu.'
                : 'Corrigez ou complétez le champ signalé plus haut.')
        }
      >
        {existing && (
          <Button
            variant="text"
            onClick={() => {
              sheet.onClose();
              onDeletePay(existing.id);
            }}
            className="mr-auto -ml-3 text-error!"
          >
            <Trash2 className="w-4 h-4" aria-hidden="true" />{' '}
            {existing.kind === 'extra' ? 'Supprimer ce versement' : 'Supprimer cette paie'}
          </Button>
        )}
        <Button variant="text" onClick={onClose}>
          Annuler
        </Button>
        <Button onClick={goToPlan} disabled={!step1Ok || !!imp.draft}>
          Voir la répartition
        </Button>
      </SheetFooter>
    </>
  );
};
