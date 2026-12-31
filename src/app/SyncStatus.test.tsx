// @vitest-environment jsdom
// Indicateur de synchronisation touchable : feuille de détail (état en clair, dernière écriture
// datée, modifications en attente), « Réessayer » seulement quand l'envoi a échoué ou attend,
// « Se reconnecter » quand la session Google a expiré.
import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { SyncDetailSheet, SyncStatus, canRetrySync, syncHeadline } from './SyncStatus';
import type { SyncPhase } from '../lib/sync/syncStatus';

/** Indicateur et feuille, branchés comme dans AppShell. */
const Harness = ({
  phase,
  lastSavedAt,
  variant,
  pending = false,
  atRisk = false,
  onRetry = () => {},
  onReconnect = () => {},
}: {
  phase: SyncPhase;
  lastSavedAt: Date | null;
  variant: 'full' | 'short';
  pending?: boolean;
  atRisk?: boolean;
  onRetry?: () => void;
  onReconnect?: () => void;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <SyncStatus
        phase={phase}
        lastSavedAt={lastSavedAt}
        atRisk={atRisk}
        variant={variant}
        onOpen={() => setOpen(true)}
      />
      <SyncDetailSheet
        open={open}
        onClose={() => setOpen(false)}
        phase={phase}
        lastSavedAt={lastSavedAt}
        isPending={() => pending}
        atRisk={atRisk}
        onRetry={onRetry}
        onReconnect={onReconnect}
      />
    </>
  );
};

afterEach(cleanup);

const at = new Date(2026, 9, 29, 14, 32);

describe('canRetrySync', () => {
  it('échec, hors ligne, chargement raté, ou modifications en attente', () => {
    expect(canRetrySync({ kind: 'error', info: { reason: 'server', transient: true } }, false)).toBe(true);
    expect(canRetrySync({ kind: 'offline' }, false)).toBe(true);
    expect(canRetrySync({ kind: 'blocked', reason: 'load-failed' }, false)).toBe(true);
    expect(canRetrySync({ kind: 'saved', at }, true)).toBe(true);
    expect(canRetrySync({ kind: 'idle' }, true)).toBe(true);
  });
  it('jamais quand tout est à jour, pendant un envoi, ou si la session ou la version bloque', () => {
    expect(canRetrySync({ kind: 'saved', at }, false)).toBe(false);
    expect(canRetrySync({ kind: 'idle' }, false)).toBe(false);
    expect(canRetrySync({ kind: 'saving' }, true)).toBe(false);
    expect(canRetrySync({ kind: 'blocked', reason: 'session' }, true)).toBe(false);
    expect(canRetrySync({ kind: 'blocked', reason: 'outdated' }, true)).toBe(false);
    expect(canRetrySync({ kind: 'conflict' }, true)).toBe(false);
  });
});

describe('syncHeadline', () => {
  it('« À jour » seulement sans rien en attente', () => {
    expect(syncHeadline({ kind: 'saved', at }, false)).toMatch(/^À jour/);
    expect(syncHeadline({ kind: 'idle' }, true)).toMatch(/en attente/);
    const phases: SyncPhase[] = [
      { kind: 'offline' },
      { kind: 'saving' },
      { kind: 'error', info: { reason: 'server', transient: true } },
      { kind: 'conflict' },
      { kind: 'local-copy' },
      { kind: 'blocked', reason: 'session' },
      { kind: 'blocked', reason: 'outdated' },
      { kind: 'blocked', reason: 'load-failed' },
    ];
    for (const p of phases) expect(syncHeadline(p, false)).not.toMatch(/^À jour/);
  });
});

