// Revenus fiscaux de référence (éligibilité au LEP) : importés depuis un avis d'imposition
// lu par Gemini, ou corrigés à la main. Rien n'est enregistré sans validation.
import { clockDate } from '../lib/clock';
import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Check, X, Upload } from 'lucide-react';
import { describeKeyError, extractTaxNotice, TaxNoticeData } from '../services/geminiService';
import { formatEUR, formatNumber } from '../lib/format';
import { taxBalanceSentence } from '../lib/taxNoticeBalance';
import type { TaxNoticeBalance } from '../types';
import { GeminiKeyLink } from './GeminiKeyLink';
import { Button, Card, Notice } from './ui';
import { Hint, useCardSummary, useInSettingsCard } from './settings/SettingsCard';
import { NumberField } from './settings/fields';
import { openSettingsSection } from './settings/sections';
import { FILE_MAX_BYTES } from '../lib/fileLimit';
import { fileToBase64 } from '../lib/readFile';
import { createKeptState, createState, useKeptState } from '../lib/keptState';
import { useUndoToast } from './Toast';
import { useCloseGuard } from './useCloseGuard';

/** Avis lu dans les Paramètres et pas encore enregistré : gardé quand on change d'écran. */
const settingsDraft = createKeptState<TaxNoticeData | null>(null);

interface Props {
  geminiApiKey: string;
  rfrByYear: Record<string, number>;
  householdParts?: number;
  onSave: (year: number, rfr: number) => void;
  /** `undefined` : aucune valeur, comme avant le premier avis. */
  onSetParts: (parts: number | undefined) => void;
  /** Soldes déjà enregistrés par année de revenus (facultatif : sans, le solde lu n'est pas gardé). */
  balances?: Record<string, TaxNoticeBalance>;
  /** Garde le solde lu sur l'avis (`undefined` : l'avis n'en donne pas, l'ancien est retiré). */
  onSaveBalance?: (year: number, balance: TaxNoticeBalance | undefined) => void;
  /** Avis déjà reçu (« Partager vers Pécule ») : lu dès l'ouverture. */
  initialFile?: File;
  /** Une lecture est en cours, ou lue et pas enregistrée : la feuille qui contient le panneau demande avant de fermer. */
  onPending?: (pending: boolean) => void;
}

