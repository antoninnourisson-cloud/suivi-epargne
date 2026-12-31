// Impôts : calendrier fiscal, agenda, dons et déclaration.
import { FiscalCalendar, Agenda, Donations, Lazy, WithholdingCard, TaxReturnHelper } from '../screens';
import { isView } from '../../navigation';
import { openSettingsSection } from '../../components/settings/sections';
import type { RouteProps } from './context';

export const CalendarRoute = ({ ctx }: RouteProps) => {
  const { doc } = ctx.data;
  return <FiscalCalendar accounts={doc.accounts} fiscalConfig={doc.fiscalConfig} />;
};

export const AgendaRoute = ({ ctx }: RouteProps) => {
  const { derived, setView } = ctx;
  return (
    <Agenda
      data={derived.fullData}
      onOpen={v => {
        if (!isView(v)) return;
        if (v === 'settings') openSettingsSection('fiscal');
        setView(v);
      }}
    />
  );
};

export const DonationsRoute = ({ ctx }: RouteProps) => {
  const { data, derived, setView } = ctx;
  const { doc } = data;
  const c = doc.config;
  return (
    <Donations
      donations={doc.donations}
      onUpdate={data.setDonations}
      pickerApiKey={c.pickerApiKey ?? ''}
      taxEstimates={derived.taxEstimates}
      ceiling75={doc.fiscalConfig.donation75Ceiling}
      withholdingSlot={
        <Lazy>
          <WithholdingCard
            payslips={doc.payslips}
            donations={doc.donations}
            fiscalConfig={doc.fiscalConfig}
            onOpenPayslips={() => setView('payslips')}
          />
        </Lazy>
      }
      taxHelper={
        <Lazy>
          <TaxReturnHelper
            data={derived.fullData}
            taxEstimates={derived.taxEstimates}
            allowanceRate={doc.fiscalConfig.standardAllowance}
            allowanceCap={doc.fiscalConfig.standardAllowanceCap}
            ceiling75={doc.fiscalConfig.donation75Ceiling}
          />
        </Lazy>
      }
    />
  );
};
