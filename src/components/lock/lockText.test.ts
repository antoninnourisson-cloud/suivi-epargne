import { describe, it, expect } from 'vitest';
import { digitsStatus, forgetFailureMessage, formatWhen, waitMessage, wrongPinMessage } from './lockText';

describe('phrases de l’écran de verrouillage', () => {
  it('nombre de chiffres saisis : aucun, un, plusieurs', () => {
    expect(digitsStatus(0)).toBe('Aucun chiffre saisi.');
    expect(digitsStatus(1)).toBe('1 chiffre saisi.');
    expect(digitsStatus(8)).toBe('8 chiffres saisis.');
  });

  it('délai anti-essais au singulier et au pluriel', () => {
    expect(waitMessage(1)).toBe('Patientez encore 1 seconde avant de réessayer.');
    expect(waitMessage(30)).toBe('Patientez encore 30 secondes avant de réessayer.');
  });

  it('code faux, avec ou sans délai', () => {
    expect(wrongPinMessage(0)).toBe('Code incorrect. Réessayez.');
    expect(wrongPinMessage(1)).toBe('Code incorrect. Réessayez dans 1 seconde.');
    expect(wrongPinMessage(5)).toBe('Code incorrect. Réessayez dans 5 secondes.');
  });

  it('échec du retrait : chaque raison a sa phrase, le verrou reste', () => {
    expect(forgetFailureMessage(new Error('NOT_READY'))).toContain('pas encore possible');
    expect(forgetFailureMessage(new Error('ALERT_NOT_SENT'))).toContain("n'ont pas pu être prévenus");
    expect(forgetFailureMessage(new Error('autre'))).toContain("n'a pas pu être fermée");
    expect(forgetFailureMessage('NOT_READY')).toContain("n'a pas pu être fermée");
    expect(forgetFailureMessage(undefined)).toContain('le verrou reste en place');
  });

  it('date de la demande avec le jour de la semaine', () => {
    expect(formatWhen(new Date(2026, 9, 20, 14, 5))).toBe('mardi 20 octobre à 14:05');
  });
});
