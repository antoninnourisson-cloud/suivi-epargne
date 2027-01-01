// Calendrier fiscal (Impôts › Calendrier fiscal) : seuls PEA, PEE et assurances-vie, échéance
// à venir ou atteinte, jamais de date inventée.
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { AccountType, type SavingsAccount } from '../types';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { makeAccount, makeMovement } from '../test/factories';
import {
  computeFiscalClock,
  describeFiscalAnniversary,
  findFiscalAnniversaries,
  fiscalClockSummary,
  type FiscalClockItem,
} from './fiscalClock';

const acc = (id: string, type: AccountType, extra: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id,
  name: id,
  institution: 'B',
  type,
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
  ...extra,
});

describe('computeFiscalClock', () => {
  it('ne garde que PEA, PEE et assurance-vie ; sans date d’ouverture, un PEA n’apparaît pas', () => {
    const items = computeFiscalClock(
      [
        acc('livret', AccountType.LIVRET_A),
        acc('pea-sans-date', AccountType.PEA),
        acc('pea', AccountType.PEA, { openingDate: '2010-01-15' }),
      ],
      DEFAULT_FISCAL_CONFIG,
    );
    expect(items.map(i => i.id)).toEqual(['pea']);
    expect(items[0]).toMatchObject({ status: 'free', amount: 1000 });
    expect(items[0]?.date).toBeUndefined();
  });

  it('échéance à venir : date, délai et précision sur l’impôt', () => {
    const next = new Date();
    const opening = `${next.getFullYear() - 1}-06-15`;
    const [item] = computeFiscalClock(
      [acc('av', AccountType.ASSURANCE_VIE, { openingDate: opening })],
      DEFAULT_FISCAL_CONFIG,
    );
    // Retirable aujourd'hui avec plus d'impôt : jamais « bloqué » (AUDIT-UX-12).
    expect(item.status).toBe('tax');
    expect(item.date).toBe(`${next.getFullYear() + 7}-06-15`);
    expect(item.timeLeft).toMatch(/^\d ans( et \d+ mois)?$/);
    expect(item.note).toMatch(/^Retirable avant, avec plus d'impôt\. À l'échéance : /);
  });
});

describe('findFiscalAnniversaries', () => {
  const pea = acc('pea', AccountType.PEA, { openingDate: '2021-03-12' });
  const find = (accounts: SavingsAccount[], d: Date, days?: number) =>
    findFiscalAnniversaries(accounts, DEFAULT_FISCAL_CONFIG, d, days);

  it('le jour du 5e anniversaire du PEA : 0 jour écoulé, date et phrase du badge de maturité', () => {
    const [a] = find([pea], new Date(2026, 2, 12, 15));
    expect(a).toMatchObject({ accountId: 'pea', years: 5, date: '2026-03-12', daysSince: 0 });
    expect(a.detail).toMatch(/^Gains sans impôt sur le revenu/);
    expect(describeFiscalAnniversary(a).title).toBe("Anniversaire fiscal : pea a 5 ans aujourd'hui.");
  });
  it("jamais la veille ; après, jusqu'à la fin de la fenêtre seulement", () => {
    expect(find([pea], new Date(2026, 2, 11))).toEqual([]);
    expect(find([pea], new Date(2026, 3, 10))[0].daysSince).toBe(29);
    expect(find([pea], new Date(2026, 3, 11))).toEqual([]);
    expect(find([pea], new Date(2026, 2, 14), 3)[0].daysSince).toBe(2);
    expect(find([pea], new Date(2026, 2, 15), 3)).toEqual([]);
  });
  it('assurance vie : 8 ans ; durée prise dans les paramètres fiscaux', () => {
    const av = acc('av', AccountType.ASSURANCE_VIE, { openingDate: '2018-06-01' });
    expect(find([av], new Date(2026, 5, 1))[0].years).toBe(8);
    expect(
      findFiscalAnniversaries(
        [av],
        { ...DEFAULT_FISCAL_CONFIG, legalMaturity: { ...DEFAULT_FISCAL_CONFIG.legalMaturity, assuranceVie: 9 } },
        new Date(2026, 5, 1),
        30,
      ),
    ).toEqual([]);
  });
  it("ignore PEE, comptes vides et sans date d'ouverture", () => {
    expect(find([acc('pee', AccountType.PEE, { openingDate: '2021-03-12' })], new Date(2026, 2, 12))).toEqual([]);
    expect(find([{ ...pea, totalAmount: 0 }], new Date(2026, 2, 12))).toEqual([]);
    expect(find([{ ...pea, openingDate: undefined }], new Date(2026, 2, 12))).toEqual([]);
  });
});

