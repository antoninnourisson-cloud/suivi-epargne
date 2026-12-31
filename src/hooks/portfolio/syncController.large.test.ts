// Un très gros fichier dans un navigateur qui chiffre ses copies. Seul dans son fichier de test : pendant ce
// long test, un minuteur d'une app ouverte par un autre trouvait IndexedDB, gardait une clé, et les copies de
// tous les tests suivants devenaient chiffrées là où ils les lisent en clair.
import { describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';

vi.mock('../../services/googleDriveService', async () =>
  (await import('../../test/fakeDriveService')).fakeDriveModule(),
);

import { BACKUP_KEY, OFFLINE_KEY } from './keys';
import { drive } from '../../test/fakeDriveService';
import { MAIN, docWith, freshDevice, marksOf, openApp, putFile, storage } from '../../test/syncApp';

freshDevice();

describe('très gros fichier', () => {
  it("25 000 mouvements, hors ligne : la saisie survit à la fermeture de l'app", async () => {
    vi.stubGlobal('indexedDB', new IDBFactory());
    storage.quota = 5_000_000; // ce qu'un navigateur accorde
    const movements = Array.from({ length: 25_000 }, (_, i) => ({
      id: `m${i}`,
      date: `2020-${String((i % 12) + 1).padStart(2, '0')}-15`,
      amount: 1,
      type: 'IN',
      label: 'Virement mensuel vers le livret',
    }));
    const base = docWith('départ');
    putFile(MAIN, {
      ...base,
      accounts: base.accounts.map(a => ({ ...a, totalAmount: 25_100, ownedAmount: 25_100, movements })),
    });
    const wait = async (ready: () => boolean) => {
      await vi.waitFor(
        () => {
          if (!ready()) throw new Error('pas encore');
        },
        { timeout: 20_000 },
      );
    };
    const first = openApp();
    await first.load();
    expect(first.shown.accounts[0].movements).toHaveLength(25_000);
    await wait(() => storage.items.has(OFFLINE_KEY));
    drive.fault = 'network';
    first.edit('dépôt 200');
    first.controller.secureEdits();
    await wait(() => storage.items.has(BACKUP_KEY));
    expect(first.status.unprotected).toBe(false);
    const app = openApp();
    await app.controller.loading.loadDriveData({ startOffline: true });
    await wait(() => app.state.localBackup !== null || marksOf(app.shown).includes('dépôt 200'));
    expect(app.shown.accounts[0].movements).toHaveLength(25_000);
  }, 60_000);
});
