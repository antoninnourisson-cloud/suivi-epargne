// @vitest-environment jsdom
// Suppression annulable : le toast « Annuler » dure 10 s à la souris ou au doigt, 30 s au
// clavier (le bouton est à plusieurs tabulations), et « Annuler » remet l'élément à sa place.
import { describe, it, expect, vi, afterEach } from 'vitest';
import React, { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import {
  ToastContainer,
  ToastContext,
  pushToast,
  toastDurationMs,
  useUndoableRemove,
  UNDO_TOAST_KEYBOARD_MS,
  UNDO_TOAST_MS,
  type ToastItem,
} from './Toast';

afterEach(cleanup);

type Item = { id: string; name: string };

const List: React.FC = () => {
  const [items, setItems] = useState<Item[]>([
    { id: 'a', name: 'A' },
    { id: 'b', name: 'B' },
    { id: 'c', name: 'C' },
  ]);
  const removeWithUndo = useUndoableRemove();
  return (
    <ul>
      {items.map(i => (
        <li key={i.id}>
          {i.name}
          <button onClick={() => removeWithUndo(items, i, setItems, `${i.name} supprimé`)}>Supprimer {i.name}</button>
        </li>
      ))}
    </ul>
  );
};

const setup = () => {
  const toasts: Omit<ToastItem, 'id'>[] = [];
  const addToast = vi.fn((t: Omit<ToastItem, 'id'>) => {
    toasts.push(t);
    return String(toasts.length);
  });
  render(
    <ToastContext.Provider value={addToast}>
      <List />
    </ToastContext.Provider>,
  );
  return toasts;
};

describe('useUndoableRemove', () => {
  it('à la souris : 10 s, et « Annuler » remet l’élément à sa place', () => {
    const toasts = setup();
    fireEvent.pointerDown(window);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer B' }));
    expect(screen.queryByText('B')).toBeNull();
    expect(toasts[0]).toMatchObject({ message: 'B supprimé', durationMs: UNDO_TOAST_MS, action: { label: 'Annuler' } });
    act(() => toasts[0].action!.onClick());
    expect(screen.getAllByRole('listitem').map(li => li.textContent?.charAt(0))).toEqual(['A', 'B', 'C']);
  });

  it('au clavier : 30 s pour avoir le temps d’atteindre « Annuler »', () => {
    const toasts = setup();
    fireEvent.keyDown(window, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer A' }));
    expect(toasts[0].durationMs).toBe(UNDO_TOAST_KEYBOARD_MS);
    expect(UNDO_TOAST_KEYBOARD_MS).toBeGreaterThan(UNDO_TOAST_MS);
    // Retour à la souris : durée normale.
    fireEvent.pointerDown(window);
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer C' }));
    expect(toasts[1].durationMs).toBe(UNDO_TOAST_MS);
  });
});

describe('toastDurationMs', () => {
  it('une confirmation courte garde 3 s, un message avec action 10 s', () => {
    expect(toastDurationMs({ message: 'Enregistré', kind: 'success' })).toBe(3000);
    expect(toastDurationMs({ message: 'Supprimé', action: { label: 'Annuler', onClick: () => {} } })).toBe(10_000);
  });
  it('une erreur reste 10 s au moins, même si une durée plus courte est demandée', () => {
    expect(toastDurationMs({ message: 'Échec', kind: 'error' })).toBe(10_000);
    expect(toastDurationMs({ message: 'Échec', kind: 'error', durationMs: 3000 })).toBe(10_000);
    expect(toastDurationMs({ message: 'Échec', kind: 'error', durationMs: 30_000 })).toBe(30_000);
  });
  it('une erreur de plus de 80 caractères reste jusqu’à fermeture', () => {
    expect(toastDurationMs({ message: 'a'.repeat(80), kind: 'error' })).toBe(10_000);
    expect(toastDurationMs({ message: 'a'.repeat(81), kind: 'error' })).toBeNull();
  });
});

describe('ToastContainer : icône et place du bouton', () => {
  const icon = (t: Omit<ToastItem, 'id'>) => {
    const { container } = render(<ToastContainer toasts={[{ id: 't', ...t }]} onDismiss={() => {}} />);
    const svg = container.querySelector('[role="status"] > div > svg');
    return svg?.getAttribute('class') ?? null;
  };
  it('coche pour une réussite seulement : une information a la sienne, une suppression aucune', () => {
    expect(icon({ message: 'Enregistré', kind: 'success' })).toMatch(/circle-check/);
    cleanup();
    expect(icon({ message: 'À savoir', kind: 'info' })).toMatch(/lucide-info/);
    cleanup();
    expect(icon({ message: 'Raté', kind: 'error' })).toMatch(/circle-alert/);
    cleanup();
    expect(icon({ message: 'Livret supprimé', action: { label: 'Annuler', onClick: () => {} } })).toBeNull();
  });
  it('une suppression annulable ne se présente pas comme une réussite', () => {
    const toasts = setup();
    fireEvent.click(screen.getByRole('button', { name: 'Supprimer B' }));
    expect(toasts[0]).not.toHaveProperty('kind');
  });
});

describe('ToastContainer : durée réelle', () => {
  afterEach(() => vi.useRealTimers());
  const mount = (t: Omit<ToastItem, 'id'>) => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(<ToastContainer toasts={[{ ...t, id: 't1' }]} onDismiss={onDismiss} />);
    return onDismiss;
  };
  it('confirmation courte : fermée après 3 s', () => {
    const onDismiss = mount({ message: 'Enregistré', kind: 'success' });
    act(() => {
      vi.advanceTimersByTime(2999);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(onDismiss).toHaveBeenCalledWith('t1');
  });
  it('erreur : toujours là après 9 s, fermée après 10 s', () => {
    const onDismiss = mount({ message: 'Échec de l’envoi', kind: 'error' });
    act(() => {
      vi.advanceTimersByTime(9000);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(1100);
    });
    expect(onDismiss).toHaveBeenCalledWith('t1');
  });
  it('« Annuler » caché par une fenêtre : attend qu’elle se ferme, puis reste encore 5 s', () => {
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    document.body.append(dialog);
    const onDismiss = mount({ message: 'Paie notée', kind: 'success', action: { label: 'Annuler', onClick: vi.fn() } });
    act(() => {
      vi.advanceTimersByTime(60_000);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    dialog.remove();
    act(() => {
      vi.advanceTimersByTime(4900);
    });
    expect(onDismiss).not.toHaveBeenCalled();
    act(() => {
      vi.advanceTimersByTime(700);
    });
    expect(onDismiss).toHaveBeenCalledWith('t1');
  });
  it('erreur longue : jamais fermée toute seule', () => {
    const onDismiss = mount({ message: 'x'.repeat(120), kind: 'error' });
    act(() => {
      vi.advanceTimersByTime(10 * 60_000);
    });
    expect(onDismiss).not.toHaveBeenCalled();
  });
});

describe('pile des messages (pushToast)', () => {
  const t = (id: string, over: Partial<ToastItem> = {}): ToastItem => ({ id, message: id, kind: 'success', ...over });
  const ids = (list: ToastItem[]) => list.map(x => x.id);
  it('une nouvelle confirmation remplace la confirmation simple précédente', () => {
    expect(ids(pushToast([t('a')], t('b')))).toEqual(['b']);
    expect(ids(pushToast([t('a', { kind: undefined }), t('b', { kind: 'info' })], t('c')))).toEqual(['c']);
  });
  it("un message avec « Annuler » n'est jamais retiré par un autre", () => {
    const undo = t('u', { action: { label: 'Annuler', onClick: () => {} } });
    expect(ids(pushToast([undo, t('a')], t('b')))).toEqual(['u', 'b']);
    expect(ids(pushToast([undo], t('b', { action: { label: 'Annuler', onClick: () => {} } })))).toEqual(['u', 'b']);
  });
  it("une erreur n'est jamais retirée, et n'en retire aucun autre", () => {
    const err = t('e', { kind: 'error' });
    expect(ids(pushToast([err, t('a')], t('b')))).toEqual(['e', 'b']);
    expect(ids(pushToast([t('a')], t('f', { kind: 'error' })))).toEqual(['a', 'f']);
  });
});
