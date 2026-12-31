// Tests du générateur de données extrêmes (lot 5.1). Les règles de cohérence sont revérifiées ici par un
// code à part, qui ne réutilise rien du générateur.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { AccountMovement, GlobalAppData } from '../../types';
import { type Cents, ZERO, plus, signedCents, toCents } from '../../lib/cents';
import { savingsMonthOfPay } from '../../lib/payCalendar';
import { migrate } from '../../lib/schema';
import { auditDocument } from '../../lib/audit/auditDocument';
import { must } from '../../lib/must';
import { assertIsolated, countTraps, generateChaos } from './generate';

const SEEDS = [1, 2, 3];
const docs = new Map<number, GlobalAppData>();
const docOf = (seed: number): GlobalAppData => {
  const cached = docs.get(seed);
  if (cached) return cached;
  const doc = generateChaos({ seed });
  docs.set(seed, doc);
  return doc;
};

const movesOf = (doc: GlobalAppData): { accountId: string; m: AccountMovement }[] =>
  doc.accounts.flatMap(a => a.movements.map(m => ({ accountId: a.id, m })));
const sum = (list: Cents[]): Cents => list.reduce((t, c) => plus(t, c), ZERO);
/** Mouvements triés par date, l'ordre d'enregistrement gardé dans un même jour. */
const byDate = (list: AccountMovement[]): AccountMovement[] =>
  list
    .map((m, i) => ({ m, i }))
    .sort((a, b) => (a.m.date < b.m.date ? -1 : a.m.date > b.m.date ? 1 : a.i - b.i))
    .map(x => x.m);

describe('generateChaos : graine', () => {
  it('même graine, même JSON', () => {
    expect(JSON.stringify(generateChaos({ seed: 1 }))).toBe(JSON.stringify(docOf(1)));
  });

  it('deux graines, deux documents différents', () => {
    expect(JSON.stringify(docOf(2))).not.toBe(JSON.stringify(docOf(1)));
  });
});

describe('generateChaos : volume et étendue', () => {
  const doc = docOf(1);
  const moves = movesOf(doc);

  it('au moins 25 000 mouvements', () => {
    expect(moves.length).toBeGreaterThanOrEqual(25_000);
  });

  it('du 1er janvier 2019 au 29 février 2028', () => {
    const dates = moves.map(x => x.m.date).sort();
    expect(dates[0]).toBe('2019-01-01');
    expect(dates[dates.length - 1]).toBe('2028-02-29');
  });

  it('au moins dix types de compte, avec et sans part des parents', () => {
    expect(new Set(doc.accounts.map(a => a.type)).size).toBeGreaterThanOrEqual(10);
    const parental = (id: string) => moves.some(x => x.accountId === id && x.m.kind === 'parental');
    expect(doc.accounts.some(a => parental(a.id))).toBe(true);
    expect(doc.accounts.some(a => !parental(a.id))).toBe(true);
  });
});

