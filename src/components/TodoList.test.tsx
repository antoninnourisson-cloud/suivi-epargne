// @vitest-environment jsdom
// « À faire » : rangé par échéance ; « Plus tard » : demain, la semaine prochaine, le mois prochain,
// ou la date de retour propre à la tâche.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { Clock } from 'lucide-react';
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

const later = (choice: string) => {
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
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine', 'Le mois prochain']);
    expect(snoozed()).toEqual({});
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(screen.queryByRole('group', { name: 'Me le redemander' })).toBeNull();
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
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine', 'Le mois prochain']);
  });
  it('un report qui dépasserait l’échéance n’est pas proposé', () => {
    render(<TodoList items={[spec('d', { due: '2026-11-28' })]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Plus tard' }));
    expect(choices()).toEqual(['Demain', 'La semaine prochaine']);
  });
});

describe('TodoList : par échéance', () => {
  it('repliée : les deux plus proches, avec leur date ; dépliée : un titre par groupe', () => {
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
    expect(screen.getAllByText(/^Tâche /).map(el => el.textContent)).toEqual(['Tâche retard', 'Tâche bientôt']);
    expect(screen.getAllByTestId('todo-due').map(el => el.textContent)).toEqual([
      'prévu il y a 3 jours',
      'dans 8 jours',
    ]);
    expect(screen.queryByText("D'ici le 30 novembre")).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Voir tout (5)' }));
    expect(screen.getAllByRole('heading', { level: 3 }).map(el => el.textContent)).toEqual([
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
