// @vitest-environment jsdom
// « Demander à Pécule » : sans clé, un lien vers les Paramètres et rien n'est préparé ; avec
// une clé, suggestions, conversation à plusieurs tours (en mémoire seulement), erreurs en
// français et question gardée pour réessayer.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { emptyData } from '../../lib/schema';
import { GeminiError } from '../../services/geminiService';

const ask =
  vi.fn<
    (
      key: string,
      snap: { json: string; asOf: string },
      history: { role: string; text: string }[],
      q: string,
      options: { signal: AbortSignal },
    ) => Promise<string>
  >();
vi.mock('../../services/askPecule', async importOriginal => ({
  ...(await importOriginal<typeof import('../../services/askPecule')>()),
  askPecule: (...a: Parameters<typeof ask>) => ask(...a),
}));
const build = vi.fn();
vi.mock('../../lib/askSnapshot', async importOriginal => {
  const real = await importOriginal<typeof import('../../lib/askSnapshot')>();
  return {
    ...real,
    buildAskSnapshot: (...a: Parameters<typeof real.buildAskSnapshot>) => {
      build();
      return real.buildAskSnapshot(...a);
    },
  };
});

import { AskPecule, askSuggestions } from './AskPecule';

/** Les six suggestions du reste de l'année. */
const ASK_SUGGESTIONS = [
  'Combien ai-je épargné ce trimestre ?',
  'Quel compte me rapporte le plus ?',
  'Où en est mon Livret A par rapport au plafond ?',
  'Quels prélèvements arrivent dans les 30 prochains jours ?',
  "Combien d'intérêts cette année ?",
  'Combien me coûtent mes abonnements par an ?',
];

const setup = (key = 'cle') => {
  const props = { data: emptyData(), geminiApiKey: key, onClose: vi.fn(), onOpenSettings: vi.fn() };
  return { props, ...render(<AskPecule {...props} />) };
};

beforeEach(() => {
  ask.mockReset();
  build.mockClear();
  localStorage.clear();
});
afterEach(cleanup);

