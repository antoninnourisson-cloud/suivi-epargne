// Fichier Pécule inutilisable sur Drive : introuvable (corbeille, accès retiré), illisible (contenu abîmé),
// ou remplacé par un fichier vide. Rien n'est créé ni écrasé tant que vous n'avez pas choisi : restaurer la
// copie de cet appareil, revenir à une copie mensuelle Drive, ou repartir de zéro (après confirmation). La
// fenêtre ne se ferme pas toute seule : il faut choisir, ou réessayer (fichier sorti de la corbeille…).
import React, { useId, useState } from 'react';
import { ArchiveRestore, RefreshCw, Smartphone } from 'lucide-react';
import { Modal } from '../Modal';
import { Button, SheetHeader, Notice } from '../ui';
import { CardSubheading, Hint } from '../settings/SettingsCard';
import { useLoaded } from '../../hooks/useLoaded';
import { MonthlyCopies } from './MonthlyCopies';
import type { DriveBackup } from '../../services/googleDriveService';
import type { FileProblem, FindOutcome, MissingFileInfo, MissingFileOutcome } from '../../hooks/portfolio/missingFile';
import { dayAndTime } from '../../lib/format';

const when = (iso: string) => dayAndTime(iso);

interface ProblemTexts {
  title: string;
  explain: string;
  retry: string;
  retryHint?: string;
  stillThere: string;
  zero: string;
  zeroYes: string;
  zeroWarning: string;
  failed: string;
}
const TEXTS: Record<FileProblem, ProblemTexts> = {
  missing: {
    title: 'Votre fichier Pécule est introuvable sur Drive',
    explain:
      "Il a peut-être été mis à la corbeille, ou l'accès vous a été retiré. Rien n'a été créé ni effacé : choisissez ce qu'il faut faire.",
    retry: 'Chercher à nouveau le fichier',
    retryHint: "Si vous l'avez sorti de la corbeille de Drive, touchez « Chercher à nouveau ».",
    stillThere: 'Le fichier est toujours introuvable.',
    zero: 'Repartir de zéro',
    zeroYes: 'Oui, repartir de zéro',
    zeroWarning: 'Un nouveau fichier vide sera créé sur votre Drive.',
    failed:
      "Le fichier n'a pas pu être créé sur Drive pour l'instant. Rien n'a été modifié : réessayez dans un moment.",
  },
  damaged: {
    title: 'Votre fichier Pécule est illisible sur Drive',
    explain:
      "Son contenu est abîmé, Pécule ne peut pas l'ouvrir. Rien n'a été modifié : choisissez la version à remettre à sa place.",
    retry: "Réessayer de l'ouvrir",
    stillThere: 'Le fichier est toujours illisible.',
    zero: 'Repartir de zéro',
    zeroYes: 'Oui, repartir de zéro',
    zeroWarning: 'Le contenu illisible de votre fichier sera remplacé par un fichier vide.',
    failed:
      "Le fichier n'a pas pu être remplacé sur Drive pour l'instant. Rien n'a été modifié : réessayez dans un moment.",
  },
  empty: {
    title: 'Le fichier Pécule de votre Drive est vide',
    explain:
      "Ce n'est pas le fichier que cet appareil connaissait, et il ne contient aucun compte. Votre copie est toujours sur cet appareil : choisissez ce qu'il faut garder.",
    retry: 'Chercher à nouveau mon fichier',
    retryHint: "Si vous avez sorti l'ancien fichier de la corbeille de Drive, touchez « Chercher à nouveau ».",
    stillThere: 'Drive ne propose toujours que ce fichier vide.',
    zero: 'Ouvrir ce fichier vide',
    zeroYes: 'Oui, ouvrir le fichier vide',
    zeroWarning: "Pécule s'ouvrira sans aucun compte.",
    failed:
      "Le fichier n'a pas pu être remplacé sur Drive pour l'instant. Rien n'a été modifié : réessayez dans un moment.",
  },
};

