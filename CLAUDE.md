# Constitution de Pécule

Règles permanentes pour tout travail sur ce dépôt. Elles priment sur la vitesse. Une règle qui ne convient plus se change ici, avec l'accord du propriétaire, jamais en la contournant.

- **Quoi faire ensuite** : [`docs/ROADMAP.md`](docs/ROADMAP.md) · **Pourquoi, avec les preuves** : [`docs/AUDIT.md`](docs/AUDIT.md)
- **Comment l'app vit** (publication, secrets, pannes, calendrier) : [`MAINTENANCE.md`](MAINTENANCE.md) · **Comment tester** : [`CONTRIBUTING.md`](CONTRIBUTING.md)
- **Ce que fait chaque écran** : [`docs/FONCTIONS.md`](docs/FONCTIONS.md) · **Comment c'est fait** : [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) · **Idées déjà refusées** : [`docs/HISTORIQUE.md`](docs/HISTORIQUE.md)

> **« Continue la roadmap »**, « la suite », `/roadmap` : appliquer le [§ 7](#7-reprise-automatique) sans redemander d'instructions.

---

## 1. Contexte et architecture

**Périmètre.** Pécule est une app d'épargne personnelle française, installable sur téléphone (PWA), utilisée surtout sur un Pixel 8 avec Chrome. Elle suit des comptes d'épargne, leurs mouvements, la paie, les projets, l'impôt, et une part d'argent confiée par les parents. Elle ne se connecte à aucune banque et n'enregistre pas chaque dépense. Une seule monnaie : l'euro.

**Pile.** React 19 · TypeScript 6 strict · Vite 8 · Tailwind 4 et Material 3 · Recharts · Vitest 5 · Playwright · Node 24 (`.nvmrc`) · deux Workers Cloudflare · GitHub Pages pour le site.

| Dossier | Rôle |
|---|---|
| `src/lib` | règles et calculs, fonctions pures, sans React |
| `src/lib/commands` | opérations qui changent un solde : pures, testées, annulables |
| `src/lib/schema.ts` | `migrate()`, seule porte d'entrée de toute donnée |
| `src/hooks/portfolio` | document, synchronisation Drive, copies locales |
| `src/services` | Google Drive, serveur, Gemini, chiffrement, notifications |
| `src/app`, `src/components` | assemblage de l'app ; écrans et feuilles |
| `src/components/ui` | kit commun, avec `src/components/Button.tsx` et `NumberInput.tsx` |
| `worker/` | serveur `api.pecule-app.com` : session, rappels, sauvegarde de secours chiffrée, veille fiscale |
| `edge/` | en-têtes de sécurité du site |
| `e2e/` | parcours complets (mode démo et faux Drive) |

**Où vivent les vraies données.** Dans **un seul fichier**, `suivi_epargne.json`, sur le Google Drive du propriétaire. Le téléphone en garde des copies chiffrées ; le serveur ne reçoit que des sauvegardes chiffrées dont il n'a pas la clé. **Le dépôt est public : aucune donnée réelle ne doit y entrer.**

**Commandes.**

| But | Commande |
|---|---|
| Développer, données fictives | `npm run dev`, puis `http://localhost:5173/?demo=1` |
| Types (app, serveur, en-têtes) | `npm run typecheck` |
| Lint, 0 avertissement toléré | `npm run lint` |
| Mise en forme : refaire, contrôler | `npm run format`, `npm run format:check` |
| Exports que plus rien n'utilise | `npm run dead-exports` |
| Montants au centime et liens morts dans les documents | `npm run check:docs` |
| Tests et seuils de couverture | `npm run test:coverage` |
| Rapidité avec 25 000 mouvements, à lancer seul | `npm run bench` |
| Build et poids | `npm run build`, puis `node scripts/check-bundle-size.mjs dist` |
| Parcours complets | `npm run e2e` ; comme la CI : `E2E_TARGET=build npm run e2e` |
| Rejouer à une autre date | `TEST_NOW=2027-01-04T09:00` devant la commande de test |
| Régénérer les couleurs | `npm run theme` |
| Refaire les images de la présentation | `npm run dev`, puis `npm run captures` |

Une série complète est lourde : la lancer seule, et découper les parcours en parties plutôt que d'en sauter.

---

## 2. Protection absolue des données réelles

1. **Jamais de vraies données** dans un test, un jeu d'essai, un document, une capture, un commit ou une question envoyée dehors : ni montant, ni nom, ni adresse, ni fiche de paie, ni avis d'impôt. On travaille en mode démo, en mémoire, ou dans un dossier temporaire ignoré par Git et supprimé ensuite.
2. **Aucun test ne joint un vrai service.** Les parcours importent `test` depuis `e2e/fixtures.ts`, qui coupe le serveur de production ; Drive est toujours le faux (`e2e/fakeDrive.ts`).
3. **Avant toute migration réelle du format** : copie horodatée créée d'office et relue, chemin de retour écrit **et essayé**, fichiers d'exemple de chaque époque verts (`src/lib/__fixtures__`). Sans ces trois points, la migration ne part pas.
4. **`migrate()` est l'unique entrée** (chargement, import, restauration, autre onglet, serveur). Les champs inconnus sont conservés. `APP_SCHEMA_VERSION` n'augmente que si une ancienne version de l'app deviendrait dangereuse.
5. **On ne remplace jamais un document sans mettre de côté celui qui part.** Restaurer, importer ou choisir une version doit pouvoir s'annuler.
6. **Aucun secret dans Git**, ni clé, ni jeton, ni indication permettant d'en retrouver un. Claude ne saisit, ne lit et ne recopie jamais les secrets du propriétaire.
7. **La clé Gemini reste sur l'appareil.** Les prénoms notés dans « Argent avancé » et les envies ne partent jamais chez Gemini. Aucun droit Google supplémentaire sans en parler avant.
8. **Supprimer, écraser, réécrire l'historique Git** : regarder d'abord, demander ensuite.

---

## 3. Politique « Zéro Raccourci »

- **Aucun `TODO`, `FIXME`, texte provisoire ou code en attente** dans un lot rendu. Ce qui reste à faire devient un constat dans `docs/AUDIT.md` et un lot dans `docs/ROADMAP.md`.
- **Aucun `any`, tests compris, aucune conversion de type à l'aveugle, aucun `@ts-ignore`.** Une donnée venue de l'extérieur est contrôlée champ par champ, puis typée. Pas de `!` pour faire taire le compilateur : une valeur sûrement présente se lit avec `must(valeur, 'ce qui est attendu')` (`src/lib/must.ts`), une valeur qui peut manquer se traite. Les données des tests viennent des fabriques de `src/test/factories.ts`.
- **Aucun `eslint-disable` de complaisance.** Une dérogation porte sa raison après `--` et ne vise qu'une ligne.
- **Aucun `catch` muet.** Une erreur est traitée, signalée à l'écran ou notée. L'ignorer exprès passe par `ignore('la raison', repli)` (`src/lib/ignore.ts`) ; le lint refuse le reste. **Une panne ne se présente jamais comme un état normal** : « pas de sauvegarde » et « réseau coupé » sont deux messages.
- **On corrige la cause, pas l'endroit.** Une règle recopiée devient une fonction ; un défaut possible à cinq endroits se corrige aux cinq. Avant de finir, chercher ses jumeaux.
- **Aucun seuil baissé, aucun test affaibli, sauté ou relancé jusqu'au vert.** Un test instable est un défaut.
- **Aucun chiffre inventé.** Taux, plafond, barème et date limite citent leur source officielle, vérifiée le jour même ; pour les taux, contrôler la révision du 1er février **et** celle du 1er août.
- **Dire la vérité dans les bilans** : ce qui a été vérifié, ce qui ne l'a pas été, ce qui a échoué.

---

## 4. Invariants financiers et temporels

### Argent

- **Arithmétique exacte, au centime.** Les calculs se font en centimes entiers ; une division passe par une fonction qui dit où va le centime restant. Jamais de `Math.round(x * 100) / 100` écrit à la main, jamais de comparaison directe entre deux nombres à virgule.
  Ces centimes ont leur type, `Cents` (`src/lib/cents.ts`) : `toCents` à l'entrée, `fromCents` à la sortie, `shareOut` pour répartir. Intérêts et projections restent en nombres réels et s'arrondissent une seule fois, au résultat, avec `round2` (`src/lib/money.ts`). Le lint refuse tout arrondi écrit à la main.
- **Le fichier garde des euros à deux décimales.** On convertit à l'entrée et à la sortie des commandes, nulle part ailleurs.
- **Calculer et afficher sont deux métiers.** Aucun calcul d'argent dans un `.tsx`, aucun texte formaté réutilisé dans un calcul. Tout montant, nombre ou date affiché passe par `src/lib/format.ts`, seul endroit où le lint permet une mise en forme.
- **Centime résiduel explicite.** Une somme répartie totalise exactement le montant de départ, et la règle qui attribue le reste est écrite et testée.
- **Une seule réponse par question.** Le même compte, à la même date, a le même montant au centime sur l'Accueil, le Rendement, l'Évolution, « Votre année », les graphiques, le CSV, le JSON et le résumé donné à Gemini. Un nouveau chiffre réutilise la fonction existante ou la remplace partout.
- **Tout changement de solde passe par `src/lib/accountOps.ts`**, à travers une commande de `src/lib/commands`. Total du compte = part propre + part des parents, toujours.
- **Annuler défait l'opération elle-même**, et elle seule, quoi qu'il se soit passé depuis, ou refuse en disant pourquoi. Une annulation ne s'applique jamais à moitié.
- **Une saisie illisible ou vide est refusée avec une phrase.** Elle ne devient jamais 0 €, ni une autre valeur.

| Mouvement | Marque dans les données | Compte comme épargne ? |
|---|---|---|
| Versement ou retrait réel | pas de `kind` | oui, par `isSavingsFlow`, seul juge |
| **Virement entre deux de vos comptes** | deux moitiés, même `linkId` | la somme fait zéro ; créées, supprimées et corrigées ensemble |
| Intérêts, correction, « Pas de l'épargne » | `adjustment` | non |
| Cours, plus-value, fonds euros | `valuation` | non |
| Part des parents | `parental` | non |
| Argent des parents gardé | deux lignes marquées `kept`, une par part | non : leur part devient la vôtre, le total du compte ne bouge pas |
| Solde d'ouverture | marqué initial | non |
| **Remboursement de frais dans une paie** | `reimbursed` sur la paie | non : retiré du net avant toute répartition, conseil ou comparaison de salaire |
| Argent avancé à quelqu'un | carnet à part | non : ne touche aucun solde |

**Capital des parents** : intouchable, jamais proposé pour un retrait, jamais compté dans l'épargne. Ses intérêts appartiennent à l'utilisateur. Il finit de deux façons, toujours à la main et toujours annulables : **rendu** (il quitte les comptes) ou **gardé** (il devient la part de l'utilisateur, accord du 30 décembre 2026). Tout doit rester juste quand cette part vaut zéro partout.

### Dates

- **Une date comptable est un jour civil, `AAAA-MM-JJ`**, sans heure ni fuseau : mouvement, paie, taux, échéance, ouverture. Elle se lit avec `parseISODate`, s'écrit avec `formatISODay`, se contrôle avec `isISODay`. **Jamais** `toISOString().slice(0, 10)`, qui change de jour la nuit.
- **Un instant technique est en temps universel** : synchronisation, verrou, journal, import. Il ne sert jamais à ranger de l'argent dans un mois ; s'il le faut, le convertir d'abord en jour de Paris avec `parisDayOf`.
- **Un taux se lit au jour demandé**, avec `rateOn` : `interestRate` garde le dernier taux noté, même annoncé pour plus tard. Seules les projections le lisent directement.
- **L'heure se lit seulement dans `src/lib/clock.ts`.** Un calcul reçoit la date en paramètre.
- **À tester d'office** dès qu'une date intervient : 29 février, fins de mois de 28 à 31 jours, 31 décembre et 1er janvier, week-ends et jours fériés, passages à l'heure d'été et d'hiver, app restée ouverte plusieurs jours.

---

## 5. Design system et finition

Direction : **« le carnet calme »** (Plan Directeur, [`docs/AUDIT.md`](docs/AUDIT.md) partie 7, et arbitrages de la feuille de route). Un chiffre par écran, le blanc sépare, une phrase au plus avant d'agir.

- **Rôles et échelles seulement.** Couleurs par rôle Material, produites par `scripts/m3-theme.mjs`, jamais à la main ; tailles, espaces (4, 8, 12, 16, 24, 32) et rayons dans l'échelle. Aucune valeur arbitraire entre crochets quand un rôle existe.
- **Une couleur, un sens** : or pour l'argent des parents, vert pour l'épargne, orange pour une alerte, bleu pour un projet, rouge pour une perte ou une erreur. Jamais la couleur seule : toujours un mot, un signe ou une forme.
- **Le kit d'abord.** Un élément qui existe dans `src/components/ui` ne se redessine pas ; un motif utilisé deux fois y entre.
- **Chiffres et dates en tableau : `tabular-nums`**, alignés à droite, unité insécable. Montants par `MoneyText` ou `format.ts`.
- **Cinq états obligatoires pour tout écran, liste ou feuille**, chacun avec un test :

| État | Ce qu'on attend |
|---|---|
| Attente | forme de l'écran final, sans saut de mise en page |
| Vide | ce que cet endroit apporte, et une action |
| Erreur | ce qui s'est passé, ce qui est protégé, « Réessayer » |
| Nominal | la réponse avant le détail |
| Extrême | nom de 150 caractères, montant à sept chiffres, liste très longue, texte à 200 %, écran de 320 px |

- **Accessibilité WCAG 2.2 AA** : clavier complet, focus visible, posé à l'ouverture et rendu à la fermeture, zones de 48 px, contrastes vérifiés en clair et en sombre, changements annoncés, mouvement réduit respecté.
- **Aucune suppression sans filet** : « Annuler » par défaut, confirmation nommant l'objet quand l'annulation est impossible. Une saisie commencée ne se perd pas en silence.
- **Un bouton inactif dit pourquoi.**
- **Textes** : français, vouvoiement, exemples en euros, pas de jargon, un seul mot par chose ([`docs/LEXIQUE.md`](docs/LEXIQUE.md)). Une phrase au plus avant d'agir ; le reste dans un repli.
- **Téléphone d'abord** : penser et vérifier à 412 px, puis 320 et 360. Ni nouvelle entrée de menu, ni carte permanente de plus sur l'Accueil.

---

## 6. Boucle d'exécution obligatoire

Pour **chaque lot** de `docs/ROADMAP.md`, dans cet ordre, sans en sauter une.

### 6.1 Reconnaissance
Lire **en entier** les fichiers du lot, leurs appelants et leurs tests, ainsi que chaque constat dans `docs/AUDIT.md`. Contrôler que `git status` est propre. Relever la base : `npm run typecheck`, `npm run lint`, `npm run test:coverage`, `npm run build`. Une base rouge se répare d'abord. Reproduire chaque défaut avant d'y toucher ; s'il n'existe plus, l'écrire dans l'audit avec la preuve.

### 6.2 Spécification courte
Quelques lignes dans la discussion : cause racine, invariants touchés (§ 2, 4, 5), fichiers, tests prévus, effet visible. Pas d'attente de validation, sauf arbitrage encore ouvert qui engage le propriétaire, ou geste irréversible.

### 6.3 Implémentation complète
Code, interface et cinq états. Dans le même élan : `docs/FONCTIONS.md`, `README.md`, `MAINTENANCE.md`, `.env.example`, la CI et ce fichier si une règle, une commande ou une variable change. Changement visible : une entrée **en tête** de `src/changelog.ts`.

### 6.4 Verrouillage par les tests
Un test de non-régression **par défaut corrigé**, vu en échec sur l'ancien code puis vert. Des tests pour le cas nominal, les limites d'argent (0, 0,01 €, centime impair, très grand, négatif) et les limites de temps (§ 4). Les tests se placent dans la couche la plus basse qui peut attraper le défaut.

### 6.5 Vérification active et contre-lecture
1. `npm run typecheck`, `npm run lint`, `npm run format:check`, `npm run test:coverage`, `npm run build` **réellement verts**, puis les parcours touchés (`npm run e2e`), et l'essai à l'écran quand quelque chose se voit.
2. Relire **ligne à ligne** `git status` et `git diff` en cherchant à casser son propre travail : cas limite oublié, jumeau non corrigé, lenteur ajoutée, état manquant, texte faux, donnée réelle, fichier de passage.
3. Corriger, puis revérifier.

### 6.6 État et commit atomique
- `docs/ROADMAP.md` : lot coché, tableau de bord, avancement, notes de relais. `docs/AUDIT.md` : constats passés à `[RÉSOLU]`, avec la date et le test qui les protège.
- **Un commit par lot**, qui contient code, tests, docs et feuille de route. Format Conventional Commits, avec le numéro du lot : `fix(clôture): n'enregistrer que les intérêts saisis (lot 1.1)`. Types : `feat`, `fix`, `refactor`, `perf`, `test`, `docs`, `style`, `build`, `ci`, `chore`. `git log --grep "lot 1.1"` retrouve le commit d'un lot ; son numéro s'écrit dans le tableau de bord au commit suivant.
- Un lot trop gros pour rester lisible se coupe en commits verts, nommés `(lot 1.12, 1/3)` ; la case n'est cochée qu'au dernier.
- **Mise en ligne** : pousser sur `main` publie l'app. On le fait selon l'arbitrage ARB-18 une fois qu'il est confirmé ; avant, on demande. Suivre ensuite la CI jusqu'au vert et contrôler l'app en ligne.

---

## 7. Reprise automatique

Dès que le propriétaire demande d'avancer sur la feuille de route :

1. Lire le tableau de bord et les notes de relais de `docs/ROADMAP.md`, puis `git status` et `git log -5`. Un travail commencé et non rendu se reprend avant tout.
2. **Échéances d'abord** : si une date du tableau de bord ou de la section « Échéances datées » approche, le dire en une phrase et faire passer le lot concerné devant.
3. Lire le bloc **Arbitrages**. « Go avec tes choix par défaut » les confirme tous : écrire « confirmé le … » dans la colonne État. Une ligne encore « proposé » n'arrête pas le travail : appliquer le choix par défaut et le rappeler dans le bilan. Exceptions qui exigent une réponse : publier, supprimer, payer, toucher à un compte ou à une protection.
4. Prendre le premier lot `- [ ]` de la phase active, lire ses constats, et dérouler les six étapes du § 6. **Ne pas redemander d'instructions.** Enchaîner jusqu'à la fin de la phase active, un commit par lot.
5. Les gestes marqués « Gestes du propriétaire » ne sont jamais faits à sa place : lui donner les clics exacts, dans le navigateur (il n'utilise pas de terminal), et poursuivre avec ce qui n'en dépend pas.
6. En fin de phase, ou si l'on doit s'arrêter : base verte, notes de relais à jour, et bilan factuel : lots et commits, résultats exacts des vérifications, décisions prises, ce qui n'a pas pu être vérifié, prochain lot prêt.

**S'arrêter et demander** seulement si : une vraie donnée risque d'être perdue, l'audit se révèle faux au point de changer le lot, un arbitrage change ce que l'utilisateur voit de son argent sans choix par défaut écrit, ou une action sort du dépôt.
