// Impôts › Calendrier fiscal (ex-« Horloge fiscale » du Pilotage) : quand chaque PEA, PEE ou
// assurance-vie devient disponible.
import React, { useMemo } from 'react';
import type { FiscalConfig, SavingsAccount } from '../types';
import { computeFiscalClock, FISCAL_STATUS_LABEL, fiscalClockSummary, type FiscalClockItem } from '../lib/fiscalClock';
import { shortDay } from '../lib/format';
import { Hourglass, Lock, Unlock, type LucideIcon } from 'lucide-react';
import { Badge, Card, EmptyState, PageHeader } from './ui';

/** Un cadenas fermé seulement pour ce qui ne peut pas sortir. */
const ICON: Record<FiscalClockItem['status'], LucideIcon> = { free: Unlock, tax: Hourglass, locked: Lock };

const FiscalClock: React.FC<{ items: FiscalClockItem[] }> = ({ items }) => {
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState icon={Hourglass} title="Aucune échéance pour l'instant">
          Les PEA, PEE et assurances vie apparaissent ici dès que leur date d'ouverture est notée.
        </EmptyState>
      </Card>
    );
  }
  return (
    <div className="space-y-6">
      <p className="text-base text-on-surface">{fiscalClockSummary(items)}</p>
      <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4" aria-label="Échéances fiscales">
        {items.map(item => (
          <li
            key={item.id}
            className="rounded-2xl border border-outline-variant bg-surface-container-lowest dark:bg-surface-container-low p-5 text-on-surface flex flex-col gap-3"
          >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <h3 className="min-w-0 break-words text-base font-medium text-on-surface">{item.name}</h3>
              <Badge tone={item.status === 'free' ? 'gain' : 'neutral'} icon={ICON[item.status]}>
                {FISCAL_STATUS_LABEL[item.status]}
              </Badge>
            </div>
            {item.type && <p className="text-xs text-on-surface-variant">{item.type}</p>}
            {item.note && <p className="text-sm text-on-surface-variant">{item.note}</p>}
            {item.status !== 'free' && (
              <p className="mt-auto pt-3 border-t border-outline-variant text-sm text-on-surface tabular-nums">
                {item.date ? (
                  <>
                    <time dateTime={item.date} className="whitespace-nowrap">
                      {shortDay(item.date, true)}
                    </time>
                    , <span className="whitespace-nowrap">dans {item.timeLeft}</span>
                  </>
                ) : (
                  'Date inconnue'
                )}
              </p>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
};

/** Onglet « Calendrier fiscal » de l'écran Impôts. */
export const FiscalCalendar: React.FC<{ accounts: SavingsAccount[]; fiscalConfig: FiscalConfig }> = ({
  accounts,
  fiscalConfig,
}) => {
  const items = useMemo(() => computeFiscalClock(accounts, fiscalConfig), [accounts, fiscalConfig]);
  return (
    <div className="animate-fade-in">
      <PageHeader
        title="Calendrier fiscal"
        subtitle="Quand vos PEA, PEE et assurances vie se retirent sans surcoût d'impôt."
      />
      <FiscalClock items={items} />
    </div>
  );
};
