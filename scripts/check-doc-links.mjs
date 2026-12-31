// Aucun lien mort dans les documents du dépôt.
//   npm run check:docs
// Contrôle, sans réseau, chaque lien d'un fichier .md, ou d'un modèle d'issue GitHub, vers un fichier du dépôt et vers un titre. Dans les documents
// qui décrivent l'app d'aujourd'hui, contrôle aussi les chemins et les commandes npm cités entre accents graves.
// L'audit, la feuille de route et l'historique citent le code tel qu'il était : leurs chemins ne sont pas contrôlés.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATED = new Set(['docs/AUDIT.md', 'docs/ROADMAP.md', 'docs/HISTORIQUE.md']);
const ON_GITHUB = /^https:\/\/github\.com\/antoninnourisson-cloud\/suivi-epargne\/(?:blob|tree)\/main\/(.+)$/;
const BARE_GITHUB = /https:\/\/github\.com\/antoninnourisson-cloud\/suivi-epargne\/(?:blob|tree)\/main\/[^\s)"'<>`]+/g;
const DOCUMENT = /\.md$|^\.github\/ISSUE_TEMPLATE\//;
const TOP_FOLDERS = /^(?:src|worker|edge|e2e|scripts|public|docs|\.github|\.githooks|\.claude)\//;

/** Texte sans les blocs de code, lignes gardées pour leur numéro. */
const withoutBlocks = text => {
  let fence = '';
  return text.split('\n').map(line => {
    const mark = /^\s*(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence) {
      if (mark?.startsWith(fence)) fence = '';
      return '';
    }
    if (mark) {
      fence = mark;
      return '';
    }
    return line;
  });
};

/** Ancre que GitHub donne à un titre. */
const slug = title =>
  title
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, '')
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\p{M}_\- ]/gu, '')
    .replace(/ /g, '-');

/** Toutes les ancres d'un document : titres (numérotés s'ils se répètent) et `<a id>`. */
export const anchorsOf = text => {
  const anchors = new Set();
  const seen = new Map();
  for (const line of withoutBlocks(text)) {
    const title = /^ {0,3}#{1,6}\s+(.+?)\s*#*\s*$/.exec(line)?.[1];
    if (title) {
      const base = slug(title);
      const times = seen.get(base) ?? 0;
      seen.set(base, times + 1);
      anchors.add(times === 0 ? base : `${base}-${times}`);
    }
    for (const [, id] of line.matchAll(/<a (?:id|name)="([^"]+)"/g)) anchors.add(id);
  }
  return anchors;
};

const targetsOf = line => {
  const prose = line.replace(/`[^`]*`/g, '');
  const targets = [
    ...[...prose.matchAll(/\]\(\s*<?([^)\s>]+)>?(?:\s+"[^"]*")?\s*\)/g)].map(m => m[1]),
    ...[...prose.matchAll(/^\s*\[[^\]]+\]:\s*(\S+)/g)].map(m => m[1]),
    ...[...line.matchAll(BARE_GITHUB)].map(m => m[0]),
    ...[...prose.matchAll(/<(?:img|a|source)\b[^>]*?\b(?:src|href|srcset)="([^"]+)"/g)].map(m => m[1]),
  ];
  return [...new Set(targets)];
};

/**
 * Liens, chemins et commandes qui ne mènent nulle part.
 * `docs` : chemin → texte des documents. `repo` : tous les fichiers suivis. `scripts` : commandes npm, par dossier.
 */
export const deadLinks = (docs, repo, scripts) => {
  const files = new Set(repo);
  const folders = new Set(
    repo.flatMap(f =>
      f
        .split('/')
        .slice(0, -1)
        .map((_, i, parts) => parts.slice(0, i + 1).join('/')),
    ),
  );
  const exists = p => files.has(p) || folders.has(p.replace(/\/$/, ''));
  const anchors = new Map();
  const hasAnchor = (file, anchor) => {
    if (!docs.has(file)) return true;
    if (!anchors.has(file)) anchors.set(file, anchorsOf(docs.get(file)));
    return anchors.get(file).has(anchor);
  };
  const matches = pattern => {
    const shape = pattern
      .split(/(\*\*\/?|\*)/)
      .map(part => (part.startsWith('**') ? '.*' : part === '*' ? '[^/]*' : part.replace(/[.+?^$()|[\]\\{}]/g, '\\$&')))
      .join('');
    const whole = new RegExp(`^${shape}$`);
    return repo.some(f => whole.test(f)) || [...folders].some(f => whole.test(f));
  };

  return [...docs].flatMap(([file, text]) => {
    const dir = path.posix.dirname(file);
    const commands = new Set([...(scripts['.'] ?? []), ...(scripts[dir] ?? [])]);
    return withoutBlocks(text).flatMap((line, i) => {
      const dead = (target, why) => ({ file, line: i + 1, target, why });
      const links = targetsOf(line).flatMap(raw => {
        const here = ON_GITHUB.exec(raw)?.[1];
        if (!here && /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(raw)) return [];
        const [where = '', anchor] = decodeURIComponent(here ?? raw).split('#');
        const target = where === '' ? file : here ? where : path.posix.normalize(path.posix.join(dir, where));
        if (!exists(target)) return [dead(raw, 'fichier absent')];
        return anchor && !hasAnchor(target, anchor) ? [dead(raw, 'titre absent')] : [];
      });
      if (DATED.has(file)) return links;
      const quoted = [...line.matchAll(/`([^`]+)`/g)].map(m => m[1]);
      return [
        ...links,
        ...quoted
          .filter(q => TOP_FOLDERS.test(q) && !/[\s<>…]/.test(q))
          .map(q => q.replace(/(?::\d+(?:-\d+)?|#.*)$/, ''))
          .filter(q => (q.includes('*') ? !matches(q) : !exists(q)))
          // Un chemin peut être relatif au dossier du document (worker/README.md cite `src/index.ts`).
          .filter(q => dir === '.' || (q.includes('*') ? !matches(`${dir}/${q}`) : !exists(`${dir}/${q}`)))
          .map(q => dead(q, 'chemin absent')),
        ...[...line.matchAll(/\bnpm run ([\w:-]+)/g)]
          .map(m => m[1])
          .filter(name => !commands.has(name) && !Object.values(scripts).some(list => list.includes(name)))
          .map(name => dead(`npm run ${name}`, 'commande absente')),
      ];
    });
  });
};

/** Liens morts du dépôt. */
export const checkLinks = () => {
  const repo = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], {
    cwd: ROOT,
    encoding: 'utf8',
  })
    .split('\n')
    // Un document déplacé reste dans la liste de Git jusqu'au commit.
    .filter(file => file && existsSync(path.join(ROOT, file)));
  const read = file => readFileSync(path.join(ROOT, file), 'utf8');
  return deadLinks(
    new Map(repo.filter(f => DOCUMENT.test(f)).map(f => [f, read(f)])),
    repo,
    Object.fromEntries(
      ['.', 'worker', 'edge'].map(dir => [
        dir,
        Object.keys(JSON.parse(read(path.posix.join(dir, 'package.json'))).scripts ?? {}),
      ]),
    ),
  );
};

export const linksMessage = found =>
  `Lien mort dans un document :\n${found.map(f => `  ${f.file}:${f.line} : ${f.target} (${f.why})`).join('\n')}`;

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const found = checkLinks();
  if (found.length > 0) {
    console.error(linksMessage(found));
    process.exitCode = 1;
  } else console.log('Documents : aucun lien mort.');
}