describe('Suggestions selon le mois', () => {
  const at = (iso: string) => askSuggestions(new Date(`${iso}T12:00:00`));
  it('toujours six, sans doublon, et quatre fixes', () => {
    for (let m = 1; m <= 12; m++) {
      const list = at(`2026-${String(m).padStart(2, '0')}-15`);
      expect(list).toHaveLength(6);
      expect(new Set(list).size).toBe(6);
      expect(list.slice(0, 4)).toEqual(ASK_SUGGESTIONS.slice(0, 4));
    }
  });
  it("printemps : impôt ; fin d'année : intérêts attendus ; janvier : 12 derniers mois", () => {
    expect(at('2026-05-10').join('|')).toMatch(/impôt est estimé/);
    expect(at('2026-11-05').join('|')).toMatch(/fin de l'année/);
    expect(at('2026-12-20').join('|')).toMatch(/depuis le 1er janvier/);
    expect(at('2027-01-08').join('|')).toMatch(/12 derniers mois/);
  });
  it("le reste de l'année : les suggestions habituelles", () => {
    expect(at('2026-08-10')).toEqual(ASK_SUGGESTIONS);
    expect(at('2026-02-10')).toEqual(ASK_SUGGESTIONS);
    expect(at('2026-09-30')).toEqual(ASK_SUGGESTIONS);
  });
});

describe('Demander à Pécule', () => {
  it('sans clé : explique et ouvre « Clés et services », sans rien préparer', () => {
    const { props } = setup('');
    const dialog = screen.getByRole('dialog', { name: 'Demander à Pécule' });
    expect(dialog.textContent).toMatch(/Clés et services/);
    expect(screen.queryByLabelText('Votre question')).toBeNull();
    expect(build).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: /Ajouter ma clé Gemini/ }));
    expect(props.onOpenSettings).toHaveBeenCalledWith('keys');
    expect(props.onClose).toHaveBeenCalled();
  });

  it('suggestion, puis question de suivi avec la conversation ; rien d’enregistré', async () => {
    ask.mockResolvedValueOnce('Ce trimestre : 600 €.').mockResolvedValueOnce('En septembre : 200 €.');
    setup();
    expect(screen.getByText(/ne sont pas un conseil financier/).textContent).toMatch(
      /d'après vos données du \d+(?:er)? \S+ \d{4}/,
    );
    expect(screen.getAllByRole('button').filter(b => askSuggestions().includes(b.textContent ?? ''))).toHaveLength(6);
    fireEvent.click(screen.getByRole('button', { name: ASK_SUGGESTIONS[0] }));
    expect(await screen.findByText('Ce trimestre : 600 €.')).toBeTruthy();
    expect(ask.mock.calls[0][2]).toEqual([]);
    expect(ask.mock.calls[0][3]).toBe(ASK_SUGGESTIONS[0]);
    expect(screen.queryByRole('button', { name: ASK_SUGGESTIONS[1] })).toBeNull();

    fireEvent.change(screen.getByLabelText('Votre question'), { target: { value: 'Et en septembre ?' } });
    fireEvent.keyDown(screen.getByLabelText('Votre question'), { key: 'Enter' });
    expect(await screen.findByText('En septembre : 200 €.')).toBeTruthy();
    expect(ask.mock.calls[1][2]).toEqual([
      { role: 'user', text: ASK_SUGGESTIONS[0] },
      { role: 'model', text: 'Ce trimestre : 600 €.' },
    ]);
    expect(build).toHaveBeenCalledTimes(1);
    expect(localStorage.length).toBe(0);
  });

  it('erreur : message en français, question remise dans le champ', async () => {
    ask.mockRejectedValueOnce(new GeminiError('x', 'OVERLOADED'));
    setup();
    fireEvent.change(screen.getByLabelText('Votre question'), { target: { value: 'Mon Livret A ?' } });
    fireEvent.click(screen.getByRole('button', { name: 'Envoyer la question' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/très sollicité/);
    await waitFor(() =>
      expect((screen.getByLabelText('Votre question') as HTMLTextAreaElement).value).toBe('Mon Livret A ?'),
    );
    expect(screen.queryByText('Mon Livret A ?', { selector: 'p' })).toBeNull();
  });

  it('fermer : la réponse arrivée ensuite est ignorée', async () => {
    let resolve: (s: string) => void = () => {};
    ask.mockReturnValueOnce(
      new Promise(r => {
        resolve = r;
      }),
    );
    const { props, unmount } = setup();
    fireEvent.click(screen.getByRole('button', { name: ASK_SUGGESTIONS[1] }));
    expect(screen.getByRole('status').textContent).toMatch(/réfléchit/);
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(props.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Partir' }));
    expect(props.onClose).toHaveBeenCalled();
    unmount();
    // La requête s'arrête aussi : elle ne compte plus dans le quota (AUDIT-UX-29).
    expect(ask.mock.calls[0][4].signal.aborted).toBe(true);
    resolve('trop tard');
    await Promise.resolve();
  });

  it('« Arrêter » dès la première seconde : requête abandonnée, question gardée, sans message d’erreur', async () => {
    ask.mockImplementationOnce(
      (_k, _s, _h, _q, { signal }) =>
        new Promise((_, reject) => {
          signal.addEventListener('abort', () => reject(new GeminiError('ARRÊTÉ', 'STOPPED')));
        }),
    );
    setup();
    fireEvent.click(screen.getByRole('button', { name: ASK_SUGGESTIONS[1] }));
    fireEvent.click(screen.getByRole('button', { name: 'Arrêter' }));
    expect(await screen.findByText('Arrêté. Votre question est toujours là.')).toBeTruthy();
    const field = screen.getByLabelText<HTMLTextAreaElement>('Votre question');
    expect(field.value).toBe(ASK_SUGGESTIONS[1]);
    expect(document.activeElement).toBe(field);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Arrêter' })).toBeNull();
  });
});