describe.each(SEEDS)('generateChaos : cohérence, graine %i', seed => {
  const doc = docOf(seed);
  const moves = movesOf(doc);

  it('soldes = sommes des mouvements, au centime', () => {
    for (const a of doc.accounts) {
      const own = sum(a.movements.filter(m => m.kind !== 'parental').map(signedCents));
      const parental = sum(a.movements.filter(m => m.kind === 'parental').map(signedCents));
      expect(own, a.id).toBe(toCents(a.ownedAmount));
      expect(parental, a.id).toBe(toCents(a.parentalCapital));
      expect(plus(own, parental), a.id).toBe(toCents(a.totalAmount));
    }
  });

  it('aucun solde négatif, à aucune date', () => {
    for (const a of doc.accounts) {
      let own = ZERO;
      let parental = ZERO;
      for (const m of byDate(a.movements)) {
        if (m.kind === 'parental') parental = plus(parental, signedCents(m));
        else own = plus(own, signedCents(m));
        expect(own >= ZERO && parental >= ZERO, `${a.id} ${m.id}`).toBe(true);
      }
    }
  });

  it('chaque virement : deux moitiés, deux comptes, même montant, sens opposés', () => {
    const legs = new Map<string, { accountId: string; m: AccountMovement }[]>();
    for (const x of moves) if (x.m.linkId) legs.set(x.m.linkId, [...(legs.get(x.m.linkId) ?? []), x]);
    expect(legs.size).toBeGreaterThan(0);
    for (const [linkId, pair] of legs) {
      expect(pair.length, linkId).toBe(2);
      const [a, b] = [must(pair[0], 'moitié'), must(pair[1], 'moitié')];
      expect(a.accountId, linkId).not.toBe(b.accountId);
      expect(toCents(a.m.amount), linkId).toBe(toCents(b.m.amount));
      expect(a.m.type, linkId).not.toBe(b.m.type);
    }
  });

  it('chaque payId désigne une paie, au mois d’épargne de la règle', () => {
    const pays = doc.pays ?? [];
    const ids = new Set(pays.map(p => p.id));
    const linked = moves.filter(x => x.m.payId);
    expect(linked.length).toBeGreaterThan(0);
    for (const x of linked) expect(ids.has(x.m.payId ?? ''), x.m.id).toBe(true);
    for (const p of pays) {
      expect(p.savingsMonth, p.id).toBe(savingsMonthOfPay({ receivedOn: p.receivedOn, savingsMonth: '' }));
      // Règle du 15, réécrite ici.
      const [y, m, d] = p.receivedOn.split('-').map(Number);
      const month = (y ?? 0) * 12 + (m ?? 0) - 1 + ((d ?? 0) >= 15 ? 1 : 0);
      const expected = `${Math.floor(month / 12)}-${String((month % 12) + 1).padStart(2, '0')}`;
      expect(p.savingsMonth, p.id).toBe(expected);
    }
  });

  it('identifiants uniques', () => {
    const unique = (list: string[]) => new Set(list).size === list.length;
    expect(unique(doc.accounts.map(a => a.id))).toBe(true);
    expect(unique(moves.map(x => x.m.id))).toBe(true);
    expect(unique((doc.pays ?? []).map(p => p.id))).toBe(true);
  });

  it('chaque piège est présent au moins deux fois', () => {
    for (const [name, n] of Object.entries(countTraps(doc))) expect(n, name).toBeGreaterThanOrEqual(2);
  });

  it('migrate garde mouvements et soldes, et ne change plus rien la deuxième fois', () => {
    const once = migrate(doc);
    for (const a of doc.accounts) {
      const after = must(
        once.accounts.find(x => x.id === a.id),
        `compte ${a.id}`,
      );
      expect(after.movements, a.id).toEqual(a.movements);
      expect(after.ownedAmount, a.id).toBe(a.ownedAmount);
      expect(after.parentalCapital, a.id).toBe(a.parentalCapital);
      expect(after.totalAmount, a.id).toBe(a.totalAmount);
    }
    expect(once.accounts).toHaveLength(doc.accounts.length);
    expect(JSON.stringify(migrate(once))).toBe(JSON.stringify(once));
  });

  it('auditDocument ne signale aucun écart', () => {
    expect(auditDocument(doc).gaps).toEqual([]);
    expect(auditDocument(migrate(doc)).gaps).toEqual([]);
  });

  it('compte-titres sans sortie et totalDeposits exact', () => {
    const cto = must(
      doc.accounts.find(a => a.id === 'c-cto'),
      'compte-titres',
    );
    expect(cto.movements.some(m => m.type === 'OUT')).toBe(false);
    const deposits = sum(cto.movements.filter(m => m.type === 'IN' && !m.kind).map(m => toCents(m.amount)));
    expect(cto.totalDeposits).toBeDefined();
    expect(toCents(cto.totalDeposits ?? 0)).toBe(deposits);
  });

  it('history : un point par mois de 2019-01 à 2028-02, dernier point égal aux soldes', () => {
    expect(doc.history).toHaveLength(110);
    expect(doc.history[0]?.date.slice(0, 7)).toBe('2019-01');
    const last = must(doc.history[doc.history.length - 1], 'dernier point history');
    expect(last.date).toBe('2028-02-29');
    const owned = sum(doc.accounts.map(a => toCents(a.ownedAmount)));
    const total = sum(doc.accounts.map(a => toCents(a.totalAmount)));
    expect(toCents(last.ownedAmount)).toBe(owned);
    expect(toCents(last.totalAmount)).toBe(total);
  });
});

describe('assertIsolated', () => {
  it.each([
    ['VITE_API', 'https://www.googleapis.com/drive/v3'],
    ['AUTH', 'https://accounts.google.com/o/oauth2'],
    ['DRIVE', 'https://drive.google.com/file/d/x'],
    ['SITE', 'https://pecule-app.com'],
    ['VITE_BACKEND_URL', 'https://api.pecule-app.com'],
  ])('refuse %s = %s', (key, value) => {
    expect(() => assertIsolated({ [key]: value })).toThrow(/Générateur refusé/);
  });

  it.each(['https://serveur.example.org', 'http://192.168.1.10:8787', 'pas une adresse'])(
    'refuse un serveur qui n’est pas la machine locale : %s',
    url => {
      expect(() => assertIsolated({ VITE_BACKEND_URL: url })).toThrow(/VITE_BACKEND_URL/);
    },
  );

  it.each(['http://localhost:8787', 'http://127.0.0.1:8787', 'http://[::1]:8787', '', undefined])(
    'accepte la machine locale ou rien : %s',
    url => {
      expect(() => assertIsolated({ VITE_BACKEND_URL: url, AUTRE: undefined })).not.toThrow();
    },
  );

  it('generateChaos refuse de démarrer hors isolement', () => {
    expect(() => generateChaos({ seed: 1, movements: 10, env: { DRIVE: 'drive.google.com' } })).toThrow(
      /Générateur refusé/,
    );
  });
});

describe('isolement du dossier', () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap(name => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });

  it('aucun fichier publié n’importe test/chaos', () => {
    const published = files('src').filter(
      f => !f.replace(/\\/g, '/').startsWith('src/test/') && !/\.test\.tsx?$/.test(f),
    );
    expect(published.length).toBeGreaterThan(0);
    expect(published.filter(f => readFileSync(f, 'utf8').includes('test/chaos'))).toEqual([]);
  });
});
