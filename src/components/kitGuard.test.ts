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
  'components/GuidedTour.tsx': "étape du parcours guidé, en tête d'un écran",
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

/** Textes qui peuvent se couper, et où ils se lisent en entier. Ailleurs, un nom passe à la ligne. */
const OWN_CUT: Record<string, string> = {
  'components/BottomNav.tsx': "texte à 200 % : le titre de l'écran ouvert le redit",
  'components/Donations.tsx': '« Modifier » montre le nom entier',
  'components/StatementColumns.tsx': "aperçu d'un relevé, que la personne a sous les yeux",
  'components/Toast.tsx': "trois lignes, puis l'écran concerné",
  'components/settings/SettingsCard.tsx': 'résumé : la carte ouverte dit tout',
};

/** Fonds de sens (orange, rouge, vert) posés hors du kit : tout autre message passe par `Notice` ou `Badge`. */
const OWN_CONTAINER: Record<string, string> = {
  'app/AppShell.tsx': 'entrée active du menu',
  'components/Agenda.tsx': "icône ronde d'une échéance, par nature",
  'components/BottomNav.tsx': 'entrée active de la barre',
  'components/Button.tsx': 'variante du bouton',
  'components/ErrorBoundary.tsx': "icône ronde d'un écran en panne",
  'components/Journal.tsx': 'mouvement cherché avec la loupe, dans la liste',
  'components/Payslips.tsx': 'fiche utilisée, dans la liste',
  'components/SoloWelcome.tsx': "chiffres d'une fin de parcours",
  'components/SplitProjectionCard.tsx': 'meilleure répartition, parmi plusieurs',
  'components/ask/AskPecule.tsx': 'champ qui ouvre la question',
  'components/motivation/MilestonesSheet.tsx': 'jalon atteint, dans la liste',
  'components/pilot/PayDone.tsx': "chiffres d'une fin de parcours",
  'components/settings/DisplaySection.tsx': 'choix sélectionné',
  'components/settings/SettingsCard.tsx': "icône ronde d'une carte",
  'components/year/YearInReviewSheet.tsx': "étiquettes d'une page de « Votre année »",
  'components/year/YearStory.tsx': 'pages à feuilleter',
};

/** `LoadFailure` seul : la panne d'une partie, quand le reste de l'endroit sert encore. */
const OWN_FAILURE: Record<string, string> = {
  'components/settings/cloud/CloudBackupPanel.tsx': "l'état de la sauvegarde reste affiché sans la liste des copies",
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

  it('un bandeau est un Notice', () => {
    expect(filesWith(/\bbg-(?:attention|error|secondary)-container\b/)).toEqual(Object.keys(OWN_CONTAINER).sort());
    // Une seule pièce de ce nom : les Paramètres ont eu la leur.
    expect(filesWith(/\b(?:const|function) Notice\b/)).toEqual([]);
  });

  it('une liste lue ailleurs passe par StateView', () => {
    expect(filesWith(/<LoadFailure\b/)).toEqual(Object.keys(OWN_FAILURE).sort());
    // L'attente d'un écran entier a sa propre forme.
    expect(filesWith(/aria-label="Chargement"/)).toEqual(['app/screens.tsx']);
  });

  it('la place sous le bouton « Mouvement » vient d’AppShell, pas de chaque écran', () => {
    // Ajoutée aussi par l'écran, elle laisse un grand vide dès qu'une carte le suit.
    expect(filesWith(/\bpb-(?:20|24|28)\b/)).toEqual(['components/BootSkeleton.tsx']);
    // Ce qui flotte se pose sur la barre, zone de gestes comprise (AUDIT-UI-24).
    expect(filesWith(/\bfixed [^"'`]*(?<!:)bottom-(?:1[6-9]|2\d|\[calc\(\d)/)).toEqual([]);
    expect(filesWith(/\bpb-\[calc\(var\(--bottom-bar/)).toEqual(['app/AppShell.tsx']);
  });

  it('un texte coupé a un endroit où le lire en entier (AUDIT-UX-11)', () => {
    expect(filesWith(/[\s"'`](?:truncate|line-clamp-\d)\b/)).toEqual(Object.keys(OWN_CUT).sort());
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
