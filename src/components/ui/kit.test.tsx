// @vitest-environment jsdom
// Le kit commun, pièce par pièce : ce qu'un écran ou un lecteur d'écran doit trouver.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Trash2 } from 'lucide-react';
import { AmountField, Badge, Button, Card, Chip, HeroCard, Section, SegmentedButton, SheetHeader } from './index';

afterEach(cleanup);

describe('SheetHeader', () => {
  it('écrit le titre en h2, l’étape au-dessus, la phrase en dessous, et ferme par la croix', () => {
    const onClose = vi.fn();
    render(<SheetHeader title="Votre prêt" overline="Étape 1 sur 3" subtitle="Une phrase." onClose={onClose} />);
    const title = screen.getByRole('heading', { level: 2, name: 'Votre prêt' });
    expect(title.hasAttribute('data-sheet-title')).toBe(true);
    expect(screen.getByText('Étape 1 sur 3')).toBeTruthy();
    expect(screen.getByText('Une phrase.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Fermer' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('sans fermeture possible, aucune croix', () => {
    render(<SheetHeader title="Deux versions" />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('Badge', () => {
  it('dit son sens par un mot, et le garde en repère pour les parcours', () => {
    render(
      <Badge tone="attention" icon={Trash2}>
        à vérifier
      </Badge>,
    );
    const badge = screen.getByText('à vérifier');
    expect(badge.getAttribute('data-badge')).toBe('attention');
    expect(badge.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
  });
});

describe('AmountField', () => {
  it('a un nom lu, transmet la saisie, signale une erreur et valide par Entrée', () => {
    const onChange = vi.fn(),
      onEnter = vi.fn();
    render(<AmountField label="Montant fait pour Livret A" value="12" onChange={onChange} onEnter={onEnter} invalid />);
    const field = screen.getByRole('textbox', { name: /Montant fait pour Livret A/ });
    expect(field.getAttribute('aria-invalid')).toBe('true');
    fireEvent.change(field, { target: { value: '12,5' } });
    expect(onChange).toHaveBeenCalledWith('12,5');
    fireEvent.keyDown(field, { key: 'a' });
    expect(onEnter).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Enter' });
    expect(onEnter).toHaveBeenCalledTimes(1);
  });
});

describe('Section et Card', () => {
  it('une section titrée est une région nommée, sans cadre ; une carte en a un', () => {
    const { rerender } = render(
      <Section title="Prochaines échéances" action={<span>3</span>}>
        <ul />
      </Section>,
    );
    const region = screen.getByRole('region', { name: 'Prochaines échéances' });
    expect(region.className).not.toMatch(/border|bg-/);
    expect(screen.getByRole('heading', { level: 3, name: 'Prochaines échéances' })).toBeTruthy();
    rerender(<Card title="Décider">…</Card>);
    expect(screen.getByRole('region', { name: 'Décider' }).className).toMatch(/border/);
  });
});

describe('HeroCard', () => {
  it('nomme la région et donne le libellé, le montant et la précision', () => {
    render(<HeroCard regionLabel="Votre épargne" label="Épargne" value="1 200 €" hint="au 31 décembre" />);
    const region = screen.getByRole('region', { name: 'Votre épargne' });
    expect(region.hasAttribute('data-hero')).toBe(true);
    expect(region.textContent).toContain('Épargne');
    expect(region.textContent).toContain('1 200 €');
    expect(region.textContent).toContain('au 31 décembre');
  });
});

describe('Button, Chip et SegmentedButton : hauteurs', () => {
  const classOf = (name: string) => screen.getByRole('button', { name }).className.split(/\s+/);
  it('48 px au téléphone quelle que soit la taille, 56 px à côté d’un champ', () => {
    render(
      <>
        <Button>Moyen</Button>
        <Button size="sm">Petit</Button>
        <Button size="lg">Grand</Button>
        <Chip>Puce</Chip>
      </>,
    );
    for (const name of ['Moyen', 'Petit', 'Puce']) expect(classOf(name)).toContain('min-h-12');
    expect(classOf('Grand')).toContain('min-h-14');
  });
  it('ce sont des minimums : un long libellé fait grandir le bouton au lieu d’être coupé', () => {
    render(
      <>
        <Button size="sm">Bouton</Button>
        <Chip>Puce</Chip>
        <SegmentedButton label="Durée" value="a" onChange={() => {}} options={[{ value: 'a', label: 'Un an' }]} />
      </>,
    );
    for (const name of ['Bouton', 'Puce', 'Un an'])
      expect(classOf(name).filter(c => /^(?:[a-z-]+:)?(?:h-\d+|whitespace-nowrap|truncate)$/.test(c))).toEqual([]);
  });
  it('le choix segmenté prend toute la largeur en parts égales sur demande', () => {
    render(
      <SegmentedButton
        width="full"
        label="Sens"
        value="a"
        onChange={() => {}}
        options={[
          { value: 'a', label: 'Entrées' },
          { value: 'b', label: 'Sorties' },
        ]}
      />,
    );
    expect(screen.getByRole('group', { name: 'Sens' }).className).toContain('w-full');
    expect(classOf('Entrées')).toContain('flex-1');
  });
});
