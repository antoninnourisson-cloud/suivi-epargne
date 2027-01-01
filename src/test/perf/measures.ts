// Ce que l'app recalcule à chaque geste, sur un document inventé de 25 000 mouvements (scripts/bench.mjs).
// Chaque durée se lit en multiples d'un témoin : écrire puis relire ce document en JSON, une fois, sur la même
// machine. Un ordinateur deux fois plus lent double les deux, et le rapport reste le même.
import * as seasonal from '../../app/seasonal';
import { AccountType, type AppDoc } from '../../types';
import { quickAdd } from '../../lib/commands/quickAdd';
import { parseISODate } from '../../lib/dates';
import { computeMonthlyPay, computeMonthlySavingsCapacity } from '../../lib/finance';
import { payPeriodSavings } from '../../lib/home';
import { computeGoodMonths, loanReserveMoves } from '../../lib/motivation';
import { filterEntries, journalEntries, NO_FILTER } from '../../components/journal/journalEntries';
import { searchMovements } from '../../lib/movementSearch';
import { must } from '../../lib/must';
import { curveMarks } from '../../lib/curveStory';
import { buildYearClosing } from '../../lib/yearClosing';
import { buildYearInReview, yearsWithData } from '../../lib/yearReview';
import { computeMonthTarget } from '../../lib/payAdjustment';
import { withAssumedRates } from '../../lib/performance';
import { canonicalize, migrate } from '../../lib/schema';
import { generateChaos } from '../chaos/generate';
import { timed, type Measure } from './timing';

const TODAY = '2026-12-31';

/** Calculs de `useDerivedData` et de l'Accueil qui dépendent des comptes. */
const derive = (doc: AppDoc) => {
  const day = parseISODate(TODAY);
  const { config: c, accounts, payslips, pays, loan } = doc;
  const common = {
    accounts,
    today: TODAY,
    paydayDay: c.paydayDay,
    payslips,
    pays,
    trackingStartISO: c.trackingStartDate,
  };
  return [
    seasonal.buildAgenda(doc, day),
    seasonal.buildTaxReturnAlert(doc, day),
    seasonal.yearClosingStatus(doc, day),
    seasonal.yearGoalProgress(doc, day),
    seasonal.occasionalTodos(doc, day),
    computeMonthTarget(doc, day),
    computeMonthlySavingsCapacity(doc, 2026),
    loanReserveMoves(loan, accounts, TODAY, c.trackingStartDate),
    withAssumedRates(accounts),
    computeGoodMonths({ ...common, threshold: 500, loan }),
    payPeriodSavings({ ...common, monthlyPay: computeMonthlyPay(doc, 2026) }),
  ];
};

/** Ce qu'Évolution calcule à son ouverture : les années, le bilan, la clôture, les repères de la courbe. */
const openEvolution = (doc: AppDoc) => {
  const day = parseISODate(TODAY);
  return [
    yearsWithData(doc, day),
    buildYearInReview(doc, 2026, day),
    buildYearClosing(doc, 2026, day),
    curveMarks(doc.history, doc),
  ];
};

/** Durées en millisecondes : le témoin, puis chaque geste. */
export const measureAll = (movements = 25_000): { witness: number; measures: Measure[] } => {
  const text = JSON.stringify(generateChaos({ seed: 1, movements }));
  const load = () => migrate(JSON.parse(text));
  const warm = load();
  canonicalize(warm);
  derive(warm);
  const target = must(
    warm.accounts.find(a => a.type === AccountType.LIVRET_A) ?? warm.accounts[0],
    'un compte dans le document inventé',
  );
  let n = 0;
  const add = (): AppDoc => {
    const done = quickAdd(warm, {
      accountId: target.id,
      amount: 10,
      type: 'IN',
      label: 'Essai',
      date: TODAY,
      id: `essai-${n++}`,
    });
    if (!done.ok) throw new Error(done.error);
    return { ...warm, ...done.next };
  };
  return {
    witness: timed(
      () => warm,
      doc => JSON.parse(JSON.stringify(doc)),
    ),
    measures: [
      { name: 'relire le fichier', ms: timed(() => JSON.parse(text) as unknown, migrate) },
      { name: 'première mise en forme', ms: timed(load, canonicalize) },
      { name: 'premiers calculs', ms: timed(load, derive) },
      { name: 'Évolution : ouvrir', ms: timed(load, openEvolution) },
      { name: 'ajout : mise en forme', ms: timed(add, canonicalize) },
      { name: 'ajout : calculs', ms: timed(add, derive) },
      {
        name: 'une lettre de plus dans la recherche',
        ms: timed(
          () => warm.accounts,
          accounts => searchMovements(accounts, 'vir'),
        ),
      },
      {
        name: 'journal : ouvrir la liste',
        ms: timed(
          () => warm.accounts,
          accounts => journalEntries(accounts, warm.parentalRestitution),
        ),
      },
      {
        name: 'journal : une lettre de plus',
        ms: timed(
          () => journalEntries(warm.accounts, warm.parentalRestitution),
          entries => filterEntries(entries, { ...NO_FILTER, query: 'vir' }),
        ),
      },
    ],
  };
};
