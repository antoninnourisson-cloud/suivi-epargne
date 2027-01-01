// « Une page pour un proche » (Paramètres › Sauvegardes et données) : choix, puis un fichier
// fabriqué ici, sur l'appareil. Rien n'est envoyé ni gardé (texte : lib/trustedPage).
import { clockDate } from '../../lib/clock';
import React, { useId, useRef, useState } from 'react';
import { Download, HeartHandshake } from 'lucide-react';
import type { SavingsAccount, Subscription } from '../../types';
import { looksSecret, trustedPageHtml } from '../../lib/trustedPage';
import { downloadBlob } from '../../services/fileDownload';
import { Modal } from '../Modal';
import { useCloseGuard } from '../useCloseGuard';
import { Button, fieldClass, SheetFooter, SheetHeader } from '../ui';
import { SwitchRow } from './fields';
import { Hint } from './SettingsCard';

interface Props {
  accounts: SavingsAccount[];
  subscriptions: Subscription[];
  onClose: () => void;
}

export const TrustedPageSheet: React.FC<Props> = ({ accounts, subscriptions, onClose }) => {
  const id = useId();
  // Titre d'abord : au départ, la note ouvrirait le clavier du téléphone par-dessus les choix.
  const titleRef = useRef<HTMLHeadingElement>(null);
  const [amounts, setAmounts] = useState(false);
  const [withSubs, setWithSubs] = useState(true);
  const [note, setNote] = useState('');
  const [done, setDone] = useState(false);
  const secret = looksSecret(note);
  const hasSubs = subscriptions.some(s => s.active);
  const guard = useCloseGuard({ dirty: note.trim() !== '' && !done, onClose });
  const save = () => {
    const html = trustedPageHtml(accounts, subscriptions, { amounts, subscriptions: withSubs, note }, clockDate());
    downloadBlob('mes-comptes-pour-un-proche.html', new Blob([html], { type: 'text/html;charset=utf-8' }));
    setDone(true);
  };
  return (
    <>
      <Modal
        open
        onClose={guard.close}
        label="Une page pour un proche"
        variant="sheet"
        closeOnScrim={!note}
        className="sm:max-w-lg p-4 sm:p-6"
        initialFocusRef={titleRef}
      >
        <SheetHeader
          title="Une page pour un proche"
          titleRef={titleRef}
          subtitle="Vos banques, vos comptes et où est la sauvegarde, à imprimer ou à confier à quelqu'un de confiance. Aucun mot de passe, aucun numéro de compte. Le fichier est créé sur cet appareil."
          onClose={guard.close}
        />
        <div className="mt-5 space-y-4">
          <SwitchRow
            label="Écrire les montants"
            checked={amounts}
            onChange={v => {
              setAmounts(v);
              setDone(false);
            }}
          />
          {hasSubs && (
            <SwitchRow
              label="Lister les abonnements"
              checked={withSubs}
              onChange={v => {
                setWithSubs(v);
                setDone(false);
              }}
            />
          )}
          <div>
            <label htmlFor={`${id}-note`} className="block text-sm font-medium text-on-surface-variant mb-1">
              À savoir (facultatif)
            </label>
            <textarea
              id={`${id}-note`}
              value={note}
              rows={4}
              onChange={e => {
                setNote(e.target.value);
                setDone(false);
              }}
              aria-describedby={`${id}-help`}
              aria-invalid={secret || undefined}
              placeholder="Où sont les papiers, qui prévenir…"
              className={`${fieldClass} h-auto! py-3`}
            />
            <p
              id={`${id}-help`}
              role={secret ? 'alert' : undefined}
              className={`mt-1 text-sm ${secret ? 'text-error' : 'text-on-surface-variant'}`}
            >
              {secret
                ? "On dirait un code ou un numéro de compte : retirez-le, cette page peut être lue par n'importe qui."
                : 'Jamais de code ni de mot de passe ici.'}
            </p>
          </div>
        </div>
        <SheetFooter
          reason={
            secret
              ? 'Retirez le code ou le numéro de compte pour enregistrer la page.'
              : accounts.length === 0 && 'Ajoutez un compte à Pécule : la page les présente.'
          }
          note={
            done && (
              <p role="status" className="mb-2 text-sm text-on-surface-variant">
                Fichier enregistré dans vos téléchargements. Ouvrez-le, puis imprimez-le ou confiez-le.
              </p>
            )
          }
        >
          <Button onClick={save} disabled={secret || accounts.length === 0} className="w-full">
            <Download className="w-4 h-4" aria-hidden="true" /> {done ? 'Enregistrer à nouveau' : 'Enregistrer la page'}
          </Button>
        </SheetFooter>
      </Modal>
      {guard.question}
    </>
  );
};

/** Entrée dans Paramètres › Sauvegardes et données. */
export const TrustedPagePanel: React.FC<Omit<Props, 'onClose'>> = props => {
  const [open, setOpen] = useState(false);
  return (
    <section aria-label="Une page pour un proche" className="mt-6 pt-6 border-t border-outline-variant">
      <h4 className="text-base font-medium text-on-surface">Une page pour un proche</h4>
      <Hint>
        S'il vous arrivait quelque chose : la liste de vos banques et de vos comptes, à imprimer ou à confier. Sans mot
        de passe ni numéro.
      </Hint>
      <Button variant="tonal" className="mt-3" onClick={() => setOpen(true)}>
        <HeartHandshake className="w-4 h-4" aria-hidden="true" /> Préparer la page
      </Button>
      {open && <TrustedPageSheet {...props} onClose={() => setOpen(false)} />}
    </section>
  );
};
