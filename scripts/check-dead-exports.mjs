// Exports que plus rien n'utilise, dans l'app, le serveur et les en-têtes. Un export mort trompe : on le
// corrige, ses tests passent, et rien ne change dans l'app (AUDIT-REPO-04).
//   node scripts/check-dead-exports.mjs          la liste, sans jamais échouer (contrôle informatif de la CI)
//   node scripts/check-dead-exports.mjs --all    ajoute les « export » superflus : utiles dans leur seul fichier
// Lecture par TypeScript, sans autre dépendance. Prudent : un module pris en entier (import *, import()) compte
// comme entièrement utilisé.
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const SOURCES = ['src', 'worker/src', 'edge/src'];
const READERS = [...SOURCES, 'worker/test', 'edge/test', 'e2e', 'scripts'];
const CONFIGS = ['vite.config.ts', 'vitest.config.ts', 'playwright.config.ts'];
const isTest = file => /(\.(test|spec)|[tT]estHelpers)\.tsx?$/.test(file) || /(^|\/)(test|e2e|dev)\//.test(file);

const parse = (file, text) =>
  ts.createSourceFile(
    file,
    text,
    ts.ScriptTarget.Latest,
    true,
    file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
const isExported = node => (ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Export) !== 0;

/** Noms exportés par un fichier, et ceux qu'il ne fait que relayer d'un autre. */
const exportsOf = source => {
  const names = new Map();
  for (const node of source.statements) {
    if (ts.isVariableStatement(node) && node.modifiers?.some(m => m.kind === ts.SyntaxKind.ExportKeyword)) {
      for (const d of node.declarationList.declarations) {
        if (ts.isIdentifier(d.name)) names.set(d.name.text, false);
        else
          for (const e of d.name.elements)
            if (ts.isBindingElement(e) && ts.isIdentifier(e.name)) names.set(e.name.text, false);
      }
    } else if (ts.isExportDeclaration(node) && node.exportClause && ts.isNamedExports(node.exportClause)) {
      for (const e of node.exportClause.elements) names.set(e.name.text, true);
    } else if (
      (ts.isFunctionDeclaration(node) ||
        ts.isClassDeclaration(node) ||
        ts.isInterfaceDeclaration(node) ||
        ts.isTypeAliasDeclaration(node) ||
        ts.isEnumDeclaration(node)) &&
      node.name &&
      isExported(node)
    ) {
      if (!node.modifiers?.some(m => m.kind === ts.SyntaxKind.DefaultKeyword)) names.set(node.name.text, false);
    }
  }
  return names;
};

/** Ce qu'un fichier prend aux autres : `use(cible, nom)`, nom « * » pour le module entier. */
const readImports = (source, use) => {
  const visit = node => {
    if (
      (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) &&
      node.moduleSpecifier &&
      ts.isStringLiteral(node.moduleSpecifier)
    ) {
      const from = node.moduleSpecifier.text;
      const clause = ts.isImportDeclaration(node) ? node.importClause?.namedBindings : node.exportClause;
      if (clause && (ts.isNamedImports(clause) || ts.isNamedExports(clause)))
        for (const e of clause.elements) use(from, (e.propertyName ?? e.name).text);
      else if (clause || ts.isExportDeclaration(node)) use(from, '*');
    } else if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword &&
      node.arguments[0] &&
      ts.isStringLiteral(node.arguments[0])
    ) {
      use(node.arguments[0].text, '*');
    } else if (
      ts.isImportTypeNode(node) &&
      ts.isLiteralTypeNode(node.argument) &&
      ts.isStringLiteral(node.argument.literal)
    ) {
      use(node.argument.literal.text, node.qualifier && ts.isIdentifier(node.qualifier) ? node.qualifier.text : '*');
    } else if (ts.isStringLiteral(node) && ts.isNewExpression(node.parent) && node.text.startsWith('.')) {
      use(node.text, '*'); // new URL('./calcul.worker.ts', import.meta.url)
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
};

/** Nombre de fois où chaque nom apparaît dans un fichier, déclaration comprise. */
const occurrences = source => {
  const counts = new Map();
  const visit = node => {
    if (ts.isIdentifier(node)) counts.set(node.text, (counts.get(node.text) ?? 0) + 1);
    ts.forEachChild(node, visit);
  };
  visit(source);
  return counts;
};

/**
 * `files` : chemin → contenu, sources et tests. `dead` : utilisé nulle part ; `testOnly` : seuls des tests s'en
 * servent ; `local` : « export » superflu, le nom ne sert que dans son fichier.
 */
export const findDeadExports = files => {
  const sources = new Map([...files].map(([file, text]) => [file, parse(file, text)]));
  const usedBy = new Map();
  const target = (from, spec) => {
    if (!spec.startsWith('.')) return undefined;
    const base = path.posix.join(path.posix.dirname(from), spec);
    return [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`].find(f => sources.has(f));
  };
  for (const [file, source] of sources) {
    readImports(source, (spec, name) => {
      const to = target(file, spec);
      if (!to || to === file) return;
      const key = `${to}#${name}`;
      usedBy.set(key, [...(usedBy.get(key) ?? []), file]);
    });
  }
  const result = { dead: [], testOnly: [], local: [] };
  for (const [file, source] of sources) {
    if (isTest(file) || !SOURCES.some(dir => file.startsWith(`${dir}/`))) continue;
    const seen = occurrences(source);
    for (const [name, relayed] of exportsOf(source)) {
      const users = [...(usedBy.get(`${file}#${name}`) ?? []), ...(usedBy.get(`${file}#*`) ?? [])];
      if (users.some(u => !isTest(u))) continue;
      const at = `${file} : ${name}`;
      if (!relayed && (seen.get(name) ?? 0) > 1) {
        if (users.length === 0) result.local.push(at);
      } else (users.length > 0 ? result.testOnly : result.dead).push(at);
    }
  }
  return result;
};

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = dir =>
  readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap(e => {
    const file = `${dir}/${e.name}`;
    if (e.isDirectory()) return e.name === 'node_modules' ? [] : walk(file);
    return /\.tsx?$/.test(e.name) ? [file] : [];
  });

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { dead, testOnly, local } = findDeadExports(
    new Map([...CONFIGS, ...READERS.flatMap(walk)].map(f => [f, readFileSync(path.join(ROOT, f), 'utf8')])),
  );
  const show = (title, list) => console.log(`${title} : ${list.length}${list.map(x => `\n  ${x}`).join('')}`);
  show('Exports morts', dead);
  show('Exports lus par les seuls tests', testOnly);
  if (process.argv.includes('--all')) show('« export » superflus', local);
  else console.log(`« export » superflus (utiles dans leur seul fichier) : ${local.length}, liste avec --all`);
}
