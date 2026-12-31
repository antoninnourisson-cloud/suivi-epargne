// Un mot de finance expliqué avec les chiffres de l'utilisateur, puis la liste des autres mots
// (textes et calculs : lib/glossary).
import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { findWord, GLOSSARY, type WordContext, type WordId } from '../../lib/glossary';
import { must } from '../../lib/must';
import { Modal } from '../Modal';
import { Chip, IconButton } from '../ui';

interface Props extends WordContext {
  wordId: WordId;
  onClose: () => void;
}

export const GlossarySheet: React.FC<Props> = ({ wordId, onClose, ...context }) => {
  const [current, setCurrent] = useState<WordId>(wordId);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const word = must(findWord(current) ?? GLOSSARY[0], 'mot du lexique');
  const mine = word.mine(context);
  // Autre mot choisi en bas de la feuille : retour en haut, sur son titre.
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    titleRef.current?.focus();
    titleRef.current?.scrollIntoView?.({ block: 'center' });
  }, [current]);
  return (
    <Modal
      open
      onClose={onClose}
      label={word.word}
      variant="sheet"
      className="max-w-lg p-4 sm:p-6"
      initialFocusRef={titleRef}
    >
      <div className="flex items-start justify-between gap-2">
        <h2 ref={titleRef} tabIndex={-1} className="text-2xl font-normal text-on-surface outline-none">
          {word.word}
        </h2>
        <IconButton icon={X} label="Fermer" onClick={onClose} className="-mr-3 -mt-2" />
      </div>
      <p className="mt-3 text-base text-on-surface">{word.rule}</p>
      {mine && (
        <div className="mt-4 rounded-2xl bg-secondary-container text-on-secondary-container p-4">
          <p className="text-sm font-medium">Chez vous</p>
          <p className="mt-1 text-base">{mine}</p>
        </div>
      )}
      <section aria-label="Autres mots" className="mt-6">
        <h3 className="text-sm font-medium text-on-surface-variant">Autres mots</h3>
        <div className="mt-2 flex flex-wrap gap-x-2 gap-y-4 py-1">
          {GLOSSARY.filter(w => w.id !== word.id).map(w => (
            <Chip key={w.id} kind="suggestion" onClick={() => setCurrent(w.id)}>
              {w.word}
            </Chip>
          ))}
        </div>
      </section>
    </Modal>
  );
};
