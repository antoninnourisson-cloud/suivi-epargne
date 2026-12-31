// @vitest-environment jsdom
// Saisie en cours de la clôture : gardée le temps de la session, jamais au-delà ni pour une autre année.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { clearTraces, storageKey } from '../../lib/storageKeys';
import {
  editDraft,
  emptyClosingEntry,
  isClosingEntryEmpty,
  loadClosingEntry,
  saveClosingEntry,
  withReading,
  withReadingError,
  type ClosingEntry,
} from './closingDrafts';

afterEach(() => {
  sessionStorage.clear();
  vi.restoreAllMocks();
});
const NOON = Date.UTC(2027, 0, 10, 12);
const HOUR = 60 * 60 * 1000;
const entry: ClosingEntry = {
  drafts: {
    credited: { la: '298,07' },
    values: { la: '10 298,07' },
    deposits: {},
    unchanged: ['lep'],
    claims: { ldds: 'm1' },
    rates: { av: '2,6' },
  },
  goal: '9000',
  notes: {
    av: {
      summary: 'Lu sur le relevé : taux 2,6 %.',
      warnings: ['Année 2025.'],
      filled: { rates: '2,6' },
      error: 'Fichier trop lourd (15 Mo au plus).',
    },
  },
};
const nothing = { entry: emptyClosingEntry(), amounts: {} };

describe('closingDrafts', () => {
  it('la saisie gardée est rendue telle quelle, douze heures au plus', () => {
    saveClosingEntry(2026, entry, { lep: 5135 }, NOON);
    // Avec ce que Gemini avait signalé, et le montant que « Inchangé » confirmait.
    expect(loadClosingEntry(2026, NOON + 11 * HOUR)).toEqual({ entry, amounts: { lep: 5135 } });
    expect(loadClosingEntry(2026, NOON + 13 * HOUR)).toEqual(nothing);
  });
  it('jamais rendue pour une autre année', () => {
    saveClosingEntry(2026, entry, {}, NOON);
    expect(loadClosingEntry(2027, NOON)).toEqual(nothing);
  });
  it('une saisie vide efface la précédente ; la déconnexion aussi', () => {
    saveClosingEntry(2026, entry, {}, NOON);
    saveClosingEntry(2026, emptyClosingEntry(), {}, NOON);
    expect(sessionStorage.length).toBe(0);
    saveClosingEntry(2026, entry, {}, NOON);
    clearTraces();
    expect(sessionStorage.length).toBe(0);
  });
  it('contenu illisible ou abîmé : saisie vide, ou seulement les textes valables', () => {
    sessionStorage.setItem(storageKey('closingDrafts'), '{cassé');
    expect(loadClosingEntry(2026, NOON)).toEqual(nothing);
    sessionStorage.setItem(
      storageKey('closingDrafts'),
      JSON.stringify({
        at: NOON,
        year: 2026,
        drafts: { credited: { la: 12, lep: '5' }, unchanged: [1, 'x'], claims: { la: null } },
        goal: 3,
        notes: { av: { summary: 'Lu' }, la: 'x' },
        amounts: { la: '12', lep: 3 },
      }),
    );
    expect(loadClosingEntry(2026, NOON).entry.notes).toEqual({});
    expect(loadClosingEntry(2026, NOON)).toEqual({
      entry: {
        drafts: { credited: { lep: '5' }, values: {}, deposits: {}, unchanged: ['x'], claims: {}, rates: {} },
        goal: null,
        notes: {},
      },
      amounts: { lep: 3 },
    });
  });
  it("l'un ou l'autre : solde tapé ou « Inchangé », montant crédité ou « Ce sont ces intérêts »", () => {
    const d = { ...emptyClosingEntry().drafts, unchanged: ['la', 'lep'], claims: { la: 'm1', ldds: 'm2' } };
    expect(editDraft(d, 'values', 'la', '10 298')).toMatchObject({
      values: { la: '10 298' },
      unchanged: ['lep'],
      claims: d.claims,
    });
    expect(editDraft(d, 'credited', 'la', '298')).toMatchObject({
      credited: { la: '298' },
      unchanged: d.unchanged,
      claims: { ldds: 'm2' },
    });
    expect(editDraft({ ...d, credited: { la: '298' } }, 'claims', 'la', 'm3')).toMatchObject({
      credited: {},
      claims: { la: 'm3', ldds: 'm2' },
    });
    // Vidé : la saisie est retirée, le reste ne bouge pas.
    expect(editDraft({ ...d, values: { la: '1' } }, 'values', 'la', ' ')).toEqual(d);
  });
  it("seconde lecture d'un relevé : seuls les champs encore tels que lus sont remplacés", () => {
    const first = withReading(emptyClosingEntry(), 'av', {
      summary: 'Lu 1',
      warnings: ['Année 2025.'],
      filled: { values: '5230,5', deposits: '1200', rates: '2,6' },
    });
    expect(first.drafts).toMatchObject({ values: { av: '5230,5' }, deposits: { av: '1200' }, rates: { av: '2,6' } });
    const corrected = { ...first, drafts: editDraft(first.drafts, 'deposits', 'av', '1300') };
    const failed = withReadingError(corrected, 'av', 'Lecture impossible.');
    expect(failed.drafts).toBe(corrected.drafts);
    expect(failed.notes.av).toEqual({ ...first.notes.av, error: 'Lecture impossible.' });
    const second = withReading(failed, 'av', { summary: 'Lu 2', warnings: [], filled: { values: '5300' } });
    expect(second.drafts).toMatchObject({ values: { av: '5300' }, deposits: { av: '1300' }, rates: {} });
    expect(second.notes.av).toEqual({ summary: 'Lu 2', warnings: [], filled: { values: '5300' } });
    expect(withReadingError(emptyClosingEntry(), 'av', 'Trop lourd.').notes.av).toEqual({
      summary: '',
      warnings: [],
      error: 'Trop lourd.',
    });
  });
  it('stockage bloqué : rien ne casse', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué');
    });
    expect(() => saveClosingEntry(2026, entry, {}, NOON)).not.toThrow();
    expect(isClosingEntryEmpty(loadClosingEntry(2026, NOON).entry)).toBe(true);
  });
});
