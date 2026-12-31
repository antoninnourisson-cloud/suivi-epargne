// « Votre paie » : la fiche du mois, importée sur place ou déjà enregistrée.
import React from 'react';
import { FileText, KeyRound, PenLine } from 'lucide-react';
import { elideDe, formatMonth, toInputAmount } from '../../../lib/format';
import { differsFromSlip, isSlipGapShown } from '../../../lib/payDraft';
import { Button, MoneyText } from '../../ui';
import { PayslipDraftCard, PayslipPickButtons } from '../../payslips/PayslipImportParts';
import type { PayForm } from '../usePayReceivedForm';

export const PayslipSection: React.FC<{
  pay: PayForm['pay'];
  ids: string;
  geminiApiKey: string;
  pickerApiKey: string;
  onOpenKeys?: () => void;
}> = ({ pay, ids, geminiApiKey, pickerApiKey, onOpenKeys }) => {
  const { slipPeriod, payslip, slipNet, slipGap, typed, setAmountText, imp } = pay;
  return (
    <section aria-labelledby={`${ids}-slip`} className="rounded-2xl border border-outline-variant p-4">
      <h3 id={`${ids}-slip`} className="text-sm font-medium text-on-surface flex items-center gap-2">
        <FileText className="w-4 h-4 text-on-surface-variant" aria-hidden="true" /> Fiche de paie{' '}
        {elideDe(formatMonth(slipPeriod))}
      </h3>
      {payslip ? (
        <p role="status" className="mt-2 text-sm text-on-surface-variant">
          {slipNet !== undefined ? (
            <>
              Net payé : <MoneyText value={slipNet} className="text-on-surface font-medium" />
              {slipGap !== undefined && isSlipGapShown(slipGap) && (
                <>
                  , <MoneyText value={Math.abs(slipGap)} decimals={0} /> de {slipGap > 0 ? 'plus' : 'moins'} que prévu
                </>
              )}
              .
            </>
          ) : (
            'Fiche enregistrée, sans net payé.'
          )}
          {slipNet !== undefined && typed !== null && differsFromSlip(slipNet, typed) && (
            <Button variant="text" size="sm" onClick={() => setAmountText(toInputAmount(slipNet))} className="ml-1">
              Reprendre ce montant
            </Button>
          )}
        </p>
      ) : imp.draft ? (
        <div className="mt-3">
          <PayslipDraftCard imp={imp} keysNoteId={`${ids}-keys`} variant="outlined" />
        </div>
      ) : (
        <>
          <p className="mt-1 text-sm text-on-surface-variant">
            Facultatif : importez-la pour partir du net payé exact. Elle rejoint vos fiches de paie.
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <PayslipPickButtons imp={imp} keysNoteId={`${ids}-keys`} />
            <Button variant="text" onClick={imp.startManual} className="max-sm:h-12">
              <PenLine className="w-4 h-4" aria-hidden="true" /> Saisir à la main
            </Button>
          </div>
          {(!geminiApiKey || !pickerApiKey) && (
            <p id={`${ids}-keys`} className="mt-2 text-xs text-on-surface-variant flex items-start gap-1.5">
              <KeyRound className="w-3.5 h-3.5 shrink-0 mt-0.5" aria-hidden="true" />
              <span>
                {!pickerApiKey ? "Sans clé Google Picker, choisissez la fiche sur l'appareil. " : ''}
                {!geminiApiKey ? 'Sans clé Gemini, saisissez ses montants à la main, ou passez cette étape. ' : ''}
                {onOpenKeys && (
                  <button type="button" onClick={onOpenKeys} className="underline text-primary">
                    Clés et services
                  </button>
                )}
              </span>
            </p>
          )}
        </>
      )}
    </section>
  );
};
