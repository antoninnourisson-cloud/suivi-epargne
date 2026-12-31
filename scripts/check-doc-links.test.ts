// @vitest-environment node
// Liens entre documents : un fichier renommé ou un titre changé ne laisse pas de lien mort (AUDIT-DOC-02).
import { describe, expect, it } from 'vitest';
import { anchorsOf, checkLinks, deadLinks, linksMessage } from './check-doc-links.mjs';

const REPO = ['README.md', 'docs/PLAN.md', 'src/lib/money.ts', 'src/lib/money.test.ts', 'worker/README.md'];
const SCRIPTS = { '.': ['dev', 'check:docs'], worker: ['deploy'] };

const find = (text: string, file = 'README.md', others: Record<string, string> = {}) =>
  deadLinks(new Map(Object.entries({ ...others, [file]: text })), REPO, SCRIPTS).map(d => `${d.target} : ${d.why}`);

describe('ancres d’un document', () => {
  it('suivent la règle de GitHub : accents gardés, ponctuation retirée, répétitions numérotées', () => {
    const anchors = anchorsOf(
      "# L'app, en bref\n## 1. Invariants à ne pas casser\n## Suite\n## Suite\n## Un [lien](x.md) et `du code`",
    );
    expect([...anchors]).toEqual([
      'lapp-en-bref',
      '1-invariants-à-ne-pas-casser',
      'suite',
      'suite-1',
      'un-lien-et-du-code',
    ]);
  });

  it('comptent les ancres posées à la main, pas les titres d’un bloc de code', () => {
    expect([...anchorsOf('<a id="lot-2-8"></a>\n```\n# commentaire\n```\n')]).toEqual(['lot-2-8']);
  });
});

describe('liens morts', () => {
  it('fichier absent, titre absent, image absente', () => {
    expect(
      find('[a](docs/PERDU.md) [b](docs/PLAN.md#suite) <img src="public/x.jpg" />', 'README.md', {
        'docs/PLAN.md': '# Plan',
      }),
    ).toEqual(['docs/PERDU.md : fichier absent', 'docs/PLAN.md#suite : titre absent', 'public/x.jpg : fichier absent']);
  });

  it('un lien juste passe : fichier, dossier, titre, même page, dossier parent', () => {
    expect(find('# Ici\n[a](docs/PLAN.md) [b](src/lib/) [c](#ici) [d](worker)')).toEqual([]);
    expect(find('[a](../README.md#ici) [b](../src/lib/money.ts)', 'docs/PLAN.md', { 'README.md': '# Ici' })).toEqual(
      [],
    );
  });

  it('ignore le reste du web, et contrôle une adresse GitHub du dépôt', () => {
    expect(find('[a](https://example.org/x) [b](mailto:contact@pecule-app.com)')).toEqual([]);
    const github = 'https://github.com/antoninnourisson-cloud/suivi-epargne/blob/main';
    expect(find(`[a](${github}/README.md) [b](${github}/ROADMAP.md)`)).toEqual([
      `${github}/ROADMAP.md : fichier absent`,
    ]);
  });

  it('une adresse GitHub nue compte aussi (modèles d’issue)', () => {
    const url = 'https://github.com/antoninnourisson-cloud/suivi-epargne/blob/main/PERDU.md';
    expect(find(`    url: ${url}`)).toEqual([`${url} : fichier absent`]);
  });

  it('chemins et commandes cités dans un document à jour', () => {
    expect(find('`src/lib/money.ts:12`, `src/lib/*.test.ts`, `src/lib`, `npm run dev`, `src/lib/perdu.ts`')).toEqual([
      'src/lib/perdu.ts : chemin absent',
    ]);
    expect(find('Lancez `npm run perdu`')).toEqual(['npm run perdu : commande absente']);
    expect(find('`npm run deploy` dans `worker/`')).toEqual([]);
  });

  it('l’audit cite le code d’autrefois : ses chemins ne sont pas contrôlés, ses liens si', () => {
    expect(find('`src/lib/perdu.ts` [a](PERDU.md)', 'docs/AUDIT.md')).toEqual(['PERDU.md : fichier absent']);
  });

  it('nomme le fichier et la ligne', () => {
    const found = deadLinks(new Map([['README.md', 'Bonjour\n[a](perdu.md)']]), REPO, SCRIPTS);
    expect(linksMessage(found)).toContain('README.md:2 : perdu.md (fichier absent)');
  });

  it('les documents du dépôt n’en contiennent aucun', () => {
    expect(checkLinks()).toEqual([]);
  });
});
