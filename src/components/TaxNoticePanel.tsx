// Revenus fiscaux de référence (éligibilité au LEP) : importés depuis un avis d'imposition
// lu par Gemini, ou corrigés à la main. Rien n'est enregistré sans validation.
import { clockDate } from '../lib/clock';
import React, { useEffect, useRef, useState } from 'react';
import { FileSearch, Loader2, Check, X, Upload } from 'lucide-react';
import { describeKeyError, extractTaxNotice, TaxNoticeData } from '../services/geminiService';
import { formatEUR, formatNumber } from '../lib/format';
import { taxBalanceSentence } from '../lib/taxNoticeBalance';
import type { TaxNoticeBalance } from '../types';
import { GeminiKeyLink } from './GeminiKeyLink';
import { Button, Card } from './ui';
import { Hint, useCardSummary, useInSettingsCard } from './settings/SettingsCard';
import { NumberField } from './settings/fields';
import { openSettingsSection } from './settings/sections';
import { FILE_MAX_BYTES } from '../lib/fileLimit';
import { fileToBase64 } from '../lib/readFile';

interface Props {
  geminiApiKey: string;
  rfrByYear: Record<string, number>;
  householdParts?: number;
  onSave: (year: number, rfr: number) => void;
  onSetParts: (parts: number) => void;
  /** Soldes déjà enregistrés par année de revenus (facultatif : sans, le solde lu n'est pas gardé). */
  balances?: Record<string, TaxNoticeBalance>;
  /** Garde le solde lu sur l'avis (`undefined` : l'avis n'en donne pas, l'ancien est retiré). */
  onSaveBalance?: (year: number, balance: TaxNoticeBalance | undefined) => void;
  /** Avis déjà reçu (« Partager vers Pécule ») : lu dès l'ouverture. */
  initialFile?: File;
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
}) => {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [keyProblem, setKeyProblem] = useState(false);
  const [draft, setDraft] = useState<TaxNoticeData | null>(null);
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
        <div className="mt-4 p-4 rounded-xl bg-secondary-container text-on-secondary-container">
          <p className="text-sm font-medium">
            Revenus {draft.incomeYear} : RFR {formatEUR(draft.rfr, 0)}
            {draft.parts ? ` · ${formatNumber(draft.parts)} part${draft.parts > 1 ? 's' : ''}` : ''}
          </p>
          {draft.balance && <p className="text-sm mt-1">{taxBalanceSentence(draft.balance)}</p>}
          <p className="text-xs mt-1">Vérifiez ces valeurs sur votre avis avant d'enregistrer.</p>
          <div className="flex flex-wrap gap-2 mt-3">
            <Button
              type="button"
              onClick={() => {
                onSave(draft.incomeYear!, draft.rfr!);
                if (draft.parts && draft.parts !== householdParts) onSetParts(draft.parts);
                onSaveBalance?.(draft.incomeYear!, draft.balance);
                setDraft(null);
              }}
            >
              <Check className="w-4 h-4" aria-hidden="true" /> Enregistrer
            </Button>
            <Button type="button" variant="text" onClick={() => setDraft(null)}>
              <X className="w-4 h-4" aria-hidden="true" /> Annuler
            </Button>
          </div>
        </div>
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
      <Hint className="mt-2">Vide (0) = estimé d'après vos fiches de paie ou votre salaire.</Hint>
    </>
  );

  return embedded ? (
    body
  ) : (
    <Card title="Avis d'imposition (LEP)" icon={FileSearch}>
      {body}
    </Card>
  );
};
