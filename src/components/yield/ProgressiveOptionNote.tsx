// Conseil « option au barème » quand la tranche d'impôt est sous le taux forfaitaire.
import React from 'react';
import { Info } from 'lucide-react';
import { PFU_INCOME_TAX_RATE, type adviseProgressiveOption } from '../../lib/finance';
import { formatFraction } from '../../lib/format';
import { Term } from '../glossary/Term';
import { fmt } from './yieldText';

export const ProgressiveOptionNote: React.FC<{
  progressiveOption: NonNullable<ReturnType<typeof adviseProgressiveOption>>;
}> = ({ progressiveOption }) => (
  <p role="note" className="text-xs text-on-surface flex items-start gap-1.5">
    <Info className="w-3.5 h-3.5 shrink-0 mt-px" aria-hidden="true" />
    <span>
      Votre <Term id="tranche">tranche d'impôt</Term> est estimée à {formatFraction(progressiveOption.marginalRate)},
      sous le taux forfaitaire de {formatFraction(PFU_INCOME_TAX_RATE)}.
      {progressiveOption.securities && (
        <>
          {' '}
          Imposés au barème (case 2OP de la déclaration), ces gains coûteraient environ{' '}
          <b className="font-medium">{fmt(progressiveOption.securities.progressive)}</b> d'impôt sur le revenu au lieu
          de {fmt(progressiveOption.securities.flat)}. Ce choix vaut pour tous vos revenus de placement de l'année
          (intérêts, dividendes, plus-values) : comparez les deux calculs au moment de déclarer.
        </>
      )}
      {progressiveOption.crypto && (
        <>
          {' '}
          Plus-values de crypto : leur option pour le barème est distincte (case 3CN), environ{' '}
          {fmt(progressiveOption.crypto.progressive)} au lieu de {fmt(progressiveOption.crypto.flat)}.
        </>
      )}{' '}
      Calcul au barème complet, <Term id="decote">décote</Term> comprise : si ces gains font passer une partie de vos
      revenus dans la tranche suivante, c'est compté. Non compté : avec l'option, une partie de la CSG se déduit l'année
      suivante, ce qui la rend encore un peu plus avantageuse. Le simulateur officiel des impôts donne le montant exact.
    </span>
  </p>
);
