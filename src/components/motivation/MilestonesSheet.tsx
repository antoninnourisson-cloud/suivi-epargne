// Feuille « Vos jalons » : chaque jalon, atteint ou non, avec son avancement. Sobre : pas
// d'animation ni de son, l'état est toujours écrit (jamais porté par la seule couleur).
import React from 'react';
import { Check, Flag } from 'lucide-react';
import type { Milestone } from '../../lib/motivation';
import { formatEUR, formatPeriod, progressPct } from '../../lib/format';
import { Modal } from '../Modal';
import { Button, SheetHeader } from '../ui';

export interface MilestoneForecastView {
  dates: Record<string, string>;
  monthPlan: number;
  /** Vos mensualités de prêt déduites de ces dates (loanOutText de lib/loan). */
  loanText?: string;
}

interface MilestonesSheetProps {
  open: boolean;
  onClose: () => void;
  milestones: Milestone[];
  /** Mois estimé de chaque jalon en euros ('AAAA-MM') et épargne mensuelle qui le donne. */
  forecast?: MilestoneForecastView;
}

export const MilestonesSheet: React.FC<MilestonesSheetProps> = ({ open, onClose, milestones, forecast }) => {
  const achieved = milestones.filter(m => m.achieved).length;
  // Celles du prêt viennent de son échéancier : elles ne dépendent d'aucune estimation.
  const estimated = Object.keys(forecast?.dates ?? {}).some(id => !id.startsWith('loan-'));
  return (
    <Modal open={open} onClose={onClose} label="Vos jalons" variant="sheet" className="max-w-lg p-6">
      <SheetHeader
        title="Vos jalons"
        subtitle={`${achieved} atteint${achieved > 1 ? 's' : ''} sur ${milestones.length}`}
        onClose={onClose}
      />
      <ul className="mt-5 space-y-2">
        {milestones.map(m => {
          const pct = m.achieved ? 100 : Math.min(99, progressPct(m.progress ?? 0));
          const date = forecast?.dates[m.id];
          return (
            <li
              key={m.id}
              className={`p-4 rounded-xl ${m.achieved ? 'bg-secondary-container text-on-secondary-container' : 'bg-surface-container-low dark:bg-surface-container'}`}
            >
              <div className="flex items-start gap-3">
                <span
                  className={`w-8 h-8 shrink-0 rounded-full flex items-center justify-center ${m.achieved ? 'bg-primary text-on-primary' : 'border border-outline text-on-surface-variant'}`}
                >
                  {m.achieved ? (
                    <Check className="w-4 h-4" aria-hidden="true" />
                  ) : (
                    <Flag className="w-4 h-4" aria-hidden="true" />
                  )}
                </span>
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-on-surface flex flex-wrap items-baseline justify-between gap-x-3">
                    <span>{m.title}</span>
                    <span className="text-xs font-medium text-on-surface-variant tabular-nums">
                      {m.achieved ? 'Atteint' : m.progress !== undefined ? `${pct} %` : 'À venir'}
                    </span>
                  </p>
                  <p className="text-sm text-on-surface-variant mt-0.5">{m.detail}</p>
                  {!m.achieved && date && (
                    <p className="mt-0.5 text-sm font-medium text-primary">Vers {formatPeriod(date)}</p>
                  )}
                  {!m.achieved && m.progress !== undefined && (
                    <div
                      className="mt-2 h-1.5 rounded-full bg-surface-container-highest overflow-hidden"
                      role="progressbar"
                      aria-label={m.title}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={pct}
                    >
                      <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
                    </div>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
      {forecast && estimated && (
        <p className="mt-4 text-xs text-on-surface-variant">
          Dates estimées en gardant {formatEUR(forecast.monthPlan, 0)} d'épargne par mois et les taux d'aujourd'hui
          {forecast.loanText ? ` ; ${forecast.loanText}` : ''}. Elles peuvent avancer ou reculer.
        </p>
      )}
      <div className="mt-5 flex justify-end">
        <Button variant="tonal" onClick={onClose}>
          Fermer
        </Button>
      </div>
    </Modal>
  );
};
