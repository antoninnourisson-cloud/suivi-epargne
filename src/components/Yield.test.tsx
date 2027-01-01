// @vitest-environment jsdom
// « Rendement » : taux après inflation (INSEE, daté), performance des placements, avantage
// fiscal du PER, hypothèses de la projection.
import { describe, it, expect, afterEach, vi } from 'vitest';
import { act, render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { Yield } from './Yield';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { noInterestCheck } from '../lib/closingChecks';
import { AccountType, type SavingsAccount } from '../types';

afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const year = new Date().getFullYear();
const acc = (over: Partial<SavingsAccount>): SavingsAccount => ({
  id: 'a',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 1000,
  ownedAmount: 1000,
  parentalCapital: 0,
  movements: [],
  ...over,
});
const pea = acc({
  id: 'pea',
  name: 'PEA',
  type: AccountType.PEA,
  totalAmount: 1100,
  ownedAmount: 1100,
  totalDeposits: 1000,
  movements: [
    { id: 'i', date: '2024-01-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
    { id: 'v', date: '2025-01-01', amount: 100, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
  ],
});

/** Ligne « après inflation … » du tableau, lue en entier (le taux est dans un span insécable). */
const inflationLine = (re: RegExp) => (_: string, el: Element | null) =>
  !!el && el.tagName === 'SPAN' && el.classList.contains('block') && re.test(el.textContent ?? '');

describe('Rendement', () => {
  it("taux après inflation, avec l'année et la source de l'INSEE", () => {
    render(<Yield accounts={[acc({ interestRate: 1.7 })]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByRole('heading', { name: 'Rendement', level: 2 })).toBeTruthy();
    const table = screen.getByRole('table', { name: /après inflation/ });
    // Le taux est d'un bloc (jamais coupé à 320 px) : la ligne se lit en entier.
    expect(within(table).getByText(inflationLine(/^après inflation \+0,79\s%$/))).toBeTruthy();
    expect(screen.getByText(/hausse des prix de 2025, 0,9\s% selon l'INSEE/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Comment lire ce tableau' }));
    expect(screen.getByRole('link', { name: /source/ }).getAttribute('href')).toBe(
      'https://www.insee.fr/fr/statistiques/8726461',
    );
  });

  it('inflation plus forte que le taux net : rendement après inflation négatif', () => {
    render(
      <Yield
        accounts={[acc({ interestRate: 1.7 })]}
        fiscalConfig={{ ...DEFAULT_FISCAL_CONFIG, inflation: { rate: 3, year: 2026 } }}
      />,
    );
    expect(screen.getByText(inflationLine(/^après inflation −1,26\s%$/))).toBeTruthy();
    expect(screen.getByText(/hausse des prix de 2026, 3\s% selon l'INSEE/)).toBeTruthy();
  });

  it("premier trimestre : les intérêts de l'année passée restent affichés, compte par compte ; plus après mars", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 4, 9));
    const livret = acc({
      interestRate: 2,
      openingDate: '2020-01-01',
      movements: [{ id: 'i', date: '2024-01-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
    });
    const { unmount } = render(<Yield accounts={[livret]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    const list = screen.getByRole('list', { name: 'Intérêts de 2026 par compte' });
    expect(list.textContent).toMatch(/Livret A20\s€Total20\s€/);
    unmount();
    vi.setSystemTime(new Date(2027, 3, 1, 9));
    render(<Yield accounts={[livret]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.queryByRole('list', { name: /^Intérêts de/ })).toBeNull();
  });

  it("intérêts de l'année passée : le montant noté à la clôture, comme « Votre année » ; rien si la banque n'a rien crédité", () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 0, 20, 9) });
    const base = { interestRate: 2, openingDate: '2020-01-01' };
    const initial = {
      id: 'i',
      date: '2024-01-01',
      amount: 1000,
      label: 'Solde initial',
      type: 'IN' as const,
      tag: 'initial' as const,
    };
    const noted = acc({
      ...base,
      totalAmount: 1019.2,
      ownedAmount: 1019.2,
      movements: [
        initial,
        {
          id: 'n',
          date: '2026-12-31',
          amount: 19.2,
          label: 'Intérêts 2026',
          type: 'IN',
          kind: 'adjustment',
          tag: 'interest',
        },
      ],
    });
    const ldds = acc({ ...base, id: 'b', name: 'LDDS', type: AccountType.LDDS, movements: [initial] });
    const lep = acc({ ...base, id: 'c', name: 'LEP', type: AccountType.LEP, movements: [initial] });
    render(
      <Yield
        accounts={[noted, ldds, lep]}
        yearClosings={{ 2026: { checked: [noInterestCheck('b')] } }}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    const list = screen.getByRole('list', { name: 'Intérêts de 2026 par compte' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map(li => li.textContent?.replace(/\s/g, ' ')),
    ).toEqual(['LEP20,00 €', 'Livret Anoté à la clôture19,20 €', 'Total39,20 €']);
  });

  it("compte vidé puis supprimé en cours d'année : ses intérêts comptent dans l'attendu, et c'est dit", () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 10) });
    const gone = acc({
      id: 'g',
      name: 'Ancien livret',
      interestRate: 2,
      openingDate: '2020-01-01',
      totalAmount: 0,
      ownedAmount: 0,
      movements: [
        { id: 'i', date: '2024-01-01', amount: 1200, label: 'Solde initial', type: 'IN', tag: 'initial' },
        { id: 'o', date: '2026-07-01', amount: 1200, label: 'Vidé', type: 'OUT', linkId: 'v' },
      ],
    });
    const ldds = acc({
      id: 'b',
      name: 'LDDS',
      type: AccountType.LDDS,
      interestRate: 2,
      openingDate: '2020-01-01',
      totalAmount: 1200,
      ownedAmount: 1200,
      movements: [{ id: 'n', date: '2026-07-01', amount: 1200, label: 'Reçu', type: 'IN', linkId: 'v' }],
    });
    const { container, rerender } = render(
      <Yield accounts={[ldds]} closedAccounts={[gone]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />,
    );
    const text = () => container.textContent!.replace(/\s/g, ' ');
    // À 2 %, 1 € par quinzaine : 12 € jusqu'au 30 juin, puis 11 € (versés le 1er juillet, ils comptent du 16).
    expect(text()).toContain('Intérêts attendus sur 202623 €');
    expect(text()).toContain('et 12 € sur des comptes supprimés depuis');
    rerender(<Yield accounts={[ldds]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(text()).toContain('Intérêts attendus sur 202611 €');
    expect(text()).not.toContain('comptes supprimés');
  });

  it("compte supprimé depuis : ses intérêts de l'année passée restent dans la liste, comme dans « Votre année »", () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2027, 1, 20, 9) });
    const initial = {
      id: 'i',
      date: '2024-01-01',
      amount: 1000,
      label: 'Solde initial',
      type: 'IN' as const,
      tag: 'initial' as const,
    };
    const gone = acc({
      id: 'g',
      name: 'Ancien livret',
      interestRate: 2,
      openingDate: '2020-01-01',
      totalAmount: 0,
      ownedAmount: 0,
      movements: [initial, { id: 'o', date: '2027-01-10', amount: 1000, label: 'Vidé', type: 'OUT', linkId: 'v' }],
    });
    const ldds = acc({
      id: 'b',
      name: 'LDDS',
      type: AccountType.LDDS,
      interestRate: 2,
      openingDate: '2020-01-01',
      totalAmount: 1500,
      ownedAmount: 1500,
      movements: [
        { ...initial, amount: 500 },
        { id: 'n', date: '2027-01-10', amount: 1000, label: 'Reçu', type: 'IN', linkId: 'v' },
      ],
    });
    render(<Yield accounts={[ldds]} closedAccounts={[gone]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    const list = screen.getByRole('list', { name: 'Intérêts de 2026 par compte' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map(li => li.textContent?.replace(/\s/g, ' ')),
    ).toEqual(['Ancien livret (supprimé)20 €', 'LDDS10 €', 'Total30 €']);
  });

  it("compte ajouté dans l'année sans date d'ouverture : l'intérêt attendu est annoncé comme une estimation", () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 11, 25, 10) });
    const added = (openingDate?: string) =>
      acc({
        interestRate: 2,
        openingDate,
        movements: [{ id: 'i', date: '2026-10-07', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
      });
    const { unmount } = render(<Yield accounts={[added()]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getAllByText(/estimation : date d'ouverture inconnue/).length).toBeGreaterThan(0);
    unmount();
    render(<Yield accounts={[added('2019-03-01')]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.queryByText(/estimation : date d'ouverture inconnue/)).toBeNull();
    unmount();
    // En janvier suivant, la carte « Intérêts de 2026 » annonce aussi l'estimation.
    vi.setSystemTime(new Date(2027, 0, 5, 10));
    render(<Yield accounts={[added()]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(
      within(screen.getByRole('list', { name: 'Intérêts de 2026 par compte' })).getByText(
        /estimation : date d'ouverture inconnue/,
      ),
    ).toBeTruthy();
  });

  it('taux déjà noté pour février : la veille, le taux du jour puis le suivant ; le jour même, le nouveau (AUDIT-TIME-03)', () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    const booklets = [
      acc({
        id: 'la',
        name: 'Livret A',
        type: AccountType.LIVRET_A,
        totalAmount: 10000,
        ownedAmount: 10000,
        interestRate: 1.5,
        rateHistory: [{ date: '2027-02-01', rate: 1.7 }],
      }),
      acc({ id: 'lep', name: 'LEP', type: AccountType.LEP, totalAmount: 5000, ownedAmount: 5000, interestRate: 2.5 }),
    ];
    const line = (day: Date) => {
      vi.setSystemTime(day);
      const { unmount } = render(<Yield accounts={booklets} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
      const text = screen
        .getAllByRole('row')
        .find(r => r.textContent?.startsWith('Livret A'))!
        .textContent!.replace(/\s/g, ' ');
      unmount();
      return text;
    };
    expect(line(new Date(2027, 0, 31, 23, 50))).toContain('1,7 %puis 1,5 % le 1er février');
    const after = line(new Date(2027, 1, 1, 0, 10));
    expect(after).toContain('1,5 %');
    expect(after).not.toContain('puis');
  });

  it('app laissée ouverte la nuit du 31 janvier : le taux change tout seul (AUDIT-TIME-07)', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2027, 0, 31, 23, 50));
    render(
      <Yield
        accounts={[
          acc({
            id: 'la',
            name: 'Livret A',
            type: AccountType.LIVRET_A,
            totalAmount: 10000,
            ownedAmount: 10000,
            interestRate: 1.5,
            rateHistory: [{ date: '2027-02-01', rate: 1.7 }],
          }),
        ]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    expect(screen.getByText(/puis 1,5\s%/)).toBeTruthy();
    act(() => {
      vi.advanceTimersByTime(11 * 60_000);
    });
    expect(screen.queryByText(/puis 1,5\s%/)).toBeNull();
  });

  it("assurance vie en fonds euros : prélèvements sociaux déjà retirés ; part inconnue, c'est dit (AUDIT-FIN-37)", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 10, 9));
    const av = (euroFundPct?: number) =>
      acc({
        type: AccountType.ASSURANCE_VIE,
        name: 'Contrat',
        totalAmount: 10000,
        ownedAmount: 10000,
        interestRate: 2.5,
        openingDate: '2020-01-01',
        euroFundPct,
        isTaxable: true,
        movements: [{ id: 'i', date: '2024-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
      });
    const last = () => screen.getByRole('list', { name: 'Intérêts de 2026 par compte' }).textContent;
    const { unmount } = render(<Yield accounts={[av(100)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(last()).toMatch(/après prélèvements sociaux207\s€/);
    expect(screen.queryByText(/n'est pas notée dans sa fiche/)).toBeNull();
    unmount();
    render(<Yield accounts={[av()]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(last()).toMatch(/avant prélèvements sociaux250\s€/);
    expect(
      screen.getByText(/Contrat : avant prélèvements sociaux, sa part en fonds euros n'est pas notée dans sa fiche/),
    ).toBeTruthy();
  });

  it("livret bancaire : intérêts de l'année passée après impôt, comme dans la clôture, et attendus aussi", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2027, 0, 10, 9));
    const bank = (type: AccountType) =>
      acc({
        type,
        name: 'Livret bancaire',
        totalAmount: 10000,
        ownedAmount: 10000,
        interestRate: 2,
        openingDate: '2020-01-01',
        movements: [{ id: 'i', date: '2024-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
      });
    const { unmount } = render(
      <Yield accounts={[bank(AccountType.LIVRET_BANCAIRE)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />,
    );
    // 200 € bruts, 137,20 € crédités.
    expect(screen.getByRole('list', { name: 'Intérêts de 2026 par compte' }).textContent).toMatch(
      /après impôt et prélèvements sociaux137,20\s€Total137,20\s€/,
    );
    expect(
      screen.getByText(/ce qui sera crédité au 31 décembre .*, après l'impôt et les prélèvements sociaux/),
    ).toBeTruthy();
    unmount();
    render(<Yield accounts={[bank(AccountType.LIVRET_A)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.queryByText(/après l'impôt et les prélèvements sociaux/)).toBeNull();
  });

  it('performance des placements : gain et rendement annuel ; placement sans taux signalé dans la projection', () => {
    render(
      <Yield
        accounts={[pea, acc({ id: 'c', name: 'Crypto', type: AccountType.CRYPTO, totalAmount: 500, ownedAmount: 500 })]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    const table = screen.getByRole('table', { name: /rendement annuel de chaque placement/ });
    const row = within(table).getByRole('row', { name: /PEA/ });
    expect(row.textContent).toMatch(/\+100\s€/);
    expect(row.textContent).toMatch(/\+[\d,]+\s% \/ an/);
    expect(screen.getByText(/PEA : \+[\d,]+\s% par an, la performance observée depuis janvier 2024/)).toBeTruthy();
    expect(screen.getByText(/Crypto : rendement à renseigner/)).toBeTruthy();
  });

  it('performance comparée au Livret A sur la même période (taux datés du Livret A)', () => {
    const livretA = acc({
      interestRate: 1.7,
      rateHistory: [
        { date: '2025-02-01', rate: 3 },
        { date: '2025-08-01', rate: 2.4 },
      ],
    });
    render(<Yield accounts={[pea, livretA]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    const row = within(screen.getByRole('table', { name: /rendement annuel de chaque placement/ })).getByRole('row', {
      name: /PEA/,
    });
    // Mesure depuis janvier 2024 : un mois à 3 %, puis 2,4 %, puis 1,7 % : moyenne entre 1,7 et 3 %.
    const shown = Number(row.textContent!.match(/Livret A : ([\d,]+)\s% \/ an/)![1].replace(',', '.'));
    expect(shown).toBeGreaterThan(1.7);
    expect(shown).toBeLessThan(3);
    expect(screen.getByText(/ce qu'aurait rapporté le Livret A sur la même période/)).toBeTruthy();
  });

  it('hypothèses prudentes : performance plafonnée, mesure trop courte, crypto jamais projetée', () => {
    const boom = acc({
      id: 'cto',
      name: 'Compte-titres',
      type: AccountType.CTO,
      totalAmount: 3000,
      ownedAmount: 3000,
      movements: [
        { id: 'i', date: '2022-01-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
        { id: 'v', date: '2025-01-01', amount: 2000, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
      ],
    });
    const recent = acc({
      id: 'pea2',
      name: 'PEA récent',
      type: AccountType.PEA,
      totalAmount: 1100,
      ownedAmount: 1100,
      movements: [
        { id: 'i', date: `${year - 1}-01-01`, amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
        { id: 'v', date: `${year}-01-01`, amount: 100, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
      ],
    });
    const crypto = acc({
      id: 'c',
      name: 'Crypto',
      type: AccountType.CRYPTO,
      totalAmount: 3000,
      ownedAmount: 3000,
      movements: [
        { id: 'i', date: '2023-01-01', amount: 1000, label: 'Solde initial', type: 'IN', tag: 'initial' },
        { id: 'v', date: '2025-01-01', amount: 2000, label: 'Valorisation (+)', type: 'IN', kind: 'valuation' },
      ],
    });
    render(<Yield accounts={[boom, recent, crypto]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    const note = screen.getByText('Hypothèses de rendement de la projection').parentElement!;
    expect(note.textContent).toMatch(
      /Compte-titres : \+8\s% par an\. Sa performance observée depuis janvier 2022 \(\+[\d,]+\s% par an\) est ramenée, par prudence, entre −5\s% et \+8\s% par an/,
    );
    expect(note.textContent).toMatch(/PEA récent, Crypto : rendement à renseigner/);
    expect(note.textContent).toMatch(/crypto varie trop/);
    expect(note.textContent).toMatch(/qu'après 2 ans de suivi/);
  });

  it("PER : impôt en moins au taux marginal, plafond de l'avis d'impôt enregistrable", () => {
    const onSave = vi.fn();
    const per = acc({
      id: 'per',
      name: 'PER',
      type: AccountType.PER,
      movements: [{ id: 'p', date: `${year}-03-01`, amount: 1000, label: 'Versement', type: 'IN' }],
    });
    render(
      <Yield
        accounts={[per]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        taxableIncome={40_000}
        retirementCeiling={{ year, amount: 5000 }}
        onSaveRetirementCeiling={onSave}
      />,
    );
    const card = screen.getByRole('region', { name: `PER : économie d'impôt ${year}` });
    expect(within(card).getByText('Votre tranche : 30 %')).toBeTruthy();
    expect(within(card).getByText(/lu sur votre avis d'impôt/)).toBeTruthy();
    const input = within(card).getByLabelText(`Plafond épargne retraite ${year} (avis d'impôt)`);
    fireEvent.change(input, { target: { value: '6200' } });
    fireEvent.blur(input);
    fireEvent.click(within(card).getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledWith({ year, amount: 6200 });
    // « 6.500 » : ambigu, le bouton dit pourquoi il est inactif.
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '6.500' } });
    fireEvent.blur(input);
    expect((within(card).getByRole('button', { name: 'Enregistrer' }) as HTMLButtonElement).disabled).toBe(true);
    expect(within(card).getByText("Corrigez ce montant pour l'enregistrer.")).toBeTruthy();
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('manque à gagner seulement sur un solde de compte courant récent', () => {
    const livret = acc({ interestRate: 1.7, totalAmount: 1000, ownedAmount: 1000 });
    const cc = (checked?: string) =>
      acc({
        id: 'cc',
        name: 'Compte courant',
        type: AccountType.COMPTE_COURANT,
        totalAmount: 5000,
        ownedAmount: 5000,
        balanceCheckedAt: checked,
      });
    const onConfirmBalance = vi.fn();
    render(
      <Yield
        accounts={[livret, cc()]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        monthlySpending={1000}
        onConfirmBalance={onConfirmBalance}
      />,
    );
    expect(screen.queryByText('Manque à gagner')).toBeNull();
    expect(
      screen.getByText(/Solde de « Compte courant » jamais vérifié : s'il est toujours de 5\s000\s€, confirmez-le/),
    ).toBeTruthy();
    // Solde inchangé : confirmé en un geste (« Actualiser » n'enregistre que des soldes qui changent).
    fireEvent.click(screen.getByRole('button', { name: /Confirmer le solde/ }));
    expect(onConfirmBalance).toHaveBeenCalledWith(expect.objectContaining({ id: 'cc' }));
    cleanup();
    const today = new Date();
    const iso = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    render(<Yield accounts={[livret, cc(iso)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} monthlySpending={1000} />);
    // Même calcul que l'alerte de l'Accueil (lib/idleCash) : 1 500 € gardés, 3 500 € placés à 1,7 %.
    const note = screen.getByText('Manque à gagner').parentElement!;
    expect(note.textContent).toMatch(/Pécule y garde 1\s500\s€/);
    expect(note.textContent).toMatch(/Placer 3\s500\s€ de votre compte courant sur le Livret A \(jusqu'à 1,7\s%\)/);
    expect(note.textContent).toMatch(/rapporterait environ 60\s€ par an/);
    cleanup();
    // Dépenses inconnues : pas de chiffre (le coussin ne peut pas être calculé).
    render(<Yield accounts={[livret, cc(iso)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.queryByText('Manque à gagner')).toBeNull();
  });

  // Date figée : début janvier, les intérêts acquis sur l'année sont trop faibles pour être comparés.
  it("gains d'un livret imposable : option pour le barème signalée quand elle coûte moins (barème complet)", () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 9, 15, 12));
    const boost = acc({
      id: 'lb',
      name: 'Livret Boost',
      type: AccountType.LIVRET_BANCAIRE,
      isTaxable: true,
      interestRate: 3,
      totalAmount: 10000,
      ownedAmount: 10000,
      movements: [{ id: 'i', date: '2025-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
    });
    // Tranche à 0 % : les gains y restent, l'option ne coûte rien.
    render(<Yield accounts={[boost]} fiscalConfig={DEFAULT_FISCAL_CONFIG} taxableIncome={9_000} />);
    expect(screen.getByText(/Votre tranche d'impôt est estimée à 0\s%/)).toBeTruthy();
    expect(screen.getByText(/case 2OP de la déclaration/)).toBeTruthy();
    expect(screen.getByText(/Calcul au barème complet, décote comprise/)).toBeTruthy();
    cleanup();
    // Tranche à 11 % mais décote : chaque euro coûte en fait environ 16 %, plus que 12,8 %.
    render(<Yield accounts={[boost]} fiscalConfig={DEFAULT_FISCAL_CONFIG} taxableIncome={20_000} />);
    expect(screen.queryByText(/case 2OP/)).toBeNull();
    cleanup();
    render(<Yield accounts={[boost]} fiscalConfig={DEFAULT_FISCAL_CONFIG} taxableIncome={40_000} />);
    expect(screen.queryByText(/case 2OP/)).toBeNull();
  });

  it('PEA sans date d’ouverture : compté comme jeune, et la ligne dit ce qui manque', () => {
    const undated = acc({
      id: 'p',
      name: 'PEA',
      type: AccountType.PEA,
      isTaxable: true,
      interestRate: 5,
      totalAmount: 10000,
      ownedAmount: 10000,
      totalDeposits: 7000,
      openingDate: undefined,
    });
    render(<Yield accounts={[undated]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByText(/ferme le PEA \(date d'ouverture à renseigner\)$/)).toBeTruthy();
    cleanup();
    render(
      <Yield
        accounts={[{ ...undated, openingDate: `${new Date().getFullYear() - 1}-01-15` }]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    expect(screen.getByText(/ferme le PEA$/)).toBeTruthy();
  });

  it('PEA de moins de 5 ans : « Ferme le PEA », avec l’impôt sur tout son gain, hors du total net', () => {
    const recent = new Date(year - 2, 0, 15);
    const young = acc({
      id: 'p',
      name: 'PEA',
      type: AccountType.PEA,
      isTaxable: true,
      interestRate: 5,
      totalAmount: 10000,
      ownedAmount: 10000,
      totalDeposits: 7000,
      openingDate: `${recent.getFullYear()}-01-15`,
    });
    render(<Yield accounts={[young]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByText('Ferme le PEA').parentElement?.textContent).toMatch(/impôt 942\s€ sur tout son gain/);
    expect(screen.getByText(/Avant 5 ans, tout retrait d'un PEA, même petit, le ferme/)).toBeTruthy();
    expect(screen.getByText('Net si retiré maintenant').parentElement?.textContent).toMatch(/—$/);
    // Seuls les comptes chiffrés comptent dans le total.
    cleanup();
    render(
      <Yield
        accounts={[young, { ...young, id: 'q', name: 'Vieux PEA', openingDate: '2016-01-15' }]}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
      />,
    );
    // Un montant, même nul (0 € acquis le 1er janvier), et plus de tiret.
    expect(screen.getByText('Net si retiré maintenant').parentElement?.textContent).toMatch(/\d\s€$/);
    cleanup();
    render(<Yield accounts={[{ ...young, totalDeposits: undefined }]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByText('Ferme le PEA').parentElement?.textContent).toMatch(/versements à renseigner/);
  });

  it('les taux écrits suivent les paramètres fiscaux, et la colonne dit « Gain net »', () => {
    const mine = { ...DEFAULT_FISCAL_CONFIG, socialChargesCapital: 0.2, socialChargesLifeInsurance: 0.19 };
    render(
      <Yield
        accounts={[
          acc({
            id: 'c',
            name: 'Titres',
            type: AccountType.CTO,
            isTaxable: true,
            interestRate: 3,
            totalAmount: 5000,
            ownedAmount: 5000,
            totalDeposits: 4000,
          }),
        ]}
        fiscalConfig={mine}
      />,
    );
    const note = screen.getByText(/prélèvements sociaux compris/).textContent;
    expect(note).toMatch(/\(32,8\s% prélèvements sociaux compris, 31,8\s% sur l'assurance vie\)/);
    expect(note).toMatch(/abattement annuel de 4\s600\s€ après 8 ans/);
    expect(screen.getByRole('columnheader', { name: /Gain net si tout retiré/ })).toBeTruthy();
  });

  it('crypto : seuil des 305 € de ventes déjà dépassé, ou dépassé avec ce retrait', () => {
    const wallet = (sold: number) =>
      acc({
        id: 'w',
        name: 'Portefeuille',
        type: AccountType.CRYPTO,
        totalAmount: 900,
        ownedAmount: 900,
        totalDeposits: 300,
        movements: [{ id: 'o', date: `${year}-01-01`, amount: sold, label: 'Vente', type: 'OUT' }],
      });
    render(<Yield accounts={[wallet(400)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByText(/vos ventes de l'année dépassent déjà 305/)).toBeTruthy();
    expect(screen.queryByText(/ce retrait dépasserait/)).toBeNull();
    cleanup();
    render(<Yield accounts={[wallet(100)]} fiscalConfig={DEFAULT_FISCAL_CONFIG} />);
    expect(screen.getByText(/avec vos ventes de l'année, ce retrait dépasserait le seuil de 305/)).toBeTruthy();
    expect(screen.queryByText(/dépassent déjà/)).toBeNull();
  });
});
