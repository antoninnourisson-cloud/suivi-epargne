// Budget de temps : l'app reste rapide avec 25 000 mouvements (AUDIT-PERF-01).
//   npm run bench
// Chaque durée est comparée à un témoin mesuré dans la foulée (src/test/perf/measures.ts), jamais à des
// millisecondes : le verdict est le même sur un ordinateur lent et sur les machines de GitHub. À lancer seul.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

/**
 * Durée permise, en multiples du témoin. Environ deux fois ce qui est mesuré le 31 décembre 2026 : de quoi
 * encaisser une machine irrégulière, pas le retour d'un calcul qui relit tout le document plusieurs fois.
 */
export const BUDGETS = {
  'relire le fichier': 1,
  'première mise en forme': 7,
  'premiers calculs': 4,
  'Évolution : ouvrir': 4,
  'ajout : mise en forme': 2.5,
  'ajout : calculs': 2,
  'une lettre de plus dans la recherche': 0.5,
  'journal : ouvrir la liste': 2,
  'journal : une lettre de plus': 0.5,
  'rappels du serveur, fichier de dix ans': 1,
};

/** Une ligne par mesure, avec son verdict. Une mesure sans budget, ou un budget sans mesure, est une erreur. */
export const judge = ({ witness, measures }, budgets = BUDGETS) => {
  if (!(witness > 0)) throw new Error('Témoin illisible : la mesure ne veut rien dire.');
  const names = measures.map(m => m.name);
  const missing = Object.keys(budgets).filter(name => !names.includes(name));
  if (missing.length > 0) throw new Error(`Jamais mesuré : ${missing.join(', ')}.`);
  return measures.map(({ name, ms }) => {
    const budget = budgets[name];
    if (budget === undefined) throw new Error(`Aucun budget pour « ${name} ».`);
    const ratio = ms / witness;
    return { name, ms, ratio, budget, ok: ratio <= budget };
  });
};

const fr = (value, digits) => value.toFixed(digits).replace('.', ',');
export const report = (witness, rows) =>
  [
    `Témoin (écrire et relire le document) : ${fr(witness, 1)} ms.`,
    ...rows.map(
      r =>
        `${r.ok ? 'ok   ' : 'TROP '} ${r.name} : ${fr(r.ms, 1)} ms, ${fr(r.ratio, 2)} fois le témoin (permis : ${fr(r.budget, 2)}).`,
    ),
  ].join('\n');

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const load = async file => (await runnerImport(file, { root, configFile: false, logLevel: 'error' })).module;
  const { measureAll } = await load('./src/test/perf/measures.ts');
  const { measureReminders } = await load('./worker/test/measureReminders.ts');
  const app = measureAll();
  const result = { ...app, measures: [...app.measures, measureReminders()] };
  const rows = judge(result);
  console.log(report(result.witness, rows));
  if (rows.some(r => !r.ok)) {
    console.error('\nUn geste est devenu trop lent sur un gros fichier. Voir MAINTENANCE.md, « Rapidité ».');
    process.exitCode = 1;
  }
}
