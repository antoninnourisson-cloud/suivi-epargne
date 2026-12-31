// @vitest-environment jsdom
// Feuille « Clôture de l'année » : étapes dans l'ordre, saisies sur place (intérêts crédités et
// leur écart, soldes, taux servi, objectif) enregistrées en une fois, récapitulatif de la
// restitution, et les étapes à boutons (coches, archive, « Votre année », clôture).
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import React, { useEffect, useState } from 'react';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { AccountType, type GlobalAppData, type SavingsAccount } from '../../types';
import { DEFAULT_FISCAL_CONFIG, LATEST_TAX_SCALE, TAX_SCALES } from '../../constants';
import { quickAdd, recordYearClosing } from '../../lib/commands';
import { applyPatch } from '../../lib/commands/testHelpers';
import { addClosingChecks, noInterestCheck } from '../../lib/closingChecks';

vi.mock('../../services/fileDownload', () => ({ downloadJSON: vi.fn(), downloadCsv: vi.fn() }));
vi.mock('../revealElement', () => ({ revealElementById: vi.fn() }));

import { downloadCsv, downloadJSON } from '../../services/fileDownload';
import { revealElementById } from '../revealElement';
import { YearClosingSheet, type YearGoalChange } from './YearClosingSheet';
import { YearClosingCard } from './YearClosingCard';
import { saveClosingEntry } from './closingDrafts';

const JAN = new Date(2027, 0, 10, 12);
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(JAN);
});
afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.clearAllMocks();
  vi.useRealTimers();
});