export const TaxNoticePanel: React.FC<Props> = ({
  geminiApiKey,
  rfrByYear,
  householdParts,
  onSave,
  onSetParts,
  balances,
  onSaveBalance,
  initialFile,
  onPending,
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyProblem, setKeyProblem] = useState(false);
  const [kept] = useState(() => (initialFile ? createState<TaxNoticeData | null>(null) : settingsDraft));
  const draft = useKeptState(kept);
  const setDraft = kept.set;
  const undoToast = useUndoToast();
  // « Annuler » arrive plus tard : il compare et écrit avec les valeurs du moment.
  const latest = useRef({ rfrByYear, householdParts, balances, onSave, onSetParts, onSaveBalance });
  latest.current = { rfrByYear, householdParts, balances, onSave, onSetParts, onSaveBalance };
  const pending = busy || draft !== null;
  useEffect(() => onPending?.(pending), [pending, onPending]);
  const guard = useCloseGuard({
    dirty: true,
    onClose: () => setDraft(null),
    title: 'Abandonner cet avis ?',
    message: 'La lecture a déjà compté dans votre quota Gemini : il faudra la refaire pour retrouver ces valeurs.',
    cancelLabel: 'Continuer la relecture',
  });
  const fileRef = useRef<HTMLInputElement>(null);
  const embedded = useInSettingsCard();
  const thisYear = clockDate().getFullYear();
  const years = [thisYear - 1, thisYear - 2, thisYear - 3];

  const known = Object.entries(rfrByYear)
    .filter(([, v]) => v > 0)
    .sort(([a], [b]) => Number(b) - Number(a))[0];
  const lastBalance = Object.entries(balances ?? {}).sort(([a], [b]) => Number(b) - Number(a))[0];
  useCardSummary('rfr', known ? `RFR ${known[0]} : ${formatEUR(known[1], 0)}` : 'RFR estimé (aucun avis saisi)');

  const onFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void readFile(file);
  };
  // Avis partagé : lu une seule fois (le double montage du mode strict ne le relit pas).
  const initialRead = useRef(false);
  useEffect(() => {
    if (!initialFile || !geminiApiKey || initialRead.current) return;
    initialRead.current = true;
    void readFile(initialFile);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- une seule lecture, à l'ouverture
  }, [initialFile, geminiApiKey]);

  async function readFile(file: File) {
    if (file.size > FILE_MAX_BYTES) {
      setError('Fichier trop lourd (15 Mo au plus).');
      return;
    }
    setBusy(true);
    setError(null);
    setKeyProblem(false);
    setDraft(null);
    try {
      const data = await extractTaxNotice(geminiApiKey, await fileToBase64(file), file.type || 'application/pdf');
      if (!data.incomeYear || data.rfr === undefined)
        setError(
          "Gemini n'a pas trouvé l'année ou le revenu fiscal de référence : saisissez-les à la main ci-dessous.",
        );
      else setDraft(data);
    } catch (err) {
      const key = describeKeyError(err);
      setKeyProblem(key !== null);
      setError(
        key ?? (err instanceof Error ? `Lecture impossible : ${err.message.slice(0, 160)}` : 'Lecture impossible.'),
      );
    } finally {
      setBusy(false);
    }
  }

  const saveNotice = (year: number, rfr: number, data: TaxNoticeData) => {
    const before = { rfr: rfrByYear[String(year)] ?? 0, parts: householdParts, balance: balances?.[String(year)] };
    const newParts = data.parts && data.parts !== householdParts ? data.parts : undefined;
    onSave(year, rfr);
    if (newParts !== undefined) onSetParts(newParts);
    onSaveBalance?.(year, data.balance);
    setDraft(null);
    undoToast(`Avis sur les revenus ${year} enregistré`, () => {
      const now = latest.current;
      // Une valeur corrigée entre-temps est plus récente que l'avis : elle reste.
      if (now.rfrByYear[String(year)] === rfr) now.onSave(year, before.rfr);
      if (newParts !== undefined && now.householdParts === newParts) now.onSetParts(before.parts);
      now.onSaveBalance?.(year, before.balance);
    });
  };

  const body = (
    <>
      <Hint className="mb-4">
        Votre banque vérifie chaque année le revenu fiscal de référence (RFR) pour le LEP. Importez votre avis
        d'imposition : Gemini en relève le RFR, et Pécule vous prévient si vous risquez de perdre le livret, avec la
        date de fermeture probable.
      </Hint>

      <input
        ref={fileRef}
        type="file"
        accept="application/pdf,image/*"
        onChange={onFile}
        className="hidden"
        tabIndex={-1}
        aria-hidden="true"
      />
      <Button
        type="button"
        disabled={busy || !geminiApiKey}
        onClick={() => fileRef.current?.click()}
        aria-describedby={!geminiApiKey ? 'tax-notice-why' : undefined}
      >
        {busy ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : (
          <Upload className="w-4 h-4" aria-hidden="true" />
        )}
        {busy ? "Lecture de l'avis…" : "Importer un avis d'imposition"}
      </Button>
      {!geminiApiKey && (
        <p id="tax-notice-why" className="text-sm text-on-surface-variant mt-2 flex flex-wrap items-center gap-x-1">
          La lecture de l'avis demande une clé Gemini.
          {embedded && (
            <Button variant="text" className="-ml-3 sm:ml-0" onClick={() => openSettingsSection('keys')}>
              Ajouter la clé Gemini
            </Button>
          )}
        </p>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-error mt-2">
          {error}
        </p>
      )}
      {keyProblem && <GeminiKeyLink className="text-primary" />}

      {draft && draft.incomeYear && draft.rfr !== undefined && (
        <Notice
          tone="good"
          size="lg"
          icon={null}
          className="mt-4"
          title={
            <p>
              Revenus {draft.incomeYear} : RFR {formatEUR(draft.rfr, 0)}
              {draft.parts ? ` · ${formatNumber(draft.parts)} part${draft.parts > 1 ? 's' : ''}` : ''}
            </p>
          }
        >
          {draft.balance && <p>{taxBalanceSentence(draft.balance)}</p>}
          <p className="text-xs">Vérifiez ces valeurs sur votre avis avant d'enregistrer.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button type="button" onClick={() => saveNotice(draft.incomeYear!, draft.rfr!, draft)}>
              <Check className="w-4 h-4" aria-hidden="true" /> Enregistrer
            </Button>
            <Button type="button" variant="text" onClick={guard.close}>
              <X className="w-4 h-4" aria-hidden="true" /> Annuler
            </Button>
          </div>
        </Notice>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 mt-5">
        {years.map(y => (
          <NumberField
            key={y}
            label={`Revenu fiscal de référence ${y}`}
            value={rfrByYear[String(y)] ?? 0}
            onChange={v => onSave(y, v)}
            min={0}
            suffix="€"
          />
        ))}
      </div>
      {lastBalance && (
        <p className="text-sm text-on-surface mt-3" data-tax-balance>
          Revenus {lastBalance[0]} · {taxBalanceSentence(lastBalance[1])}
        </p>
      )}
      {guard.question}
      <Hint className="mt-2">Vide (0) = estimé d'après vos fiches de paie ou votre salaire.</Hint>
    </>
  );

  return embedded ? body : <Card title="Avis d'imposition (LEP)">{body}</Card>;
};
