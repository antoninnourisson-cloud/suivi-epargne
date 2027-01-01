// Un mot expliqué avec les chiffres de l'utilisateur, puis la liste des autres mots
// (textes et calculs : lib/glossary).
import React, { useEffect, useRef, useState } from 'react';
import { findWord, GLOSSARY, type WordContext, type WordId } from '../../lib/glossary';
import { must } from '../../lib/must';
import { Modal } from '../Modal';
import { Chip, SheetHeader, Notice } from '../ui';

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
      <SheetHeader title={word.word} titleRef={titleRef} onClose={onClose} />
      <p className="mt-3 text-base text-on-surface">{word.rule}</p>
      {mine && (
        <Notice tone="good" size="lg" icon={null} className="mt-4" title="Chez vous">
          <p className="text-base">{mine}</p>
        </Notice>
      )}
      {/* La famille du mot lu d'abord : finance, ou Pécule. */}
      {(word.app ? [true, false] : [false, true]).map(app => {
        const title = app ? 'Les mots de Pécule' : "Les mots de l'argent et de l'impôt";
        return (
          <section key={title} aria-label={title} className="mt-6">
            <h3 className="text-sm font-medium text-on-surface-variant">{title}</h3>
            <div className="mt-2 flex flex-wrap gap-x-2 gap-y-4 py-1">
              {GLOSSARY.filter(w => w.id !== word.id && !!w.app === app).map(w => (
                <Chip key={w.id} kind="suggestion" onClick={() => setCurrent(w.id)}>
                  {w.word}
                </Chip>
              ))}
            </div>
          </section>
        );
      })}
    </Modal>
  );
};
