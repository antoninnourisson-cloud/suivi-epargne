// « Partager vers Pécule » : un fichier partagé depuis une autre app (Gmail, Drive, Fichiers…)
// a été reçu par le service worker (public/share-sw.js). Affiché seulement une fois l'app
// déverrouillée et les données chargées : le fichier est pris (et effacé de l'appareil), puis
// l'utilisateur choisit ce que c'est. Rien n'est envoyé à Gemini avant ce choix ; sans clé
// Gemini, le fichier est abandonné.
import { clockMs } from '../../lib/clock';
import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, FileText, Landmark, ReceiptText, Repeat, Smartphone, X } from 'lucide-react';
import type { StatementImportItem } from '../../lib/commands';
import type { ScreenData } from '../../app/screenData';
import { Modal } from '../Modal';
import { useCloseGuard } from '../useCloseGuard';
import { Button, IconButton, SheetHeader, Notice } from '../ui';
import { CaptureReader } from '../capture/CaptureReader';
import { StatementImport, type StatementImportProps } from '../StatementImport';
import { TaxNoticePanel } from '../TaxNoticePanel';
import { withTaxNoticeBalance } from '../../lib/taxNoticeBalance';
import { isDemoSession, isLocalStatementFile } from '../../services/statementReader';
import { readBalances } from '../../services/captureReader';
import type { StatementData } from '../../lib/statementImport';
import { discardSharedFile, parseShareMarker, takeSharedFile, type ShareMarker } from '../../services/sharedFile';
import { stripParam } from '../../app/useAppNavigation';
import { ignore } from '../../lib/ignore';
import { formatNumber, timeOf, dayAndTime } from '../../lib/format';

export interface ShareTargetHostProps {
  /** Valeur brute de `?partage=` laissée par le service worker. */
  marker: string;
  /** Données chargées : le fichier n'est pris qu'à ce moment-là. */
  ready: boolean;
  /** Document et clé Gemini ; l'avis d'imposition s'enregistre comme depuis les Paramètres. */
  data: Pick<ScreenData, 'doc' | 'geminiApiKey' | 'patchConfig' | 'setFiscalConfig'>;
  onImportStatement: (items: StatementImportItem[]) => string | null;
  /** « Ce que Pécule a remarqué », comme depuis Actualiser. */
  insights?: StatementImportProps['insights'];
  /** Capture des soldes lue : remplit Actualiser ; renvoie le message si rien n'est reconnu. */
  onBalances: (data: StatementData) => string | null;
  /** Facture : ouvre les abonnements avec ce fichier. */
  onBill: (file: File) => void;
  /** Fiche de paie : ouvre l'écran des fiches avec ce fichier comme import en cours. */
  onPayslip: (file: File) => void;
  /** Ouvre Paramètres, rubrique « Clés et services ». */
  onOpenKeys: () => void;
  /** Fin du partage (import fait, annulé, ou refusé). */
  onDone: () => void;
}

type Phase =
  | { kind: 'loading' }
  | { kind: 'choose'; file: File }
  | { kind: 'statement'; file: File }
  | { kind: 'tax'; file: File }
  | { kind: 'balances'; file: File }
  | { kind: 'no-key' }
  | { kind: 'missing' }
  | { kind: 'refused'; reason: Exclude<ShareMarker, 'received'> };

const REFUSED_TEXT: Record<Exclude<ShareMarker, 'received'>, string> = {
  type: "Pécule ne lit que les PDF, les images (PNG, JPEG, WebP) et les relevés OFX ou CSV. Le fichier partagé n'a pas été gardé.",
  size: "Ce fichier est trop lourd : 15 Mo au plus. Il n'a pas été gardé.",
  failed: "Le fichier partagé n'a pas pu être reçu. Partagez-le à nouveau.",
};

const CHOICES = [
  {
    key: 'payslip',
    icon: FileText,
    label: 'Fiche de paie',
    supporting: "L'IA en lit les montants, vous les vérifiez. Le fichier n'est pas copié sur votre Drive.",
  },
  {
    key: 'statement',
    icon: Landmark,
    label: 'Relevé bancaire',
    supporting: 'Nouveaux soldes et opérations, compte par compte, avant votre validation.',
  },
  {
    key: 'balances',
    icon: Smartphone,
    label: 'Soldes de mes comptes',
    supporting: "Une capture de l'app de la banque : Actualiser se remplit, vous relisez et validez.",
  },
  {
    key: 'bill',
    icon: Repeat,
    label: "Facture d'un abonnement",
    supporting: "Nom, montant et régularité : l'abonnement est prêt à valider.",
  },
  {
    key: 'tax',
    icon: ReceiptText,
    label: "Avis d'imposition",
    supporting: "Revenu fiscal de référence, pour l'éligibilité au LEP.",
  },
] as const;
type Choice = (typeof CHOICES)[number]['key'];

