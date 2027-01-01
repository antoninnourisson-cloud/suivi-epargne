// ================================================
// FILE: src/components/Settings.tsx
// Écran Paramètres : une liste courte de cartes repliables, regroupées par thème. Chaque
// carte résume son état sur une ligne ; les cartes ouvertes sont mémorisées sur cet
// appareil, et un lien peut en ouvrir une (voir settings/sections).
// ================================================
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { FiscalConfig, PayslipRecord, WorkBenefits } from '../types';
import {
  Download,
  Upload,
  Database,
  KeyRound,
  Fingerprint,
  Building2,
  Scale,
  FileSearch,
  Radar,
  Sprout,
  Bell,
  Smartphone,
  Info,
  Save,
  Palette,
  HardDrive,
  LogOut,
} from 'lucide-react';
import { prefersReducedMotion } from '../lib/reducedMotion';
import { DisplaySection, displaySummary } from './settings/DisplaySection';
import { useTheme } from '../hooks/useTheme';
import { useDiscreetMode } from '../hooks/useDiscreetMode';
import { useSaveFeedback } from '../hooks/useSaveFeedback';
import { NotificationSettings } from './NotificationSettings';
import { useToast } from './Toast';
import { GeminiKeyLink } from './GeminiKeyLink';
import { Term } from './glossary/Term';
import { GeminiModelField } from './SettingsPanels';
import { isBackendEnabled } from '../services/backendService';
import { LATEST_VERSION } from '../changelog';
import { IMPORT_MAX_BYTES, IMPORT_TOO_LARGE_MESSAGE } from '../lib/schema';
import { Button, Notice, PageHeader, TextField } from './ui';
import { SettingsCard, Hint } from './settings/SettingsCard';
import { BenefitsFields, FiscalFields, benefitsSummary, fiscalSummary } from './settings/SalarySections';
import { LockSection } from './settings/LockSection';
import { AboutSection } from './settings/AboutSection';
import { DeviceSection } from './settings/DeviceSection';
import {
  OPEN_SECTION_EVENT,
  clearRequestedSection,
  isSettingsSection,
  peekRequestedSection,
  readOpenSections,
  sectionAnchor,
  writeOpenSections,
  type SettingsSection,
} from './settings/sections';

const SAVE_TEXT = {
  idle: 'Enregistrement automatique',
  pending: 'Enregistrement…',
  saved: 'Enregistré sur Drive',
  key: 'Clé gardée sur cet appareil',
};

interface SettingsProps {
  payslips?: PayslipRecord[];
  config: FiscalConfig;
  workBenefits: WorkBenefits;
  geminiApiKey: string;
  pickerApiKey: string;
  /** Modifications appliquées à l'état le plus récent (seuls les champs touchés changent). */
  onUpdateFiscal: (update: (prev: FiscalConfig) => FiscalConfig) => void;
  onUpdateBenefits: (update: (prev: WorkBenefits) => WorkBenefits) => void;
  onSaveGeminiKey: (key: string) => void;
  onSavePickerKey: (key: string) => void;
  onExport: () => void;
  /** `undoId` : version mise de côté juste avant l'import (« Annuler » la remet, via `onUndoImport`). */
  onImport: (file: File) => Promise<{ ok: boolean; undoId?: string; error?: string; unreadable?: string[] }>;
  onUndoImport?: (undoId: string) => Promise<boolean>;
  // Panneaux composés par App (sauvegardes Drive, veille fiscale, appareils et confidentialité).
  backupSlot?: React.ReactNode;
  fiscalWatchSlot?: React.ReactNode;
  securitySlot?: React.ReactNode;
  taxNoticeSlot?: React.ReactNode;
  motivationSlot?: React.ReactNode;
  notificationPrefs?: Record<string, boolean>;
  onChangeNotificationPrefs?: (p: Record<string, boolean>) => void;
  /** Capital des parents encore présent : faux en mode solo (type de notification masqué). */
  hasParental?: boolean;
  paydayDay?: number;
  onOpenPayday?: () => void;
  /** « Se déconnecter » (confirmation par App) : sa place sur mobile, hors de l'en-tête. */
  onRequestLogout?: () => void;
  /** « Revoir le parcours guidé » ; absent : aucun compte à montrer. */
  onReplayTour?: () => void;
}

