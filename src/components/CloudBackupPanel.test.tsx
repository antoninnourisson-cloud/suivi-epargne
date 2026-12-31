// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, configure } from '@testing-library/react';

// Machine lente (couverture, réveil de veille) : on laisse plus d'une seconde aux attentes.
configure({ asyncUtilTimeout: 5000 });
import { emptyData } from '../lib/schema';
import { generateRecoveryCode as realGenerate, CloudBackupError } from '../lib/cloudBackupCrypto';

const svc = vi.hoisted(() => {
  const s = {
    isCloudBackupAvailable: vi.fn(() => true),
    getDeviceEnrollment: vi.fn(async () => null as { enabledAt: string; codeCheckedAt?: string } | null),
    verifyRecoveryCode: vi.fn(async (_code: string) => true),
    tryBackup: vi.fn(async (_code: string, _data: unknown) => ({ date: '2026-12-20', accounts: 6, same: true })),
    listServerBackups: vi.fn(async () => [] as string[]),
    readStatus: vi.fn(() => ({})),
    enableWithNewCode: vi.fn(async (_code: string) => undefined),
    enableWithExistingCode: vi.fn(async (_code: string) => undefined),
    uploadNow: vi.fn(async (_data: unknown) => undefined),
    decryptServerBackup: vi.fn(async (_date: string, _code: string) => ''),
    disableAndScheduleDeletion: vi.fn(async () => ({
      copies: 3,
      purgeAt: '2026-10-27T10:00:00.000Z' as string | null,
    })),
    cancelServerDeletion: vi.fn(async () => true),
    deletion: null as { requestedAt: string; purgeAt: string } | null,
    getServerBackups: vi.fn(async () => ({
      dates: [] as string[],
      deletion: null as { requestedAt: string; purgeAt: string } | null,
    })),
  };
  s.getServerBackups.mockImplementation(async () => ({ dates: await s.listServerBackups(), deletion: s.deletion }));
  return s;
});

vi.mock('../services/cloudBackup', async () => {
  const crypto = await import('../lib/cloudBackupCrypto');
  const real = await vi.importActual<typeof import('../services/cloudBackup')>('../services/cloudBackup');
  return {
    ...svc,
    generateRecoveryCode: crypto.generateRecoveryCode,
    failureCode: real.failureCode,
    FAILURE_MESSAGES: real.FAILURE_MESSAGES,
  };
});

import { CloudBackupPanel } from './SettingsPanels';
import { ToastContext } from './Toast';
import { SET_ASIDE_FAILED_MESSAGE } from '../lib/restoreMessages';
import { NetworkError } from '../lib/networkError';
import { KeyUnreadableError } from '../lib/keyStore';

const data = {
  ...emptyData(),
  accounts: [{ id: 'a1', name: 'Livret A', totalAmount: 10, ownedAmount: 10, parentalCapital: 0 }],
} as never;

type ImportImpl = (f: File, opts?: { requireSetAside?: boolean }) => Promise<{ ok: boolean; undoId?: string }>;
const setup = (importImpl: ImportImpl = async () => ({ ok: true }), undo?: (id: string) => Promise<boolean>) => {
  const onImport = vi.fn(importImpl);
  const confirm = vi.fn((_t: string, _m: string, ok: () => void | Promise<void>) => {
    void ok();
  });
  const toast = vi.fn();
  render(
    <ToastContext.Provider value={toast}>
      <CloudBackupPanel getData={() => data} onImport={onImport} undo={undo} confirm={confirm} />
    </ToastContext.Provider>,
  );
  return { onImport, confirm, toast };
};

beforeEach(() => {
  vi.clearAllMocks();
  svc.isCloudBackupAvailable.mockReturnValue(true);
  svc.getDeviceEnrollment.mockResolvedValue(null);
  svc.listServerBackups.mockResolvedValue([]);
  svc.deletion = null;
});
afterEach(cleanup);

