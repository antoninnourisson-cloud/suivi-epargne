// ================================================
// FILE: src/components/pilot/PayReceivedSheet.tsx
// Le rituel « J'ai reçu ma paie » : une feuille en trois temps, chargée à la demande.
//  0. Bilan du mois d'épargne précédent (la carte « Point de paie »), s'il n'est pas validé :
//     « Continuer » le valide.
//  1. Votre paie : montant reçu (net payé de la fiche du mois si elle est importée, sinon la
//     paie estimée), date, prime éventuelle, mois d'épargne (règle du 15, « Changer »),
//     l'import de la fiche de paie sur place (mêmes composants et mêmes contrôles que l'écran
//     Fiches de paie : la fiche y apparaît ensuite), et le bloc « Compte courant » : le solde
//     lu maintenant, paie comprise (prérempli d'après le solde connu s'il est récent), d'où
//     Pécule déduit ce qui restait avant la paie ; « Je ne sais pas » : compté 0.
//  2. « Que faire de votre paie » (lib/payDistribution) : paie + reste du compte courant à
//     répartir, la barre, puis les lignes dans l'ordre des virements (virements fixes,
//     épargne par compte, épargne projets) ; le plaisir, ce qui reste sur le compte courant,
//     est la ligne d'équilibre, sans case. Montants et comptes se corrigent (« Rétablir les
//     montants conseillés »), « + Autre compte » ; « Tout marquer fait » ou
//     « Enregistrer » (seulement les cases cochées) passent par UNE commande (recordPay), avec
//     un seul « Annuler ». « Tout est fait » enregistre aussi le solde du compte courant.
//  Fin. Une paie nouvelle : ce qui vient d'être fait, en trois montants (PayDone).
// « Modifier la paie » rouvre la même feuille sur la paie déclarée (étapes 1 et 2) : les
// lignes déjà faites restent faites, le plan reste figé s'il l'est.
// « Autre argent reçu » (versement en plus) : sa nature se choisit en premier (Remboursement,
// Vente, Cadeau, Autre, lib/extraNature). Un remboursement reste sur le compte courant (rien
// placé par défaut, « + Autre compte » reste possible) ; le reste est placé. Pour un cadeau,
// « Pour une occasion ? » dit en une phrase s'il faut le déclarer (impots.gouv.fr, don manuel).
// ================================================
import React from 'react';
import { paySheetLabel } from '../../lib/payDraftRecord';
import { Modal } from '../Modal';
import { useCloseGuard } from '../useCloseGuard';
import { PayDone } from './PayDone';
import { BilanStep } from './pay/BilanStep';
import { PayStep } from './pay/PayStep';
import { PlanStep } from './pay/PlanStep';
import { usePayReceivedForm, type SheetProps } from './usePayReceivedForm';

export type { PayRitualProps } from './usePayReceivedForm';

export const PayReceivedSheet: React.FC<SheetProps> = props => {
  const { doc, onClose } = props;
  const { headingRef, ...form } = usePayReceivedForm(props);
  const { summary, moment } = form;
  const guard = useCloseGuard({
    dirty: form.dirty,
    onClose,
    title: form.existing ? 'Abandonner vos changements ?' : 'Quitter sans enregistrer ?',
    message: form.existing
      ? "La paie reste telle que vous l'aviez enregistrée."
      : "Cette paie n'est pas encore enregistrée : votre saisie sera perdue.",
    confirmLabel: form.existing ? 'Abandonner' : 'Quitter',
  });

  return (
    <>
      {/* Dernier écran : la paie est dans le document, la suivante serait « Argent reçu » ; le nom ne change pas. */}
      <Modal
        open
        onClose={guard.close}
        label={paySheetLabel(!!summary, form.existing, form.pay.kind)}
        variant="page"
        closeOnScrim={false}
        onBack={!summary && moment.step === 2 ? () => moment.setStep(1) : undefined}
        className="sm:max-w-2xl p-4 sm:p-6"
      >
        {summary && <PayDone summary={summary} headingRef={headingRef} onClose={guard.close} />}
        {!summary && moment.step === 0 && (
          <BilanStep
            doc={doc}
            today={form.today}
            moment={moment}
            headingRef={headingRef}
            onStartExtra={form.startExtra}
            onClose={guard.close}
          />
        )}

        {!summary && moment.step === 1 && (
          <PayStep form={form} headingRef={headingRef} sheet={props} onClose={guard.close} />
        )}

        {!summary && moment.step === 2 && <PlanStep form={form} headingRef={headingRef} onClose={guard.close} />}
      </Modal>
      {guard.question}
    </>
  );
};

export default PayReceivedSheet;
