// Les gestes de l'Accueil : chaque bouton de « À faire » appelle le bon geste, et seulement s'il existe.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FISCAL_CONFIG } from '../../constants';
import type { HomeAction } from '../../lib/home';
import { must } from '../../lib/must';
import { makeAccount } from '../../test/factories';
import type { FiscalConfig } from '../../types';
import { requestPaySheet } from '../pilot/paySheetRequest';
import { revealElementById } from '../revealElement';
import { homeCapabilities, openRoutineStep, paySheetOpener, runHomeAction } from './homeActions';
import type { HomeActions } from './homeProps';

vi.mock('../revealElement', () => ({ revealElementById: vi.fn() }));
vi.mock('../pilot/paySheetRequest', () => ({ requestPaySheet: vi.fn() }));
afterEach(() => vi.clearAllMocks());

const allActions = () =>
  ({
    navigate: vi.fn(),
    openSettings: vi.fn(),
    openRateChanges: vi.fn(),
    openYearClosing: vi.fn(),
    deleteAccount: vi.fn(),
    recordRecurring: vi.fn(),
    updateFiscalConfig: vi.fn(),
    confirmRates: vi.fn(),
    acceptPayRaise: vi.fn(),
    dismissPayRaise: vi.fn(),
    exportNow: vi.fn(),
    markTaxReturnFiled: vi.fn(),
    recordPlannedWithdrawal: vi.fn(),
    deletePlannedWithdrawal: vi.fn(),
  }) satisfies HomeActions;
const empty = makeAccount({ id: 'vide', name: 'Vide' });
const recurring = {
  id: 'r',
  accountId: 'la',
  label: 'Mensuel',
  amount: 50,
  type: 'IN' as const,
  dayOfMonth: 5,
  active: true,
};
const run = (a: HomeAction, over?: HomeActions) => {
  const actions = allActions();
  const choices = { skipRecurring: vi.fn(), dismissRateRevision: vi.fn(), markTaxReturnFiled: vi.fn() };
  const toggleRatesEditor = vi.fn();
  const openStep = vi.fn();
  runHomeAction(a, { actions: over ?? actions, accounts: [empty], choices, toggleRatesEditor, openStep });
  return { actions, choices, toggleRatesEditor, openStep };
};

describe('homeCapabilities', () => {
  it('aucun geste : aucun bouton', () => {
    expect(Object.values(homeCapabilities({})).some(Boolean)).toBe(false);
  });
  it('tous les gestes : tous les boutons', () => {
    expect(Object.values(homeCapabilities(allActions())).every(Boolean)).toBe(true);
  });
  it('un retrait prévu demande les deux gestes, enregistrer et supprimer', () => {
    expect(homeCapabilities({ recordPlannedWithdrawal: vi.fn() }).plannedWithdrawals).toBe(false);
  });
});