const livretA = (over: Partial<SavingsAccount> = {}): SavingsAccount => ({
  id: 'la',
  name: 'Livret A',
  type: AccountType.LIVRET_A,
  institution: 'Banque',
  totalAmount: 10000,
  ownedAmount: 10000,
  parentalCapital: 0,
  interestRate: 3,
  openingDate: '2020-01-01',
  balanceCheckedAt: '2026-12-10',
  movements: [{ id: 'i', date: '2020-01-01', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
  ...over,
});
const base = (
  config: Partial<GlobalAppData['config']> = {},
  accounts: SavingsAccount[] = [livretA()],
): GlobalAppData => ({
  accounts,
  expenses: [],
  history: [],
  config: { grossAnnual: 0, leisureBudget: 0, projectSavings: 0, taxRateManual: 0, extraMonthlyIncome: 0, ...config },
});

/** Feuille reliée à un état local, comme dans l'app (commande groupée, réglages). */
const Harness: React.FC<{ initial: GlobalAppData; spies: ReturnType<typeof makeSpies> }> = ({ initial, spies }) => {
  const [data, setData] = useState(initial);
  // Une synchronisation arrivée pendant que la feuille est ouverte.
  useEffect(() => {
    spies.sync.mockImplementation((update: (d: GlobalAppData) => GlobalAppData) => setData(update));
  }, [spies]);
  return (
    <YearClosingSheet
      year={2026}
      data={data}
      now={JAN}
      onRecord={(input, goal) => {
        spies.record(input, goal);
        const r = recordYearClosing({ accounts: data.accounts }, input);
        const none = input.noInterest;
        if (!r.ok && !goal && !none) return r.error;
        setData(d => ({
          ...d,
          accounts: r.ok ? (r.next.accounts ?? d.accounts) : d.accounts,
          config: {
            ...d.config,
            ...(goal
              ? { yearGoals: { ...(d.config.yearGoals ?? {}), [String(goal.year)]: goal.amount as number } }
              : {}),
            ...(none
              ? {
                  yearClosings: addClosingChecks(
                    d.config.yearClosings,
                    none.year,
                    none.accountIds.map(noInterestCheck),
                  ),
                }
              : {}),
          },
        }));
        return null;
      }}
      onPatchConfig={patch => {
        spies.patch(patch);
        setData(d => ({ ...d, config: { ...d.config, ...patch } }));
      }}
      onUpdateFiscalConfig={update =>
        setData(d => {
          const fiscalConfig = update(d.fiscalConfig ?? DEFAULT_FISCAL_CONFIG);
          spies.fiscal(fiscalConfig);
          return { ...d, fiscalConfig };
        })
      }
      onNavigate={spies.navigate}
      getArchiveData={() => data}
      confirm={spies.confirm}
      onClose={spies.close}
    />
  );
};
const makeSpies = () => ({
  patch: vi.fn(),
  navigate: vi.fn(),
  confirm: vi.fn(),
  fiscal: vi.fn(),
  close: vi.fn(),
  record: vi.fn(),
  sync: vi.fn<(update: (d: GlobalAppData) => GlobalAppData) => void>(),
});
/** Un versement reçu d'un autre appareil. */
const synced =
  (accountId: string, amount: number, date: string) =>
  (d: GlobalAppData): GlobalAppData => {
    const r = quickAdd({ accounts: d.accounts }, { accountId, amount, label: 'Virement', date, type: 'IN' });
    if (!r.ok) throw new Error(r.error);
    return { ...d, accounts: applyPatch({ accounts: d.accounts }, r.next).accounts };
  };
const stepEl = (id: string) => document.querySelector(`[data-step="${id}"]`) as HTMLElement;
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
/** Valeur d'un champ de montant (affichée à la française : « 10 310 », « 42,93 »). */
const amount = (label: string) =>
  Number((screen.getByLabelText(label) as HTMLInputElement).value.replace(/\s/g, '').replace(',', '.'));
const saveButton = () => screen.getByRole('button', { name: 'Enregistrer mes saisies' });

describe('YearClosingSheet', () => {
  it("étapes dans l'ordre, saisies sur place, boutons gardés", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    const dialog = screen.getByRole('dialog', { name: "Clôture de l'année 2026" });
    expect(within(dialog).getByText('0 étape sur 7 faite')).toBeTruthy();
    const steps = within(dialog).getByRole('list', { name: 'Étapes de la clôture 2026' });
    expect(
      within(steps)
        .getAllByRole('heading', { level: 4 })
        .map(h => h.textContent),
    ).toEqual([
      '1. Vérifier les soldes au 31 décembre',
      '2. Enregistrer les intérêts 2026',
      '3. Votre année 2026',
      '4. Préparer la déclaration des revenus 2026',
      '5. Paramètres fiscaux 2027',
      '6. Garder une archive sur cet appareil',
      "7. Clôturer l'année 2026",
    ]);
    // Plus de renvoi vers Actualiser : les soldes et les intérêts se saisissent ici.
    expect(within(stepEl('balances')).queryByRole('button', { name: 'Actualiser' })).toBeNull();
    expect(within(stepEl('balances')).getByLabelText('Solde au 31 décembre, Livret A')).toBeTruthy();
    fireEvent.click(within(stepEl('tax-return')).getByRole('button', { name: 'Voir les cases' }));
    expect(spies.navigate).toHaveBeenCalledWith('donations');
    expect(spies.close).toHaveBeenCalled();
    expect(revealElementById).toHaveBeenCalledWith('tax-return');
    fireEvent.click(within(stepEl('fiscal-params')).getByRole('button', { name: 'Ouvrir les paramètres' }));
    expect(spies.navigate).toHaveBeenLastCalledWith('settings');
  });

  it("intérêt crédité différent du calcul : l'écart, puis sa cause au-delà de 5 €, et un seul enregistrement", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    const step = stepEl('interest');
    expect(step.textContent).toContain('Calculé par Pécule : 300,00');
    expect(amount('Crédité par la banque, Livret A')).toBe(300);
    expect(step.querySelector('[data-gap]')).toBeNull();
    type('Crédité par la banque, Livret A', '297,70');
    expect(step.textContent).toMatch(/2,30\s€ de moins que prévu\./);
    expect(step.textContent).not.toContain('Causes possibles');
    type('Crédité par la banque, Livret A', '310');
    expect(step.textContent).toMatch(
      /10,00\s€ de plus que prévu\. Causes possibles : un retrait en milieu de quinzaine, ou un taux changé en cours d'année\./,
    );
    // Le solde au 31 décembre proposé comprend les intérêts saisis.
    expect(amount('Solde au 31 décembre, Livret A')).toBe(10310);

    fireEvent.click(saveButton());
    expect(spies.record).toHaveBeenCalledTimes(1);
    const [input] = spies.record.mock.calls[0];
    expect(input.updates).toEqual([
      expect.objectContaining({
        accountId: 'la',
        date: '2026-12-31',
        owned: 10310,
        interest: 310,
        interestLabel: 'Intérêts 2026',
      }),
    ]);
    // La feuille reste ouverte ; l'étape faite se replie en une ligne, le montant saisi est rappelé.
    expect(spies.close).not.toHaveBeenCalled();
    expect(stepEl('interest').textContent).toMatch(/^Fait : /);
    expect(within(stepEl('interest')).queryByLabelText('Crédité par la banque, Livret A')).toBeNull();
    expect(stepEl('interest').textContent).toMatch(/Intérêts enregistrés : 310,00/);
  });

  it("scénario de la répétition : « Inchangé », intérêt corrigé, enregistré : la ligne est faite et ne repropose jamais l'écart", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    const step = () => stepEl('interest');
    // Solde « Inchangé » (prérempli, intérêts calculés compris), puis intérêt crédité plus bas que le calcul.
    expect(amount('Solde au 31 décembre, Livret A')).toBe(10300);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }));
    type('Crédité par la banque, Livret A', '298,07');
    // Le solde proposé suit l'intérêt corrigé.
    expect(amount('Solde au 31 décembre, Livret A')).toBe(10298.07);
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0].updates).toEqual([
      expect.objectContaining({ owned: 10298.07, interest: 298.07, confirm: true }),
    ]);
    // Ligne faite avec le montant saisi, aucun champ, aucun écart reproposé ; plus rien à enregistrer.
    fireEvent.click(within(step()).getByRole('button', { name: /Enregistrer les intérêts 2026/ }));
    expect(within(step()).getByText(/^298,07\s€ enregistrés$/)).toBeTruthy();
    expect(within(step()).queryByLabelText('Crédité par la banque, Livret A')).toBeNull();
    expect(step().querySelector('[data-gap]')).toBeNull();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
  });

  it("un solde tapé à la main n'est jamais écrasé quand l'intérêt change", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    type('Solde au 31 décembre, Livret A', '10 500');
    type('Crédité par la banque, Livret A', '250');
    expect(amount('Solde au 31 décembre, Livret A')).toBe(10500);
  });

  it('enregistrer ne ferme pas la feuille : message court, étape faite repliée et touchable, compteur à jour', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    const dialog = screen.getByRole('dialog', { name: "Clôture de l'année 2026" });
    // Aucun champ n'a le focus à l'ouverture (pas de clavier d'office).
    expect(document.activeElement?.tagName).not.toBe('INPUT');
    // Le compteur avance dès qu'une étape est complète à l'écran, « Clôturer » comprise dans le total.
    expect(within(dialog).getByText('0 étape sur 7 faite')).toBeTruthy();
    // Passer sur le champ des intérêts sans rien taper n'est pas une réponse : « C'est juste » en est une.
    fireEvent.focus(screen.getByLabelText('Crédité par la banque, Livret A'));
    fireEvent.blur(screen.getByLabelText('Crédité par la banque, Livret A'));
    expect(within(dialog).getByText('0 étape sur 7 faite')).toBeTruthy();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole('checkbox', { name: "C'est juste, Livret A" }));
    expect(within(dialog).getByText('1 étape sur 7 faite')).toBeTruthy();
    // « Inchangé » confirme le solde proposé, intérêts compris.
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }));
    expect(within(dialog).getByText('2 étapes sur 7 faites')).toBeTruthy();
    // Un seul bouton plein à la fois : « Enregistrer mes saisies » tant qu'il y en a, puis « Clôturer 2026 ».
    const closeButton = () => within(stepEl('close')).getByRole('button', { name: 'Clôturer 2026' });
    expect(saveButton().className).toMatch(/bg-primary/);
    expect(closeButton().className).toMatch(/secondary-container/);
    fireEvent.click(saveButton());
    expect(spies.close).not.toHaveBeenCalled();
    expect(dialog.textContent).toContain('Solde de 1 compte et intérêt de 1 compte enregistrés');
    // Étapes faites : repliées en une ligne (titre et résumé), à toucher pour les rouvrir.
    expect(within(stepEl('balances')).queryByLabelText('Solde au 31 décembre, Livret A')).toBeNull();
    expect(stepEl('balances').textContent).toContain('1 solde vérifié');
    const header = within(stepEl('balances')).getByRole('button', { name: '1. Vérifier les soldes au 31 décembre' });
    expect(header.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(header);
    expect(header.getAttribute('aria-expanded')).toBe('true');
    expect(within(stepEl('balances')).getByLabelText('Solde au 31 décembre, Livret A')).toBeTruthy();
    fireEvent.click(header);
    expect(within(stepEl('balances')).queryByLabelText('Solde au 31 décembre, Livret A')).toBeNull();
    // Les deux étapes saisies sont enregistrées : 2 sur 7.
    expect(within(dialog).getByText('2 étapes sur 7 faites')).toBeTruthy();
  });

  it("objectif prérempli avec le mis de côté de l'année, modifiable", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    expect(amount('Objectif 2027')).toBe(0);
    type('Objectif 2027', '9 000');
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][1]).toEqual<YearGoalChange>({ year: 2027, amount: 9000 });
    expect(spies.close).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain('Objectif 2027 enregistré');
  });

  it("objectif prérempli avec le plan de l'app (rythme × 12), le mis de côté de l'année en repère", () => {
    const spies = makeSpies();
    const accounts = [
      livretA({
        movements: [
          ...livretA().movements!,
          { id: 'v', date: '2026-05-05', amount: 4820, label: 'Versement', type: 'IN' },
        ],
      }),
    ];
    render(<Harness initial={base({ paydayAmount: 771 }, accounts)} spies={spies} />);
    expect(amount('Objectif 2027')).toBe(9252);
    const step = stepEl('review');
    expect(step.textContent).toMatch(/771\s€ par mois, soit 9\s252\s€ sur l'année/);
    expect(step.textContent).toMatch(/En 2026 : 4\s820\s€ mis de côté/);
    // Proposé, pas choisi : rien à enregistrer tant qu'il n'est pas gardé.
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(within(step).getByRole('checkbox', { name: 'Garder cet objectif' }));
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][1]).toEqual<YearGoalChange>({ year: 2027, amount: 9252 });
  });

  it('restitution à faire : capital des parents compte par compte, total et intérêts qui vous restent', () => {
    const spies = makeSpies();
    const accounts: SavingsAccount[] = [
      livretA({
        totalAmount: 9200,
        ownedAmount: 5000,
        parentalCapital: 4200,
        movements: [
          { id: 'i', date: '2020-01-01', amount: 5000, label: 'Solde initial', type: 'IN', tag: 'initial' },
          { id: 'p', date: '2020-01-01', amount: 4200, label: 'Part des parents', type: 'IN', kind: 'parental' },
        ],
      }),
      {
        ...livretA(),
        id: 'lep',
        name: 'LEP',
        type: AccountType.LEP,
        totalAmount: 5000,
        ownedAmount: 0,
        parentalCapital: 5000,
        movements: [
          { id: 'p2', date: '2020-01-01', amount: 5000, label: 'Part des parents', type: 'IN', kind: 'parental' },
        ],
      },
    ];
    render(<Harness initial={base({}, accounts)} spies={spies} />);
    const step = stepEl('restitution');
    expect(step.textContent).toMatch(/Livret A : 4\s200\s€ · LEP : 5\s000\s€/);
    expect(step.textContent).toMatch(/Total à rendre : 9\s200\s€/);
    expect(step.textContent).toMatch(
      /Les intérêts 2026 vous restent, y compris les \d+\s€ produits par le capital de vos parents\./,
    );
    fireEvent.click(within(step).getByRole('button', { name: 'Préparer la restitution' }));
    expect(spies.navigate).toHaveBeenCalledWith('parental');
  });

  it('coches à la main, « Votre année » et archive : enregistrées dans le fichier', () => {
    const spies = makeSpies();
    const opened = vi.fn();
    window.addEventListener('pecule:open-year', opened);
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(within(stepEl('interest')).getByRole('checkbox', { name: 'Déjà enregistrés' }));
    expect(spies.patch).toHaveBeenLastCalledWith({ yearClosings: { 2026: { checked: ['interest'] } } });
    const [json, csv] = within(stepEl('archive')).getAllByRole('button', { name: 'Télécharger' });
    fireEvent.click(json);
    expect(downloadJSON).toHaveBeenCalledWith(
      'pecule-archive-2026.json',
      expect.objectContaining({ accounts: expect.any(Array) }),
    );
    expect(spies.patch).toHaveBeenLastCalledWith(expect.objectContaining({ lastExportAt: '2027-01-10' }));
    fireEvent.click(csv);
    expect(downloadCsv).toHaveBeenCalledWith('pecule-2026-mouvements-et-soldes.csv', expect.any(Array));
    expect(stepEl('archive').textContent).toMatch(/^Fait : /);
    fireEvent.click(within(stepEl('review')).getByRole('button', { name: 'Voir votre année 2026' }));
    expect((opened.mock.calls[0][0] as CustomEvent).detail).toBe(2026);
    expect(spies.navigate).toHaveBeenLastCalledWith('history');
    window.removeEventListener('pecule:open-year', opened);
  });

  it('clôturer avec des étapes en suspens demande confirmation, puis rouvrir', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(within(stepEl('close')).getByRole('button', { name: 'Clôturer 2026' }));
    // La fenêtre liste les étapes à puces (une par ligne).
    expect(spies.confirm).toHaveBeenCalledWith(
      "Clôturer l'année 2026 ?",
      expect.stringMatching(
        /^Il reste 6 étapes :\n• Vérifier les soldes au 31 décembre\n• .*\nLes rappels de clôture s'arrêteront/s,
      ),
      expect.any(Function),
      false,
      'Clôturer 2026',
    );
    act(() => {
      spies.confirm.mock.calls[0][2]();
    });
    expect(spies.patch).toHaveBeenLastCalledWith({ yearClosings: { 2026: { closedOn: '2027-01-10' } } });
    expect(screen.getByText('Année clôturée : plus de rappel de clôture.')).toBeTruthy();
    fireEvent.click(within(stepEl('close')).getByRole('button', { name: 'Rouvrir' }));
    expect(spies.patch).toHaveBeenLastCalledWith({ yearClosings: { 2026: {} } });
  });

  it("taux servi : « Taux inchangé » remplit le champ, noté au compte à l'enregistrement ; barème et paramètres fiscaux", () => {
    const spies = makeSpies();
    const av: SavingsAccount = {
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      institution: 'Assureur',
      totalAmount: 5000,
      ownedAmount: 5000,
      parentalCapital: 0,
      totalDeposits: 4000,
      interestRate: 2.5,
      openingDate: '2022-01-01',
      balanceCheckedAt: '2027-01-05',
      movements: [],
    };
    const initial = {
      ...base({}, [av]),
      fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, taxBrackets: TAX_SCALES[0].brackets, taxScaleYear: TAX_SCALES[0].year },
    };
    render(<Harness initial={initial} spies={spies} />);
    fireEvent.click(within(stepEl('statements')).getByRole('button', { name: 'Taux inchangé' }));
    expect((screen.getByLabelText('Taux servi 2026, Assurance vie') as HTMLInputElement).value).toBe('2,5');
    fireEvent.click(within(stepEl('fiscal-params')).getByRole('button', { name: 'Appliquer' }));
    expect(spies.fiscal).toHaveBeenLastCalledWith(expect.objectContaining({ taxScaleYear: LATEST_TAX_SCALE.year }));
    fireEvent.click(within(stepEl('fiscal-params')).getByRole('button', { name: "C'est à jour" }));
    expect(stepEl('fiscal-params').textContent).toMatch(/^Fait : /);
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0].rates).toEqual([{ accountId: 'av', rate: 2.5 }]);
    expect(stepEl('statements').textContent).toMatch(/^Fait : /);
  });
});

