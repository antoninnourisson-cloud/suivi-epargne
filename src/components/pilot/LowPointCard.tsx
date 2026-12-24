// « Avant la paie » (Pilotage › Ce mois) : le solde le plus bas du compte courant d'ici la
// prochaine paie, ce qui est compté, et le plancher sous lequel prévenir (lib/lowPoint).
import React, { useMemo } from 'react';
import { TrendingDown } from 'lucide-react';
import type { GlobalAppData } from '../../types';
import { localTodayISO, parseISODate } from '../../lib/dates';
import { formatEUR, frenchDay } from '../../lib/format';
import { computeLowPoint, lowPointFloor } from '../../lib/lowPoint';
import { NumberInput } from '../NumberInput';
import { Button, Card, MoneyText, TextField } from '../ui';
import { Disclosure } from './Disclosure';

const day = (iso: string) => frenchDay(parseISODate(iso));

export const LowPointCard: React.FC<{ doc: GlobalAppData; onFloor: (floor: number) => void; onUpdateBalance: () => void }> = ({ doc, onFloor, onUpdateBalance }) => {
  const today = localTodayISO();
  const p = useMemo(() => computeLowPoint(doc, today), [doc, today]);
  if (!p) return null;
  const floor = lowPointFloor(doc.config);
  const under = !p.stale && p.low < floor;
  return (
    <Card title="Avant la paie" icon={TrendingDown} data-testid="low-point">
      {p.stale ? (
        <>
          <p className="text-sm text-on-surface-variant">Dernier solde de {p.account.name} : le {day(p.checkedOn)}. Notez celui d'aujourd'hui pour voir ce qu'il restera avant la paie.</p>
          <Button variant="tonal" className="mt-3 max-sm:h-12" onClick={onUpdateBalance}>Noter le solde</Button>
        </>
      ) : (
        <>
          <p className="text-base text-on-surface">
            {p.lines.length === 0
              ? <>Rien de prévu d'ici la paie du {day(p.payOn)} : {p.account.name} reste à <MoneyText value={p.balance} className="font-medium" />.</>
              : <>Le plus bas sera <MoneyText value={p.low} className={`font-medium ${under ? 'text-error' : ''}`} /> le {day(p.lowOn)}, {p.daysBeforePay > 1 ? `${p.daysBeforePay} jours` : 'la veille'}{p.daysBeforePay > 1 ? ' avant' : ' de'} la paie.</>}
          </p>
          {under && <p role="status" className="mt-2 text-sm font-medium text-error">{floor > 0 ? `Sous votre plancher de ${formatEUR(floor, 0)}.` : 'Ce serait un découvert.'}</p>}
          <p className="mt-2 text-sm text-on-surface-variant">
            À partir de {formatEUR(p.balance)} notés le {day(p.checkedOn)}. Vos achats par carte ne sont pas connus : il restera sans doute moins.
            {p.elsewhere.length > 0 && <> Pas comptés, car prélevés ailleurs : {p.elsewhere.join(', ')}.</>}
          </p>
          <div className="mt-3">
            <Disclosure appearance="inline" headingLevel={4} title={p.lines.length > 0 ? 'Ce qui est compté' : 'Me prévenir si ça descend trop'} summary={p.lines.length > 0 ? `${p.lines.length} ${p.lines.length > 1 ? 'mouvements' : 'mouvement'}` : undefined}>
              {p.lines.length > 0 && (
                <ul className="divide-y divide-outline-variant text-sm">
                  {p.lines.map((l, i) => (
                    <li key={i} className="flex items-baseline justify-between gap-3 py-2">
                      <span className="min-w-0 text-on-surface">{l.label} <span className="text-on-surface-variant">· {day(l.date)}</span></span>
                      <MoneyText value={l.amount} signed className="shrink-0" />
                    </li>
                  ))}
                </ul>
              )}
              <div className="mt-3 max-w-xs">
                <TextField label="Me prévenir sous" supporting="0 € : seulement en cas de découvert."
                  render={f => <NumberInput id={f.id} describedBy={f.describedBy} className={`${f.className} tabular-nums`} value={floor} onChange={onFloor} min={0} suffix="€" />} />
              </div>
            </Disclosure>
          </div>
        </>
      )}
    </Card>
  );
};
