// ================================================
// FILE: src/components/payslips/PayslipImportParts.tsx
// Ce que l'on voit de l'import d'une fiche de paie (usePayslipImport) : les deux boutons de
// choix du fichier et la carte de l'import en cours (analyse, relecture des montants,
// contrôles, enregistrement). Les mêmes dans l'écran Fiches de paie et dans le rituel
// « J'ai reçu ma paie ».
// ================================================
import React, { useId, useRef, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  FileText,
  Loader2,
  PenLine,
  Smartphone,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { formatPeriod, toInputAmount } from '../../lib/format';
import { STATEMENT_ACCEPT } from '../../services/statementReader';
import { deMonth } from '../motivation/text';
import { Button, Card, IconButton, TextField, Notice } from '../ui';
import { GeminiKeyLink } from '../GeminiKeyLink';
import { AMOUNT_FIELDS, PAYSLIP_PERIOD_INPUT_ID, payslipAmountInputId, type PayslipImport } from './usePayslipImport';
import { useCloseGuard } from '../useCloseGuard';
import { ignore } from '../../lib/ignore';

interface PickButtonsProps {
  imp: PayslipImport;
  /** Id du texte qui dit pourquoi « Importer depuis Drive » est désactivé. */
  keysNoteId?: string;
  deviceRef?: React.Ref<HTMLButtonElement>;
  importRef?: React.Ref<HTMLButtonElement>;
}

/** « Choisir sur l'appareil » et « Importer depuis Drive ». */
export const PayslipPickButtons: React.FC<PickButtonsProps> = ({ imp, keysNoteId, deviceRef, importRef }) => {
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <>
      {/* Fichier lu sur l'appareil : rien n'est copié sur Drive, aucune autorisation Google en plus. */}
      <input
        ref={fileRef}
        type="file"
        accept={STATEMENT_ACCEPT}
        onChange={imp.onDeviceFile}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
        data-testid="payslip-file"
      />
      <Button ref={deviceRef} variant="tonal" onClick={() => fileRef.current?.click()}>
        <Smartphone className="w-4 h-4" aria-hidden="true" /> Choisir sur l'appareil
      </Button>
      {/* Désactivé sans clé Picker : la raison est écrite à côté (aria-describedby). */}
      <Button
        ref={importRef}
        onClick={imp.handlePick}
        disabled={!imp.hasPicker || imp.pickerBusy}
        aria-describedby={!imp.hasPicker ? keysNoteId : undefined}
      >
        {imp.pickerBusy ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <Upload className="w-4 h-4" aria-hidden="true" />
        )}
        Importer depuis Drive
      </Button>
    </>
  );
};

interface DraftCardProps {
  imp: PayslipImport;
  keysNoteId?: string;
}