describe('YearClosingSheet : rien ne part sans une saisie (lot 1.1)', () => {
  const ldds = () => livretA({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS });
  const note = () => document.getElementById('closing-save-note')!.textContent;
  const updates = (spies: ReturnType<typeof makeSpies>, call = 0) => spies.record.mock.calls[call][0].updates;

  it('feuille ouverte sans rien toucher : bouton inactif, qui dit pourquoi', () => {
    render(<Harness initial={base({ paydayAmount: 771 }, [livretA(), ldds()])} spies={makeSpies()} />);
    const button = saveButton() as HTMLButtonElement;
    expect(button.disabled).toBe(true);
    expect(button.getAttribute('aria-describedby')).toBe('closing-save-note');
    expect(note()).toMatch(/^Rien à enregistrer pour l'instant/);
  });

  it("deux livrets, un seul rempli : un seul compte part, l'autre reste à faire", () => {
    const spies = makeSpies();
    render(<Harness initial={base({}, [livretA(), ldds()])} spies={spies} />);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }));
    fireEvent.click(saveButton());
    expect(updates(spies)).toHaveLength(1);
    expect(updates(spies)[0]).toMatchObject({ accountId: 'la', confirm: true, interest: 300 });
    expect(screen.getByLabelText('Crédité par la banque, LDDS')).toBeTruthy();
    expect(stepEl('interest').textContent).not.toMatch(/^Fait : /);
  });

  it("« Déjà enregistrés » coché : plus de champ d'intérêts, et aucun intérêt dans l'enregistrement", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    type('Crédité par la banque, Livret A', '299');
    fireEvent.click(within(stepEl('interest')).getByRole('checkbox', { name: 'Déjà enregistrés' }));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    expect(amount('Solde au 31 décembre, Livret A')).toBe(10000);
    expect(screen.queryByLabelText('Crédité par la banque, Livret A')).toBeNull();
    // Le montant tapé n'est pas caché : l'étape reste ouverte et dit ce qu'il devient.
    expect(within(stepEl('interest')).queryByRole('button', { name: /Enregistrer les intérêts 2026/ })).toBeNull();
    expect(stepEl('interest').textContent).toContain("déjà enregistrés, d'après votre coche");
    expect(stepEl('interest').textContent).toContain(
      'Montant tapé (299) : il ne sera pas enregistré, à cause de cette coche.',
    );
    fireEvent.click(screen.getByRole('checkbox', { name: 'Déjà enregistrés' }));
    expect(amount('Crédité par la banque, Livret A')).toBe(299);
    fireEvent.click(screen.getByRole('checkbox', { name: 'Déjà enregistrés' }));
    fireEvent.click(screen.getByRole('button', { name: 'Effacer le montant tapé, Livret A' }));
    expect(stepEl('interest').textContent).not.toContain('Montant tapé');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }));
    fireEvent.click(saveButton());
    expect(updates(spies)).toEqual([expect.not.objectContaining({ interest: expect.anything() })]);
    expect(updates(spies)[0].owned).toBe(10000);
  });

  it('champ vidé : aucune saisie, la proposition revient à la sortie du champ', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    for (const label of ['Solde au 31 décembre, Livret A', 'Crédité par la banque, Livret A', 'Objectif 2027']) {
      const proposed = amount(label);
      fireEvent.focus(screen.getByLabelText(label));
      type(label, '12');
      expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
      type(label, '');
      expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
      fireEvent.blur(screen.getByLabelText(label));
      expect(amount(label)).toBe(proposed);
      expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    }
  });

  it.each([
    ['0', /^Vraiment 0\s€ \?$/],
    ['100000', /^Vraiment 100\s000\s€ \?$/],
  ])("solde de 10 000 € tapé %s : question avant d'enregistrer", (typed, title) => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    type('Crédité par la banque, Livret A', '0');
    type('Solde au 31 décembre, Livret A', typed);
    fireEvent.click(saveButton());
    const dialog = screen.getByRole('dialog', { name: title });
    expect(dialog.textContent).toMatch(/Livret A, au 31 décembre : .*Pécule en est à 10\s000\s€\./);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }));
    expect(spies.record).not.toHaveBeenCalled();
    expect(amount('Solde au 31 décembre, Livret A')).toBe(Number(typed));
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(spies.record).toHaveBeenCalledTimes(1);
  });

  it('compte imposé : le montant proposé est net, et la feuille le dit', () => {
    render(
      <Harness
        initial={base({}, [livretA({ type: AccountType.LIVRET_BANCAIRE, name: 'Livret bancaire', interestRate: 2 })])}
        spies={makeSpies()}
      />,
    );
    expect(stepEl('interest').textContent).toMatch(
      /Calculé par Pécule, après impôt et prélèvements sociaux : 137,20\s€/,
    );
    expect(amount('Crédité par la banque, Livret bancaire')).toBe(137.2);
  });

  it("aucun versement noté dans l'année : « 0 » est écrit, jamais un champ vide", () => {
    const av = livretA({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalAmount: 5000,
      ownedAmount: 5000,
      totalDeposits: 5000,
    });
    render(<Harness initial={base({}, [av])} spies={makeSpies()} />);
    expect((screen.getByLabelText('Versements 2026, Assurance vie') as HTMLInputElement).value).toBe('0');
  });

  it("retraits de l'année affichés à part des versements", () => {
    const av = livretA({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalAmount: 10700,
      ownedAmount: 10700,
      totalDeposits: 10700,
      movements: [
        ...livretA().movements,
        { id: 'v', date: '2026-03-01', amount: 1200, label: 'Versement', type: 'IN' },
        { id: 'r', date: '2026-08-01', amount: 500, label: 'Retrait', type: 'OUT' },
      ],
    });
    render(<Harness initial={base({}, [av])} spies={makeSpies()} />);
    expect(amount('Versements 2026, Assurance vie')).toBe(1200);
    expect(stepEl('statements').textContent).toMatch(
      /Retraits 2026 : 500,00\s€, notés à part\. Ne les déduisez pas des versements\./,
    );
  });

  it('fermer puis rouvrir la feuille rend la saisie ; enregistrée, elle ne revient pas', () => {
    const spies = makeSpies();
    const open = () => render(<Harness initial={base()} spies={spies} />);
    const first = open();
    type('Crédité par la banque, Livret A', '298,07');
    fireEvent.click(screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }));
    type('Objectif 2027', '9 000');
    first.unmount();
    const second = open();
    expect(amount('Crédité par la banque, Livret A')).toBe(298.07);
    expect(amount('Objectif 2027')).toBe(9000);
    expect((screen.getByRole('checkbox', { name: 'Inchangé, Livret A' }) as HTMLInputElement).checked).toBe(true);
    expect(note()).toMatch(/^Saisie restaurée/);
    fireEvent.click(saveButton());
    expect(updates(spies)[0]).toMatchObject({ interest: 298.07, owned: 10298.07 });
    second.unmount();
    open();
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    expect(amount('Crédité par la banque, Livret A')).toBe(300);
  });
});

