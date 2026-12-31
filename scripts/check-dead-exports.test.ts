// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { findDeadExports } from './check-dead-exports.mjs';

const find = (files: Record<string, string>) => findDeadExports(new Map(Object.entries(files)));

describe('exports morts', () => {
  it("signale ce que rien n'utilise, et à part ce que seuls les tests lisent", () => {
    expect(
      find({
        'src/lib/calcul.ts':
          'export const utile = 1;\nexport const mort = 2;\nexport const teste = 3;\nexport const interne = 4;\nconst x = interne;',
        'src/lib/calcul.test.ts': "import { teste } from './calcul';",
        'src/App.tsx': "import { utile } from './lib/calcul';",
      }),
    ).toEqual({
      dead: ['src/lib/calcul.ts : mort'],
      testOnly: ['src/lib/calcul.ts : teste'],
      local: ['src/lib/calcul.ts : interne'],
    });
  });

  it('suit les relais : un nom relayé par une façade reste utilisé, un relais que personne ne lit est mort', () => {
    expect(
      find({
        'src/drive/session.ts': 'export const ouvrir = 1;\nexport interface Etat { a: 1 }',
        'src/drive/index.ts': "export { ouvrir } from './session';\nexport type { Etat } from './session';",
        'src/App.tsx': "import { ouvrir } from './drive';",
      }).dead,
    ).toEqual(['src/drive/index.ts : Etat']);
  });

  it('compte les chargements à la demande, les modules entiers, les types importés sur place et les workers', () => {
    expect(
      find({
        'src/a.ts': 'export const a = 1;',
        'src/b.ts': 'export const b = 1;',
        'src/c.ts': 'export interface C { x: 1 }',
        'src/d.worker.ts': 'export interface D { x: 1 }',
        'src/App.tsx':
          "import * as b from './b';\nvoid import('./a');\nexport default b;\nlet c: import('./c').C;\nnew Worker(new URL('./d.worker.ts', import.meta.url));",
      }),
    ).toEqual({ dead: [], testOnly: [], local: [] });
  });
});