describe('Sauvegarde de secours chiffrée (Réglages)', () => {
  it("ne s'affiche pas sans serveur ni session", () => {
    svc.isCloudBackupAvailable.mockReturnValue(false);
    setup();
    expect(screen.queryByText(/Sauvegarde de secours chiffrée/)).toBeNull();
  });

  /** Remplit les deux groupes demandés avec ceux du code (ou les valeurs données). */
  const fillGroups = (code: string, values?: [string, string]) => {
    const fields = screen.getAllByLabelText(/^Groupe n° \d$/) as HTMLInputElement[];
    expect(fields).toHaveLength(2);
    fields.forEach((field, i) => {
      const n = Number(/\d/.exec(field.labels![0].textContent!)![0]);
      fireEvent.change(field, { target: { value: values ? values[i] : code.split('-')[n - 1].toLowerCase() } });
    });
  };

  it('activation : montre le code, fait recopier deux groupes, puis active et envoie', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Activer/ }));
    const code = screen.getByTestId('recovery-code').textContent!;
    expect(code).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/);
    expect(screen.getByRole('button', { name: /Télécharger \(fichier texte\)/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Je l'ai mis en lieu sûr/ }));
    // Le code n'est plus à l'écran pendant la vérification ; rien n'est encore activé.
    expect(screen.queryByTestId('recovery-code')).toBeNull();
    expect(svc.enableWithNewCode).not.toHaveBeenCalled();
    fillGroups(code);
    fireEvent.click(screen.getByRole('button', { name: /Vérifier et activer/ }));
    await waitFor(() => expect(svc.uploadNow).toHaveBeenCalledWith(data));
    expect(svc.enableWithNewCode).toHaveBeenCalledWith(code);
    await waitFor(() => expect(screen.queryByRole('button', { name: /Vérifier et activer/ })).toBeNull());
  });

  it('activation : groupes mal recopiés = rien d’activé, message ; « Revoir le code » le réaffiche', async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Activer/ }));
    const code = screen.getByTestId('recovery-code').textContent!;
    fireEvent.click(screen.getByRole('button', { name: /Je l'ai mis en lieu sûr/ }));
    fillGroups(code, ['ZZZZ', 'ZZZZ']);
    fireEvent.click(screen.getByRole('button', { name: /Vérifier et activer/ }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/Ce n'est pas ce qui était affiché/);
    expect(svc.enableWithNewCode).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Revoir le code' }));
    expect(screen.getByTestId('recovery-code').textContent).toBe(code);
  });

  it('activation : le code peut être téléchargé en fichier texte', async () => {
    const createObjectURL = vi.fn((_b: Blob) => 'blob:code');
    const revokeObjectURL = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL, revokeObjectURL }));
    let attached = false;
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      attached = this.isConnected;
    });
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Activer/ }));
    const code = screen.getByTestId('recovery-code').textContent!;
    fireEvent.click(screen.getByRole('button', { name: /Télécharger \(fichier texte\)/ }));
    expect(click).toHaveBeenCalled();
    // Lien attaché à la page au moment du clic, puis retiré ; adresse gardée un moment.
    expect(attached).toBe(true);
    expect(document.querySelector('a[download]')).toBeNull();
    expect(revokeObjectURL).not.toHaveBeenCalled();
    expect(await createObjectURL.mock.calls[0][0].text()).toContain(code);
    click.mockRestore();
    vi.unstubAllGlobals();
  });

  it("annuler l'activation n'enregistre rien", async () => {
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Activer/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.queryByTestId('recovery-code')).toBeNull();
    expect(svc.enableWithNewCode).not.toHaveBeenCalled();
  });

  it('restauration : mauvais code = message clair, rien de remplacé', async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07', '2026-09-30']);
    svc.decryptServerBackup.mockRejectedValue(new CloudBackupError('WRONG_CODE'));
    const { onImport, confirm } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: realGenerate().code } });
    fireEvent.click(screen.getByRole('button', { name: /Déchiffrer et restaurer/ }));
    expect(await screen.findByText(/ne correspond pas à cette copie/)).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    expect(onImport).not.toHaveBeenCalled();
  });

  it("restauration : demande confirmation puis passe par l'import de fichier", async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07', '2026-09-30']);
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    const json = JSON.stringify(data);
    svc.decryptServerBackup.mockResolvedValue(json);
    const { onImport, confirm } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    fireEvent.change(screen.getByLabelText('Copie à restaurer'), { target: { value: '2026-09-30' } });
    const code = realGenerate().code;
    fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: /Déchiffrer et restaurer/ }));
    await waitFor(() => expect(onImport).toHaveBeenCalled());
    expect(svc.decryptServerBackup).toHaveBeenCalledWith('2026-09-30', code);
    expect(confirm.mock.calls[0][0]).toMatch(/Remplacer vos données par la copie du 30 septembre 2026/);
    const file = onImport.mock.calls[0][0];
    expect(await file.text()).toBe(json);
    // Les données actuelles doivent être mises de côté d'abord (c'est promis dans la confirmation).
    expect(onImport.mock.calls[0][1]).toEqual({ requireSetAside: true });
  });

  it('restauration : si les données actuelles ne peuvent pas être mises de côté, rien n’est remplacé et on le dit', async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07']);
    svc.decryptServerBackup.mockResolvedValue(JSON.stringify(data));
    const { onImport, toast } = setup(async () => {
      throw new Error('SET_ASIDE_FAILED');
    });
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: realGenerate().code } });
    fireEvent.click(screen.getByRole('button', { name: /Déchiffrer et restaurer/ }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    expect(onImport).toHaveBeenCalledTimes(1);
    expect(toast.mock.calls[0][0]).toEqual({
      message: SET_ASIDE_FAILED_MESSAGE,
      kind: 'error',
    });
  });

  it('restauration : une copie déchiffrée mais invalide est refusée avant confirmation', async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07']);
    svc.decryptServerBackup.mockResolvedValue(JSON.stringify({ accounts: 'pas une liste' }));
    const { onImport, confirm } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: realGenerate().code } });
    fireEvent.click(screen.getByRole('button', { name: /Déchiffrer et restaurer/ }));
    expect(await screen.findByText(/rien n'a été remplacé/)).toBeTruthy();
    expect(confirm).not.toHaveBeenCalled();
    expect(onImport).not.toHaveBeenCalled();
  });

  it('restauration réussie : « Annuler » remet les données mises de côté juste avant', async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07']);
    svc.decryptServerBackup.mockResolvedValue(JSON.stringify(data));
    const undo = vi.fn(async (_id: string) => true);
    const { toast } = setup(async () => ({ ok: true, undoId: 'avant-restauration' }), undo);
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: realGenerate().code } });
    fireEvent.click(screen.getByRole('button', { name: /Déchiffrer et restaurer/ }));
    await waitFor(() => expect(toast).toHaveBeenCalled());
    const shown = toast.mock.calls[0][0] as { message: string; action?: { label: string; onClick: () => void } };
    expect(shown.message).toBe('Copie de secours du 7 octobre 2026 restaurée');
    expect(shown.action?.label).toBe('Annuler');
    shown.action!.onClick();
    expect(undo).toHaveBeenCalledWith('avant-restauration');
    await waitFor(() => expect(toast).toHaveBeenLastCalledWith({ message: 'Restauration annulée', kind: 'success' }));
  });

  it('désactivation : confirmation qui annonce le délai de 7 jours, puis effacement programmé', async () => {
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    const { confirm, toast } = setup();
    fireEvent.click(await screen.findByRole('button', { name: /Désactiver/ }));
    expect(confirm.mock.calls[0][0]).toMatch(/Désactiver la sauvegarde de secours/);
    expect(confirm.mock.calls[0][1]).toMatch(/effacées dans 7 jours/);
    await waitFor(() => expect(svc.disableAndScheduleDeletion).toHaveBeenCalled());
    await waitFor(() =>
      expect((toast.mock.calls[0][0] as { message: string }).message).toMatch(/3 copies effacées d.ici le/),
    );
  });

  it('effacement programmé : affiché, avec « Annuler l’effacement »', async () => {
    svc.listServerBackups.mockResolvedValue(['2026-10-07']);
    svc.deletion = { requestedAt: '2026-10-20T10:00:00.000Z', purgeAt: '2026-10-27T10:00:00.000Z' };
    const { toast } = setup();
    expect(await screen.findByText('Effacement des copies programmé')).toBeTruthy();
    svc.deletion = null;
    fireEvent.click(screen.getByRole('button', { name: /Annuler l'effacement/ }));
    await waitFor(() => expect(svc.cancelServerDeletion).toHaveBeenCalled());
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith({ message: 'Effacement des copies de secours annulé', kind: 'success' }),
    );
    await waitFor(() => expect(screen.queryByText('Effacement des copies programmé')).toBeNull());
  });

  it('effacement programmé : annoncé dans le résumé de la carte, visible carte fermée', async () => {
    const { SettingsCard } = await import('./settings/SettingsCard');
    const { Cloud } = await import('lucide-react');
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    svc.deletion = { requestedAt: '2026-10-20T10:00:00.000Z', purgeAt: '2026-10-27T10:00:00.000Z' };
    render(
      <SettingsCard id="data" title="Données" icon={Cloud} open={false} onToggle={() => undefined}>
        <CloudBackupPanel getData={() => data} onImport={vi.fn()} confirm={vi.fn()} />
      </SettingsCard>,
    );
    expect(await screen.findByText('Effacement des copies prévu le 27 octobre')).toBeTruthy();
  });

  it('clé de cet appareil illisible : le panneau le dit et ne propose pas de tout réactiver', async () => {
    svc.getDeviceEnrollment.mockRejectedValueOnce(new KeyUnreadableError());
    setup();
    expect(await screen.findByText(/La clé gardée sur cet appareil n'a pas pu être lue/)).toBeTruthy();
    expect(screen.queryByRole('button', { name: /Activer/ })).toBeNull();
    // La base répond de nouveau : « Réessayer » retrouve la sauvegarde telle qu'elle était.
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByRole('button', { name: /Envoyer maintenant/ })).toBeTruthy();
  });

  it('envoyer maintenant : une erreur reste discrète (message dans le panneau)', async () => {
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    svc.uploadNow.mockRejectedValueOnce(new NetworkError('Failed to fetch')); // échec réseau (posé à la source)
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Envoyer maintenant/ }));
    expect(await screen.findByRole('alert')).toHaveProperty('textContent', 'Serveur injoignable (hors ligne ?).');
  });

  it('vérification annuelle : rappelée après un an, code retapé juste = noté, faux = message clair', async () => {
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2024-09-01T00:00:00Z' });
    const { toast } = setup();
    expect(await screen.findByText(/n'a pas été retapé depuis un an/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Essayer la sauvegarde/ }));
    const field = screen.getByLabelText('Code de secours');
    const check = screen.getByRole('button', { name: 'Essayer avec ce code' });
    expect(check).toHaveProperty('disabled', true);

    svc.verifyRecoveryCode.mockResolvedValueOnce(false);
    fireEvent.change(field, { target: { value: realGenerate().code } });
    fireEvent.click(check);
    expect(await screen.findByText(/ne correspond pas à la sauvegarde de cet appareil/)).toBeTruthy();
    expect(toast).not.toHaveBeenCalled();

    const code = realGenerate().code;
    svc.getDeviceEnrollment.mockResolvedValue({
      enabledAt: '2024-09-01T00:00:00Z',
      codeCheckedAt: new Date().toISOString(),
    });
    fireEvent.change(field, { target: { value: code } });
    fireEvent.click(screen.getByRole('button', { name: 'Essayer avec ce code' }));
    await waitFor(() =>
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({
          kind: 'success',
          message: expect.stringMatching(
            /Code de secours vérifié, et la copie du 20 décembre 2026 s'ouvre : 6 comptes, identique à vos données/,
          ),
        }),
      ),
    );
    expect(svc.verifyRecoveryCode).toHaveBeenLastCalledWith(code);
    // Relu après la vérification : le rappel laisse place à la date du contrôle.
    expect(await screen.findByText(/Code de secours vérifié le/)).toBeTruthy();
    expect(screen.queryByText(/n'a pas été retapé depuis un an/)).toBeNull();
  });

  it('bon code, mais copie abîmée ou absente : dit franchement', async () => {
    svc.getDeviceEnrollment.mockResolvedValue({ enabledAt: '2026-09-01T00:00:00Z' });
    const { toast } = setup();
    const attempt = async (code: 'CORRUPTED' | 'NO_BACKUP') => {
      svc.tryBackup.mockRejectedValueOnce(
        code === 'CORRUPTED' ? new CloudBackupError('CORRUPTED') : new NetworkError('hors ligne'),
      );
      fireEvent.click(await screen.findByRole('button', { name: /Essayer la sauvegarde/ }));
      fireEvent.change(screen.getByLabelText('Code de secours'), { target: { value: realGenerate().code } });
      fireEvent.click(screen.getByRole('button', { name: 'Essayer avec ce code' }));
    };
    await attempt('CORRUPTED');
    await waitFor(() =>
      expect(toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: 'error',
          message: expect.stringMatching(/la copie ne s'ouvre pas : Copie abîmée/),
        }),
      ),
    );
    await attempt('NO_BACKUP');
    await waitFor(() =>
      expect(toast).toHaveBeenLastCalledWith(
        expect.objectContaining({
          kind: 'success',
          message: expect.stringMatching(/Copie pas essayée : Serveur injoignable/),
        }),
      ),
    );
  });

  it('dernier essai et contrôle mensuel : dits sur les lignes du code et des copies', async () => {
    svc.getDeviceEnrollment.mockResolvedValue({
      enabledAt: '2026-09-01T00:00:00Z',
      codeCheckedAt: new Date().toISOString(),
    });
    svc.listServerBackups.mockResolvedValue(['2026-12-20', '2026-12-13']);
    svc.readStatus.mockReturnValue({ openedAt: new Date().toISOString(), intactAt: '2026-12-22T12:00:00Z' });
    setup();
    expect(await screen.findByText(/Dernier essai réussi le/)).toBeTruthy();
    expect(
      await screen.findByText(
        /2 copies sur le serveur, la dernière du 20 décembre 2026. Contrôlée le 22 décembre : intacte./,
      ),
    ).toBeTruthy();
    svc.readStatus.mockReturnValue({});
  });
});