/** L'import en cours : analyse par l'IA, relecture obligatoire, puis enregistrement. */
export const PayslipDraftCard: React.FC<DraftCardProps> = ({ imp, keysNoteId }) => {
  const {
    draft,
    badFields,
    normalizedPeriod,
    periodValid,
    periodError,
    blockingReason,
    canSave,
    samePeriod,
    warnings,
    suspect,
  } = imp;
  const monthPickerRef = useRef<HTMLInputElement>(null);
  const [periodTouched, setPeriodTouched] = useState(false);
  const reasonId = useId();
  const reading = draft?.status === 'extracting';
  const paid = reading || !!draft?.read;
  const guard = useCloseGuard({
    dirty: imp.hasWork,
    onClose: imp.closeDraft,
    title: reading ? 'Arrêter la lecture ?' : 'Abandonner cette fiche ?',
    message: paid
      ? 'La lecture a déjà compté dans votre quota Gemini : il faudra la refaire pour retrouver ces montants.'
      : 'Les montants saisis ne sont pas enregistrés et seront perdus.',
    confirmLabel: reading ? 'Arrêter' : 'Abandonner',
    cancelLabel: reading ? 'Attendre la lecture' : 'Continuer la relecture',
  });
  if (!draft) return null;
  const periodLabel = formatPeriod(periodValid ? normalizedPeriod : (draft.fields.period ?? ''));
  const title = draft.fileName || (draft.status === 'error' ? 'Import impossible' : 'Fiche saisie à la main');
  const rawPeriod = (draft.fields.period ?? '').trim();
  const shownPeriodError = (periodTouched || rawPeriod !== '') && periodError ? periodError : undefined;

  const openMonthPicker = () => {
    const el = monthPickerRef.current;
    if (!el) return;
    const withPicker = el as HTMLInputElement & { showPicker?: () => void };
    if (typeof withPicker.showPicker === 'function') {
      try {
        withPicker.showPicker();
        return;
      } catch (e) {
        ignore('sélecteur refusé : le calendrier ordinaire prend le relais juste après')(e);
      }
    }
    el.focus();
    el.click();
  };

  return (
    <>
      <Card
        title={<span className="break-all">{title}</span>}
        icon={draft.status === 'error' ? AlertTriangle : FileText}
        action={
          <IconButton
            icon={X}
            label={draft.status === 'reviewing' ? 'Abandonner cette fiche' : "Fermer l'import"}
            onClick={guard.close}
            className="-my-3 -mr-3"
          />
        }
      >
        <div className="space-y-4">
          {draft.status === 'error' && (
            <div role="alert" className="text-sm text-error flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-medium">{draft.error}</p>
                {draft.errorDetail && (
                  <p className="mt-1 text-xs text-on-surface-variant break-all">
                    Détail technique : {draft.errorDetail}
                  </p>
                )}
              </div>
            </div>
          )}

          {draft.status === 'picked' && (
            <>
              <div className="flex flex-wrap gap-2">
                <Button
                  onClick={imp.handleExtract}
                  disabled={!imp.hasGemini}
                  aria-describedby={!imp.hasGemini ? keysNoteId : undefined}
                  className="flex-1"
                >
                  <Sparkles className="w-4 h-4" aria-hidden="true" /> Analyser avec l'IA
                </Button>
                <Button variant="text" onClick={imp.toReviewing}>
                  <PenLine className="w-4 h-4" aria-hidden="true" /> Saisir à la main
                </Button>
              </div>
              <p className="text-xs text-on-surface-variant">Chaque analyse utilise votre quota Gemini.</p>
              {draft.localFile && (
                <p className="text-xs text-on-surface-variant">
                  Fiche lue sur cet appareil : elle n'est pas copiée sur votre Drive. Seuls son nom et les montants
                  vérifiés sont enregistrés.
                </p>
              )}
            </>
          )}

          {draft.status === 'extracting' && (
            <div role="status" className="py-6 text-center text-sm text-on-surface-variant">
              <p className="flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" /> Analyse en cours…
              </p>
              <p className="mt-1 text-xs">
                Souvent moins d'une minute ; au-delà de 2 minutes et demie, Pécule s'arrête et vous laisse saisir les
                montants.
              </p>
            </div>
          )}

          {draft.status === 'reviewing' && (
            <>
              {draft.error && (
                <Notice role="alert" tone="attention">
                  <p>{draft.error}</p>
                  {draft.errorDetail && (
                    <p className="mt-1 text-xs break-all">Détail technique : {draft.errorDetail}</p>
                  )}
                  {draft.keyProblem && <GeminiKeyLink className="mt-1" />}
                  {draft.retryable && (
                    <Button variant="tonal" onClick={imp.handleExtract} className="mt-3">
                      <Sparkles className="w-4 h-4" aria-hidden="true" /> Réessayer l'analyse
                    </Button>
                  )}
                </Notice>
              )}
              <p className="text-sm text-on-surface-variant">
                Vérifiez et corrigez les montants avant d'enregistrer : la lecture automatique peut se tromper.
              </p>
              {/* key={status:editingId} : les montants sont non contrôlés (defaultValue, lus à
                chaque frappe et à la sortie pour accepter la virgule) ; le remontage à
                l'arrivée des données extraites recharge leurs valeurs initiales. */}
              <div key={`${draft.status}:${imp.editingId ?? ''}`} className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <TextField
                  label="Employeur"
                  value={draft.fields.employer ?? ''}
                  onChange={e => imp.patchDraftField('employer', e.target.value)}
                />
                <div className="relative">
                  <TextField
                    id={PAYSLIP_PERIOD_INPUT_ID}
                    label="Mois de la paie (AAAA-MM)"
                    value={draft.fields.period ?? ''}
                    onChange={e => imp.patchDraftField('period', e.target.value)}
                    onBlur={() => {
                      setPeriodTouched(true);
                      imp.normalizeDraftPeriod();
                    }}
                    placeholder="ex. 2026-08"
                    error={shownPeriodError}
                    className="[&_input]:pr-12"
                  />
                  {/* Sélecteur natif type="month" (Chrome Android / bureau) accolé au champ texte de repli. */}
                  <input
                    ref={monthPickerRef}
                    type="month"
                    tabIndex={-1}
                    aria-hidden="true"
                    value={periodValid ? normalizedPeriod : ''}
                    onChange={e => {
                      setPeriodTouched(true);
                      imp.patchDraftField('period', e.target.value);
                    }}
                    className="sr-only"
                  />
                  <IconButton
                    icon={Calendar}
                    label="Choisir le mois dans le calendrier"
                    onClick={openMonthPicker}
                    className="absolute right-1 top-7.25"
                  />
                </div>
                {AMOUNT_FIELDS.map(f => {
                  const v = draft.fields[f.key];
                  return (
                    <TextField
                      key={f.key}
                      id={payslipAmountInputId(f.key)}
                      label={f.label}
                      suffix="€"
                      inputMode="decimal"
                      defaultValue={v === undefined ? '' : toInputAmount(v)}
                      onChange={e => imp.patchAmount(f.key, e.target.value)}
                      onBlur={e => imp.patchAmount(f.key, e.target.value)}
                      supporting={suspect.has(f.key) ? "À relire : voir l'avertissement ci-dessous." : f.supporting}
                      error={
                        badFields[f.key]
                          ? 'Montant non reconnu (exemple : 1 234,56) : la valeur précédente est gardée.'
                          : undefined
                      }
                    />
                  );
                })}
              </div>
              {warnings.length > 0 && (
                <Notice
                  role="status"
                  tone="attention"
                  title="Ces montants ne se recoupent pas : relisez-les sur la fiche."
                >
                  {warnings.map(w => (
                    <p key={w.id}>{w.message}</p>
                  ))}
                  <p className="text-xs">Vous pouvez enregistrer quand même.</p>
                </Notice>
              )}
              {samePeriod.length > 0 && (
                <p role="status" className="text-sm text-on-surface-variant flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-attention" aria-hidden="true" />
                  <span>
                    {samePeriod.length > 1 ? `${samePeriod.length} fiches existent déjà` : 'Une fiche existe déjà'} pour{' '}
                    {periodLabel}. Fiche rectificative ou déjà importée : remplacez. Deuxième employeur ou rappel de
                    salaire : ajoutez, les montants seront additionnés dans la déclaration et le revenu estimé pour le
                    LEP.
                  </span>
                </p>
              )}
              {blockingReason && (
                <p
                  id={reasonId}
                  role="status"
                  className="text-xs font-medium text-on-surface-variant flex items-center justify-end gap-1.5"
                >
                  {blockingReason}
                </p>
              )}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button variant="text" onClick={guard.close}>
                  Annuler
                </Button>
                {samePeriod.length > 0 ? (
                  <>
                    <Button
                      variant="tonal"
                      disabled={!canSave}
                      aria-describedby={!canSave ? reasonId : undefined}
                      onClick={() => imp.saveDraft('add')}
                    >
                      Ajouter (deux fiches ce mois-ci)
                    </Button>
                    <Button
                      disabled={!canSave}
                      aria-describedby={!canSave ? reasonId : undefined}
                      onClick={() => imp.saveDraft('replace')}
                    >
                      <Check className="w-4 h-4" aria-hidden="true" /> Remplacer{' '}
                      {samePeriod.length > 1 ? `les ${samePeriod.length} fiches` : 'la fiche'} {deMonth(periodLabel)}
                    </Button>
                  </>
                ) : (
                  <Button
                    disabled={!canSave}
                    aria-describedby={!canSave ? reasonId : undefined}
                    onClick={() => imp.saveDraft('new')}
                  >
                    <Check className="w-4 h-4" aria-hidden="true" /> Enregistrer la fiche
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      </Card>
      {guard.question}
    </>
  );
};
