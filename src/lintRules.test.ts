// @vitest-environment node
// Les règles maison de eslint.config.js et les options strictes de TypeScript échouent bien sur un exemple fautif, et laissent passer la bonne écriture.
// (Couleurs : src/components/paletteGuard.test.ts.)
import { describe, expect, it } from 'vitest';
import { ESLint, Linter } from 'eslint';
import ts from 'typescript';
import tseslint from 'typescript-eslint';

// Chemin en variable : la configuration du lint est un module JavaScript sans types.
const CONFIG = '../eslint.config.js';
const { default: blocks }: { default: Linter.Config[] } = await import(/* @vite-ignore */ CONFIG);

/** Règles maison du bloc qui vise ces fichiers, sans les règles qui lisent les types. */
const problems = (code: string, files = 'src/**/*.{ts,tsx}'): string[] => {
  const own = blocks.find(b => b.files?.includes(files) && b.rules && 'no-restricted-syntax' in b.rules);
  const reasons = blocks.find(b => b.plugins && 'pecule' in b.plugins);
  return new Linter({ configType: 'flat' })
    .verify(
      code,
      [
        { files: ['**/*.ts'], languageOptions: { parser: tseslint.parser as Linter.Parser } },
        { ...reasons },
        {
          files: ['**/*.ts'],
          rules: {
            'no-restricted-syntax': own?.rules?.['no-restricted-syntax'],
            'no-empty': 'error',
            'no-console': 'error',
          },
        },
      ],
      'src/lib/exemple.ts',
    )
    .map(m => m.message);
};

describe('erreur ignorée : seulement par ignore(raison)', () => {
  it.each([
    ['catch vide', 'try { save(); } catch {}'],
    ['catch vide avec un commentaire', 'try { save(); } catch { /* tant pis */ }'],
    ['retour fixe', 'const f = () => { try { return read(); } catch { return null; } };'],
    ['retour fixe, erreur nommée', 'const f = () => { try { return read(); } catch (e) { return []; } };'],
    ['retour sans valeur', 'const f = () => { try { save(); } catch { return; } };'],
    ["repli venu d'ailleurs", 'const f = (d) => { try { return read(); } catch { return d; } };'],
    ['promesse, rien', 'load().catch(() => undefined);'],
    ['promesse, bloc vide', 'load().catch(() => {});'],
    ['promesse, valeur fixe', 'const x = await load().catch(() => false);'],
    ['liste vidée par une panne', 'load().then(setRows).catch(() => setRows([]));'],
    ['raison vide', "load().catch(ignore(''));"],
    ['raison absente', 'load().catch(ignore());'],
  ])('refuse : %s', (_, code) => {
    expect(problems(code)).not.toEqual([]);
    expect(problems(code, 'worker/src/**/*.ts')).not.toEqual([]);
  });

  it.each([
    ['raison écrite', "load().catch(ignore('hors ligne : retenté au retour du réseau', null));"],
    [
      'raison écrite dans un catch',
      "const f = () => { try { return read(); } catch (e) { return ignore('stockage bloqué', null)(e); } };",
    ],
    ['panne montrée', "load().catch(() => setState('failed'));"],
    ['panne traitée', "try { save(); } catch { addToast({ message: 'Échec' }); }"],
  ])('accepte : %s', (_, code) => expect(problems(code)).toEqual([]));
});

