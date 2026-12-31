// Contrôle des protections du dépôt GitHub (Settings → Rules) : une règle effacée ou un travail de CI
// renommé ne se voit nulle part ailleurs. Lecture seule, API publique de GitHub.
//   node scripts/check-repo-rules.mjs [propriétaire/dépôt]
// Une ligne par protection : « OK », « ECHEC » (elle existait, elle a disparu), « A REGLER » (jamais
// posée, geste du propriétaire) ou « ILLISIBLE » (GitHub n'a pas répondu : rien n'est affirmé).
// Lancé chaque matin par .github/workflows/monitor.yml. Marche à suivre : MAINTENANCE.md § 2.
import { pathToFileURL } from 'node:url';

const REPO = 'antoninnourisson-cloud/suivi-epargne';
/** Noms des travaux de ci.yml, tels que GitHub les affiche sur une pull request. */
export const REQUIRED_CHECKS = ['Types, tests, build'];
export const E2E_CHECKS = ['Tests de bout en bout (1/2)', 'Tests de bout en bout (2/2)'];

const line = (ok, text, missing) => `${ok ? 'OK' : missing} ${text}`;

/**
 * `branchRules` : règles actives sur main (`/rules/branches/main`) ; `rulesets` : jeux de règles complets
 * (`/rulesets/:id`), pour ceux qui visent les tags.
 */
export const ruleLines = (branchRules, rulesets) => {
  const has = type => branchRules.some(rule => rule.type === type);
  const checks = branchRules
    .filter(rule => rule.type === 'required_status_checks')
    .flatMap(rule => (rule.parameters?.required_status_checks ?? []).map(check => check.context));
  const all = names => names.every(name => checks.includes(name));
  const tagRules = rulesets
    .filter(set => set.target === 'tag' && set.enforcement === 'active')
    .filter(set => (set.conditions?.ref_name?.include ?? []).some(ref => ref === 'refs/tags/v*' || ref === '~ALL'))
    .flatMap(set => (set.rules ?? []).map(rule => rule.type));
  return [
    line(has('deletion') && has('non_fast_forward'), 'main : ni suppression, ni historique réécrit', 'ECHEC'),
    line(all(REQUIRED_CHECKS), 'main : types, tests et build exigés avant une fusion', 'ECHEC'),
    line(all(E2E_CHECKS), 'main : les deux séries de parcours exigées avant une fusion', 'A REGLER'),
    line(
      tagRules.includes('deletion') && tagRules.includes('non_fast_forward') && tagRules.includes('update'),
      'versions publiées (tags v*) : ni déplacées, ni supprimées',
      'A REGLER',
    ),
  ];
};

/** Lit les règles puis rend les lignes. Une panne de lecture donne une seule ligne « ILLISIBLE ». */
export const checkRepoRules = async (repo = REPO, { fetchImpl = fetch, token = '' } = {}) => {
  const get = async path => {
    const res = await fetchImpl(`https://api.github.com/repos/${repo}${path}`, {
      headers: { Accept: 'application/vnd.github+json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`code ${res.status}`);
    return res.json();
  };
  try {
    const [branchRules, list] = await Promise.all([get('/rules/branches/main'), get('/rulesets')]);
    const tagSets = list.filter(set => set.target === 'tag');
    return ruleLines(branchRules, await Promise.all(tagSets.map(set => get(`/rulesets/${set.id}`))));
  } catch (error) {
    return [`ILLISIBLE protections du dépôt (${error instanceof Error ? error.message : 'erreur inconnue'})`];
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lines = await checkRepoRules(process.argv[2], { token: process.env.GITHUB_TOKEN });
  console.log(lines.join('\n'));
  if (lines.some(text => text.startsWith('ECHEC'))) process.exitCode = 1;
}
