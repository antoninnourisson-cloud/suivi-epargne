// @vitest-environment jsdom
// Avis d'imposition reçu par « Partager vers Pécule » : lu dès l'ouverture (une seule fois),
// valeurs proposées puis enregistrées seulement à la validation.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';

vi.mock('../lib/readFile', () => ({ fileToBase64: vi.fn(async () => 'QkFTRTY0') }));
vi.mock('../services/geminiService', () => ({
  extractTaxNotice: vi.fn(async () => ({ incomeYear: 2025, rfr: 21000, parts: 1 })),
}));

import { TaxNoticePanel } from './TaxNoticePanel';
import { extractTaxNotice } from '../services/geminiService';
import { forgetKeptStates } from '../lib/keptState';
import { must } from '../lib/must';
import { ToastContext, type ToastItem } from './Toast';

afterEach(() => {
  cleanup();
  forgetKeptStates();
});

describe('Avis d’imposition partagé', () => {
  it('lu dès l’ouverture, enregistré à la validation', async () => {
    const onSave = vi.fn();
    const avis = new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' });
    render(<TaxNoticePanel geminiApiKey="g" rfrByYear={{}} onSave={onSave} onSetParts={() => {}} initialFile={avis} />);
    expect(await screen.findByText(/Revenus 2025 : RFR/)).toBeTruthy();
    expect(extractTaxNotice).toHaveBeenCalledTimes(1);
    expect(extractTaxNotice).toHaveBeenCalledWith('g', 'QkFTRTY0', 'application/pdf');
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(onSave).toHaveBeenCalledWith(2025, 21000);
  });

  it('trop lourd : refusé sans rien envoyer', () => {
    vi.mocked(extractTaxNotice).mockClear();
    const gros = new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'avis.pdf', { type: 'application/pdf' });
    render(
      <TaxNoticePanel geminiApiKey="g" rfrByYear={{}} onSave={() => {}} onSetParts={() => {}} initialFile={gros} />,
    );
    expect(screen.getByRole('alert').textContent).toMatch(/15 Mo/);
    expect(extractTaxNotice).not.toHaveBeenCalled();
  });
});

describe('Avis lu : rien ne se perd (AUDIT-UX-02)', () => {
  const avis = new File(['%PDF'], 'avis.pdf', { type: 'application/pdf' });
  /** Le panneau avec ses valeurs, tenues à jour comme par l'app. */
  const mount = (shared = true) => {
    const toast = vi.fn<(t: Omit<ToastItem, 'id'>) => string>(() => 't');
    const state = { rfr: { '2025': 24000 } as Record<string, number>, parts: undefined as number | undefined };
    const view = () => (
      <ToastContext.Provider value={toast}>
        <TaxNoticePanel
          geminiApiKey="g"
          rfrByYear={state.rfr}
          householdParts={state.parts}
          onSave={(y, v) => {
            state.rfr = { ...state.rfr, [String(y)]: v };
          }}
          onSetParts={p => {
            state.parts = p;
          }}
          initialFile={shared ? avis : undefined}
        />
      </ToastContext.Provider>
    );
    const { rerender, unmount, container } = render(view());
    return {
      state,
      unmount,
      refresh: () => rerender(view()),
      pick: () =>
        fireEvent.change(must(container.querySelector('input[type=file]'), 'fichier'), { target: { files: [avis] } }),
      undo: () => act(() => must(toast.mock.lastCall?.[0].action, 'Annuler').onClick()),
    };
  };

  it('avis enregistré à la place d’un autre : « Annuler » rend le revenu et les parts d’avant', async () => {
    const { state, refresh, undo } = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    expect(state).toEqual({ rfr: { '2025': 21000 }, parts: 1 });
    refresh();
    undo();
    expect(state).toEqual({ rfr: { '2025': 24000 }, parts: undefined });
  });

  it('valeur corrigée à la main entre-temps : « Annuler » ne l’écrase pas', async () => {
    const { state, refresh, undo } = mount();
    fireEvent.click(await screen.findByRole('button', { name: 'Enregistrer' }));
    state.rfr = { '2025': 22500 };
    refresh();
    undo();
    expect(state.rfr).toEqual({ '2025': 22500 });
  });

  it('dans les Paramètres : changer d’écran garde l’avis lu ; « Annuler » demande d’abord ; la déconnexion l’oublie', async () => {
    const first = mount(false);
    first.pick();
    await screen.findByText(/Revenus 2025 : RFR/);
    first.unmount();
    mount(false);
    expect(screen.getByText(/Revenus 2025 : RFR/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    fireEvent.click(screen.getByRole('button', { name: 'Continuer la relecture' }));
    expect(screen.getByText(/Revenus 2025 : RFR/)).toBeTruthy();
    act(forgetKeptStates);
    expect(screen.queryByText(/Revenus 2025 : RFR/)).toBeNull();
  });
});
