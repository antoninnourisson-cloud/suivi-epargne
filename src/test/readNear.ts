import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/** Texte d'un fichier du dépôt, situé par rapport au test : `readNear('../wrangler.toml', import.meta.url)`. */
export const readNear = (path: string, from: string): string =>
  // `.href` : les types de Cloudflare et de Node décrivent deux classes URL différentes ; un texte convient aux deux.
  readFileSync(fileURLToPath(new URL(path, from).href), 'utf8');
