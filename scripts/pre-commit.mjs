// Contrôle avant commit : mise en forme (Prettier), lint (ESLint) et montants des documents, sur les seuls fichiers
// du commit.
//   node scripts/pre-commit.mjs             les fichiers indexés (appelé par .githooks/pre-commit)
//   node scripts/pre-commit.mjs --install   branche .githooks sur ce dépôt (script « prepare » de npm install)
// Les fichiers sont lus sur le disque : pour un commit partiel, c'est la version de travail qui est contrôlée.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { amountsMessage, checkDocuments } from './check-doc-amounts.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' });

/** Fichiers du commit qui passent par ESLint. */
export const isLinted = file => /\.(ts|tsx|js|mjs|cjs)$/.test(file);

/** Fichiers mal mis en forme, parmi ceux que Prettier connaît et qu'aucune règle n'exclut. */
export const unformatted = async (files, read = file => readFileSync(path.join(ROOT, file), 'utf8')) => {
  const prettier = await import('prettier');
  const bad = [];
  for (const file of files) {
    const absolute = path.join(ROOT, file);
    const info = await prettier.getFileInfo(absolute, { ignorePath: path.join(ROOT, '.prettierignore') });
    if (info.ignored || !info.inferredParser) continue;
    const options = await prettier.resolveConfig(absolute, { editorconfig: true });
    if (!(await prettier.check(read(file), { ...options, filepath: absolute }))) bad.push(file);
  }
  return bad;
};

const lintProblems = async files => {
  const { ESLint } = await import('eslint');
  const eslint = new ESLint({ cwd: ROOT, warnIgnored: false });
  const results = await eslint.lintFiles(files);
  if (!results.some(r => r.errorCount + r.warningCount > 0)) return '';
  return (await eslint.loadFormatter('stylish')).format(results);
};

const main = async () => {
  if (process.argv.includes('--install')) {
    // Archive téléchargée sans Git : il n'y a rien à brancher.
    try {
      git('rev-parse', '--git-dir');
    } catch {
      console.log('Pas de dépôt Git ici : contrôle avant commit non branché.');
      return;
    }
    git('config', 'core.hooksPath', '.githooks');
    return;
  }
  const staged = git('diff', '--cached', '--name-only', '--diff-filter=ACMR', '-z')
    .split('\0')
    // Ajouté au commit puis effacé du disque : il n'y a plus rien à contrôler ici.
    .filter(file => file && existsSync(path.join(ROOT, file)));
  const bad = await unformatted(staged);
  const linted = staged.filter(isLinted);
  const lint = linted.length > 0 ? await lintProblems(linted) : '';
  const amounts = checkDocuments(staged.filter(file => file.endsWith('.md')));
  if (bad.length > 0) console.error(`Mise en forme à refaire (npm run format) :\n${bad.map(f => `  ${f}`).join('\n')}`);
  if (lint) console.error(lint);
  if (amounts.length > 0) console.error(amountsMessage(amounts));
  if (bad.length > 0 || lint || amounts.length > 0) process.exitCode = 1;
};

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    await main();
  } catch (e) {
    if (e?.code !== 'ERR_MODULE_NOT_FOUND') throw e;
    console.error('Contrôle avant commit impossible : ses outils manquent. Lancez « npm install », puis recommencez.');
    process.exitCode = 1;
  }
}
