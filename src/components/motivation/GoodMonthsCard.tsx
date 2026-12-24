// Carte « Bons mois » de l'Accueil : la série, le joker de l'année, les derniers mois d'épargne
// (« Novembre : bon mois ») et le prochain jalon. Le mois en cours face au seuil est sur la jauge
// unique de la carte « Épargne de novembre » (dashboard/SavingsCard) : plus deux jauges du même
// montant.
// Ton positif : on montre ce qui est acquis, jamais la menace de perdre la série.
import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Check, Flag, Hourglass, Minus, ShieldCheck, Sparkles } from 'lucide-react';
import type { GoodMonthsSummary, Milestone, MonthResult } from '../../lib/motivation';
import { parseISODate } from '../../lib/dates';
import { formatEUR } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Button, Card } from '../ui';
import { MilestonesSheet } from './MilestonesSheet';
import { deMonth, payMonthName } from './text';

interface GoodMonthsCardProps {
  summary: GoodMonthsSummary;
  today: string;
  milestones: Milestone[];
  next?: Milestone;
  /** Jalons atteints pas encore montrés (célébrés une seule fois). */
  fresh: Milestone[];
  onAcknowledge?: () => void;
  /** Dates estimées des jalons, calculées seulement quand la feuille s'ouvre. */
  forecastMilestones?: () => { dates: Record<string, string>; monthPlan: number };
}

type Status = 'good' | 'joker' | 'missed' | 'pending';
const statusOf = (m: MonthResult): Status => (m.good ? 'good' : m.inProgress ? 'pending' : m.joker ? 'joker' : 'missed');
const STATUS: Record<Status, { label: string; icon: React.ComponentType<{ className?: string }>; dot: string }> = {
  good: { label: 'bon mois', icon: Check, dot: 'bg-primary text-on-primary' },
  joker: { label: 'joker utilisé', icon: ShieldCheck, dot: 'bg-tertiary-container text-on-tertiary-container' },
  missed: { label: 'raté', icon: Minus, dot: 'border border-outline text-on-surface-variant' },
  pending: { label: 'en cours', icon: Hourglass, dot: 'border-2 border-dashed border-primary text-primary' },
};

export const GoodMonthsCard: React.FC<GoodMonthsCardProps> = ({ summary, today, milestones, next, fresh, onAcknowledge, forecastMilestones }) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const forecast = useMemo(() => (sheetOpen ? forecastMilestones?.() : undefined), [sheetOpen, forecastMilestones]);
  const { streak, bestStreak, months, jokersUsed } = summary;
  const year = Number(today.slice(0, 4));
  // Le joker appartient à l'année du mois d'épargne (lib/motivation).
  const jokerMonth = months.find(m => m.joker && m.key.startsWith(String(year)));
  // Région d'annonce présente dès le montage et remplie juste après : un lecteur d'écran
  // n'annonce pas une région role="status" insérée déjà pleine.
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    const t = window.setTimeout(() => setMounted(true), 100);
    return () => window.clearTimeout(t);
  }, []);
  const celebrating = mounted && fresh.length > 0;
  useEffect(() => { if (celebrating) haptic('milestone'); }, [celebrating]);

  return (
    <Card title="Bons mois" icon={CalendarCheck}>
      <div role="status">
        {mounted && fresh.length > 0 && (
          <div className="mb-4 -mt-1 p-3 rounded-xl bg-tertiary-container text-on-tertiary-container flex flex-wrap items-center gap-x-3 gap-y-2">
            <Sparkles className="w-4 h-4 shrink-0" aria-hidden="true" />
            <p className="flex-1 min-w-40 text-sm">
              <span className="font-medium">Nouveau jalon : </span>
              {fresh.map(m => m.title).join(', ')}.
            </p>
            {onAcknowledge && <Button variant="text" size="sm" className="text-on-tertiary-container! enabled:hover:bg-on-tertiary-container/8!" onClick={onAcknowledge}>Merci</Button>}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 text-sm">
        <p className="text-on-surface">
          <span className="font-medium">{streak > 0 ? `Série : ${streak} ${streak > 1 ? 'bons mois' : 'bon mois'}` : 'Série : elle démarre au prochain bon mois'}</span>
          {bestStreak > 0 && <span className="text-on-surface-variant"> · record {bestStreak}</span>}
        </p>
        <p className="text-on-surface-variant flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          {jokersUsed.includes(String(year))
            ? `Joker ${year} utilisé${jokerMonth ? ` pour l'épargne ${deMonth(payMonthName(jokerMonth.key, year))}` : ''} : votre série a continué.`
            : `Joker ${year} disponible : un mois plus difficile ne coupe pas la série.`}
        </p>
      </div>

      {months.length > 0 && (
        <div className="mt-4">
          <ol aria-label="Derniers mois d'épargne" className="flex flex-wrap gap-x-1.5 gap-y-2">
            {months.map(m => {
              const s = statusOf(m);
              const { icon: Icon, dot, label } = STATUS[s];
              const name = payMonthName(m.key, year);
              const text = `${name.charAt(0).toUpperCase()}${name.slice(1)} : ${label}, ${formatEUR(m.saved, 0)}`;
              return (
                <li key={m.key} className="flex flex-col items-center gap-1 w-9" title={text}>
                  <span className={`w-7 h-7 rounded-full flex items-center justify-center ${dot}`} aria-hidden="true">
                    <Icon className="w-3.5 h-3.5" />
                  </span>
                  <span className="text-xs text-on-surface-variant" aria-hidden="true">{parseISODate(`${m.key}-01`).toLocaleDateString('fr-FR', { month: 'short' })}</span>
                  <span className="sr-only">{text}</span>
                </li>
              );
            })}
          </ol>
          <p className="mt-2 text-xs text-on-surface-variant flex flex-wrap gap-x-3 gap-y-1" aria-hidden="true">
            {(['good', 'joker', 'missed', 'pending'] as Status[]).filter(s => months.some(m => statusOf(m) === s)).map(s => {
              const { icon: Icon, label } = STATUS[s];
              return <span key={s} className="inline-flex items-center gap-1"><Icon className="w-3 h-3" /> {label}</span>;
            })}
          </p>
        </div>
      )}

      <div className="mt-4 pt-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
        {next ? (
          <p className="text-sm text-on-surface-variant min-w-0 flex items-center gap-1.5">
            <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>Prochain jalon : <span className="text-on-surface font-medium">{next.title}</span> <span className="tabular-nums">{Math.round((next.progress ?? 0) * 100)} %</span></span>
          </p>
        ) : <span />}
        <Button variant="tonal" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">Voir vos jalons</Button>
      </div>

      <MilestonesSheet open={sheetOpen} onClose={() => setSheetOpen(false)} milestones={milestones} forecast={forecast} />
    </Card>
  );
};