describe('copies du serveur illisibles (AUDIT-BUG-04)', () => {
  it("panne : dite, « Restaurer » et « J'ai déjà un code » restent ; « Restaurer » relit la liste", async () => {
    svc.getServerBackups.mockRejectedValueOnce(new NetworkError('Failed to fetch'));
    svc.listServerBackups.mockResolvedValue(['2026-10-12']);
    setup();
    expect(await screen.findByText(/n'ont pas pu être lues : Serveur injoignable/)).toBeTruthy();
    expect(screen.queryByText(/Aucune copie sur le serveur/)).toBeNull();
    expect(screen.getByRole('button', { name: /J'ai déjà un code de secours/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Restaurer/ }));
    expect(await screen.findByLabelText('Copie à restaurer')).toBeTruthy();
    expect(screen.getByRole<HTMLSelectElement>('combobox').value).toBe('2026-10-12');
  });

  it('« Réessayer » : la liste revient', async () => {
    svc.getServerBackups.mockRejectedValueOnce(new NetworkError('Failed to fetch'));
    svc.listServerBackups.mockResolvedValue(['2026-10-12']);
    setup();
    fireEvent.click(await screen.findByRole('button', { name: 'Réessayer' }));
    expect(await screen.findByText(/1 copie sur le serveur, la dernière du 12 octobre 2026/)).toBeTruthy();
  });

  it("toujours injoignable : « Restaurer » n'ouvre rien, le message reste", async () => {
    svc.getServerBackups
      .mockRejectedValueOnce(new NetworkError('Failed to fetch'))
      .mockRejectedValueOnce(new NetworkError('Failed to fetch'));
    setup();
    fireEvent.click(await screen.findByRole('button', { name: /Restaurer/ }));
    expect(await screen.findByText(/n'ont pas pu être lues/)).toBeTruthy();
    expect(screen.queryByLabelText('Copie à restaurer')).toBeNull();
  });
});