type Edit<T> = (prev: T) => T;
/** Entrées illisibles d'un import nommées dans le message ; au-delà, leur nombre. */
const IMPORT_NAMED = 5;
const applyEdits = <T,>(base: T, edits: Edit<T>[]): T => edits.reduce((acc, edit) => edit(acc), base);

export const Settings: React.FC<SettingsProps> = ({
  payslips = [],
  config,
  workBenefits,
  geminiApiKey,
  pickerApiKey,
  onUpdateFiscal,
  onUpdateBenefits,
  onSaveGeminiKey,
  onSavePickerKey,
  onExport,
  onImport,
  onUndoImport,
  paydayDay,
  onOpenPayday,
  backupSlot,
  fiscalWatchSlot,
  securitySlot,
  taxNoticeSlot,
  motivationSlot,
  notificationPrefs,
  onChangeNotificationPrefs,
  hasParental,
  onRequestLogout,
  onReplayTour,
}) => {
  const toast = useToast();
  const { preference: themePreference } = useTheme();
  const { discreet } = useDiscreetMode();
  const [importMsg, setImportMsg] = useState<string | null>(null);
  // L'import écrase TOUT (comptes, mouvements, fiches de paie, réglages) puis
  // resynchronise sur Drive : il faut une confirmation explicite, la boîte de sélection de
  // fichier de l'OS n'en est pas une. On garde le fichier en attente le temps de l'accord.
  const [pendingImport, setPendingImport] = useState<File | null>(null);

  const handleImportFile = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // permet de resélectionner le même fichier après une annulation
    if (!file) return;
    // Refus avant même la confirmation : le fichier n'est pas lu.
    if (file.size > IMPORT_MAX_BYTES) {
      setPendingImport(null);
      setImportMsg(IMPORT_TOO_LARGE_MESSAGE);
      return;
    }
    setImportMsg(null);
    setPendingImport(file);
  };

  const confirmImport = async () => {
    if (!pendingImport) return;
    const file = pendingImport;
    setPendingImport(null);
    const { ok, undoId, error, unreadable = [] } = await onImport(file);
    // Entrées reprises sans leur date ou leur montant illisible : nommées, pour être corrigées dans leur écran.
    const toFix =
      unreadable.length > 0
        ? ` À corriger dans vos données : ${unreadable.slice(0, IMPORT_NAMED).join(' ; ')}${unreadable.length > IMPORT_NAMED ? ` ; et ${unreadable.length - IMPORT_NAMED} de plus` : ''}.`
        : '';
    // Les données remplacées ont été mises de côté : « Annuler » les remet tout de suite.
    if (ok && undoId && onUndoImport && toast) {
      setImportMsg(toFix ? `Données importées.${toFix}` : null);
      toast({
        message: 'Données importées (sauvegarde en cours)',
        kind: 'success',
        action: {
          label: 'Annuler',
          onClick: () => {
            void onUndoImport(undoId).then(done =>
              toast(
                done
                  ? { message: "Import annulé : vos données d'avant sont revenues", kind: 'success' }
                  : { message: 'Annulation impossible : voyez « Versions mises de côté ».', kind: 'error' },
              ),
            );
          },
        },
      });
      return;
    }
    setImportMsg(
      ok
        ? `Données importées (sauvegarde en cours).${toFix}`
        : (error ?? "Fichier invalide : aucune donnée n'a été remplacée."),
    );
  };

  // Brouillon = données actuelles + modifications pas encore enregistrées. Ce ne sont PAS
  // des copies figées : ce qui change ailleurs pendant la saisie (veille fiscale « Appliquer »,
  // avis d'imposition, import, restauration) s'affiche aussitôt et n'est jamais défait, car
  // seules les modifications champ par champ sont rejouées sur l'état le plus récent.
  const [fiscalEdits, setFiscalEdits] = useState<Edit<FiscalConfig>[]>([]);
  const [benefitEdits, setBenefitEdits] = useState<Edit<WorkBenefits>[]>([]);
  const [geminiDraft, setGeminiDraft] = useState<string | null>(null);
  const [pickerDraft, setPickerDraft] = useState<string | null>(null);
  const localFiscal = useMemo(() => applyEdits(config, fiscalEdits), [config, fiscalEdits]);
  const localBenefits = useMemo(() => applyEdits(workBenefits, benefitEdits), [workBenefits, benefitEdits]);
  const localGeminiKey = geminiDraft ?? (geminiApiKey || '');
  const localPickerKey = pickerDraft ?? (pickerApiKey || '');
  const left = useRef(false);
  // « Annuler » d'un message touché après avoir quitté l'écran : plus de brouillon, enregistré tout de suite.
  const editFiscal = useCallback((edit: Edit<FiscalConfig>) => {
    if (left.current) saversRef.current.onUpdateFiscal(edit);
    else setFiscalEdits(prev => [...prev, edit]);
  }, []);
  const editBenefits = useCallback((edit: Edit<WorkBenefits>) => setBenefitEdits(prev => [...prev, edit]), []);

  // Enregistrement automatique, comme partout ailleurs dans l'app (plus de bouton « Tout
  // enregistrer » à ne pas oublier), 700 ms après la dernière frappe. Les cartes repliées
  // gardent leurs champs montés : un brouillon n'est jamais perdu en refermant une carte,
  // ni en quittant l'écran avant la fin du délai.
  const { status: saveStatus, markPending } = useSaveFeedback();
  const markPendingRef = useRef(markPending);
  markPendingRef.current = markPending;
  /** La clé Gemini ne part pas sur Drive : gardée ici, elle se dit ici. */
  const [keyKept, setKeyKept] = useState(false);
  const pending = { fiscalEdits, benefitEdits, geminiDraft, pickerDraft };
  const pendingRef = useRef(pending);
  pendingRef.current = pending;
  const saversRef = useRef({ onUpdateFiscal, onUpdateBenefits, onSaveGeminiKey, onSavePickerKey });
  saversRef.current = { onUpdateFiscal, onUpdateBenefits, onSaveGeminiKey, onSavePickerKey };
  const flush = useCallback(() => {
    const p = pendingRef.current;
    const save = saversRef.current;
    if (p.fiscalEdits.length === 0 && p.benefitEdits.length === 0 && p.geminiDraft === null && p.pickerDraft === null)
      return;
    pendingRef.current = { fiscalEdits: [], benefitEdits: [], geminiDraft: null, pickerDraft: null };
    if (p.fiscalEdits.length > 0) save.onUpdateFiscal(prev => applyEdits(prev, p.fiscalEdits));
    if (p.benefitEdits.length > 0) save.onUpdateBenefits(prev => applyEdits(prev, p.benefitEdits));
    // « Enregistré » attend l'écriture sur Drive (AUDIT-UX-24).
    const toDrive = p.fiscalEdits.length > 0 || p.benefitEdits.length > 0 || p.pickerDraft !== null;
    if (toDrive) markPendingRef.current();
    setKeyKept(!toDrive);
    if (p.geminiDraft !== null) save.onSaveGeminiKey(p.geminiDraft.trim());
    if (p.pickerDraft !== null) save.onSavePickerKey(p.pickerDraft.trim());
    setFiscalEdits([]);
    setBenefitEdits([]);
    setGeminiDraft(null);
    setPickerDraft(null);
  }, []);
  const hasPending = fiscalEdits.length > 0 || benefitEdits.length > 0 || geminiDraft !== null || pickerDraft !== null;
  useEffect(() => {
    if (!hasPending) return;
    const t = setTimeout(flush, 700);
    return () => clearTimeout(t);
  }, [hasPending, fiscalEdits, benefitEdits, geminiDraft, pickerDraft, flush]);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      flush();
    };
  }, [flush]);

  // --- Cartes ouvertes (mémorisées sur cet appareil) et liens vers une carte ---
  const [openIds, setOpenIds] = useState<SettingsSection[]>(readOpenSections);
  const setOpen = useCallback((id: SettingsSection, open: boolean) => {
    setOpenIds(prev => {
      if (prev.includes(id) === open) return prev;
      const next = open ? [...prev, id] : prev.filter(x => x !== id);
      writeOpenSections(next);
      return next;
    });
  }, []);
  const isOpen = (id: SettingsSection) => openIds.includes(id);
  const toggle = (id: SettingsSection) => setOpen(id, !isOpen(id));

  // Ouvre la carte demandée, puis l'amène à l'écran et y place le focus. Le délai laisse
  // App remonter en haut de l'écran et poser le focus sur le titre (changement d'écran).
  const revealTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const reveal = useCallback(
    (id: SettingsSection) => {
      setOpen(id, true);
      clearTimeout(revealTimer.current);
      revealTimer.current = setTimeout(() => {
        clearRequestedSection();
        const el = document.getElementById(sectionAnchor(id));
        if (!el) return;
        el.scrollIntoView({ block: 'start', behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
        el.querySelector<HTMLButtonElement>('button[aria-expanded]')?.focus({ preventScroll: true });
      }, 300);
    },
    [setOpen],
  );
  useEffect(() => {
    const requested = peekRequestedSection();
    if (requested) reveal(requested);
    const onRequest = (e: Event) => {
      const id = (e as CustomEvent<unknown>).detail;
      if (isSettingsSection(id)) reveal(id);
    };
    window.addEventListener(OPEN_SECTION_EVENT, onRequest);
    return () => {
      window.removeEventListener(OPEN_SECTION_EVENT, onRequest);
      clearTimeout(revealTimer.current);
    };
  }, [reveal]);

  const backend = isBackendEnabled();
  const keysSummary = [
    localGeminiKey.trim() ? 'Gemini configurée' : 'Pas de clé Gemini',
    localPickerKey.trim() ? 'Picker configurée' : 'pas de clé Picker',
  ].join(' · ');

  const card = (
    id: SettingsSection,
    title: string,
    icon: React.ComponentType<{ className?: string }>,
    children: React.ReactNode,
    summary?: string,
  ) => (
    <SettingsCard
      key={id}
      id={id}
      title={title}
      icon={icon}
      summary={summary}
      open={isOpen(id)}
      onToggle={() => toggle(id)}
    >
      {children}
    </SettingsCard>
  );

  const group = (title: string, cards: React.ReactNode[]) => (
    <div className="space-y-3">
      <h3 className="px-1 text-sm font-medium text-on-surface-variant">{title}</h3>
      {cards}
    </div>
  );

  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Paramètres"
        subtitle="Touchez une carte pour l'ouvrir."
        actions={
          <p role="status" className="text-sm text-on-surface-variant flex items-center gap-1.5">
            <Save className="w-4 h-4" aria-hidden="true" />{' '}
            {SAVE_TEXT[saveStatus === 'idle' && keyKept ? 'key' : saveStatus]}
          </p>
        }
      />

      <div className="space-y-8">
        {group('Salaire et impôts', [
          card(
            'benefits',
            'Avantages salariaux',
            Building2,
            <BenefitsFields
              payslips={payslips}
              benefits={localBenefits}
              setBenefits={editBenefits}
              fiscal={localFiscal}
            />,
            benefitsSummary(localBenefits),
          ),
          card(
            'fiscal',
            'Fiscalité et barème',
            Scale,
            <FiscalFields fiscal={localFiscal} setFiscal={editFiscal} />,
            fiscalSummary(localFiscal),
          ),
          taxNoticeSlot && card('tax-notice', "Avis d'imposition (LEP)", FileSearch, taxNoticeSlot),
          fiscalWatchSlot && card('fiscal-watch', 'Veille fiscale', Radar, fiscalWatchSlot),
        ])}

        {group('Affichage et rappels', [
          card('display', 'Affichage', Palette, <DisplaySection />, displaySummary(themePreference, discreet)),
          motivationSlot && card('motivation', 'Motivation', Sprout, motivationSlot),
          backend &&
            card(
              'notifications',
              'Notifications',
              Bell,
              <NotificationSettings
                paydayDay={paydayDay}
                onOpenPayday={onOpenPayday}
                prefs={notificationPrefs}
                onChangePrefs={onChangeNotificationPrefs}
                hasParental={hasParental}
              />,
            ),
        ])}

        {group('Compte et sécurité', [
          card('lock', "Verrou de l'appareil", Fingerprint, <LockSection />),
          securitySlot && card('account', 'Compte et appareils', Smartphone, securitySlot),
          onRequestLogout && (
            <div key="logout" className="px-1 pt-1">
              <Button
                variant="outlined"
                className="text-error! border-error/40! enabled:hover:bg-error/8!"
                onClick={onRequestLogout}
              >
                <LogOut className="w-4 h-4" aria-hidden="true" /> Se déconnecter
              </Button>
              <p className="mt-2 px-1 text-xs text-on-surface-variant">
                Vos données restent sur votre Drive ; il faudra vous reconnecter avec Google. La clé Gemini de cet
                appareil est effacée.
              </p>
            </div>
          ),
        ])}

        {group('Données et application', [
          card(
            'data',
            'Sauvegardes et données',
            Database,
            <div>
              <Hint>
                Exporter copie toutes vos données dans un fichier, sans votre clé Gemini. Importer remplace vos données
                actuelles par celles d'un fichier.
              </Hint>
              <div className="mt-3 flex flex-wrap gap-2 items-center">
                <Button variant="tonal" onClick={onExport}>
                  <Download className="w-4 h-4" aria-hidden="true" /> Exporter mes données
                </Button>
                <label className="touch-target h-10 px-6 rounded-full text-sm font-medium inline-flex items-center gap-2 border border-outline text-primary hover:bg-primary/8 cursor-pointer has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2">
                  <Upload className="w-4 h-4" aria-hidden="true" /> Importer un fichier
                  <input type="file" accept="application/json" onChange={handleImportFile} className="sr-only" />
                </label>
              </div>
              {importMsg && (
                <p role="status" className="mt-2 text-sm text-on-surface-variant">
                  {importMsg}
                </p>
              )}

              {pendingImport && (
                <Notice
                  tone="error"
                  size="lg"
                  className="mt-4"
                  title="Remplacer toutes vos données ?"
                  action={
                    <>
                      <Button variant="danger" onClick={confirmImport}>
                        Remplacer mes données
                      </Button>
                      <Button variant="text" onClick={() => setPendingImport(null)}>
                        Annuler
                      </Button>
                    </>
                  }
                >
                  <p>
                    « {pendingImport.name} » va écraser <strong className="font-medium">l'intégralité</strong> de vos
                    comptes, mouvements, fiches de paie et réglages actuels, puis être synchronisé sur Drive. Vos
                    données actuelles sont d'abord mises de côté sur cet appareil si la place le permet : vous pourrez
                    annuler juste après. En cas de doute, faites d'abord un export.
                  </p>
                </Notice>
              )}
              {backupSlot}
            </div>,
          ),
          card(
            'keys',
            'Clés et services',
            KeyRound,
            <div className="space-y-5">
              <Hint>
                <Term id="gemini">Gemini</Term> lit vos documents avec votre clé ; la{' '}
                <Term id="cle-picker">clé Picker</Term> sert à choisir un fichier de votre Drive.
              </Hint>
              <TextField
                id="gemini-key"
                label="Clé API Gemini (cet appareil)"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={localGeminiKey}
                onChange={e => setGeminiDraft(e.target.value)}
                placeholder="AIza..."
                supporting="Créée sur Google AI Studio ; limitez-la à l'API « Generative Language »."
              />
              <GeminiKeyLink className="px-1 text-primary" />
              <GeminiModelField />
              <TextField
                id="picker-key"
                label="Clé API Google Picker"
                type="password"
                autoComplete="off"
                spellCheck={false}
                value={localPickerKey}
                onChange={e => setPickerDraft(e.target.value)}
                placeholder="AIza..."
                supporting="Créée dans Google Cloud Console ; limitez-la à l'API Picker."
              />
              <Notice>
                La clé Gemini reste sur cet appareil et s'efface à la déconnexion : ressaisissez-la sur chaque appareil.
                La clé Picker, elle, suit votre fichier Drive.
              </Notice>
            </div>,
            keysSummary,
          ),
          card('device', 'Appareil', HardDrive, <DeviceSection />),
          card('about', 'À propos', Info, <AboutSection onReplayTour={onReplayTour} />, `Version ${LATEST_VERSION}`),
        ])}
      </div>
    </div>
  );
};