/** « 820 Ko », « 2,4 Mo » : taille du fichier reçu. */
export const describeFileSize = (bytes: number): string => {
  if (bytes < 1024) return `${bytes} octet${bytes > 1 ? 's' : ''}`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${formatNumber(bytes / (1024 * 1024), 1)} Mo`;
};

/** « reçu aujourd'hui à 14:32 », sinon avec la date (l'heure de réception est gardée par share-sw.js). */
export const describeReceivedAt = (at: number, now = clockMs()): string => {
  const d = new Date(at);
  return d.toDateString() === new Date(now).toDateString()
    ? `reçu aujourd'hui à ${timeOf(d)}`
    : `reçu le ${dayAndTime(d)}`;
};

export const ShareTargetHost: React.FC<ShareTargetHostProps> = props => {
  const { marker, ready, data, onDone } = props;
  const { geminiApiKey, doc } = data;
  const [phase, setPhase] = useState<Phase>({ kind: 'loading' });
  // Le fichier n'est pris qu'une fois, même si l'effet est rejoué (mode strict).
  const taken = useRef<Promise<File | null> | null>(null);
  const canRead = isDemoSession() || !!geminiApiKey;
  // Avis d'impôt : la lecture part dès l'ouverture, puis le panneau dit où il en est.
  const [noticePending, setNoticePending] = useState(true);
  const guard = useCloseGuard({
    dirty: phase.kind === 'choose' || (phase.kind === 'tax' && noticePending),
    onClose: onDone,
    title: phase.kind === 'tax' ? 'Abandonner cet avis ?' : 'Abandonner ce fichier ?',
    message:
      phase.kind === 'tax'
        ? "La lecture a déjà compté dans votre quota Gemini, et rien n'est encore enregistré."
        : "Il sera effacé sans être lu. Pour l'importer, il faudra le partager à nouveau.",
    cancelLabel: phase.kind === 'tax' ? "Revenir à l'avis" : 'Garder le fichier',
  });

  useEffect(() => {
    if (!ready) return;
    let alive = true;
    // L'adresse est nettoyée : un rechargement ne rejoue pas le partage.
    stripParam('partage');
    const parsed = parseShareMarker(marker) ?? 'failed';
    if (parsed !== 'received') {
      void discardSharedFile().catch(ignore("cache absent : il n'y a rien à jeter"));
      setPhase({ kind: 'refused', reason: parsed });
      return;
    }
    taken.current ??= takeSharedFile().catch(ignore('cache illisible : aucun fichier reçu', null));
    void taken.current.then(file => {
      if (!alive) return;
      if (!file) setPhase({ kind: 'missing' });
      // Relevé OFX ou CSV : forcément un relevé, lu sur l'appareil, même sans clé.
      else if (isLocalStatementFile(file)) setPhase({ kind: 'statement', file });
      // Sans clé, rien ne peut être lu : le fichier, déjà effacé de l'appareil, est abandonné.
      else if (!canRead) setPhase({ kind: 'no-key' });
      else setPhase({ kind: 'choose', file });
    });
    return () => {
      alive = false;
    };
  }, [ready, marker, canRead]);

  const choose = (file: File, choice: Choice) => {
    if (choice === 'payslip') {
      props.onPayslip(file);
      onDone();
    } else if (choice === 'bill') {
      props.onBill(file);
      onDone();
    } else setPhase({ kind: choice, file });
  };

  if (phase.kind === 'loading') return null;

  if (phase.kind === 'statement') {
    return (
      <StatementImport
        accounts={doc.accounts}
        geminiApiKey={geminiApiKey}
        initialFile={phase.file}
        onClose={onDone}
        onImport={props.onImportStatement}
        onOpenKeys={props.onOpenKeys}
        insights={props.insights}
      />
    );
  }

  if (phase.kind === 'balances') {
    return (
      <CaptureReader
        title="Soldes de mes comptes"
        file={phase.file}
        accept="image/*"
        geminiApiKey={geminiApiKey}
        read={readBalances}
        intro="Pécule lit les soldes affichés et remplit Actualiser. Rien n'est enregistré avant votre validation."
        privacy="Ce qui reste de l'image part chez Google Gemini avec votre clé. Coupez votre nom et votre IBAN s'ils sont visibles."
        onRead={d => {
          const problem = props.onBalances(d);
          if (!problem) onDone();
          return problem;
        }}
        onClose={onDone}
        onOpenKeys={props.onOpenKeys}
      />
    );
  }

  if (phase.kind === 'tax') {
    const rfrByYear = doc.config.rfrByYear || {};
    return (
      <>
        <Modal
          open
          onClose={guard.close}
          label="Avis d'imposition"
          variant="sheet"
          className="max-w-2xl p-4 sm:p-6"
          closeOnScrim={false}
        >
          <div className="flex justify-end -mt-2 -mr-1 sm:-mr-3">
            <IconButton icon={X} label="Fermer" onClick={guard.close} />
          </div>
          <TaxNoticePanel
            geminiApiKey={geminiApiKey}
            rfrByYear={rfrByYear}
            householdParts={doc.fiscalConfig.lepHouseholdParts}
            onSave={(y, v) => data.patchConfig({ rfrByYear: { ...rfrByYear, [String(y)]: v } })}
            balances={doc.config.taxNoticeBalances}
            onSaveBalance={(y, b) =>
              data.patchConfig({ taxNoticeBalances: withTaxNoticeBalance(doc.config.taxNoticeBalances, y, b) })
            }
            onSetParts={parts => data.setFiscalConfig(prev => ({ ...prev, lepHouseholdParts: parts }))}
            initialFile={phase.file}
            onPending={setNoticePending}
          />
          <div className="mt-4 flex justify-end">
            <Button variant="text" onClick={guard.close}>
              Fermer
            </Button>
          </div>
        </Modal>
        {guard.question}
      </>
    );
  }

  if (phase.kind === 'choose') {
    const { file } = phase;
    return (
      <>
        <Modal
          open
          closeOnScrim={false}
          onClose={guard.close}
          label="Que voulez-vous importer ?"
          variant="sheet"
          className="max-w-lg p-6"
        >
          <SheetHeader title="Que voulez-vous importer ?" className="mb-2" />
          {/* N'importe quel site peut envoyer un fichier sur `partager` : nom, taille et heure
            permettent de reconnaître (ou non) son propre partage avant toute lecture. */}
          <p className="mt-2 text-sm font-medium text-on-surface break-all">{file.name}</p>
          <p className="mt-0.5 text-sm text-on-surface-variant">
            {describeFileSize(file.size)} · {describeReceivedAt(file.lastModified)}
          </p>
          <Notice tone="attention" className="mt-3">
            Vous n'avez rien partagé ? Annulez : le fichier sera effacé sans être lu.
          </Notice>
          <p className="mt-3 text-xs text-on-surface-variant">
            {isDemoSession()
              ? "Mode démo : rien n'est envoyé."
              : "Le fichier reste sur cet appareil le temps de l'import. Il n'est envoyé à Google Gemini, avec votre clé, qu'après votre choix."}
          </p>
          <ul className="mt-4 space-y-2">
            {CHOICES.filter(c => c.key !== 'balances' || file.type.startsWith('image/')).map(c => (
              <li key={c.key}>
                <button
                  type="button"
                  onClick={() => choose(file, c.key)}
                  className="w-full min-h-16 flex items-start gap-4 rounded-2xl bg-surface-container-low hover:bg-on-surface/8 px-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-primary"
                >
                  <c.icon className="w-6 h-6 mt-0.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="min-w-0">
                    <span className="block text-base font-medium text-on-surface">{c.label}</span>
                    <span className="block text-sm text-on-surface-variant">{c.supporting}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <div className="mt-6 flex justify-end">
            <Button variant="text" onClick={onDone}>
              Annuler
            </Button>
          </div>
        </Modal>
        {guard.question}
      </>
    );
  }

  // Fichier refusé, introuvable, ou clé manquante : un message, et le fichier n'existe plus.
  const noKey = phase.kind === 'no-key';
  const text = noKey
    ? "Pour lire ce document, Pécule a besoin d'une clé Gemini. Ajoutez-la dans Paramètres, rubrique « Clés et services », puis partagez le fichier à nouveau. Le fichier reçu a été effacé."
    : phase.kind === 'missing'
      ? "Le fichier partagé n'est plus disponible : il est effacé dès sa lecture, et au bout de 10 minutes s'il n'a pas été ouvert. Partagez-le à nouveau."
      : REFUSED_TEXT[phase.reason];
  return (
    <Modal open onClose={onDone} label="Fichier non importé" variant="sheet" className="max-w-lg p-6">
      <SheetHeader
        title="Fichier non importé"
        subtitle={text}
        icon={noKey ? undefined : <AlertTriangle className="w-6 h-6 shrink-0 text-attention" aria-hidden="true" />}
      />
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {noKey && (
          <Button
            variant="tonal"
            onClick={() => {
              onDone();
              props.onOpenKeys();
            }}
          >
            Ouvrir « Clés et services »
          </Button>
        )}
        <Button variant={noKey ? 'text' : 'filled'} onClick={onDone}>
          Fermer
        </Button>
      </div>
    </Modal>
  );
};