describe('YearClosingSheet : montants illisibles, réponses et relectures (contre-lecture du lot 1.1)', () => {
  const box = (name: string) => screen.queryByRole('checkbox', { name }) as HTMLInputElement | null;
  const CREDITED = 'Crédité par la banque, Livret A';
  const BALANCE = 'Solde au 31 décembre, Livret A';

  it.each([
    ['298,,07', /Montant non reconnu/],
    ['298.070', /ambigu/],
    ['10.298,07', /Montant non reconnu|ambigu/],
    ['-150', /négatif/],
  ])(
    "« %s » avec « Inchangé » : le texte reste, l'enregistrement est refusé, rien n'est remplacé par le calcul",
    (text, message) => {
      const spies = makeSpies();
      render(<Harness initial={base()} spies={spies} />);
      fireEvent.click(box('Inchangé, Livret A')!);
      fireEvent.focus(screen.getByLabelText(CREDITED));
      type(CREDITED, text);
      fireEvent.blur(screen.getByLabelText(CREDITED));
      expect((screen.getByLabelText(CREDITED) as HTMLInputElement).value).toBe(text);
      expect(within(stepEl('interest')).getByRole('alert').textContent).toMatch(message);
      fireEvent.click(saveButton());
      expect(spies.record).not.toHaveBeenCalled();
      expect(screen.getByRole('dialog').textContent).toMatch(/Livret A : (l'intérêt crédité|.*non reconnu)/);
      // Corrigé : tout repart.
      type(CREDITED, '298,07');
      fireEvent.click(saveButton());
      expect(spies.record).toHaveBeenCalledTimes(1);
    },
  );

  it("objectif illisible : le bouton reste actif et l'enregistrement dit pourquoi", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.focus(screen.getByLabelText('Objectif 2027'));
    type('Objectif 2027', '9.000');
    fireEvent.blur(screen.getByLabelText('Objectif 2027'));
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(saveButton());
    expect(spies.record).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain('Objectif 2027 non reconnu (exemple : 9 000).');
  });

  it("« C'est juste » retient le montant affiché ; décochée, la proposition revient", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    expect(box("C'est juste, Livret A")!.checked).toBe(false);
    fireEvent.click(box("C'est juste, Livret A")!);
    expect(box("C'est juste, Livret A")!.checked).toBe(true);
    fireEvent.click(box("C'est juste, Livret A")!);
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    // Un montant tapé la coche ; compris dans le solde confirmé, elle est inutile.
    type(CREDITED, '298,07');
    expect(box("C'est juste, Livret A")!.checked).toBe(true);
    type(CREDITED, '');
    fireEvent.click(box('Inchangé, Livret A')!);
    expect(box("C'est juste, Livret A")).toBeNull();
    expect(stepEl('interest').textContent).toContain(
      "Compris dans le solde que vous avez saisi ou coché à l'étape des soldes.",
    );
  });

  it('un solde tapé décoche « Inchangé », et « Inchangé » efface le solde tapé', () => {
    render(<Harness initial={base()} spies={makeSpies()} />);
    fireEvent.click(box('Inchangé, Livret A')!);
    type(BALANCE, '10 500');
    expect(box('Inchangé, Livret A')!.checked).toBe(false);
    fireEvent.click(box('Inchangé, Livret A')!);
    expect(amount(BALANCE)).toBe(10300);
  });

  it('0 € crédité : réponse gardée, la ligne ne revient pas, « Corriger » la rouvre', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    type(CREDITED, '0');
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0]).toMatchObject({
      updates: [],
      noInterest: { year: 2026, accountIds: ['la'] },
    });
    expect(screen.getByRole('dialog').textContent).toContain('Aucun intérêt crédité sur 1 compte');
    expect(stepEl('interest').textContent).toMatch(/^Fait : .*Aucun intérêt crédité, d'après votre saisie\./);
    fireEvent.click(within(stepEl('interest')).getByRole('button', { name: /Enregistrer les intérêts 2026/ }));
    fireEvent.click(within(stepEl('interest')).getByRole('button', { name: 'Corriger les intérêts, Livret A' }));
    expect(amount(CREDITED)).toBe(300);
  });

  it("solde relu en janvier : la feuille dit qu'il ne changera pas", () => {
    const reread = livretA({
      totalAmount: 10300,
      ownedAmount: 10300,
      movements: [
        ...livretA().movements,
        { id: 'r', date: '2027-01-05', amount: 300, label: 'Actualisation (+)', type: 'IN', tag: 'reading' },
      ],
    });
    const spies = makeSpies();
    render(<Harness initial={base({}, [reread])} spies={spies} />);
    expect(stepEl('interest').textContent).toContain(
      'Solde relu à la banque le 5 janvier : il comprend déjà ces intérêts et ne changera pas.',
    );
    fireEvent.click(box("C'est juste, Livret A")!);
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0].updates[0]).toMatchObject({ owned: 10300, interest: 300 });
  });

  it('un mouvement déjà noté ressemble aux intérêts : « Ce sont ces intérêts » le range, sans toucher aux autres lignes', () => {
    const noted = livretA({
      totalAmount: 10300,
      ownedAmount: 10300,
      movements: [
        ...livretA().movements,
        { id: 'v', date: '2027-01-04', amount: 300, label: 'Virement banque', type: 'IN' },
      ],
    });
    const spies = makeSpies();
    render(
      <Harness
        initial={base({}, [noted, livretA({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS })])}
        spies={spies}
      />,
    );
    expect(stepEl('interest').textContent).toMatch(/« Virement banque », 300,00\s€, est déjà noté le 4 janvier\./);
    type('Crédité par la banque, LDDS', '298');
    fireEvent.click(box('Inchangé, Livret A')!);
    fireEvent.click(saveButton());
    // Sans la case, une question ; rien n'est parti.
    const dialog = screen.getByRole('dialog', { name: 'Déjà noté ?' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Corriger' }));
    expect(spies.record).not.toHaveBeenCalled();
    fireEvent.click(box('Ce sont ces intérêts, Livret A')!);
    expect(screen.queryByLabelText(CREDITED)).toBeNull();
    expect(amount(BALANCE)).toBe(10300);
    expect(amount('Crédité par la banque, LDDS')).toBe(298);
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0].updates).toMatchObject([
      { accountId: 'la', owned: 10300, redate: [{ id: 'v', asInterest: true }] },
      { accountId: 'ldds', interest: 298 },
    ]);
    expect(stepEl('interest').textContent).toMatch(/^Fait : .*Intérêts enregistrés : 598,00\s€/);
  });

  it("un retrait supposé est demandé avant d'être noté", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(box("C'est juste, Livret A")!);
    type(BALANCE, '10 000');
    fireEvent.click(saveButton());
    fireEvent.click(
      within(screen.getByRole('dialog', { name: /^Un retrait de 300,00\s€ \?$/ })).getByRole('button', {
        name: "Oui, c'est juste",
      }),
    );
    expect(spies.record.mock.calls[0][0].updates[0]).toMatchObject({
      owned: 10000,
      interest: 300,
      missingWithdrawal: true,
    });
  });

  it('taper ou coller le montant proposé est une saisie ; la case qui disparaît ne coupe pas la frappe', () => {
    render(<Harness initial={base()} spies={makeSpies()} />);
    const field = screen.getByLabelText(CREDITED) as HTMLInputElement;
    field.focus();
    type(CREDITED, '');
    type(CREDITED, '300');
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
    type(CREDITED, '');
    expect((saveButton() as HTMLButtonElement).disabled).toBe(true);
    fireEvent.blur(field);
    fireEvent.focus(field);
    // Le même montant, collé par-dessus la proposition.
    expect(field.value).toBe('300');
    fireEvent.input(field, { target: { value: '300' } });
    expect((saveButton() as HTMLButtonElement).disabled).toBe(false);
    type(CREDITED, '');
    type(BALANCE, '10 301');
    // Le solde tapé comprend les intérêts : la case « C'est juste » s'en va, le champ reste le même.
    expect(box("C'est juste, Livret A")).toBeNull();
    expect(screen.getByLabelText(CREDITED)).toBe(field);
    type(CREDITED, '29');
    expect(box("C'est juste, Livret A")).not.toBeNull();
    expect(screen.getByLabelText(CREDITED)).toBe(field);
    expect(document.activeElement).toBe(field);
  });

  it("solde négatif d'après Pécule : une phrase, pas une erreur de saisie", () => {
    const down = livretA({
      interestRate: 0,
      totalAmount: 10500,
      ownedAmount: 10500,
      movements: [
        ...livretA().movements,
        { id: 'v', date: '2027-01-03', amount: 10700, label: 'Virement', type: 'IN' },
      ],
    });
    render(<Harness initial={base({}, [down])} spies={makeSpies()} />);
    expect(within(stepEl('balances')).queryByRole('alert')).toBeNull();
    expect((screen.getByLabelText(BALANCE) as HTMLInputElement).value).toMatch(/^[-−]200$/);
    expect(stepEl('balances').textContent).toContain("D'après Pécule, le compte serait en négatif");
  });

  it("saisie gardée sur une étape déjà faite : l'étape s'ouvre, avec ce que Gemini avait signalé", () => {
    const av = livretA({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalDeposits: 10000,
      balanceCheckedAt: '2027-01-05',
    });
    const initial = base({}, [av]);
    saveClosingEntry(2026, {
      drafts: { credited: {}, values: {}, deposits: { av: '12.500' }, unchanged: [], claims: {}, rates: {} },
      goal: null,
      notes: {
        av: { summary: 'Lu sur le relevé : versements 12 500 €.', warnings: ['Ce relevé semble être celui de 2025.'] },
      },
    });
    render(<Harness initial={initial} spies={makeSpies()} />);
    expect((screen.getByLabelText('Versements 2026, Assurance vie') as HTMLInputElement).value).toBe('12.500');
    expect(stepEl('statements').textContent).toContain('Ce relevé semble être celui de 2025.');
    expect(document.getElementById('closing-save-note')!.textContent).toMatch(/^Saisie restaurée/);
    // Vidé, le champ reste là : l'étape ne se replie pas sous les doigts.
    type('Versements 2026, Assurance vie', '');
    expect(screen.getByLabelText('Versements 2026, Assurance vie')).toBeTruthy();
  });

  it('« Inchangé » gardé alors que le montant a changé : la case est à recocher, et la feuille dit laquelle', () => {
    const spies = makeSpies();
    const first = render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(box('Inchangé, Livret A')!);
    first.unmount();
    render(
      <Harness
        initial={base({}, [
          livretA({
            totalAmount: 10100,
            ownedAmount: 10100,
            movements: [
              ...livretA().movements,
              { id: 'd', date: '2026-12-20', amount: 100, label: 'Virement', type: 'IN' },
            ],
          }),
        ])}
        spies={spies}
      />,
    );
    expect(box('Inchangé, Livret A')!.checked).toBe(false);
    expect(document.getElementById('closing-save-note')!.textContent).toContain(
      "Livret A : le montant a changé depuis, recochez « Inchangé » s'il est juste.",
    );
  });

  it('versement oublié, tapé seul : la valeur affichée est celle qui sera enregistrée', () => {
    const av = livretA({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalDeposits: 10000,
    });
    const spies = makeSpies();
    render(<Harness initial={base({}, [av])} spies={spies} />);
    type('Versements 2026, Assurance vie', '300');
    expect(amount('Valeur au 31 décembre, Assurance vie')).toBe(10300);
    fireEvent.click(saveButton());
    expect(spies.record.mock.calls[0][0].updates[0]).toMatchObject({ owned: 10300, cashFlow: 300 });
  });

  it('question « Vraiment ? » confirmée : le focus revient au titre de la feuille', () => {
    render(<Harness initial={base()} spies={makeSpies()} />);
    type(CREDITED, '0');
    type(BALANCE, '100000');
    fireEvent.click(saveButton());
    fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
    expect(document.activeElement?.textContent?.trim()).toBe("Clôture de l'année 2026");
  });
});

