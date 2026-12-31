// Moteur de synchronisation, seul : ni navigateur, ni React, ni réseau. Drive, les copies de
// l'appareil et l'écran sont de simples variables.
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { canonicalize, emptyData } from '../schema';
import { createEngine, SessionClosed, withoutMonthPoints, type AsideEntry, type DriveVersion } from './engine';
import type { AppDoc } from '../../types';

/** Un document reconnaissable à ses marques : chaque saisie en ajoute une. */
type Marked = AppDoc & { marks: string[] };
const docWith = (...marks: string[]): Marked => ({ ...emptyData(), marks });
const marksOf = (content: unknown): string[] =>
  content && typeof content === 'object' && 'marks' in content && Array.isArray(content.marks)
    ? content.marks.map(String)
    : [];

const bench = () => {
  const world = {
    shown: docWith(),
    aside: [] as (AsideEntry & { id: string })[],
    remembered: [] as { fileId: string; content: unknown }[],
    storageFull: false,
    now: 1_000,
    asideGate: null as Promise<void> | null,
  };
  const engine = createEngine({
    shown: () => world.shown,
    content: () => world.shown,
    show: raw => {
      world.shown = docWith(...marksOf(raw));
    },
    clear: () => {
      world.shown = docWith();
    },
    remember: (fileId, content) => {
      world.remembered.push({ fileId, content });
    },
    setAside: async entry => {
      if (world.asideGate) await world.asideGate;
      if (world.storageFull) throw new Error('SET_ASIDE_FULL');
      const id = `mise-de-cote-${world.aside.length + 1}`;
      world.aside.push({ ...entry, id });
      return id;
    },
    now: () => world.now,
  });
  /** Chargement ordinaire du fichier. */
  const load = (v: DriveVersion) => {
    engine.showDrive(v, { kept: true });
    engine.markLoaded();
  };
  const edit = (mark: string) => {
    world.shown = docWith(...world.shown.marks, mark);
  };
  return { world, engine, load, edit };
};
const version = (revision: string, ...marks: string[]): DriveVersion => ({
  fileId: 'fichier-1',
  revision,
  content: docWith(...marks),
  savedAt: '2026-10-14T08:00:00.000Z',
});

describe('état de Drive', () => {
  it('fichier, révision, contenu, date et copie hors ligne changent ensemble', () => {
    const { engine, world, load } = bench();
    load({ ...version('1', 'a'), account: 'compte-1' });
    world.now = 2_000;
    engine.adopt({
      revision: '2',
      content: docWith('a', 'b'),
      savedAt: '2026-10-15T08:00:00.000Z',
      stamp: { at: '2026-10-15T08:00:00.000Z', device: 'téléphone', deviceId: 'd1' },
    });
    expect(engine.drive).toEqual({
      fileId: 'fichier-1',
      account: 'compte-1',
      revision: '2',
      canon: canonicalize(docWith('a', 'b')),
      savedAt: '2026-10-15T08:00:00.000Z',
      checkedAt: 2_000,
      stamp: { at: '2026-10-15T08:00:00.000Z', device: 'téléphone', deviceId: 'd1' },
    });
    expect(world.remembered.at(-1)).toEqual({ fileId: 'fichier-1', content: docWith('a', 'b') });
    // Le compte Google suit le fichier : gardé pour le même, oublié pour un autre dont on ne sait rien.
    engine.adopt({ fileId: 'fichier-2', revision: '1', content: docWith(), savedAt: null });
    expect(engine.drive.account).toBeNull();
  });

  it("un écart entre l'écran et Drive est une modification locale, jamais avant un chargement", () => {
    const { engine, load, edit } = bench();
    edit('avant chargement');
    expect(engine.hasLocalEdits()).toBe(false);
    load(version('1', 'a'));
    expect(engine.hasLocalEdits()).toBe(false);
    edit('b');
    expect(engine.hasLocalEdits()).toBe(true);
  });

  it("une écriture dont la réponse s'est perdue est reconnue, jusqu'à la version suivante", () => {
    const { engine, load } = bench();
    load(version('1', 'a'));
    engine.noteAttempt('contenu envoyé');
    expect(engine.wroteItself('contenu envoyé')).toBe(true);
    expect(engine.wroteItself("contenu d'un autre appareil")).toBe(false);
    engine.adopt(version('2', 'a', 'b'));
    expect(engine.wroteItself('contenu envoyé')).toBe(false);
  });

  it('la copie hors ligne sert de référence, sa révision reste inconnue', () => {
    const { engine, edit, world } = bench();
    engine.showOffline('fichier-1', docWith('a'));
    expect(engine).toMatchObject({ loaded: false, hasData: true, drive: { fileId: 'fichier-1', revision: null } });
    expect(world.remembered).toEqual([]);
    edit('b');
    expect(engine.hasLocalEdits()).toBe(true);
  });
});

