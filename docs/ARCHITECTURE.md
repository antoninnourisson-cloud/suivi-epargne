# Comment Pécule est fait

Pour comprendre le code avant de le changer. Les règles à ne jamais casser sont dans [MAINTENANCE.md § 1](../MAINTENANCE.md#1-invariants-à-ne-pas-casser), la façon de travailler dans [CONTRIBUTING.md](../CONTRIBUTING.md), les protections dans [SECURITY.md](../SECURITY.md).

## Vue d'ensemble

```mermaid
flowchart LR
  Pages[(GitHub Pages<br/>fichiers statiques)]
  Edge[Cloudflare : DNS, proxy<br/>Worker pecule-edge<br/>en-têtes de sécurité]
  Pages --> Edge

  subgraph Navigateur["Navigateur : PWA React (pecule-app.com)"]
    UI[Écrans React]
    Hook[usePortfolioData<br/>document, synchronisation<br/>et quarantaine]
    Lib[src/lib<br/>calculs purs et testés]
    Local[(Copie locale chiffrée<br/>AES-GCM, IndexedDB)]
    UI --> Hook --> Lib
    Hook <--> Local
  end
  Edge -->|HTML, JS, CSS| UI

  Drive[(Google Drive<br/>suivi_epargne.json)]
  Gemini[Gemini API<br/>fiches de paie, avis d'imposition,<br/>relevés, Demander à Pécule,<br/>veille fiscale en secours]
  SP[service-public.gouv.fr]

  subgraph Worker["Cloudflare Worker (facultatif) : suivi-epargne-api"]
    Auth[Session<br/>refresh token chiffré → jetons 1 h]
    Cron[Cron quotidien 07:00 UTC<br/>rappels → Web Push]
    Watch[Cron du lundi 05:00 UTC<br/>veille fiscale]
    Backup["Sauvegarde de secours<br/>copies chiffrées par l'app"]
    FS[GET /fiscal-sources<br/>cache 3 jours]
    KV[(KV STORE)]
    AI[Workers AI<br/>Llama 3.3 70B]
    Auth --- KV
    Cron --- KV
    Watch --- KV
    Backup --- KV
    FS --- KV
    Watch --> AI
  end

  Hook <-->|lecture et écriture directes| Drive
  UI -->|clé de l'appareil| Gemini
  UI <-->|session| Auth
  UI -->|relevé de la veille| Watch
  UI -->|copie chiffrée| Backup
  UI -->|textes officiels| FS
  FS -->|liste fixe d'URL| SP
  Watch -->|liste fixe d'URL| SP
  Cron -->|lecture seule| Drive
  Cron -.->|chiffré RFC 8291| Push[Services push<br/>FCM, Apple, Mozilla, Windows]
  Push -.-> UI
```

- **Les données financières ne transitent pas en clair par le serveur**, sauf la lecture quotidienne du fichier pour calculer les rappels, dont il ne garde rien. La sauvegarde de secours lui arrive déjà chiffrée, sans la clé.
- **La veille fiscale du serveur** n'envoie à Workers AI que le texte des pages publiques ; le relevé (`fiscal-watch:latest`) est comparé aux paramètres par l'app, jamais appliqué d'office.
- **Le site** est servi par GitHub Pages, derrière le proxy Cloudflare : le Worker `pecule-edge` ([`edge/`](../edge/)) n'ajoute que des en-têtes de sécurité (HSTS, anti-iframe, politique de permissions). L'ancienne adresse github.io redirige vers pecule-app.com.
- **Le cron réutilise le code de l'app** (`src/lib/`, `src/types.ts`, `src/constants.ts`) : une notification dit exactement ce que dit la bannière correspondante.
- **Synchronisation robuste** (moteur `src/lib/sync/engine.ts`, gestes dans `src/hooks/portfolio`, derrière la façade `usePortfolioData`) : contrôle de révision Drive (aucune écriture à l'aveugle), écritures en série, quarantaine locale des modifications non synchronisées, coordination entre onglets, seule une vraie coupure réseau (`NetworkError`, `src/lib/networkError.ts`) est classée « hors ligne » : une autre erreur est un bug et n'ouvre ni bandeau ni nouvel essai ; démarrage hors ligne sur la dernière copie chiffrée (saisies envoyées au retour du réseau, ou choix si Drive a changé), délais maximaux sur les appels réseau, rechargement automatique quand une nouvelle version est déployée (recherchée aussi au retour au premier plan).

Détail du serveur, de ses routes et de son stockage : [worker/README.md](../worker/README.md).

## Modèle de données et invariants

Un seul document JSON (`GlobalAppData`, [`src/types.ts`](../src/types.ts)) : comptes et mouvements, charges, historiques mensuels, fiches de paie, mouvements récurrents, abonnements, dons, paramètres fiscaux (`fiscalConfig`), avantages salariaux, configuration.

| Règle | Où |
|---|---|
| Tout ce qui entre (Drive, import, restauration, autre onglet, Worker) passe par **`migrate()`**. Les champs inconnus sont **conservés**. | [`src/lib/schema.ts`](../src/lib/schema.ts) |
| `APP_SCHEMA_VERSION` n'augmente que si un ancien client deviendrait dangereux. Il refuse alors d'écrire. | `src/lib/schema.ts` |
| **Tout changement de solde** passe par `applyMovement`, `snapshotBalances`, `restoreBalances`. Total = part propre + part des parents, au centime. | [`src/lib/accountOps.ts`](../src/lib/accountOps.ts) |
| `kind` d'un mouvement : aucun (versement réel), `valuation`, `parental`, `adjustment`. **Seul `isSavingsFlow`** décide de ce qui compte comme épargne. | [`src/lib/finance/savings.ts`](../src/lib/finance/savings.ts) |
| Le capital des parents n'est jamais proposé comme source d'un retrait. Ses intérêts reviennent à l'utilisateur. | `src/lib/finance/interest.ts`, `restitution.ts` |
| La clé Gemini ne quitte jamais l'appareil (`withoutDeviceOnlyFields`, ignorée par `canonicalize`). | `src/lib/schema.ts` |
| L'historique explique chaque solde : départ noté + mouvements = solde. Contrôlé après chaque commande dans les tests, et par « Vérifier mes données » dans l'app. | [`src/lib/audit/auditDocument.ts`](../src/lib/audit/auditDocument.ts) |
| Les noms techniques `suivi-epargne` (dépôt, URL, fichier Drive, Worker) ne changent pas. | — |

Liste complète et raisons : [MAINTENANCE.md §1](../MAINTENANCE.md#1-invariants-à-ne-pas-casser).

## Structure du dépôt

| Dossier | Ce qu'on y trouve |
|---|---|
| `src/lib` | règles et calculs, fonctions pures et testées. `schema.ts` : `migrate()`, seule entrée des données. `accountOps.ts` : seule voie pour changer un solde. `clock.ts`, `dates.ts`, `cents.ts`, `money.ts`, `format.ts` : l'heure, les jours, les centimes, l'affichage, un seul endroit chacun. `movementIndex.ts` : mouvements d'une période |
| `src/lib/commands` | opérations qui changent un solde, avec leur annulation exacte |
| `src/lib/finance` | impôt, intérêts, épargne, placement, plan de paie, dons, soldes à une date |
| `src/lib/audit` · `src/lib/sync` · `src/lib/statementFiles` | contrôle du fichier de données ; moteur de synchronisation ; lecture des relevés OFX et CSV |
| `src/components` | un dossier par écran ou par sujet (`dashboard`, `update`, `accounts`, `pilot`, `loan`, `year`, `tax`, `settings`…). `ui` : le kit commun |
| `src/app` | assemblage : session, verrou, navigation, bandeaux, `screens.tsx` (écrans chargés à la demande), `routes` (un fichier par groupe d'écrans), `actions` (ce que font les boutons, par domaine) |
| `src/hooks` · `src/hooks/portfolio` | thème, veille fiscale… ; document, synchronisation, copies locales, derrière `usePortfolioData` |
| `src/services` | Google (`drive`), Gemini, serveur, sauvegarde de secours, notifications, verrou, partage vers Pécule |
| `src/jsx` | JSX de l'app : pose les espaces insécables des textes affichés (`src/lib/typography.ts`) |
| `src/theme/m3.css` · `src/workers` · `src/dev` · `src/test` | couleurs générées ; simulateur hors de l'écran ; données de la démo ; fabriques, données extrêmes et bancs d'essai |
| `public` | icônes, polices, pages publiques, `push-sw.js`, `share-sw.js`, `theme-boot.js` |
| `scripts` | contrôles lancés par la CI (poids, rapidité, documents, serveur et site en ligne) et `m3-theme.mjs`, qui produit les couleurs |
| `e2e` | parcours Playwright ; `fakeDrive.ts` : le faux Drive ; `production.spec.ts` : le build publié ; `mesures` : durées à l'écran, à la demande |
| `worker` · `edge` | serveur ; en-têtes de sécurité du site. Chacun a son `package.json`, ses tests et son `wrangler.toml` |
| `.github/workflows` | `ci.yml`, `deploy.yml`, `monitor.yml` |

## Interface

**Identité visuelle** : Material 3 Expressive, couleur source vert sapin `#14532d` (variante « fidélité »). L'or de la marque, `#fbbf24` (`fill-or`), ne sert qu'aux dessins : le logo, la pousse des bons mois, la fleur de saison. La palette est générée par `npm run theme` (`scripts/m3-theme.mjs` → `src/theme/m3.css`) : seuls les rôles Material sont disponibles en classes (`bg-surface-container`, `text-on-surface-variant`, `text-primary`, `text-inverse-error`…), en clair et en sombre ; aucune échelle Tailwind numérotée (`indigo`, `slate`…) n'est rebranchée. Formes, graisses, élévations et mouvements dans `src/index.css`. Police Google Sans Flex, y compris pour les montants (chiffres de largeur fixe, jamais de police à chasse fixe : `font-mono` pointe vers elle ; un code à recopier lettre par lettre prend `font-code`). Logo vectoriel : `src/components/Logo.tsx`.

**Couleurs de sens : un rôle, un sens.** Déclarés une seule fois dans `scripts/m3-theme.mjs`, en clair, en sombre et pour chaque contraste, avec un conteneur et ses textes (`text-gain`, `bg-attention-container text-on-attention-container`…) :

| Rôle | Ce qu'il dit, et rien d'autre |
|---|---|
| `primary` | la marque, l'action principale, votre épargne, un jalon |
| `gain` · `loss` | argent gagné ou arrivé · perte réelle, solde négatif |
| `parents` (or) | l'argent des parents |
| `attention` (orange) | une échéance proche, une chose à vérifier |
| `projects` (bleu) | l'épargne projets et les envies |
| `error` | une saisie refusée, une panne, une action destructrice |
| `transfers` (gris) | une part qui n'est pas de l'épargne (virements fixes) |

Un conseil ou une information n'a pas de couleur : fond neutre et icône. Un retrait voulu, un prélèvement prévu ou un virement entre deux comptes s'écrit en encre normale avec son signe ; la règle est dans `src/lib/movementTone.ts`, seul juge. Deux parts voisines d'une barre se distinguent aussi sans la couleur (`HATCH`, dans `src/components/ui`). Il n'y a pas de rôle « tertiaire » : une couleur d'accent sans sens finit par en avoir six. `src/lib/themeTokens.test.ts` et `appearance.test.ts` gardent les contrastes (4,5 partout, 7 pour les boutons secondaires, le bouton flottant et l'option choisie) dans tous les thèmes ; `src/components/paletteGuard.test.ts` tient la liste des écrans qui ont droit à l'or et au rouge.

**Aucune couleur brute.** Plus généralement, aucune classe de palette brute (`bg-slate-800`, `text-indigo-700`…), sans exception : le lint (`no-restricted-syntax` dans `eslint.config.js`, chaînes et gabarits de `src`) les refuse pendant l'écriture, et `src/components/paletteGuard.test.ts` vérifie tout `src`, `src/theme/m3.css` et `src/index.css`. En dernier filet, `src/index.css` retire du thème les échelles numérotées de Tailwind (`--color-slate-*: initial`…) : une classe brute qui passerait ne produirait aucun style. Le test vérifie que le lint et ce retrait couvrent toutes les palettes et tous les utilitaires de couleur de la version installée de Tailwind (à relancer après une mise à jour de Tailwind).

**Formes** (`src/components/ui`) :

| Élément | Sert à | Règle |
|---|---|---|
| `HeroCard` | le chiffre de l'écran | un seul par écran |
| `Section` | un titre et une liste | sans cadre ; c'est le cas courant |
| `Card` | ce qui se décide ou se règle | jamais autour d'une simple liste |
| `SheetHeader` | le titre d'une feuille et sa croix | toutes les feuilles ; il reçoit le focus à l'ouverture s'il n'y a pas de champ |
| `Badge` | un état en un ou deux mots | la seule pastille |
| `AmountField` | un montant dans une rangée | avec l'unité et l'erreur |
| `Notice` | une phrase à savoir ici et maintenant, et son geste | `info` neutre, `good` vert, `attention` orange, `error` rouge ; une erreur est annoncée d'office, le reste avec `role="status"` s'il arrive après coup ; `size="lg"` à même la page |
| `StateView` | une liste lue ailleurs (`useLoaded`) | attente, erreur avec « Réessayer », vide, contenu : une panne ne se présente jamais comme « il n'y a rien » |
| `EmptyState` | un écran ou une liste sans rien | ce que l'endroit apporte, et une action |

`src/components/kitGuard.test.ts` refuse un titre de feuille, une pastille, un bandeau, une attente ou un chiffre principal refait à la main ; une exception s'y ajoute avec sa raison. Trois tailles de titre : écran 28 px, feuille 22, carte 16. Les tailles sont en rem et suivent le réglage de texte de l'appareil ; les deux plus grandes s'arrêtent avant le bord de l'écran, un montant ne se coupe pas. Une largeur minimale s'écrit `basis-48 min-w-0`, jamais `min-w-48`, qui déborde quand le texte double. Un nom passe à la ligne (`min-w-0 break-words`), il ne se coupe pas. `e2e/display.spec.ts` passe les 15 écrans à 320 px et avec un texte à 200 %.

**Budget de l'Accueil** : 2,2 écrans, 280 mots et 14 boutons au plus à 412 × 915, et moins de 96 px vides en bas de chaque écran ; `e2e/home-budget.spec.ts` le mesure. Le bouton flottant se pose où il ne cache ni chiffre ni action (`src/lib/clearSpot.ts`).

**Boutons** : `Button` (variantes `filled`, `tonal`, `outlined`, `text`, `danger`), `ui/IconButton` pour une icône seule, `ui/Chip` pour une puce, `ui/SegmentedButton` pour un choix (`width` : à la taille du texte, ou toute la largeur). Tailles : 48 px au téléphone, puis 40 px, ou 32 px en `sm`, dès 640 px de large ; `lg` fait 56 px, à côté d'un champ. Ce sont des minimums : le bouton grandit quand son libellé passe à la ligne, et un écran ne corrige jamais une hauteur (le lint le refuse). Un bouton texte a 12 px de marge intérieure (un `-ml-3` aligne son texte au bord). Restent des `<button>` faits main là où le kit n'a pas d'équivalent : barre et rail de navigation, bouton flottant, en-têtes repliables, lignes de liste cliquables, clavier du code, interrupteur, barres du graphique d'épargne, actions de la notification (surface inversée) et liens en ligne dans une phrase.

**Thème** : « Automatique » (par défaut) suit le réglage clair ou sombre de l'appareil, y compris en direct ; « Clair » et « Sombre » sont des choix explicites, enregistrés seulement quand l'utilisateur les fait (Paramètres, carte « Affichage », ou le bouton soleil/lune de l'en-tête). Règles pures dans `src/lib/theme.ts`, application à la page (classe `dark`, couleur de la barre d'état `meta theme-color` toujours accordée au thème affiché) dans `src/hooks/useTheme.ts`. Avant le démarrage de l'app, `public/theme-boot.js` (petit fichier à part : la CSP interdit un script intégré) pose déjà la classe `dark` selon la même règle, pour éviter un éclair clair ; `src/lib/themeBoot.test.ts` vérifie qu'il décide comme `src/lib/theme.ts`.

**Cibles tactiles** : 48 px au moins au doigt. Sur écran tactile, `src/index.css` étend la zone sensible de tout bouton, interrupteur, onglet ou résumé à 48 px sans changer son aspect ; la classe `touch-target` fait de même pour un lien ou une étiquette cliquable. Un bouton-icône a toujours un libellé (`ui/IconButton`, `aria-label` et infobulle). `e2e/display.spec.ts` vérifie la zone réellement touchable (Accueil et Paramètres, téléphone).

## Déploiement

Avant chaque mise à jour visible, ajoute une entrée **en tête** de [`src/changelog.ts`](../src/changelog.ts) : version `AAAA.MM.JJ` (suffixe `-2`, `-3`… le même jour), titre et 1 à 6 phrases simples. Elle déclenche « Quoi de neuf » et la GitHub Release.

| Workflow | Déclencheur | Rôle |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) · *Vérifications* | PR, chaque lundi à 6 h UTC, et à chaque push sur `main` via `deploy.yml` (une seule fois par push) | lint, mise en forme, types, exports morts (informatif), tests avec seuils de couverture (toute l'app, cœur métier, filets anti-perte), tests de bout en bout Playwright sur le build de production, build publié (tailles dans le résumé) testé tel quel par `e2e/production.spec.ts` puis gardé en artefact `site-dist`, audit du code livré (une faille grave arrête la mise en ligne), audit des outils (informatif) |
| [`deploy.yml`](../.github/workflows/deploy.yml) · *Déploiement* | push sur `main`, ou lancement manuel (Run workflow, *Use workflow from* : `main`, ou un tag pour revenir à une version précédente, sans créer de tag ; voir MAINTENANCE.md § 5) | `ci.yml` une fois, puis ensemble : GitHub Pages (build testé `site-dist` repris sans reconstruire, publié seulement si `/status` du serveur répond), `wrangler deploy` du serveur (`worker/`) et du Worker d'en-têtes `pecule-edge` (`edge/` : HSTS, anti-iframe, cache… devant GitHub Pages), à chaque push : app et serveur toujours accordés. Puis tag `v<version>` et Release avec les puces du changelog (une fois par version) |
| [`monitor.yml`](../.github/workflows/monitor.yml) · *Surveillance* | une fois par jour, à une heure variable (GitHub ne garantit pas l'heure), ou lancement manuel | site (script principal compris : un écran blanc est détecté), pages publiques, serveur (`/status`), deux certificats TLS, HSTS, protections du dépôt ; ouvre/ferme une issue `panne` |

- **App** : l'URL du serveur est dans [`.env.production`](../.env.production). Le commit déployé est injecté au build (`__BUILD_SHA__`).
- **Serveur** : le déploiement est automatique dès que les secrets du dépôt **`CLOUDFLARE_API_TOKEN`** et **`CLOUDFLARE_ACCOUNT_ID`** existent (Settings → Secrets and variables → Actions). Sans eux, le job est sauté, et `npm run deploy` dans `worker/` reste possible. Les secrets du Worker (`GOOGLE_CLIENT_SECRET`, `ENCRYPTION_KEY`, `VAPID_*`, `ALLOWED_EMAILS`) se posent avec `npm run setup-secrets` : voir [worker/README.md](../worker/README.md).
- **Dépendances** : Dependabot propose chaque mois des mises à jour mineures et correctives groupées (app, `worker/`, `edge/`, Actions). Toutes les montées majeures npm se font à la main.
- **Retour arrière, pannes, calendrier fiscal** : [MAINTENANCE.md](../MAINTENANCE.md).