describe("YearClosingSheet : ce qui change pendant une question, ce qui reste à l'écran (seconde contre-lecture du lot 1.1)", () => {
  const box = (name: string) => screen.queryByRole('checkbox', { name }) as HTMLInputElement | null;
  const CREDITED = 'Crédité par la banque, Livret A';
  const BALANCE = 'Solde au 31 décembre, Livret A';
  /** Tout est fait, sauf clôturer. */
  const allButClosed = (): GlobalAppData => ({
    ...base(
      { yearClosings: { 2026: { checked: ['interest', 'review', 'tax-return', 'archive-json', 'archive-csv'] } } },
      [livretA({ balanceCheckedAt: '2027-01-05' })],
    ),
    fiscalConfig: { ...DEFAULT_FISCAL_CONFIG, taxScaleYear: LATEST_TAX_SCALE.year, paramsReviewedYear: 2027 },
  });
  const yes = () => fireEvent.click(screen.getByRole('button', { name: "Oui, c'est juste" }));
  const note = () => document.getElementById('closing-save-note')!.textContent;
  const ask = (spies: ReturnType<typeof makeSpies>, accounts?: SavingsAccount[]) => {
    render(<Harness initial={base({}, accounts)} spies={spies} />);
    type(CREDITED, '0');
    type(BALANCE, '100000');
    fireEvent.click(saveButton());
  };

  it("un versement synchronisé pendant « Vraiment ? » n'est pas effacé par « Oui »", () => {
    const spies = makeSpies();
    ask(spies);
    act(() => spies.sync(synced('la', 500, '2027-01-08')));
    yes();
    // Le solde tapé le contient peut-être déjà : la question a changé, « Oui » ne répondait pas à celle-là.
    expect(spies.record).not.toHaveBeenCalled();
    fireEvent.click(saveButton());
    expect(screen.getByRole('dialog', { name: "À vérifier avant d'enregistrer" }).textContent).toMatch(
      /« Virement » \(\+500,00\s€, le 8 janvier\) est déjà noté.*passera de 10\s500,00\s€ à 100\s500,00\s€/,
    );
    yes();
    expect(spies.record.mock.calls[0][0].updates[0]).toMatchObject({ accountId: 'la', owned: 100500 });
  });

  it('un versement synchronisé sur un autre compte pendant la question : « Oui » enregistre, et il reste', () => {
    const spies = makeSpies();
    ask(spies, [livretA(), livretA({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS })]);
    act(() => spies.sync(synced('ldds', 500, '2027-01-08')));
    yes();
    expect(spies.record.mock.calls[0][0].updates).toEqual([
      expect.objectContaining({ accountId: 'la', owned: 100000 }),
    ]);
  });

  it('le montant connu a changé pendant la question : rien ne part, la feuille demande de relire', () => {
    const spies = makeSpies();
    ask(spies);
    act(() => spies.sync(synced('la', 500, '2026-12-20')));
    yes();
    expect(spies.record).not.toHaveBeenCalled();
    expect(screen.getByRole('alert').textContent).toBe(
      'Vos comptes ou votre saisie ont changé pendant la question. Relisez, puis enregistrez de nouveau.',
    );
    fireEvent.click(saveButton());
    yes();
    expect(spies.record).toHaveBeenCalledTimes(1);
  });

  it('clôturer avec des saisies pas encore enregistrées : la fenêtre le dit, même sans étape en suspens', () => {
    const spies = makeSpies();
    render(<Harness initial={allButClosed()} spies={spies} />);
    const close = () => fireEvent.click(within(stepEl('close')).getByRole('button', { name: 'Clôturer 2026' }));
    fireEvent.click(within(stepEl('balances')).getByRole('button', { name: /soldes au 31 décembre/ }));
    type(BALANCE, '10 400');
    close();
    expect(spies.patch).not.toHaveBeenCalled();
    expect(spies.confirm).toHaveBeenCalledWith(
      "Clôturer l'année 2026 ?",
      'Des saisies ne sont pas encore enregistrées : elles ne compteront pas dans la clôture. Pour les garder, annulez, puis touchez « Enregistrer mes saisies ».',
      expect.any(Function),
      false,
      'Clôturer 2026',
    );
    type(BALANCE, '');
    close();
    expect(spies.confirm).toHaveBeenCalledTimes(1);
    expect(spies.patch).toHaveBeenLastCalledWith({
      yearClosings: { 2026: expect.objectContaining({ closedOn: '2027-01-10' }) },
    });
  });

  it('une coche faite ailleurs pendant la confirmation de clôture est gardée', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(within(stepEl('close')).getByRole('button', { name: 'Clôturer 2026' }));
    act(() => spies.sync(d => ({ ...d, config: { ...d.config, yearClosings: { 2026: { checked: ['review'] } } } })));
    act(() => {
      spies.confirm.mock.calls[0][2]();
    });
    expect(spies.patch).toHaveBeenLastCalledWith({
      yearClosings: { 2026: { checked: ['review'], closedOn: '2027-01-10' } },
    });
  });

  it('le montant confirmé par « Inchangé » change pendant que la feuille est ouverte : la case se décoche, et la feuille le dit', () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(box('Inchangé, Livret A')!);
    // Un versement de janvier ne change pas le solde du 31 décembre : la coche reste.
    act(() => spies.sync(synced('la', 500, '2027-01-08')));
    expect(box('Inchangé, Livret A')!.checked).toBe(true);
    act(() => spies.sync(synced('la', 100, '2026-12-20')));
    expect(box('Inchangé, Livret A')!.checked).toBe(false);
    expect(note()).toContain("Livret A : le montant a changé depuis, recochez « Inchangé » s'il est juste.");
    fireEvent.click(box('Inchangé, Livret A')!);
    expect(note()).not.toContain('recochez');
  });

  it('feuille restée ouverte depuis la veille : la clôture porte la date du jour', () => {
    const patch = vi.fn();
    const all = allButClosed();
    render(
      <YearClosingSheet
        year={2026}
        data={all}
        onRecord={vi.fn(() => null)}
        onPatchConfig={patch}
        onUpdateFiscalConfig={vi.fn()}
        onNavigate={vi.fn()}
        getArchiveData={() => all}
        confirm={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    act(() => {
      vi.setSystemTime(new Date(2027, 0, 11, 9));
      window.dispatchEvent(new Event('focus'));
    });
    fireEvent.click(within(stepEl('close')).getByRole('button', { name: 'Clôturer 2026' }));
    expect(patch).toHaveBeenLastCalledWith({
      yearClosings: { 2026: expect.objectContaining({ closedOn: '2027-01-11' }) },
    });
  });

  it("l'étape gardée en vue à l'enregistrement est oubliée dès qu'on fait autre chose", () => {
    const scroll = vi.fn();
    const before = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scroll;
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockReturnValue({ bottom: 500 } as DOMRect);
    try {
      const show = (d: GlobalAppData) => (
        <YearClosingSheet
          year={2026}
          data={d}
          now={JAN}
          onRecord={() => null}
          onPatchConfig={vi.fn()}
          onUpdateFiscalConfig={vi.fn()}
          onNavigate={vi.fn()}
          getArchiveData={() => d}
          confirm={vi.fn()}
          onClose={vi.fn()}
        />
      );
      const { rerender } = render(show(base()));
      // Rien ne change dans les données (déjà à jour), puis une nouvelle saisie : une synchronisation ne déplace pas l'écran.
      type(CREDITED, '0');
      fireEvent.click(saveButton());
      type(CREDITED, '12');
      rerender(show(synced('la', 5, '2027-01-08')(base())));
      expect(scroll).not.toHaveBeenCalled();
      // Sans autre geste, l'étape enregistrée reste en vue.
      fireEvent.click(saveButton());
      rerender(show(synced('la', 6, '2027-01-08')(base())));
      expect(scroll).toHaveBeenCalledTimes(1);
    } finally {
      rect.mockRestore();
      Element.prototype.scrollIntoView = before;
    }
  });

  it("placement ajouté à Pécule pendant l'année : la feuille dit d'où partent les versements connus", () => {
    const av = livretA({
      id: 'av',
      name: 'Assurance vie',
      type: AccountType.ASSURANCE_VIE,
      interestRate: 0,
      totalDeposits: 10000,
      openingDate: '2020-01-01',
      movements: [{ id: 'i', date: '2026-06-12', amount: 10000, label: 'Solde initial', type: 'IN', tag: 'initial' }],
    });
    render(<Harness initial={base({}, [av])} spies={makeSpies()} />);
    expect(stepEl('statements').textContent).toContain(
      "Versements 2026 : comptés depuis l'ajout du compte, le 12 juin. Ceux d'avant sont déjà dans son solde de départ.",
    );
  });

  it("« recochez » s'en va une fois la case recochée, ou le solde tapé", () => {
    const spies = makeSpies();
    const first = render(<Harness initial={base()} spies={spies} />);
    fireEvent.click(box('Inchangé, Livret A')!);
    first.unmount();
    render(<Harness initial={synced('la', 100, '2026-12-20')(base())} spies={spies} />);
    expect(note()).toBe(
      "Rien à enregistrer pour l'instant : tapez un montant, ou cochez ceux qui sont justes. Livret A : le montant a changé depuis, recochez « Inchangé » s'il est juste.",
    );
    fireEvent.click(box('Inchangé, Livret A')!);
    expect(note()).not.toContain('recochez');
    fireEvent.click(box('Inchangé, Livret A')!);
    expect(note()).toContain('recochez');
    type(BALANCE, '10 400');
    expect(note()).not.toContain('recochez');
  });

  it("« C'est juste » à côté d'un montant illisible : il reste à corriger, rien n'est enregistré à sa place", () => {
    const spies = makeSpies();
    render(<Harness initial={base()} spies={spies} />);
    type(CREDITED, '210,,35');
    fireEvent.click(box("C'est juste, Livret A")!);
    expect(box("C'est juste, Livret A")!.checked).toBe(false);
    expect((screen.getByLabelText(CREDITED) as HTMLInputElement).value).toBe('210,,35');
    fireEvent.click(saveButton());
    expect(spies.record).not.toHaveBeenCalled();
    expect(
      screen
        .getAllByRole('alert')
        .map(a => a.textContent)
        .join(),
    ).toContain('Livret A : intérêts non reconnus');
  });

  it("feuille restée ouverte plus de douze heures : la saisie à l'écran est rendue à la réouverture", () => {
    vi.setSystemTime(new Date(2027, 0, 10, 8));
    const first = render(<Harness initial={base()} spies={makeSpies()} />);
    type(CREDITED, '298,07');
    vi.setSystemTime(new Date(2027, 0, 10, 20, 30));
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    first.unmount();
    render(<Harness initial={base()} spies={makeSpies()} />);
    expect(amount(CREDITED)).toBe(298.07);
  });

  it('« Corriger » un « 0 € crédité » efface le message du dernier enregistrement', () => {
    render(
      <Harness
        initial={base({}, [livretA(), livretA({ id: 'ldds', name: 'LDDS', type: AccountType.LDDS })])}
        spies={makeSpies()}
      />,
    );
    type(CREDITED, '0');
    fireEvent.click(saveButton());
    expect(note()).toMatch(/^Aucun intérêt crédité sur 1 compte/);
    fireEvent.click(within(stepEl('interest')).getByRole('button', { name: 'Corriger les intérêts, Livret A' }));
    expect(note()).not.toContain('Aucun intérêt crédité');
  });
});

