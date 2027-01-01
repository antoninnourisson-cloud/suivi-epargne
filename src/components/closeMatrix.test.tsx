// @vitest-environment jsdom
// Rien ne se perd sans prévenir (lot 4.1) : chaque feuille où l'on saisit, par chaque moyen de la
// quitter (croix, « Annuler », Échap, geste Retour, toucher à côté). Vide : elle se ferme. Commencée :
// la question d'abord, et la saisie est toujours là si l'on répond non.
import { readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { DEFAULT_FISCAL_CONFIG } from '../constants';
import { emptyData } from '../lib/schema';
import { must } from '../lib/must';
import { makeAccount, makeMovement } from '../test/factories';
import { AccountType } from '../types';
import { AdvanceSheet } from './advances/AdvanceSheet';
import { AskPecule } from './ask/AskPecule';
import { CaptureReader } from './capture/CaptureReader';
import { EditMovementSheet } from './journal/EditMovementSheet';
import { LoanSheet } from './loan/LoanSheet';
import { NeedMoneySheet } from './need/NeedMoneySheet';
import { PayReceivedSheet } from './pilot/PayReceivedSheet';
import { QuickAddModal } from './QuickAddModal';
import { RateChangesSheet } from './rates/RateChangesSheet';
import { TrustedPageSheet } from './settings/TrustedPageSheet';
import { ShareTargetHost } from './share/ShareTargetHost';
import { StatementImport } from './StatementImport';
import { SubscriptionSheet } from './subscriptions/SubscriptionSheet';
import { WishCategoriesSheet } from './wishes/WishCategoriesSheet';
import { WishSheet } from './wishes/WishSheet';

const pdf = new File(['%PDF'], 'releve.pdf', { type: 'application/pdf' });
vi.mock('../services/sharedFile', async original => ({
  ...(await original<typeof import('../services/sharedFile')>()),
  takeSharedFile: async () => pdf,
}));

const accounts = [
  makeAccount({ id: 'la', name: 'Livret A', ownedAmount: 5000, interestRate: 1.5 }),
  makeAccount({ id: 'av', name: 'Assurance vie', type: AccountType.ASSURANCE_VIE, ownedAmount: 2000, interestRate: 2 }),
];
const doc = { ...emptyData(), accounts };
const noted = makeMovement({ id: 'm', amount: 150, label: 'Épargne du mois' });
const withNoted = makeAccount({ id: 'n', name: 'Livret A', ownedAmount: 5000, movements: [noted] });
const type = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const no = () => null;

interface Sheet {
  file: string;
  name: string;
  show: (onClose: () => void) => React.ReactElement;
  /** Commence une saisie, et renvoie ce qui prouve qu'elle est encore là. */
  start: () => Promise<() => void> | (() => void);
  /** Pas d'état vide : ouverte, elle tient déjà un fichier. */
  alwaysStarted?: boolean;
}
const field = (label: string | RegExp, value: string) => () => {
  type(label, value);
  return () => expect(screen.getByLabelText<HTMLInputElement>(label).value).toBe(value);
};

const SHEETS: Sheet[] = [
  {
    file: 'components/QuickAddModal.tsx',
    name: 'Ajouter un mouvement',
    show: onClose => (
      <QuickAddModal
        open
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        accounts={accounts}
        onClose={onClose}
        onSubmit={() => {}}
      />
    ),
    start: field('Montant', '42'),
  },
  {
    file: 'components/journal/EditMovementSheet.tsx',
    name: 'Corriger un mouvement',
    show: onClose => (
      <EditMovementSheet
        state={{ ...doc, accounts: [withNoted] }}
        account={withNoted}
        movement={noted}
        onClose={onClose}
        onSave={no}
      />
    ),
    start: field('Montant', '42'),
  },
  {
    file: 'components/advances/AdvanceSheet.tsx',
    name: 'Argent avancé',
    show: onClose => <AdvanceSheet people={[]} onSave={() => {}} onClose={onClose} />,
    start: field(/^Pour quoi/, 'Train'),
  },
  {
    file: 'components/subscriptions/SubscriptionSheet.tsx',
    name: 'Modifier Netflix',
    show: onClose => (
      <SubscriptionSheet
        subscription={{
          id: 'n',
          name: 'Netflix',
          amount: 13.99,
          debitAccount: '',
          frequency: 'monthly',
          anchorDate: '2026-01-05',
          active: true,
        }}
        today={new Date(2027, 0, 2)}
        knownAccounts={[]}
        onSave={() => {}}
        onClose={onClose}
      />
    ),
    start: field('Montant', '15,99'),
  },
  {
    file: 'components/wishes/WishSheet.tsx',
    name: 'Nouvelle envie',
    show: onClose => <WishSheet categories={['Maison']} onSave={() => {}} onClose={onClose} />,
    start: field(/^Note/, 'Bleu'),
  },
  {
    file: 'components/wishes/WishCategoriesSheet.tsx',
    name: 'Catégories des envies',
    show: onClose => (
      <WishCategoriesSheet
        categories={['Maison']}
        counts={{}}
        onAdd={no}
        onRename={no}
        onRemove={no}
        onClose={onClose}
      />
    ),
    start: field(/Nouvelle catégorie/, 'Voyages'),
  },
  {
    file: 'components/loan/LoanSheet.tsx',
    name: 'Votre prêt étudiant',
    show: onClose => <LoanSheet owned={5000} today="2026-11-04" onSave={() => {}} onClose={onClose} />,
    start: field(/^Prochain prélèvement/, '2026-12-05'),
  },
  {
    file: 'components/rates/RateChangesSheet.tsx',
    name: 'Un taux a changé ?',
    show: onClose => <RateChangesSheet accounts={accounts} proposals={[]} onApply={no} onClose={onClose} />,
    start: () => {
      const input = () => must(screen.getAllByRole<HTMLInputElement>('textbox')[0], 'champ du taux');
      fireEvent.change(input(), { target: { value: '2,4' } });
      return () => expect(input().value).toBe('2,4');
    },
  },
  {
    file: 'components/need/NeedMoneySheet.tsx',
    name: "J'ai besoin d'argent",
    show: onClose => (
      <NeedMoneySheet
        accounts={accounts}
        config={doc.config}
        fiscalConfig={DEFAULT_FISCAL_CONFIG}
        emergency={null}
        onClose={onClose}
        onRecord={no}
        onPlan={() => {}}
      />
    ),
    start: field("Montant dont j'ai besoin", '300'),
  },
  {
    file: 'components/pilot/PayReceivedSheet.tsx',
    name: "J'ai reçu ma paie",
    show: onClose => (
      <PayReceivedSheet
        doc={{ ...doc, config: { ...doc.config, gamification: false } }}
        geminiApiKey=""
        pickerApiKey=""
        onRecordPay={no}
        onDeletePay={() => {}}
        onValidateReview={() => {}}
        onSavePayslip={() => {}}
        onClose={onClose}
      />
    ),
    start: field(/^Montant reçu/, '1950,25'),
  },
  {
    file: 'components/settings/TrustedPageSheet.tsx',
    name: 'Une page pour un proche',
    show: onClose => <TrustedPageSheet accounts={accounts} subscriptions={[]} onClose={onClose} />,
    start: () => {
      const note = () => screen.getByRole<HTMLTextAreaElement>('textbox');
      fireEvent.change(note(), { target: { value: 'Le classeur bleu' } });
      return () => expect(note().value).toBe('Le classeur bleu');
    },
  },
  {
    file: 'components/capture/CaptureReader.tsx',
    name: 'Lire une facture',
    show: onClose => (
      <CaptureReader
        title="Lire une facture"
        intro=""
        privacy=""
        accept="application/pdf"
        geminiApiKey="k"
        read={async () => 'lu'}
        onRead={no}
        onClose={onClose}
      />
    ),
    start: () => {
      fireEvent.change(screen.getByTestId('capture-file'), { target: { files: [pdf] } });
      return () => expect(screen.getByRole('button', { name: 'Autre fichier' })).toBeTruthy();
    },
  },
  {
    file: 'components/ask/AskPecule.tsx',
    name: 'Demander à Pécule',
    show: onClose => <AskPecule data={doc} geminiApiKey="k" onOpenSettings={() => {}} onClose={onClose} />,
    start: () => {
      const box = () => screen.getByRole<HTMLTextAreaElement>('textbox');
      fireEvent.change(box(), { target: { value: 'Combien ai-je ?' } });
      return () => expect(box().value).toBe('Combien ai-je ?');
    },
  },
  {
    file: 'components/StatementImport.tsx',
    name: 'Lire un relevé',
    show: onClose => (
      <StatementImport
        accounts={accounts}
        geminiApiKey="k"
        onClose={onClose}
        onImport={no}
        read={async () => ({
          accounts: [
            {
              name: 'Livret A',
              ignored: 0,
              movements: [{ date: '2026-11-02', label: 'VIREMENT', amount: 20, type: 'IN' as const }],
            },
          ],
        })}
      />
    ),
    start: async () => {
      fireEvent.change(screen.getByTestId('statement-file'), { target: { files: [pdf] } });
      await screen.findByRole('heading', { name: 'Relecture du relevé' });
      return () => expect(screen.getByRole('heading', { name: 'Relecture du relevé' })).toBeTruthy();
    },
  },
  {
    file: 'components/share/ShareTargetHost.tsx',
    name: 'Que voulez-vous importer ?',
    show: onDone => (
      <ShareTargetHost
        marker="1"
        ready
        data={{ doc, geminiApiKey: 'k', patchConfig: () => {}, setFiscalConfig: () => {} }}
        onImportStatement={no}
        onBalances={no}
        onBill={() => {}}
        onPayslip={() => {}}
        onOpenKeys={() => {}}
        onDone={onDone}
      />
    ),
    start: () => () => expect(screen.getByText('releve.pdf')).toBeTruthy(),
    alwaysStarted: true,
  },
];

const entryState = () => window.history.state as { pecModal?: boolean } | null;
const back = async () => {
  const served = new Promise<void>(r => window.addEventListener('popstate', () => r(), { once: true }));
  window.history.back();
  await served;
};
/**
 * La fenêtre remet son entrée 60 ms après la question (Modal). jsdom oublie un Retour encore en route quand
 * une entrée arrive : on la laisse donc arriver d'abord. Posé plus tard et plus long, ce délai finit après l'autre.
 */
const entryBack = () => new Promise(r => setTimeout(r, 80));
/** Un moyen absent de la feuille (pas de croix, pas d'« Annuler ») renvoie `false`. */
const WAYS: Record<string, (sheet: HTMLElement) => boolean | Promise<void>> = {
  croix: sheet => {
    const cross = within(sheet).queryByRole('button', { name: 'Fermer' });
    if (cross) fireEvent.click(cross);
    return !!cross;
  },
  '« Annuler »': sheet => {
    const cancel = within(sheet).queryByRole('button', { name: 'Annuler' });
    if (cancel) fireEvent.click(cancel);
    return !!cancel;
  },
  Échap: () => {
    fireEvent.keyDown(document, { key: 'Escape' });
    return true;
  },
  'geste Retour': back,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 4, 12) });
});
// Chaque fenêtre retire son entrée d'historique en se fermant : la servir avant le test suivant.
afterEach(async () => {
  cleanup();
  await vi.waitFor(() => expect(entryState()?.pecModal).toBeFalsy());
  vi.useRealTimers();
});

