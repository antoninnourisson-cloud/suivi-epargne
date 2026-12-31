// @vitest-environment node
// Dépendances : ce qui a le droit de lancer un script à l'installation, et la version du projet.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

interface Manifest {
  version: string;
  allowScripts?: Record<string, boolean>;
}
interface Lock {
  version: string;
  packages: Record<string, { version?: string; hasInstallScript?: boolean }>;
}
const read = <T>(path: string): T => JSON.parse(readFileSync(path, 'utf8')) as T;

describe.each(['.', 'worker', 'edge'])('dépendances de %s', dir => {
  const manifest = read<Manifest>(`${dir}/package.json`);
  const lock = read<Lock>(`${dir}/package-lock.json`);

  it('scripts d’installation : exactement les versions installées, ni une oubliée, ni une ancienne', () => {
    const wanted = Object.entries(lock.packages)
      .filter(([, p]) => p.hasInstallScript)
      .map(([path, p]) => `${path.split('node_modules/').at(-1)}@${p.version}`)
      // Propre à macOS : ni la CI ni l'ordinateur du projet ne l'installent, son script n'est pas autorisé.
      .filter(name => !name.startsWith('fsevents@'));
    expect(Object.keys(manifest.allowScripts ?? {}).sort()).toEqual([...new Set(wanted)].sort());
  });

  it('même version dans package.json et package-lock.json', () => {
    expect(lock.version).toBe(manifest.version);
  });
});

describe('version du projet (MAINTENANCE.md § 2)', () => {
  it('0.9 jusqu’à la recette de la v1.0, puis 1.0.0 et au-delà ; jamais 0.0.0 ni une version datée', () => {
    expect(read<Manifest>('package.json').version).toMatch(/^(0\.9|[1-9]\.\d+)\.\d+$/);
  });
});
