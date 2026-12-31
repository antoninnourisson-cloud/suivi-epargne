// « Clôture de l'année » (phase 8, rituel 4) : la liste de lib/yearClosing dans une seule
// feuille, plein écran sur téléphone, chargée à la demande depuis la tâche de l'Accueil
// (janvier-février) et la carte de l'Historique. On y saisit sur place :
//  - les soldes au 31 décembre, les intérêts crédités par la banque (avec l'écart au calcul de
//    Pécule), les relevés annuels des placements et le taux servi du fonds euros ;
//  - l'objectif de l'année qui commence (prérempli avec le rythme prévu par le plan de l'app).
// Un champ prérempli n'est qu'une proposition : seul ce qui est tapé ou coché (« Inchangé », « C'est
// juste ») est enregistré, un champ vidé n'est pas une saisie, un montant illisible bloque
// l'enregistrement. La saisie en cours est gardée si la feuille se ferme (closingDrafts).
// Un seul « Enregistrer mes saisies » pour toutes ces saisies (une commande, un seul « Annuler ») :
// la feuille reste ouverte, sur la même étape. Une étape faite se replie en une ligne ; le compteur
// avance dès qu'une étape est complète à l'écran. Les autres étapes (restitution, « Votre année »,
// déclaration, paramètres fiscaux, archive, clôture) gardent leurs boutons, dans l'ordre de la
// liste. Calculs dans lib/yearClosingSheet ; la saisie, les gestes et les étapes dans closing/.
import React from 'react';
import type { View } from '../../navigation';
import type { YearClosingInput } from '../../lib/commands';
import type { FiscalConfig, GlobalAppData } from '../../types';
import { Dialog } from '../Dialog';
import { Modal } from '../Modal';
import { closingProgress } from './closing/closingSteps';
import { ClosingHeader } from './closing/ClosingHeader';
import { ClosingSaveBar } from './closing/ClosingSaveBar';
import type { YearGoalChange } from './closing/closingSave';
import { ClosingStepItem } from './closing/ClosingStepItem';
import { useClosingActions } from './closing/useClosingActions';
import { useStatementReading } from './closing/useStatementReading';
import { useYearClosingForm } from './closing/useYearClosingForm';

export type { YearGoalChange };

interface YearClosingSheetProps {
  /** Année clôturée (l'année écoulée). */
  year: number;
  data: GlobalAppData;
  /** Toutes les saisies en une fois ; refus renvoyé, sinon `null`. */
  onRecord: (input: YearClosingInput, goal: YearGoalChange | null) => string | null;
  onPatchConfig: (patch: Partial<GlobalAppData['config']>) => void;
  /** Nouveau barème appliqué, paramètres fiscaux de l'année confirmés. */
  onUpdateFiscalConfig: (update: (prev: FiscalConfig) => FiscalConfig) => void;
  onNavigate: (view: View) => void;
  /** Ce qui part dans l'archive JSON : le fichier sans ce qui reste propre à l'appareil. */
  getArchiveData: () => GlobalAppData;
  confirm: (title: string, message: string, onConfirm: () => void, danger?: boolean, confirmLabel?: string) => void;
  onClose: () => void;
  /** Clé Gemini de l'appareil : sans elle, pas de bouton « Lire le relevé ». Par défaut, celle des réglages. */
  geminiApiKey?: string;
  /** Date du jour (tests). */
  now?: Date;
}

export const YearClosingSheet: React.FC<YearClosingSheetProps> = props => {
  const { year, data, onPatchConfig, geminiApiKey } = props;
  const { form, titleRef, listRef } = useYearClosingForm(props);
  const run = useClosingActions(form, props);
  const apiKey = geminiApiKey ?? data.config?.geminiApiKey ?? '';
  const { reader, fileRef, onStatementFile } = useStatementReading(form, apiKey);
  const { model, closing, drafts, close } = form;

  const title = `Clôture de l'année ${year}`;

  return (
    <>
      <Modal
        open
        onClose={close}
        label={title}
        variant="page"
        closeOnScrim={false}
        className="sm:max-w-xl p-0 pb-[env(safe-area-inset-bottom)]!"
        initialFocusRef={titleRef}
      >
        {apiKey && (
          <input
            ref={fileRef}
            type="file"
            accept="application/pdf,image/*"
            onChange={onStatementFile}
            className="hidden"
            tabIndex={-1}
            aria-hidden="true"
            data-statement-input
          />
        )}
        <div className="px-4 sm:px-6 pt-4 sm:pt-6">
          <ClosingHeader
            title={title}
            titleRef={titleRef}
            onClose={close}
            progress={closingProgress(model, drafts)}
            closed={!!closing.closedOn}
          />
          <ol
            ref={listRef}
            aria-label={`Étapes de la clôture ${year}`}
            className="mt-2 divide-y divide-outline-variant"
          >
            {closing.steps.map((s, index) => (
              <ClosingStepItem
                key={s.id}
                form={form}
                step={s}
                index={index}
                reader={reader}
                run={run}
                onPatchConfig={onPatchConfig}
              />
            ))}
          </ol>
        </div>
        <ClosingSaveBar form={form} />
      </Modal>
      <Dialog state={form.question} onClose={form.closeQuestion} />
    </>
  );
};
