// Les bons mois. Sur l'Accueil, une ligne (GoodMonthsLine) : la série, la pousse, un jalon tout juste
// atteint. Dans « Plus de détails » (GoodMonthsCard) : le joker de l'année, les derniers mois
// (« Novembre : bon mois »), le répit et le prochain jalon. Le mois en cours face au seuil est sur la jauge
// unique de la carte « Épargne de novembre » (dashboard/SavingsCard) : plus deux jauges du même
// montant.
// Ton positif : on montre ce qui est acquis, jamais la menace de perdre la série.
import React, { useEffect, useMemo, useState } from 'react';
import { Coffee, Flag, ShieldCheck, Sparkles } from 'lucide-react';
import type { GoodMonthsSummary, Milestone } from '../../lib/motivation';
import { progressPct } from '../../lib/format';
import { haptic } from '../../lib/haptics';
import { Button, Card, Notice, Section } from '../ui';
import { MilestonesSheet, type MilestoneForecastView } from './MilestonesSheet';
import { MonthsSprout } from './MonthsSprout';
import { deMonth, payMonthName } from './text';

const SerieText: React.FC<{ summary: GoodMonthsSummary }> = ({ summary: { streak, bestStreak } }) => (
  <p className="text-on-surface">
    <span className="font-medium">
      {streak > 0
        ? `Série : ${streak} ${streak > 1 ? 'bons mois' : 'bon mois'}`
        : 'Série : elle démarre au prochain bon mois'}
    </span>
    {bestStreak > 0 && <span className="text-on-surface-variant"> · record {bestStreak}</span>}
  </p>
);

interface GoodMonthsLineProps {
  summary: GoodMonthsSummary;
  today: string;
  /** Jalons atteints pas encore montrés (célébrés une seule fois). */
  fresh: Milestone[];
  onAcknowledge?: () => void;
}

export const GoodMonthsLine: React.FC<GoodMonthsLineProps> = ({ summary, today, fresh, onAcknowledge }) => {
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
    <Section
      title="Bons mois"
      action={
        summary.streak > 0 && (
          <p className="text-sm text-on-surface tabular-nums">
            {summary.streak} d'affilée
            <span className="text-on-surface-variant"> · record {summary.bestStreak}</span>
          </p>
        )
      }
    >
      <div role="status">
        {mounted && fresh.length > 0 && (
          <Notice
            tone="good"
            className="mb-4 -mt-1"
            icon={Sparkles}
            action={
              onAcknowledge && (
                <Button
                  variant="text"
                  size="sm"
                  className="-my-2 text-on-secondary-container! enabled:hover:bg-on-secondary-container/8!"
                  onClick={onAcknowledge}
                >
                  Merci
                </Button>
              )
            }
          >
            <p>
              <span className="font-medium">Nouveau jalon : </span>
              {fresh.map(m => m.title).join(', ')}.
            </p>
          </Notice>
        )}
      </div>

      {summary.streak === 0 && (
        <p className="text-sm text-on-surface-variant">La série démarre au prochain bon mois.</p>
      )}
      <MonthsSprout months={summary.months} year={Number(today.slice(0, 4))} legend={false} />
    </Section>
  );
};

interface GoodMonthsCardProps {
  summary: GoodMonthsSummary;
  today: string;
  milestones: Milestone[];
  next?: Milestone;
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
  respiteLeft = 0,
  onSetRespite,
  forecastMilestones,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false);
  const forecast = useMemo(() => (sheetOpen ? forecastMilestones?.() : undefined), [sheetOpen, forecastMilestones]);
  const { months, jokersUsed, current } = summary;
  const year = Number(today.slice(0, 4));
  // Le joker appartient à l'année du mois d'épargne (lib/motivation).
  const jokerMonth = months.find(m => m.joker && m.key.startsWith(String(year)));

  return (
    <Card title="Série et jalons">
      <div className="flex flex-col gap-1 text-sm">
        <SerieText summary={summary} />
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
            <p className="grow basis-48 min-w-0 text-on-surface">
              <Coffee className="inline w-4 h-4 mr-1 align-text-bottom text-secondary" aria-hidden="true" />
              Répit en {payMonthName(current.key, year)} : la série continue, et les rappels d'épargne se taisent
              jusqu'à la prochaine paie.
            </p>
            <Button variant="text" className="-ml-3" onClick={() => onSetRespite(current.key, false)}>
              Annuler le répit
            </Button>
          </div>
        ) : (
          respiteLeft > 0 && (
            <Button variant="text" className="mt-1 -ml-3" onClick={() => onSetRespite(current.key, true)}>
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
              <span className="tabular-nums">{progressPct(next.progress ?? 0)} %</span>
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
