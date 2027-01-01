// @vitest-environment jsdom
// Paramètres › Verrou de l'appareil : délai avant verrouillage, proposé seulement quand un
// verrou est actif, 5 minutes par défaut, enregistré sur cet appareil. Code tapé deux fois (AUDIT-UX-19),
// empreinte jamais dite « non disponible » avant la réponse de l'appareil (AUDIT-UX-20).
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LockSection } from './LockSection';
import { getLockDelayMs, isPinEnabled, verifyPin } from '../../services/appLockService';

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('LockSection : délai avant verrouillage', () => {
  it('sans verrou : pas de délai à choisir', () => {
    render(<LockSection />);
    expect(screen.queryByLabelText('Verrouiller')).toBeNull();
  });

  it('code PIN actif : « Après 5 minutes » par défaut, le choix est gardé sur l’appareil', () => {
    localStorage.setItem('app_lock_pin_hash', 'x');
    localStorage.setItem('app_lock_pin_salt', 'y');
    render(<LockSection />);
    const select = screen.getByLabelText<HTMLSelectElement>('Verrouiller');
    expect(select.selectedOptions[0].textContent).toBe('Après 5 minutes');
    expect(Array.from(select.options).map(o => o.textContent)).toEqual([
      'Immédiatement',
      'Après 1 minute',
      'Après 5 minutes',
      'Après 15 minutes',
    ]);
    fireEvent.change(select, { target: { value: '0' } });
    expect(getLockDelayMs()).toBe(0);
    expect(select.selectedOptions[0].textContent).toBe('Immédiatement');
  });
});

const pinSwitch = () => screen.getByRole('switch', { name: 'Code PIN' });
const type = (digits: string) => {
  for (const d of digits) fireEvent.click(screen.getByRole('button', { name: d }));
  fireEvent.click(screen.getByRole('button', { name: 'OK' }));
};

describe('LockSection : choisir un code', () => {
  it('deux codes différents : refusé, rien n’est enregistré ; deux fois le même : activé', async () => {
    render(<LockSection />);
    fireEvent.click(pinSwitch());
    expect(document.activeElement?.textContent).toBe('Choisissez un code de 6 à 8 chiffres');
    type('246813');
    expect(document.activeElement?.textContent).toBe('Retapez le même code');
    type('246831');
    expect(screen.getByText(/Les deux codes sont différents/)).toBeTruthy();
    expect(isPinEnabled()).toBe(false);

    type('246813');
    type('246813');
    await waitFor(() => expect(isPinEnabled()).toBe(true));
    await waitFor(() => expect(screen.queryByRole('button', { name: 'OK' })).toBeNull());
    expect(await verifyPin('246813')).toBe(true);
    expect(pinSwitch().getAttribute('aria-checked')).toBe('true');
    expect(document.activeElement).toBe(pinSwitch());
  });

  it('« Afficher le code » le montre, et le cache de nouveau ; « Annuler » n’enregistre rien', () => {
    render(<LockSection />);
    fireEvent.click(pinSwitch());
    for (const d of '2468') fireEvent.click(screen.getByRole('button', { name: d }));
    expect(screen.queryByText('2468')).toBeNull();
    const eye = screen.getByRole('button', { name: 'Afficher le code' });
    fireEvent.click(eye);
    expect(screen.getByText('2468')).toBeTruthy();
    fireEvent.click(eye);
    expect(screen.queryByText('2468')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(isPinEnabled()).toBe(false);
    expect(pinSwitch().getAttribute('aria-checked')).toBe('false');
  });
});

describe('LockSection : empreinte', () => {
  const slowDevice = () => {
    let answer: (available: boolean) => void = () => undefined;
    const pending = new Promise<boolean>(resolve => (answer = resolve));
    vi.stubGlobal('PublicKeyCredential', { isUserVerifyingPlatformAuthenticatorAvailable: () => pending });
    return (available: boolean) =>
      act(async () => {
        answer(available);
        await pending;
      });
  };
  const biometric = () => screen.queryByRole<HTMLButtonElement>('switch', { name: 'Verrou biométrique' });

  it('appareil lent : la place est gardée, rien n’est affirmé ; puis l’interrupteur s’active', async () => {
    const answer = slowDevice();
    render(<LockSection />);
    expect(screen.queryByText(/non disponible/)).toBeNull();
    expect(biometric()?.disabled).toBe(true);
    await answer(true);
    expect(biometric()?.disabled).toBe(false);
    expect(screen.queryByText(/non disponible/)).toBeNull();
  });

  it('appareil sans empreinte : le message n’arrive qu’après sa réponse', async () => {
    const answer = slowDevice();
    render(<LockSection />);
    expect(screen.queryByText(/non disponible/)).toBeNull();
    await answer(false);
    expect(screen.getByText(/non disponible/)).toBeTruthy();
    expect(biometric()).toBeNull();
  });
});
