import { describe, it, expect } from 'vitest';
import { CloudBackupError } from '../../../lib/cloudBackupCrypto';
import { FAILURE_MESSAGES } from '../../../services/cloudBackup';
import {
  cloudSummary,
  codeCheckLabel,
  dateTimeLabel,
  disabledMessage,
  failedTrialToast,
  lastFailure,
  openedTrialMessage,
  pickRestoreDate,
  serverCopiesLine,
} from './cloudBackupText';

const at = (day: number) => new Date(2026, 9, day, 14, 5).toISOString();

describe('résumé de la carte', () => {
  it('rien si la fonction est absente ou pas encore lue', () => {
    expect(cloudSummary(false, { purgeAt: at(9) }, {})).toBeNull();
    expect(cloudSummary(true, null, undefined)).toBeNull();
  });

  it('activée ou non', () => {
    expect(cloudSummary(true, null, {})).toBe('Secours chiffré activé');
    expect(cloudSummary(true, null, null)).toBe('Secours chiffré désactivé');
  });

  it('un effacement programmé passe avant tout', () => {
    expect(cloudSummary(true, { purgeAt: at(9) }, undefined)).toBe('Effacement des copies prévu le 9 octobre');
  });
});

describe('copie à restaurer', () => {
  it('garde la date choisie si elle existe, sinon la première', () => {
    expect(pickRestoreDate(['b', 'a'], 'a')).toBe('a');
    expect(pickRestoreDate(['b', 'a'], 'z')).toBe('b');
  });

  it('vide sans liste ou sans copie', () => {
    expect(pickRestoreDate(null, 'a')).toBe('');
    expect(pickRestoreDate([], 'a')).toBe('');
  });
});

describe('état des envois et du code', () => {
  it('signale un échec sans envoi, ou plus récent que le dernier envoi', () => {
    const failed = { lastError: 'OFFLINE', lastErrorAt: at(5) };
    const expected = { at: at(5), message: FAILURE_MESSAGES.OFFLINE };
    expect(lastFailure(failed)).toEqual(expected);
    expect(lastFailure({ ...failed, lastUploadAt: at(4) })).toEqual(expected);
  });

  it('tait un échec ancien ou incomplet', () => {
    expect(lastFailure({})).toBeNull();
    expect(lastFailure({ lastError: 'OFFLINE' })).toBeNull();
    expect(lastFailure({ lastError: 'OFFLINE', lastErrorAt: at(5), lastUploadAt: at(5) })).toBeNull();
    expect(lastFailure({ lastError: 'OFFLINE', lastErrorAt: at(5), lastUploadAt: at(6) })).toBeNull();
  });

  it('garde le texte d’un code d’échec inconnu', () => {
    expect(lastFailure({ lastError: 'INCONNU', lastErrorAt: at(5) })?.message).toBe('INCONNU');
  });

  it('essai réussi seulement s’il date au moins de la dernière vérification', () => {
    expect(codeCheckLabel(undefined, at(5))).toBe('Code de secours vérifié');
    expect(codeCheckLabel(at(4), at(5))).toBe('Code de secours vérifié');
    expect(codeCheckLabel(at(5), at(5))).toBe('Dernier essai réussi');
  });
});

describe('copies du serveur', () => {
  it('aucune copie', () => {
    expect(serverCopiesLine([], true, at(5))).toBe('Aucune copie sur le serveur.');
  });

  it('compte, dernière date, et contrôle seulement si activée ici', () => {
    expect(serverCopiesLine(['2026-10-04'], false, at(5))).toBe(
      '1 copie sur le serveur, la dernière du 4 octobre 2026.',
    );
    expect(serverCopiesLine(['2026-10-04', '2026-09-01'], true, at(5))).toBe(
      '2 copies sur le serveur, la dernière du 4 octobre 2026. Contrôlée le 5 octobre : intacte.',
    );
  });

  it('message de désactivation, avec ou sans effacement à venir', () => {
    expect(disabledMessage(0, null)).toBe('Sauvegarde de secours désactivée');
    expect(disabledMessage(1, at(9))).toContain(`1 copie effacée d'ici le ${dateTimeLabel(at(9))}`);
    expect(disabledMessage(3, at(9))).toContain('3 copies effacées');
    expect(dateTimeLabel(at(9))).toBe('9 octobre 2026 à 14:05');
  });
});

describe('essai de la sauvegarde', () => {
  it('serveur en panne : le code est bon, la copie pas essayée', () => {
    const toast = failedTrialToast(new Error('inattendue'));
    expect(toast.kind).toBe('success');
    expect(toast.message).toContain(`Copie pas essayée : ${FAILURE_MESSAGES.SERVER}`);
  });

  it('copie abîmée : erreur, et il faut en envoyer une nouvelle', () => {
    const toast = failedTrialToast(new CloudBackupError('CORRUPTED'));
    expect(toast.kind).toBe('error');
    expect(toast.message).toContain("la copie ne s'ouvre pas");
    expect(toast.message).toContain('Envoyez-en une nouvelle.');
  });

  it('copie ouverte : nombre de comptes et comparaison', () => {
    expect(openedTrialMessage({ date: '2026-10-04', accounts: 1, same: true })).toBe(
      "Code de secours vérifié, et la copie du 4 octobre 2026 s'ouvre : 1 compte, identique à vos données. Prochain rappel dans un an.",
    );
    expect(openedTrialMessage({ date: '2026-10-04', accounts: 3, same: false })).toContain('3 comptes. Prochain');
  });
});
