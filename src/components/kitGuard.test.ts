// @vitest-environment node
// Le kit d'abord (CLAUDE.md § 5) : un titre de feuille, une pastille, un chiffre principal ne se
// redessinent pas à la main. Une exception s'ajoute ici, avec sa raison.
import { describe, expect, it } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const SRC = fileURLToPath(new URL('../', import.meta.url));
const sources = new Map(
  readdirSync(SRC, { recursive: true })
    .map(f => String(f).split(sep).join('/'))
    .filter(f => f.endsWith('.tsx') && !f.endsWith('.test.tsx') && !f.startsWith('components/ui/'))
    .sort()
    .map(f => [f, readFileSync(SRC + f, 'utf8')]),
);
const filesWith = (pattern: RegExp) => [...sources].filter(([, text]) => pattern.test(text)).map(([f]) => f);

/** Titres h2 écrits à la main : ni un écran (`PageHeader`), ni une feuille (`SheetHeader`). */
const OWN_TITLE: Record<string, string> = {
  'app/NoDataScreen.tsx': "titre d'écran masqué, l'état vide parle",
  'components/dashboard/HomeCards.tsx': "accueil d'un premier jour",
  'components/Dialog.tsx': 'boîte de dialogue courte, sans croix',
  'components/ErrorBoundary.tsx': "panne d'un écran",
  'components/lock/ForgotConfirm.tsx': "étape de l'écran de verrouillage",
  'components/lock/ForgotRequest.tsx': "étape de l'écran de verrouillage",
  'components/lock/ResetRequestCard.tsx': "étape de l'écran de verrouillage",
  'components/lock/StrengthenPin.tsx': "étape de l'écran de verrouillage",
  'components/pilot/PayDone.tsx': "fin d'un parcours, titre centré",
  'components/SoloWelcome.tsx': "fin d'un parcours, titre centré",
  'components/year/YearStory.tsx': 'plein écran, pages à feuilleter',
};

/** Où se pose le chiffre principal : un seul par écran. */
const HEROES: Record<string, string> = {
  'components/dashboard/HomeHero.tsx': 'Accueil',
  'components/year/YearInReviewCard.tsx': 'Évolution',
  'components/yield/InterestSummary.tsx': 'Rendement',
};

describe('le kit ne se contourne pas', () => {
  it('un titre de feuille passe par SheetHeader', () => {
    expect(filesWith(/<h2\b/)).toEqual(Object.keys(OWN_TITLE).sort());
  });

  it('un seul chiffre principal par écran', () => {
    expect(filesWith(/<HeroCard\b/)).toEqual(Object.keys(HEROES).sort());
    for (const f of Object.keys(HEROES)) expect(sources.get(f)?.match(/<HeroCard\b/g), f).toHaveLength(1);
    expect(new Set(Object.values(HEROES)).size).toBe(Object.keys(HEROES).length);
  });

  it('une pastille d’état est un Badge', () => {
    // Fond de rôle + coins de 8 px + petit texte : la forme de la pastille, écrite à la main.
    const handMade = filesWith(/<span[^>]*className=(?:"|\{`)(?=[^"`]*rounded-sm)(?=[^"`]*text-xs)(?=[^"`]*px-2)/);
    expect(handMade).toEqual([]);
  });

  it('la place sous le bouton « Mouvement » vient d’AppShell, pas de chaque écran', () => {
    // Ajoutée aussi par l'écran, elle laisse un grand vide dès qu'une carte le suit.
    expect(filesWith(/\bpb-(?:20|24|28)\b/)).toEqual(['app/AppShell.tsx', 'components/BootSkeleton.tsx']);
  });

  it('une largeur minimale ne peut pas dépasser l’écran quand le texte est agrandi', () => {
    // `min-w-48` double avec le texte : 384 px à 200 %. `basis-48 min-w-0` passe à la ligne au même
    // moment, puis accepte de rétrécir.
    expect(filesWith(/flex-1[^"'`]*\bmin-w-(?:[4-9]\d)\b|\bmin-w-(?:[4-9]\d)\b[^"'`]*flex-1/)).toEqual([]);
  });

  it('un écran ne règle ni la hauteur ni la largeur des segments à la place du kit', () => {
    // Le mouvement rapide passe ses quatre choix en grille quand le texte est agrandi : cas unique.
    expect(filesWith(/\[&>button\]:/)).toEqual(['components/QuickAddModal.tsx']);
  });
});
