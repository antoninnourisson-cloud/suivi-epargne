// ================================================
// FILE: src/components/payslips/usePayslipImport.ts
// Import d'UNE fiche de paie, partagé par l'écran Fiches de paie et le rituel « J'ai reçu
// ma paie » (étape « Votre paie ») : choix du fichier (appareil ou Drive), lecture par
// Gemini à la demande, relecture obligatoire des montants, contrôles (montants qui ne se
// recoupent pas, fiche du même mois : « Remplacer » ou « Ajouter »), puis enregistrement
// dans la liste des fiches. Les composants d'affichage sont dans PayslipImportParts.
// ================================================
import { clockDate } from '../../lib/clock';
import React, { useMemo, useState } from 'react';
import { createKeptState, createState, useKeptState, type KeptState } from '../../lib/keptState';
import type { PayslipExtractedData, PayslipRecord } from '../../types';
import { openDrivePicker, downloadFileAsBase64 } from '../../services/googleDriveService';
import { describeKeyError, extractPayslipData, GeminiError } from '../../services/geminiService';
import { parseFrenchNumber } from '../../lib/numbers';
import { isValidPayslipPeriod, normalizePayslipPeriod } from '../../lib/payslipPeriod';
import { payslipConsistency } from '../../lib/payslipChecks';
import { statementMimeType } from '../../services/statementReader';
import { FILE_MAX_BYTES, FileTooLargeError } from '../../lib/fileLimit';
import { fileToBase64 } from '../../lib/readFile';

export const PAYSLIP_PERIOD_INPUT_ID = 'payslip-field-period';
export const payslipAmountInputId = (field: string) => `payslip-field-${field}`;

/** Même message pour un fichier de l'appareil et pour un fichier choisi sur Drive. */
const TOO_LARGE = 'Ce fichier est trop lourd : 15 Mo au plus.';

// Fiche en cours d'import, avant d'être définitivement enregistrée dans `payslips`.
interface DraftPayslip {
  /** Cet import-là : une lecture finie après son abandon ne remplit pas l'import suivant. */
  key: string;
  /** Fiche déjà enregistrée que l'on corrige. */
  editingId?: string;
  /** Montants lus par Gemini (quota déjà compté). */
  read?: boolean;
  /** Un champ a été corrigé ou rempli à la main. */
  touched?: boolean;
  fileId: string;
  fileName: string;
  mimeType: string;
  status: 'picked' | 'extracting' | 'reviewing' | 'error';
  error?: string;
  // Cause technique exacte (statut HTTP, message Google, adresse bloquée par la CSP) :
  // affichée sous le message, pour diagnostiquer sans ouvrir la console.
  errorDetail?: string;
  // Échec passager (saturation, réseau) : on propose de relancer l'extraction.
  retryable?: boolean;
  /** Clé Gemini refusée ou bloquée : le lien pour en créer une est proposé. */
  keyProblem?: boolean;
  fields: PayslipExtractedData;
  /** Fichier de l'appareil (choisi ou partagé vers Pécule), lu sans passer par Drive ; `fileId` vide. */
  localFile?: File;
}

type AmountField = Exclude<keyof PayslipExtractedData, 'employer' | 'period'>;
// Montants relus avant d'enregistrer : un seul style de champ (TextField), libellés reliés.
export const AMOUNT_FIELDS: { key: AmountField; label: string; supporting?: string }[] = [
  { key: 'grossAmount', label: 'Brut' },
  { key: 'socialCharges', label: 'Charges salariales' },
  { key: 'netAmount', label: 'Net à payer avant impôt' },
  { key: 'netTaxable', label: 'Net imposable' },
  { key: 'navigoRefund', label: 'Remboursement Navigo' },
  { key: 'mutuelleCost', label: 'Mutuelle (votre part)' },
  { key: 'mealVouchers', label: 'Tickets restaurant' },
  {
    key: 'incomeTaxWithheld',
    label: 'Impôt prélevé à la source',
    supporting: 'Le prélèvement réellement appliqué ce mois-ci.',
  },
  { key: 'netPaid', label: 'Net payé', supporting: 'Le montant viré sur votre compte.' },
];

/**
 * Import en cours sur l'écran Fiches de paie : gardé quand on change d'écran. Une fiche lue et pas encore
 * enregistrée, ou une lecture en cours, se retrouve au retour. Le rituel de paie a le sien, avec sa feuille.
 */
export const payslipScreenDraft = createKeptState<DraftPayslip | null>(null);

type PayslipSaveMode = 'new' | 'replace' | 'add';

/**
 * Exécute `fn` en notant les violations de CSP survenues pendant ce temps. Un appel réseau
 * bloqué par la CSP ne lève qu'un « Failed to fetch » générique ; l'événement
 * `securitypolicyviolation`, lui, donne l'adresse exacte refusée — indispensable pour
 * diagnostiquer sans console (typiquement sur téléphone).
 */
