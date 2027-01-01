// Lire une image (capture des soldes, facture) : choix du fichier s'il n'est pas déjà là,
// aperçu, haut et bas à cacher avant l'envoi, puis lecture par Gemini. Rien ne part avant
// « Lire l'image ». La suite (remplir Actualiser, ou l'abonnement) est à l'appelant.
import React, { useEffect, useRef, useState } from 'react';
import { KeyRound, Upload } from 'lucide-react';
import { CaptureError, describeCaptureError } from '../../services/captureReader';
import { isDemoSession } from '../../services/statementReader';
import { Modal } from '../Modal';
import { useCloseGuard } from '../useCloseGuard';
import { Button, SheetFooter, SheetHeader, Notice } from '../ui';
import { cropImage } from './cropImage';
import { fileToDataUrl } from '../../lib/readFile';

interface CaptureReaderProps<T> {
  title: string;
  intro: string;
  /** Ce que l'image contient de personnel, et ce qui part. */
  privacy: string;
  accept: string;
  /** Fichier déjà reçu (« Partager vers Pécule »). */
  file?: File;
  geminiApiKey: string;
  read: (file: File, apiKey: string) => Promise<T>;
  /** Suite ; renvoie le message à afficher si la lecture ne donne rien d'utile. */
  onRead: (data: T) => string | null;
  onClose: () => void;
  onOpenKeys?: () => void;
}

const MAX_HIDDEN = 45;

export const CaptureReader = <T,>({
  title,
  intro,
  privacy,
  accept,
  file: shared,
  geminiApiKey,
  read,
  onRead,
  onClose,
  onOpenKeys,
}: CaptureReaderProps<T>) => {
  const [file, setFile] = useState<File | null>(shared ?? null);
  const [preview, setPreview] = useState<string | null>(null);
  const [hidden, setHidden] = useState({ top: 0, bottom: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<{ text: string; key?: boolean } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);
  const isImage = !!file?.type.startsWith('image/');
  useEffect(() => {
    if (!file || !isImage) return;
    let current = true;
    void fileToDataUrl(file).then(
      url => {
        if (current) setPreview(url);
      },
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [file, isImage]);
  const canRead = isDemoSession() || !!geminiApiKey;

  const pick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const next = e.target.files?.[0];
    e.target.value = '';
    if (next) {
      setFile(next);
      setPreview(null);
      setHidden({ top: 0, bottom: 0 });
      setError(null);
    }
  };
  const submit = async () => {
    if (!file) return;
    setBusy(true);
    setError(null);
    try {
      const cropped =
        isImage && imgRef.current
          ? await cropImage(file, imgRef.current, hidden.top / 100, hidden.bottom / 100).catch((e: unknown) => {
              throw new CaptureError(e instanceof Error ? e.message : 'Recadrage impossible.');
            })
          : file;
      const data = await read(cropped, geminiApiKey);
      if (!alive.current) return;
      const problem = onRead(data);
      if (problem) setError({ text: problem });
    } catch (e) {
      if (!alive.current) return;
      const { message, key } = describeCaptureError(e);
      setError({ text: message, key });
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const guard = useCloseGuard({
    dirty: busy || file !== null,
    onClose,
    ...(busy
      ? {
          title: 'Arrêter la lecture ?',
          message: 'La lecture a déjà compté dans votre quota Gemini : ce qui a été lu sera perdu.',
          confirmLabel: 'Arrêter',
          cancelLabel: 'Attendre la lecture',
        }
      : {
          title: 'Abandonner ce fichier ?',
          message: "Il n'a pas été lu. Pour le lire plus tard, il faudra le choisir ou le partager à nouveau.",
          cancelLabel: 'Garder le fichier',
        }),
  });
  const slider = (side: 'top' | 'bottom', label: string) => (
    <label className="block text-sm text-on-surface">
      {label}
      <input
        type="range"
        min={0}
        max={MAX_HIDDEN}
        value={hidden[side]}
        aria-valuetext={`${hidden[side]} %`}
        className="mt-1 block w-full h-12 accent-primary"
        onChange={e => {
          const value = Number(e.target.value);
          setHidden(h => ({ ...h, [side]: value }));
        }}
      />
    </label>
  );

  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label={title}
        variant="sheet"
        className="max-w-lg p-4 sm:p-6"
        closeOnScrim={!busy && !file}
      >
        <SheetHeader title={title} subtitle={intro} onClose={guard.close} />
        {isDemoSession() ? (
          <p className="mt-3 text-xs text-on-surface-variant">Mode démo : une lecture fictive, rien n'est envoyé.</p>
        ) : (
          <p className="mt-3 rounded-xl bg-surface-container-low text-on-surface p-3 text-sm">{privacy}</p>
        )}
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          onChange={pick}
          className="hidden"
          tabIndex={-1}
          aria-hidden="true"
          data-testid="capture-file"
        />
        {file && (
          <div className="mt-4 space-y-3">
            <p className="text-sm font-medium text-on-surface break-all">{file.name}</p>
            {isImage && preview && (
              <>
                <div className="flex justify-center">
                  <div className="relative overflow-hidden rounded-xl border border-outline-variant">
                    <img
                      ref={imgRef}
                      src={preview}
                      alt="Aperçu de ce qui sera envoyé"
                      className="block max-h-72 w-auto"
                    />
                    <div className="absolute inset-x-0 top-0 bg-inverse-surface" style={{ height: `${hidden.top}%` }} />
                    <div
                      className="absolute inset-x-0 bottom-0 bg-inverse-surface"
                      style={{ height: `${hidden.bottom}%` }}
                    />
                  </div>
                </div>
                {slider('top', 'Couper le haut')}
                {slider('bottom', 'Couper le bas')}
                <p className="text-xs text-on-surface-variant">Ce qui est coupé ne quitte pas votre téléphone.</p>
              </>
            )}
          </div>
        )}
        {!canRead && (
          <p className="mt-4 text-sm text-on-surface">La lecture demande une clé Gemini, gardée sur cet appareil.</p>
        )}
        {error && (
          <Notice tone="error" className="mt-4">
            {error.text}
          </Notice>
        )}
        <SheetFooter reason={!canRead && file && 'Ajoutez votre clé Gemini pour lire ce document.'}>
          {(!canRead || error?.key) && onOpenKeys && (
            <Button
              variant="tonal"
              onClick={() => {
                onClose();
                onOpenKeys();
              }}
            >
              <KeyRound className="w-4 h-4" aria-hidden="true" /> Ajouter la clé Gemini
            </Button>
          )}
          <Button variant={file ? 'text' : 'filled'} onClick={() => inputRef.current?.click()} disabled={busy}>
            <Upload className="w-4 h-4" aria-hidden="true" /> {file ? 'Autre fichier' : 'Choisir'}
          </Button>
          {file && (
            <Button onClick={() => void submit()} disabled={!canRead || busy} isLoading={busy} loadingLabel="Lecture…">
              {isImage ? "Lire l'image" : 'Lire le document'}
            </Button>
          )}
        </SheetFooter>
      </Modal>
      {guard.question}
    </>
  );
};
