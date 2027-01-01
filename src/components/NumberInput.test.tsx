// @vitest-environment jsdom
// Champ numérique : une saisie ambiguë (« 12.500 ») n’est jamais devinée.
import { afterEach, describe, it, expect, vi } from 'vitest';
import { useState } from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NumberInput } from './NumberInput';
afterEach(cleanup);

describe('NumberInput : écriture hors saisie', () => {
  it('des euros avec centimes ont deux décimales ; un taux garde les siennes', () => {
    const { rerender } = render(<NumberInput value={90.8} onChange={vi.fn()} suffix="€" />);
    const shown = () => screen.getByRole<HTMLInputElement>('textbox').value;
    expect(shown()).toBe('90,80');
    rerender(<NumberInput value={90} onChange={vi.fn()} suffix="€" />);
    expect(shown()).toBe('90');
    rerender(<NumberInput value={2.5} onChange={vi.fn()} suffix="%" />);
    expect(shown()).toBe('2,5');
  });
});

describe('NumberInput : saisie ambiguë', () => {
  it('« 12.500 » : rien n’est retenu, les deux lectures sont proposées', () => {
    const onChange = vi.fn();
    render(<NumberInput value={100} onChange={onChange} id="m" />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    for (const v of ['1', '12', '12.', '12.5', '12.50', '12.500']) fireEvent.change(input, { target: { value: v } });
    // « 12.50 » avait transmis 12,5 ; « 12.500 » rend la valeur d'avant la saisie.
    expect(onChange).toHaveBeenLastCalledWith(100);
    expect(screen.getByRole('alert').textContent).toBe('« 12.500 » est ambigu : écrivez 12 500 ou 12,5.');
    expect(input.getAttribute('aria-invalid')).toBe('true');
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(100);
    expect(screen.getByRole('alert').textContent).toMatch(/ambigu/);
  });

  it('« 12 500 » est lu 12 500, sans message', () => {
    const onChange = vi.fn();
    render(<NumberInput value={0} onChange={onChange} />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '12 500' } });
    fireEvent.blur(input);
    expect(onChange).toHaveBeenLastCalledWith(12500);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('autre saisie illisible : message habituel', () => {
    render(<NumberInput value={5} onChange={() => {}} />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '12abc' } });
    fireEvent.blur(input);
    expect(screen.getByRole('alert').textContent).toBe('Montant non reconnu : la valeur précédente est conservée.');
  });

  it.each(['1,234.56', '12..5', '1.5.3'])(
    'frappe progressive de « %s » depuis 500 € : rétablit vraiment 500 € et bloque Entrée (AUDIT-BUG-18)',
    typed => {
      let current = 500;
      const onSubmit = vi.fn((e: React.FormEvent) => e.preventDefault());
      const Harness = () => {
        const [v, setV] = useState(500);
        current = v;
        return (
          <form onSubmit={onSubmit}>
            <NumberInput value={v} onChange={setV} min={0} />
          </form>
        );
      };
      render(<Harness />);
      const input = screen.getByRole('textbox') as HTMLInputElement;
      fireEvent.focus(input);
      for (let i = 1; i <= typed.length; i++) {
        fireEvent.change(input, { target: { value: typed.slice(0, i) } });
      }
      expect(current).toBe(500);
      const enterNotCancelled = fireEvent.keyDown(input, { key: 'Enter' });
      expect(enterNotCancelled).toBe(false);
      expect(onSubmit).not.toHaveBeenCalled();
      expect(screen.getByRole('alert').textContent).toBe('Montant non reconnu : la valeur précédente est conservée.');
      fireEvent.blur(input);
      expect(current).toBe(500);
    },
  );

  it('emptyBehavior="none" : vidé, le champ n\'a aucune valeur ; un vrai 0 reste 0', () => {
    const onChange = vi.fn();
    render(<NumberInput value={1.2} onChange={onChange} emptyBehavior="none" min={0} />);
    const input = screen.getByRole('textbox');
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onChange.mock.calls.length).toBeGreaterThan(0);
    expect(onChange.mock.calls.every(([v]) => Number.isNaN(v))).toBe(true);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '0' } });
    expect(onChange).toHaveBeenLastCalledWith(0);
  });

  it('emptyBehavior="keep" : vider le champ ou simplement y passer sans taper ne change pas la valeur', () => {
    const onChange = vi.fn();
    render(<NumberInput value={2917} onChange={onChange} emptyBehavior="keep" min={0} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.blur(input);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value.replace(/\s/g, ' ')).toBe('2 917');
  });
});