describe('runHomeAction', () => {
  it.each(['pay', 'payslip', 'balances'] as const)('étape « %s » de la routine : ouverte par l’Accueil', step => {
    expect(run({ type: 'routine-step', step }).openStep).toHaveBeenCalledWith(step);
  });
  it.each<[HomeAction, keyof ReturnType<typeof allActions>, unknown[]]>([
    [{ type: 'navigate', view: 'update' }, 'navigate', ['update']],
    [{ type: 'delete-account', accountId: 'vide' }, 'deleteAccount', [empty]],
    [{ type: 'open-settings' }, 'openSettings', []],
    [{ type: 'check-backup-code' }, 'openSettings', ['data']],
    [{ type: 'accept-pay-raise' }, 'acceptPayRaise', []],
    [{ type: 'dismiss-pay-raise' }, 'dismissPayRaise', []],
    [{ type: 'confirm-av-rates', accountIds: ['av'] }, 'confirmRates', [['av']]],
    [{ type: 'export' }, 'exportNow', []],
    [{ type: 'open-year-closing' }, 'openYearClosing', []],
    [{ type: 'record-planned-withdrawal', id: 'p' }, 'recordPlannedWithdrawal', ['p']],
    [{ type: 'delete-planned-withdrawal', id: 'p' }, 'deletePlannedWithdrawal', ['p']],
    [{ type: 'open-rate-changes' }, 'openRateChanges', []],
    [{ type: 'mark-tax-return-filed', incomeYear: 2026 }, 'markTaxReturnFiled', [2026]],
  ])('%o', (action, name, args) => {
    const { actions } = run(action);
    expect(actions[name]).toHaveBeenCalledExactlyOnceWith(...args);
    for (const [other, fn] of Object.entries(actions)) if (other !== name) expect(fn, other).not.toHaveBeenCalled();
  });

  it('échéance : enregistrée à sa date, ou passée ce mois-ci sur l’appareil', () => {
    const { actions } = run({ type: 'record-recurring', due: { recurring, dueDate: '2027-01-05' } });
    expect(actions.recordRecurring).toHaveBeenCalledExactlyOnceWith(recurring, '2027-01-05');
    expect(run({ type: 'skip-recurring', recurringId: 'r' }).choices.skipRecurring).toHaveBeenCalledWith('r');
  });

  it('taux : l’éditeur s’ouvre, ou la révision est écartée', () => {
    expect(run({ type: 'toggle-rates-editor' }).toggleRatesEditor).toHaveBeenCalledTimes(1);
    const { choices } = run({ type: 'dismiss-rate-reminder', revisionKey: '2027-02' });
    expect(choices.dismissRateRevision).toHaveBeenCalledWith('2027-02');
  });

  it('déclaration faite : notée aussi sur l’appareil', () => {
    const { choices } = run({ type: 'mark-tax-return-filed', incomeYear: 2026 });
    expect(choices.markTaxReturnFiled).toHaveBeenCalledWith(2026);
  });

  it('compte disparu entre-temps : rien', () => {
    expect(run({ type: 'delete-account', accountId: 'autre' }).actions.deleteAccount).not.toHaveBeenCalled();
  });

  it('réglages fiscaux vérifiés : l’année notée ne recule jamais', () => {
    const { actions } = run({ type: 'confirm-fiscal-params', year: 2027 });
    const update = must(actions.updateFiscalConfig.mock.calls[0], 'appel')[0] as (p: FiscalConfig) => FiscalConfig;
    expect(update(DEFAULT_FISCAL_CONFIG).paramsReviewedYear).toBeGreaterThanOrEqual(2027);
    expect(update({ ...DEFAULT_FISCAL_CONFIG, paramsReviewedYear: 2030 }).paramsReviewedYear).toBe(2030);
  });

  it('écrans avec une carte à montrer : l’écran s’ouvre, puis la carte vient à l’écran', () => {
    expect(run({ type: 'show-tax-return' }).actions.navigate).toHaveBeenCalledWith('donations');
    expect(revealElementById).toHaveBeenLastCalledWith('tax-return');
    expect(run({ type: 'show-withholding' }).actions.navigate).toHaveBeenCalledWith('donations');
    expect(revealElementById).toHaveBeenLastCalledWith('withholding');
  });

  it('clôture sans feuille : la carte de l’Historique', () => {
    const navigate = vi.fn();
    run({ type: 'open-year-closing' }, { navigate });
    expect(navigate).toHaveBeenCalledWith('history');
    expect(revealElementById).toHaveBeenLastCalledWith('year-closing');
  });

  it('site officiel : un nouvel onglet, sans lien avec l’app', () => {
    const open = vi.fn();
    vi.stubGlobal('window', { open });
    run({ type: 'open-url', url: 'https://www.impots.gouv.fr' });
    expect(open).toHaveBeenCalledWith('https://www.impots.gouv.fr', '_blank', 'noopener,noreferrer');
    vi.unstubAllGlobals();
  });
});

describe('routine du mois', () => {
  const step = (key: Parameters<typeof openRoutineStep>[0], payDeclared: boolean, showPayReview: boolean) => {
    const navigate = vi.fn();
    const openReview = vi.fn();
    openRoutineStep(key, { actions: { navigate }, payDeclared, showPayReview, openReview });
    return { navigate, openReview };
  };

  it('fiche et soldes : leur écran', () => {
    expect(step('payslip', true, false).navigate).toHaveBeenCalledExactlyOnceWith('payslips');
    expect(step('balances', true, false).navigate).toHaveBeenCalledExactlyOnceWith('update');
  });
  it('paie pas encore déclarée : le rituel s’ouvre dans le Pilotage', () => {
    expect(step('pay', false, true).navigate).toHaveBeenCalledExactlyOnceWith('pilot');
    expect(requestPaySheet).toHaveBeenCalledTimes(1);
  });
  it('paie déclarée : le bilan s’il reste à lire, sinon les virements qui restent', () => {
    const review = step('pay', true, true);
    expect(review.openReview).toHaveBeenCalledTimes(1);
    expect(review.navigate).not.toHaveBeenCalled();
    expect(revealElementById).toHaveBeenLastCalledWith('pay-review');
    expect(step('pay', true, false).navigate).toHaveBeenCalledExactlyOnceWith('pilot');
    expect(revealElementById).toHaveBeenLastCalledWith('pay-checklist');
    expect(requestPaySheet).not.toHaveBeenCalled();
  });
  it('sans navigation, pas de rituel à proposer', () => {
    expect(paySheetOpener({})).toBeUndefined();
  });
});
