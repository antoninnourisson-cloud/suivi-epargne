// Impôt à la source : retenu cette année, impôt estimé, et l'écart de l'été suivant
// (calcul dans lib/withholding).
import { clockDate } from '../../lib/clock';
import React, { useMemo } from 'react';
import { ExternalLink, Percent } from 'lucide-react';
import type { Donation, FiscalConfig, PayslipRecord } from '../../types';
import { formatEUR, formatFraction } from '../../lib/format';
import {
  isFullCheck,
  LOWER_RATE_MIN_GAP,
  WITHHOLDING_MIN_MONTHS,
  withholdingCheck,
  type WithholdingCheck,
} from '../../lib/withholding';
import { Term } from '../glossary/Term';
import { Disclosure } from '../pilot/Disclosure';
import { Button, Card, MoneyText, StatTile } from '../ui';

interface Props {
  payslips: PayslipRecord[];
  donations: Donation[];
  fiscalConfig: FiscalConfig;
  onOpenPayslips: () => void;
}
const RATE_HELP =
  'https://www.impots.gouv.fr/particulier/questions/comment-puis-je-diminuer-mon-taux-de-prelevement-la-source-jusqua-quand-ce';
/** En dessous, l'écart tient dans l'arrondi de l'estimation. */
const CLOSE_ENOUGH = 20;

/**
 * Que faire de l'écart. Un taux changé s'applique sous trois mois au plus, et seulement jusqu'au
 * 31 décembre ; celui de l'année suivante s'ajuste à partir de fin novembre (impots.gouv.fr,
 * BOI-IR-PAS-20-30-20-20). À partir d'octobre, corriger l'année en cours ne sert donc plus.
 */
const adviceFor = (c: WithholdingCheck, month: number): string => {
  const late = month >= 9;
  const nextRate = `Le taux de ${c.year + 1} s'ajuste sur impots.gouv.fr à partir de fin novembre, menu « Prélèvement à la source ».`;
  if (c.gap > 0)
    return late
      ? `Mettez cette somme de côté. ${nextRate}`
      : 'Mettez cette somme de côté, ou demandez un taux plus haut sur impots.gouv.fr, menu « Prélèvement à la source ».';
  if (late) return `Trop tard pour corriger ${c.year}. ${nextRate}`;
  return c.canLower
    ? "Vous pouvez demander un taux plus bas sur impots.gouv.fr, menu « Prélèvement à la source ». Il vaut jusqu'au 31 décembre."
    : `Un taux plus bas ne se demande qu'à partir de ${formatFraction(LOWER_RATE_MIN_GAP)} d'écart : ici, il suffit d'attendre le remboursement.`;
};

const Result: React.FC<{ c: WithholdingCheck; current: boolean }> = ({ c, current }) => {
  const next = c.year + 1;
  return (
    <>
      <p className="text-base text-on-surface">
        {Math.abs(c.gap) < CLOSE_ENOUGH ? (
          <>Vous êtes dans les clous : presque rien à payer ni à récupérer en {next}.</>
        ) : c.gap > 0 ? (
          <>
            Il {current ? 'manquera' : 'manque'} environ{' '}
            <MoneyText value={c.gap} decimals={0} className="font-medium" />, à payer à partir de septembre {next} (
            {c.gap <= 300 ? 'en une fois' : 'en quatre fois'}).
          </>
        ) : (
          <>
            Environ <MoneyText value={-c.gap} decimals={0} className="font-medium" /> de trop retenus : ils vous sont
            rendus à l'été {next}.
          </>
        )}
      </p>
      <div className="mt-5 grid grid-cols-2 gap-x-4 gap-y-5">
        <StatTile
          label={c.months === 12 ? `Retenu en ${c.year}` : 'Déjà retenu'}
          value={<MoneyText value={c.withheld} decimals={0} />}
          hint={`sur ${c.months} fiches`}
        />
        {c.months < 12 && (
          <StatTile
            label="Retenu fin décembre"
            value={<MoneyText value={c.projectedWithheld} decimals={0} />}
            hint="si rien ne change"
          />
        )}
        <StatTile
          label="Impôt estimé"
          value={<MoneyText value={c.tax} decimals={0} />}
          hint={c.donationReduction > 0 ? `moins ${formatEUR(c.donationReduction, 0)} grâce à vos dons` : undefined}
        />
        <StatTile
          label="Taux qui suffirait"
          value={`${c.fairRate.toLocaleString('fr-FR')} %`}
          hint={
            <>
              de votre <Term id="net-imposable">net imposable</Term>
            </>
          }
        />
      </div>
      {current && Math.abs(c.gap) >= CLOSE_ENOUGH && (
        <p className="mt-5 text-sm text-on-surface-variant">
          {adviceFor(c, clockDate().getMonth())}{' '}
          <a
            href={RATE_HELP}
            target="_blank"
            rel="noopener noreferrer"
            className="touch-target inline-flex items-center gap-1 font-medium text-primary underline underline-offset-2"
          >
            La règle
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            <span className="sr-only"> (impots.gouv.fr, nouvel onglet)</span>
          </a>
        </p>
      )}
    </>
  );
};

export const WithholdingCard: React.FC<Props> = ({ payslips, donations, fiscalConfig, onOpenPayslips }) => {
  const { check, current } = useMemo(() => {
    const thisYear = clockDate().getFullYear();
    const now = withholdingCheck(payslips, donations, fiscalConfig, thisYear);
    // En début d'année, celle qui vient de finir : c'est elle qui se règle l'été prochain.
    const last = isFullCheck(now) ? null : withholdingCheck(payslips, donations, fiscalConfig, thisYear - 1);
    return last && isFullCheck(last) ? { check: last, current: false } : { check: now, current: true };
  }, [payslips, donations, fiscalConfig]);
  return (
    <Card id="withholding" title={`Impôt à la source ${check.year}`} icon={Percent} className="scroll-mt-20">
      {isFullCheck(check) ? (
        <Result c={check} current={current} />
      ) : (
        <>
          <p className="text-sm text-on-surface-variant">
            Pécule compare l'impôt retenu sur vos fiches de paie à celui que vous devrez vraiment. Il lui faut{' '}
            {WITHHOLDING_MIN_MONTHS} fiches de {check.year} avec le net imposable et l'impôt prélevé
            {check.months > 0 ? ` ; vous en avez ${check.months}` : ''}.
          </p>
          <Button variant="text" onClick={onOpenPayslips} className="mt-2 -ml-3 max-sm:h-12">
            Mes fiches de paie
          </Button>
        </>
      )}
      <div className="mt-3">
        <Disclosure title="Comment c'est calculé" appearance="inline" headingLevel={4}>
          <ul className="list-disc pl-5 space-y-1 text-sm text-on-surface-variant">
            <li>Vos salaires seulement, pour une personne seule, avec le barème enregistré dans les Paramètres.</li>
            <li>Un mois sans fiche compte comme votre mois habituel : une prime n'est pas répétée.</li>
            <li>Les intérêts imposables, les frais réels et les autres revenus ne sont pas comptés.</li>
          </ul>
        </Disclosure>
      </div>
    </Card>
  );
};
