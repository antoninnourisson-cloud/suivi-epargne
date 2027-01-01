// « Mettre dans Google Agenda » (Analyses › Agenda) : un lien par rendez-vous. Pécule ne se connecte
// pas à l'agenda (aucune autorisation de plus) : Google Agenda s'ouvre déjà rempli.
import React, { useMemo, useState } from 'react';
import { CalendarPlus, Check } from 'lucide-react';
import type { GlobalAppData } from '../../types';
import { calendarDates, googleCalendarUrl } from '../../lib/calendarLinks';
import { parseISODate } from '../../lib/dates';
import { frenchDay, longDay, ordinalDay } from '../../lib/format';
import { Modal } from '../Modal';
import { SheetHeader } from '../ui';

interface Props {
  data: GlobalAppData;
  today: Date;
  onClose: () => void;
}

export const CalendarSheet: React.FC<Props> = ({ data, today, onClose }) => {
  const dates = useMemo(() => calendarDates(data, today), [data, today]);
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  return (
    <Modal open onClose={onClose} label="Mettre dans Google Agenda" variant="sheet" className="sm:max-w-lg p-4 sm:p-6">
      <SheetHeader
        title="Mettre dans Google Agenda"
        subtitle="Touchez une date : Google Agenda s'ouvre, déjà rempli. Choisissez l'alarme, puis enregistrez. Le titre et la date partent chez Google, jamais les montants."
        onClose={onClose}
      />
      <ul className="divide-y divide-outline-variant">
        {dates.map(d => {
          const key = `${d.date} ${d.title}`,
            done = opened.has(key),
            Icon = done ? Check : CalendarPlus;
          return (
            <li key={key}>
              <a
                href={googleCalendarUrl(d)}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setOpened(s => new Set(s).add(key))}
                className="min-h-14 py-2 flex items-center gap-3 rounded-xl hover:bg-on-surface/8"
              >
                <span className="flex-1 min-w-0">
                  <span className="block text-base text-on-surface break-words">{d.title}</span>
                  <span className="block text-sm text-on-surface-variant">
                    {d.everyMonthOn ? `Chaque mois, le ${ordinalDay(d.everyMonthOn)}` : longDay(d.date)}
                    {done && ' · déjà ouvert'}
                  </span>
                  {d.everyMonthOn && (
                    <span className="block text-sm text-on-surface-variant">
                      Si le {ordinalDay(d.everyMonthOn)} tombe un week-end ou un jour férié, la paie arrive avant
                      {d.nextOn ? <> : la prochaine est prévue le {frenchDay(parseISODate(d.nextOn))}</> : null}.
                    </span>
                  )}
                </span>
                <Icon className="w-6 h-6 shrink-0 text-primary" aria-hidden="true" />
                <span className="sr-only"> (nouvel onglet)</span>
              </a>
            </li>
          );
        })}
      </ul>
      <p className="mt-4 text-xs text-on-surface-variant">
        Si une date change dans Pécule, elle ne change pas toute seule dans votre agenda.
      </p>
    </Modal>
  );
};
