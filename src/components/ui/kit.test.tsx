// @vitest-environment jsdom
// Le kit commun, pièce par pièce : ce qu'un écran ou un lecteur d'écran doit trouver.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Trash2 } from 'lucide-react';
import {
  AmountField,
  Badge,
  Button,
  Card,
  Chip,
  EmptyState,
  HeroCard,
  Notice,
  Section,
  SegmentedButton,
  SheetHeader,
  StateView,
} from './index';
import type { Loaded } from '../../hooks/useLoaded';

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

describe('Notice', () => {
  it('une erreur est annoncée d’office ; les autres tons seulement sur demande', () => {
    const { rerender } = render(<Notice tone="error">Envoi impossible.</Notice>);
    expect(screen.getByRole('alert').textContent).toBe('Envoi impossible.');
    for (const tone of ['info', 'good', 'attention'] as const) {
      rerender(<Notice tone={tone}>À savoir.</Notice>);
      expect(screen.queryByRole('alert')).toBeNull();
      expect(screen.queryByRole('status')).toBeNull();
    }
    rerender(
      <Notice tone="attention" role="status">
        À vérifier.
      </Notice>,
    );
    expect(screen.getByRole('status').getAttribute('data-notice')).toBe('attention');
  });
  it('montre le titre, le texte et l’action ; l’icône n’est pas lue, et s’enlève', () => {
    const onClick = vi.fn();
    const { container, rerender } = render(
      <Notice title="Deux versions" action={<Button onClick={onClick}>Comparer</Button>}>
        Choisissez celle à garder.
      </Notice>,
    );
    expect(screen.getByText('Deux versions')).toBeTruthy();
    expect(screen.getByText('Choisissez celle à garder.').tagName).toBe('P');
    expect(container.querySelector('svg')?.getAttribute('aria-hidden')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Comparer' }));
    expect(onClick).toHaveBeenCalledTimes(1);
    rerender(<Notice icon={null}>Sans icône.</Notice>);
    expect(container.querySelector('svg')).toBeNull();
  });
  it('un titre de section garde son niveau', () => {
    render(<Notice title={<h2>Retrait demandé</h2>} />);
    expect(screen.getByRole('heading', { level: 2, name: 'Retrait demandé' }).closest('p')).toBeNull();
  });
  it('un mot de 150 lettres se coupe au lieu de déborder', () => {
    const word = 'a'.repeat(150);
    render(<Notice>{word}</Notice>);
    expect(screen.getByText(word).parentElement?.className).toMatch(/min-w-0.*break-words/);
  });
});

describe('StateView', () => {
  const view = (of: Loaded<string[]>, onRetry = vi.fn()) => (
    <StateView
      of={of}
      onRetry={onRetry}
      failed={e => `Liste illisible : ${e instanceof Error ? e.message : '?'}.`}
      empty="Aucun appareil."
    >
      {list => (
        <ul>
          {list.map(x => (
            <li key={x}>{x}</li>
          ))}
        </ul>
      )}
    </StateView>
  );
  it('attente : annoncée, sans rien affirmer', () => {
    render(view({ state: 'loading' }));
    expect(screen.getByRole('status', { name: 'Chargement' }).getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByText('Aucun appareil.')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });
  it('erreur : dit ce qui manque, jamais « vide », et « Réessayer » garde la place du clavier', () => {
    const onRetry = vi.fn();
    const { container, rerender } = render(view({ state: 'failed', error: new Error('réseau') }, onRetry));
    expect(screen.getByRole('status').textContent).toBe('Liste illisible : réseau.');
    expect(screen.queryByText('Aucun appareil.')).toBeNull();
    const retry = screen.getByRole('button', { name: 'Réessayer' });
    retry.focus();
    fireEvent.click(retry);
    expect(onRetry).toHaveBeenCalledTimes(1);
    rerender(view({ state: 'loading' }, onRetry));
    expect(document.activeElement).toBe(container.firstElementChild);
  });
  it('vide : une phrase, ou un état vide complet avec son action', () => {
    render(view({ state: 'ready', value: [] }));
    expect(screen.getByText('Aucun appareil.')).toBeTruthy();
    expect(screen.queryByRole('list')).toBeNull();
    cleanup();
    render(
      <StateView
        of={{ state: 'ready', value: { total: 0 } }}
        onRetry={vi.fn()}
        failed="Illisible."
        isEmpty={v => v.total === 0}
        empty={<EmptyState icon={Trash2} title="Rien ici" action={<Button>Ajouter</Button>} />}
      >
        {v => v.total}
      </StateView>,
    );
    expect(screen.getByText('Rien ici')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Ajouter' })).toBeTruthy();
  });
  it('contenu : la liste seule', () => {
    render(view({ state: 'ready', value: ['Téléphone', 'Ordinateur'] }));
    expect(screen.getAllByRole('listitem').map(li => li.textContent)).toEqual(['Téléphone', 'Ordinateur']);
    expect(screen.queryByRole('status')).toBeNull();
  });
  it('sans phrase de vide, le contenu dit lui-même ce qu’il en est', () => {
    render(
      <StateView of={{ state: 'ready', value: [] as string[] }} onRetry={vi.fn()} failed="Illisible.">
        {list => <p>{list.length} copie</p>}
      </StateView>,
    );
    expect(screen.getByText('0 copie')).toBeTruthy();
  });
});