describe('afficher un autre document', () => {
  it("une version de Drive ne remplace jamais des saisies que rien d'autre ne garde", () => {
    const { engine, world, load, edit } = bench();
    load(version('1', 'a'));
    edit('b');
    expect(engine.showDrive(version('2', 'a', 'autre appareil'))).toBe(false);
    expect(world.shown.marks).toEqual(['a', 'b']);
    expect(engine.drive.revision).toBe('1');
  });

  it("remplacer met d'abord l'état affiché de côté, et donne de quoi annuler", async () => {
    const { engine, world, load, edit } = bench();
    load(version('1', 'a'));
    edit('b');
    await expect(engine.replace(docWith('ancien'), { reason: 'restore', label: 'Avant le retour' })).resolves.toEqual({
      ok: true,
      undoId: 'mise-de-cote-1',
    });
    expect(world.shown.marks).toEqual(['ancien']);
    expect(world.aside).toMatchObject([
      { reason: 'restore', label: 'Avant le retour', fileId: 'fichier-1', savedAt: new Date(1_000).toISOString() },
    ]);
    expect(marksOf(world.aside[0].data)).toEqual(['a', 'b']);
    // La sauvegarde automatique verra l'écart avec Drive et l'enverra.
    expect(engine.hasLocalEdits()).toBe(true);
  });

  it("stockage plein : rien n'est remplacé, sauf import (le fichier importé existe ailleurs)", async () => {
    const { engine, world, load } = bench();
    load(version('1', 'a'));
    world.storageFull = true;
    await expect(engine.replace(docWith('ancien'), { reason: 'restore', label: 'x' })).resolves.toEqual({
      ok: false,
      why: 'set-aside-failed',
    });
    expect(world.shown.marks).toEqual(['a']);
    await expect(engine.replace(docWith('importé'), { reason: 'import', label: 'x', optional: true })).resolves.toEqual(
      { ok: true, undoId: undefined },
    );
    expect(world.shown.marks).toEqual(['importé']);
  });

  it("déconnexion pendant la mise de côté : rien ne s'affiche ensuite", async () => {
    const { engine, world, load } = bench();
    load(version('1', 'a'));
    let release = () => {};
    world.asideGate = new Promise<void>(resolve => {
      release = resolve;
    });
    const replacing = engine.replace(docWith('ancien'), { reason: 'restore', label: 'x' });
    engine.close();
    release();
    await expect(replacing).rejects.toBeInstanceOf(SessionClosed);
    expect(world.shown.marks).toEqual([]);
  });
});

describe('fin de session', () => {
  it("une réponse arrivée après la déconnexion n'est jamais rendue, réussite ou échec", async () => {
    const { engine, load } = bench();
    load(version('1', 'a'));
    let ok = (_: string) => {},
      fail = (_: Error) => {};
    const success = engine.live(
      new Promise<string>(resolve => {
        ok = resolve;
      }),
    );
    const failure = engine.live(
      new Promise<string>((_, reject) => {
        fail = reject;
      }),
    );
    engine.close();
    ok('révision 2');
    fail(new Error('réseau'));
    await expect(success).rejects.toBeInstanceOf(SessionClosed);
    await expect(failure).rejects.toBeInstanceOf(SessionClosed);
    expect(engine).toMatchObject({ loaded: false, hasData: false, drive: { fileId: null, revision: null, canon: '' } });
  });

  it('une tâche en attente ne commence pas après la déconnexion ; la session suivante travaille normalement', async () => {
    const { engine } = bench();
    let release = () => {};
    const first = engine.exclusive(
      () =>
        new Promise<void>(resolve => {
          release = resolve;
        }),
    );
    let started = false;
    const second = engine.exclusive(async () => {
      started = true;
    });
    await Promise.resolve();
    engine.close();
    release();
    await expect(first).rejects.toBeInstanceOf(SessionClosed);
    await expect(second).rejects.toBeInstanceOf(SessionClosed);
    expect(started).toBe(false);
    await expect(engine.exclusive(async () => 'fait')).resolves.toBe('fait');
  });

  it('un accès à Drive à la fois, et un échec ne bloque pas le suivant', async () => {
    const { engine } = bench();
    const order: string[] = [];
    const task = (name: string, fails = false) =>
      engine.exclusive(async () => {
        order.push(`${name} commence`);
        await Promise.resolve();
        order.push(`${name} finit`);
        if (fails) throw new Error(name);
      });
    const results = await Promise.allSettled([task('un', true), task('deux')]);
    expect(results.map(r => r.status)).toEqual(['rejected', 'fulfilled']);
    expect(order).toEqual(['un commence', 'un finit', 'deux commence', 'deux finit']);
  });
});

// ---------------------------------------------------------------------------
// Suites d'actions tirées au hasard : deux appareils, stockage parfois plein.
// Rien de ce qui a été saisi ne disparaît : chaque marque est à l'écran, sur Drive (historique
// compris) ou dans une version mise de côté.
// ---------------------------------------------------------------------------
type Step =
  | { do: 'saisir' }
  | { do: 'autre appareil' }
  | { do: 'enregistrer'; keep: 'local' | 'remote' }
  | { do: 'relire'; keep: 'local' | 'remote' }
  | { do: 'restaurer'; which: number }
  | { do: 'annuler' }
  | { do: 'stockage'; full: boolean };
