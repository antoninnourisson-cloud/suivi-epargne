import { describe, it, expect } from 'vitest';
import { driveSummary } from './driveBackupsText';
import { deviceName, notifiedSummary, reminderCheckLine } from './serverPanelText';

const at = (month: number, day: number) => new Date(2026, month, day, 14, 5).toISOString();
const copy = (createdTime: string) => ({ id: createdTime, name: 'copie', createdTime, month: createdTime.slice(0, 7) });

describe('résumé des copies mensuelles', () => {
  it('rien tant que la liste n’est pas lue ou illisible', () => {
    expect(driveSummary({ state: 'loading' })).toBeNull();
    expect(driveSummary({ state: 'failed', error: new Error('réseau') })).toBeNull();
  });

  it('liste vide : pas encore de copie', () => {
    expect(driveSummary({ state: 'ready', value: [] })).toBe('Pas encore de copie Drive');
  });

  it('donne la plus récente, quel que soit l’ordre', () => {
    const value = [copy(at(8, 3)), copy(at(9, 4)), copy(at(7, 2))];
    expect(driveSummary({ state: 'ready', value })).toBe('Dernière copie Drive : 4 oct.');
  });
});

describe('textes du panneau serveur', () => {
  it('nomme l’appareil d’après son service, sinon garde l’adresse', () => {
    expect(deviceName('web.push.apple.com')).toBe('iPhone / Mac');
    expect(deviceName('fcm.googleapis.com')).toBe('Android / Chrome');
    expect(deviceName('updates.push.services.mozilla.com')).toBe('Firefox');
    expect(deviceName('wns2.notify.windows.com')).toBe('Windows');
    expect(deviceName('exemple.test')).toBe('exemple.test');
  });

  it('accorde le nombre d’appareils', () => {
    expect(notifiedSummary(0)).toBe('0 appareil notifié');
    expect(notifiedSummary(1)).toBe('1 appareil notifié');
    expect(notifiedSummary(2)).toBe('2 appareils notifiés');
  });

  it('dernière vérification : jamais, réussie, inconnue, en échec', () => {
    expect(reminderCheckLine({ lastRunAt: null, ok: null })).toBe("Les rappels n'ont pas encore tourné.");
    const line = 'Dernière vérification des rappels : 04/10/2026 à 14:05';
    expect(reminderCheckLine({ lastRunAt: at(9, 4), ok: true })).toBe(line);
    expect(reminderCheckLine({ lastRunAt: at(9, 4), ok: null })).toBe(line);
    expect(reminderCheckLine({ lastRunAt: at(9, 4), ok: false })).toBe(`${line} (en échec)`);
  });
});
