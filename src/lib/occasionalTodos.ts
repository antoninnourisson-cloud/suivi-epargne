// Tâches rares de l'Accueil : une à deux fois par an, ou une seule fois. Chargées à part avec les
// autres calculs datés (app/seasonal) ; chacune se met de côté d'un « Plus tard » qui dure
// jusqu'à sa prochaine saison, pas sept jours.
import { AccountType, type GlobalAppData } from '../types';
import { accountCeiling } from './finance/ceilings';
import { formatISODay } from './dates';
import { formatEUR } from './format';
import type { HomeTodo } from './homeTodos';
import { isFullCheck, WITHHOLDING_ALERT_EUROS, withholdingCheck, withholdingSeason } from './withholding';

/** Simulateur officiel des aides (vérifié le 2026-12-24). */
export const RIGHTS_SIMULATOR_URL = 'https://www.mesdroitssociaux.gouv.fr/simulateurs';
/** Livrets « bien remplis » : à partir de cette part de leurs plafonds. */
const BOOKLETS_FILLED = 0.75;
const BOOKLETS = [AccountType.LIVRET_A, AccountType.LDDS, AccountType.LEP];

type Data = Pick<GlobalAppData, 'accounts' | 'payslips' | 'donations' | 'fiscalConfig'>;
const eur0 = (n: number) => formatEUR(n, 0);

/** Avril-mai et octobre-novembre : écart notable entre l'impôt retenu et l'impôt estimé. */
const withholdingTodo = (data: Data, now: Date): HomeTodo | null => {
  const season = withholdingSeason(now);
  if (!season || !data.fiscalConfig) return null;
  const year = now.getFullYear();
  const c = withholdingCheck(data.payslips ?? [], data.donations ?? [], data.fiscalConfig, year);
  if (!isFullCheck(c) || Math.abs(c.gap) < WITHHOLDING_ALERT_EUROS) return null;
  const based = `Estimation d'après ${c.months} fiches de paie.`;
  return {
    key: `withholding-${year}-${season}`,
    icon: 'landmark',
    tone: 'info',
    snoozable: true,
    snoozeUntil: season === 'spring' ? `${year}-06-01` : `${year}-12-01`,
    text:
      c.gap > 0
        ? `Impôt à la source : il manquera environ ${eur0(c.gap)}, à payer à partir de septembre ${year + 1}.`
        : `Impôt à la source : environ ${eur0(-c.gap)} de trop retenus, rendus à l'été ${year + 1}.`,
    // À l'automne, un nouveau taux n'aurait plus le temps de corriger l'année (jusqu'à trois mois de délai).
    detail:
      season === 'autumn'
        ? `${based} ${c.gap > 0 ? 'Mettez-les de côté. ' : ''}Le taux de ${year + 1} s'ajuste sur impots.gouv.fr à partir de fin novembre.`
        : c.gap > 0
          ? `${based} Vous pouvez les mettre de côté, ou augmenter votre taux sur impots.gouv.fr.`
          : c.canLower
            ? `${based} Vous pouvez demander un taux plus bas sur impots.gouv.fr.`
            : based,
    primary: { label: 'Voir le calcul', action: { type: 'show-withholding' } },
  };
};

/** Livrets bien remplis, sans PEA ou sans assurance vie : leurs avantages dépendent d'une date. Une fois. */
const earlyDatesTodo = (data: Data, now: Date): HomeTodo | null => {
  const accounts = data.accounts ?? [];
  // Tant que les parents ont une part, l'argent des livrets n'est pas tout à fait le vôtre.
  const fiscal = data.fiscalConfig;
  if (!fiscal || accounts.some(a => a.parentalCapital > 0)) return null;
  const booklets = accounts.filter(a => BOOKLETS.includes(a.type));
  const room = booklets.reduce((s, a) => s + accountCeiling(a, fiscal), 0);
  if (!(room > 0) || booklets.reduce((s, a) => s + a.ownedAmount, 0) < room * BOOKLETS_FILLED) return null;
  const { pea: peaYears, assuranceVie: avYears } = fiscal.legalMaturity;
  const pea = !accounts.some(a => a.type === AccountType.PEA),
    av = !accounts.some(a => a.type === AccountType.ASSURANCE_VIE);
  if (!pea && !av) return null;
  const month = (years: number) =>
    new Date(now.getFullYear() + years, now.getMonth(), 1).toLocaleDateString('fr-FR', {
      month: 'long',
      year: 'numeric',
    });
  const parts = [
    ...(pea
      ? [`un PEA ouvert aujourd'hui voit ses gains exonérés d'impôt sur le revenu à partir de ${month(peaYears)}`]
      : []),
    ...(av
      ? [`une assurance vie ouverte aujourd'hui a un abattement sur ses gains à partir de ${month(avYears)}`]
      : []),
  ].join(' ; ');
  return {
    key: 'early-dates',
    icon: 'clock',
    tone: 'info',
    snoozable: true,
    snoozeUntil: formatISODay(new Date(now.getFullYear() + 1, now.getMonth(), now.getDate())),
    text: `Vos livrets sont bien remplis : ${pea && av ? 'PEA et assurance vie comptent' : pea ? 'un PEA compte' : 'une assurance vie compte'} depuis le premier versement.`,
    detail: `${parts.charAt(0).toUpperCase()}${parts.slice(1)}. Les prélèvements sociaux restent dus. C'est la règle, pas un conseil de placement.`,
  };
};

/** En octobre : le simulateur officiel des aides, que Pécule ne calcule pas. */
const rightsTodo = (now: Date): HomeTodo | null =>
  now.getMonth() !== 9
    ? null
    : {
        key: `rights-${now.getFullYear()}`,
        icon: 'life-buoy',
        tone: 'info',
        snoozable: true,
        snoozeUntil: `${now.getFullYear()}-11-01`,
        text: 'Une fois par an : avez-vous droit à une aide ?',
        detail:
          "Prime d'activité, aide au logement : le simulateur officiel répond en quelques minutes. Pécule ne calcule rien, ne promet rien et ne lui envoie rien.",
        primary: { label: 'Ouvrir le simulateur', action: { type: 'open-url', url: RIGHTS_SIMULATOR_URL } },
      };

export const occasionalTodos = (data: Data, now: Date): HomeTodo[] =>
  [withholdingTodo(data, now), earlyDatesTodo(data, now), rightsTodo(now)].filter((t): t is HomeTodo => t !== null);
