// Aucun montant réel dans les documents du dépôt, qui est public.
//   npm run check:docs
// Un montant au centime (« 137,20 € ») dans un fichier .md n'est accepté que s'il figure dans la liste des exemples
// relus (scripts/doc-amounts.json). Un nouveau montant arrête la CI et le commit : exemple inventé, il s'ajoute à
// la liste ; montant réel, il se retire. Les montants ronds et les plafonds officiels ne sont pas concernés.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Espaces ordinaire, insécable, fine et de chiffre : toutes celles qui séparent les milliers.
const SPACE = '[ \\u00a0\\u202f\\u2007]';
const PRECISE = new RegExp(`\\d+(?:${SPACE}\\d{3})*,\\d{2}(?=${SPACE}?€)`, 'g');

/** Montants au centime absents de `known`. `files` : chemin → contenu. */
export const unknownAmounts = (files, known) => {
  const accepted = new Set(known);
  return [...files].flatMap(([file, text]) =>
    text.split('\n').flatMap((line, i) =>
      (line.match(PRECISE) ?? [])
        .map(amount => amount.replace(new RegExp(SPACE, 'g'), ''))
        .filter(amount => !accepted.has(amount))
        .map(amount => ({ file, line: i + 1, amount })),
    ),
  );
};

/** Montants inconnus de ces documents du dépôt (par défaut, tous). */
export const checkDocuments = (
  files = execFileSync('git', ['ls-files', '*.md'], { cwd: ROOT, encoding: 'utf8' })
    .split('\n')
    // Un document déplacé reste dans la liste de Git jusqu'au commit.
    .filter(file => file && existsSync(path.join(ROOT, file))),
) =>
  unknownAmounts(
    new Map(files.map(file => [file, readFileSync(path.join(ROOT, file), 'utf8')])),
    JSON.parse(readFileSync(path.join(ROOT, 'scripts/doc-amounts.json'), 'utf8')),
  );

export const amountsMessage = found =>
  `Montant au centime dans un document public :\n${found.map(f => `  ${f.file}:${f.line} : ${f.amount} €`).join('\n')}\n` +
  'Montant réel : retirez-le. Exemple inventé : ajoutez-le à scripts/doc-amounts.json.';

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = checkDocuments();
  if (found.length > 0) {
    console.error(amountsMessage(found));
    process.exitCode = 1;
  } else console.log('Documents : aucun montant au centime hors des exemples relus.');
}
