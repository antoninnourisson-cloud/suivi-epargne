// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { isLinted, unformatted } from './pre-commit.mjs';

describe('contrôle avant commit', () => {
  it('relève un fichier mal mis en forme, et lui seul', async () => {
    const files: Record<string, string> = {
      'src/lib/juste.ts': "export const names = ['a', 'b'];\n",
      'src/lib/faux.ts': 'export const names=["a","b"]\n',
    };
    expect(await unformatted(Object.keys(files), f => files[f])).toEqual(['src/lib/faux.ts']);
  });

  it("laisse les fichiers écrits par un outil, les exemples d'époque et les textes", async () => {
    const kept = [
      'src/theme/m3.css',
      'src/lib/__fixtures__/v1.json',
      'docs/ROADMAP.md',
      'index.html',
      'public/icone.png',
    ];
    expect(await unformatted(kept, () => '{"a":1}   ')).toEqual([]);
  });

  it('passe au lint le code, pas le reste', () => {
    expect(
      ['src/App.tsx', 'worker/src/index.ts', 'scripts/a.mjs', 'src/index.css', 'package.json'].filter(isLinted),
    ).toEqual(['src/App.tsx', 'worker/src/index.ts', 'scripts/a.mjs']);
  });
});
