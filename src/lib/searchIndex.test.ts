// « Rechercher » : un mot de tous les jours mène au bon écran ou au bon réglage.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { isSettingsSection } from '../components/settings/sections';
import { isView } from '../navigation';
import { searchMovements } from './movementSearch';
import { SEARCH_ENTRIES, searchEntries } from './searchIndex';
import { AccountType, type SavingsAccount } from '../types';

const first = (q: string, parents = false) => searchEntries(q, parents)[0]?.label;

describe('searchEntries', () => {
  it('les mots de la vie courante ouvrent le bon endroit', () => {
    expect(first('verrou')).toBe("Verrou de l'appareil");
    expect(first('empreinte')).toBe("Verrou de l'appareil");
    expect(first('sombre')).toBe('Affichage');
    expect(first('Netflix')).toBe('Abonnements');
    expect(first('évolution')).toBe('Évolution');
    expect(first('EVOLUTION')).toBe('Évolution');
    expect(first('paie')).toBe("J'ai reçu ma paie");
    expect(searchEntries('taux', false).map(e => e.label)).toContain('Rendement');
  });

  it('tous les mots tapés comptent, et le nom passe avant un mot associé', () => {
    expect(searchEntries('frais banque', false).map(e => e.label)).toContain('Abonnements');
    expect(searchEntries('verrou netflix', false)).toEqual([]);
    expect(first('notif')).toBe('Notifications');
    expect(searchEntries('  ', false)).toEqual([]);
  });

  it('« Part de vos parents » seulement tant qu’ils ont du capital', () => {
    expect(searchEntries('parents', false).map(e => e.label)).not.toContain('Part de vos parents');
    expect(first('parents', true)).toBe('Part de vos parents');
  });

  it('chaque entrée mène à un écran ou à une carte qui existe, sans doublon de nom', () => {
    for (const { target: t } of SEARCH_ENTRIES) {
      if (t.kind === 'view') expect(isView(t.view)).toBe(true);
      if (t.kind === 'section') expect(isSettingsSection(t.section)).toBe(true);
    }
    expect(new Set(SEARCH_ENTRIES.map(e => e.label)).size).toBe(SEARCH_ENTRIES.length);
  });

  it('chaque carte des Paramètres se trouve, sous son titre exact', () => {
    const settings = readFileSync('src/components/Settings.tsx', 'utf8');
    const cards = [...settings.matchAll(/card\(\s*'([a-z-]+)',\s*(?:"([^"]+)"|'([^']+)')/g)].map(m => [
      m[1],
      m[2] ?? m[3],
    ]);
    expect(cards.length).toBeGreaterThan(10);
    const indexed = SEARCH_ENTRIES.flatMap(e => (e.target.kind === 'section' ? [[e.target.section, e.label]] : []));
    expect(indexed.sort()).toEqual(cards.sort());
  });
});

describe('searchMovements', () => {
  const account: SavingsAccount = {
    id: 'la',
    name: 'Livret A',
    type: AccountType.LIVRET_A,
    institution: 'Banque',
    totalAmount: 0,
    ownedAmount: 0,
    parentalCapital: 0,
    movements: [
      { id: '1', date: '2026-09-15', amount: 250, label: 'Épargne', type: 'IN' },
      { id: '2', date: '2026-10-02', amount: 13.5, label: 'Café', type: 'OUT' },
    ],
  };
  const ids = (q: string, d?: 'IN' | 'OUT') => searchMovements([account], q, d).map(h => h.m.id);
  it('par mot, montant, mois, jour, nom du compte et sens ; rien sans saisie', () => {
    expect(ids('epargne')).toEqual(['1']);
    expect(ids('13,50')).toEqual(['2']);
    expect(ids('09/2026')).toEqual(['1']);
    expect(ids('02/10/2026')).toEqual(['2']);
    expect(ids('livret')).toEqual(['2', '1']);
    expect(ids('livret', 'IN')).toEqual(['1']);
    expect(ids(' ')).toEqual([]);
  });
});