const open = async (s: Sheet) => {
  const onClose = vi.fn();
  render(s.show(onClose));
  return { onClose, sheet: await screen.findByRole('dialog', { name: s.name }) };
};
/** La question est la seule autre fenêtre : ses deux boutons disent ce qu'ils font. */
const question = async (s: Sheet) => {
  const asked = await waitFor(() =>
    must(
      screen.getAllByRole('dialog').find(d => d.getAttribute('aria-label') !== s.name),
      'question',
    ),
  );
  const [keep, leave] = within(asked).getAllByRole('button');
  return { keep: must(keep, 'rester'), leave: must(leave, 'quitter') };
};

describe.each(SHEETS)('$name', s => {
  const ways = Object.keys(WAYS);
  if (!s.alwaysStarted)
    it.each(ways)('vide, %s : la feuille se ferme, sans question', async way => {
      const { onClose, sheet } = await open(s);
      if ((await must(WAYS[way], way)(sheet)) === false) return;
      await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
      expect(screen.getAllByRole('dialog')).toHaveLength(1);
    });

  it.each(ways)('commencée, %s : la question d’abord, et non garde tout', async way => {
    const { onClose, sheet } = await open(s);
    const stillThere = await s.start();
    // Choix d'un fichier partagé : « Annuler » dit lui-même que le fichier sera effacé.
    if (s.alwaysStarted && way === '« Annuler »') return;
    if ((await must(WAYS[way], way)(sheet)) === false) return;
    const first = await question(s);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.click(first.keep);
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    stillThere();
    // L'entrée d'historique est revenue : le même geste repose la question, puis oui ferme (relecture : oui, par Retour, mène au choix du fichier).
    await entryBack();
    expect(entryState()?.pecModal).toBe(true);
    await must(WAYS[way], way)(sheet);
    fireEvent.click((await question(s)).leave);
    if (s.name === 'Lire un relevé' && way === 'geste Retour')
      expect(screen.getByRole('button', { name: /Choisir le relevé/ })).toBeTruthy();
    else expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('commencée, toucher à côté : rien ne se passe', async () => {
    const { onClose, sheet } = await open(s);
    const stillThere = await s.start();
    fireEvent.click(must(sheet.parentElement, 'voile'));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(onClose).not.toHaveBeenCalled();
    stillThere();
  });
});

describe('feuilles à étapes : le geste Retour mène à l’étape d’avant (ARB-09)', () => {
  const at = (name: string) =>
    must(
      SHEETS.find(s => s.name === name),
      name,
    );
  it.each([
    ["J'ai besoin d'argent", 'Voir où le prendre', /^Où prendre/, "J'ai besoin d'argent"],
    ["J'ai reçu ma paie", 'Voir la répartition', 'Que faire de votre paie', 'Votre paie'],
  ])('%s', async (name, next, second, first) => {
    const s = at(name);
    const { onClose } = await open(s);
    const stillThere = await s.start();
    fireEvent.click(screen.getByRole('button', { name: next }));
    expect(screen.getByRole('heading', { name: second })).toBeTruthy();
    await back();
    expect(await screen.findByRole('heading', { name: first })).toBeTruthy();
    stillThere();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    await vi.waitFor(() => expect(entryState()?.pecModal).toBe(true));
  });
});

describe('aucune feuille n’échappe à la règle', () => {
  /** Feuilles sans rien à perdre, avec la raison. */
  const SAFE: Record<string, string> = {
    'app/SyncStatus.tsx': 'à lire',
    'components/BottomNav.tsx': 'menu',
    'components/Dialog.tsx': 'un mot à saisir : le voile ne ferme pas une fois modifié',
    'components/MovedNotice.tsx': 'à lire',
    'components/SoloWelcome.tsx': 'à lire',
    'components/WhatsNew.tsx': 'à lire',
    'components/agenda/CalendarSheet.tsx': 'un choix, puis un bouton',
    'components/glossary/GlossarySheet.tsx': 'à lire',
    'components/journal/EntrySheet.tsx': 'à lire, et des boutons',
    'components/motivation/MilestonesSheet.tsx': 'à lire',
    'components/search/SearchSheet.tsx': 'une recherche se retape',
    'components/sync/ConflictDialog.tsx': 'une décision, sans saisie',
    'components/sync/LogoutDialog.tsx': 'une décision, sans saisie',
    'components/sync/MissingFileDialog.tsx': 'une décision, ne se ferme pas',
    'components/year/YearClosingSheet.tsx': 'la saisie est gardée et retrouvée à la réouverture',
    'components/year/YearInReviewSheet.tsx': 'à lire',
    'components/year/YearShareSheet.tsx': 'des choix, puis un bouton',
    'components/year/YearStory.tsx': 'à lire',
  };
  it('chaque fichier qui ouvre une fenêtre est dans la matrice, ou dit pourquoi non', () => {
    const src = 'src/';
    const withModal = readdirSync(src, { recursive: true })
      .map(f => String(f).split(sep).join('/'))
      .filter(f => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && /<Modal\b/.test(readFileSync(src + f, 'utf8')));
    expect(withModal.sort()).toEqual([...Object.keys(SAFE), ...SHEETS.map(s => s.file)].sort());
  });
});