const withCspWatch = async <T>(fn: () => Promise<T>): Promise<{ result?: T; error?: unknown; blocked: string[] }> => {
  const blocked: string[] = [];
  const onViolation = (e: SecurityPolicyViolationEvent) => {
    blocked.push(`${e.effectiveDirective} ${e.blockedURI || '(inline)'}`);
  };
  document.addEventListener('securitypolicyviolation', onViolation);
  try {
    return { result: await fn(), blocked };
  } catch (error) {
    // L'événement CSP est asynchrone : on lui laisse un instant pour arriver.
    await new Promise(r => setTimeout(r, 50));
    return { error, blocked };
  } finally {
    document.removeEventListener('securitypolicyviolation', onViolation);
  }
};

const describeError = (e: unknown, blocked: string[]): string => {
  const parts: string[] = [];
  if (blocked.length) parts.push(`bloqué par la politique de sécurité : ${[...new Set(blocked)].join(', ')}`);
  const msg = e instanceof Error ? `${e.name === 'Error' ? '' : e.name + ' : '}${e.message}` : String(e);
  if (msg) parts.push(msg.slice(0, 300));
  return parts.join(' — ');
};

interface PayslipImportOptions {
  payslips: PayslipRecord[];
  geminiApiKey: string;
  pickerApiKey: string;
  /** Fiche relue et enregistrée : la liste à jour se fait chez l'appelant. */
  onSave: (record: PayslipRecord, replacedIds: ReadonlySet<string>) => void;
  /** Mois proposé pour une saisie à la main ('YYYY-MM'), si la lecture n'en donne pas. */
  defaultPeriod?: string;
  /** Où garder l'import en cours (défaut : avec la feuille qui l'affiche). */
  store?: KeptState<DraftPayslip | null>;
}

