// Garde du lexique (docs/LEXIQUE.md) : un mot abandonné ne revient pas dans un écran, et un mot de
// technicien affiché est relié à son explication. Les commentaires du code ne comptent pas.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';

const files = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });

/** Textes du code (chaînes, gabarits, contenu JSX), sans les commentaires. */
const textsOf = (path: string): string[] => {
  const source = ts.createSourceFile(path, readFileSync(path, 'utf8'), ts.ScriptTarget.Latest, true);
  const out: string[] = [];
  const walk = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isJsxText(node) || ts.isTemplateLiteralToken(node))
      out.push(node.text.replace(/\s+/g, ' '));
    ts.forEachChild(node, walk);
  };
  walk(source);
  return out;
};

const SCREENS = [...files('src/components'), ...files('src/app')].map(path => ({ path, texts: textsOf(path) }));
const LIB = files('src/lib').map(path => ({ path, texts: textsOf(path) }));

const DROPPED: [string, RegExp][] = [
  ['cliquez, clic', /\bcli(c|cs|quer|quez|que)\b/i],
  ['~ pour « environ »', /(^|[\s(])~\s?(\d|$)/],
  ['Ma part, Mon capital, Mon épargne', /\b(ma part|mon capital|mon épargne)\b/i],
  ['épargne nette', /épargne nette/i],
  ['Capital parents, capital parental', /capital (parents|parental)\b/i],
  ['Disponible avec impôt', /disponible avec impôt/i],
  ['neurones', /neurones?\b/i],
];

describe('mots abandonnés', () => {
  it.each(DROPPED)('%s : dans aucun écran ni message', (_, word) => {
    const found = [...SCREENS, ...LIB].flatMap(({ path, texts }) =>
      texts.filter(t => word.test(t)).map(t => `${path} : ${t.slice(0, 80)}`),
    );
    expect(found).toEqual([]);
  });

  it('la garde voit bien un texte, et pas un commentaire', () => {
    expect(textsOf('src/components/Modal.tsx').length).toBeGreaterThan(0);
    expect(DROPPED[0]?.[1].test('Cliquez ici')).toBe(true);
    expect(DROPPED[0]?.[1].test('onClick')).toBe(false);
    expect(DROPPED[1]?.[1].test('dans ~4 mois')).toBe(true);
  });
});

describe('mots de technicien', () => {
  // Le mot, et l'explication (src/lib/glossary.ts) que l'écran où il apparaît doit proposer.
  const EXPLAINED: [string, RegExp, string][] = [
    ['OFX', /\bOFX\b/, 'ofx'],
    ['Picker', /\bPicker\b/, 'cle-picker'],
  ];
  it.each(EXPLAINED)('%s : au moins un écran le relie à sa définition', (_, word, id) => {
    const users = SCREENS.filter(s => s.texts.some(t => word.test(t)));
    expect(users.length).toBeGreaterThan(0);
    expect(
      users.some(s => s.texts.includes(id)),
      users.map(s => s.path).join(', '),
    ).toBe(true);
  });

  it('chaque explication reliée une seule fois par fichier', () => {
    for (const { path } of SCREENS) {
      const ids = [...readFileSync(path, 'utf8').matchAll(/<Term id="([^"]+)"/g)].map(m => m[1]);
      expect(new Set(ids).size, path).toBe(ids.length);
    }
  });
});
