// @vitest-environment jsdom
/** @jsxImportSource #pecule */
// Le JSX de l'app pose les espaces insécables dans la page, sans toucher aux textes reçus par les composants.
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';

afterEach(cleanup);

const Received: React.FC<{ children: string }> = ({ children }) => <p data-raw={children}>{children}</p>;

describe('textes affichés', () => {
  it('une balise et un fragment', () => {
    const rate = 2.5;
    const { container } = render(
      <p>
        Taux : {rate} %<>, « net » ?</>
      </p>,
    );
    expect(container.textContent).toBe('Taux\u00A0: 2.5\u00A0%, «\u00A0net\u00A0»\u00A0?');
  });

  it('un composant reçoit son texte tel quel ; un attribut n’est pas touché', () => {
    const { container } = render(<Received>Total : 3 €</Received>);
    const p = container.querySelector('p');
    expect(p?.getAttribute('data-raw')).toBe('Total : 3 €');
    expect(p?.textContent).toBe('Total\u00A0: 3\u00A0€');
  });
});