export const usePayslipImport = ({
  payslips,
  geminiApiKey,
  pickerApiKey,
  onSave,
  defaultPeriod,
  store,
}: PayslipImportOptions) => {
  const [own] = useState(() => createState<DraftPayslip | null>(null));
  const kept = store ?? own;
  const draft = useKeptState(kept);
  const setDraft = kept.set;
  const startDraft = (d: Omit<DraftPayslip, 'key'>) => setDraft({ ...d, key: crypto.randomUUID() });
  const editingId = draft?.editingId ?? null;
  const [pickerBusy, setPickerBusy] = useState(false);
  // Montants saisis mais illisibles (« 12a ») : signalés sous le champ, valeur précédente gardée.
  const [badFields, setBadFields] = useState<Partial<Record<AmountField, boolean>>>({});
  const emptyFields = (): PayslipExtractedData => (defaultPeriod ? { period: defaultPeriod } : {});

  /** Fichier déjà sur l'appareil (partagé vers Pécule) : il devient l'import en cours. */
  const openFile = (file: File) => {
    startDraft({
      fileId: '',
      fileName: file.name,
      mimeType: file.type || 'application/pdf',
      status: 'picked',
      fields: emptyFields(),
      localFile: file,
    });
    setBadFields({});
  };

  const handlePick = async () => {
    if (!pickerApiKey) return;
    setPickerBusy(true);
    const pickerBlocked: string[] = [];
    const onPickerViolation = (ev: SecurityPolicyViolationEvent) =>
      pickerBlocked.push(`${ev.effectiveDirective} ${ev.blockedURI || '(inline)'}`);
    document.addEventListener('securitypolicyviolation', onPickerViolation);
    try {
      const picked = await openDrivePicker(pickerApiKey);
      if (picked) {
        startDraft({
          fileId: picked.id,
          fileName: picked.name,
          mimeType: picked.mimeType,
          status: 'picked',
          fields: emptyFields(),
        });
        setBadFields({});
      }
    } catch (e) {
      console.error('Ouverture du sélecteur Drive échouée', e);
      startDraft({
        fileId: '',
        fileName: '',
        mimeType: '',
        status: 'error',
        error: "Impossible d'ouvrir le sélecteur Google Drive. Vérifiez la clé API Picker dans les Paramètres.",
        errorDetail: describeError(e, pickerBlocked),
        fields: emptyFields(),
      });
    } finally {
      document.removeEventListener('securitypolicyviolation', onPickerViolation);
      setPickerBusy(false);
    }
  };

  // Fichier de l'appareil : mêmes types et même limite que le partage et « Lire un relevé ».
  // Rien n'est lu ni envoyé avant « Analyser avec l'IA ».
  const onDeviceFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setBadFields({});
    const mimeType = statementMimeType(file);
    const refused = !mimeType
      ? 'Pécule ne lit que les PDF et les images (PNG, JPEG, WebP…). Choisissez la fiche au format PDF ou une photo nette.'
      : file.size > FILE_MAX_BYTES
        ? TOO_LARGE
        : null;
    if (refused || !mimeType) {
      startDraft({
        fileId: '',
        fileName: file.name,
        mimeType: '',
        status: 'error',
        error: refused ?? undefined,
        fields: emptyFields(),
      });
      return;
    }
    startDraft({ fileId: '', fileName: file.name, mimeType, status: 'picked', fields: emptyFields(), localFile: file });
  };

  /** Saisie de la fiche à la main, sans fichier (rituel de paie, sans clé Gemini). */
  const startManual = () => {
    setBadFields({});
    startDraft({ fileId: '', fileName: '', mimeType: '', status: 'reviewing', fields: emptyFields() });
  };

  /** Ouvre une fiche déjà enregistrée (ex. mois manquant ou illisible) pour la corriger. */
  const editExisting = (record: PayslipRecord) => {
    setBadFields({});
    startDraft({
      fileId: record.fileId,
      fileName: record.fileName,
      mimeType: 'application/pdf',
      status: 'reviewing',
      editingId: record.id,
      fields: { ...record.extracted, period: record.extracted.period ?? '' },
    });
  };

  const handleExtract = async () => {
    if (!draft || !geminiApiKey) return;
    setDraft({
      ...draft,
      status: 'extracting',
      error: undefined,
      errorDetail: undefined,
      retryable: false,
      keyProblem: false,
    });
    setBadFields({});

    // Étape 1 : lecture du fichier (téléchargement depuis Drive, ou fichier partagé déjà sur
    // l'appareil). Étape 2 : analyse Gemini. Chacune est diagnostiquée séparément, avec la
    // cause technique exacte affichée à l'écran.
    const local = draft.localFile;
    const update = (patch: Partial<DraftPayslip>) =>
      setDraft(d => (d?.key === draft.key && d.status === 'extracting' ? { ...d, ...patch } : d));
    const download = await withCspWatch(() => (local ? fileToBase64(local) : downloadFileAsBase64(draft.fileId)));
    if (download.error instanceof FileTooLargeError) {
      update({ status: 'error', error: TOO_LARGE });
      return;
    }
    if (download.error !== undefined) {
      console.error('Lecture fiche de paie échouée', download.error);
      const error = local ? 'La lecture du fichier a échoué.' : 'Le téléchargement du fichier depuis Drive a échoué.';
      update({
        status: 'reviewing',
        error,
        errorDetail: describeError(download.error, download.blocked),
        retryable: true,
      });
      return;
    }
    const analysis = await withCspWatch(() =>
      extractPayslipData(geminiApiKey, download.result as string, draft.mimeType),
    );
    if (analysis.error !== undefined) {
      console.error('Analyse Gemini échouée', analysis.error);
      const code = analysis.error instanceof GeminiError ? analysis.error.code : undefined;
      const keyError = describeKeyError(analysis.error);
      const error =
        code === 'OVERLOADED'
          ? "Gemini n'a pas répondu à temps ou est très sollicité en ce moment (plusieurs modèles essayés automatiquement). Réessayez dans quelques minutes, ou saisissez les montants à la main."
          : (keyError ?? "L'extraction automatique a échoué. Vous pouvez saisir les montants manuellement ci-dessous.");
      update({
        status: 'reviewing',
        error,
        errorDetail: describeError(analysis.error, analysis.blocked),
        retryable: !keyError,
        keyProblem: !!keyError,
      });
      return;
    }
    // Mois lu, déjà ramené à AAAA-MM (sanitizePayslip) ; non lu : celui proposé par l'appelant.
    const read = analysis.result!;
    update({ status: 'reviewing', read: true, fields: { ...read, period: read.period ?? defaultPeriod } });
  };

  const patchDraftField = (field: 'employer' | 'period', value: string) => {
    setDraft(d => d && { ...d, touched: true, fields: { ...d.fields, [field]: value } });
  };
  const normalizeDraftPeriod = () => {
    setDraft(d => {
      if (!d) return d;
      const norm = normalizePayslipPeriod(d.fields.period);
      return isValidPayslipPeriod(norm) && norm !== d.fields.period
        ? { ...d, fields: { ...d.fields, period: norm } }
        : d;
    });
  };
  // parseFrenchNumber : parseFloat stockerait NaN dans le record (propagé jusqu'à « NaN € »
  // dans le Pilotage) et perdrait les virgules décimales. Champ vidé : montant retiré.
  const patchAmount = (field: AmountField, value: string) => {
    const raw = value.trim();
    const parsed = raw === '' ? undefined : parseFrenchNumber(raw);
    if (parsed === null) {
      setBadFields(b => ({ ...b, [field]: true }));
      return;
    }
    setBadFields(b => ({ ...b, [field]: false }));
    // Le champ est relu aussi à sa sortie : la même valeur n'est pas une correction.
    setDraft(d =>
      !d || d.fields[field] === parsed ? d : { ...d, touched: true, fields: { ...d.fields, [field]: parsed } },
    );
  };
  const closeDraft = () => {
    setDraft(null);
    setBadFields({});
  };
  /** Abandonner l'import perdrait une lecture payée en quota ou une saisie. */
  const hasWork =
    draft?.status === 'extracting' ||
    (draft?.status === 'reviewing' && (!!draft.read || !!draft.touched || Object.values(badFields).some(Boolean)));
  const toReviewing = () => setDraft(d => d && { ...d, status: 'reviewing' });

  const rawPeriod = (draft?.fields.period ?? '').trim();
  const normalizedPeriod = normalizePayslipPeriod(rawPeriod);
  const periodValid = isValidPayslipPeriod(normalizedPeriod);
  const periodError =
    !draft || draft.status !== 'reviewing'
      ? null
      : !rawPeriod
        ? 'Indiquez le mois de la paie (exemple : 2026-08).'
        : !periodValid
          ? 'Mois non reconnu : écrivez AAAA-MM (exemple : 2026-08).'
          : null;
  const badAmountKeys = AMOUNT_FIELDS.map(f => f.key).filter(k => !!badFields[k]);
  const blockingReason =
    !draft || draft.status !== 'reviewing'
      ? null
      : (periodError ??
        (badAmountKeys.length > 0
          ? `Corrigez ${badAmountKeys.length > 1 ? 'les montants en erreur' : 'le montant en erreur'} avant d'enregistrer (${AMOUNT_FIELDS.filter(
              f => badFields[f.key],
            )
              .map(f => f.label)
              .join(', ')}).`
          : null));
  const canSave = blockingReason === null;

  // Doublon de période : la fiche rectificative (ou la même fiche importée deux fois)
  // remplace l'ancienne ; un deuxième employeur ou un rappel de salaire s'ajoute. Le choix
  // est demandé à l'enregistrement : sans lui, la déclaration (1AJ, 8HV) et le revenu estimé
  // pour le LEP compteraient le mois deux fois (lib/payslipChecks, countedPayslips).
  const samePeriod = useMemo(
    () => (periodValid ? payslips.filter(p => p.id !== editingId && p.extracted.period === normalizedPeriod) : []),
    [payslips, periodValid, normalizedPeriod, editingId],
  );
  // Montants qui ne se recoupent pas (net avant impôt − impôt ≠ net payé…) : avertissement,
  // l'enregistrement reste possible.
  const reviewFields = draft?.status === 'reviewing' ? draft.fields : null;
  const warnings = useMemo(() => (reviewFields ? payslipConsistency(reviewFields) : []), [reviewFields]);
  const suspect = new Set(warnings.flatMap(w => w.fields));

  const saveDraft = (mode: PayslipSaveMode): boolean => {
    if (!draft || !canSave) return false;
    // Fiche corrigée : la même (identifiant, jour d'ajout, « s'ajoute au mois »), avec ses champs relus.
    const original = editingId ? payslips.find(p => p.id === editingId) : undefined;
    const addsToPeriod = mode === 'add' || (mode === 'new' && !!original?.addsToPeriod);
    const record: PayslipRecord = {
      id: original?.id ?? crypto.randomUUID(),
      fileId: draft.fileId,
      fileName: draft.fileName,
      addedAt: original?.addedAt ?? clockDate().toISOString(),
      extracted: { ...draft.fields, period: normalizedPeriod },
      reviewed: true, // l'utilisateur vient de relire/valider l'écran de relecture
      ...(addsToPeriod ? { addsToPeriod: true } : {}),
    };
    const replaced = new Set<string>(mode === 'replace' ? samePeriod.map(p => p.id) : []);
    onSave(record, replaced);
    closeDraft();
    return true;
  };

  return {
    draft,
    editingId,
    pickerBusy,
    badFields,
    normalizedPeriod,
    periodValid,
    periodError,
    blockingReason,
    canSave,
    samePeriod,
    warnings,
    suspect,
    openFile,
    handlePick,
    onDeviceFile,
    startManual,
    editExisting,
    handleExtract,
    patchDraftField,
    normalizeDraftPeriod,
    patchAmount,
    closeDraft,
    hasWork,
    toReviewing,
    saveDraft,
    hasGemini: !!geminiApiKey,
    hasPicker: !!pickerApiKey,
  };
};

export type PayslipImport = ReturnType<typeof usePayslipImport>;