describe('YearClosingCard', () => {
  it('résumé et bouton qui ouvre la feuille ; rien sans année à clôturer', () => {
    const onOpen = vi.fn();
    render(<YearClosingCard data={base()} onOpen={onOpen} now={JAN} />);
    const card = screen.getByRole('region', { name: "Clôture de l'année 2026" });
    expect(card.id).toBe('year-closing');
    expect(within(card).getByText('0 étape sur 7 faite')).toBeTruthy();
    fireEvent.click(within(card).getByRole('button', { name: 'Ouvrir la clôture' }));
    expect(onOpen).toHaveBeenCalled();
    cleanup();
    render(
      <YearClosingCard data={base({ yearClosings: { 2026: { closedOn: '2027-01-12' } } })} onOpen={onOpen} now={JAN} />,
    );
    expect(screen.getByText('Année clôturée : plus de rappel de clôture.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Voir la clôture' })).toBeTruthy();
    cleanup();
    render(<YearClosingCard data={base({}, [])} onOpen={onOpen} now={JAN} />);
    expect(screen.queryByRole('region')).toBeNull();
  });

  it("en décembre : annonce la clôture de l'année qui se finit, au lieu de proposer celle d'avant", () => {
    const onOpen = vi.fn();
    const old = livretA({ openingDate: '2024-03-01' });
    for (const day of [1, 31]) {
      render(<YearClosingCard data={base({}, [old])} onOpen={onOpen} now={new Date(2026, 11, day, 23, 59)} />);
      const card = screen.getByRole('region', { name: "Clôture de l'année 2026" });
      expect(card.textContent).toContain(
        "Elle s'ouvre le 1er janvier, une fois l'année finie. Rien à saisir d'ici là.",
      );
      expect(card.textContent).not.toMatch(/étape/);
      expect(within(card).queryByRole('button', { name: 'Ouvrir la clôture' })).toBeNull();
      cleanup();
    }
    // Celle de 2025 reste accessible, sans être demandée.
    render(<YearClosingCard data={base({}, [old])} onOpen={onOpen} now={new Date(2026, 11, 31, 12)} />);
    fireEvent.click(screen.getByRole('button', { name: 'Revoir 2025' }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    cleanup();
    // Le lendemain, la vraie clôture de 2026.
    render(<YearClosingCard data={base({}, [old])} onOpen={onOpen} now={new Date(2027, 0, 1, 0, 1)} />);
    expect(screen.getByRole('region', { name: "Clôture de l'année 2026" }).textContent).toMatch(/étape/);
    expect(screen.getByRole('button', { name: 'Ouvrir la clôture' })).toBeTruthy();
    cleanup();
    // Compte ouvert dans l'année : rien à revoir en 2025. Aucun compte : pas de carte.
    const recent = livretA({ openingDate: '2026-05-01' });
    render(<YearClosingCard data={base({}, [recent])} onOpen={onOpen} now={new Date(2026, 11, 31, 12)} />);
    expect(screen.getByRole('region', { name: "Clôture de l'année 2026" })).toBeTruthy();
    expect(screen.queryByRole('button')).toBeNull();
    cleanup();
    render(<YearClosingCard data={base({}, [])} onOpen={onOpen} now={new Date(2026, 11, 31, 12)} />);
    expect(screen.queryByRole('region')).toBeNull();
  });
});