describe('NumberInput : champ prérempli avec une proposition', () => {
  /** L'appelant garde le texte illisible et le repasse, comme la feuille de clôture. */
  const setup = () => {
    const onChange = vi.fn(),
      onEmpty = vi.fn(),
      onUnreadable = vi.fn();
    let reset = () => {};
    const Field = () => {
      const [unreadable, setUnreadable] = useState<string | undefined>();
      reset = () => setUnreadable(undefined);
      return (
        <NumberInput
          value={150}
          min={0}
          onChange={n => {
            onChange(n);
            setUnreadable(undefined);
          }}
          proposal={{
            unreadable,
            onEmpty: () => {
              onEmpty();
              setUnreadable(undefined);
            },
            onUnreadable: t => {
              onUnreadable(t);
              setUnreadable(t);
            },
          }}
        />
      );
    };
    render(<Field />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.focus(input);
    return { onChange, onEmpty, onUnreadable, input, fillFromStatement: () => act(() => reset()) };
  };

  it('vidé : aucune saisie, jamais 0 ; la proposition revient à la sortie', () => {
    const { onChange, onEmpty, input } = setup();
    fireEvent.change(input, { target: { value: '' } });
    expect(input.value).toBe('');
    fireEvent.blur(input);
    expect(onEmpty).toHaveBeenCalledTimes(1);
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe('150');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it.each([
    ['12abc', 'Montant non reconnu : corrigez-le, ou videz le champ.'],
    ['298,,07', 'Montant non reconnu : corrigez-le, ou videz le champ.'],
    ['12.500', '« 12.500 » est ambigu : écrivez 12 500 ou 12,5.'],
    ['-150', "Un montant négatif n'est pas possible ici."],
  ])("« %s » : le texte est rendu à l'appelant et reste affiché, avec sa raison", (text, message) => {
    const { onChange, onEmpty, onUnreadable, input } = setup();
    fireEvent.change(input, { target: { value: text } });
    fireEvent.blur(input);
    expect(onUnreadable).toHaveBeenLastCalledWith(text);
    expect(onEmpty).not.toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
    expect(input.value).toBe(text);
    expect(input.getAttribute('aria-invalid')).toBe('true');
    expect(screen.getByRole('alert').textContent).toBe(message);
    // Revenir dans le champ retrouve le texte à corriger.
    fireEvent.focus(input);
    expect(input.value).toBe(text);
  });

  it("pendant la frappe, « 12, » n'est pas une erreur ; un champ rempli autrement efface le message", () => {
    const { input, fillFromStatement } = setup();
    fireEvent.change(input, { target: { value: '12,' } });
    fireEvent.change(input, { target: { value: '12,x' } });
    expect(screen.queryByRole('alert')).toBeNull();
    fireEvent.blur(input);
    expect(screen.getByRole('alert')).toBeTruthy();
    fillFromStatement();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(input.value).toBe('150');
  });

  it("passer sur le champ sans rien taper n'est pas une saisie", () => {
    const { onChange, onEmpty, onUnreadable, input } = setup();
    fireEvent.blur(input);
    for (const f of [onChange, onEmpty, onUnreadable]) expect(f).not.toHaveBeenCalled();
  });

  it("0 tapé : il reste écrit quand on revient, on peut donc l'effacer ; un 0 proposé laisse le champ vide", () => {
    const onEmpty = vi.fn();
    const Field = ({ typed }: { typed: boolean }) => (
      <NumberInput value={0} min={0} onChange={() => {}} proposal={{ typed, onEmpty, onUnreadable: () => {} }} />
    );
    const { rerender } = render(<Field typed />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.focus(input);
    expect(input.value).toBe('0');
    fireEvent.change(input, { target: { value: '' } });
    expect(onEmpty).toHaveBeenCalledTimes(1);
    fireEvent.blur(input);
    rerender(<Field typed={false} />);
    fireEvent.focus(input);
    expect(input.value).toBe('');
  });

  it('la case à côté apparaît ou disparaît pendant la frappe : le champ reste le même, avec le focus et le texte', () => {
    const Field = ({ box }: { box: boolean }) => (
      <NumberInput value={150} onChange={() => {}} aside={box && <button type="button">C'est juste</button>} />
    );
    const { rerender } = render(<Field box={false} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    input.focus();
    fireEvent.change(input, { target: { value: '15 0' } });
    for (const box of [true, false]) {
      rerender(<Field box={box} />);
      expect(screen.getByRole('textbox')).toBe(input);
      expect(document.activeElement).toBe(input);
      expect(input.value).toBe('15 0');
    }
  });

  it("la proposition change pendant que le champ a le focus : le texte suit, ce qu'on verrait n'est jamais autre chose que ce qui sera enregistré", () => {
    let receive: (typed: number | string | null) => void = () => {};
    /** L'appelant garde ce qui est tapé (arrondi au centime), ou le texte illisible. */
    const Field = () => {
      const [typed, setTyped] = useState<number | string | null>(null);
      receive = setTyped;
      return (
        <NumberInput
          value={typeof typed === 'number' ? typed : typed === null ? 150 : 0}
          min={0}
          onChange={n => setTyped(Math.round(n * 100) / 100)}
          proposal={{
            typed: typed !== null,
            unreadable: typeof typed === 'string' ? typed : undefined,
            onEmpty: () => setTyped(null),
            onUnreadable: setTyped,
          }}
        />
      );
    };
    render(<Field />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    const type = (value: string) => {
      fireEvent.change(input, { target: { value } });
      expect(input.value).toBe(value);
    };
    /** Un relevé lu, ou un versement synchronisé, change le montant. */
    const read = (n: number) => {
      act(() => receive(n));
      expect(input.value).toBe(String(n).replace('.', ','));
    };
    fireEvent.focus(input);
    read(5230.5);
    // Ce qui est tapé n'est jamais réécrit, même arrondi au centime par l'appelant, ou vidé.
    type('12,345');
    type('12,350');
    read(300);
    type('');
    type('12,x');
    read(40);
    type('0');
    read(7);
  });

  it('0 tapé reste une saisie', () => {
    const { onChange, onEmpty, input } = setup();
    fireEvent.change(input, { target: { value: '0' } });
    expect(onChange).toHaveBeenLastCalledWith(0);
    expect(onEmpty).not.toHaveBeenCalled();
  });
});

describe('NumberInput : texte fautif gardé à l’écran', () => {
  const Field = ({ onBad }: { onBad: (bad: boolean) => void }) => {
    const [amount, setAmount] = useState(1000);
    const [shown, setShown] = useState(true);
    return (
      <>
        {shown && <NumberInput value={amount} onChange={setAmount} onUnreadableChange={onBad} />}
        <button onClick={() => setAmount(40)}>40 €</button>
        <button onClick={() => setShown(false)}>Retirer</button>
        <output>{amount}</output>
      </>
    );
  };
  const open = () => {
    const onBad = vi.fn();
    render(<Field onBad={onBad} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1000..' } });
    fireEvent.blur(input);
    return { onBad, input };
  };

  it('« 1000.. » reste visible après la sortie ; corrigé, le formulaire est débloqué', () => {
    const { onBad, input } = open();
    expect(input.value).toBe('1000..');
    expect(screen.getByRole('alert').textContent).toMatch(/Montant non reconnu/);
    expect(screen.getByRole('status').textContent).toBe('1000');
    expect(onBad).toHaveBeenLastCalledWith(true);
    // Rentrer dans le champ garde le texte à corriger ; en ressortir sans rien changer, l'erreur aussi.
    fireEvent.focus(input);
    expect(input.value).toBe('1000..');
    fireEvent.blur(input);
    expect(onBad).toHaveBeenLastCalledWith(true);
    fireEvent.focus(input);
    fireEvent.change(input, { target: { value: '1000' } });
    fireEvent.blur(input);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onBad).toHaveBeenLastCalledWith(false);
  });

  it('une valeur choisie ailleurs (montant récent) remplace le texte fautif et son message', () => {
    const { onBad, input } = open();
    fireEvent.click(screen.getByRole('button', { name: '40 €' }));
    expect(input.value).toBe('40');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(onBad).toHaveBeenLastCalledWith(false);
  });

  it('champ retiré de l’écran : son erreur ne bloque plus rien', () => {
    const { onBad } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Retirer' }));
    expect(onBad).toHaveBeenLastCalledWith(false);
  });

  it('un vrai 0 s’affiche « 0 », même proposé ; sans valeur, le champ est vide', () => {
    const proposal = { onEmpty: () => {}, onUnreadable: () => {} };
    const { rerender } = render(<NumberInput value={0} onChange={() => {}} proposal={proposal} />);
    const input = screen.getByRole('textbox') as HTMLInputElement;
    expect(input.value).toBe('0');
    rerender(<NumberInput value={Number.NaN} onChange={() => {}} proposal={proposal} />);
    expect(input.value).toBe('');
  });
});
