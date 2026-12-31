// Carte « Bons mois » de l'Accueil : la série, le joker de l'année, les derniers mois d'épargne
// (« Novembre : bon mois ») et le prochain jalon. Le mois en cours face au seuil est sur la jauge
// unique de la carte « Épargne de novembre » (dashboard/SavingsCard) : plus deux jauges du même
// montant.
// Ton positif : on montre ce qui est acquis, jamais la menace de perdre la série.
import React, { useEffect, useMemo, useState } from 'react';
import { CalendarCheck, Coffee, Flag, ShieldCheck, Sparkles } from 'lucide-react';
import type { GoodMonthsSummary, Milestone } from '../../lib/motivation';
import { haptic } from '../../lib/haptics';
import { Button, Card } from '../ui';
import { MilestonesSheet, type MilestoneForecastView } from './MilestonesSheet';
import { MonthsSprout } from './MonthsSprout';
import { deMonth, payMonthName } from './text';

interface GoodMonthsCardProps {
  summary: GoodMonthsSummary;
  today: string;
  milestones: Milestone[];
  next?: Milestone;
  /** Jalons atteints pas encore montrés (célébrés une seule fois). */
  fresh: Milestone[];
  onAcknowledge?: () => void;
  /** Répits encore disponibles l'année du mois en cours, et la prise ou l'annulation du répit. */
  respiteLeft?: number;
  onSetRespite?: (key: string, on: boolean) => void;
  /** Dates estimées des jalons, calculées seulement quand la feuille s'ouvre. */
  forecastMilestones?: () => MilestoneForecastView;
}

export const GoodMonthsCard: React.FC<GoodMonthsCardProps> = ({
  summary,
  today,
  milestones,
  next,
  fresh,
  onAcknowledge,
  respiteLeft = 0,
  onSetRespite,
  forecastMilestones,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const forecast = useMemo(() => (sheetOpen ? forecastMilestones?.() : undefined), [sheetOpen, forecastMilestones]);
  const { streak, bestStreak, months, jokersUsed, current } = summary;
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
  useEffect(() => {
    if (celebrating) haptic('milestone');
  }, [celebrating]);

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
            {onAcknowledge && (
              <Button
                variant="text"
                size="sm"
                className="text-on-tertiary-container! enabled:hover:bg-on-tertiary-container/8!"
                onClick={onAcknowledge}
              >
                Merci
              </Button>
            )}
          </div>
        )}
      </div>

      <div className="flex flex-col gap-1 text-sm">
        <p className="text-on-surface">
          <span className="font-medium">
            {streak > 0
              ? `Série : ${streak} ${streak > 1 ? 'bons mois' : 'bon mois'}`
              : 'Série : elle démarre au prochain bon mois'}
          </span>
          {bestStreak > 0 && <span className="text-on-surface-variant"> · record {bestStreak}</span>}
        </p>
        <p className="text-on-surface-variant flex items-center gap-1.5">
          <ShieldCheck className="w-4 h-4 shrink-0" aria-hidden="true" />
          {jokersUsed.includes(String(year))
            ? `Joker ${year} utilisé${jokerMonth ? ` pour l'épargne ${deMonth(payMonthName(jokerMonth.key, year))}` : ''} : votre série a continué.`
            : `Joker ${year} disponible : un mois plus difficile ne coupe pas la série.`}
        </p>
      </div>

      {months.length > 0 && <MonthsSprout months={months} year={year} />}

      {current &&
        onSetRespite &&
        !current.good &&
        (current.respite ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 text-sm">
            <p className="flex-1 min-w-48 text-on-surface">
              <Coffee className="inline w-4 h-4 mr-1 align-text-bottom text-secondary" aria-hidden="true" />
              Répit en {payMonthName(current.key, year)} : la série continue, et les rappels d'épargne se taisent
              jusqu'à la prochaine paie.
            </p>
            <Button variant="text" className="h-12! -ml-3" onClick={() => onSetRespite(current.key, false)}>
              Annuler le répit
            </Button>
          </div>
        ) : (
          respiteLeft > 0 && (
            <Button
              variant="text"
              className="mt-1 h-12! -ml-3 text-left"
              onClick={() => onSetRespite(current.key, true)}
            >
              <Coffee className="w-4 h-4 shrink-0" aria-hidden="true" /> Mois difficile ? Prendre un répit (
              {respiteLeft} {respiteLeft > 1 ? 'restants' : 'restant'} en {current.key.slice(0, 4)})
            </Button>
          )
        ))}

      <div className="mt-4 pt-4 border-t border-outline-variant flex flex-wrap items-center justify-between gap-3">
        {next ? (
          <p className="text-sm text-on-surface-variant min-w-0 flex items-center gap-1.5">
            <Flag className="w-4 h-4 shrink-0" aria-hidden="true" />
            <span>
              Prochain jalon : <span className="text-on-surface font-medium">{next.title}</span>{' '}
              <span className="tabular-nums">{Math.round((next.progress ?? 0) * 100)} %</span>
            </span>
          </p>
        ) : (
          <span />
        )}
        <Button variant="tonal" onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
          Voir vos jalons
        </Button>
      </div>

      <MilestonesSheet
        open={sheetOpen}
        onClose={() => setSheetOpen(false)}
        milestones={milestones}
        forecast={forecast}
      />
    </Card>
  );
};
