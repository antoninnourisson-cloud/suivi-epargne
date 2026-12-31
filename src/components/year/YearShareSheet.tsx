// « Partager votre année » : une image sans aucun montant, dont chaque ligne se décoche. Elle est
// dessinée sur l'appareil ; rien ne part avant l'appui sur « Partager ».
import React, { useEffect, useMemo, useState } from 'react';
import { Download, Share2, X } from 'lucide-react';
import type { YearInReview } from '../../lib/yearReview';
import { drawYearCard, shareLines } from '../../lib/yearShare';
import { must } from '../../lib/must';
import { Modal } from '../Modal';
import { Button, IconButton } from '../ui';

const toFile = (dataUrl: string, name: string): File => {
  const bytes = Uint8Array.from(atob(must(dataUrl.split(',')[1], "contenu de l'image")), c => c.charCodeAt(0));
  return new File([bytes], name, { type: 'image/png' });
};

const Panel: React.FC<{ story: YearInReview; onClose: () => void }> = ({ story, onClose }) => {
  const lines = useMemo(() => shareLines(story), [story]);
  const [off, setOff] = useState(() => new Set(lines.filter(l => !l.on).map(l => l.id)));
  const [image, setImage] = useState('');
  const [error, setError] = useState('');
  const chosen = useMemo(() => lines.filter(l => !off.has(l.id)), [lines, off]);
  const name = `mon-annee-${story.year}.png`;

  useEffect(() => {
    let stale = false;
    const draw = () => {
      if (stale) return;
      const canvas = document.createElement('canvas');
      setImage(drawYearCard(canvas, story.year, story.complete, chosen) ? canvas.toDataURL('image/png') : '');
    };
    // La police de l'app d'abord, sinon l'image sort dans une autre.
    if (document.fonts?.load)
      void Promise.all([
        document.fonts.load('600 68px "Google Sans Flex"'),
        document.fonts.load('400 38px "Google Sans Flex"'),
      ]).then(draw, draw);
    else draw();
    return () => {
      stale = true;
    };
  }, [story, chosen]);

  const canShare = typeof navigator.share === 'function' && typeof navigator.canShare === 'function';
  const save = () => {
    const a = document.createElement('a');
    a.href = image;
    a.download = name;
    a.click();
  };
  const share = async () => {
    setError('');
    const files = [toFile(image, name)];
    if (!navigator.canShare({ files })) {
      save();
      return;
    }
    try {
      await navigator.share({ files });
    } catch (e) {
      if ((e as Error).name !== 'AbortError')
        setError("Le partage n'a pas abouti : enregistrez l'image, puis envoyez-la.");
    }
  };
  const toggle = (id: string) =>
    setOff(prev => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <>
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-[22px] leading-7 font-normal text-on-surface">Partager votre année {story.year}</h2>
        <IconButton icon={X} label="Fermer" onClick={onClose} className="-m-3" />
      </div>
      <p className="mt-1 text-sm text-on-surface-variant">
        Une image sans aucun montant, ni rien sur vos comptes ou vos parents. Décochez ce que vous préférez garder pour
        vous.
      </p>
      <div className="mt-4 grid grid-cols-[7.5rem_minmax(0,1fr)] sm:grid-cols-[11rem_minmax(0,1fr)] gap-4 items-start">
        {image ? (
          <img
            src={image}
            alt={`Aperçu : ${[`année ${story.year}`, ...chosen.map(l => `${l.big} ${l.small}`)].join(', ')}`}
            className="w-full rounded-xl"
          />
        ) : (
          <div className="aspect-4/5 rounded-xl bg-surface-container-highest" />
        )}
        <ul aria-label="Lignes de l'image">
          {lines.map(l => (
            <li key={l.id}>
              <label className="min-h-12 flex items-center gap-3 text-sm text-on-surface cursor-pointer">
                <input
                  type="checkbox"
                  checked={!off.has(l.id)}
                  onChange={() => toggle(l.id)}
                  className="w-5 h-5 shrink-0 accent-primary"
                />
                <span className="min-w-0">
                  {l.big} <span className="block text-xs text-on-surface-variant">{l.small}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </div>
      <p role="alert" className="mt-2 text-sm text-error empty:hidden">
        {error}
      </p>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button
          variant={canShare ? 'text' : 'filled'}
          className="h-12!"
          disabled={!image || chosen.length === 0}
          onClick={save}
        >
          <Download className="w-4 h-4" aria-hidden="true" /> Enregistrer l'image
        </Button>
        {canShare && (
          <Button
            variant="filled"
            className="h-12!"
            disabled={!image || chosen.length === 0}
            onClick={() => void share()}
          >
            <Share2 className="w-4 h-4" aria-hidden="true" /> Partager
          </Button>
        )}
      </div>
    </>
  );
};

export const YearShareSheet: React.FC<{ open: boolean; story: YearInReview; onClose: () => void }> = ({
  open,
  story,
  onClose,
}) => (
  <Modal
    open={open}
    onClose={onClose}
    label={`Partager votre année ${story.year}`}
    variant="sheet"
    className="max-w-lg p-6"
  >
    <Panel story={story} onClose={onClose} />
  </Modal>
);
