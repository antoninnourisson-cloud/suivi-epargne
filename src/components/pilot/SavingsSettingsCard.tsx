// Réglages de la paie › Épargne : montant visé, répartition entre les comptes, livrets.
import { Info, PieChart, PiggyBank } from 'lucide-react';
import type { FiscalConfig, SavingsAccount } from '../../types';
import { NumberInput } from '../NumberInput';
import { SavingsSplitEditor } from '../SavingsSplitEditor';
import { formatEUR } from '../../lib/format';
import { fixedSavingsNote } from '../../lib/pilotView';
import type { PayAllocation } from '../../lib/payDistribution';
import { SegmentedButton, TextField } from '../ui';
import { Disclosure } from './Disclosure';
import { BookletFill } from './BookletFill';
import { useFixedSavings } from './useFixedSavings';
import { savingsSummaryOf, shownTarget, type bookletStatsOf } from './pilotModel';
import type { PilotConfig, PatchPilotConfig } from './pilotConfig';

export const SavingsSettingsCard = ({
  accounts,
  config,
  onPatchConfig,
  fiscalConfig,
  allocation,
  customSplit,
  firstPlaced,
  bookletStats,
}: {
  accounts: SavingsAccount[];
  config: PilotConfig;
  onPatchConfig: PatchPilotConfig;
  fiscalConfig: FiscalConfig;
  allocation: PayAllocation;
  customSplit: boolean;
  /** Premier compte que la répartition automatique remplit. */
  firstPlaced: string | undefined;
  bookletStats: ReturnType<typeof bookletStatsOf>;
}) => {
  const { paydayAmount, savingsSplit, savingsSplitFrom } = config;
  const setPaydayAmount = (paydayAmount: number | undefined) => onPatchConfig({ paydayAmount });
  const onSavingsSplitChange = (split: { accountId: string; pct: number }[] | undefined, from: string | undefined) =>
    onPatchConfig({ savingsSplit: split, savingsSplitFrom: from });
  const computedTarget = shownTarget(allocation.computedTarget);
  const {
    paydayLocal,
    setPaydayLocal,
    paydayUnreadable,
    setPaydayUnreadable,
    paydayBeforeFocusRef,
    paydayFocusedRef,
    fixedMode,
    chooseSavingsMode,
  } = useFixedSavings(paydayAmount, setPaydayAmount, computedTarget);
  const fixedNote = fixedSavingsNote(allocation);
  const savingsSummary = savingsSummaryOf(allocation.target, customSplit, firstPlaced);

  return (
    <Disclosure appearance="plain" headingLevel={4} title="Épargne" icon={PiggyBank} summary={savingsSummary}>
      <p className="text-sm font-medium text-on-surface-variant mb-2">Épargne visée par paie</p>
      <SegmentedButton
        label="Épargne visée par paie"
        options={[
          { value: 'computed', label: `Calculée (${formatEUR(computedTarget, 0)})` },
          { value: 'fixed', label: 'Montant fixe' },
        ]}
        value={fixedMode ? 'fixed' : 'computed'}
        onChange={chooseSavingsMode}
      />
      <p className="mt-2 text-sm text-on-surface-variant max-w-xl">
        {fixedMode
          ? "Le même montant à chaque paie, à la place du calcul. Une prime et ce qui reste du mois dernier s'y ajoutent toujours."
          : "Paie habituelle, moins les virements fixes, l'épargne projets et le solde de départ du mois. Une prime et ce qui reste du mois dernier s'y ajoutent."}
      </p>
      {fixedMode && (
        <div
          className="mt-3 max-w-56"
          onFocusCapture={() => {
            if (!paydayFocusedRef.current) {
              paydayFocusedRef.current = true;
              paydayBeforeFocusRef.current = paydayLocal;
            }
          }}
          onBlurCapture={() => {
            paydayFocusedRef.current = false;
          }}
        >
          <TextField
            label="Montant fixe par paie"
            render={p => (
              <NumberInput
                id={p.id}
                describedBy={p.describedBy}
                invalid={p.invalid}
                value={paydayLocal ?? Number.NaN}
                min={0}
                suffix="€"
                placeholder={formatEUR(computedTarget, 0)}
                unreadableExample="600"
                onChange={v => {
                  setPaydayUnreadable(undefined);
                  setPaydayLocal(v);
                  setPaydayAmount(v);
                }}
                proposal={{
                  typed: paydayLocal !== undefined,
                  unreadable: paydayUnreadable,
                  onEmpty: () => {
                    setPaydayUnreadable(undefined);
                    setPaydayLocal(undefined);
                    setPaydayAmount(undefined);
                    paydayBeforeFocusRef.current = undefined;
                  },
                  onUnreadable: text => {
                    setPaydayUnreadable(text);
                    setPaydayLocal(paydayBeforeFocusRef.current);
                    setPaydayAmount(paydayBeforeFocusRef.current);
                  },
                }}
                className={`${p.className} tabular-nums`}
              />
            )}
          />
        </div>
      )}
      {fixedNote && (
        <p className="mt-3 text-sm text-on-tertiary-container bg-tertiary-container rounded-xl p-3 flex items-start gap-2 max-w-xl">
          <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" /> {fixedNote}
        </p>
      )}

      <h5 className="mt-6 mb-2 text-sm font-medium text-on-surface flex items-center gap-2">
        <PieChart className="w-4 h-4 text-on-surface-variant" aria-hidden="true" /> Répartition entre les comptes
      </h5>
      <SavingsSplitEditor
        accounts={accounts}
        split={savingsSplit}
        from={savingsSplitFrom}
        sampleAmount={allocation.savings}
        fiscalConfig={fiscalConfig}
        onChange={onSavingsSplitChange}
      />
      <BookletFill booklets={bookletStats} className="mt-6 pt-4 border-t border-outline-variant" />
    </Disclosure>
  );
};
