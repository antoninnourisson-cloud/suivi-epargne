// @vitest-environment node
// Contrôle des protections du dépôt (scripts/check-repo-rules.mjs), sans réseau.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  E2E_CHECKS,
  REQUIRED_CHECKS,
  checkRepoRules,
  ruleLines,
  type BranchRule,
  type Ruleset,
} from './check-repo-rules.mjs';

const branch = (contexts: string[]): BranchRule[] => [
  { type: 'deletion' },
  { type: 'non_fast_forward' },
  { type: 'required_status_checks', parameters: { required_status_checks: contexts.map(context => ({ context })) } },
];
const tags = (over: Partial<Ruleset> = {}): Ruleset => ({
  id: 7,
  target: 'tag',
  enforcement: 'active',
  conditions: { ref_name: { include: ['refs/tags/v*'] } },
  rules: [{ type: 'deletion' }, { type: 'non_fast_forward' }, { type: 'update' }],
  ...over,
});
const verdicts = (lines: string[]) => lines.map(text => /^(OK|ECHEC|A REGLER|ILLISIBLE)/.exec(text)?.[1]);

describe('protections du dépôt', () => {
  it('tout est posé : quatre lignes OK', () => {
    expect(verdicts(ruleLines(branch([...REQUIRED_CHECKS, ...E2E_CHECKS]), [tags()]))).toEqual([
      'OK',
      'OK',
      'OK',
      'OK',
    ]);
  });

  it('une protection qui existait et a disparu est un échec', () => {
    expect(verdicts(ruleLines([], []))).toEqual(['ECHEC', 'ECHEC', 'A REGLER', 'A REGLER']);
    expect(verdicts(ruleLines([{ type: 'deletion' }], []))[0]).toBe('ECHEC');
  });

  it('une seule des deux séries de parcours ne suffit pas', () => {
    expect(verdicts(ruleLines(branch([...REQUIRED_CHECKS, E2E_CHECKS[0] ?? '']), []))[2]).toBe('A REGLER');
  });

  it.each([
    ['suspendue', tags({ enforcement: 'disabled' })],
    ['sur d’autres étiquettes', tags({ conditions: { ref_name: { include: ['refs/tags/essai-*'] } } })],
    ['qui laisse déplacer', tags({ rules: [{ type: 'deletion' }] })],
    ['sur les branches', tags({ target: 'branch' })],
  ])('une règle de tags %s ne compte pas', (_name, set) => {
    expect(verdicts(ruleLines(branch(REQUIRED_CHECKS), [set]))[3]).toBe('A REGLER');
  });

  it('lit main puis chaque règle de tags, avec le jeton', async () => {
    const answers: Record<string, unknown> = {
      '/rules/branches/main': branch([...REQUIRED_CHECKS, ...E2E_CHECKS]),
      '/rulesets': [
        { id: 1, target: 'branch' },
        { id: 7, target: 'tag' },
      ],
      '/rulesets/7': tags(),
    };
    const fetchImpl = vi.fn((url: string, _init: RequestInit) =>
      Promise.resolve(Response.json(answers[url.replace('https://api.github.com/repos/moi/depot', '')])),
    );
    expect(verdicts(await checkRepoRules('moi/depot', { fetchImpl, token: 'jeton' }))).toEqual([
      'OK',
      'OK',
      'OK',
      'OK',
    ]);
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(new Headers(fetchImpl.mock.calls[0]?.[1].headers).get('Authorization')).toBe('Bearer jeton');
  });

  it('GitHub ne répond pas : rien n’est affirmé', async () => {
    const refused = () => Promise.resolve(new Response('', { status: 403 }));
    expect(await checkRepoRules('moi/depot', { fetchImpl: refused })).toEqual([
      'ILLISIBLE protections du dépôt (code 403)',
    ]);
    const down = () => Promise.reject(new TypeError('réseau coupé'));
    expect(verdicts(await checkRepoRules('moi/depot', { fetchImpl: down }))).toEqual(['ILLISIBLE']);
  });

  it('les travaux exigés portent les noms de ci.yml', () => {
    const ci = readFileSync('.github/workflows/ci.yml', 'utf8');
    for (const name of REQUIRED_CHECKS) expect(ci).toContain(`    name: ${name}\n`);
    expect(ci).toContain('    name: Tests de bout en bout (${{ matrix.shard }}/2)\n');
    expect(E2E_CHECKS).toHaveLength(2);
  });
});
