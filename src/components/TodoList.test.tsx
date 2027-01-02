// @vitest-environment jsdom
// « À faire » : rangé par échéance ; « Plus tard » : demain, la semaine prochaine, le mois prochain,
// ou la date de retour propre à la tâche.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Clock } from 'lucide-react';
import { ToastContainer, ToastContext, useToasts } from './Toast';
import { TodoList, type TodoSpec } from './TodoList';
import { storageKey } from '../lib/storageKeys';

const spec = (key: string, over: Partial<TodoSpec> = {}): TodoSpec => ({
  key,
  icon: Clock,
  tone: 'info',
  text: `Tâche ${key}`,
  snoozable: true,
  ...over,
});
const snoozed = (): Record<string, number> => JSON.parse(localStorage.getItem(storageKey('todoSnoozed')) ?? '{}');

beforeEach(() => {
  localStorage.clear();
  vi.useFakeTimers();
  vi.setSystemTime(new Date(2026, 10, 20, 10));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

const openAll = () => fireEvent.click(screen.getByRole('button', { name: /^Voir (tout|plus)/ }));
const later = (choice: string) => {
  openAll();
  fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
  fireEvent.click(
    within(screen.getByRole('group', { name: 'Me le redemander' })).getByRole('button', { name: choice }),
  );
};
const choices = () =>
  within(screen.getByRole('group', { name: 'Me le redemander' }))
    .getAllByRole('button')
    .map(x => x.textContent);

describe('TodoList : « Plus tard »', () => {
  it('propose demain, la semaine prochaine ou le mois prochain ; rien n’est reporté avant le choix', () => {
    render(<TodoList items={[spec('a')]} />);
    // Repliée : une phrase et une action ; « Plus tard » vient avec le détail.
    expect(screen.queryByRole('button', { name: 'Plus tard' })).toBeNull();
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine', 'Le mois prochain']);
    expect(snoozed()).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(screen.queryByRole('group', { name: 'Me le redemander' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir moins' }));
    later('La semaine prochaine');
    expect(snoozed().a).toBe(new Date(2026, 10, 20, 10).getTime() + 7 * 86_400_000);
    expect(screen.queryByText('Tâche a')).toBeNull();
  });
  it('« Demain » : dès minuit ; « Le mois prochain » : le 1er', () => {
    render(<TodoList items={[spec('a')]} />);
    later('Demain');
    expect(snoozed().a).toBe(new Date(2026, 10, 21).getTime());
    cleanup();
    render(<TodoList items={[spec('b')]} />);
    later('Le mois prochain');
    expect(snoozed().b).toBe(new Date(2026, 11, 1).getTime());
  });
  it('la date de retour propre à la tâche est proposée en plus ; passée, elle ne l’est pas', () => {
    render(<TodoList items={[spec('b', { snoozeUntil: '2026-12-15' })]} />);
    later('Le 15 décembre');
    expect(snoozed().b).toBe(new Date(2026, 11, 15).getTime());
    cleanup();
    render(<TodoList items={[spec('c', { snoozeUntil: '2026-11-01' })]} />);
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine', 'Le mois prochain']);
  });
  it('reportée : le focus va à la tâche voisine, c’est annoncé, et « Annuler » la remet (AUDIT-A11Y-03)', () => {
    const Home = () => {
      const { toasts, addToast, dismiss } = useToasts();
      return (
        <ToastContext.Provider value={addToast}>
          <TodoList items={[spec('a', { lead: true }), spec('b')]} />
          <ToastContainer toasts={toasts} onDismiss={dismiss} />
        </ToastContext.Provider>
      );
    };
    render(<Home />);
    openAll();
    fireEvent.click(screen.getAllByRole('button', { name: 'Plus tard' })[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Demain' }));
    act(() => void vi.advanceTimersByTime(50));
    expect(screen.queryByText('Tâche a')).toBeNull();
    expect(document.activeElement?.textContent).toBe('Tâche b');
    expect(screen.getByText('Tâche reportée : demain').closest('[role="status"], [aria-live]')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Annuler' }));
    expect(screen.getByText('Tâche a')).toBeTruthy();
    expect(snoozed()).toEqual({});
  });
  it('un report qui dépasserait l’échéance n’est pas proposé', () => {
    render(<TodoList items={[spec('d', { due: '2026-11-28' })]} />);
    openAll();
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine']);
  });
});

describe('TodoList : par échéance', () => {
  it('repliée : les trois plus proches, avec leur date ; dépliée : un titre par groupe', () => {
    render(
      <TodoList
        items={[
          spec('libre', { tone: 'action' }),
          spec('décembre', { due: '2026-12-31' }),
          spec('bientôt', { due: '2026-11-28' }),
          spec('retard', { due: '2026-11-17' }),
          spec('mars', { due: '2027-03-31' }),
        ]}
      />,
    );
    expect(screen.getAllByText(/^Tâche /).map(el => el.textContent)).toEqual([
      'Tâche retard',
      'Tâche bientôt',
      'Tâche décembre',
    ]);
    expect(screen.getAllByTestId('todo-due').map(el => el.textContent)).toEqual([
      'prévu il y a 3 jours',
      'dans 8 jours',
      'dans 41 jours',
    ]);
    expect(screen.queryByText("D'ici le 30 novembre")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir tout (5)' }));
    expect(screen.getAllByRole('heading', { level: 4 }).map(el => el.textContent)).toEqual([
      "D'ici le 30 novembre",
      'En décembre',
      'Après décembre',
      'Quand vous voulez',
    ]);
    expect(within(screen.getByRole('list', { name: 'En décembre' })).getByText('Tâche décembre')).toBeTruthy();
    expect(within(screen.getByRole('list', { name: 'Après décembre' })).getByTestId('todo-due').textContent).toBe(
      'le 31 mars',
    );
  });
});

describe('TodoList : une phrase et une action par ligne (AUDIT-UX-01)', () => {
  it('repliée : ni explication, ni seconde action ; « Voir plus » les montre', () => {
    const over = {
      detail: 'Pourquoi le faire',
      primary: { label: 'Faire', onClick: vi.fn() },
      secondary: { label: 'Autre', onClick: vi.fn() },
    };
    render(<TodoList items={[spec('a', over)]} note="Routine de novembre : 1/3" />);
    expect(screen.getByText('Routine de novembre : 1/3')).toBeTruthy();
    const labels = () => screen.getAllByRole('button').map(b => b.textContent);
    expect(labels()).toEqual(['Faire', 'Voir plus']);
    expect(screen.queryByText('Pourquoi le faire')).toBeNull();
    openAll();
    expect(labels()).toEqual(['Faire', 'Autre', 'Plus tard', 'Voir moins']);
    expect(screen.getByText('Pourquoi le faire')).toBeTruthy();
  });
  it('rien de plus à montrer : pas de bouton pour déplier', () => {
    render(<TodoList items={[spec('a', { snoozable: false })]} />);
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('la paie à répartir passe avant tout, même devant un retard', () => {
    render(
      <TodoList
        items={[spec('retard', { due: '2026-11-01', pinned: true }), spec('paie', { lead: true, due: '2026-11-20' })]}
      />,
    );
    expect(screen.getAllByText(/^Tâche /).map(el => el.textContent)).toEqual(['Tâche paie', 'Tâche retard']);
  });
});

describe('TodoList : tâches épinglées', () => {
  it('une tâche épinglée passe devant les autres, même dernière de la liste', () => {
    const items = [
      spec('a', { tone: 'action' }),
      spec('b', { tone: 'action' }),
      spec('c', { tone: 'action' }),
      spec('d', { tone: 'action' }),
      spec('e', { pinned: true }),
    ];
    render(<TodoList items={items} />);
    expect(screen.getByText('Tâche e')).toBeTruthy(); // visible sans « Voir tout »
    const texts = screen.getAllByText(/^Tâche /).map(el => el.textContent);
    expect(texts[0]).toBe('Tâche e');
  });
});
