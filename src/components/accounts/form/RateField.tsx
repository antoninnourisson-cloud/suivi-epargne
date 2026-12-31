// Fiche d'un compte : le taux (servi ou supposé), son explication et sa date d'effet.
import { History } from 'lucide-react';
import { AccountType, type SavingsAccount } from '../../../types';
import { NumberInput } from '../../NumberInput';
import { rateOn } from '../../../lib/finance';
import { nextRateText } from '../../../lib/rateChanges';
import { formatRate } from '../../../lib/format';
import { OBSERVED_RATE_CAP, OBSERVED_RATE_FLOOR, OBSERVED_RATE_MIN_YEARS } from '../../../lib/performance';
import { TextField } from '../../ui';
import type { AccountDraft } from './useAccountDraft';

export const RateField = ({ draft, initialData }: { draft: AccountDraft; initialData?: SavingsAccount }) => {
  const {
    type,
    market,
    assumedRateField,
    interestRateVal,
    setInterestRateVal,
    rateUnreadable,
    setRateUnreadable,
    rateChanged,
    rateEffectiveDate,
    setRateEffectiveDate,
    observedText,
    upcoming,
    today,
    touch,
  } = draft;
  const historyCount = initialData?.rateHistory?.length ?? 0;
  const historyNote =
    historyCount > 0 ? (
      <span className="inline-flex items-center gap-1">
        <History className="w-3.5 h-3.5" aria-hidden="true" /> {historyCount} changement(s) de taux gardé(s)
      </span>
    ) : null;
  const rateSupporting = assumedRateField ? (
    <>
      Hypothèse pour les projections, pas une promesse.{observedText ? ` ${observedText}` : ''}{' '}
      {type === AccountType.CRYPTO
        ? "Laissé vide, la projection compte 0 % et le signale : la performance passée d'une crypto varie trop pour servir d'hypothèse."
        : `Laissé vide, Pécule prend la performance observée après ${OBSERVED_RATE_MIN_YEARS} ans de suivi (ramenée entre ${formatRate(OBSERVED_RATE_FLOOR)} et +${formatRate(OBSERVED_RATE_CAP)} par an) ; en attendant, la projection le signale.`}
    </>
  ) : type === AccountType.ASSURANCE_VIE ? (
    <>
      Taux annoncé chaque année par l'assureur (déjà net de frais, avant prélèvements sociaux) ; vide pour des unités de
      compte seules.{observedText ? ` ${observedText}` : ''} {historyNote}
    </>
  ) : upcoming && initialData ? (
    <>
      Aujourd'hui {formatRate(rateOn(initialData, today))}, puis {nextRateText(upcoming, today)}. {historyNote}
    </>
  ) : (
    (historyNote ?? undefined)
  );

  return (
    <div>
      <TextField
        label={
          assumedRateField
            ? 'Rendement annuel supposé'
            : type === AccountType.ASSURANCE_VIE
              ? 'Taux servi (fonds euros)'
              : upcoming
                ? 'Dernier taux noté'
                : 'Taux actuel'
        }
        supporting={rateSupporting}
        render={p => (
          <NumberInput
            id={p.id}
            describedBy={p.describedBy}
            invalid={p.invalid}
            value={interestRateVal ?? Number.NaN}
            min={0}
            max={20}
            maxMessage="Le taux doit être compris entre 0 et 20 %."
            unreadableMessage="Taux non reconnu : écrivez par exemple 2,5."
            decimals={4}
            suffix="%"
            placeholder={market ? 'Vide : performance observée' : '0'}
            onChange={v => {
              setRateUnreadable(undefined);
              setInterestRateVal(v);
              touch('interestRate');
            }}
            proposal={{
              typed: interestRateVal !== null,
              unreadable: rateUnreadable,
              onEmpty: () => {
                setRateUnreadable(undefined);
                setInterestRateVal(null);
                touch('interestRate');
              },
              onUnreadable: text => {
                setRateUnreadable(text);
                touch('interestRate');
              },
            }}
            className={`${p.className} tabular-nums`}
          />
        )}
      />
      {rateChanged && (
        <TextField
          className="mt-3"
          label="Nouveau taux à partir du"
          type="date"
          value={rateEffectiveDate}
          onChange={e => {
            setRateEffectiveDate(e.target.value);
            touch('interestRate');
          }}
        />
      )}
    </div>
  );
};