const UNREACHABLE =
  "Drive n'a pas pu être consulté pour l'instant : on ne sait pas si le fichier est revenu. Rien n'a été modifié, réessayez dans un moment.";
/** Fichier vide sur un appareil qui n'a pas de copie : ce sont les copies mensuelles qui ont alerté. */
const EMPTY_WITHOUT_COPY =
  "Il ne contient aucun compte, alors que des copies mensuelles de vos données existent sur Drive. Rien n'a été modifié : choisissez ce qu'il faut garder.";

const FAILURES: Partial<Record<MissingFileOutcome, string>> = {
  invalid: "La copie de cet appareil est inutilisable. Rien n'a été modifié.",
  'backup-invalid': "Cette copie mensuelle est illisible : choisissez-en une autre. Rien n'a été modifié.",
  'set-aside-failed':
    "La copie de cet appareil n'a pas pu être mise de côté : rien n'a été remplacé. Restaurez-la d'abord ; vous pourrez ensuite revenir à une copie mensuelle depuis Paramètres, Sauvegardes.",
};

export const MissingFileDialog: React.FC<{
  info: MissingFileInfo;
  onRestoreDevice: () => Promise<MissingFileOutcome>;
  onStartOver: () => Promise<MissingFileOutcome>;
  onRetryFind: () => Promise<FindOutcome>;
  listBackups: () => Promise<DriveBackup[]>;
  restoreBackup: (id: string, label: string) => Promise<MissingFileOutcome>;
  confirm: (title: string, message: string, onOk: () => void | Promise<void>, confirmLabel?: string) => void;
  /** Un fichier est ouvert : réapparu, recréé, remplacé, ou vide (choix de l'utilisateur). */
  onDone: (outcome: MissingFileOutcome) => void;
}> = ({ info, onRestoreDevice, onStartOver, onRetryFind, listBackups, restoreBackup, confirm, onDone }) => {
  const [busy, setBusy] = useState(false);
  const [searching, setSearching] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [confirmingZero, setConfirmingZero] = useState(false);
  const { result: copies, retry: retryCopies } = useLoaded(listBackups);
  const copyId = useId();
  const t = TEXTS[info.problem];

  const attempt = async (action: () => Promise<string | null>) => {
    setBusy(true);
    setFailure(null);
    try {
      setFailure(await action());
    } catch (err) {
      console.error('Choix du fichier Pécule échoué', err);
      setFailure(t.failed);
    } finally {
      setBusy(false);
    }
  };
  const run = (action: () => Promise<MissingFileOutcome>) =>
    attempt(async () => {
      const outcome = await action();
      if (outcome === 'done' || outcome === 'found' || outcome === 'opened') {
        onDone(outcome);
        return null;
      }
      setConfirmingZero(false);
      return FAILURES[outcome] ?? t.failed;
    });
  const lookAgain = async () => {
    setSearching(true);
    await attempt(async () => {
      const found = await onRetryFind();
      if (found !== 'found') return found === 'still' ? t.stillThere : UNREACHABLE;
      onDone('found');
      return null;
    });
    setSearching(false);
  };

  return (
    <Modal open onClose={() => {}} closeOnScrim={false} variant="sheet" label={t.title} className="max-w-md p-6">
      <SheetHeader title={t.title} className="mb-2" />
      <p className="text-sm text-on-surface-variant">
        {info.problem === 'empty' && !info.copyAt ? EMPTY_WITHOUT_COPY : t.explain}
      </p>
      {info.unreadable && (
        <Notice tone="attention" className="mt-3">
          {info.copyAt
            ? "Une autre copie gardée sur cet appareil n'a pas pu être relue (la clé qui la protégeait n'est plus disponible)."
            : "Cet appareil garde une copie de vos données, mais elle ne peut pas être relue (la clé qui la protégeait n'est plus disponible)."}
        </Notice>
      )}
      {failure && (
        <Notice tone="error" className="mt-3">
          {failure}
        </Notice>
      )}

      {confirmingZero ? (
        <div
          className="mt-5 flex flex-col gap-2"
          role="group"
          aria-label={
            info.problem === 'empty' ? "Confirmer l'ouverture du fichier vide" : 'Confirmer le départ de zéro'
          }
        >
          <Notice tone="error">
            <p>
              {t.zeroWarning}{' '}
              {info.copyAt ? 'La copie de cet appareil est mise de côté 30 jours (Paramètres, Sauvegardes).' : ''}
              {copies.state === 'failed' &&
                " La liste de vos copies mensuelles n'a pas pu être lue : il en existe peut-être une à reprendre."}
              {copies.state === 'ready' &&
                copies.value.length > 0 &&
                ' Des copies mensuelles existent sur votre Drive : vous pouvez en reprendre une à la place.'}
            </p>
          </Notice>
          <Button variant="danger" disabled={busy} onClick={() => void run(onStartOver)}>
            {busy ? 'Un instant…' : t.zeroYes}
          </Button>
          <Button variant="text" disabled={busy} onClick={() => setConfirmingZero(false)}>
            Non, revenir au choix
          </Button>
        </div>
      ) : (
        <>
          <div className="mt-5 flex flex-col gap-2">
            {info.copyAt && (
              <>
                <Button
                  variant="filled"
                  disabled={busy}
                  aria-describedby={copyId}
                  onClick={() => void run(onRestoreDevice)}
                >
                  <Smartphone className="w-4 h-4 shrink-0" aria-hidden="true" />{' '}
                  {busy && !searching ? 'Un instant…' : 'Restaurer la copie de cet appareil'}
                </Button>
                <p id={copyId} className="text-xs text-on-surface-variant mb-2">
                  Copie du {when(info.copyAt)}.
                </p>
              </>
            )}
            <Button
              variant="tonal"
              disabled={busy}
              isLoading={searching}
              loadingLabel="Recherche…"
              onClick={() => void lookAgain()}
            >
              <RefreshCw className="w-4 h-4" aria-hidden="true" /> {t.retry}
            </Button>
            {t.retryHint && <p className="text-xs text-on-surface-variant">{t.retryHint}</p>}
          </div>
          <div className="pt-5 mt-5 border-t border-outline-variant">
            <CardSubheading icon={ArchiveRestore}>Copies mensuelles sur Drive</CardSubheading>
            <Hint className="mt-1">
              Une copie complète par mois, les 12 dernières. Choisissez un mois pour y revenir.
            </Hint>
            <MonthlyCopies
              copies={copies}
              onRetry={retryCopies}
              busy={busy}
              confirm={confirm}
              onChoose={(id, of) => run(() => restoreBackup(id, of))}
              empty="Aucune copie mensuelle sur ce Drive."
              consequence={`Cette copie deviendra votre fichier Pécule sur Drive.${info.copyAt ? " La copie de cet appareil est d'abord mise de côté : vous pourrez la récupérer pendant 30 jours (Paramètres, Sauvegardes)." : ''}`}
            />
          </div>
          <div className="pt-5 mt-5 border-t border-outline-variant">
            <p className="flex items-start gap-2 text-xs text-on-surface-variant">
              <ArchiveRestore className="w-4 h-4 shrink-0 mt-px" aria-hidden="true" />
              <span>
                La sauvegarde de secours chiffrée se restaure dans Paramètres, Sauvegardes, une fois un fichier ouvert
                par l'un des choix ci-dessus.
              </span>
            </p>
            <Button
              variant="outlined"
              className="mt-4 w-full text-error! border-error/40!"
              disabled={busy}
              onClick={() => {
                setFailure(null);
                setConfirmingZero(true);
              }}
            >
              {t.zero}
            </Button>
          </div>
        </>
      )}
    </Modal>
  );
};
