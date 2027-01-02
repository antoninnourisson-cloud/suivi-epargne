<div align="center">

<img src="public/pwa-192x192.png" alt="Logo Pécule : une pousse qui sort d'une pièce" width="96" height="96" />

# Pécule

**Faites pousser votre épargne.**

Une app d'épargne personnelle, faite pour les règles françaises.
Vos données tiennent dans **un seul fichier, sur votre propre Google Drive**.

[![Vérifications](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/ci.yml/badge.svg)](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/ci.yml)
[![Déploiement](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/deploy.yml/badge.svg)](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/deploy.yml)
[![Surveillance](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/monitor.yml/badge.svg)](https://github.com/antoninnourisson-cloud/suivi-epargne/actions/workflows/monitor.yml)
[![Licence : AGPL v3](https://img.shields.io/badge/licence-AGPL%20v3-blue)](LICENSE)

[**Ouvrir l'app**](https://pecule-app.com/) ·
[Présentation](https://pecule-app.com/presentation.html) ·
[Nouveautés](https://github.com/antoninnourisson-cloud/suivi-epargne/releases) ·
[Guide d'utilisation](https://github.com/antoninnourisson-cloud/suivi-epargne/wiki) ·
[Confidentialité](https://pecule-app.com/confidentialite.html) ·
[Contact](mailto:contact@pecule-app.com)

<img src="public/presentation/accueil.jpg" alt="L'Accueil : votre épargne, sa courbe sur un an et ce qu'il y a à faire" width="240" />
<img src="public/presentation/ma-paie.jpg" alt="Ma paie : ce qui va sur chaque compte quand la paie arrive" width="240" />
<img src="public/presentation/besoin.jpg" alt="« J'ai besoin d'argent » : sur quel compte le prendre, et ce que ça coûte" width="240" />

<sub>Captures du mode démo : tous les chiffres sont inventés.</sub>

</div>

## Ce que fait l'app

Pécule suit des comptes d'épargne (livrets réglementés, PEA, assurance vie, PEE, PER, crypto…), répartit la paie quand elle arrive, et prévient des dates qui comptent : révision des taux, plafonds, déclaration de revenus.

- **Aucune banque connectée.** Vous notez vos soldes, ou vous faites lire un relevé.
- **Aucune base de données.** Tout tient dans `suivi_epargne.json`, sur votre Drive. L'app ne voit que les fichiers qu'elle a créés.
- **Rien ne s'applique sans vous.** Un taux trouvé en ligne, un relevé lu, une échéance : l'app propose, vous validez.
- **Un serveur facultatif** garde la session Google, envoie les rappels et range une sauvegarde chiffrée dont il n'a pas la clé.

La liste complète, écran par écran : [docs/FONCTIONS.md](docs/FONCTIONS.md).

## Démarrer en local

Il faut [Node.js](https://nodejs.org/) 24 ou plus (version exacte dans [`.nvmrc`](.nvmrc)) et Chrome 111 ou plus récent.

```bash
git clone https://github.com/antoninnourisson-cloud/suivi-epargne.git
cd suivi-epargne
npm ci
npm run dev
```

Ouvrez ensuite <http://localhost:5173/?demo=1>. Le **mode démo** charge des données fictives : ni compte Google, ni serveur, et rien n'est écrit sur Drive.

### Variables

Aucune n'est nécessaire pour la démo. Pour les changer, copiez [`.env.example`](.env.example) sous le nom `.env.development.local`, que Git ignore.

| Variable | Rôle | Sans elle |
|---|---|---|
| `VITE_GOOGLE_CLIENT_ID` | client OAuth de votre projet Google Cloud, pour se connecter à Drive | celui de Pécule |
| `VITE_BACKEND_URL` | adresse du serveur : session durable, rappels, sauvegarde de secours | pas de serveur, tout se passe dans le navigateur |

Ces deux valeurs sont publiques : elles se lisent dans l'app publiée. Les vrais secrets sont chez Cloudflare, jamais dans le dépôt. Brancher son propre Google et son propre serveur : [CONTRIBUTING.md](CONTRIBUTING.md#se-connecter-à-un-vrai-google-drive).

### Commandes

| Commande | Rôle |
|---|---|
| `npm run dev` | développer, sur <http://localhost:5173> |
| `npm run typecheck` | types de l'app, du serveur et des en-têtes |
| `npm run lint` | règles de code et d'accessibilité |
| `npm run format` · `npm run format:check` | mise en forme : refaire, contrôler |
| `npm test` · `npm run test:watch` | tests, une fois ou en continu |
| `npm run test:coverage` | tests et seuils de couverture |
| `npm run e2e` | parcours complets dans Chrome ; `E2E_TARGET=build` pour les jouer sur le build de production |
| `npm run bench` | rapidité avec 25 000 mouvements, comparée à un témoin |
| `npm run build` · `npm run preview` | construire l'app, puis la servir en local |
| `npm run check:docs` | documents : aucun montant réel, aucun lien mort |
| `npm run dead-exports` | exports que plus rien n'utilise |
| `npm run theme` | régénérer les couleurs Material |
| `npm run captures` | refaire les images de la présentation, app lancée avec `npm run dev` |

`npm run typecheck` et `npm test` demandent aussi les dépendances des deux serveurs : `npm ci --prefix worker` et `npm ci --prefix edge`, une fois.

## Comment c'est fait

```mermaid
flowchart LR
  App["App (navigateur)<br/>React, calculs, copie chiffrée"]
  Drive[("Google Drive<br/>suivi_epargne.json")]
  Site["Site<br/>GitHub Pages derrière Cloudflare"]
  Serveur["Serveur facultatif<br/>Cloudflare Worker"]
  Gemini["Gemini<br/>avec votre clé"]

  Site -->|fichiers de l'app| App
  App <-->|lit et écrit| Drive
  App <-->|session, sauvegarde chiffrée| Serveur
  Serveur -->|lit une fois par jour| Drive
  Serveur -.->|rappels| App
  App -->|documents à lire, questions| Gemini
```

React 19, TypeScript strict, Vite, Tailwind 4 et Material 3, Recharts ; Vitest et Playwright ; deux Workers Cloudflare.

| Dossier | Ce qu'on y trouve |
|---|---|
| [`src/lib`](src/lib) | règles et calculs : fonctions pures, sans React |
| [`src/components`](src/components) · [`src/app`](src/app) | écrans et feuilles ; assemblage de l'app |
| [`src/hooks/portfolio`](src/hooks/portfolio) · [`src/services`](src/services) | document et synchronisation ; Drive, serveur, Gemini, chiffrement |
| [`worker`](worker) · [`edge`](edge) | serveur ; en-têtes de sécurité du site |
| [`e2e`](e2e) | parcours complets, en mode démo ou contre un faux Drive |

Schéma détaillé, modèle de données et mise en ligne : [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Documents

| Vous voulez… | Lisez |
|---|---|
| savoir ce que fait chaque écran | [docs/FONCTIONS.md](docs/FONCTIONS.md) |
| savoir quel mot employer dans un écran | [docs/LEXIQUE.md](docs/LEXIQUE.md) |
| comprendre le code | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| proposer un changement, lancer les tests | [CONTRIBUTING.md](CONTRIBUTING.md) |
| voir ce qui vient ensuite, et pourquoi | [docs/ROADMAP.md](docs/ROADMAP.md), [docs/AUDIT.md](docs/AUDIT.md) |
| voir ce que vaut la version 1.0 : notes, mesures, limites | [docs/RECETTE-V1.md](docs/RECETTE-V1.md) |
| faire vivre l'app : pannes, échéances, invariants | [MAINTENANCE.md](MAINTENANCE.md) |
| installer ou comprendre le serveur | [worker/README.md](worker/README.md) |
| signaler une faille, connaître les protections | [SECURITY.md](SECURITY.md) |
| retrouver ce qui a été fait ou refusé avant décembre 2026 | [docs/HISTORIQUE.md](docs/HISTORIQUE.md) |

## Installer l'app sur son téléphone

- **Android** : dans Chrome, menu, puis *Installer l'application*.
- **iPhone** : dans Safari, *Partager*, puis *Sur l'écran d'accueil*. Les notifications ne marchent que dans l'app installée.

L'app publiée est réservée à son propriétaire. La [présentation](https://pecule-app.com/presentation.html) et le mode démo sont ouverts à tous.

## Contribuer

Pécule est un projet personnel. Les signalements et les idées sont bienvenus dans les [issues](https://github.com/antoninnourisson-cloud/suivi-epargne/issues/new/choose) ou à [contact@pecule-app.com](mailto:contact@pecule-app.com), **sans aucune donnée réelle**. Avant une pull request : [CONTRIBUTING.md](CONTRIBUTING.md) et le [code de conduite](CODE_OF_CONDUCT.md).

## Licence et crédits

[AGPL-3.0-or-later](LICENSE) : vous pouvez utiliser, modifier et redistribuer le code. Une version modifiée, **même proposée en ligne**, se publie sous la même licence, avec son code. Le nom « Pécule » et le logo ne sont pas couverts : une version modifiée porte un autre nom.

Conception et développement : Antonin Nourisson. Règles fiscales : [service-public.gouv.fr](https://www.service-public.gouv.fr/). Police : [Google Sans Flex](https://fonts.google.com/specimen/Google+Sans+Flex) (SIL Open Font License). Icônes : [Lucide](https://lucide.dev/). Couleurs : [material-color-utilities](https://github.com/material-foundation/material-color-utilities).

<sub>Pécule n'est pas un conseiller financier : ses calculs sont des estimations, à vérifier auprès des sources officielles.</sub>