const step: fc.Arbitrary<Step> = fc.oneof(
  { weight: 4, arbitrary: fc.constant<Step>({ do: 'saisir' }) },
  { weight: 2, arbitrary: fc.constant<Step>({ do: 'autre appareil' }) },
  {
    weight: 3,
    arbitrary: fc.record({
      do: fc.constant('enregistrer' as const),
      keep: fc.constantFrom('local' as const, 'remote' as const),
    }),
  },
  {
    weight: 2,
    arbitrary: fc.record({
      do: fc.constant('relire' as const),
      keep: fc.constantFrom('local' as const, 'remote' as const),
    }),
  },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('restaurer' as const), which: fc.nat(20) }) },
  { weight: 1, arbitrary: fc.constant<Step>({ do: 'annuler' }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('stockage' as const), full: fc.boolean() }) },
);

describe("suites d'actions au hasard", () => {
  it('aucune saisie ne disparaît, et la référence suit toujours sa révision', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { minLength: 5, maxLength: 40 }), async steps => {
        const { engine, world, load, edit } = bench();
        const history: Marked[] = [docWith('départ')];
        const head = () => ({
          fileId: 'fichier-1',
          revision: String(history.length),
          content: history[history.length - 1],
          savedAt: null,
        });
        const made = ['départ'];
        let lastUndo: string | undefined;
        load(head());

        /** Choix entre deux versions, comme l'écran de conflit : l'autre est mise de côté d'abord, sinon rien ne change. */
        const choose = (keep: 'local' | 'remote') => {
          if (world.storageFull) return;
          const remote = head();
          const discarded = keep === 'local' ? remote.content : world.shown;
          world.aside.push({
            id: `conflit-${world.aside.length}`,
            reason: 'conflict',
            label: '',
            savedAt: null,
            data: discarded,
          });
          engine.adopt(remote);
          if (keep === 'remote') engine.showChosen(remote.content);
        };

        for (const s of steps) {
          if (s.do === 'saisir') {
            const m = `ici-${made.length}`;
            made.push(m);
            edit(m);
          } else if (s.do === 'autre appareil') {
            const m = `ailleurs-${made.length}`;
            made.push(m);
            history.push(docWith(...head().content.marks, m));
          } else if (s.do === 'enregistrer') {
            if (!engine.hasLocalEdits()) continue;
            if (engine.drive.revision !== head().revision) {
              choose(s.keep);
              continue;
            }
            history.push(world.shown);
            engine.adopt(head());
          } else if (s.do === 'relire') {
            if (engine.drive.revision !== head().revision && !engine.showDrive(head())) choose(s.keep);
          } else if (s.do === 'restaurer') {
            const before = world.shown;
            const done = await engine.replace(history[s.which % history.length], { reason: 'restore', label: 'copie' });
            expect(done.ok).toBe(!world.storageFull);
            if (done.ok) lastUndo = done.undoId;
            else expect(world.shown).toBe(before);
          } else if (s.do === 'annuler') {
            const entry = world.aside.find(e => e.id === lastUndo);
            if (entry && (await engine.replace(entry.data, { reason: 'recover', label: 'annulation' })).ok) {
              expect(world.shown.marks).toEqual(marksOf(entry.data));
              lastUndo = undefined;
            }
          } else world.storageFull = s.full;

          const kept = new Set([world.shown, ...history, ...world.aside.map(e => e.data)].flatMap(marksOf));
          expect(made.filter(m => !kept.has(m))).toEqual([]);
          expect(engine.drive.canon).toBe(canonicalize(history[Number(engine.drive.revision) - 1]));
        }
      }),
      { numRuns: 150 },
    );
  });
});

describe("points du mois ajoutés par l'app (AUDIT-BUG-10)", () => {
  const form = (history: unknown[], label = 'Virement') =>
    canonicalize({ accounts: [{ id: 'a', name: label, totalAmount: 1, ownedAmount: 1, movements: [] }], history });
  const point = (date: string) => ({ date, totalAmount: 1, ownedAmount: 1 });

  it('seuls ceux du mois en cours sont ignorés', () => {
    const drive = form([point('2026-12-01'), point('2027-01-01')]);
    expect(withoutMonthPoints(form([point('2026-12-01'), point('2027-01-02')]), '2027-01')).toBe(
      withoutMonthPoints(drive, '2027-01'),
    );
    expect(withoutMonthPoints(form([point('2026-12-01')]), '2027-01')).toBe(withoutMonthPoints(drive, '2027-01'));
    expect(withoutMonthPoints(form([point('2026-12-02')]), '2027-01')).not.toBe(withoutMonthPoints(drive, '2027-01'));
  });

  it("un nom de compte qui ressemble à la liste n'est jamais touché", () => {
    const name = '"history":[{"date":"2027-01-01"}]';
    expect(withoutMonthPoints(form([point('2027-01-02')], name), '2027-01')).toBe(form([], name));
  });

  it("liste d'une forme inattendue : laissée telle quelle, donc comptée comme une différence", () => {
    const odd = '{"history":[{"date":"2027-01-01","extra":[1,2]}]}';
    expect(withoutMonthPoints(odd, '2027-01')).toBe(odd);
  });
});