describe('arrondi et mise en forme : une seule écriture', () => {
  it.each([
    ['arrondi au centime', 'const f = (x) => Math.round(x * 100) / 100;'],
    ['coupe au centime', 'const f = (x) => Math.floor(x * 100) / 100;'],
    ['arrondi par le texte', 'const f = (x) => Number(x.toFixed(2));'],
  ])('refuse : %s', (_, code) => {
    expect(problems(code)).toHaveLength(1);
    expect(problems(code, 'worker/src/**/*.ts')).toHaveLength(1);
  });
  it.each([
    ['date', "const f = (d) => d.toLocaleDateString('fr-FR');"],
    ['heure', "const f = (d) => d.toLocaleTimeString('fr-FR');"],
    ['nombre', "const f = (n) => n.toLocaleString('fr-FR');"],
    ['format à soi', "const F = new Intl.DateTimeFormat('fr-FR');"],
    ['jour retourné', "const f = (iso) => iso.split('-').reverse().join('/');"],
  ])('refuse hors de format.ts : %s', (_, code) => expect(problems(code)).toHaveLength(1));

  it('accepte les fonctions communes, et un pourcentage arrondi', () => {
    expect(problems('const f = (x, d) => [round2(x), slashDay(d), Math.round(x * 100)];')).toEqual([]);
  });
  it.each([
    ['src/lib/money.ts', /Arrondi/],
    ['src/lib/format.ts', /Mise en forme/],
  ])('%s garde les autres règles', async (file, lifted) => {
    const config: Linter.Config = await new ESLint().calculateConfigForFile(file);
    const messages = JSON.stringify(config.rules?.['no-restricted-syntax']);
    expect(messages).not.toMatch(lifted);
    for (const kept of [/clockDate/, /Erreur ignorée/, /palette/]) expect(messages).toMatch(kept);
  });
});

describe('dérogation : une règle nommée et une raison', () => {
  it.each([
    ['sans raison', '// eslint-disable-next-line no-console\nconsole.log(1);'],
    ['raison vide', '// eslint-disable-next-line no-console -- \nconsole.log(1);'],
    ['sans règle', '// eslint-disable-next-line -- on verra plus tard\nconsole.log(1);'],
    ['tout un fichier', '/* eslint-disable no-console -- journal de mise au point */\nconsole.log(1);'],
    ['devenue inutile', '// eslint-disable-next-line no-console -- journal de mise au point\nrun();'],
  ])('refuse : %s', (_, code) => expect(problems(code)).not.toEqual([]));

  it('accepte une ligne, une règle, une raison', () => {
    expect(problems('// eslint-disable-next-line no-console -- journal de mise au point\nconsole.log(1);')).toEqual([]);
  });
});

describe('« any » interdit partout, tests compris', () => {
  it.each(['src/lib/exemple.ts', 'src/lib/exemple.test.ts', 'worker/test/exemple.test.ts', 'e2e/exemple.spec.ts'])(
    '%s',
    async file => {
      const config: Linter.Config = await new ESLint().calculateConfigForFile(file);
      expect(config.rules?.['@typescript-eslint/no-explicit-any']).toEqual([2]);
    },
  );
});

describe('options strictes de TypeScript', () => {
  /** Codes d'erreur d'un exemple, avec les options de ce tsconfig. */
  const errors = (tsconfig: string, code: string): number[] => {
    const read = ts.getParsedCommandLineOfConfigFile(
      tsconfig,
      {},
      { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => undefined },
    );
    const options: ts.CompilerOptions = { ...read?.options, noEmit: true, types: [] };
    const host = ts.createCompilerHost(options);
    const original = host.getSourceFile.bind(host);
    host.getSourceFile = (name, target) =>
      name === 'exemple.ts' ? ts.createSourceFile(name, code, target) : original(name, target);
    return ts.getPreEmitDiagnostics(ts.createProgram(['exemple.ts'], options, host)).map(d => d.code);
  };

  it.each(['tsconfig.strict.json', 'worker/tsconfig.json', 'edge/tsconfig.json'])(
    '%s : un indice hors de la liste et un retour oublié sont refusés',
    tsconfig => {
      expect(errors(tsconfig, 'export const first = (names: string[]): string => names[0];')).toEqual([2322]);
      expect(errors(tsconfig, 'export const sign = (n: number) => { if (n > 0) return 1; };')).toEqual([7030]);
      expect(errors(tsconfig, 'export const first = (names: string[]): string | undefined => names[0];')).toEqual([]);
    },
    60_000,
  );
});
