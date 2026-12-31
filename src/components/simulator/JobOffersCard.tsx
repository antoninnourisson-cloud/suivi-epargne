// « Comparer deux emplois » (Analyses › Et si…) : ce qui reste chaque mois pour chacun, avantages
// compris (calcul dans lib/jobOffers). Rien n'est enregistré.
import { clockDate } from '../../lib/clock';
import React, { useId, useMemo, useState } from 'react';
import { BriefcaseBusiness } from 'lucide-react';
import type { FiscalConfig, WorkBenefits } from '../../types';
import { formatEUR } from '../../lib/format';
import { currentJob, evaluateOffer, type JobOffer } from '../../lib/jobOffers';
import { NumberInput } from '../NumberInput';
import { Disclosure } from '../pilot/Disclosure';
import { Card, fieldClass, MoneyText, SegmentedButton } from '../ui';

interface Props {
  grossAnnual: number;
  workBenefits: WorkBenefits;
  fiscalConfig: FiscalConfig;
}
type Side = 'current' | 'offer';
const SIDES: { value: Side; label: string }[] = [
  { value: 'current', label: 'Emploi actuel' },
  { value: 'offer', label: 'Offre' },
];
const PERKS: { key: keyof JobOffer; label: string; suffix: string }[] = [
  { key: 'mealValue', label: "Valeur d'un ticket-restaurant", suffix: '€' },
  { key: 'mealDays', label: 'Tickets par mois', suffix: '' },
  { key: 'mealEmployer', label: "Tickets : part de l'employeur", suffix: '%' },
  { key: 'healthCost', label: 'Mutuelle par mois', suffix: '€' },
  { key: 'healthEmployer', label: "Mutuelle : part de l'employeur", suffix: '%' },
  { key: 'transportCost', label: 'Abonnement de transport par mois', suffix: '€' },
  { key: 'transportRefund', label: 'Transport : part remboursée', suffix: '%' },
];
const eur0 = (n: number) => formatEUR(n, 0);

export const JobOffersCard: React.FC<Props> = ({ grossAnnual, workBenefits, fiscalConfig }) => {
  const id = useId();
  const [side, setSide] = useState<Side>('offer');
  const [jobs, setJobs] = useState<Record<Side, JobOffer>>(() => {
    const now = currentJob(grossAnnual, workBenefits);
    return { current: now, offer: now };
  });
  const year = clockDate().getFullYear();
  const results = useMemo(
    () => ({
      current: evaluateOffer(jobs.current, fiscalConfig, year),
      offer: evaluateOffer(jobs.offer, fiscalConfig, year),
    }),
    [jobs, fiscalConfig, year],
  );
  const diff = results.offer.total - results.current.total;
  const job = jobs[side];
  const field = (key: keyof JobOffer, label: string, suffix: string) => (
    <div key={key}>
      <label htmlFor={`${id}-${key}`} className="block text-sm font-medium text-on-surface-variant mb-1">
        {label}
      </label>
      <NumberInput
        key={side}
        id={`${id}-${key}`}
        value={job[key]}
        min={0}
        suffix={suffix || undefined}
        className={fieldClass}
        onChange={v => setJobs(j => ({ ...j, [side]: { ...j[side], [key]: v } }))}
      />
    </div>
  );
  const row = (label: string, pick: (r: typeof results.offer) => number, signed = false) => (
    <tr className="border-t border-outline-variant">
      <th scope="row" className="py-2 pr-2 text-left font-normal text-on-surface-variant">
        {label}
      </th>
      {SIDES.map(s => (
        <td key={s.value} className="py-2 pl-2 text-right tabular-nums">
          <MoneyText value={pick(results[s.value])} decimals={0} signed={signed && pick(results[s.value]) < 0} />
        </td>
      ))}
    </tr>
  );
  return (
    <Card title="Comparer deux emplois" icon={BriefcaseBusiness}>
      <p role="status" className="text-base text-on-surface">
        {Math.abs(diff) < 1 ? (
          "Changez un chiffre de l'offre : Pécule dit ce qu'il en reste vraiment."
        ) : (
          <>
            L'offre laisse <b className="font-medium">{eur0(Math.abs(diff))}</b> de {diff > 0 ? 'plus' : 'moins'} par
            mois, soit {eur0(Math.abs(diff) * 12)} sur l'année.
          </>
        )}
      </p>
      <table className="mt-4 w-full text-sm">
        <caption className="sr-only">Chaque mois, pour les deux emplois</caption>
        <thead>
          <tr>
            <td />
            {SIDES.map(s => (
              <th
                key={s.value}
                scope="col"
                className="pb-2 pl-2 text-right text-xs font-medium text-on-surface-variant"
              >
                {s.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {row('Versé, impôt déduit', r => r.net)}
          {(results.current.meals > 0 || results.offer.meals > 0) && row('Tickets à dépenser', r => r.meals)}
          {(results.current.transport > 0 || results.offer.transport > 0) &&
            row('Transport à payer', r => -r.transport, true)}
        </tbody>
        <tfoot>
          <tr className="border-t border-outline font-medium text-on-surface">
            <th scope="row" className="py-2 pr-2 text-left font-medium">
              Reste par mois
            </th>
            {SIDES.map(s => (
              <td key={s.value} className="py-2 pl-2 text-right tabular-nums">
                <MoneyText value={results[s.value].total} decimals={0} />
              </td>
            ))}
          </tr>
        </tfoot>
      </table>
      <div className="mt-6 space-y-4">
        <SegmentedButton
          label="Emploi à remplir"
          options={SIDES}
          value={side}
          onChange={setSide}
          className="w-full [&>button]:flex-1"
        />
        {field('grossAnnual', 'Salaire brut par an, primes comprises', '€')}
        <Disclosure title="Tickets, mutuelle, transport" appearance="inline" headingLevel={4}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">{PERKS.map(p => field(p.key, p.label, p.suffix))}</div>
        </Disclosure>
      </div>
      <p className="mt-4 text-xs text-on-surface-variant">
        Estimation avec le barème et le taux de cotisations des Paramètres, pour une personne seule : les cotisations
        varient d'une entreprise à l'autre. Rien n'est enregistré.
      </p>
    </Card>
  );
};
