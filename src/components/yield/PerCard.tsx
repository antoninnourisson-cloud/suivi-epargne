// PER : versements de l'année, économie d'impôt estimée et plafond de déduction.
import React from 'react';
import { Landmark } from 'lucide-react';
import { formatFraction } from '../../lib/format';
import { PER_CEILING_RATE, type computePerAdvantage } from '../../lib/retirement';
import { Card, MoneyText, StatTile } from '../ui';
import { CeilingInput } from './CeilingInput';
import { fmt } from './yieldText';

interface Props {
  per: NonNullable<ReturnType<typeof computePerAdvantage>>;
  currentYear: number;
  retirementCeiling?: { year: number; amount: number };
  onSaveRetirementCeiling?: (ceiling: { year: number; amount: number } | undefined) => void;
}

export const PerCard: React.FC<Props> = ({ per, currentYear, retirementCeiling, onSaveRetirementCeiling }) => (
  <Card title={`PER : économie d'impôt ${currentYear}`} icon={Landmark}>
    <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-5">
      <StatTile
        label={`Versé en ${currentYear}`}
        value={<MoneyText value={per.contributions} />}
        hint="Versements volontaires notés dans Pécule (case 6NS)"
      />
      <StatTile
        label="Impôt en moins (estimé)"
        value={per.saving !== undefined ? <MoneyText value={per.saving} className="text-gain" /> : '—'}
        hint={
          per.marginalRate !== undefined
            ? `Votre tranche : ${formatFraction(per.marginalRate)}`
            : 'Renseignez votre salaire dans le Pilotage pour le chiffrer'
        }
      />
      <StatTile
        label="Encore déductible"
        value={per.room !== undefined ? <MoneyText value={per.room} /> : '—'}
        hint={
          per.savingPer100 !== undefined && per.room !== 0
            ? `100 € de plus ≈ ${fmt(per.savingPer100)} d'impôt en moins`
            : undefined
        }
      />
    </div>
    <p className="mt-5 text-sm text-on-surface">
      {per.ceilingSource === 'notice' && (
        <>
          Plafond de déduction : <b className="font-medium">{fmt(per.ceiling ?? 0)}</b>, lu sur votre avis d'impôt.
        </>
      )}
      {per.ceilingSource === 'estimate' && (
        <>
          Plafond estimé : <b className="font-medium">{fmt(per.ceiling ?? 0)}</b> ({formatFraction(PER_CEILING_RATE)} de
          vos revenus d'activité, au moins le minimum légal, sans les plafonds non utilisés des années passées). Celui
          de votre avis d'impôt (rubrique « Plafond épargne retraite ») fait foi.
        </>
      )}
      {per.ceilingSource === 'unknown' && (
        <>
          Plafond de déduction inconnu pour {currentYear} : reportez celui de votre avis d'impôt (rubrique « Plafond
          épargne retraite »).
        </>
      )}
      {per.overCeiling > 0 && <> {fmt(per.overCeiling)} versés au-delà ne sont pas déduits.</>}
    </p>
    <p className="mt-2 text-xs text-on-surface-variant">
      À la sortie, les sommes déduites sont imposées : c'est surtout un report d'impôt, intéressant si votre tranche est
      plus basse à la retraite. L'argent reste bloqué jusque-là, sauf cas prévus par la loi.
    </p>
    {onSaveRetirementCeiling && (
      <div className="mt-4">
        <CeilingInput
          key={`${retirementCeiling?.year}-${retirementCeiling?.amount}`}
          year={currentYear}
          current={retirementCeiling?.year === currentYear ? retirementCeiling.amount : undefined}
          onSave={amount => onSaveRetirementCeiling(amount === undefined ? undefined : { year: currentYear, amount })}
        />
      </div>
    )}
  </Card>
);