describe('SyncStatus', () => {
  it('à jour : la feuille montre la date de la dernière écriture, sans « Réessayer »', () => {
    const onRetry = vi.fn();
    render(<Harness phase={{ kind: 'saved', at }} lastSavedAt={at} variant="short" onRetry={onRetry} />);
    fireEvent.click(screen.getByRole('button', { name: /Synchronisation : Sur Drive à 14:32/ }));
    const sheet = screen.getByRole('dialog', { name: 'Synchronisation avec Drive' });
    expect(sheet.textContent).toContain('À jour : vos données sont sur votre Drive.');
    expect(sheet.textContent).toContain('le 29 oct. à 14:32');
    expect(sheet.textContent).toContain('Aucune');
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('envoi en échec avec des modifications en attente : « Réessayer » relance, la feuille reste ouverte', () => {
    const onRetry = vi.fn();
    render(
      <Harness
        phase={{ kind: 'error', info: { reason: 'server', transient: true } }}
        lastSavedAt={null}
        variant="short"
        pending
        onRetry={onRetry}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Synchronisation : Erreur sync/ }));
    const sheet = screen.getByRole('dialog', { name: 'Synchronisation avec Drive' });
    expect(sheet.textContent).toContain('Oui, sur cet appareil');
    expect(sheet.textContent).toContain("Aucune depuis l'ouverture de Pécule");
    fireEvent.click(screen.getByRole('button', { name: 'Réessayer' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('feuille fermée : le document entier n’est pas comparé à Drive (AUDIT-PERF-01)', () => {
    const isPending = vi.fn(() => true);
    const sheet = (open: boolean) => (
      <SyncDetailSheet
        open={open}
        onClose={() => {}}
        phase={{ kind: 'offline' }}
        lastSavedAt={null}
        isPending={isPending}
        atRisk={false}
        onRetry={() => {}}
        onReconnect={() => {}}
      />
    );
    const { rerender } = render(sheet(false));
    expect(isPending).not.toHaveBeenCalled();
    rerender(sheet(true));
    expect(screen.getByRole('dialog').textContent).toContain('Oui, sur cet appareil');
  });

  it('Drive plein : la feuille dit quoi faire, sans promettre un nouvel essai (AUDIT-UX-27)', () => {
    render(
      <Harness
        phase={{ kind: 'error', info: { reason: 'quota', transient: false } }}
        lastSavedAt={null}
        variant="short"
        pending
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Synchronisation : Erreur sync/ }));
    const text = screen.getByRole('dialog', { name: 'Synchronisation avec Drive' }).textContent;
    expect(text).toContain('Votre espace Google Drive est plein. Libérez de la place, puis touchez « Réessayer ».');
    expect(text).not.toMatch(/nouvel essai/i);
    expect(syncHeadline({ kind: 'error', info: { reason: 'server', transient: true } }, true)).toMatch(
      /Nouvel essai automatique/,
    );
  });

  it('une copie de cet appareil attend un choix : jamais « À jour » (AUDIT-UX-27)', () => {
    render(<Harness phase={{ kind: 'local-copy' }} lastSavedAt={at} variant="short" />);
    fireEvent.click(screen.getByRole('button', { name: /Synchronisation : À vérifier/ }));
    const text = screen.getByRole('dialog', { name: 'Synchronisation avec Drive' }).textContent;
    expect(text).toContain('attend votre choix');
    expect(text).not.toContain('À jour');
    expect(text).not.toContain('Aucune');
  });

  it('session expirée : « Se reconnecter », pas « Réessayer »', () => {
    const onReconnect = vi.fn();
    render(
      <Harness
        phase={{ kind: 'blocked', reason: 'session' }}
        lastSavedAt={null}
        variant="full"
        pending
        onRetry={() => {}}
        onReconnect={onReconnect}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /Synchronisation : Reconnexion requise/ }));
    expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Se reconnecter' }));
    expect(onReconnect).toHaveBeenCalledTimes(1);
  });
});

describe('nom annoncé du bouton : il contient le texte affiché (WCAG 2.5.3)', () => {
  it('« À jour » est dans le nom, suivi du libellé complet', () => {
    render(<SyncStatus phase={{ kind: 'idle' }} lastSavedAt={null} atRisk={false} variant="short" onOpen={() => {}} />);
    expect(screen.getByRole('button', { name: 'Synchronisation : À jour (synchronisé). Voir le détail' })).toBeTruthy();
  });
});

describe('saisie gardée nulle part (AUDIT-DATA-10)', () => {
  it("le détail le dit, et ne promet plus qu'elle reste sur l'appareil", () => {
    render(<Harness phase={{ kind: 'offline' }} lastSavedAt={null} variant="full" pending atRisk />);
    const button = screen.getByRole('button', { name: /Hors ligne/ });
    expect(button.title).toMatch(/^$|n'est pas encore protégée/);
    fireEvent.click(button);
    expect(screen.getByText(/Laissez Pécule ouvert jusqu'à son enregistrement/)).toBeTruthy();
    expect(screen.getByText("Oui, dans l'app ouverte seulement")).toBeTruthy();
    expect(screen.queryByText(/restent sur cet appareil/)).toBeNull();
  });
});