describe('computeFiscalClock : plan d’épargne entreprise', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: new Date(2026, 9, 15, 12) });
  });
  afterEach(() => {
    vi.useRealTimers();
  });
  const paid = (date: string, amount: number) => makeMovement({ id: date, date, amount });
  const clockOf = (over: Partial<SavingsAccount>) => {
    const pee = makeAccount({ id: 'pee', name: 'PEE', type: AccountType.PEE, openingDate: '2020-01-10', ...over });
    const [item] = computeFiscalClock([pee], DEFAULT_FISCAL_CONFIG);
    return { ...item, note: item?.note?.replace(/\s/g, ' ') };
  };

  it('versement par versement : ce qui est libre, puis le prochain déblocage', () => {
    const item = clockOf({
      ownedAmount: 1600,
      movements: [paid('2021-03-01', 300), paid('2023-04-20', 500), paid('2025-06-10', 800)],
    });
    expect(item).toMatchObject({ date: '2028-04-20', timeLeft: '1 an et 7 mois', status: 'locked', amount: 500 });
    expect(item.note).toBe(
      '300 € déjà disponibles. 500 € se débloquent à cette date : chaque versement reste bloqué 5 ans.',
    );
  });

  it('dernier versement bloqué, à moins d’un an : les mois seuls', () => {
    const item = clockOf({ ownedAmount: 400, movements: [paid('2022-01-20', 400)] });
    expect(item).toMatchObject({ date: '2027-01-20', timeLeft: '4 mois' });
    expect(item.note).toBe('Tout le reste se débloque à cette date : chaque versement reste bloqué 5 ans.');
  });

  it('tout est libre : fin de contrat passée, ou versements assez anciens', () => {
    for (const over of [
      { ownedAmount: 900, contractEndDate: '2026-10-01' },
      { ownedAmount: 300, movements: [paid('2021-03-01', 300)] },
    ]) {
      const item = clockOf(over);
      expect(item.status).toBe('free');
      expect(item.date).toBeUndefined();
    }
  });

  it('solde sans date de versement connue : bloqué, jamais une date inventée', () => {
    const item = clockOf({ ownedAmount: 700, movements: [] });
    expect(item.status).toBe('locked');
    expect(item.date).toBeUndefined();
    expect(item.note).toContain('comptée bloquée par prudence');
  });
});

describe('fiscalClockSummary : la réponse en une phrase', () => {
  const item = (over: Partial<FiscalClockItem>): FiscalClockItem => ({
    id: 'a',
    name: 'PEA Bourse',
    status: 'tax',
    amount: 1500,
    ...over,
  });
  const say = (...items: FiscalClockItem[]) => fiscalClockSummary(items).replace(/\s/g, ' ');

  it('la prochaine échéance, son montant et son compte', () => {
    expect(
      say(
        item({ date: '2031-06-15' }),
        item({ name: 'PEE', status: 'locked', amount: 500.5, date: '2028-04-20' }),
        item({ status: 'free' }),
      ),
    ).toBe('500,50 € seront débloqués le 20 avril 2028 (PEE).');
    expect(say(item({ date: '2031-06-15' }))).toBe('1 500 € seront libres de surcoût le 15 juin 2031 (PEA Bourse).');
  });
  it('compte vide, date inconnue, ou rien à attendre', () => {
    expect(say(item({ amount: 0, date: '2031-06-15' }))).toBe('PEA Bourse sera libre de surcoût le 15 juin 2031.');
    expect(say(item({ status: 'locked' }))).toMatch(/à une date que Pécule ne connaît pas/);
    expect(say(item({ status: 'free' }))).toBe('Tout peut être retiré sans surcoût.');
  });
});
