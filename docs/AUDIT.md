# Audit v1.0 de Pécule

> **Date** : 24 décembre 2026 · **Code audité** : commit `3bc3df1` (branche `rituels`), version affichée `2026.12.24-13`
> **Règle du jour** : lecture seule. Aucun fichier de l'application, aucun test, aucune configuration n'a été modifié.
> **Suite** : chaque constat est rattaché à un lot de [`docs/ROADMAP.md`](ROADMAP.md). Les règles de travail sont dans [`CLAUDE.md`](../CLAUDE.md).

**Lire ce document.** Un constat a un identifiant fixe (`AUDIT-FIN-01`), une sévérité, une preuve (fichier et ligne, ou sortie de commande), une cause et une remédiation. Son statut passe de `[OUVERT]` à `[RÉSOLU]` avec le commit qui le ferme. Une évolution écartée par l'arbitrage passe à `[NON RETENU]`, sans code. Un identifiant ne se réutilise jamais. Un défaut découvert plus tard s'ajoute à la fin de sa famille. Les numéros de ligne sont ceux du commit audité : depuis la remise en forme du lot 2.1, les lire avec `git show 3bc3df1:chemin`.

| Sévérité | Sens |
|---|---|
| `[P0 - Bloquant Prod / Risque Données]` | l'app tombe ou perd des données si l'on ne fait rien |
| `[P1 - Dette Majeure]` | montant faux, donnée perdue ou panne masquée dans un cas réaliste |
| `[P2 - Craft & Polish Pro]` | défaut borné, dette ou finition en dessous du niveau professionnel |
| `[P3 - Évolution Produit]` | amélioration, évolution ou défaut théorique |

**Sommaire** : [1. Synthèse](#1-synthèse) · [2. Méthode et mesures](#2-méthode-et-mesures) · [3. Ce qui est solide](#3-ce-qui-est-solide-à-ne-pas-abîmer) · [4. Argent, bugs et cas limites](#4-pilier-1--exactitude-financière-bugs-et-cas-limites) · [5. Architecture et volume](#5-pilier-2--ingénierie-architecture-et-tenue-à-grande-échelle) · [6. Sécurité et résilience](#6-pilier-3--sécurité-confidentialité-et-résilience) · [7. Direction artistique](#7-pilier-4--direction-artistique-design-system-et-expérience) · [8. Dépôt](#8-pilier-5--hygiène-du-dépôt-et-écosystème) · [9. Produit](#9-pilier-6--critique-produit-et-évolutions) · [10. Table des constats](#10-table-de-tous-les-constats)

---

## 1. Synthèse

**Verdict.** Le cœur de Pécule est sain : l'arithmétique est juste au centime sur des centaines de milliers d'opérations tirées au hasard, l'écriture vers Drive est l'une des parties les mieux protégées, et la sécurité du serveur est au-dessus de ce qu'on attend d'une app personnelle. Mais l'app n'est pas prête pour une v1.0. Les défauts sont **aux bords** : l'annulation, la clôture de l'année, les saisies vides ou illisibles, la restauration d'une copie, et une panne d'hébergement datée que la surveillance ne voit pas. L'interface est propre et accessible, mais bavarde et sans hiérarchie.

### Notes sur 10

| Pilier | Note | Pourquoi |
|---|---|---|
| 1. Exactitude financière, bugs et cas limites | **6** | Aucun écart sur 120 000 opérations, mais 33 constats P1 : annulations dans le désordre, clôture de l'année, restitution après le 1er janvier, impôt du PEA, saisies avalées |
| 2. Ingénierie, architecture et tenue au volume | **7** | Calculs purs et testés (3 231 tests), un seul point de modification des soldes. Écrans de 500 à 900 lignes, règles recopiées, écran figé à chaque ajout dès quelques milliers de mouvements |
| 3. Sécurité, confidentialité et résilience | **7** | Sessions liées à l'appareil, chiffrement authentifié, imports bornés. Certificat bloqué, pannes comptées comme des réussites, ancienne clé au statut inconnu |
| 4. Direction artistique, design system et expérience | **6** | Thème soigné, contrastes conformes, clavier et lecteur d'écran bien traités. Cartes toutes identiques, ambre à six sens, Accueil de près de quatre écrans |
| 5. Hygiène du dépôt et écosystème | **7** | CI sérieuse, actions épinglées, retour arrière. Pas de formateur, README de 54 Ko en retard, deux feuilles de route |
| 6. Produit | **7** | Rare app d'épargne française sans connexion bancaire ni compte tiers. Un mouvement ne se corrige pas, la recherche s'arrête à mi-chemin, les textes prennent la place des chiffres |
| **Ensemble** | **6,5** | Fiable au quotidien, pas encore au niveau « strictement professionnel » |

### Les cinq risques majeurs

1. ✅ *Réglé le 25 décembre 2026, certificat valable jusqu'au 25 mars 2027.* **Le site peut devenir inaccessible le 31 décembre 2026 à 14 h 49** (AUDIT-RES-01, P0). Le certificat servi par GitHub expire et son renouvellement est bloqué. La surveillance regarde un autre certificat et reste au vert.
2. ✅ *Réglé le 25 décembre 2026 (lot 1.1 pour la clôture, lot 1.2 pour la restitution).* **La clôture de l'année, ouverte le 1er janvier 2027, peut fausser les soldes de plusieurs façons** (AUDIT-FIN-01 à 06, AUDIT-DATA-06, P1) : intérêts enregistrés sans avoir été saisis, comptés deux fois, proposés avant impôt ; champ vidé enregistré à 0 €. La restitution datée du 2 janvier ou après perd les intérêts de 2026 dans le relevé (AUDIT-FIN-07).
3. ✅ *Réglé le 28 décembre 2026 (`6b03bd7`, lot 1.4).* **« Annuler » n'est exact que pour la dernière opération** (AUDIT-DATA-01 et 02, P1). Annuler dans le désordre fait revenir un dépôt annulé, ou fait disparaître la moitié d'un virement : 2 000 € de patrimoine en moins dans l'essai, sans message.
4. ✅ *Réglé le 31 décembre 2026 (lot 1.12 pour la restauration, lot 1.13 pour la mémoire pleine).* **Restaurer une copie peut perdre des données** (AUDIT-DATA-07 à 10, P1) : écrasement sans mise de côté, copie restaurée mais jamais enregistrée, dernière copie complète remplacée par un fichier vide, saisie non protégée quand le stockage est plein.
5. ✅ *Réglé le 31 décembre 2026 (lots 1.12, 1.13 et 1.14).* **Des pannes se présentent comme des situations normales** (AUDIT-BUG-04, AUDIT-RES-02, AUDIT-BUG-03, P1) : « aucune sauvegarde » quand le réseau manque, tournée de rappels « réussie » quand Google refuse le jeton, enregistrement bloqué sans message quand Drive se tait.

### Répartition des 213 constats

| Pilier | P0 | P1 | P2 | P3 | Total |
|---|---|---|---|---|---|
| 1. Argent, bugs, cas limites |  | 33 | 58 | 11 | 102 |
| 2. Architecture et volume |  |  | 16 | 2 | 18 |
| 3. Sécurité et résilience | 1 | 2 | 9 | 1 | 13 |
| 4. Direction artistique et usage |  |  | 56 | 7 | 63 |
| 5. Dépôt |  |  | 7 | 3 | 10 |
| 6. Produit |  |  |  | 7 | 7 |
| **Ensemble** | **1** | **35** | **146** | **31** | **213** |

Au départ, 197 constats : 211 observations relues une à une, dont les doublons ont été fusionnés, et 16 constats ajoutés à la synthèse. Trois constats P3 ajoutés le 25 décembre 2026 : AUDIT-FIN-33 (repéré pendant le lot 1.1), AUDIT-UX-32 et AUDIT-PROD-07 (demandes du propriétaire). Un constat P2 ajouté le même jour : AUDIT-DATA-20, trouvé par la contre-lecture du lot 1.1. Un constat P3 ajouté le 30 décembre 2026 : AUDIT-FIN-34, trouvé par la contre-lecture du lot 1.15. Quatre autres le même jour : AUDIT-FIN-35 à AUDIT-FIN-38, trouvés pendant le lot 1.7. Deux constats P3 ajoutés le 31 décembre 2026 : AUDIT-UI-26 et AUDIT-FIN-39, trouvés pendant le lot 2.4. Quatre constats P3 de plus le même jour, trouvés par les comparaisons à grande échelle des lots 5.2 et 5.3 : AUDIT-FIN-40 à AUDIT-FIN-42 et AUDIT-DATA-22.

---

### Relecture du 30 décembre 2026 : lots 1.2, 1.4 et 1.5, déjà en ligne

Relecture contradictoire du code publié. Défauts nés des lots ou oubliés par eux, reproduits puis corrigés le jour même (« relecture des lots 1.2 à 1.5 » dans l'historique Git) :

| Défaut | Gravité | Correction | Protégé par |
|---|---|---|### Contre-audit du 2 janvier 2027 (lot 5.5)

Relecture du code sans lire d'abord les conclusions ci-dessus, et installation dans un dossier vide en suivant seulement le README : installation, démo, types, lint, 5 735 tests et build réussis. Aucun secret actif, aucune donnée réelle, aucune faille connue dans les dépendances. Défauts trouvés, reproduits puis corrigés :

| Défaut | Gravité | Correction | Protégé par |
|---|---|---|---|
| Clôture de l'année : « Voir votre année » n'ouvrait pas le bilan quand l'écran mettait un peu de temps à charger (l'année était écrite dans l'adresse, que la fermeture de la feuille efface) | moyenne | la demande attend en mémoire (`yearRequest.ts`) | `YearInReviewCard.test.tsx`, `e2e/year-closing.spec.ts` |
| Retour juste après un changement d'écran y renvoyait aussitôt | moyenne | un écran choisi n'est plus remplacé par le dernier écran enregistré (`useAppNavigation.ts`) | `useAppNavigation.test.tsx`, `e2e/back-gesture.spec.ts` |
| Barème de l'impôt 2027 absent, publié par service-public.gouv.fr | moyenne | barème ajouté, proposé et jamais appliqué d'office | `finance.test.ts`, `fiscalWatch.test.ts` |
| Code faux tapé avec une horloge en avance : des heures d'attente une fois l'heure corrigée | faible | l'attente ne compte que le temps écoulé (`appLockService.ts`) | `appLockService.test.ts` |
| À l'ouverture, le texte s'affichait avec la police de l'appareil puis se recalait : l'écran de connexion bougeait | faible | police demandée avec la page (`index.html`) | `e2e/five-states.spec.ts` |
| Dix commentaires placés au-dessus de la mauvaise fonction | faible | remis à leur place | relecture |

---|
| Annuler « Tout est fait » après avoir décoché une ligne laissait le compte courant faux | élevée | `undoWithReading` (`commands/pay.ts`) remet le constat à sa place avant d'annuler, ou refuse | `pay.test.ts` |
| Paie supprimée puis ressaisie le même mois : annuler la première touchait la seconde | élevée | même mouvement de constat exigé | `pay.test.ts`, `invariants.test.ts` (graine 1933) |
| Fiche d'un compte : changer seulement la part des parents changeait le total | élevée | `mergeTouchedOnExisting` garde le total de la banque | `movements.test.ts`, `invariants.test.ts` |
| Décocher une ligne recalculait tout le constat : un virement « Déjà enregistré » était compté deux fois | moyenne | seul le montant de la ligne est déplacé | `pay.test.ts` |
| Annuler changeait un solde relu à la banque depuis, oubliait étiquettes, frais et versements cumulés d'un type changé | moyenne | refus avec la raison ; liste des champs contrôlée par le compilateur (`ACCOUNT_FIELDS`) | `accountOps.test.ts` |
| « Actualiser » avec un relevé plus ancien qu'un mouvement déjà noté créait un faux retrait | moyenne | même règle que l'import (`olderThanBalance`), renvoi vers la clôture | `draft.test.ts` |
| Montant ambigu (« 1.250 ») effacé de l'écran, puis ancien montant enregistré (avance, envie, plafond) ; bouton gris sans raison (fiche d'un compte) | moyenne | `NumberInput` garde le texte fautif, prévient quand l'erreur cesse ; chaque formulaire refuse et dit pourquoi | `NumberInput.test.tsx`, `WishSheet.test.tsx`, `advances.test.tsx`, `QuickAddModal.test.tsx`, `Yield.test.tsx`, `AccountForm.types.test.tsx` |
| Clôture : « Versements 2026 » à 0 € s'affichait vide | moyenne | un vrai 0 s'écrit, « pas de valeur » vaut `NaN` | `YearClosingSheet.test.tsx` |

Corrigé par le lot 1.7 : le solde de départ de « Votre année » 2027 comptait les intérêts de 2026 une seconde fois quand ils sont saisis en janvier. Corrigé par le lot 1.9 : le plan solo, les jalons et l'alerte « livret plein » comptaient un dépôt de trop une fois la paie du mois enregistrée (`depositLeftThisMonth`). La fenêtre de ±31 jours qui reconnaît une restitution dans un relevé n'a plus d'objet si la part des parents est conservée (accord du 30 décembre 2026).

## 2. Méthode et mesures

**Lecture.** Tous les fichiers de `src/`, `worker/` et `edge/` ont été lus en entier, par neuf lectures parallèles (argent, règles de dates et de paie, règles fiscales et de clôture, synchronisation, serveur, trois lots d'écrans, dépôt). Lus en partie seulement : les feuilles de style générées par `npm run theme`, certains parcours e2e et les déclarations de types des scripts.

**Contradiction.** Chaque constat a été repris par un second lecteur chargé de le réfuter : aucun n'a été réfuté, 29 ont été nuancés, plusieurs ont changé de sévérité. Les constats P1 ont ensuite été relus dans le code une troisième fois. La mention « reproduit » signifie qu'un essai exécuté montre le défaut ; « lu dans le code » signifie qu'il est établi par lecture.

**Scripts.** Les scripts de mesure étaient jetables et ne sont pas dans le dépôt. Ceux qui méritent de rester sont demandés comme tests dans chaque constat.

**Données.** Aucune donnée réelle n'a été ouverte. Les montants cités viennent du mode démo ou d'exemples construits. Les défauts de sécurité non corrigés sont décrits sans mode d'emploi, car le dépôt est public.

### Diagnostics exécutés sur `3bc3df1`

| Vérification | Commande | Résultat |
|---|---|---|
| Types : app, serveur, en-têtes | `tsc --noEmit` (racine, `-p worker`, `-p edge`) | 0 erreur |
| Lint | `eslint . --max-warnings=0` | 0 erreur, 0 avertissement |
| Tests et couverture | `npm run test:coverage` | 276 fichiers, **3 231 tests réussis** ; lignes 90,83 %, branches 82,73 %, fonctions 81,05 %, instructions 87,68 % |
| Build de production | `vite build` dans un dossier temporaire | réussi |
| Poids | `check-bundle-size.mjs` | fichier principal 277,73 Ko (plafond 350), démarrage 643,14 Ko en 21 fichiers (plafond 800) |
| Dépendances | `npm audit` | app : 1 élevée et 5 modérées ; serveur : 3 élevées ; en-têtes : 3 élevées. **Toutes dans les outils**, aucune dans le code livré |
| Versions en retard | `npm outdated` | ESLint 9 → 10 et TypeScript 6 → 7, tous deux bloqués par des extensions |
| Secrets dans l'historique | `git log -p --all` | une ancienne clé (AUDIT-SEC-01), rien d'autre |
| Parcours de bout en bout | non relancés aujourd'hui | dernière série complète sur le même code : 216 réussis, 8 sautés ; dernière CI verte |

### Tenue au volume

Version de production, faux Drive en mémoire, processeur ralenti quatre fois pour approcher un téléphone. L'ordinateur servait à autre chose en même temps : ce sont des ordres de grandeur.

| Mouvements | Taille du fichier | Ouverture | Plus long blocage : ouverture | retour à l'Accueil | recherche | ajout |
|---|---|---|---|---|---|---|
| 25 | 7 Ko | 6,0 s | 1,01 s | 0,89 s | 0,10 s | 0,43 s |
| 2 500 | 311 Ko | 9,4 s | 1,04 s | 1,43 s | 0,09 s | 1,53 s |
| 25 000 | 3 064 Ko | 20,3 s | 3,96 s | 2,22 s | 0,24 s | 2,36 s |

Au-delà d'environ 1,9 Mo, la protection locale des saisies ne fonctionne plus (AUDIT-DATA-10).

### Taille du code

816 fichiers suivis. Calculs (`src/lib`) 17 400 lignes, écrans (`src/components`) 19 500, services 3 600, hooks 3 500, assemblage (`src/app`) 2 500, serveur 4 000, tests unitaires 37 400. Fichiers les plus longs hors tests : `src/changelog.ts` 895, `worker/src/reminders.ts` 689, `src/lib/finance/capitalTax.ts` 645, `src/components/AssistantPilot.tsx` 623, `src/types.ts` 553, `src/components/pilot/PayReceivedSheet.tsx` 548.

### Ce qui n'a pas été vérifié

- Le mode de chiffrement réellement réglé chez Cloudflare (lu dans la documentation du projet).
- Les performances et le lecteur d'écran sur le vrai téléphone.
- Le temps de calcul de la tâche quotidienne sur les machines de Cloudflare.
- La validité de l'ancienne clé Gemini, volontairement non testée.
- Le contenu du fichier Drive réel, volontairement non ouvert : les traces éventuelles des défauts passés ne sont donc pas connues (AUDIT-DATA-12).

---

## 3. Ce qui est solide, à ne pas abîmer

Ces points ont été cherchés comme des défauts et ont tenu. Toute correction doit les laisser intacts.

**Argent**
- Total égal à votre part plus celle des parents, au centime, après chaque commande et chaque annulation : 0 écart sur 120 000 pas aléatoires (`src/lib/accountOps.ts`).
- Annulation immédiate exacte : 10 891 annulations de la dernière opération, 0 différence.
- Répartition de la paie au centime sur 20 000 tirages, centime résiduel attribué explicitement (`src/lib/finance/placement.ts:113`) ; plafonds du LEP, du Livret A, du LDDS et du CEL jamais dépassés.
- Impôt de retrait fini, jamais négatif, jamais supérieur au retrait, sur 80 405 cas ; divisions par zéro écartées.
- Règle des quinzaines juste ; restitution au 1er janvier 2027 juste au centime ; capital des parents jamais proposé au retrait.
- Virement interne entre deux comptes existants jamais compté comme épargne.

**Dates**
- Lecture et écriture des dates civiles en heure locale ; écarts en jours insensibles à l'heure d'été ; 29 février géré.
- Fenêtres de paie : 4 620 enchaînements de 2026 à 2032, ni trou ni chevauchement. Paie avancée au dernier jour ouvré.
- Même calcul côté app et côté serveur pour les rappels, au jour de Paris.

**Données et synchronisation**
- Une seule écriture à la fois, révision contrôlée avant et historique vérifié après ; conflit montré, jamais résolu en silence.
- `migrate()`, point d'entrée unique ; champs inconnus conservés ; fichiers d'exemple par époque du format.
- Import limité à 10 Mo, structure contrôlée, état remplacé mis de côté.

**Sécurité**
- Jetons de session hachés, preuve signée par appareil, chiffrement AES-256-GCM au repos, liste d'adresses fermée par défaut.
- Aucun `innerHTML`, `dangerouslySetInnerHTML` ni `eval`. Export CSV protégé contre l'injection de formules (`src/lib/csv.ts`).
- Données envoyées à Gemini construites par liste blanche, sans prénoms, ni notes, ni libellés.

**Interface**
- Toutes les paires de texte mesurées dépassent 4,5 de contraste, en clair et en sombre. Chiffres à largeur fixe partout (`src/index.css:165`).
- Fenêtres : focus gardé dedans, reste de la page inerte, geste Retour d'Android, clavier à l'écran compensé.
- Graphiques accompagnés d'une phrase et d'un tableau. Décalage de mise en page nul. Mouvement réduit respecté.

**Dépôt**
- Actions GitHub épinglées par empreinte, permissions minimales, version testée égale à version publiée, retour arrière prévu.
- Aucun `TODO`, `FIXME` ni `@ts-ignore` ; un seul `any` hors tests, justifié.

---

## 4. Pilier 1 : exactitude financière, bugs et cas limites

Devises : l'app ne gère que l'euro, et refuse un relevé dans une autre monnaie (`src/lib/statementFiles/ofx.ts:69`). Aucun défaut relevé. Montants nuls, négatifs, infinis ou illisibles : refusés par les commandes (dépôt, virement, actualisation, paie) ; les défauts viennent des champs qui ne passent pas par elles.

### Exactitude des montants

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-FIN-01](#audit-fin-01) | P1 | Clôture : « Enregistrer mes saisies » enregistre aussi les intérêts calculés que vous n'avez pas tapés, et marque le solde comme vérifié | 1.1 |
| [AUDIT-FIN-02](#audit-fin-02) | P1 | Clôture : la coche « Déjà enregistrés » est ignorée, les intérêts sont ajoutés une seconde fois au solde | 1.1 |
| [AUDIT-FIN-03](#audit-fin-03) | P1 | Clôture : intérêts notés en janvier, puis solde bancaire du 31 décembre saisi : comptés deux fois, et en épargne | 1.1 |
| [AUDIT-FIN-04](#audit-fin-04) | P1 | Livret bancaire, CEL et PEL : intérêts proposés avant impôt, alors que la banque crédite le net | 1.1 |
| [AUDIT-FIN-05](#audit-fin-05) | P1 | Clôture : toute correction positive depuis le 31 décembre passe pour « intérêts enregistrés » | 1.1 |
| [AUDIT-FIN-06](#audit-fin-06) | P1 | Clôture d'un placement : « Versements 2026 » déduit les retraits, d'où de faux versements | 1.1 |
| [AUDIT-FIN-07](#audit-fin-07) | P1 | Restitution datée du 2 janvier 2027 ou après : les intérêts 2026 offerts disparaissent du relevé, et l'écran conseille d'attendre le 1er janvier 2028 | 1.2 |
| [AUDIT-FIN-08](#audit-fin-08) | P1 | Évolution : dès la restitution aux parents, le chiffre de tête annonce une grosse perte en rouge alors que votre part augmente | 1.2 |
| [AUDIT-FIN-09](#audit-fin-09) | P1 | Fiche d'un compte : baisser « Votre part » crée du capital des parents, sans champ visible en mode solo | 1.2 |
| [AUDIT-FIN-12](#audit-fin-12) | P1 | Supprimer un retrait (ou un virement sortant) d'un placement gonfle ses versements cumulés : l'impôt affiché devient trop bas | 1.7 |
| [AUDIT-FIN-13](#audit-fin-13) | P1 | PEA de moins de 5 ans : l'impôt d'un retrait partiel est très sous-estimé, car la clôture rend tout le gain imposable | 1.7 |
| [AUDIT-FIN-14](#audit-fin-14) | P1 | Un nouveau plafond légal accepté dans la veille fiscale n'atteint jamais les comptes existants | 1.7 |
| [AUDIT-FIN-15](#audit-fin-15) | P1 | Un transfert d'un PER vers un autre est compté comme un versement déductible | 1.7 |
| [AUDIT-FIN-16](#audit-fin-16) | P1 | Supprimer un livret vidé par virement transforme ce virement en épargne nouvelle (« Placé », bon mois, taux d'épargne) | 1.8 |
| [AUDIT-FIN-17](#audit-fin-17) | P1 | La trajectoire et « livret plein dans X mois » ignorent « Repartir de zéro » | 1.8 |
| [AUDIT-FIN-18](#audit-fin-18) | P1 | « Avant la paie » : un virement coché après le solde noté disparaît du calcul, le plus bas annoncé est trop haut | 1.9 |
| [AUDIT-FIN-19](#audit-fin-19) | P1 | Les mois d'avant le premier versement comptent comme des mois à 0 € : taux d'épargne et fourchette du simulateur faux la première année | 1.8 |
| [AUDIT-FIN-10](#audit-fin-10) | P2 | Plan solo : les intérêts de l'année écoulée et les versements d'ici la restitution manquent | 1.2 |
| [AUDIT-FIN-11](#audit-fin-11) | P2 | Intérêts d'un compte ajouté en cours d'année : la part des parents compte depuis le 1er janvier, et une date d'ouverture inconnue ampute l'année | 1.2 |
| [AUDIT-FIN-20](#audit-fin-20) | P2 | Décocher une ligne ou supprimer la paie après « Tout est fait » fait baisser le patrimoine : l'argent ne revient pas sur le compte courant | 1.4 |
| [AUDIT-FIN-21](#audit-fin-21) | P2 | Plafonds légaux du PEL et du PEA absents de la répartition de la paie | 1.7 |
| [AUDIT-FIN-22](#audit-fin-22) | P2 | Corriger les « Versements cumulés » dans la fiche d'un placement crée une épargne fictive, sans le dire | 1.7 |
| [AUDIT-FIN-23](#audit-fin-23) | P2 | Deux calculs du solde à une date passée : « Votre année » et l'archive annuelle se contredisent | 1.7 |
| [AUDIT-FIN-24](#audit-fin-24) | P2 | Paie avec frais remboursés : corriger le montant d'après la fiche ne met plus à jour « ce qui restait avant la paie » | 1.9 |
| [AUDIT-FIN-25](#audit-fin-25) | P2 | « Votre année » : la note « vos mouvements n'expliquent pas… » s'affiche à cause des intérêts et des cours pourtant enregistrés | 1.8 |
| [AUDIT-FIN-26](#audit-fin-26) | P2 | Simulateur : un achat est payé avec de l'argent bloqué (compte à terme, PEL de moins de 4 ans, compte marqué « bloqué ») | 1.9 |
| [AUDIT-FIN-27](#audit-fin-27) | P2 | Bilan du mois et repères de la courbe : le compte courant passe pour un retrait d'épargne | 1.8 |
| [AUDIT-FIN-28](#audit-fin-28) | P2 | Veille fiscale : un changement de taux du barème est proposé sans être montré, et un barème ancien ou incomplet est accepté | 1.7 |
| [AUDIT-FIN-29](#audit-fin-29) | P2 | Rituel de paie : si l'épargne saisie est trop haute, Pécule dit qu'il manque de l'argent « pour les virements fixes » | 1.9 |
| [AUDIT-FIN-30](#audit-fin-30) | P2 | Pilotage : passer sur « Brut mensuel » change le salaire, et vider le net enregistre un brut négatif | 1.5 |
| [AUDIT-FIN-31](#audit-fin-31) | P2 | Deux fiches de paie d'un même mois ne sont jamais additionnées : courbe fausse, fausse hausse de salaire, paie sous-estimée | 1.9 |
| [AUDIT-FIN-32](#audit-fin-32) | P2 | Rendement : taux et plafonds écrits en dur dans les textes, et colonne « Si tout retiré » trompeuse | 1.7 |
| [AUDIT-FIN-33](#audit-fin-33) | P3 | Intérêts de l'année affichés avant impôt dans « Votre année », le résumé donné à Gemini et les rappels du serveur | 1.7 |
| [AUDIT-FIN-34](#audit-fin-34) | P3 | Paie déclarée après un prélèvement du mois : il est retiré deux fois de l'argent à répartir | 1.9 |
| [AUDIT-FIN-35](#audit-fin-35) | P3 | Noter un retrait sur un PEA de moins de 5 ans ne dit pas que le plan se ferme | 4.2 |
| [AUDIT-FIN-36](#audit-fin-36) | P3 | Évolution : le repère « Livret A plein » disparaît si la loi relève ensuite le plafond | 3.4 |
| [AUDIT-FIN-37](#audit-fin-37) | P3 | Assurance vie en fonds euros : les prélèvements sociaux retenus chaque année par l'assureur ne sont pas retirés des intérêts affichés | 1.10 |
| [AUDIT-FIN-38](#audit-fin-38) | P3 | « Votre année 2025 » : les intérêts d'avant 2026 sont calculés avec les prélèvements sociaux de 2026 | 1.10 |
| [AUDIT-FIN-39](#audit-fin-39) | P3 | Corriger ensemble les deux parts d'un compte pouvait dater une correction un jour trop tard | 2.4 |
| [AUDIT-FIN-40](#audit-fin-40) | P3 | Un versement dont le libellé parle d’intérêts compte à la fois comme épargne et comme intérêts | 4.2 |
| [AUDIT-FIN-41](#audit-fin-41) | P3 | « Votre année » pouvait afficher 1 € de moins sur le total mis de côté | 5.2 |
| [AUDIT-FIN-42](#audit-fin-42) | P3 | Le résumé donné à Gemini comptait déjà un mouvement daté de plus tard | 5.2 |

<a id="audit-fin-01"></a>

#### AUDIT-FIN-01 · `[P1 - Dette Majeure]` · Clôture : « Enregistrer mes saisies » enregistre aussi les intérêts calculés que vous n'avez pas tapés, et marque le solde comme vérifié

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (seul ce qui est tapé ou coché est enregistré ; bouton inactif sinon, avec la raison ; protégé par `yearClosingRegression.test.ts` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/yearClosingSheet.ts:167-184`, `src/lib/commands/balances.ts:104-107`, `src/components/year/YearClosingSheet.tsx:151-161`, `src/lib/yearClosingSheet.ts:215-219`, `src/components/year/YearClosingSheet.test.tsx:172-181`, `src/lib/yearClosingSheet.ts:167`, `src/lib/yearClosingSheet.ts:178`, `src/components/year/YearClosingSheet.tsx:148`, `src/components/year/YearClosingSheet.tsx:510`
- **Preuve** : Mesure, seul le Livret A est rempli (312,40 € et « Inchangé »), le LDDS n'est pas touché : « Soldes de 2 comptes et intérêts de 2 comptes enregistrés », LDDS 12 180 €, balanceCheckedAt 2026-12-31, mouvement « Intérêts 2026 » 180. Mesure sans aucune saisie : deux comptes modifiés et étape « soldes » : true « Tous vos soldes ont été vérifiés depuis le 31 décembre. »
- **Conséquence** : Début janvier, l'utilisateur reporte le Livret A et garde le LDDS pour le lendemain. Un seul « Enregistrer » ajoute 180 € d'intérêts calculés au LDDS, le note « vérifié au 31 décembre » et ferme la ligne : si la banque a crédité 176 €, l'écart ne sera plus jamais proposé (choix assumé dans yearClosing.ts:208-210). L'objectif 2027 prérempli (9 252 € dans l'exemple) part aussi sans avoir été touché. Dès l'ouverture, le bouton est actif sans aucune saisie, alors que la pastille de l'étape affiche « À faire ».
- **Cause racine** : Deux définitions de « saisi » : stepFilledOnScreen exige une saisie (ou un passage sur le champ), closingSheetInput prend la valeur préremplie par défaut ; planBalanceUpdate date ensuite le constat du solde même sans confirmation. C'est contraire à la règle « rien n'est enregistré sans validation humaine ».
- **Remédiation cible** : N'enregistrer un intérêt que si drafts.credited contient le compte (touché, y compris « touchSame »), si « Inchangé » est coché ou si un solde est tapé. Ne pas avancer balanceCheckedAt quand seul l'intérêt est saisi. N'envoyer l'objectif que s'il a été touché, ou l'annoncer par un bouton propre.
- **Tests attendus** : closingSheetInput avec des brouillons vides : `updates` vide. Deux livrets, un seul rempli : une seule mise à jour. Test d'interface : bouton désactivé à l'ouverture. Le test existant « objectif prérempli » ne vérifie que le second argument de onRecord : vérifier aussi le premier.
- **Nuance** : L'objectif annuel prérempli n'est pas en cause : l'enregistrer tel quel est un choix voulu et testé (YearClosingSheet.test.tsx:186-196).

<a id="audit-fin-02"></a>

#### AUDIT-FIN-02 · `[P1 - Dette Majeure]` · Clôture : la coche « Déjà enregistrés » est ignorée, les intérêts sont ajoutés une seconde fois au solde

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (la coche écarte tout intérêt, même tapé, et la feuille le dit ; si aucun mouvement n'est ces intérêts, elle pose la question ; « Ce sont ces intérêts » règle le cas compte par compte ; protégé par `yearClosingRegression.test.ts`, `yearClosingReadings.test.ts`, `yearClosingQuestions.test.ts`, `yearClosingToday.test.ts`, `yearClosingCredit.test.ts` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/yearClosingSheet.ts:100-102`, `src/lib/yearClosingSheet.ts:162-168`, `src/lib/yearClosingSheet.ts:176-182`, `src/lib/yearClosing.ts:279-288`, `src/components/year/YearClosingSheet.tsx:180-200`
- **Preuve** : yearClosingSheet.ts:101 `done: !pending` ne regarde pas CLOSING_CHECKS.interest ; ligne 167 `read(drafts.credited[a.id] ?? creditedText(interestLine.computed))`. Mesure : « étape faite : true coche : true | ligne : {computed: 150, done: false} » puis « objectif seul enregistré → Solde de 1 compte et intérêt de 1 compte enregistrés | solde 10300 au lieu de 10150 ».
- **Conséquence** : Livret A de 10 000 € à 1,5 %. Le 4 janvier 2027, l'utilisateur note les 150 € d'intérêts par un mouvement « Virement banque » : 10 150 €. Dans la clôture, il coche « Déjà enregistrés » (l'aide dit : « Cochez si vous avez déjà saisi ces intérêts dans un mouvement »). L'étape passe à « faite » et se replie, son champ n'est plus visible. Il enregistre ensuite son objectif 2027 : Pécule ajoute « Intérêts 2026 » 150 € et le livret passe à 10 300 €. La saison de clôture ouvre le 1er janvier 2027.
- **Cause racine** : La coche manuelle vit dans la liste des étapes (yearClosing), mais la feuille de saisie recalcule « à enregistrer » compte par compte sans la lire, puis enregistre toute ligne non faite avec le montant calculé.
- **Remédiation cible** : Dans buildClosingSheet, considérer une ligne d'intérêts comme faite si l'étape « interest » est cochée à la main. Dans closingSheetInput, ne jamais produire d'intérêts pour une étape faite. À corriger avant le 1er janvier 2027.
- **Tests attendus** : yearClosingSheet.test.ts : coche « interest » posée et aucune saisie, donc `updates` vide ; même cas avec un solde tapé, donc aucun mouvement d'intérêts. YearClosingSheet.test.tsx : cocher, saisir l'objectif, enregistrer, le solde ne bouge pas.
- **Nuance** : Le défaut n'apparaît que si les intérêts ont été notés sous un libellé qui ne contient pas « intérêts ». La puce « Intérêts » de l'ajout rapide, Actualiser, l'import d'un relevé et une correction sont reconnus. Le message de fin annonce les intérêts enregistrés et « Annuler » existe, d'où P1 et non P0. Même ligne de code que AUDIT-FIN-01.

<a id="audit-fin-03"></a>

#### AUDIT-FIN-03 · `[P1 - Dette Majeure]` · Clôture : intérêts notés en janvier, puis solde bancaire du 31 décembre saisi : comptés deux fois, et en épargne

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (intérêts et corrections de janvier reconnus dans le solde du 31 décembre, solde relu en janvier jamais déplacé, question quand un mouvement noté depuis est déjà cet argent ; protégé par `yearClosingRegression.test.ts`, `yearClosingReadings.test.ts`, `yearClosingQuestions.test.ts` et `yearClosingToday.test.ts`, `yearClosingCredit.test.ts`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/yearClosingSheet.ts:86`, `src/lib/yearClosingSheet.ts:103`, `src/lib/yearClosingSheet.ts:176`, `src/lib/yearClosing.ts:195-201`
- **Preuve** : Mesure : « Dépôt Intérêts 2026 daté du 5 janvier | ligne solde faite: false proposé 10000 | intérêts faits: true -> 10300, [2027-01-05 Intérêts 2026 150 épargne, 2026-12-31 Actualisation (+) 150 épargne] ». Même résultat (10 300 €) avec une correction de +150 € du 5 janvier. Avec le dépôt daté du 31 décembre : 10 150 €, correct.
- **Conséquence** : Livret A de 10 000 €. L'utilisateur voit 150 € d'intérêts le 5 janvier et les note par un dépôt « Intérêts 2026 » : 10 150 €. La clôture dit « intérêts enregistrés » mais propose un solde au 31 décembre de 10 000 €. Il tape le chiffre du relevé, 10 150 € : Pécule ajoute 150 € de plus. Le livret affiche 10 300 € et les 150 € comptent comme argent mis de côté.
- **Cause racine** : L'étape des intérêts accepte un mouvement daté jusqu'au 31 mars comme intérêts de l'année écoulée, mais le solde au 31 décembre exclut tout mouvement daté après cette date. Les deux lectures du même mouvement se contredisent.
- **Remédiation cible** : Calculer le solde au 31 décembre de la feuille en réintégrant les mouvements que recordedInterest a reconnus comme intérêts de l'année, ou les redater au 31 décembre lors de l'enregistrement. Partager une seule fonction « mouvements d'intérêts de l'année » entre les deux étapes.
- **Tests attendus** : yearClosingSheet.test.ts : dépôt d'intérêts du 5 janvier, solde proposé 10 150 €, et saisie de 10 150 € sans aucun mouvement créé. Même cas avec une correction.
- **Nuance** : Le dépôt « Intérêts 2026 » fait par l'ajout rapide est bien hors épargne (src/lib/commands/quickAdd.ts:27). C'est le second mouvement, « Actualisation (+) », qui compte à tort en épargne. Le solde final faux est exact.

<a id="audit-fin-04"></a>

#### AUDIT-FIN-04 · `[P1 - Dette Majeure]` · Livret bancaire, CEL et PEL : intérêts proposés avant impôt, alors que la banque crédite le net

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (proposition après impôt et prélèvements sociaux, écrite comme telle ; protégé par `yearClosingRegression.test.ts` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts:30-32`, `src/lib/finance/interest.ts:373-389`, `src/lib/yearClosing.ts:220-226`, `src/lib/yearClosingSheet.ts:26`, `src/lib/yearClosingSheet.ts:100-102`, `src/components/update/draft.ts:89-91`, `src/lib/accountTypes.ts:70-72`
- **Preuve** : Mesure, 10 000 € placés : Livret bancaire 2 % proposé 200 (net 137,20) ; Livret bancaire 3 % proposé 300 (net 205,80) ; CEL 1,5 % proposé 150 (net 102,90) ; PEL récent 1,75 % proposé 175 (net 120,05). Le net vient de netAnnualRate, la fonction de l'app. interestGap répond alors « 62,80 € de moins que prévu. Causes possibles : un retrait en milieu de quinzaine, ou un taux changé en cours d'année. » Aucun test sur ces types.
- **Conséquence** : Livret bancaire de 10 000 € à 2 %. En janvier, la clôture et « Actualiser » proposent 200 € ; la banque a versé 137,20 €. Validé tel quel, le livret affiche 10 200 € au lieu de 10 137,20 €. Si l'utilisateur corrige, l'app met en cause un retrait ou un taux, jamais l'impôt. Dans « Actualiser », une hausse de 200 € dont 62,80 € versés serait classée entièrement en intérêts. La fiche du même compte dit pourtant « retenus par la banque ».
- **Cause racine** : computeAccruedInterest calcule des intérêts avant impôt, ce qui convient aux livrets exonérés ; la proposition de janvier est étendue à des comptes imposés sans passer par la fiscalité du compte.
- **Remédiation cible** : Dans suggestCreditedInterest et closingInterestRows, appliquer la fiscalité du compte (même calcul que netAnnualRate) pour les types imposés, ouverture et ancienneté du PEL comprises. Afficher « après impôt et prélèvements sociaux » et ajouter cette cause au texte d'écart.
- **Tests attendus** : suggestCreditedInterest : Livret bancaire 10 000 € à 2 % donne 137,20 € ; CEL et PEL selon la date d'ouverture ; Livret A inchangé à 150 € pour 1,5 %. Même valeur dans la feuille de clôture.
- **Nuance** : Vrai tel quel pour la clôture. Dans « Actualiser », la part d'intérêts est limitée à la hausse réelle (src/components/update/draft.ts:89-91) : l'erreur n'y apparaît que si la hausse dépasse le net.

<a id="audit-fin-05"></a>

#### AUDIT-FIN-05 · `[P1 - Dette Majeure]` · Clôture : toute correction positive depuis le 31 décembre passe pour « intérêts enregistrés »

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (seul un libellé ou une marque d'intérêts vaut « enregistrés », jamais un virement entre deux comptes ; protégé par `yearClosingRegression.test.ts`, `yearClosingReadings.test.ts`, `yearClosingQuestions.test.ts` et `yearClosingToday.test.ts`, `yearClosingCredit.test.ts`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/yearClosing.ts:195-201`, `src/lib/yearClosing.ts:223-227`, `src/lib/yearClosingSheet.ts:101`
- **Preuve** : Mesure : correction de +1 000 € du 4 janvier → { expected: 150, pending: null, recorded: 1000 }, étape faite, « Livret A : 1 000,00 € : enregistrés ». Correction de 0,50 € au 31 décembre → recorded 0.5, pending null, alors qu'« Actualiser » propose encore 149,50 €.
- **Conséquence** : Le 31 décembre, l'utilisateur corrige son Livret A de 0,50 € depuis la fiche du compte. En janvier, la clôture affiche « 0,50 € : enregistrés » : les 150 € d'intérêts ne sont plus demandés, le livret reste 149,50 € trop bas et l'année paraît complète. « Actualiser », au même moment, propose encore 149,50 €.
- **Cause racine** : recordedInterest additionne tous les mouvements « correction » et « variation de valeur », quel que soit leur libellé. La règle « dès qu'un montant est là, c'est fait » (voulue pour de vrais intérêts) s'applique donc à n'importe quelle correction.
- **Remédiation cible** : Ne tenir la ligne pour faite que si le mouvement a un libellé d'intérêts, ou mieux, un marqueur propre posé par « Actualiser », la clôture et la lecture de relevé. Pour les autres corrections, garder la proposition diminuée du montant, comme « Actualiser ».
- **Tests attendus** : yearClosing.test.ts : correction de 0,50 € sans libellé d'intérêts, donc ligne à faire ; « Intérêts 2026 » de 148 €, donc ligne faite (test existant conservé).

<a id="audit-fin-06"></a>

#### AUDIT-FIN-06 · `[P1 - Dette Majeure]` · Clôture d'un placement : « Versements 2026 » déduit les retraits, d'où de faux versements

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (versements bruts, retraits affichés à part, versement ou solde initial noté en trop corrigé à sa date ; protégé par `yearClosingRegression.test.ts`, `yearClosingReadings.test.ts`, `yearClosingQuestions.test.ts`, `yearClosingToday.test.ts`, `yearClosingCredit.test.ts` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/yearClosingSheet.ts:88-91`, `src/lib/yearClosingSheet.ts:172-174`, `src/components/year/YearClosingSheet.tsx:322-325`, `src/services/geminiService.ts:401`, `src/components/NumberInput.tsx:51`, `src/components/NumberInput.tsx:74-86`
- **Preuve** : Mesure : « versements 2026 affichés 700 », puis saisie du relevé (1 200 € versés, valeur 5 850 €) → « Versement (+) 500 épargne », « Valorisation (-) 350 », versements cumulés 6 000 au lieu de 5 500. Mesure : champ prérempli -300 ; valeur 0 après passage dans le champ → « Versement (+) 300 », contrat de 4 700 € porté à 5 000 €.
- **Conséquence** : Assurance vie : 1 200 € versés et 500 € retirés en 2026. Le champ « Versements 2026 » affiche 700 €, le relevé de l'assureur dit 1 200 €. L'utilisateur corrige (ou « Lire le relevé » le fait, sa consigne demande le total des versements) : Pécule crée un versement de 500 € qui n'a pas eu lieu et transforme un gain de 150 € en perte de 350 €. Si les retraits dépassent les versements (200 € versés, 500 € retirés), entrer dans le champ puis en sortir suffit : -300 devient 0 et 300 € de versement apparaissent.
- **Cause racine** : Le champ porte le nom des versements bruts du relevé mais contient versements moins retraits ; sa borne à 0 modifie en silence une valeur négative.
- **Remédiation cible** : Calculer depositsOf avec les seules entrées d'épargne, comme le relevé. Afficher à part les retraits de l'année s'il y en a. Comparer la saisie à ce total brut.
- **Tests attendus** : yearClosingSheet.test.ts : 1 200 € versés et 500 € retirés, champ à 1 200 €, saisie de 1 200 € sans mouvement de versement. Retraits supérieurs aux versements : champ jamais négatif, passage sans effet.

<a id="audit-fin-07"></a>

#### AUDIT-FIN-07 · `[P1 - Dette Majeure]` · Restitution datée du 2 janvier 2027 ou après : les intérêts 2026 offerts disparaissent du relevé, et l'écran conseille d'attendre le 1er janvier 2028

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (le relevé compte l'année entière acquise au 31 décembre, puis l'année en cours jusqu'au retrait ; aucune date conseillée au-delà de 100 jours ; protégé par `restitution.properties.test.ts`, `commands/restitution.test.ts`, `RestitutionPanel.test.tsx` et `e2e/restitution.spec.ts` au 2 et au 16 janvier) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/restitution.ts:45`, `src/lib/finance/restitution.ts:74`, `src/lib/commands/restitution.ts:45`, `src/components/RestitutionPanel.tsx:131`, `src/components/RestitutionPanel.tsx:139`, `src/components/RestitutionPanel.tsx:188`, `src/lib/finance/restitution.ts:33`, `src/components/RestitutionPanel.tsx:118`, `src/components/RestitutionPanel.tsx:136`, `src/components/SoloWelcome.tsx:21`
- **Preuve** : restitution.ts:45 : l'année des intérêts n'est l'année précédente que si la date est exactement le 1er janvier. Mesure, 10 000 € des parents sur un Livret A à 2,4 % :<br>
  2027-01-01 : offerts [{year:2026, amount:240}], perdus 0<br>
  2027-01-02 : offerts [], année 2027, intérêts 0, « perdus » 240 par rapport au 2028-01-01<br>
  2027-01-04 : idem
- **Conséquence** : Le 1er janvier est férié : le virement réel part le 4 janvier. Si vous corrigez « Date du retrait réel » à cette date (le champ propose la date prévue), la restitution est enregistrée sans aucun intérêt offert : le relevé et son export CSV pour les parents n'ont plus la ligne « 2026 : 240 € », alors que toute l'année 2026 a été créditée le 31 décembre. Si vous planifiez le 4 janvier, l'écran affiche « À cette date, 240 € d'intérêts 2027 sont perdus par rapport au 1er janvier 2028 » et un bouton « Utiliser la date conseillée (1er janvier 2028) », soit un an plus tard.
- **Cause racine** : Une seule année d'intérêts est regardée, choisie par une égalité stricte avec le 1er janvier, au lieu de la dernière année complète acquise à la date du retrait.
- **Remédiation cible** : Dans le relevé, compter toutes les années concernées : la dernière année complète (2026) et, si elle n'est pas nulle, la part de l'année en cours jusqu'au retrait. `interestsOffered` est déjà une liste. Pour le conseil, ne plus parler d'intérêts perdus en début d'année : comparer au dernier 1er janvier passé si le retrait tombe en janvier, et ne jamais conseiller une date postérieure de plusieurs mois. À faire avant le 1er janvier 2027.
- **Tests attendus** : finance/restitution et commands/restitution.test.ts : retraits du 31 décembre, 1er, 2, 4 et 16 janvier ; intérêts 2026 présents et égaux dans tous les cas de janvier ; date conseillée jamais dans un an. RestitutionPanel.test.tsx : phrase affichée pour le 4 janvier.
- **Nuance** : La date proposée par défaut (1er janvier) donne le bon résultat, et aucun solde n'est faux : seuls le relevé remis aux parents et le conseil le sont. La feuille de clôture garde le bon montant par un calcul de secours. Le défaut vaut pour toute date après le 1er janvier, pas seulement du 2 au 5.

<a id="audit-fin-08"></a>

#### AUDIT-FIN-08 · `[P1 - Dette Majeure]` · Évolution : dès la restitution aux parents, le chiffre de tête annonce une grosse perte en rouge alors que votre part augmente

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (la croissance se lit sur votre part, et un seul chiffre reste quand tout est à vous ; protégé par `History.test.tsx` et `e2e/restitution.spec.ts`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/History.tsx:91`, `src/components/History.tsx:127`, `src/components/History.tsx:153`
- **Preuve** : totalGrowth = latest.totalAmount - first.totalAmount ; affiché par &lt;Figure label={`Depuis …`}>&lt;MoneyText value={totalGrowth} signed tone="auto" />.<br>
  Sortie, points d'octobre 35 000 € (25 500 € à vous), décembre 36 400 € (26 900 € à vous), janvier après restitution 27 500 € :<br>
  [évolution] Total actuel 27 500 € | Votre part 27 500 € | Depuis oct. 26 −7 500 €<br>
  [évolution] classe text-loss
- **Conséquence** : Le 1er janvier 2027, 9 500 € sont rendus aux parents. En ouvrant Évolution : « −7 500 € » en rouge en tête d'écran, alors que la part de l'utilisateur a gagné 2 000 € et que la phrase juste en dessous dit « Votre part est passée de 25 500 € à 27 500 € ». Les deux premiers chiffres affichent en plus deux fois 27 500 €. L'événement a lieu dans huit jours et le chiffre reste faux de sens tant que le premier point date d'avant la restitution.
- **Cause racine** : Le tableau mensuel a été protégé de ce cas (colonnes DELTA_COLUMNS, commentaire l.58-68, test History.test.tsx:64), mais pas la synthèse : elle compare les totaux, parents compris, et showParents reste vrai à cause de l'historique.
- **Remédiation cible** : Calculer « Depuis … » sur ownedAmount, avec le libellé « Votre part depuis janv. 26 ». N'afficher « Total » et « Votre part » séparément que si le dernier point contient encore du capital des parents. Marquer la restitution sur la courbe (curveMarks) pour expliquer la marche.
- **Tests attendus** : History.test.tsx : trois points avec restitution, la synthèse dit +2 000 € et jamais text-loss ; un seul chiffre quand total = votre part.
- **Nuance** : La restitution est déjà marquée sur la courbe avec une phrase juste (src/lib/curveStory.ts). Il reste à corriger la synthèse « Depuis … » et le doublon Total / Votre part.

<a id="audit-fin-09"></a>

#### AUDIT-FIN-09 · `[P1 - Dette Majeure]` · Fiche d'un compte : baisser « Votre part » crée du capital des parents, sans champ visible en mode solo

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (votre part se déduit du total et de la part des parents, jamais l'inverse (`accountSplit.ts`) ; un seul champ « Solde » en solo ; protégé par `AccountForm.test.tsx`, avec un test de propriété) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountForm.tsx:114`, `src/components/AccountForm.tsx:245`, `src/components/AccountsView.tsx:94`, `src/lib/commands/accounts.ts:24`
- **Preuve** : handleOwnedChange : const rest = totalAmount - owned; if (rest >= 0) setParentalCapital(rest);<br>
  Mesure (vrai composant + commande saveAccount) :<br>
  mode solo, « Votre part » de 1000 à 900 ; champs visibles : Solde total | Votre part<br>
  après saveAccount : total 1000 | ma part 900 | parents 100 | mouvements [OUT 100 adjustment, IN 100 parental « Part des parents (+) »] ; hasParentalCapital => true<br>
  part des parents 300, faute de frappe 7000 puis 700 : total 7000 | ma part 700 | parents 6300
- **Conséquence** : 1) En janvier 2027, après la restitution : Livret A à 1 000 €, la banque affiche 900 €. Mes comptes › Modifier, « Votre part » passe de 1 000 à 900, Enregistrer. Le total reste à 1 000 € et 100 € deviennent du capital des parents. L'app quitte le mode solo (la colonne Parents revient). Aucun champ du formulaire ne montrait ces 100 €. 2) Avant la restitution : total 1 000 €, parents 300 €, votre part 700 €. On tape 7000 par erreur, on corrige en 700 : le total passe à 7 000 € et la part des parents à 6 300 €.
- **Cause racine** : Les trois champs se recalculent l'un l'autre à chaque frappe, et la part des parents sert de variable d'ajustement, alors que c'est la seule valeur intouchable. En mode solo, cet ajustement n'a pas de champ à l'écran.
- **Remédiation cible** : Ne jamais modifier la part des parents depuis « Votre part » : recalculer le total (votre part + parents). Part des parents modifiable seulement par son propre champ. En mode solo, garder un seul champ « Solde ». Sortir ce calcul dans une fonction pure (répartition d'un compte) réutilisée par la fiche et par Actualiser. Ajouter le toast « Annuler » après l'enregistrement d'une fiche : saveAccount (useAccountActions.ts:271) n'en a pas, contrairement aux autres opérations.
- **Tests attendus** : AccountForm.test : solo 1 000 → 900 donne total 900 et parents 0 ; parents 300, saisie 7000 puis 700 donne total 1 000 et parents 300 ; propriété : aucune saisie dans « Votre part » ou « Solde total » ne change la part des parents. Aucun test actuel ne couvre ce calcul.

<a id="audit-fin-12"></a>

#### AUDIT-FIN-12 · `[P1 - Dette Majeure]` · Supprimer un retrait (ou un virement sortant) d'un placement gonfle ses versements cumulés : l'impôt affiché devient trop bas

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (chaque mouvement note son effet sur les versements cumulés, `depositsDelta` ; un retrait enregistré avant ce lot est recalculé en remontant les mouvements qui le suivent, et la confirmation prévient quand c'est impossible ; suppression, virement, paie, nettoyage et « Annuler » passent par `removeMovements` et `keepDepositsEffect` de `accountOps.ts` ; protégé par `accountOps.deposits.test.ts`, `pay.test.ts` et le banc `invariants.test.ts`, dont l'écart connu correspondant a disparu) · **Lot** : 1.7 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/accountOps.ts:82`, `src/lib/accountOps.ts:83`, `src/lib/commands/movements.ts:38`, `src/lib/commands/pay.ts:117`, `src/lib/commands/edits.ts:21`
- **Preuve** : accountOps.ts:83 : `sign > 0 ? depositsAfterCashFlow(acc, flow) : Math.max(0, round2(totalDeposits + flow)) // annulation : on retire exactement ce qui avait été ajouté`. Vrai pour un versement, faux pour un retrait, qui avait baissé les versements au prorata.<br>
  Mesure : PEA 10 000 €, versements 8 000 € ; retrait 1 000 € -> 7 200 € ; suppression du retrait -> 8 200 €. Virement sortant de 5 000 € supprimé -> 9 000 €. PEA en perte (versements 12 000 €) -> 11 000 €.<br>
  Mesure : assurance vie de 40 000 €, versements 20 000 € : impôt si tout retiré 4 595 € ; après un retrait de la moitié saisi puis supprimé : versements 30 000 €, impôt 2 125 €.<br>
  Banc : 7 089 retraits et 3 717 virements sur 120 000 pas laissent des versements différents après « ajouter puis supprimer ».
- **Conséquence** : Assurance vie de 40 000 € dont 20 000 € versés. Vous notez par erreur un retrait de 20 000 €, puis vous le supprimez dans le Journal le lendemain (le bouton « Annuler », lui, est exact). Le solde revient à 40 000 € mais les versements cumulés passent à 30 000 €. Rendement annonce 2 125 € d'impôt au lieu de 4 595 €, et la plus-value tombe de 20 000 € à 10 000 €. Rien ne le signale et l'erreur reste dans le fichier. Même famille : un versement de 1 000 € marqué « Pas de l'épargne » puis supprimé laisse 9 000 € de versements au lieu de 8 000 €.
- **Cause racine** : L'effet d'un mouvement sur les versements cumulés n'est pas enregistré avec lui ; la suppression le recalcule avec une formule valable seulement pour les versements, et d'après la nature actuelle du mouvement, qui a pu changer.
- **Remédiation cible** : Enregistrer sur le mouvement l'effet réel sur les versements (champ facultatif, par exemple `depositsDelta`, qui ne demande pas de changer de version de schéma) et retirer exactement cet effet à la suppression, quelle que soit la nature du mouvement. Pour les anciens mouvements sans ce champ : pour un retrait, multiplier les versements actuels par (valeur actuelle + retrait) / valeur actuelle (7 200 € x 10 000 / 9 000 = 8 000 €) ; si la valeur actuelle est nulle, garder les versements et le dire.
- **Tests attendus** : accountOps.test.ts : ajouter puis supprimer un retrait, un virement sortant, un retrait sur un placement en perte, un retrait total ; versement marqué « Pas de l'épargne » puis supprimé. Le test actuel (« versements cumulés compris », accountOps.test.ts:21) ne couvre qu'un versement.
- **Nuance** : Dans src/lib/commands/pay.ts:117, la formule est juste (elle ne retire que des versements de paie). Second chemin fautif : un versement marqué « Pas de l'épargne » (edits.ts:21, Journal.tsx:237) puis supprimé laisse lui aussi des versements cumulés faux.

<a id="audit-fin-13"></a>

#### AUDIT-FIN-13 · `[P1 - Dette Majeure]` · PEA de moins de 5 ans : l'impôt d'un retrait partiel est très sous-estimé, car la clôture rend tout le gain imposable

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`computeWithdrawalTax` impose tout le gain d'un PEA de moins de 5 ans, quel que soit le montant retiré ; Rendement écrit « Ferme le PEA » et l'impôt entier ; les achats simulés n'y touchent plus et le disent, une mensualité prise sur la réserve le ferme en dernier recours ; protégé par `finance.withdrawal.test.ts`, `capitalTax.properties.test.ts`, `Yield.test.tsx`, `projection.test.ts` et `simulator.test.ts`) · **Lot** : 1.7 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/capitalTax.ts:466`, `src/lib/finance/capitalTax.ts:478`, `src/lib/finance/capitalTax.ts:482`, `src/lib/finance/capitalTax.ts:525`, `src/components/Yield.tsx:187`, `src/components/Yield.tsx:317`, `src/lib/simulator.ts:245`
- **Preuve** : computeWithdrawalTax met `closesPea` à vrai mais n'impose que la part de gains du montant retiré. Mesure : PEA de 2 ans, 10 000 € dont 3 000 € de gains, retrait de 1 000 € : impôt calculé 94,20 €, clôture true ; impôt sur tout le gain 942 €. Écran Rendement, « Net si retiré » pour 500 € de gains : 452,90 €, impôt 47,10 €.
- **Conséquence** : PEA ouvert en novembre 2024, valeur 10 000 €, 7 000 € versés. Rendement annonce qu'en retirant les 500 € gagnés cette année vous toucheriez 452,90 € net. En réalité, tout retrait avant 5 ans ferme le plan et impose les 3 000 € de gains : 942 € d'impôt et de prélèvements. Le simulateur « Et si… » fait la même erreur pour un achat pris sur ce PEA, et n'écrit pas que le plan serait fermé. « J'ai besoin d'argent » exclut déjà ces PEA, et la ligne « Si tout retiré » est juste.
- **Cause racine** : Le prorata des gains, valable pour un retrait qui laisse le contrat ouvert, est appliqué aussi au cas où le retrait ferme le plan.
- **Remédiation cible** : Quand `closesPea` est vrai, prendre comme base le gain total du plan (valeur moins versements), quel que soit le montant retiré. Dans Rendement, remplacer le net par « ferme le PEA » avec l'impôt total. Dans le simulateur, écarter ce PEA comme le fait needMoney, ou simuler sa clôture (tout le solde sort, impôt complet) avec une phrase.
- **Tests attendus** : finance.withdrawal.test.ts : retraits de 1 €, 1 000 € et tout, impôt identique (942 €) pour un PEA de moins de 5 ans, au prorata après 5 ans. Le test actuel de la ligne 53 vérifie le drapeau et le taux, pas l'assiette. Simulateur : achat pris sur un PEA jeune.
- **Nuance** : La colonne « Si tout retiré » est juste, et « J'ai besoin d'argent » écarte déjà ces PEA (src/lib/needMoney.ts:30). Le test src/lib/finance.withdrawal.test.ts:53-57 fige le calcul au prorata : il change avec le code.

<a id="audit-fin-14"></a>

#### AUDIT-FIN-14 · `[P1 - Dette Majeure]` · Un nouveau plafond légal accepté dans la veille fiscale n'atteint jamais les comptes existants

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`src/lib/finance/ceilings.ts`, seul endroit où un plafond se lit : un plafond égal à celui de la loi, d'avant ou d'aujourd'hui, la suit, comme un plafond resté d'un autre type ou au-dessus de la loi ; rien n'est réécrit dans le fichier ; protégé par `ceilings.test.ts`, `home.test.ts`, `Settings.test.tsx` et `AccountForm.types.test.tsx`) · **Lot** : 1.7 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/fiscalWatch.ts:115-125`, `src/components/AccountForm.tsx:100-102`, `src/components/AccountForm.tsx:180`, `src/lib/finance/placement.ts:145`, `src/lib/finance/placement.ts:231`, `src/lib/alerts.ts:66-67`, `src/lib/homeAlerts.ts:41`, `src/components/settings/SalarySections.tsx:135`
- **Preuve** : Mesure, proposition « Plafond du Livret A 22 950 € → 25 000 € » appliquée : « plafond des paramètres 25000 | plafond du compte 22950 », « plan de 500 € : Ouvrir un LDDS 500, PEA 500 », « sans plafond recopié : Livret A 500 », « veille relancée : 0 proposition ».
- **Conséquence** : La loi porte le plafond du Livret A à 25 000 €. L'utilisateur appuie sur « Appliquer » et lit « Plafond du Livret A mis à jour ». Son Livret A de 22 950 € reste pourtant « plein » : le plan de placement envoie les 500 € du mois ailleurs, alors qu'il reste 2 050 € de place. Rien ne le signale et la veille ne propose plus rien. Même effet si le plafond est changé à la main dans les paramètres.
- **Cause racine** : Le formulaire recopie le plafond légal dans chaque compte à sa création, et ce plafond du compte l'emporte partout sur celui des paramètres. Rien ne distingue une copie de la valeur légale d'un plafond voulu.
- **Remédiation cible** : Ne plus enregistrer de plafond sur un livret réglementé quand il est égal au plafond légal (champ vide, légal affiché en repère). À l'application d'un nouveau plafond, retirer le plafond des comptes concernés égal à l'ancien. Prévoir la même mise à niveau pour les fichiers existants, dans migrate.
- **Tests attendus** : fiscalWatch.test.ts : après `apply`, un Livret A au plafond recopié a 2 050 € de place dans computePlacementStrategy ; un plafond personnel différent est conservé. AccountForm : un Livret A créé sans toucher au plafond est enregistré sans plafond.
- **Nuance** : Vider le plafond des comptes ne suffit pas : le jalon « livret plein » lit directement le plafond du compte (motivation.ts:300-307, milestoneDates.ts:39, curveStory.ts:51). Il doit passer par le même calcul (plafond du compte, sinon plafond légal).

<a id="audit-fin-15"></a>

#### AUDIT-FIN-15 · `[P1 - Dette Majeure]` · Un transfert d'un PER vers un autre est compté comme un versement déductible

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`perContributions` écarte les transferts, marqués `fromPer`, et leurs corrections ; l'aide à la déclaration, case 6NS, lit la même fonction ; protégé par `retirement.test.ts` et `taxReturn.test.ts`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/retirement.ts:40-45`, `src/lib/yearEndTax.ts:62-69`, `src/components/Yield.tsx:164`, `src/lib/commands/transfer.ts:36-37`
- **Preuve** : Mesure, virement de 8 000 € par linkedTransfer entre deux PER : avant { contributions: 0, room: 4710, saving: 0 } ; après { contributions: 8000, deductible: 4710, overCeiling: 3290, room: 0, saving: 813.67 }.
- **Conséquence** : L'utilisateur regroupe un ancien PER de 8 000 € sur un nouveau par « Virement ». Pécule annonce 813,67 € d'impôt en moins, 3 290 € au-delà du plafond et plus aucune place. La tâche « Avant le 31 décembre » cesse alors de proposer un versement réellement déductible. En réalité, un transfert n'ouvre aucune déduction.
- **Cause racine** : perContributions additionne toutes les entrées sur des PER sans regarder `linkId` ni le compte d'origine du virement.
- **Remédiation cible** : Écarter une entrée dont le virement lié sort d'un autre PER. Un virement venant d'un livret reste un versement.
- **Tests attendus** : retirement.test.ts : transfert entre deux PER, versements à 0 € ; virement d'un Livret A vers un PER, compté ; yearEndTax garde sa place de 4 710 €.
- **Nuance** : Il faut avoir deux PER et noter le transfert par « Virement » : bas de P1.

<a id="audit-fin-16"></a>

#### AUDIT-FIN-16 · `[P1 - Dette Majeure]` · Supprimer un livret vidé par virement transforme ce virement en épargne nouvelle (« Placé », bon mois, taux d'épargne)

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (un compte supprimé laisse une trace à 0 €, `closedAccounts`, que lisent tous les bilans du passé : vidé, il garde tout son historique ; avec de l'argent dessus, il ne garde que ses virements avec vos autres comptes d'épargne. Suppression refusée si un mouvement est à venir ; l'autre moitié d'un virement ne se supprime plus seule ; intérêts de l'année et export du Journal les comptent aussi. Préféré au marquage `adjustment` des moitiés restantes, qui laissait faux les soldes passés, la courbe et l'archive ; protégé par `closedAccounts.test.ts`, `invariants.test.ts` sans plus aucune exception, `Dashboard.test.tsx`, `HomeMore.test.tsx`, `Yield.test.tsx` et `reminders.test.ts`. Une moitié restée seule d'une suppression faite avant ce lot ne se répare pas : rien ne dit ce qu'était l'autre compte) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/commands/accounts.ts:73`, `src/app/useAccountActions.ts:278`, `src/lib/homeTodos.ts:379`, `src/lib/finance/savings.ts:36`
- **Preuve** : deleteAccount retire le compte et ses mouvements, mais laisse l'autre moitié des virements internes (linkId orphelin), qui n'est plus compensée. Mesure : livret bancaire vidé de 2 000 € vers le Livret A, « placé » du mois 0 €, mois de décembre good:false ; après suppression du livret vide : placé 2 000 €, saved:2000, good:true.
- **Conséquence** : Vous fermez un vieux livret : virement de 2 000 € vers le Livret A, puis suppression du compte vide. L'Accueil propose lui-même cette suppression (« … est à 0 € et inactif : Supprimer »), et la confirmation dit seulement « Ce compte est vide, il sera supprimé ». Le mois du virement passe de 0 € à 2 000 € placés et devient un « bon mois » (seuil 500 €) ; le bilan de l'année et le rythme montent d'autant. Dans l'autre sens, supprimer le compte d'arrivée laisse une sortie de 2 000 € et fait rater le mois.
- **Cause racine** : La compensation des virements internes repose sur la présence des deux moitiés dans des comptes existants ; la suppression d'un compte ne traite pas les moitiés restantes.
- **Remédiation cible** : À la suppression d'un compte, marquer les moitiés restantes de ses virements comme hors épargne (`kind: 'adjustment'`, linkId retiré, libellé gardé), dans la même commande, avec annulation exacte. Le solde des autres comptes ne bouge pas. Si le compte supprimé n'est pas un compte d'épargne (compte courant), laisser le mouvement compter comme avant. Le dire dans la confirmation.
- **Tests attendus** : commands/movements.test.ts : virement interne puis suppression de la source, de la destination et d'un compte courant ; « Placé », computeGoodMonths et le bilan annuel identiques avant et après ; annulation exacte.
- **Nuance** : L'Accueil ne propose « Supprimer » qu'après 60 jours sans mouvement (src/lib/homeAlerts.ts:50-58) : par ce chemin, c'est un mois passé qui devient faux. Le mois en cours n'est touché que si le compte est supprimé tout de suite depuis Mes comptes.

<a id="audit-fin-17"></a>

#### AUDIT-FIN-17 · `[P1 - Dette Majeure]` · La trajectoire et « livret plein dans X mois » ignorent « Repartir de zéro »

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`computeRecentSavingsRate` et `savingsProjection` reçoivent le point de départ et divisent par la durée suivie, un mois au moins ; pas de « ralenti » sans six mois de suivi. Trouvé en relisant : sur 90 jours tiennent tantôt deux, tantôt trois versements mensuels, d'où un faux changement de rythme 32 jours par an ; la fenêtre va maintenant de quantième à quantième (`monthsEarlier`) et un changement doit tenir quatre jours ; protégé par `finance.test.ts` et `home.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/savings.ts:71`, `src/lib/finance/savings.ts:87`, `src/lib/homeChart.ts:119`, `src/lib/homeChart.ts:122`, `src/components/Dashboard.tsx:204`, `src/components/AssistantPilot.tsx:248`
- **Preuve** : savings.ts:87 : `!isSavingsFlow(m)` sans point de départ, alors que MAINTENANCE.md:43 écrit que « la projection » respecte `config.trackingStartDate`. Mesure : versements de 6 000 € le 20 octobre et 300 € le 5 décembre, point de départ au 1er décembre : rythme affiché 2 100 €/mois, alors que « Placé » donne 300 €.
- **Conséquence** : Vous choisissez « Repartir de cette date » au 1er décembre 2026 parce que les 6 000 € d'octobre étaient une mise en place, pas de l'épargne. « Placé », les bons mois et les bilans les oublient, mais l'Accueil continue d'annoncer +2 100 € par mois et ajoute 25 200 € « dans 12 mois », au lieu de 100 € par mois (300 € sur la fenêtre de 90 jours). L'erreur dure jusqu'à 90 jours, et l'alerte « votre rythme a ralenti ou accéléré » compare alors deux périodes faussées.
- **Cause racine** : computeRecentSavingsRate n'a pas de paramètre pour le point de départ, donc aucun appelant ne peut respecter la règle.
- **Remédiation cible** : Ajouter `trackingStartISO` à computeRecentSavingsRate et à savingsProjection, et le passer depuis Dashboard et AssistantPilot. Quand le point de départ tombe dans la fenêtre, diviser par la durée réellement suivie (au moins 30 jours) plutôt que par 90 jours. Rendre `null` si rien n'est suivi.
- **Tests attendus** : home.test.ts et finance.test.ts : versement antérieur au point de départ ignoré, division par la durée suivie, aucune dérive calculée si le trimestre précédent n'est pas suivi.
- **Nuance** : L'effet s'éteint 90 jours après l'ancien versement.

<a id="audit-fin-18"></a>

#### AUDIT-FIN-18 · `[P1 - Dette Majeure]` · « Avant la paie » : un virement coché après le solde noté disparaît du calcul, le plus bas annoncé est trop haut

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (chaque coche garde le jour du virement (`done.on`, ou la date de son mouvement) et son instant (`done.at`), le compte garde celui de son solde (`balanceNotedAt`) ; tant qu'aucun solde plus récent n'est noté, la ligne reste retirée, avec « fait le …, pas encore dans ce solde » ; le même jour, l'ordre des deux gestes tranche, l'écran dit « peut-être déjà dans ce solde » et « Oui, déjà compté » lève le doute ; une coche d'avant, sans date, garde l'ancienne règle ; une échéance déjà enregistrée, ou cochée « Déjà enregistré », comptée une fois (`recordedRecurring`) ; protégé par `lowPoint.test.ts`, `pay.test.ts` et `worker/test/reminders.test.ts`) · **Lot** : 1.9 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/lowPoint.ts:89`, `src/lib/lowPoint.ts:73`, `src/app/useAccountActions.ts:157`, `src/lib/commands/pay.ts:238`, `worker/src/reminders.ts:455`
- **Preuve** : Solde 900 € noté le 24/12, loyer de 800 €, assurance de 300 € le 20/01 :<br>
  loyer pas coché | plus bas -200 le 2027-01-20 | rappel serveur : « Il devrait descendre à -200 € le 20 janvier, un découvert. »<br>
  loyer coché | plus bas 600 le 2027-01-20 | rappel serveur : aucun<br>
  Autre cas, versement automatique sur le compte courant : don de 50 €, plus bas 950 € avant de l'enregistrer, 900 € après.
- **Conséquence** : Le 24 décembre, il note 900 € sur son compte courant : Pécule prévient d'un découvert de 200 € le 20 janvier. Le 26, il fait son virement de loyer et coche la ligne. Pécule retire le loyer de la prévision, mais le solde de départ reste 900 €. L'écran annonce alors 600 € au plus bas et le rappel de découvert ne part plus, alors que la vraie prévision est toujours -200 €. Seul « Tout est fait » dans la feuille de paie met le compte courant à jour. À l'inverse, un versement automatique enregistré sur le compte courant lui-même est retiré deux fois.
- **Cause racine** : Le calcul suppose qu'une ligne faite est déjà dans le dernier solde noté. C'est faux si elle a été cochée après ce solde. Une coche simple n'a pas de date, et cocher une ligne ne touche jamais le compte courant.
- **Remédiation cible** : Dater chaque coche (jour du virement) et continuer à retirer du solde les lignes faites après la date du solde noté. Pour les lignes d'épargne déjà enregistrées, prendre la date du mouvement lié. Coche ancienne sans date : garder la règle actuelle. Pour un versement automatique placé sur le compte courant, ne plus compter l'échéance dont le mouvement existe déjà.
- **Tests attendus** : lowPoint.test.ts : même plus bas avant et après avoir coché le loyer ou le Livret A quand le solde a été noté avant ; ligne cochée avant le solde : non comptée ; versement automatique sur le compte courant enregistré : compté une fois. reminders.test.ts : le rappel part encore après la coche.
- **Nuance** : Le rappel du serveur n'est envoyé qu'une fois par paie, souvent avant la coche : l'erreur porte surtout sur l'affichage dans l'app.

<a id="audit-fin-19"></a>

#### AUDIT-FIN-19 · `[P1 - Dette Majeure]` · Les mois d'avant le premier versement comptent comme des mois à 0 € : taux d'épargne et fourchette du simulateur faux la première année

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (une seule règle, `trackedWindows`, pour les bons mois, la jauge, « Votre année », le simulateur et le résumé de « Demander à Pécule » ; protégé par `motivation.test.ts`, `yearReview.test.ts`, `simulator.test.ts` et `askSnapshot.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/agenda.ts:214`, `src/lib/agenda.ts:247`, `src/lib/yearReview.ts:149`, `src/lib/simulator.ts:100`, `src/lib/askSnapshot.ts:114`
- **Preuve** : Suivi depuis septembre 2026, 800 € par mois, paie 2 160 € :<br>
  « Taux d'épargne 12 % : En moyenne, 12 % de votre paie a rejoint votre épargne » (monthly.length = 12) ; la même page dit « Bons mois : 4 sur 4 ». Avec trackingStartDate au 1er septembre : toujours 12,3 %.<br>
  Simulateur, historique [0,0,0,0,0,0,0,0,800,800,800,800], 24 mois : p10 7 200, p50 9 600, p90 12 000. Sans les zéros : 22 400.
- **Conséquence** : Il commence à suivre ses comptes en septembre et place 800 € par mois. « Votre année 2026 » annonce 12 % de la paie épargnée, alors que c'est environ 37 % sur les mois suivis. Dans « Et si… », la fourchette place le milieu à 9 600 € dans deux ans, alors que la courbe du plan arrive à 22 400 €. Toute personne qui a moins de douze mois de suivi est concernée. Le résumé envoyé à « Demander à Pécule » contient les mêmes faux mois à 0 €.
- **Cause racine** : La règle existe déjà (savingsTrackingFrom dans motivation.ts : premier versement, ou « Repartir de zéro ») et sert aux bons mois et à la jauge. savingsByMonth et pastMonthlySavings ne l'appliquent pas : l'un garde tous les mois, l'autre ne regarde que la date « Repartir de zéro », le plus souvent absente.
- **Remédiation cible** : Appliquer savingsTrackingFrom dans savingsByMonth et pastMonthlySavings : commencer au premier mois suivi, et garder ensuite les vrais mois à 0 €. Diviser le taux par le nombre de mois suivis.
- **Tests attendus** : agenda.test.ts et yearReview.test.ts : suivi commencé en septembre, 800 € par mois, taux d'environ 37 % sur 4 mois. simulator.test.ts : pas de mois avant le premier versement, mais un mois à 0 € au milieu du suivi reste compté. Adapter askSnapshot.test.ts, qui fige aujourd'hui 24 mois.

<a id="audit-fin-10"></a>

#### AUDIT-FIN-10 · `[P2 - Craft & Polish Pro]` · Plan solo : les intérêts de l'année écoulée et les versements d'ici la restitution manquent

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (le plan part d'aujourd'hui, avec la restitution à son mois, et n'écrit que de vrais 31 décembre ; protégé par `planning.test.ts` et `simulator.test.ts`) · **Lot** : 1.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/planning.ts:131`, `src/lib/planning.ts:138`, `src/lib/planning.ts:166`, `src/components/SoloPlanCard.tsx:47`
- **Preuve** : Livret A : 20 000 € à lui et 9 500 € des parents, 1,7 %, 500 € par mois, vu le 24/12/2026 :<br>
  plan solo : départ 20 000, fin 2027 : 26 387<br>
  simulateur : 21 001,50 au 1er janvier 2027 (dont 500 € versés), 27 405 au 1er janvier 2028, soit 26 905 fin 2027<br>
  restitution au 1er juillet 2027 : 2030:21395 2031:21395 (cinq lignes pour quatre ans)
- **Conséquence** : L'écran dit « vous repartez de 20 000 € », alors que 501,50 € d'intérêts 2026, dont ceux du capital des parents qui lui sont offerts, tombent le 31 décembre. La fin 2027 est annoncée 518 € trop bas, et « Et si… » donne un autre chiffre pour les mêmes comptes. Vu en octobre, il manquerait aussi trois mois de versements. Une restitution en cours d'année ajoute une ligne « Fin 2031 » arrêtée en juin.
- **Cause racine** : La simulation démarre à la date de restitution avec les soldes d'aujourd'hui. Au 1er janvier, les intérêts acquis « depuis le 1er janvier » valent zéro, à l'inverse de ce que dit le commentaire des lignes 134 à 137.
- **Remédiation cible** : Faire partir la projection d'aujourd'hui, avec la restitution à son mois (option restitutionMonth du moteur commun, déjà utilisée par projectSavings et le simulateur), et n'afficher que les années qui suivent. N'écrire une ligne d'année que pour un vrai 31 décembre.
- **Tests attendus** : planning.test.ts : vu le 24 décembre avec restitution au 1er janvier, fin 2027 du plan solo égale à celle du simulateur à l'euro près ; restitution au 1er juillet : aucune année incomplète.
- **Nuance** : L'écart d'intérêts disparaît une fois les intérêts de fin d'année enregistrés. La ligne incomplète n'apparaît que si la restitution n'est pas datée du 1er janvier.

<a id="audit-fin-11"></a>

#### AUDIT-FIN-11 · `[P2 - Craft & Polish Pro]` · Intérêts d'un compte ajouté en cours d'année : la part des parents compte depuis le 1er janvier, et une date d'ouverture inconnue ampute l'année

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (la part des parents a son propre solde de départ, daté de l'ouverture ; ouverture inconnue : année entière, avec la mention « estimation » ; protégé par `finance.withdrawal.test.ts`, `yearClosingSheet.test.ts` et `Yield.test.tsx`) · **Lot** : 1.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts:84`, `src/lib/finance/interest.ts:137`, `src/lib/finance/interest.ts:143`, `src/lib/finance/interest.ts:301`, `src/lib/commands/accounts.ts:38`
- **Preuve** : À la création, seule votre part reçoit un « Solde initial » (accounts.ts:38-39) : la part des parents n'a aucun mouvement, donc passe pour présente depuis toujours. Et le commentaire « depuis toujours si elle est inconnue » (interest.ts:138) contredit le code, qui garde la date de saisie. Mesure, compte ouvert le 1er juillet 2026, 5 000 € à vous et 10 000 € aux parents à 2,4 % : total 295 €, parents 240 € ; attendu 165 € et 110 €. Ouverture inconnue, 5 000 € saisis le 1er juillet : 55 € (année pleine : 120 €).
- **Conséquence** : Livret A ouvert le 1er juillet 2026 avec 15 000 € dont 10 000 € des parents. Rendement annonce 295 € d'intérêts pour l'année ; la banque en créditera 165 €. À l'inverse, un ancien Livret A de 5 000 € ajouté en juillet sans date d'ouverture annonce 55 € au lieu de 120 € : en janvier, « Actualiser » propose 55 € d'intérêts, et les 65 € restants sont enregistrés comme un versement d'épargne.
- **Cause racine** : Le solde de départ d'un compte n'est tracé que pour la part propre, et le cas « date d'ouverture inconnue » n'est pas traité comme annoncé.
- **Remédiation cible** : Créer aussi un mouvement `parental` marqué `initial` pour la part des parents, et le ramener comme l'autre à la date d'ouverture. Pour une date inconnue, choisir et écrire une règle : compter depuis le 1er janvier de l'année avec la mention « date d'ouverture inconnue, estimation ». Aligner le commentaire. Pour les comptes existants, borner la part des parents à la date d'ouverture quand elle est connue.
- **Tests attendus** : finance.withdrawal.test.ts (bloc « solde initial », ligne 397) : compte ouvert en juillet avec part des parents ; date d'ouverture absente ; janvier suivant, proposition d'« Actualiser ».

<a id="audit-fin-20"></a>

#### AUDIT-FIN-20 · `[P2 - Craft & Polish Pro]` · Décocher une ligne ou supprimer la paie après « Tout est fait » fait baisser le patrimoine : l'argent ne revient pas sur le compte courant

**Statut** : `[RÉSOLU]` le 28 décembre 2026 (`PayRecord.currentReading` garde le constat posé sur le compte courant par « Tout est fait », réajusté au décochage ou au recochage et retiré à la suppression avec versements tant qu'aucun solde plus récent n'a été lu, sinon le message invite à vérifier le compte courant ; protégé par `pay.test.ts` et `invariants.test.ts`) · **Lot** : 1.4 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/commands/pay.ts:249`, `src/lib/commands/pay.ts:294`, `src/lib/commands/pay.ts:384`
- **Preuve** : « Tout est fait » fixe le compte courant à ce qui reste (pay.ts:237-252), mais uncheckPayLine et deletePay ne retirent que les versements d'épargne. Mesure : paie 2 000 €, 800 € sur Livret A : LivretA=1800 | CC=1200 ; décocher : LivretA=1000 | CC=1200 ; supprimer la paie : LivretA=1000 | CC=1200.
- **Conséquence** : Paie de 2 000 €, « Tout est fait comme conseillé » : 800 € sur le Livret A et 1 200 € sur le compte courant. Le virement du Livret A n'est finalement pas parti : vous décochez la ligne. Le livret perd 800 €, le compte courant reste à 1 200 € au lieu de 2 000 €. L'épargne affichée baisse de 800 € et l'écart dure jusqu'au prochain solde lu.
- **Cause racine** : Le constat du compte courant créé avec la paie n'est rattaché ni à la paie ni à ses lignes (pas de payId, pas d'identifiant gardé) : les commandes suivantes ne peuvent pas le corriger.
- **Remédiation cible** : Garder dans la paie l'identifiant du constat du compte courant et son montant. En décochant une ligne, recalculer ce qui reste si aucun solde plus récent n'a été constaté ; en supprimant la paie avec ses versements, retirer aussi ce constat. Sinon, dire dans le message : « Vérifiez le solde du compte courant. »
- **Tests attendus** : pay.test.ts : décocher et recocher après « Tout est fait » = même total ; suppression de la paie = soldes d'avant la paie sur tous les comptes ; aucun recalcul si le compte courant a été actualisé depuis.
- **Nuance** : L'écart se corrige au prochain solde lu du compte courant, d'où P2.

<a id="audit-fin-21"></a>

#### AUDIT-FIN-21 · `[P2 - Craft & Polish Pro]` · Plafonds légaux du PEL et du PEA absents de la répartition de la paie

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`depositRoom` ; PEL : 61 200 € moins le solde sans ses intérêts notés ; PEA : 150 000 € moins les versements cumulés, sans limite s'ils sont inconnus. Après un retrait partiel passé 5 ans, la place exacte n'a pas pu être confirmée sur une page officielle ; protégé par `ceilings.test.ts`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/placement.ts:141`, `src/lib/finance/placement.ts:247`, `src/lib/finance/placement.ts:269`, `src/lib/finance/capitalTax.ts:366`
- **Preuve** : splitPlacement ne connaît que LEP, Livret A, LDDS et CEL, alors que PEL_DEPOSIT_CEILING est défini dans le même fichier (ligne 68) et PEA_DEPOSIT_CEILING dans capitalTax.ts:366. Mesure : répartition 50/50 de 1 000 € avec un PEL plein (61 200 €) -> PEL 500, LivretA 500 ; PEA avec 150 000 € versés et livrets pleins -> PEA 500.
- **Conséquence** : PEL déjà à 61 200 €, répartition personnalisée 50 % PEL et 50 % Livret A : à chaque paie de 1 000 €, Pécule conseille de verser 500 € sur le PEL, que la banque refusera, et compte ensuite 500 € placés. Même chose pour un PEA dont les 150 000 € de versements sont atteints : il reçoit tout le surplus, alors que la fiche du compte affiche « reste 0 € de versements possibles ».
- **Cause racine** : La table des plafonds est recopiée à deux endroits (splitPlacement et computePlacementStrategy) au lieu d'une fonction unique « place restante sur ce compte ».
- **Remédiation cible** : Écrire une seule fonction `roomFor(account)` : plafond de solde pour les livrets et le CEL, 61 200 € pour le PEL, 150 000 € moins les versements cumulés pour le PEA (sans limite s'ils sont inconnus, avec une note), plafond saisi sinon. L'utiliser dans les deux fonctions, et passer au compte suivant (assurance vie) quand le premier est plein.
- **Tests attendus** : placement.properties.test.ts : aucun conseil ne dépasse la place restante pour PEL et PEA ; PEA plein et assurance vie présente : tout va sur l'assurance vie ; somme toujours égale au total.
- **Nuance** : Le cas du PEL est presque couvert : la fiche d'un nouveau PEL est préremplie à 61 200 € et la répartition respecte ce plafond. Il ne reste que pour un PEL au plafond vide. Le cas du PEA demande 150 000 € de versements.

<a id="audit-fin-22"></a>

#### AUDIT-FIN-22 · `[P2 - Craft & Polish Pro]` · Corriger les « Versements cumulés » dans la fiche d'un placement crée une épargne fictive, sans le dire

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (la fiche demande « Correction du chiffre » ou « Vrai versement » et annonce l'effet avant l'enregistrement ; une correction, choix par défaut (ARB-06), ne crée aucun mouvement d'épargne ; protégé par `movements.test.ts` et `AccountForm.test.tsx`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/commands/accounts.ts:51`, `src/lib/commands/accounts.ts:54`, `src/components/AccountForm.tsx:291`
- **Preuve** : Mesure : PEA 10 000 €, versements corrigés de 8 000 à 8 200 €, valeur inchangée -> mouvements « Versement (+) IN 200 EPARGNE » et « Valorisation (-) OUT 200 valuation ». Le champ explique « Ce que vous avez versé, hors gains (voir votre relevé) », rien sur l'effet.
- **Conséquence** : Vous aviez mal recopié le relevé : 8 000 € au lieu de 8 200 €. Vous corrigez le champ dans la fiche. Pécule enregistre un versement de 200 € aujourd'hui : « Placé » monte de 200 € et un mois peut passer au-dessus des 500 €. Avec 5 000 € de correction, tout le bilan de l'année est faux. « Actualiser » fait le même partage, mais il le montre et permet de le corriger ; la fiche ne montre rien.
- **Cause racine** : La fiche sert à corriger (toutes ses autres modifications sont hors épargne), mais ce champ-là est interprété d'office comme de l'argent versé aujourd'hui.
- **Remédiation cible** : Quand la valeur du compte ne change pas, traiter la modification comme une simple correction : aucun mouvement, seulement `totalDeposits`. Quand elle change aussi, poser la question dans la fiche (« Nouveau versement » ou « Correction du chiffre »), correction par défaut.
- **Tests attendus** : movements.test.ts:151 (comportement actuel à revoir) : versements seuls modifiés = aucun mouvement d'épargne ; valeur et versements modifiés avec chaque réponse ; AccountForm.test.tsx : la question apparaît.
- **Nuance** : C'est une règle volontaire et testée, qui se trompe pour une simple correction de saisie. Le vrai défaut est que le champ (AccountForm.tsx:291-306) n'annonce pas cet effet. Changer la règle se décide avec le propriétaire ; l'annoncer, non.

<a id="audit-fin-23"></a>

#### AUDIT-FIN-23 · `[P2 - Craft & Polish Pro]` · Deux calculs du solde à une date passée : « Votre année » et l'archive annuelle se contredisent

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`balanceAt`, `src/lib/finance/balanceAt.ts`, seule reconstruction d'un solde passé : « Votre année », archive, clôture, courbe et ses repères, rendement, intérêts, rappels du serveur ; le départ d'une année est la fin de la précédente, jamais le relevé de décembre ; un mouvement plus ancien que le « Solde initial » prouve que le compte existait ; protégé par `balanceAt.test.ts`, dont 10 000 tirages comparés à une addition faite à part) · **Lot** : 1.7 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/savings.ts:39`, `src/lib/finance/availability.ts:48`, `src/lib/yearClosing.ts:490`, `src/lib/agenda.ts:231`, `src/lib/agenda.ts:232`, `src/lib/finance/interest.ts:84`, `src/lib/finance/savings.ts:39-49`, `src/lib/finance/availability.ts:48-49`, `src/lib/homeChart.ts:65-76`, `src/lib/agenda.ts:231-232`, `src/lib/yearReview.ts:163`, `src/components/Dashboard.tsx:183-190`, `worker/src/reminders.ts:360-405`
- **Preuve** : computeAccountBalanceAtDate ignore les « Solde initial » postérieurs à la date, ownedAmountAt les retire. Mesure, LDDS ouvert en 2015 et ajouté à l'app le 10 janvier 2027 avec 5 000 € : « bilan 2026 : net fin 5000 | archive 2026 : LDDS | LDDS | B | 0,00 ».
- **Conséquence** : En janvier 2027, vous ajoutez un LDDS oublié (5 000 €, ouvert en 2015), puis vous clôturez 2026. « Votre année » donne une épargne nette au 31 décembre qui comprend les 5 000 €. Le fichier archive de la même année écrit « LDDS : 0,00 € ». Les deux documents de la même clôture se contredisent de 5 000 €. La feuille de clôture, elle, écarte bien ce compte.
- **Cause racine** : Trois reconstructions du même solde (interest.ts en a une troisième), chacune avec sa règle pour le solde initial ; le commentaire d'availability.ts:46 affirme pourtant « même convention ».
- **Remédiation cible** : Une seule fonction `balanceAt(account, date, part)` avec une règle écrite : avant la date de saisie, le solde initial est réputé présent si le compte était ouvert à cette date (date d'ouverture connue et antérieure), sinon absent. La faire utiliser par savings, availability, interest, yearClosing et agenda. En attendant, marquer « ajouté le 10/01/2027 » dans l'archive au lieu de 0,00.
- **Tests attendus** : Test commun aux trois appelants : compte ajouté en janvier et ouvert en 2015, ouvert en janvier, sans date d'ouverture ; bilan, archive et feuille de clôture donnent le même chiffre.
- **Constats réunis ici** :
  - *Deux calculs du solde à une date : « Votre année » et l'archive CSV se contredisent* — Mesure, Livret A de 5 000 € et assurance vie de 12 000 € ajoutée dans l'app le 8 janvier 2027 : computeAccountBalanceAtDate au 31/12 = 17000 ; ownedAmountAt = 5000 ; courbe 5000 au 31/12 puis 17000 le 8/01 ; « Votre année 2026 » : 17 000 € au 31 décembre ; archive CSV 2026 : « AV ajoutée;Assurance Vie;B;0,00 ».<br>
    Remédiation : Une seule fonction dans finance, avec la règle écrite et un paramètre explicite si les deux lectures sont voulues. Dans l'archive, écrire « suivi depuis le 8 janvier 2027 » plutôt que 0,00 €.

<a id="audit-fin-24"></a>

#### AUDIT-FIN-24 · `[P2 - Craft & Polish Pro]` · Paie avec frais remboursés : corriger le montant d'après la fiche ne met plus à jour « ce qui restait avant la paie »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les trois endroits comparent ce qui est ARRIVÉ sur le compte, frais compris (`receivedTotal`), et la réponse « Ma paie apparaît déjà » est gardée (`balance.withPay`) au lieu d'être déduite ; protégé par `payDistribution.test.ts` et `pay.test.ts`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/payDistribution.ts:251`, `src/lib/payDistribution.ts:253`, `src/lib/commands/pay.ts:363`, `src/app/useAccountActions.ts:258`, `src/components/pilot/usePayReceivedForm.ts:201`
- **Preuve** : Le rituel calcule l'avant-paie sur le montant saisi, remboursement compris (usePayReceivedForm.ts:201), mais balanceForAmount teste l'égalité avec le salaire seul. Mesure, paie 2 500 € corrigée à 2 600 € : sans remboursement, before 400 (juste) ; avec 40 € remboursés, before 500 (inchangé, attendu 400).
- **Conséquence** : Solde lu 3 040 € : 500 € du mois dernier, 2 500 € de paie, 40 € de frais remboursés. La fiche de paie arrive avec 2 600 € nets et vous acceptez « Ajuster ». Il ne restait donc que 400 € avant la paie. Pécule garde 500 € et répartit 100 € qui n'existent pas ; ils partent dans l'épargne conseillée tant que rien n'est coché.
- **Cause racine** : « Le solde comprenait la paie » est déduit par une égalité de montants au lieu d'être enregistré, et l'ajout des remboursements a cassé cette égalité.
- **Remédiation cible** : Passer aussi `reimbursed` à balanceForAmount (ancien et nouveau), aux trois endroits qui l'appellent. Mieux : enregistrer dans le solde de la paie un oui/non « comprend la paie », avec l'égalité comme repli pour les anciennes paies.
- **Tests attendus** : payDistribution.test.ts et pay.test.ts:469 : même cas avec 40 € remboursés ; useAccountActions.test.ts : « Ajuster à 2 600 € » redonne une répartition dont la somme vaut 3 000 € plus les 40 € remboursés.
- **Nuance** : Même appel fautif dans src/app/useAccountActions.ts:258, lors de l'ajustement d'après la fiche.

<a id="audit-fin-25"></a>

#### AUDIT-FIN-25 · `[P2 - Craft & Polish Pro]` · « Votre année » : la note « vos mouvements n'expliquent pas… » s'affiche à cause des intérêts et des cours pourtant enregistrés

**Statut** : `[RÉSOLU]` le 30 décembre 2026, avec AUDIT-FIN-23 (l'écart compare un relevé mensuel au solde reconstruit du même jour : un mouvement noté est expliqué par nature, même daté du mois du relevé et saisi après coup ; protégé par `balanceAt.test.ts` et `agenda.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/agenda.ts:239`, `src/lib/agenda.ts:241`, `src/lib/yearReview.ts:270`
- **Preuve** : Livret A : 10 000 € au départ, 1 200 € versés, 390 € d'intérêts crédités le 31/12 :<br>
  « Vos mouvements de l'année n'expliquent pas toute l'évolution de votre épargne (écart de −390 €) : « mis de côté » et le meilleur mois peuvent être faussés. »<br>
  Avec un PEA qui a pris 800 € : écart de −1 190 €.
- **Conséquence** : En janvier 2027, il clôture 2026 et enregistre 390 € d'intérêts, comme Pécule le demande. Le bilan lui dit alors que ses chiffres sont peut-être faux, alors que tout est enregistré et juste. L'alerte apparaît dès 100 € d'intérêts ou de variation de cours : chaque année, pour la plupart des utilisateurs.
- **Cause racine** : Le solde de fin d'année contient les intérêts et les variations de valeur, mais la somme des mouvements à laquelle il est comparé les exclut. La même ligne reconnaît le solde initial par son libellé au lieu de isInitialBalance.
- **Remédiation cible** : Dans flowsSinceStart, n'exclure que la part des parents et le solde initial (isInitialBalance) : intérêts, corrections et cours expliquent bien l'évolution. Compter aussi comme expliqué le solde initial d'un compte ouvert dans l'année.
- **Tests attendus** : agenda.test.ts : pas d'écart avec des intérêts de 390 €, avec une valorisation de 800 €, ni avec un compte créé dans l'année ; l'écart de 2 000 € déjà testé reste signalé.

<a id="audit-fin-26"></a>

#### AUDIT-FIN-26 · `[P2 - Craft & Polish Pro]` · Simulateur : un achat est payé avec de l'argent bloqué (compte à terme, PEL de moins de 4 ans, compte marqué « bloqué »)

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un retrait simulé écarte tout compte `HARD_LOCKED` à sa date (`accountAvailabilityStatus`), la règle du reste de l'app ; protégé par `simulator.test.ts`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/simulator.ts:220`, `src/lib/simulator.ts:233`, `src/lib/finance/availability.ts:138`
- **Preuve** : accountAvailabilityStatus : compte à terme HARD_LOCKED, PEL HARD_LOCKED, « Autre » bloqué HARD_LOCKED.<br>
  achat 8000 : [["Compte courant",500],["Livret A",1000],["Compte à terme",5000],["PEL",1500]] manque 0
- **Conséquence** : Il simule un achat de 8 000 € avec 1 500 € vraiment disponibles et 5 000 € sur un compte à terme jusqu'en 2029. Le simulateur répond que l'achat passe, sans rien qui manque. En réalité il manque 6 500 €.
- **Cause racine** : Le simulateur a sa propre liste de comptes bloqués (PER et PEE seulement), alors que la règle complète existe dans finance/availability.ts.
- **Remédiation cible** : Dans withdraw, écarter les comptes que accountAvailabilityStatus déclare bloqués à la date de l'achat, et supprimer BLOCKED_TYPES.
- **Tests attendus** : simulator.test.ts : achat avec compte à terme avant puis après l'échéance, PEL de 3 puis 5 ans, « Autre » bloqué ; vérifier le montant manquant.

<a id="audit-fin-27"></a>

#### AUDIT-FIN-27 · `[P2 - Craft & Polish Pro]` · Bilan du mois et repères de la courbe : le compte courant passe pour un retrait d'épargne

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`isSavingsAccount` est la seule liste des comptes d'épargne ; seul un virement entre deux d'entre eux est ignoré, un virement vers le compte courant est un retrait ; protégé par `monthSummary.test.ts` et `curveStory.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/monthSummary.ts:44`, `src/lib/curveStory.ts:49`, `src/lib/commands/balances.ts:90`
- **Preuve** : Compte courant actualisé de 2 500 € à 900 €, et 120 € retirés du Livret A :<br>
  « Plus gros retrait : 1 600 € le 10 décembre (Actualisation (-), Compte courant). »<br>
  « Retrait de 1 600 € : Actualisation (-) (Compte courant). »
- **Conséquence** : Il note le nouveau solde de son compte courant, comme Pécule le demande chaque mois. Le bilan du mois présente cette baisse ordinaire comme son plus gros retrait et cache le vrai retrait de 120 €. La courbe ajoute le même repère, avec un libellé technique.
- **Cause racine** : « Actualiser » crée un mouvement sans nature sur le compte courant. Les totaux d'épargne excluent ce type de compte (NOT_SAVINGS), mais ces deux textes ne le font pas.
- **Remédiation cible** : Exclure les comptes hors épargne avec la même liste partagée (voir le constat sur les règles recopiées). Dans curveStory, appliquer aussi isSavingsFlow.
- **Tests attendus** : monthSummary.test.ts et curveStory.test.ts : baisse de 1 600 € du compte courant ignorée, retrait de 120 € du livret annoncé.

<a id="audit-fin-28"></a>

#### AUDIT-FIN-28 · `[P2 - Craft & Polish Pro]` · Veille fiscale : un changement de taux du barème est proposé sans être montré, et un barème ancien ou incomplet est accepté

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`readTaxBrackets` n'accepte qu'un barème complet, officiel et au moins aussi récent que le dernier connu, et dit pourquoi il en écarte un ; la proposition montre chaque tranche changée avec son taux ; protégé par `fiscalWatch.test.ts` et `useFiscalWatch.test.ts`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/fiscalWatch.ts:209-225`, `src/components/FiscalWatchCard.tsx:103-111`
- **Preuve** : Mesure, tranche à 30 % passée à 31 % : current « 11 600 € / 29 579 € / 84 577 € / 181 917 € », proposed identique, source exemple.com. Barème 2025 proposé pour remplacer 2026, puis « année du barème après application 2025 -> rappel Barème 2026 ». Quatre tranches sans la dernière : proposé et applicable ; impôt sur 300 000 € : 57865 contre 111524.
- **Conséquence** : L'IA relève mal un taux ou la loi n'en change qu'un. La carte affiche « 11 600 € / 29 579 €… → 11 600 € / 29 579 €… » : deux textes identiques, avec « Appliquer ». L'utilisateur valide sans pouvoir voir que la tranche à 30 % passe à 31 %, et tous les calculs d'impôt changent.
- **Cause racine** : Le texte de la proposition ne liste que les bornes. Les contrôles s'arrêtent à « croissant » et « 50 % au plus » : ni nombre de tranches (le commentaire dit 5, le code accepte 4 à 7), ni dernière tranche sans limite, ni année au moins égale à celle en vigueur, ni source officielle exigée comme pour les plafonds (l.61-70).
- **Remédiation cible** : Afficher chaque tranche avec son taux (« jusqu'à 29 579 € : 11 % ») et n'indiquer que les lignes changées. Exiger une dernière tranche sans limite, une première à 0 %, une année au moins égale à taxScaleYear et une source gouv.fr.
- **Tests attendus** : fiscalWatch.test.ts : taux seul modifié, donc textes différents ; barème d'une année antérieure, dernière tranche limitée ou source non officielle, donc aucune proposition.
- **Nuance** : Le barème incomplet, l'année antérieure et la source non officielle ne concernent que la lecture de secours par Gemini. Le défaut commun aux deux chemins est l'affichage : on valide sans voir le taux qui change. L'effet porte sur des estimations d'impôt, jamais sur un solde.

<a id="audit-fin-29"></a>

#### AUDIT-FIN-29 · `[P2 - Craft & Polish Pro]` · Rituel de paie : si l'épargne saisie est trop haute, Pécule dit qu'il manque de l'argent « pour les virements fixes »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (la barre sépare la paie trop courte (`missingFixed`) de l'épargne trop haute (`over`) ; la phrase dit de combien, « Ramener l'épargne à … » corrige en un geste ; la carte « Ma paie » suit aussi les montants saisis ; protégé par `pilotView.test.ts`, `PayReceivedSheet.test.tsx` et `PayChecklist.test.tsx`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/pilotView.ts:80`, `src/components/pilot/PayReceivedSheet.tsx:521`, `src/components/pilot/PayBar.tsx:70`, `src/components/PayChecklist.tsx:121`
- **Preuve** : missingFixed = leisure &lt; 0 ? -leisure : 0. Sortie pour 2 000 € reçus et 900 € de virements fixes :<br>
  épargne saisie 1500 : Répartition de 2 000 € : virements fixes 900 €, épargne 1 500 €, plaisir 0 € (prévu 250 €). Il manque 400 € pour les virements fixes.
- **Conséquence** : Paie de 2 000 €, 900 € de virements fixes largement couverts. L'utilisateur monte l'épargne à 1 500 €. La feuille annonce en rouge « Il manque 400 € pour les virements fixes : à prendre sur votre épargne disponible ». Le vrai message est : vous placez 400 € de plus que ce que vous avez. Le conseil donné revient à retirer de l'épargne pour en placer. L'enregistrement reste possible sans autre avertissement.
- **Cause racine** : Le même champ (missingFixed) sert à deux causes : la paie ne couvre pas les fixes, et le total saisi dépasse l'argent disponible. Le test PayReceivedSheet.test.tsx:245 fige la mauvaise phrase.
- **Remédiation cible** : Distinguer les deux cas : si virements fixes ≤ argent disponible, écrire « Vous répartissez 400 € de plus que les 2 000 € disponibles : baissez l'épargne. » et proposer un bouton qui ramène l'épargne au maximum possible. Garder l'ancienne phrase quand les fixes dépassent seuls le disponible.
- **Tests attendus** : livePayBar et PayReceivedSheet : les deux cas, avec leur phrase ; corriger l'attente du test existant.
- **Nuance** : Un test fige la phrase fausse : il change avec le code.

<a id="audit-fin-30"></a>

#### AUDIT-FIN-30 · `[P2 - Craft & Polish Pro]` · Pilotage : passer sur « Brut mensuel » change le salaire, et vider le net enregistre un brut négatif

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (aucun appel quand on quitte un champ inchangé dans `NumberInput`, `emptyBehavior="keep"` sur les trois champs de salaire et plancher à 0 € sur le brut calculé ; protégé par `NumberInput.test.tsx` et `AssistantPilot.test.tsx`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AssistantPilot.tsx:176`, `src/components/AssistantPilot.tsx:177`, `src/components/AssistantPilot.tsx:377`
- **Preuve** : Mesure :<br>
  brut annuel 35 000, champ Brut mensuel « 2 917 », focus puis sortie sans rien taper : {"grossAnnual":35004}<br>
  Net avant impôt vidé : {"grossAnnual":-943.16}
- **Conséquence** : Avec 35 000 € par an, toucher « Brut mensuel » puis un autre champ enregistre 35 004 € sur Drive. Vider « Net avant impôt » et sortir laisse un brut de -943,16 € par an, donc une paie et un impôt faux partout jusqu'à la prochaine correction.
- **Cause racine** : Le champ affiche un douzième arrondi à l'euro et NumberInput renvoie cette valeur à la sortie, même inchangée. La conversion du net n'a pas de plancher.
- **Remédiation cible** : Ne rien enregistrer si la valeur rendue est celle affichée (MoneyField de la clôture le fait déjà), idéalement dans NumberInput lui-même. Plancher à 0 pour le brut calculé. Un champ vidé ne change rien.
- **Tests attendus** : Focus puis sortie sur chaque champ du salaire : aucun appel. Net vidé : aucun brut négatif.
- **Nuance** : Seulement en mode estimation : avec une fiche de paie active, ces champs sont en lecture seule.

<a id="audit-fin-31"></a>

#### AUDIT-FIN-31 · `[P2 - Craft & Polish Pro]` · Deux fiches de paie d'un même mois ne sont jamais additionnées : courbe fausse, fausse hausse de salaire, paie sous-estimée

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une seule lecture des fiches mois par mois, `payslipMonths` : la courbe, les avantages et le résumé pour Gemini additionnent ; la hausse de salaire et le contrôle des fiches écartent la fiche qui « s'ajoute », un rappel ne se répétant pas ; un total auquel il manque un montant n'est pas affiché ; protégé par `payslipChecks.test.ts`, `projection.test.ts`, `planning.test.ts`, `motivation.test.ts` et `askSnapshot.test.ts`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Payslips.tsx:111`, `src/components/Payslips.tsx:114`, `src/components/Payslips.tsx:168`, `src/components/Payslips.tsx:193`, `src/components/Payslips.tsx:209`, `src/lib/projection.ts:160`, `src/lib/askSnapshot.ts:153`, `src/lib/planning.ts:238`, `src/app/usePayRaise.ts:31`
- **Preuve** : Mesure :<br>
  trois fiches à 2 300 € et une seconde de 420 € en novembre (« s'ajoute ») : « Votre salaire net est passé de 2 300 € à 420 € en 2 mois (−1 880 €). »<br>
  fiche d'octobre avec seulement un net avant impôt de 2 500 € : ligne « 2 500 € net payé » et « passé de 2 500 € à 2 300 € »
- **Conséquence** : Un rappel de salaire de 420 € enregistré avec « Ajouter » fait annoncer une chute de 1 880 € alors que le mois rapporte 2 720 €. Une fiche sans net payé est présentée comme « net payé ». Rien n'est enregistré à tort : c'est l'information affichée qui est fausse.
- **Cause racine** : La courbe parcourt les fiches et non les mois. netPaid ?? netAmount remplace une grandeur par une autre sans changer le libellé.
- **Remédiation cible** : Additionner par mois les fiches retenues par countedPayslips (lib/payslipChecks). Ne tracer que le net payé, ou dire « net avant impôt » sur la ligne concernée et l'exclure de la courbe.
- **Tests attendus** : Payslips.test : deux fiches en novembre dont une « s'ajoute » → un point à 2 720 € ; fiche sans net payé → libellé exact, absente de la courbe.
- **Nuance** : Cas réel limité à « Ajouter (deux fiches ce mois-ci) » : « Remplacer » supprime l'ancienne fiche (PayslipImportParts.tsx:164-169). Accepter la fausse hausse n'augmente l'épargne prévue que si un montant fixe est réglé. Le tableau de données utilise aussi le mois comme clé, donc en double pour ces deux fiches. Le « net avant impôt » nommé « net payé » est propre à la courbe.
- **Constats réunis ici** :
  - *Deux fiches de paie d'un même mois : fausse hausse de salaire et paie sous-estimée dans le résumé* — Octobre 2 100 € ; novembre 2 100 € plus une fiche « s'ajoute » de 900 € :<br>
    detectPayRaise : previousNet 900, latestNet 2100, delta 1200 (rien si les fiches sont enregistrées dans l'autre ordre)<br>
    résumé Gemini : {"mois":"2026-11","netVerse":900}<br>
    Remédiation : Passer par countedPayslips, additionner par mois, puis comparer les deux derniers mois différents. Même traitement pour le résumé et pour benefitsFromPayslips (« 3 dernières fiches » devient 3 derniers mois).

<a id="audit-fin-32"></a>

#### AUDIT-FIN-32 · `[P2 - Craft & Polish Pro]` · Rendement : taux et plafonds écrits en dur dans les textes, et colonne « Si tout retiré » trompeuse

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (taux, durées et plafonds des textes composés par `formatFraction` et `legalEUR` d'après les paramètres et les constantes ; colonne renommée « Gain net si tout retiré » et total limité aux comptes chiffrés ; protégé par `Yield.test.tsx`, `taxReturn.test.ts`, `accountTypes.test.ts` et `glossary.test.ts`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Yield.tsx:485`, `src/components/Yield.tsx:487`, `src/components/Yield.tsx:496`, `src/components/Yield.tsx:303`, `src/components/Yield.tsx:35`
- **Preuve** : « (31,4 % en 2026 prélèvements sociaux compris, 30 % sur l'assurance vie) », « abattement annuel de 4 600 € », « taux forfaitaire de 12,8 % » : texte fixe.<br>
  key: 'net', header: 'Si tout retiré' → &lt;MoneyText value={gain - tax.socialCharges - tax.incomeTax} />
- **Conséquence** : Vous corrigez les prélèvements sociaux dans les Paramètres, ou la veille en propose de nouveaux : les montants changent, mais la note affirme toujours 31,4 %. Autre piège : une assurance vie de 4 300 € avec 300 € de gain affiche environ 210 € sous « Si tout retiré ». On peut croire que tout retirer ne rapporte que 210 €, alors que c'est le gain net et que l'on reçoit environ 4 210 €.
- **Cause racine** : Les notes ont été rédigées avec les valeurs du moment au lieu de lire fiscalConfig. Le titre de colonne nomme l'action, pas le montant montré.
- **Remédiation cible** : Composer les phrases à partir de la configuration (prélèvements sociaux + impôt forfaitaire). Renommer la colonne « Gain net si retiré », ou afficher le montant reçu avec le gain net dessous. Écrire « 7,5 % » avec une espace insécable.
- **Tests attendus** : Yield.test : avec des prélèvements à 20 %, la note affiche 32,8 %. L'en-tête de colonne contient « Gain ».
- **Nuance** : La colonne « Si tout retiré » est expliquée juste au-dessus du tableau (Yield.tsx:456) : il reste un titre à améliorer. Les taux écrits dans les textes sont le vrai défaut : la note dit « en 2026 » et sera en retard dès janvier.

<a id="audit-fin-33"></a>

#### AUDIT-FIN-33 · `[P3 - Évolution Produit]` · Intérêts de l'année affichés avant impôt dans « Votre année », le résumé donné à Gemini et les rappels du serveur

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`computeCreditedInterest`, `computeCreditedParentalInterest` et `yearInterest` : « Votre année », Rendement, bilan du mois, retrait, restitution, résumé pour Gemini et serveur ; le montant noté à la clôture passe avant le calcul, Rendement compris ; rien n'est retenu sur un compte tenu à l'étranger ; protégé par `creditedInterest.test.ts`, `Yield.test.tsx` et `reminders.test.ts`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/agenda.ts:221`, `src/lib/askSnapshot.ts:107`, `src/lib/askSnapshot.ts:188`, `src/lib/monthSummary.ts:25`, `worker/src/reminders.ts:109`, `worker/src/reminders.ts:408`
- **Preuve** : ces endroits additionnent `computeAccruedInterest`, donc le montant avant impôt, pour tous les comptes. Depuis le lot 1.1, la clôture, Actualiser et la carte de janvier du Rendement passent par `computeCreditedInterest`, qui retire ce que la banque retient.
- **Conséquence** : Un livret bancaire de 10 000 € à 2 % rapporte 200 € avant impôt et 137,20 € crédités. La clôture propose 137,20 €, « Votre année » en compte 200 €. Aucun écart sur un Livret A, un LDDS ou un LEP, exonérés.
- **Cause racine** : Un seul calcul servait à deux questions : « combien le compte a-t-il produit ? » et « combien la banque verse-t-elle ? ».
- **Remédiation cible** : `computeCreditedInterest` partout où l'on parle d'argent reçu ; le montant avant impôt reste réservé à l'aide à la déclaration, où il est attendu.
- **Tests attendus** : concordance entre la clôture, « Votre année », le résumé Gemini et le bilan envoyé par le serveur, avec un livret bancaire et un Livret A.

<a id="audit-fin-34"></a>

#### AUDIT-FIN-34 · `[P3 - Évolution Produit]` · Paie déclarée après un prélèvement du mois : il est retiré deux fois de l'argent à répartir

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les prélèvements connus tombés entre l'arrivée de la paie et le solde lu sont rendus une fois à « ce qui restait » (`knownDebits`), au plus à hauteur de ce que le plan compte, et la feuille les nomme ; protégé par `knownDebits.test.ts`, `pay.test.ts` et `PayReceivedSheet.test.tsx`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/pilot/usePayReceivedForm.ts` (reste avant la paie), `src/lib/payDistribution.ts` (`recommendPayDistribution`), `src/lib/loan.ts` (`loanMonthOf`)
- **Preuve** : paie de 2 000 € reçue le 27 avril et déclarée le 6 mai, après un prélèvement de 310,45 € le 5 mai. Solde lu : 1 789,55 €. Reste avant la paie = 1 789,55 − 2 000 = −210,45 €, alors qu'il restait 100 €. La mensualité est aussi comptée dans les virements fixes.
- **Conséquence** : l'épargne conseillée baisse de 310,45 € de trop et la feuille parle d'un découvert qui n'existait pas. L'argent reste sur le compte courant et la paie suivante le reprend : l'erreur va vers la prudence. Un abonnement payé par carte a le même effet, depuis avant le prêt.
- **Cause racine** : le reste avant la paie se déduit d'un solde lu plus tard, sans savoir ce qui a été prélevé entre les deux.
- **Remédiation cible** : au calcul du reste, rendre les prélèvements connus (prêt, abonnements du compte courant) dont la date tombe entre la réception de la paie et le solde lu.
- **Tests attendus** : même plan que la paie soit déclarée la veille ou le lendemain d'un prélèvement, pour le prêt et pour un abonnement.

<a id="audit-fin-35"></a>
#### AUDIT-FIN-35 · `[P3 - Évolution Produit]` · Noter un retrait sur un PEA de moins de 5 ans ne dit pas que le plan se ferme

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/QuickAddModal.tsx`, `src/lib/commands/movements.ts` (`quickAdd`), `src/lib/commands/transfer.ts`
- **Preuve** : un retrait de 1 000 € noté sur un PEA ouvert en 2025 s'enregistre comme sur un livret. Rendement, lui, annonce que tout retrait ferme le plan.
- **Conséquence** : l'app montre encore un PEA ouvert, avec son reste placé, alors que la banque l'a fermé et a versé tout l'argent.
- **Cause racine** : l'ajout d'un mouvement ne lit pas les règles du compte.
- **Remédiation cible** : une phrase dans la feuille d'ajout et dans celle du virement, d'après `computeWithdrawalTax(…).closesPea` ; proposer de reporter le solde restant.
- **Tests attendus** : phrase présente sous 5 ans, absente après et pour un versement.

<a id="audit-fin-36"></a>
#### AUDIT-FIN-36 · `[P3 - Évolution Produit]` · Évolution : le repère « Livret A plein » disparaît si la loi relève ensuite le plafond

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.4) : les anciens plafonds sont gardés avec leur date (`ceilingsHistory`) ; un mois passé se juge avec le plafond de ce mois. · **Lot** : 3.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/curveStory.ts` (repère « plein »), `src/lib/finance/ceilings.ts`
- **Preuve** : Livret A arrivé à 22 950 € en novembre 2026, puis plafond porté à 25 000 € (exemple inventé). Le repère de novembre 2026 n'est plus sur la courbe.
- **Conséquence** : l'histoire de la courbe perd un fait vrai. Aucun montant n'est faux, et aucune hausse n'est annoncée aujourd'hui.
- **Cause racine** : l'app ne garde que le plafond en vigueur, pas celui de chaque époque ; avant le lot 1.7, la copie dans le compte en tenait lieu.
- **Remédiation cible** : à l'acceptation d'un nouveau plafond, garder l'ancien avec sa date de fin (réglages, `migrate()`, « Annuler »), et comparer chaque mois au plafond de ce mois.
- **Tests attendus** : repère conservé après une hausse ; pas de repère pour un livret qui n'atteint que l'ancien plafond après la hausse.

<a id="audit-fin-37"></a>

#### AUDIT-FIN-37 · `[P3 - Évolution Produit]` · Assurance vie en fonds euros : les prélèvements sociaux retenus chaque année par l'assureur ne sont pas retirés des intérêts affichés

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (prélèvements sociaux retirés sur la part en fonds euros ; part inconnue, le montant est dit « avant prélèvements sociaux » ; protégé par `creditedInterest.test.ts`, `finance.withdrawal.test.ts`, `Yield.test.tsx`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts` (`afterBankTax`), `src/components/Yield.tsx` (texte des gains en cas de retrait)
- **Preuve** : 10 000 € à 2,5 %, 100 % en fonds euros (exemple inventé). Rendement et « Votre année » annoncent 250 € versés, alors que Rendement écrit plus bas que ces prélèvements « sont déjà retenus chaque année par l'assureur » : environ 207 €.
- **Conséquence** : intérêts d'assurance vie annoncés environ un sixième trop haut. Le solde, lui, reste celui que vous relevez.
- **Cause racine** : `YEARLY_TAXED_INTEREST_TYPES` ne connaît que les comptes entièrement imposés chaque année ; la part en fonds euros (`euroFundPct`) n'y est pas prise en compte.
- **Remédiation cible** : retirer les prélèvements sociaux de l'assurance vie sur la part en fonds euros quand elle est connue ; sinon, dire que le montant est avant prélèvements. Dire aussi si le taux saisi est celui annoncé par l'assureur, avant prélèvements.
- **Tests attendus** : 100 %, 60 % et part inconnue ; aucun double retrait avec « Si vous retiriez vos gains ».

<a id="audit-fin-38"></a>

#### AUDIT-FIN-38 · `[P3 - Évolution Produit]` · « Votre année 2025 » : les intérêts d'avant 2026 sont calculés avec les prélèvements sociaux de 2026

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (17,2 % pour les intérêts d'avant 2026, 18,6 % depuis, vérifié le 31 décembre 2026 sur economie.gouv.fr ; protégé par `creditedInterest.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts` (`afterBankTax`), `src/lib/finance/capitalTax.ts` (`socialChargesRateFor`)
- **Preuve** : livret bancaire de 10 000 € à 2 % ; « Votre année 2025 » annonce 137,20 €, soit 31,4 % retirés, alors que 18,6 % de prélèvements sociaux ne valent que depuis 2026 (loi de financement de la Sécurité sociale pour 2026) : environ 140 € avec 17,2 %.
- **Conséquence** : moins de 3 € d'écart sur cet exemple, pour une année passée seulement ; aucun pour un livret exonéré.
- **Cause racine** : les paramètres fiscaux n'existent qu'à leur valeur du moment, sans date d'effet.
- **Remédiation cible** : taux de prélèvements sociaux choisi par l'année des intérêts, avec sa source officielle, au moment où les taux futurs reçoivent leur date d'effet.
- **Tests attendus** : 31 décembre 2025 et 2026, livret bancaire et épargne logement ; montant figé d'une année passée inchangé.

<a id="audit-fin-39"></a>

#### AUDIT-FIN-39 · `[P3 - Évolution Produit]` · Corriger ensemble les deux parts d'un compte pouvait dater une correction un jour trop tard

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le premier jour du compte est lu avant toute correction ; protégé par `src/lib/audit/auditDocument.test.ts`, un cas fixe et 1 500 tirages au hasard, rejoués 40 000 fois) · **Lot** : 2.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/commands/repair.ts` (`absorb`)
- **Preuve** : trouvé par un tirage au hasard pendant la vérification du lot 2.4 (224e essai). Solde de départ de 500,00 € le 5 janvier que rien n'explique, et 0,01 € des parents le 6 : corriger les deux écarts date la correction de la part des parents du 6 au lieu du 5.
- **Conséquence** : dans « Vérifier mes données », le solde relu du seul premier jour pouvait changer, alors que l'écran promet qu'aucun solde ne bouge. Le solde du jour restait juste, et « Annuler » rendait tout.
- **Cause racine** : le premier jour était recalculé après la première correction, qui peut retirer le solde de départ.
- **Remédiation cible** : lire ce jour une fois, sur le compte tel qu'il était.
- **Tests attendus** : les deux parts corrigées ensemble, solde de départ retiré.

<a id="audit-fin-40"></a>

#### AUDIT-FIN-40 · `[P3 - Évolution Produit]` · Un versement dont le libellé parle d’intérêts compte à la fois comme épargne et comme intérêts

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/savings.ts` (`isSavingsFlow`), `src/lib/finance/interest.ts` (`isInterestMovement`)
- **Preuve** : trouvé par la concordance du lot 5.2. Un versement de 12,35 € sans marque, nommé « Régularisation trimestrielle des intérêts créditeurs », figure dans « mis de côté » et dans les intérêts de « Votre année ». L’ajout rapide, « Actualiser », la lecture d’un relevé et la clôture posent la marque ; un mouvement renommé après coup, ou saisi avant le 29 octobre 2026, ne l’a pas.
- **Conséquence** : le même argent est annoncé deux fois, jusqu’à ce que la clôture de l’année le range en intérêts.
- **Cause racine** : la nature d’un mouvement se lit dans sa marque pour l’épargne, et dans son libellé pour les intérêts.
- **Remédiation cible** : ne pas deviner : un virement d’intérêts fait à la main entre deux comptes porte le même libellé et reste de l’épargne. Demander une fois, sur le mouvement (« Ce sont des intérêts, ou de l’argent que vous avez versé ? »), garder la réponse avec lui, et la faire lire par les deux règles.
- **Tests attendus** : réponse « intérêts », réponse « versement », sans réponse ; compte de placement ; le test marqué « AUDIT-FIN-40, ouvert » de `src/test/chaos/concordance.test.ts` est redevenu ordinaire.

<a id="audit-fin-41"></a>

#### AUDIT-FIN-41 · `[P3 - Évolution Produit]` · « Votre année » pouvait afficher 1 € de moins sur le total mis de côté

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (somme en centimes entiers dans `computeYearReview`, et tout montant affiché sans centimes part du montant au centime dans `formatEUR` ; protégé par `src/test/chaos/concordance.test.ts` et `src/lib/format.test.ts`) · **Lot** : 5.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/agenda.ts` (`computeYearReview`), `src/lib/format.ts` (`formatEUR`)
- **Preuve** : trouvé par la concordance du lot 5.2, sur un document inventé de 5 000 mouvements : 287 026 € affichés pour 287 026,50 €.
- **Conséquence** : un euro d’écart avec les autres écrans, quand le total tombe sur cinquante centimes.
- **Cause racine** : douze montants additionnés en nombres à virgule, puis arrondis à l’euro sans repasser par le centime.
- **Remédiation cible** : additionner en centimes, et arrondir au centime avant d’arrondir à l’euro, à un seul endroit.
- **Tests attendus** : le cas trouvé, et un total qui finit par 49,999 999 centimes.

<a id="audit-fin-42"></a>

#### AUDIT-FIN-42 · `[P3 - Évolution Produit]` · Le résumé donné à Gemini comptait déjà un mouvement daté de plus tard

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`buildAskSnapshot` lit les soldes du jour avec `currentBalance`, comme l’Accueil ; protégé par `src/test/chaos/concordance.test.ts`, aux 24 dates) · **Lot** : 5.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/askSnapshot.ts` (`totaux`, `comptes`)
- **Preuve** : trouvé par la concordance du lot 5.2 : 1 000 € au 31 janvier et 500 € datés du 10 février donnent 1 000 € sur l’Accueil et 1 500 € dans le résumé.
- **Conséquence** : une réponse de « Demander à Pécule » pouvait contredire l’Accueil tant que la date n’était pas passée.
- **Cause racine** : le résumé lisait le montant du compte au lieu du solde du jour.
- **Remédiation cible** : la même fonction que l’Accueil.
- **Tests attendus** : soldes, part propre et part des parents, compte par compte, aux 24 dates.

### Dates et calendrier

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-TIME-01](#audit-time-01) | P1 | « Résiliez avant le… » : date trop tardive de un à trois jours quand le prélèvement tombe en fin de mois | 1.10 |
| [AUDIT-TIME-02](#audit-time-02) | P1 | « Demander à Pécule » : du jour de paie de décembre au 31, le total « depuis le 1er janvier » repart presque de zéro | 1.10 |
| [AUDIT-TIME-03](#audit-time-03) | P2 | Un taux annoncé pour plus tard s'affiche et sert tout de suite | 1.10 |
| [AUDIT-TIME-04](#audit-time-04) | P2 | Préavis déjà passé : l'écran demande encore de résilier avant une date dépassée, et l'agenda perd l'abonnement | 1.10 |
| [AUDIT-TIME-05](#audit-time-05) | P2 | Fiche de paie enregistrée entre minuit et 1 h (2 h l'été) : le mois d'épargne commence la veille | 1.10 |
| [AUDIT-TIME-06](#audit-time-06) | P2 | « Jour de paie » vers Google Agenda : le 27 décembre 2026, un dimanche, alors que Pécule attend la paie le 24 | 1.10 |
| [AUDIT-TIME-07](#audit-time-07) | P2 | Abonnements : dates figées si l'app reste ouverte plusieurs jours | 1.10 |
| [AUDIT-TIME-08](#audit-time-08) | P2 | Conflit entre appareils : fichier exporté daté de la veille après minuit, et zone de confirmation mal décrite | 1.10 |
| [AUDIT-TIME-09](#audit-time-09) | P2 | Bilan de paie : le mois passé est jugé avec le plan d'épargne d'aujourd'hui | 1.10 |
| [AUDIT-TIME-10](#audit-time-10) | P2 | Simulateur : les paies déclarées ne sont pas transmises, un versement fait le jour d'une paie en avance compte dans le mauvais mois | 1.10 |

<a id="audit-time-01"></a>

#### AUDIT-TIME-01 · `[P1 - Dette Majeure]` · « Résiliez avant le… » : date trop tardive de un à trois jours quand le prélèvement tombe en fin de mois

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une seule échéance, `cancelDeadline`, calculée sur le vrai jour de prélèvement ; protégé par `subscriptions.test.ts`, `planning.test.ts` : toutes les fins de mois de 2026 à 2028) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/planning.ts:208`, `src/lib/planning.ts:209`, `src/lib/calendarLinks.ts:25`, `src/components/Subscriptions.tsx:218`
- **Preuve** : trimestriel 2025-11-30 | prochain prélèvement 28/02/2027 | limite affichée 2027-01-31 | limite réelle 29/01/2027<br>
  semestriel 2026-08-31 | prochain prélèvement 28/02/2027 | limite affichée 2027-02-01 | limite réelle 29/01/2027<br>
  annuel 2024-02-29 | prochain prélèvement 28/02/2027 | limite affichée 2027-01-30 | limite réelle 29/01/2027
- **Conséquence** : Une box à 90 € par trimestre, prélevée le 30, avec 30 jours de préavis. Le même écran annonce le prochain prélèvement le 28 février 2027, mais demande de résilier avant le 31 janvier. La vraie limite est le 29 janvier : résilier le 30 en suivant Pécule fait payer un trimestre de plus. La date fausse part aussi dans Google Agenda (« Dernier jour pour résilier »).
- **Cause racine** : reviewSubscriptions refait sa propre avance de date, trimestre par trimestre : le 30 février devient le 2 mars, et le décalage reste ensuite. nextSubscriptionDate gère déjà ce cas en ramenant au dernier jour du mois.
- **Remédiation cible** : Remplacer la boucle par nextSubscriptionDate(s, asOf), puis retirer le préavis.
- **Tests attendus** : planning.test.ts : prélèvements ancrés le 29, 30 et 31, trimestriel, semestriel et annuel (29 février) ; la limite est toujours nextSubscriptionDate moins le préavis. Le seul test actuel utilise un 15 du mois.
- **Nuance** : Le plus simple est de réutiliser nextSubscriptionDate (lib/finance/subscriptions.ts), déjà borné à la fin du mois et testé (finance.withdrawal.test.ts:99).

<a id="audit-time-02"></a>

#### AUDIT-TIME-02 · `[P1 - Dette Majeure]` · « Demander à Pécule » : du jour de paie de décembre au 31, le total « depuis le 1er janvier » repart presque de zéro

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (année et trimestre civils ; ce qui est placé pour la période suivante est donné à part ; protégé par `askSnapshot.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/askSnapshot.ts:121`, `src/lib/askSnapshot.ts:122`, `src/lib/askSnapshot.ts:180`
- **Preuve** : 700 € par mois toute l'année 2026, puis 100 € le 26 décembre :<br>
  2026-12-20 {moisEpargneEnCours 2026-12, ceTrimestre 2100, depuisLe1erJanvier 8400, interets.annee 2026}<br>
  2026-12-28 {moisEpargneEnCours 2027-01, ceTrimestre 100, depuisLe1erJanvier 100, interets.annee 2026}
- **Conséquence** : Le 28 décembre 2026, il demande combien il a mis de côté depuis le 1er janvier. Le résumé envoyé à Gemini porte 100 € au lieu de 8 400 €, avec des intérêts étiquetés 2026 juste à côté. Le même jour, « Votre année 2026 » affiche 8 400 €. Le défaut est actif en ce moment et revient chaque fin d'année.
- **Cause racine** : L'année et le trimestre viennent de la clé du mois d'épargne en cours. Après la paie de décembre, cette clé est janvier de l'année suivante, alors que le champ s'appelle « depuis le 1er janvier » et que le reste du résumé suit l'année civile.
- **Remédiation cible** : Calculer le total avec l'année civile du jour (mois d'épargne de janvier à décembre de cette année), comme computeYearReview. Donner à part, avec un nom clair, ce qui est déjà placé pour l'année suivante. Même correction pour le trimestre.
- **Tests attendus** : askSnapshot.test.ts : le 28 décembre avec jour de paie le 27, depuisLe1erJanvier est égal à computeYearReview(...).saved de l'année en cours ; même contrôle le 2 janvier.

<a id="audit-time-03"></a>

#### AUDIT-TIME-03 · `[P2 - Craft & Polish Pro]` · Un taux annoncé pour plus tard s'affiche et sert tout de suite

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`rateOn` donne le taux du jour à chaque écran et à chaque calcul, `nextRateChange` le suivant avec sa date ; les projections gardent le dernier taux connu ; un taux relevé pour aujourd'hui n'efface plus celui qui est annoncé (`applyRateFrom`) ; protégé par `futureRate.test.ts`, `rateChanges.test.ts`, `fiscalWatch.test.ts`, `yearClosing.test.ts`, `RegulatedRatesEditor.test.tsx`, `Yield.test.tsx`, `AccountForm.types.test.tsx`) · **Lot** : 1.10 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts:458`, `src/lib/finance/interest.ts:469`, `src/components/RegulatedRatesEditor.tsx:63`, `src/components/Yield.tsx:94`, `src/lib/needMoney.ts:88`, `src/lib/finance/placement.ts:214`
- **Preuve** : applyRateChange écrit le nouveau taux dans `interestRate` quelle que soit la date d'effet. Mesure : saisie le 16 janvier d'un taux de 1,5 % au 1er février -> interestRate 1.5, rateHistory [{date:'2027-02-01', rate:1.7}]. Les intérêts acquis (rateAtDate) restent justes ; ce sont les lecteurs directs de `interestRate` qui se trompent.
- **Conséquence** : Le nouveau taux du Livret A est annoncé mi-janvier pour le 1er février. Vous le saisissez aussitôt avec la bonne date. Du 16 au 31 janvier, Rendement affiche 1,5 % alors que la banque paie encore 1,7 %, et le classement des livrets (où placer, où puiser, alertes de livret mieux rémunéré) se fait déjà sur le nouveau taux.
- **Cause racine** : Le même champ veut dire « dernier taux connu » pour l'historique et « taux du jour » pour une dizaine de lecteurs.
- **Remédiation cible** : Exposer une fonction `rateToday(account)` fondée sur rateAtDate et l'utiliser dans les lecteurs directs, en gardant le dernier taux pour les projections. Afficher « 1,7 %, puis 1,5 % le 1er février » tant que la date n'est pas passée.
- **Tests attendus** : rates.test.ts et Yield.test.tsx : taux futur, valeur affichée la veille et le jour de la date d'effet ; ordre des livrets inchangé avant cette date.

<a id="audit-time-04"></a>

#### AUDIT-TIME-04 · `[P2 - Craft & Polish Pro]` · Préavis déjà passé : l'écran demande encore de résilier avant une date dépassée, et l'agenda perd l'abonnement

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (« Trop tard pour le prélèvement du … », puis la date suivante, à l'écran et dans l'agenda ; préavis borné de 1 à 365 jours ; protégé par `Subscriptions.test.tsx`, `planning.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/planning.ts:209`, `src/components/Subscriptions.tsx:218`, `src/lib/calendarLinks.ts:25`
- **Preuve** : Le 24/12/2026, prélèvement annuel le 10/01, préavis de 30 jours : cancelBy = 2026-12-11.<br>
  Écran : « résiliez avant le &lt;date> ». Google Agenda, pour la même date : « Dernier jour pour résilier ».
- **Conséquence** : Le 24 décembre, l'écran affiche « Pour ne pas renouveler : résiliez avant le 11 décembre 2026 », sans dire que c'est trop tard. Le lien vers Google Agenda disparaît au lieu de proposer la limite de l'année suivante. De plus, « avant le 11 » veut dire le 10 au plus tard, alors que l'agenda appelle le 11 « dernier jour ».
- **Cause racine** : La limite est calculée seulement pour le prochain prélèvement, sans la comparer à aujourd'hui. Les deux textes ne traitent pas le jour limite de la même façon.
- **Remédiation cible** : Si la limite est passée, dire « Trop tard pour le 10 janvier » et donner la prochaine limite utile, reprise par Google Agenda. Choisir un seul mot : « au plus tard le ».
- **Tests attendus** : planning.test.ts : la veille, le jour même et le lendemain de la limite. calendarLinks.test.ts : l'abonnement reste proposé avec la limite suivante.

<a id="audit-time-05"></a>

#### AUDIT-TIME-05 · `[P2 - Craft & Polish Pro]` · Fiche de paie enregistrée entre minuit et 1 h (2 h l'été) : le mois d'épargne commence la veille

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un instant se convertit en jour de Paris par `parisDayOf`, dans l'app et sur le serveur ; règle de lint contre `toISOString().slice` ; protégé par `dates.test.ts`, `payCalendar.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/payCalendar.ts:156`, `src/components/payslips/usePayslipImport.ts:224`
- **Preuve** : Fiche enregistrée le 27/10/2026 à 00:30 à Paris -> addedAt 2026-10-26T23:30:00.000Z -> { start: '2026-10-26', source: 'payslip' }
- **Conséquence** : Il enregistre sa fiche à 0 h 30 le 27 octobre, avant de déclarer sa paie. Le mois d'épargne de novembre s'ouvre le 26 : un versement ou un retrait daté du 26 passe d'octobre à novembre. Cela disparaît dès que la paie est déclarée.
- **Cause racine** : L'heure d'enregistrement est gardée en temps universel, puis ses dix premiers caractères servent de jour local.
- **Remédiation cible** : Convertir avec formatISODay(new Date(p.addedAt)) avant de comparer au jour de paie. Côté serveur, utiliser le jour à Paris (parisCivilDate).
- **Tests attendus** : payCalendar.test.ts en heure de Paris : fiche ajoutée à 0 h 30 l'hiver et à 1 h 30 l'été, début égal au jour local.
- **Nuance** : Sans effet dès que la paie est déclarée (payWindows remplace la date attendue). Fenêtre d'une à deux heures par nuit : bas de P2.

<a id="audit-time-06"></a>

#### AUDIT-TIME-06 · `[P2 - Craft & Polish Pro]` · « Jour de paie » vers Google Agenda : le 27 décembre 2026, un dimanche, alors que Pécule attend la paie le 24

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le rappel part de la prochaine paie prévue, et dit ce qui se passe quand le 27 tombe un week-end ou un jour férié ; protégé par `calendarLinks.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/calendarLinks.ts:30`, `src/lib/calendarLinks.test.ts:24`, `src/components/agenda/CalendarSheet.tsx:31`
- **Preuve** : Au 20 novembre 2026 : Google Agenda 2026-12-27 | agenda de Pécule 2026-12-24 2027-01-27 2027-02-26
- **Conséquence** : Il ajoute son jour de paie à Google Agenda. L'alarme sonne le dimanche 27 décembre, puis le samedi 27 février, alors que l'agenda de Pécule annonce le 24 décembre et le 26 février. Un rendez-vous mensuel fixe ne peut pas suivre les jours ouvrés, mais la feuille ne le dit pas.
- **Cause racine** : Le lien utilise le jour réglé (effectivePayday) et une répétition fixe. La règle du dernier jour ouvré (expectedPayDate) n'est ni appliquée à la première date, ni expliquée. Le test fige le 27.
- **Remédiation cible** : Écrire sous la ligne : « Si le 27 tombe un week-end ou un jour férié, la paie arrive avant : Pécule vous donne la bonne date. » Autre choix : proposer les prochaines paies une par une avec expectedPayDate.
- **Tests attendus** : calendarLinks.test.ts : première date le 24 décembre 2026, ou présence de la mention à l'écran.

<a id="audit-time-07"></a>

#### AUDIT-TIME-07 · `[P2 - Craft & Polish Pro]` · Abonnements : dates figées si l'app reste ouverte plusieurs jours

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`useToday` partout où un calcul était gardé en mémoire : abonnements, Rendement, Évolution, « Et si… », clôture, « Votre année », plan solo, Pilotage ; protégé par `Subscriptions.test.tsx`, `Yield.test.tsx`, `History.test.tsx` : passage de minuit) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Subscriptions.tsx:55`, `src/components/Subscriptions.tsx:75`
- **Preuve** : const EMPTY = { …, anchorDate: localTodayISO(), … } au chargement du module ; rows mémorisé sur [subscriptions] seulement, avec today lu dedans (règle react-hooks désactivée).
- **Conséquence** : PWA ouverte le 24 décembre et reprise le 27 : un nouvel abonnement est prérempli au 24/12, donc rappel trois jours trop tôt chaque mois. La liste affiche encore « dans 5 jours » pour le 29 décembre tant que l'écran n'est pas remonté.
- **Cause racine** : Heure lue une fois au chargement, au lieu d'être lue à l'ouverture du formulaire ou au changement de jour.
- **Remédiation cible** : Fabriquer le formulaire vide par une fonction, appelée à l'ouverture et après chaque ajout. Ajouter la date du jour aux dépendances du calcul des lignes.
- **Tests attendus** : Horloge simulée : avancer de trois jours, vider le formulaire → date du jour ; la ligne affiche « dans 2 jours ».
- **Nuance** : Le défaut est caché par la dérogation ESLint sans motif de Subscriptions.tsx:81 (voir AUDIT-REPO-03).

<a id="audit-time-08"></a>

#### AUDIT-TIME-08 · `[P2 - Craft & Polish Pro]` · Conflit entre appareils : fichier exporté daté de la veille après minuit, et zone de confirmation mal décrite

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (fichier daté du jour affiché ; la confirmation est un groupe nommé ; protégé par `SyncDialogs.test.tsx`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/sync/ConflictDialog.tsx:116`, `src/components/sync/ConflictDialog.tsx:198`
- **Preuve** : const day = clockDate().toISOString().slice(0, 10);<br>
  &lt;div ref={confirmRef} tabIndex={-1} aria-label="Confirmer votre choix" …> (aucun rôle)
- **Conséquence** : Le 1er janvier à 0 h 30, vous exportez la version écartée : le fichier s'appelle « …-2026-12-31.json ». En été, l'écart dure jusqu'à 2 h. Par ailleurs, l'étiquette posée sur un bloc sans rôle est ignorée par la plupart des lecteurs d'écran quand le focus y arrive.
- **Cause racine** : toISOString donne l'heure universelle, pas celle de Paris. Les autres écrans utilisent localTodayISO.
- **Remédiation cible** : Remplacer par localTodayISO(). Ajouter role="group" au bloc de confirmation.
- **Tests attendus** : SyncDialogs.test : horloge au 1er janvier 0 h 30, heure de Paris, nom de fichier en 2027-01-01. Le bloc est trouvé par son rôle et son nom.
- **Nuance** : Seul le nom du fichier exporté est faux, son contenu est bon.

<a id="audit-time-09"></a>

#### AUDIT-TIME-09 · `[P2 - Craft & Polish Pro]` · Bilan de paie : le mois passé est jugé avec le plan d'épargne d'aujourd'hui

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le mois est jugé avec le plan figé avec sa paie (`frozenSavings`), épargne sans compte comprise (`unplaced`) ; sans plan figé, aucun objectif annoncé ; protégé par `motivation.test.ts`, `payDistribution.test.ts`, `pay.test.ts`, `reminders.test.ts`) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/motivation.ts:408-413`, `src/components/Dashboard.tsx:231-234`, `src/components/pilot/usePayReceivedForm.ts:115-116`
- **Preuve** : Mesure, même mois à 650 € : plan de 800 € → « Bon mois : 650 € mis de côté. » ; plan de 500 € → « Objectif tenu : 150 € de plus que prévu. »
- **Conséquence** : En novembre, le plan était de 800 € et 650 € ont été versés. Le 1er décembre, l'utilisateur baisse son plan à 500 €. Le bilan de novembre annonce alors « Objectif tenu : 150 € de plus que prévu », alors qu'il manquait 150 €.
- **Cause racine** : computePayReview reçoit le plan courant ; le plan en vigueur pendant le mois jugé n'est pas transmis.
- **Remédiation cible** : Utiliser le plan figé avec la paie du mois jugé quand il existe ; sinon, ne pas parler d'objectif tenu.
- **Tests attendus** : motivation.test.ts : plan changé après la fin du mois, texte du bilan inchangé.
- **Nuance** : Seul le texte est touché : le bon mois, la série et les montants restent justes. Il faut que le plan ait changé entre la fin du mois et la validation du bilan.

<a id="audit-time-10"></a>

#### AUDIT-TIME-10 · `[P2 - Craft & Polish Pro]` · Simulateur : les paies déclarées ne sont pas transmises, un versement fait le jour d'une paie en avance compte dans le mauvais mois

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (l'écran transmet les paies déclarées, et `pastMonthlySavings` les exige : les oublier ne compile plus ; protégé par ce contrôle des types et par `simulator.test.ts` : mêmes mois que l'Accueil) · **Lot** : 1.10 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Simulator.tsx:94`, `src/app/ScreenRouter.tsx:271`, `src/lib/simulator.ts:100`
- **Preuve** : Paie de janvier reçue le 23/12 (prévue le 24), 900 € placés ce jour-là, 800 € placés pour décembre :<br>
  sans les paies (écran actuel) : [0,1700]<br>
  avec les paies : [0,800]
- **Conséquence** : La paie arrive le 23 décembre au lieu du 24 et il place 900 € le jour même. L'Accueil et le bilan du mois comptent décembre à 800 €. La fourchette de « Et si… » prend 1 700 € pour décembre et élargit d'autant ses scénarios hauts.
- **Cause racine** : pastMonthlySavings accepte la liste des paies déclarées, mais l'écran ne la reçoit pas et ne la passe pas. Le paramètre est facultatif, donc rien ne le signale.
- **Remédiation cible** : Passer doc.pays au simulateur puis à pastMonthlySavings, et rendre le paramètre obligatoire pour que TypeScript refuse un oubli.
- **Tests attendus** : Simulator.test.tsx ou simulator.test.ts : paie avancée au 23 décembre, mêmes montants mensuels que savingsByMonth.
- **Nuance** : L'effet se limite à la fourchette du simulateur, pas aux soldes ni à l'objectif du mois.

### Intégrité et perte de données

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-DATA-01](#audit-data-01) | P1 | « Annuler » n'est exact que pour la dernière opération : deux annulations à la suite remettent l'opération qu'on vient d'annuler, ou font disparaître de l'argent | 1.4 |
| [AUDIT-DATA-02](#audit-data-02) | P1 | Actualiser : « Annuler » efface un mouvement ajouté juste après, sur n'importe quel compte | 1.4 |
| [AUDIT-DATA-04](#audit-data-04) | P1 | « Ajouter un mouvement » accepte une date vide : le montant sort de l'épargne du mois et l'historique du taux d'épargne disparaît | 1.5 |
| [AUDIT-DATA-05](#audit-data-05) | P1 | La fiche d'un compte réécrit un solde périmé : un dépôt fait pendant qu'elle est ouverte est annulé | 1.5 |
| [AUDIT-DATA-06](#audit-data-06) | P1 | Clôture de l'année : un champ vidé enregistre 0 €, et un chiffre en trop passe sans question | 1.1 |
| [AUDIT-DATA-07](#audit-data-07) | P1 | « Restaurer cette sauvegarde » écrase Drive sans comparer, sans mettre de côté et sans « Annuler » ; « Ignorer » efface la seule copie | 1.12 |
| [AUDIT-DATA-08](#audit-data-08) | P1 | Fichier Drive illisible : la copie « restaurée » ou importée s'affiche mais n'est jamais enregistrée | 1.12 |
| [AUDIT-DATA-09](#audit-data-09) | P1 | Un nouveau fichier Drive vide remplace la dernière copie complète du téléphone, sans avertissement | 1.12 |
| [AUDIT-DATA-10](#audit-data-10) | P1 | Stockage du navigateur plein : la saisie n'est plus protégée sur l'appareil, et rien ne le dit | 1.13 |
| [AUDIT-DATA-11](#audit-data-11) | P1 | Un fichier à la date ou à la fréquence illisible fige l'app, et peut arrêter la tournée de rappels du serveur | 1.11 |
| [AUDIT-DATA-03](#audit-data-03) | P2 | Une annulation refusée est muette, et la paie (ou la restitution, les taux, le retrait prévu) est remise quand même | 1.4 |
| [AUDIT-DATA-12](#audit-data-12) | P2 | Aucun contrôle ne vérifie que l'historique des mouvements explique bien les soldes | 1.11 |
| [AUDIT-DATA-13](#audit-data-13) | P2 | Déconnexion pendant un envoi : la réponse de Drive réécrit une copie complète et un portefeuille vide proposé à « restaurer » | 1.12 |
| [AUDIT-DATA-14](#audit-data-14) | P2 | Versions mises de côté effacées quand la session expire seule, bien avant les 30 jours annoncés | 1.12 |
| [AUDIT-DATA-15](#audit-data-15) | P2 | Miroir des saisies : un échec d'écriture est avalé, et deux onglets se partagent la même place | 1.13 |
| [AUDIT-DATA-16](#audit-data-16) | P2 | Versions mises de côté illisibles : l'écran dit « Aucune version » et toute restauration est refusée sans issue | 1.12 |
| [AUDIT-DATA-17](#audit-data-17) | P2 | Supprimer un ancien mouvement de la part des parents peut effacer leur capital restant, sans refus ni message | 1.2 |
| [AUDIT-DATA-18](#audit-data-18) | P2 | Relecture d'une fiche de paie : « Enregistrer » accepte un mois illisible et perd un montant signalé en erreur | 1.6 |
| [AUDIT-DATA-19](#audit-data-19) | P2 | Réponse de l'IA gardée sans contrôle de forme : une tranche vide fait échouer l'app à chaque ouverture | 1.11 |
| [AUDIT-DATA-20](#audit-data-20) | P2 | Fiche d'un compte : « Solde total » vidé enregistre 0 €, sans question ni « Annuler » | 1.5 |
| [AUDIT-DATA-21](#audit-data-21) | P2 | Deux comptes Google sur le même appareil : les copies locales connaissent leur fichier, pas leur compte | 1.13 |
| [AUDIT-DATA-22](#audit-data-22) | P3 | Import : un ancien fichier dont un montant est écrit en texte était refusé | 5.3 |

<a id="audit-data-01"></a>

#### AUDIT-DATA-01 · `[P1 - Dette Majeure]` · « Annuler » n'est exact que pour la dernière opération : deux annulations à la suite remettent l'opération qu'on vient d'annuler, ou font disparaître de l'argent

**Statut** : `[RÉSOLU]` le 28 décembre 2026 (annulation par opérations inverses via `prepareAccountsUndo` et restauration champ par champ des paies sans écraser `done`, symétrie stricte des `linkId` ; protégé par `accountOps.test.ts`, `pay.test.ts`, `invariants.test.ts` sur 100 000 pas et `e2e/transfers.spec.ts`) · **Lot** : 1.4 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/accountOps.ts:62`, `src/lib/accountOps.ts:108`, `src/lib/accountOps.ts:121`, `src/lib/commands/pay.ts:99`, `src/lib/commands/pay.ts:376`, `src/lib/commands/movements.ts:44`, `src/lib/commands/movements.ts:96`, `src/lib/commands/quickAdd.ts:51`, `src/lib/commands/transfer.ts:49`, `src/app/useAccountActions.ts:60`, `src/components/Toast.tsx:28`, `src/components/Toast.tsx:88`
- **Preuve** : restoreBalances repart de la liste entière des mouvements de l'instantané et ne rejoue que les AJOUTS faits depuis ; une suppression, un renommage ou une coche faits depuis sont écrasés. Mesure :<br>
  B1 : ajout 100 -> 1100 ; ajout 50 -> 1150 ; Annuler le 100 -> 1050 ; Annuler le 50 (attendu 1000) -> 1100 ; mouvements [100]<br>
  B2 : départ total 6020 ; suppr. 20 ; suppr. virement 2000 ; Annuler suppr. 20 -> LivretA=3020 | LEP=1000, total 4020 au lieu de 6020<br>
  mesure : « Paie modifiée » annulée après avoir coché 200 € : Livret A 1200, coches 0 ; ligne recochée : Livret A 1400 (attendu 1200)<br>
  Banc (120 000 pas) : 1 020 annulations tardives ressuscitent un mouvement supprimé, 1 298 états avec un virement orphelin.
- **Conséquence** : Livret A à 1 000 €. Vous ajoutez 100 €, puis 50 €. Les deux messages « Annuler » sont affichés ensemble : un message avec action n'est jamais remplacé (Toast.tsx:28), et il attend la fermeture de la feuille d'ajout plus 5 s (Toast.tsx:73 et 88). Vous touchez celui du haut (100 €) puis celui du bas (50 €) : le solde affiche 1 100 € au lieu de 1 000 € et le dépôt de 100 € est revenu. Variante : Livret A et LEP, vous supprimez un petit mouvement de 20 € puis un virement interne de 2 000 €, et annulez la première suppression : la moitié « sortie » du virement revient sans la moitié « entrée », 2 000 € disparaissent du patrimoine. Variante paie : « Modifier la paie », cocher Livret A 200 €, puis « Annuler » la modification : la ligne redevient à faire alors que les 200 € sont versés ; la recocher verse 400 €.
- **Cause racine** : L'annulation est un retour à un instantané (soldes et liste de mouvements par compte, fiche de paie entière), pas l'inverse de l'opération. L'en-tête de types.ts:28-32 promet que « ce qui a été fait depuis est conservé », ce qui n'est vrai que pour les ajouts.
- **Remédiation cible** : Garder l'instantané seulement si l'état est encore celui laissé par la commande (comparaison de référence des comptes et paies touchés). Sinon, annuler par opérations inverses sur l'état du moment : retirer les mouvements créés s'ils existent encore, remettre les mouvements supprimés par cette commande et eux seuls, les deux moitiés d'un virement ensemble. Pour la paie, ne remettre que les champs changés par la commande (jamais `done` si elle n'y a pas touché). Autre solution, plus simple : ne laisser qu'un seul « Annuler » actif, le précédent étant retiré dès qu'une nouvelle opération est enregistrée.
- **Tests attendus** : accountOps et commands : deux ajouts annulés dans les deux ordres ; suppression puis suppression d'un virement puis annulation de la première ; renommage ou « Pas de l'épargne » puis annulation d'une opération plus ancienne ; modification de paie, coche, annulation. Dans invariants.test.ts : après toute annulation tardive, aucun mouvement présent qui ne l'était pas juste avant, sauf ceux que la commande avait elle-même retirés, et chaque linkId présent exactement deux fois.
- **Nuance** : Le défaut n'apparaît que si l'on annule l'opération la plus ancienne en premier ; dans l'ordre inverse, le résultat est juste. Cause différente de AUDIT-DATA-02, à corriger dans le même lot.

<a id="audit-data-02"></a>

#### AUDIT-DATA-02 · `[P1 - Dette Majeure]` · Actualiser : « Annuler » efface un mouvement ajouté juste après, sur n'importe quel compte

**Statut** : `[RÉSOLU]` le 28 décembre 2026 (`AccountUpdate` passe par `actions.updateBalances` sur `commandStateRef.current`, suppression de `accountsRef` et garde-fou interdisant `.undo(` hors de `useAccountActions` ; protégé par `AccountUpdate.test.tsx`) · **Lot** : 1.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountUpdate.tsx:56`, `src/components/AccountUpdate.tsx:240`, `src/components/Toast.tsx:88`, `src/app/useAccountActions.ts:60`
- **Preuve** : action: { label: 'Annuler', onClick: () => onCommit(r.undo({ accounts: accountsRef.current })) }<br>
  Mesure-undo :<br>
  1. Actualiser : LEP 5 000 -> 5 100 : LEP 5100 € | Livret A 1000 € (0 mvt)<br>
  2. Accueil, « + » : 200 € : LEP 5100 € | Livret A 1200 € (1 mvt)<br>
  3. « Annuler » du 1er message : LEP 5000 € | Livret A 1000 € (0 mvt)
- **Conséquence** : Vous enregistrez le LEP dans Actualiser (5 000 € devient 5 100 €). Vous allez à l'Accueil et ajoutez 200 € sur le Livret A avec « + ». Le premier message est encore là : il attend que la fenêtre se ferme, puis reste 5 s. Vous touchez son « Annuler ». Le LEP revient bien à 5 000 €, mais les 200 € du Livret A disparaissent aussi, sans aucun message, et la perte part sur Drive. Même effet si une version plus récente est arrivée d'un autre appareil entre-temps.
- **Cause racine** : accountsRef vit dans l'écran Actualiser. Une fois l'écran quitté, il garde la liste de comptes du dernier affichage. L'annulation repart de cette vieille liste et remplace tous les comptes. Toutes les autres actions passent par commandStateRef, toujours à jour (useAccountActions.ts:60).
- **Remédiation cible** : Déplacer cette écriture dans useAccountActions : une action updateBalances(updates) qui applique la commande sur commandStateRef.current, enregistre, puis affiche le message avec undoAction(r). L'écran ne garde que ses brouillons. Supprimer accountsRef. C'est le seul appel de .undo( hors de commandStateRef dans un écran (vérifié par recherche).
- **Tests attendus** : Test de composant : enregistrer dans Actualiser, démonter l'écran, ajouter 200 € sur un autre compte, toucher « Annuler ». Le mouvement de 200 € doit rester et le LEP revenir à 5 000 €. Garde-fou : aucun composant n'appelle r.undo( lui-même.
- **Nuance** : Fenêtre de 10 secondes, 5 de plus si une feuille recouvre le message. Ici, ce sont des comptes périmés qui sont réécrits.

<a id="audit-data-04"></a>

#### AUDIT-DATA-04 · `[P1 - Dette Majeure]` · « Ajouter un mouvement » accepte une date vide : le montant sort de l'épargne du mois et l'historique du taux d'épargne disparaît

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`isISODay` vérifié dans `quickAdd`, `linkedTransfer`, `recordNeedWithdrawal` et `QuickAddModal` avec bouton grisé « Choisissez une date… », réparation des dates illisibles à la migration ; protégé par `movements.test.ts`, `QuickAddModal.test.tsx`, `schema.test.ts` et `e2e/accounts.spec.ts`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/QuickAddModal.tsx:161`, `src/components/QuickAddModal.tsx:193`, `src/components/QuickAddModal.tsx:302`, `src/lib/commands/quickAdd.ts:31`, `src/lib/commands/transfer.ts:25`, `src/lib/schema.ts:111`, `src/lib/commands/transfer.ts:36`, `src/lib/schema.ts:109`, `src/lib/dates.ts:24`
- **Preuve** : quickAdd, linkedTransfer et recordNeedWithdrawal ne vérifient pas la date, contrairement à updateBalances (balances.ts:60), recordPay et recordRestitution. Mesure : quickAdd avec date '' : accepté true. Une date vide lue par parseISODate('') donne le 1er janvier 1900.
- **Conséquence** : Dans « Dépôt », vous ouvrez le calendrier du téléphone et touchez « Effacer », puis vous enregistrez 500 €. Le bouton reste actif et le message annonce « Dépôt : +500 € ». Le mouvement est rangé tout en bas du Journal, au 1er janvier 1900. Il ne compte dans aucun mois (« Placé », bons mois, bilans), et ses intérêts sont calculés comme s'il était là depuis le 1er janvier.
- **Cause racine** : La validation de la date est laissée à chaque commande ; trois commandes ne la font pas, et la feuille ne contrôle que le montant et le compte.
- **Remédiation cible** : Vérifier la date avec un seul contrôle partagé (isISODay, statementDates.ts:7, qui refuse aussi le 31 février) dans quickAdd et linkedTransfer. Dans la feuille : bouton grisé avec « Choisissez une date ». À la lecture du fichier, signaler ou ramener au jour de la dernière sauvegarde une date illisible plutôt que de la garder vide.
- **Tests attendus** : commands/quickAdd.test.ts et transfer.test.ts : dates vide, « 2026-02-31 » et texte refusées ; QuickAddModal.test.tsx : champ date vidé = bouton grisé et raison lisible.
- **Nuance** : Un seul mouvement sans date efface tout l'historique des bons mois et du taux d'épargne, et le défaut reste dans le fichier. recordNeedWithdrawal reçoit toujours la date du jour depuis l'écran : ce chemin-là n'est pas atteignable.
- **Constats réunis ici** :
  - *« Ajouter un mouvement » enregistre un versement sans date : le montant sort de l'épargne du mois et l'historique du taux d'épargne disparaît* — canSubmit = !!accountId && amount > 0 && !tooMuch && … (la date n'est jamais lue).<br>
    Mesure :<br>
    [date vide] bouton grisé ? false<br>
    [date vide] envoyé ["la",300,"IN","Dépôt",""]<br>
    [date vide] commande ok ? true Dépôt : +300 € sur Livret A<br>
    [date vide] après migrate [{"date":"","amount":300,…}]<br>
    date "2026-12-24" -> épargne du mois 300, historique 2026-10:100 2026-11:0 2026-12:300<br>
    date "" -> épargne du mois 0, historique 2026-12:0<br>
    [journal] 01/01/1900<br>
    Remédiation : Refuser dans les commandes (quickAdd, linkedTransfer) toute date qui n'est pas un jour réel « AAAA-MM-JJ » : fail('invalid', 'Date invalide.'). Dans la feuille : « Indiquez une date pour pouvoir ajouter. » par le mécanisme whyDisabled existant, et erreur sous le champ. Dans migrate() : décider du sort d'un mouvement sans date lisible (ne pas le supprimer : le dater du jour de lecture ou le signaler), et ne pas laisser une date vide servir de début de suivi.

<a id="audit-data-05"></a>

#### AUDIT-DATA-05 · `[P1 - Dette Majeure]` · La fiche d'un compte réécrit un solde périmé : un dépôt fait pendant qu'elle est ouverte est annulé

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`AccountForm` suit les champs `touched` et `saveAccount` ne fusionne qu'eux sur le compte du moment dans `commandStateRef`, avec toast et « Annuler » ; protégé par `movements.test.ts` et `e2e/drive-sync.spec.ts`) · **Lot** : 1.5 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountForm.tsx:55-57`, `src/components/AccountForm.tsx:164-192`, `src/lib/commands/accounts.ts:54-66`, `src/app/useAccountActions.ts:271-276`, `src/components/QuickAddFab.tsx:18-20`, `src/app/ScreenRouter.tsx:175-179`
- **Preuve** : La fiche garde les montants lus à l'ouverture et les renvoie tous ; saveAccount prend l'écart pour une correction voulue.<br>
  Sortie du banc (fiche réelle + actions réelles, Livret A à 1000 €, nom changé seulement) :<br>
  après l'ajout de 50 € : 1050<br>
  fiche enregistrée : Livret A Banque 1000 [« Épargne du mois IN 50 », « Correction de solde (-) OUT 50 adjustment »] | messages [« Épargne du mois : +50 € sur Livret A »]
- **Conséquence** : Un seul téléphone : « Mes comptes » › modifier Livret A (1 000 €). Le bouton « Mouvement » reste affiché pendant la fiche ; on ajoute 50 € (1 050 €), puis on enregistre la fiche dont on n'a changé que le nom. Le solde revient à 1 000 € avec un mouvement « Correction de solde » de 50 € non demandé. Même effet avec deux appareils : la fiche est ouverte, l'app revient au premier plan et recharge en silence le dépôt fait sur l'ordinateur, puis « Enregistrer » l'annule. La part des parents, les versements cumulés et l'historique des taux de la fiche sont tout aussi périmés. Aucun message ni « Annuler » : la commande les fournit, l'action les jette.
- **Cause racine** : Un formulaire qui renvoie l'objet entier au lieu des seuls champs modifiés, et une commande qui ne peut pas distinguer « montant changé par l'utilisateur » de « montant ancien ».
- **Remédiation cible** : N'envoyer que les champs modifiés dans la fiche, comme le fait déjà « Actualiser » (champs `touched`, AccountUpdate.tsx:43-93), et fusionner sur le compte du moment dans la commande. Afficher le message de la commande avec « Annuler ».
- **Tests attendus** : Commande : fiche ouverte à 1 000 €, dépôt de 50 €, seul le nom changé → 1 050 € et aucun mouvement ajouté ; même test avec la part des parents. Écran : ajout rapide pendant la fiche. Les tests actuels (movements.test.ts:137-170) partent tous d'une fiche à jour.

<a id="audit-data-06"></a>

#### AUDIT-DATA-06 · `[P1 - Dette Majeure]` · Clôture de l'année : un champ vidé enregistre 0 €, et un chiffre en trop passe sans question

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (champ vidé : aucune saisie ; texte illisible : refus ; montant à zéro ou dix fois trop grand : la même question que dans « Actualiser » ; protégé par `unlikelyAmount.test.ts`, `NumberInput.test.tsx` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/year/YearClosingSheet.tsx:95`, `src/lib/yearClosingSheet.ts:170`, `src/components/NumberInput.tsx`, `src/components/update/draft.ts:132`, `src/components/AccountUpdate.tsx:221`
- **Preuve** : Mesure (vraie feuille + commande recordYearClosing) :<br>
  solde du compte courant vidé puis sortie : Compte courant 1200 → 0 | alerte : aucune<br>
  valeur du PEA vidée puis sortie : PEA 6400 → 0 | alerte : aucune<br>
  PEA « 65 000 » au lieu de 6 500 : enregistré 65000 | alerte : aucune<br>
  Livret A « 103 100 » au lieu de 10 310 : enregistré 103100 | question posée : non
- **Conséquence** : On vide « Valeur au 31 décembre, PEA » pour chercher le relevé, on passe au champ suivant, on enregistre : le PEA vaut 0 € au 31 décembre et toutes les courbes plongent. Sur un livret, seul le refus « les intérêts dépassent la hausse de votre part » bloque le 0 €, par hasard. Le toast dit « Soldes de 3 comptes enregistrés » sans montrer les montants.
- **Cause racine** : NumberInput traduit un champ vide par 0, et la feuille ne reprend pas les garde-fous d'Actualiser (saisie vide refusée, question « Vraiment ce montant ? » par isUnlikelyBalance).
- **Remédiation cible** : Vide = aucune saisie (revenir à la proposition). Appliquer isUnlikelyBalance à toutes les valeurs avant l'enregistrement, avec la même boîte de dialogue qu'Actualiser. Ajouter le cas d'un solde ramené à 0, que cette fonction laisse passer (elle rend false si le nouveau montant vaut 0). Sortir ce contrôle dans une fonction partagée.
- **Tests attendus** : YearClosingSheet.test : champ vidé, rien n'est envoyé pour ce compte ; montant dix fois trop grand ou 0 sur un compte plein, une question est posée ; « Corriger » n'enregistre rien.
- **Nuance** : Un message propose « Annuler » juste après. Le test draft.test.ts:60 change si un solde ramené à 0 € déclenche une question.

<a id="audit-data-07"></a>

#### AUDIT-DATA-07 · `[P1 - Dette Majeure]` · « Restaurer cette sauvegarde » écrase Drive sans comparer, sans mettre de côté et sans « Annuler » ; « Ignorer » efface la seule copie

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (l'état affiché est mis de côté puis remplacé, avec « Annuler » ; si Drive a changé depuis la copie, l'écran de choix s'ouvre, même après une fermeture de l'app ; « Ignorer » garde la copie 30 jours ; le bandeau dit ce qui diffère. Protégé par `src/hooks/portfolio/syncController.test.ts`, `usePortfolioData.test.tsx` (« restaurer sans jamais perdre »), `LocalBackupBanner.test.tsx` et `e2e/drive-sync.spec.ts`) · **Lot** : 1.12 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useSyncConflicts.ts:223-234`, `src/app/SyncBanners.tsx:81-88`, `src/hooks/portfolio/useDriveLoad.ts:64-79`, `src/hooks/portfolio/useDriveLoad.ts:150`, `MAINTENANCE.md:58`
- **Preuve** : restoreLocalBackup : applyData(backup.data); void pending.dropIf(backup.data); setLocalBackup(null).<br>
  Sortie du banc (faux Drive, solde de départ 100 €) :<br>
  A1 Drive après le dépôt de 50 € : 150 (Dépôt 50), bandeau toujours là<br>
  A1 Drive après « Restaurer » : 300 (Dépôt 200), conflit false, versions mises de côté 0<br>
  A2 affiché : 1100 (Virement ordinateur 1000), conflit false<br>
  A2 Drive après « Restaurer » : 300 (Dépôt 200), conflit false, mises de côté 0<br>
  A3 après « Ignorer » : miroir false, quarantaine false, mises de côté 0
- **Conséquence** : 1) Un seul téléphone : dépôt de 200 € saisi, app balayée avant les 2 s d'envoi. À la réouverture, le bandeau propose la copie ; on n'y touche pas et on ajoute 50 €, enregistrés sur Drive (150 €). On touche ensuite « Restaurer » : Drive passe à 300 €, le dépôt de 50 € a disparu, sans message ni retour.<br>
  2) Deux appareils : l'ordinateur a enregistré un virement de 1 000 € entre-temps. Le téléphone affiche 1 100 €, « Restaurer » écrit 300 € sur Drive : les 1 000 € disparaissent. Un conflit fermé en quittant l'app revient au lancement suivant sous la forme de ce simple bandeau, donc sans l'écran de choix.<br>
  3) « Ignorer » touché par erreur : les 200 € ne sont plus nulle part. Pour les cas 1 et 2, il ne reste que l'historique des versions de Google Drive (à la main, 30 jours).
- **Cause racine** : Chemin plus ancien que « Versions mises de côté » : toutes les autres substitutions passent par setAsideVersion, pas celle-ci. La copie ne garde ni la révision ni le contenu de départ, donc rien ne dit que Drive a avancé depuis. MAINTENANCE.md affirme pourtant que les restaurations mettent l'état remplacé de côté.
- **Remédiation cible** : Mettre l'état affiché de côté avant de remplacer (refus si c'est impossible), message « Sauvegarde restaurée » avec « Annuler ». Noter la révision de départ dans la copie et, si Drive a changé depuis, ouvrir l'écran de choix entre deux versions au lieu du bandeau. « Ignorer » met la copie de côté 30 jours au lieu de l'effacer. Dire dans le bandeau ce qui diffère (nombre de mouvements, écart en euros).
- **Tests attendus** : usePortfolioData : restaurer après une saisie déjà envoyée garde une version de côté récupérable et annulable ; restaurer alors que la révision Drive a changé ouvre un conflit et n'écrit rien ; « Ignorer » laisse une version de côté. Les tests actuels (usePortfolioData.test.tsx:1372-1400, e2e/drive-sync.spec.ts:84-114) ne couvrent que le cas sans saisie ni changement de Drive.
- **Nuance** : P1 et non P0 : les versions précédentes restent dans l'historique du fichier Drive et dans les copies mensuelles, et il faut toucher « Restaurer ».

<a id="audit-data-08"></a>

#### AUDIT-DATA-08 · `[P1 - Dette Majeure]` · Fichier Drive illisible : la copie « restaurée » ou importée s'affiche mais n'est jamais enregistrée

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le fichier illisible ouvre la fenêtre de choix ; la version choisie est écrite sur Drive avec contrôle de révision ; sans données affichées, un import est refusé avec une phrase, et aucun écran à 0 € n'apparaît (`NoDataScreen`). Protégé par `src/hooks/portfolio/syncController.test.ts`, `usePortfolioData.missingFile.test.tsx` et `e2e/drive-sync.spec.ts` (fichier illisible, restauration, rechargement)) · **Lot** : 1.12 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useRestoreActions.ts:41-91`, `src/hooks/portfolio/useSaveQueue.ts:187`, `src/hooks/portfolio/useSaveQueue.ts:263`, `src/hooks/portfolio/useDriveSync.ts:272`, `src/hooks/portfolio/useDriveSync.ts:358-362`, `src/lib/syncErrors.ts:62-72`, `src/components/SettingsPanels.tsx:99-110`, `src/components/SettingsPanels.tsx:201-228`
- **Preuve** : Message affiché : « Le fichier de données sur Drive est illisible… vous pouvez revenir à une copie depuis Paramètres, Sauvegardes. »<br>
  Sortie du banc :<br>
  chargement raté true {reason: malformed}<br>
  affiché après « Revenir à cette copie » : 1000 (Copie de novembre)<br>
  écritures sur Drive 0 | encore en échec true | miroir false | à prévenir avant déconnexion false<br>
  après une saisie de 50 € : 1050, écritures 0, miroir false, à prévenir false<br>
  après « Réessayer » : écritures 0, échec true<br>
  import {ok:true} | écritures 0
- **Conséquence** : Le fichier Drive est abîmé (JSON tronqué). L'app conseille de revenir à une copie. On choisit novembre : « Copie de novembre restaurée », 1 000 € affichés ; la fenêtre promettait « puis enregistrées sur Drive ». Rien n'est écrit, ni sur Drive ni dans la copie locale. On ajoute 50 €, on ferme : tout est perdu, sans avertissement même à la déconnexion. Même chose avec « Importer un fichier ». La seule voie de secours conseillée ne fonctionne donc pas dans le cas pour lequel elle existe. Lu, non exécuté : dans ce même état, l'export et l'envoi manuel de la sauvegarde de secours partent d'un document vide, alors que le message « erreur inattendue » conseille d'exporter.
- **Cause racine** : Après un chargement raté, `hasLoadedRef` reste faux : l'écriture, le miroir et `hasUnsyncedChanges` l'exigent. Les actions de restauration et d'import ne le regardent pas et annoncent une réussite.
- **Remédiation cible** : Sans fichier chargé, traiter la restauration comme `useMissingFile.recreate` : remplacer le contenu du fichier illisible avec contrôle de révision (l'original reste dans l'historique Drive), puis marquer les données chargées. À défaut, refuser avec un message clair. Griser export et sauvegarde de secours quand aucune donnée n'est affichée. Retirer « exportez vos données » des messages de chargement raté.
- **Tests attendus** : Fichier principal illisible puis restoreDriveBackup : une écriture, contenu de la copie sur Drive, loadFailed faux. Même test avec importData. Export et sauvegarde de secours refusés sans données chargées.

<a id="audit-data-09"></a>

#### AUDIT-DATA-09 · `[P1 - Dette Majeure]` · Un nouveau fichier Drive vide remplace la dernière copie complète du téléphone, sans avertissement

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un fichier vide ne passe jamais devant un fichier qui a des comptes ; si l'ancien a disparu, la copie de l'appareil ou les copies mensuelles de Drive font poser la question, même sur un appareil neuf. Protégé par `src/hooks/portfolio/syncController.test.ts` et `usePortfolioData.missingFile.test.tsx`) · **Lot** : 1.12 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useDriveLoad.ts:152-205`, `src/hooks/portfolio/useDriveSync.ts:146-149`, `src/hooks/portfolio/useMissingFile.ts:44-58`
- **Preuve** : La protection « fichier introuvable » n'agit que si la liste est vide (`if (!head)`). Sinon markPersisted réécrit la copie hors ligne, sans comparer l'identifiant du fichier.<br>
  Sortie du banc :<br>
  copie du téléphone avant : file-1 100<br>
  affiché : aucun compte | copie du téléphone après : file-vide, aucun compte<br>
  bandeau false | mises de côté 0 | doublon false
- **Conséquence** : Le fichier Drive part à la corbeille par erreur. Le téléphone le signale (« fichier introuvable »). Pour vérifier, on ouvre Pécule sur un ordinateur jamais utilisé : il n'y a aucune trace, donc un fichier vide est créé. De retour sur le téléphone, « Chercher à nouveau » (ou une simple réouverture) affiche 0 compte et remplace sa copie complète par ce fichier vide. Aucun message. Restent la corbeille Drive (30 jours) et les copies mensuelles. Le commentaire de `recreate` (« la copie de l'appareil y est alors proposée ») est faux pour la copie hors ligne.
- **Cause racine** : Le contrôle porte sur « aucun fichier » au lieu de « ce n'est pas le fichier que cet appareil connaissait ». La copie hors ligne n'est jamais comparée au fichier ouvert.
- **Remédiation cible** : Au chargement, si la copie hors ligne vient d'un autre fichier : la mettre de côté avant de la remplacer. Si en plus le fichier ouvert est vide alors qu'elle contient des comptes, ouvrir la fenêtre « fichier introuvable » avec « Restaurer la copie de cet appareil ». La connexion à un autre compte reste couverte par forgetOfflineCopy.
- **Tests attendus** : usePortfolioData.missingFile : copie hors ligne de file-1, liste contenant seulement un fichier vide plus récent → choix proposé, copie intacte ; même cas par « Chercher à nouveau ».
- **Nuance** : Il faut trois étapes : fichier à la corbeille, Pécule ouvert sur un appareil jamais utilisé, retour sur le téléphone. Restent la corbeille Drive (30 jours), les copies mensuelles et la copie de secours du serveur. Les saisies jamais envoyées sont, elles, mises en quarantaine (useDriveLoad.ts:187-191). La sévérité tient à l'invariant contourné en silence.

<a id="audit-data-10"></a>

#### AUDIT-DATA-10 · `[P1 - Dette Majeure]` · Stockage du navigateur plein : la saisie n'est plus protégée sur l'appareil, et rien ne le dit

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les grosses copies vont dans IndexedDB (`src/services/copyStore.ts`), un renvoi garde leur place ; une petite copie reste où elle était, lisible par la version précédente de l'app. Mémoire pleine : la copie hors ligne part la première, puis les plus vieilles versions mises de côté, jamais la saisie ; si rien n'y fait, l'écran demande de laisser Pécule ouvert. Protégé par `src/services/copyStore.test.ts`, `src/hooks/portfolio/syncController.test.ts` et `e2e/drive-sync.spec.ts` (25 000 mouvements)) · **Lot** : 1.13 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/localCopies.ts:139`, `src/hooks/portfolio/localCopies.ts:148`, `src/services/setAsideVersions.ts:76`, `src/lib/storage.ts:1`
- **Preuve** : Mesure avec un faux Drive, sur la version de production construite le jour de l'audit. Fichier de 25 000 mouvements (3 064 Ko) : la copie hors ligne chiffrée pèse 4 207 Ko et occupe presque tout le stockage du navigateur (environ 5 Mo). Le miroir des saisies ne peut plus être écrit. L'échec tombe dans `.catch(() => { /* filet de secours seulement */ })` : aucun message, aucune trace. Même essai avec 2 500 mouvements (311 Ko) : la saisie est gardée et proposée au retour.
- **Conséquence** : Vous êtes hors ligne avec un très gros fichier. Vous notez un dépôt de 300 €, l'app l'affiche. Vous fermez l'onglet avant le retour du réseau. À la réouverture, le dépôt a disparu et aucun message ne l'annonce. Seuil estimé : un fichier d'environ 1,9 Mo, soit autour de 15 000 mouvements. Le fichier réel en est très loin ; la cible v1.0 (plus de 25 000 mouvements) le dépasse.
- **Cause racine** : Trois copies chiffrées (copie hors ligne, miroir, versions mises de côté) partagent un stockage de 5 Mo prévu pour de petites valeurs. La saisie non envoyée, la plus précieuse, passe après la copie hors ligne, qui se retélécharge.
- **Remédiation cible** : Ranger les copies volumineuses dans IndexedDB (déjà utilisée par l'app). En attendant ou en repli : sacrifier d'abord la copie hors ligne, puis les versions mises de côté, jamais la saisie en attente. Si l'écriture échoue quand même, l'annoncer : « Cette saisie n'est pas encore protégée sur cet appareil. Gardez l'app ouverte jusqu'à l'enregistrement. »
- **Tests attendus** : Stockage simulé plein : la saisie est gardée en sacrifiant la copie hors ligne ; si tout échoue, le message apparaît. Parcours de bout en bout à 25 000 mouvements : saisie hors ligne, rechargement, saisie proposée.

<a id="audit-data-11"></a>

#### AUDIT-DATA-11 · `[P1 - Dette Majeure]` · Un fichier à la date ou à la fréquence illisible fige l'app, et peut arrêter la tournée de rappels du serveur

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`migrate()` nettoie abonnements, charges, versements automatiques, dons, fiches de paie, avis, taux et dates des comptes (`src/lib/schemaLists.ts`) : champ illisible neutralisé, entrée gardée et nommée à l'import ; `nextSubscriptionDate` rend la main sans date inventée ; protégé par `schemaLists.test.ts` (fichiers abîmés tirés au hasard, 12 000 essayés le jour même, 400 à chaque série), `reminders.test.ts` et `e2e/data-check.spec.ts`. La date d'avis impossible avait déjà été réglée par un lot précédent) · **Lot** : 1.11 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/subscriptions.ts:71`, `src/lib/schema.ts:222`, `src/lib/schema.ts:434`, `src/lib/schema.ts:108`, `src/lib/schema.ts:496`, `worker/src/handlers/cron.ts:115`, `worker/src/handlers/cron.ts:163`
- **Preuve** : validateImport -> [] (accepté) ; migrate garde anchorDate "05/01/2026" ; buildAgenda : jamais fini, tué après 5 s (code 124). Même résultat avec frequency "mensuel", et avec computeReminders (serveur) pour la date.<br>
  Avis d'impôt daté 2026-13-45 -> migrate PLANTE : RangeError Invalid time value.<br>
  Charge fixe amount "800" (texte) -> totalFixedCharges = "08000".<br>
  Mouvement daté "05/06/2026" -> 30 € d'intérêts au lieu de 25,42 €, et 0 € mis de côté au lieu de 500 €.
- **Conséquence** : 1. L'utilisateur importe une copie retouchée à la main, avec un abonnement daté « 05/01/2026 ». 2. L'import ne signale rien et le fichier part sur Drive. 3. L'Accueil et l'Agenda appellent nextSubscriptionDate, qui boucle sans fin : l'app se fige à chaque ouverture, sur tous ses appareils. 4. À 7 h, le serveur traite tous les abonnés aux notifications dans une seule exécution. Une boucle ne s'attrape pas avec try/catch : les utilisateurs suivants n'ont pas leurs rappels, le ménage des comptes et l'état de santé ne sont pas écrits. Cela se répète chaque jour tant que ce fichier existe. N'importe quel utilisateur peut écrire un tel fichier sur son propre Drive. Limites : les saisies dans l'app et la lecture Gemini de l'avis valident leurs dates, il faut donc un fichier modifié hors de l'app. L'arrêt chez Cloudflare est déduit du code, pas essayé.
- **Cause racine** : migrate() promet qu'un fichier abîmé ne casse rien, mais abonnements, versements automatiques, dons, charges et fiches de paie passent par un simple filtre « c'est un objet ». Les dates ne sont contrôlées que par leur forme, ou pas du tout. La boucle de nextSubscriptionDate n'a aucune borne.
- **Remédiation cible** : Dans migrate() : nettoyer ces listes comme les paies et les envies (montant fini, date vérifiée par isISODay de src/lib/statementDates.ts, fréquence connue), écarter ou neutraliser l'entrée illisible, et utiliser isISODay aussi pour la date de l'avis et celle des mouvements. Dans nextSubscriptionDate : borner la boucle et sortir si la date est illisible. Dans validateImport : nommer les entrées illisibles.
- **Tests attendus** : Ajouter à schema.properties.test.ts des abonnements, versements automatiques, dons, charges et avis abîmés (le générateur actuel ne les couvre pas), puis vérifier que migrate, buildAgenda, computeLowPoint et computeReminders finissent sans NaN ni texte. Test direct de nextSubscriptionDate avec une date et une fréquence illisibles.
- **Nuance** : P1 bas : il faut un fichier modifié hors de l'app, car l'écran Abonnements valide nom, montant, date et fréquence. La tournée ne concerne que les adresses autorisées du serveur. L'arrêt côté Cloudflare est déduit du code, pas mesuré. Correctif court : contrôler date et fréquence dans migrate() et borner la boucle.

<a id="audit-data-03"></a>

#### AUDIT-DATA-03 · `[P2 - Craft & Polish Pro]` · Une annulation refusée est muette, et la paie (ou la restitution, les taux, le retrait prévu) est remise quand même

**Statut** : `[RÉSOLU]` le 28 décembre 2026 (`UndoResult = CommandPatch | CommandError` atomique dans toutes les commandes composées, message d'erreur affiché par `applyUndo` sans restaurer retrait prévu, objectif ni clôture ; protégé par `pay.test.ts`, `statement.test.ts` et `invariants.test.ts`) · **Lot** : 1.4 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/accountOps.ts:121`, `src/lib/commands/pay.ts:273`, `src/lib/commands/pay.ts:311`, `src/lib/commands/pay.ts:409`, `src/lib/commands/restitution.ts:55`, `src/lib/commands/yearClosing.ts:72`, `src/app/useAccountActions.ts:60`, `src/app/useAccountActions.ts:139`
- **Preuve** : restoreBalances rend la même liste quand une part propre deviendrait négative ; les commandes composées remettent malgré tout leur autre moitié. Mesure : paie avec 200 € sur Livret A (solde 0), retrait de 150 €, « Annuler » la paie -> LivretA=50, mouvements restants [IN 200 payId=pay-2027-01, OUT 150], paies 0. Banc : 85 cas « soldes refusés, paie retirée quand même » sur 6 310 annulations tardives.
- **Conséquence** : Livret A vide. Vous enregistrez la paie avec 200 € dessus, retirez 150 €, puis touchez « Annuler » de la paie. La paie disparaît, mais les 200 € restent sur le livret, rattachés à une paie qui n'existe plus, et aucun message ne le dit. Vous redéclarez la paie : 200 € de plus sont versés. Même forme pour un retrait prévu : la tâche revient alors que le retrait est toujours enregistré.
- **Cause racine** : `undo` renvoie seulement un état ; il n'a aucun moyen de dire « refusé », et chaque commande composée assemble deux annulations indépendantes.
- **Remédiation cible** : Faire renvoyer à `undo` soit l'état, soit un refus avec sa phrase (comme les commandes). Une commande composée n'applique rien si les soldes refusent. undoAction et le bouton du retrait prévu affichent alors l'erreur : « Annulation impossible : un retrait fait depuis dépend de cette opération. »
- **Tests attendus** : pay.test.ts, restitution.test.ts, yearClosing.test.ts : annulation refusée = état strictement identique et message ; useAccountActions.test.ts : le refus s'affiche et le retrait prévu n'est pas remis.

<a id="audit-data-12"></a>

#### AUDIT-DATA-12 · `[P2 - Craft & Polish Pro]` · Aucun contrôle ne vérifie que l'historique des mouvements explique bien les soldes

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`auditDocument` et « Vérifier mes données » : soldes, virements, paies, versements cumulés, entrées illisibles ; correction proposée et annulable (`src/lib/commands/repair.ts`), qui ne change aucun solde depuis le premier jour du compte ; protégé par `auditDocument.test.ts`, `invariants.test.ts` (aucun écart après chaque commande), `DataCheckPanel.test.tsx` et `e2e/data-check.spec.ts`. Le contrôle a trouvé un départ faux dans la démo et dans un fichier d'exemple, tous deux inventés : corrigés) · **Lot** : 1.11 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/schema.ts:375`, `src/lib/statementImport.ts:295`, `src/lib/accountOps.ts:66`
- **Preuve** : Recherche dans src/lib, src/app, src/hooks et src/services : le seul contrôle de concordance est `statementConsistencyGap`, limité à un relevé en cours d'import. `migrate()` recalcule le total à partir des deux parts et écarte les montants illisibles, mais ne compare jamais le solde à la somme des mouvements, ne cherche ni moitié de virement orpheline, ni mouvement sans date, ni ligne de paie rattachée à une paie disparue.
- **Conséquence** : Un des défauts de cet audit a déjà laissé une trace : un mouvement sans date (AUDIT-DATA-04), un virement à une seule moitié (AUDIT-DATA-01), des versements cumulés gonflés (AUDIT-FIN-12). Corriger le code n'y change rien : le fichier reste faux et aucun écran ne le dit.
- **Cause racine** : Les invariants sont garantis à l'écriture et testés, jamais relus dans les données existantes.
- **Remédiation cible** : Une fonction pure `auditDocument(doc)` qui rend la liste des écarts (compte, nature, montant, mouvement concerné) : solde de départ plus mouvements égal au solde, chaque virement en deux moitiés, chaque date lisible, chaque `payId` rattaché, versements cumulés cohérents. Elle sert dans les tests, dans le banc de la phase 5, et dans Paramètres › « Vérifier mes données ». Rien n'est corrigé d'office : chaque écart est expliqué, avec une correction proposée et annulable.
- **Tests attendus** : Un document sain ne rend aucun écart ; un document par famille d'écart rend exactement cet écart ; la correction proposée ramène à zéro écart sans changer le solde réel.

<a id="audit-data-13"></a>

#### AUDIT-DATA-13 · `[P2 - Craft & Polish Pro]` · Déconnexion pendant un envoi : la réponse de Drive réécrit une copie complète et un portefeuille vide proposé à « restaurer »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une réponse arrivée après la déconnexion n'écrit plus rien (`live`, `exclusive`), aucune copie sans fichier, aucune copie vide proposée quand Drive a des comptes. Protégé par `src/hooks/portfolio/syncController.test.ts` et `usePortfolioData.test.tsx`) · **Lot** : 1.12 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useSaveQueue.ts:65-81`, `src/hooks/portfolio/useSaveQueue.ts:194-208`, `src/hooks/portfolio/useDriveSync.ts:371-403`, `src/hooks/portfolio/localCopies.ts:224`
- **Preuve** : onSaved ne vérifie pas `sessionGenRef`, contrairement aux chargements.<br>
  Sortie du banc :<br>
  juste après la déconnexion : miroir false, copie hors ligne false<br>
  réponse de Drive reçue : miroir fileId=undefined comptes=0 | copie hors ligne file-1 150 (Dépôt 50)<br>
  reconnexion : bandeau true, comptes dans la copie proposée 0<br>
  Drive après « Restaurer » : aucun compte<br>
  Variante (saisies gardées) : miroir file-1 150 | après la réponse : undefined, aucun compte
- **Conséquence** : Dépôt de 50 €, puis tout de suite « Se déconnecter sans envoyer » alors que l'envoi vient de partir (4G lente). La déconnexion efface les copies, puis la réponse de Drive arrive : la copie complète des données est réécrite sur l'appareil déconnecté (chiffrée, mais la page de confidentialité promet l'effacement), et le document vide est enregistré comme « modification jamais envoyée », sans fichier d'attache, donc proposé à n'importe quel compte. À la connexion suivante, le bandeau dit « La restaurer ? » : un toucher vide le fichier Drive. Fenêtre étroite, conséquence lourde.
- **Cause racine** : Une écriture en vol n'est rattachée à aucune session, et le miroir compare un document déjà remis à zéro à la version qui vient d'être écrite.
- **Remédiation cible** : Relever la génération de session au début de saveNow et de recoverMissingFile, et ne rien faire après chaque attente si elle a changé (garde unique dans runExclusive). Ne jamais écrire de copie locale sans identifiant de fichier. Ne jamais proposer une copie sans aucun compte quand Drive en a.
- **Tests attendus** : Écriture retenue, resetData, puis réponse : aucune clé de données dans le stockage, aucun bandeau à la reconnexion. Même test pour la recréation après un 404.
- **Nuance** : onSaved ne s'exécute que si Drive a bien reçu les données : rien n'est perdu à ce moment. La perte demande en plus de toucher « Restaurer » sur une copie vide, et l'historique Drive permet d'en revenir. Le correctif tient en une garde.

<a id="audit-data-14"></a>

#### AUDIT-DATA-14 · `[P2 - Craft & Polish Pro]` · Versions mises de côté effacées quand la session expire seule, bien avant les 30 jours annoncés

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (session expirée seule : les versions gardent leurs 30 jours, rattachées à leur fichier ; seul « Se déconnecter » les efface (ARB-08). Protégé par `src/hooks/portfolio/syncController.test.ts` et `useAuthSession.test.ts`) · **Lot** : 1.12 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/app/useAuthSession.ts:76-82`, `src/hooks/portfolio/useDriveSync.ts:380-383`, `src/components/sync/ConflictDialog.tsx:201`, `src/app/SyncDialogs.tsx:94-95`, `SECURITY.md:58`
- **Preuve** : Démarrage « signed-out » → resetData() → clearSetAside().<br>
  Sortie du banc : versions gardées avant 1 | après le démarrage avec session refusée 0
- **Conséquence** : On écarte la version de l'ordinateur (dépôt de 1 000 €) ; le message dit « mise de côté 30 jours ». Cinq jours plus tard, la session atteint son plafond de 60 jours : à l'ouverture, l'écran de connexion s'affiche et la version écartée est déjà effacée. L'utilisateur ne s'est jamais déconnecté ; l'écran de choix ne prévient que pour « votre déconnexion ».
- **Cause racine** : Une session refusée au démarrage est traitée comme une déconnexion volontaire. La crainte d'un autre compte est déjà couverte : chaque version est rattachée à son fichier.
- **Remédiation cible** : À une session expirée, garder les versions mises de côté (chiffrées, rattachées au fichier) et ne les effacer qu'à une déconnexion demandée ou à l'ouverture d'un autre fichier. Sinon, l'écrire dans les deux messages.
- **Tests attendus** : useAuthSession : session refusée au démarrage → versions gardées ; « Se déconnecter » → effacées ; connexion à un autre fichier → non listées.
- **Nuance** : L'effacement est un choix écrit dans le code (un autre compte Google ne doit jamais voir ces copies), documenté pour la déconnexion mais pas pour l'expiration. Le plus simple est de corriger les messages ; garder les copies demande d'abord de les rattacher au compte.

<a id="audit-data-15"></a>

#### AUDIT-DATA-15 · `[P2 - Craft & Polish Pro]` · Miroir des saisies : un échec d'écriture est avalé, et deux onglets se partagent la même place

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un onglet n'efface et ne remplace que sa propre copie, celle d'un autre est d'abord mise à l'abri ; un échec d'écriture est dit à l'écran et noté au journal. Protégé par `src/hooks/portfolio/syncController.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/localCopies.ts:139-148`, `src/hooks/portfolio/useSaveQueue.ts:79`, `src/hooks/portfolio/useDriveSync.ts:275`, `src/app/SyncBanners.tsx:33-41`
- **Preuve** : Le `false` de storeBeforeSetAside est ignoré, puis `.catch(() => { /* filet de secours seulement */ })`.<br>
  Sortie du banc (écriture refusée) : hors ligne true | miroir écrit false | erreur montrée false | console 0
- **Conséquence** : Hors ligne, stockage refusé par le navigateur : le bandeau affirme « vos modifications restent sur cet appareil » ; un dépôt de 200 € n'est en fait nulle part et disparaît si Android ferme l'app. Probabilité faible : une copie de la démo pèse 7 303 caractères pour environ 5 millions disponibles. Deux onglets (lu, non exécuté) : la fin d'enregistrement de l'un efface le miroir de l'autre.
- **Cause racine** : Filet conçu sans retour vers l'interface et avec une seule place sans propriétaire.
- **Remédiation cible** : Remonter l'échec dans l'état de synchronisation (« cette saisie n'est pas gardée sur l'appareil ») et le noter dans le journal d'erreurs. Marquer le miroir d'un identifiant d'onglet et n'effacer que le sien.
- **Tests attendus** : Écriture refusée pendant une coupure : état signalé. Deux instances du hook : l'enregistrement de l'une laisse le miroir de l'autre.
- **Nuance** : L'échec avalé est reproduit. Il est très improbable à la taille d'aujourd'hui, certain au-delà de quelques milliers de mouvements (voir AUDIT-DATA-10). La partie « deux onglets » est seulement lue : les onglets se préviennent déjà à chaque enregistrement (useDriveSync.ts:204-223).

<a id="audit-data-16"></a>

#### AUDIT-DATA-16 · `[P2 - Craft & Polish Pro]` · Versions mises de côté illisibles : l'écran dit « Aucune version » et toute restauration est refusée sans issue

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le panneau dit que des versions existent mais ne se lisent plus, et propose « Les supprimer » ; les restaurations refusées renvoient vers lui. Protégé par `setAsideVersions.test.ts` et `SetAsideVersionsPanel.test.tsx`) · **Lot** : 1.12 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/services/setAsideVersions.ts:96`, `src/components/sync/SetAsideVersionsPanel.tsx:23`, `src/services/setAsideVersions.ts:85`
- **Preuve** : try { all = await readAll(); } catch { return []; }<br>
  Mesure-aside :<br>
  panneau : « Aucune version mise de côté. »<br>
  nouvelle mise de côté refusée : SET_ASIDE_UNREADABLE
- **Conséquence** : La clé qui protège ces copies a disparu du navigateur (cas déjà prévu dans MissingFileDialog). Paramètres › Sauvegardes affiche « Aucune version mise de côté », ce qui est faux. Si vous voulez alors revenir à une copie mensuelle, Pécule répond « Impossible de mettre vos données actuelles de côté : rien n'a été remplacé », chaque fois. La seule issue est de se déconnecter, et rien ne le dit. Les 30 jours ne débloquent rien, car une liste illisible n'est jamais purgée.
- **Cause racine** : La lecture masque l'erreur (liste vide), alors que l'écriture la traite comme bloquante. L'écran n'a donc aucun moyen de distinguer « vide » de « illisible ».
- **Remédiation cible** : Faire remonter l'état illisible depuis listSetAside. Dans le panneau : « Des versions existent mais ne peuvent plus être lues sur cet appareil », avec un bouton « Les supprimer » (confirmé) qui appelle clearSetAside et débloque les restaurations. Le message d'échec d'une restauration doit renvoyer vers ce panneau.
- **Tests attendus** : Service : contenu illisible, la liste signale « illisible ». Panneau : message et bouton présents. Parcours : suppression, puis une restauration réussit.
- **Nuance** : Le choix entre deux versions n'est pas bloqué : ConflictDialog.tsx:210 propose « Continuer sans copie ». Seuls la restauration, la récupération et l'import le sont. Il faut que la clé du navigateur ait disparu.

<a id="audit-data-17"></a>

#### AUDIT-DATA-17 · `[P2 - Craft & Polish Pro]` · Supprimer un ancien mouvement de la part des parents peut effacer leur capital restant, sans refus ni message

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (suppression refusée avec une phrase quand la part des parents deviendrait négative ; protégé par `commands/movements.test.ts` et `commands/invariants.test.ts`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/accountOps.ts:77`, `src/lib/commands/movements.ts:31`, `src/lib/commands/movements.ts:51`
- **Preuve** : `parentalCapital = round2(Math.max(0, parentalCapital + flow))` plafonne à zéro en silence ; negativeAfter ne regarde que votre part. Mesure : part des parents 5 000 € ramenée à 2 000 €, puis suppression du mouvement « +5 000 » -> part parents 0, mouvements restants [OUT 3000].
- **Conséquence** : Les parents avaient 5 000 €, vous notez qu'ils en ont repris 3 000 : il leur reste 2 000 €. En faisant du tri dans le Journal, vous supprimez l'ancienne ligne « Part des parents +5 000 € ». Leur part tombe à 0 €, le total du compte baisse de 2 000 €, et l'historique ne contient plus qu'une sortie de 3 000 € inexplicable. Pour votre propre part, la même suppression est refusée avec une explication.
- **Cause racine** : Le garde-fou « refuser si le résultat devient négatif » n'a été écrit que pour la part propre ; pour la part des parents, le résultat est arrondi à zéro.
- **Remédiation cible** : Dans planMovementDeletion, refuser aussi quand la part des parents deviendrait négative, avec la même phrase que pour votre part. Garder le plafonnement seulement comme dernier filet.
- **Tests attendus** : movements.test.ts : suppression d'un ajout parental déjà en partie rendu refusée ; suppression d'un ajout parental encore entier acceptée. Le test de la ligne 53, qui valide le plafonnement à 0, est à adapter.
- **Nuance** : La suppression s'annule exactement par « Annuler », et l'arrondi à 0 est un choix écrit dans l'en-tête de movements.ts et testé. Le vrai manque est l'absence de refus ou d'explication, qui existe pour votre propre part.

<a id="audit-data-18"></a>

#### AUDIT-DATA-18 · `[P2 - Craft & Polish Pro]` · Relecture d'une fiche de paie : « Enregistrer » accepte un mois illisible et perd un montant signalé en erreur

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`normalizePayslipPeriod` normalise « 08/2026 » et « août 2026 », `usePayslipImport` bloque l'enregistrement tant que le mois ou un montant est en erreur, et `Payslips` signale les fiches non comptées avec « Corriger le mois » ; `migrate()` range le mois des anciennes fiches et une année impossible est refusée ; protégé par `Payslips.test.tsx`, `payslipPeriod.test.ts` et `schema.test.ts`) · **Lot** : 1.6 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/payslips/PayslipImportParts.tsx:124`, `src/components/payslips/usePayslipImport.ts:189`, `src/components/payslips/usePayslipImport.ts:194`, `src/components/payslips/usePayslipImport.ts:209`, `src/components/payslips/usePayslipImport.ts:218`, `src/lib/taxReturn.ts:142`, `src/lib/lep.ts:60`, `src/lib/payRecords.ts:107`
- **Preuve** : saveDraft ne lit ni badFields ni le format du mois. Sortie (Payslips, saisie à la main, mois « 08/2026 », net imposable « 2.150 », une fiche d'août existe déjà) :<br>
  alertes [ 'Montant non reconnu …' ]<br>
  doublon signalé ? false<br>
  bouton Enregistrer la fiche grisé ? false<br>
  enregistré [{"period":"08/2026","netPaid":1944},{"period":"2026-08",…}]  écran fermé ? true<br>
  fiches de 2026 lues par la déclaration : 1 sur 2
- **Conséquence** : L'utilisateur tape « 08/2026 » (ou Gemini renvoie « août 2026 » : Payslips.tsx:70 prévoit déjà ce cas) et « 2.150 » pour le net imposable, puis touche « Enregistrer la fiche ». Le message d'erreur apparaît au moment où l'écran se ferme. La fiche est dans la liste, mais la déclaration (case 1AJ), le revenu estimé pour le LEP et le rapprochement avec la paie l'ignorent, sans le dire. Le doublon du même mois n'est pas détecté non plus. 2 150 € de net imposable manquent.
- **Cause racine** : Champ texte libre pour un mois, et enregistrement qui ne valide rien : les calculs filtrent ensuite par « commence par 2026- » et écartent la fiche en silence.
- **Remédiation cible** : Champ type="month" (natif sur Chrome Android) avec repli texte. Normaliser les formats renvoyés par l'IA avant l'affichage. Bloquer « Enregistrer » tant que le mois est illisible ou qu'un montant est en erreur, avec la raison écrite et le focus sur le premier champ fautif. Signaler dans la liste les fiches déjà enregistrées au mois illisible (« Non comptée : corrigez le mois »).
- **Tests attendus** : usePayslipImport : mois « 08/2026 », « août 2026 », vide ; montant illisible puis clic direct sur Enregistrer ; doublon détecté malgré un format différent.
- **Nuance** : Seule une saisie à la main mène au défaut, malgré le libellé « Mois de la paie (AAAA-MM) » et son exemple. Pour le montant, le champ annonce que la valeur précédente est gardée, mais l'écran se ferme aussitôt. La déclaration signale aussi un manque (« Somme de 11 fiches sur 12 », taxReturn.ts:151).

<a id="audit-data-19"></a>

#### AUDIT-DATA-19 · `[P2 - Craft & Polish Pro]` · Réponse de l'IA gardée sans contrôle de forme : une tranche vide fait échouer l'app à chaque ouverture

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (réponse de Gemini, relevé du serveur et relevé gardé sur l'appareil contrôlés champ par champ (`src/lib/fiscalWatchResult.ts`) ; protégé par `fiscalWatchResult.test.ts` et `FiscalWatchCard.test.tsx`. La tranche vide ne plantait déjà plus depuis le lot 1.6 ; il restait des valeurs en texte gardées telles quelles, et un taux proposé « au 45/13/2027 ») · **Lot** : 1.11 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/fiscalWatch.ts:79-100`, `src/lib/fiscalWatch.ts:212`, `src/lib/fiscalWatch.ts:76`, `src/hooks/useFiscalWatch.ts:93-96`, `src/hooks/useFiscalWatch.ts:165-169`, `src/App.tsx:155`
- **Preuve** : Mesure : parseFiscalWatch accepte un barème dont la première tranche est null (« acceptée : true »), puis diffFiscalWatch lève « TypeError Cannot read properties of null (reading 'limit') ».
- **Conséquence** : Gemini renvoie un barème avec un élément vide. Le résultat est écrit dans le stockage du téléphone, puis comparé pendant l'affichage de l'app (useMemo dans un hook appelé par App) : l'erreur remonte à l'écran. Le résultat étant conservé, elle revient à chaque ouverture jusqu'à l'effacement des données du site. Peu probable, mais sans sortie simple. Le relevé du serveur, lui, est contrôlé (worker/src/fiscalWatchJob.ts:260-270).
- **Cause racine** : Le JSON externe est converti par simple affirmation de type (`v as FiscalWatchResult`), puis lu sans garde sur les éléments du barème. Dans la même veine, effectiveOr accepte une date impossible comme 2027-13-45 (seule la forme est vérifiée).
- **Remédiation cible** : Valider champ par champ dans parseFiscalWatch (nombres finis, dates réelles, tranches objets), écarter le reste, et ne stocker que le résultat validé. Refaire ce contrôle à la lecture du stockage.
- **Tests attendus** : fiscalWatch.test.ts : tranche null, texte à la place d'un nombre, date impossible, donc champ écarté et aucune exception.

<a id="audit-data-20"></a>

#### AUDIT-DATA-20 · `[P2 - Craft & Polish Pro]` · Fiche d'un compte : « Solde total » vidé enregistre 0 €, sans question ni « Annuler »

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`emptyBehavior="keep"` sur les soldes de `AccountForm`, confirmation `isUnlikelyBalance` / `oddAmountsQuestion` pour 0 € ou ×10 et toast « Annuler » ; protégé par `AccountForm.test.tsx`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountForm.tsx:104`, `src/components/AccountForm.tsx:248`, `src/components/NumberInput.tsx`, `src/app/useAccountActions.ts` (saveAccount)
- **Preuve** : Trouvé par la contre-lecture du lot 1.1, essai sur la vraie fiche. « Solde total » d'un Livret A de 10 000 € vidé puis quitté : le champ affiche 0, « Votre part » aussi, sans alerte. « Enregistrer » écrit « Correction de solde (-) » de 10 000 €.
- **Conséquence** : Vous modifiez le nom du livret, vous videz le solde pour le retaper puis vous changez d'avis : le compte tombe à 0 €, sans question et sans « Annuler ». Le défaut existait avant le lot 1.1 et vient de la même cause qu'AUDIT-DATA-06.
- **Cause racine** : Hors de la clôture, `NumberInput` traduit un champ vide par 0. La fiche n'a ni refus, ni question sur un montant invraisemblable.
- **Remédiation cible** : Traiter un champ vidé comme une absence de saisie (mode `proposal` de `NumberInput`), passer le nouveau solde par `isUnlikelyBalance` et `oddAmountsQuestion`, comme la clôture et « Actualiser », et afficher le message de la commande avec « Annuler » (voir AUDIT-DATA-05).
- **Tests attendus** : AccountForm : solde vidé puis enregistré, solde inchangé ; solde tapé à 0 € ou multiplié par dix, question avant l'enregistrement.

<a id="audit-data-21"></a>

#### AUDIT-DATA-21 · `[P2 - Craft & Polish Pro]` · Deux comptes Google sur le même appareil : les copies locales connaissent leur fichier, pas leur compte

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (l'empreinte du compte Google est notée à côté de chaque copie (`about.get` de Drive, permis par le droit `drive.file` déjà accordé, vérifié sur la page officielle le jour même). La copie d'un autre compte n'est ni proposée, ni signalée, ni effacée. Trouvé en plus : un second onglet passé à un autre compte pouvait faire écrire les données du premier chez le second, c'est refusé. Protégé par `src/hooks/portfolio/syncController.test.ts`, `src/services/drive/account.test.ts` et `e2e/drive-sync.spec.ts`) · **Lot** : 1.13 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/hooks/portfolio/localCopies.ts` (`findDeviceTrace`), `src/hooks/portfolio/driveLoad.ts` (`inMemory`, `proposeUnsynced`)
- **Preuve** : Trouvé par la relecture du lot 1.12. Une copie jamais envoyée porte l'identifiant de son fichier Drive, rien sur le compte Google. Quand ce fichier n'est pas dans la liste, l'app ne sait pas s'il a disparu du même compte ou s'il appartient à un autre.
- **Conséquence** : 1. Le premier compte a une saisie pas encore envoyée et se déconnecte en la gardant ; le second se connecte sur le même appareil, sans fichier Pécule : la fenêtre « fichier introuvable » lui propose la copie du premier. 2. Session expirée avec une saisie en attente, puis « Se reconnecter » avec un autre compte : cette saisie est proposée pour le fichier du second. Rien ne s'écrit sans un choix. Cas du fichier abîmé ou vide : corrigé dès le lot 1.12 (une copie d'un autre fichier n'y est plus proposée).
- **Cause racine** : Le compte Google n'est noté nulle part à côté des copies.
- **Remédiation cible** : Avec le passage des copies à IndexedDB (lot 1.13), noter à côté de chacune l'empreinte du compte (identifiant opaque de Drive, sans droit Google supplémentaire). Une copie d'un autre compte n'est ni proposée, ni signalée, ni effacée. Même compte et fichier recréé : la copie est proposée normalement.
- **Tests attendus** : syncController.test.ts : deux comptes, avec fichier absent, abîmé, vide ou sain, et reconnexion avec un autre compte pendant une saisie.

<a id="audit-data-22"></a>

#### AUDIT-DATA-22 · `[P3 - Évolution Produit]` · Import : un ancien fichier dont un montant est écrit en texte était refusé

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`validateImport` lit un montant comme `migrate` ; protégé par `src/test/chaos/roundtrip.test.ts`) · **Lot** : 5.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/schema.ts` (`validateImport`)
- **Preuve** : trouvé par l’aller-retour du lot 5.3 : le fichier d’exemple de janvier 2026 (« 812.5 » entre guillemets) se charge depuis Drive, mais l’import le refusait, « montant invalide ».
- **Conséquence** : une copie ancienne et saine ne pouvait pas être reprise par « Importer ».
- **Cause racine** : le contrôle avant import avait sa propre lecture des montants.
- **Remédiation cible** : la même lecture des deux côtés ; un texte qui n’est pas un nombre reste refusé.
- **Tests attendus** : le fichier d’exemple de janvier 2026, et un montant « x ».
### Défauts et états incohérents

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-BUG-01](#audit-bug-01) | P1 | Mouvement rapide : toucher un libellé récent remplace en silence le montant déjà tapé | 1.5 |
| [AUDIT-BUG-02](#audit-bug-02) | P1 | Montants illisibles avalés en silence dans les champs qui n'utilisent pas NumberInput : charge à 0 €, montant fixe à 1,25 €, frais effacés | 1.5 |
| [AUDIT-BUG-03](#audit-bug-03) | P1 | Drive qui se tait ou coupe pendant sa réponse : enregistrement bloqué sans message, ou « erreur inattendue » au lieu de « hors ligne » | 1.13 |
| [AUDIT-BUG-04](#audit-bug-04) | P1 | Une panne de réseau s'affiche comme « aucune sauvegarde » et retire le bouton Restaurer | 1.12 |
| [AUDIT-BUG-05](#audit-bug-05) | P2 | Mouvements réguliers : deux versements de même montant sur le même compte s'éteignent ensemble, et des intérêts du même montant suffisent | 1.8 |
| [AUDIT-BUG-06](#audit-bug-06) | P2 | « Mouvements qui s'annulent » : le nettoyage rouvre une ligne de paie et laisse des versements cumulés faux | 1.4 |
| [AUDIT-BUG-07](#audit-bug-07) | P2 | Relevé CSV : un crédit négatif devient une entrée, et le solde peut être pris sur la mauvaise ligne quand toutes les opérations sont du même jour | 1.6 |
| [AUDIT-BUG-08](#audit-bug-08) | P2 | Bons mois : série, record et joker sont recalculés sur 12 mois seulement et contredisent « Votre année » | 1.8 |
| [AUDIT-BUG-09](#audit-bug-09) | P2 | Saisie perdue en silence si le réseau revient pendant l'ouverture de la copie hors ligne | 1.13 |
| [AUDIT-BUG-10](#audit-bug-10) | P2 | Faux conflit au changement de mois : l'écran « Vos données ont changé ici » s'ouvre sans aucune saisie | 1.13 |
| [AUDIT-BUG-11](#audit-bug-11) | P2 | « Tout enregistrer » affiche « Enregistré » alors que seule la saisie précédente est arrivée sur Drive | 1.13 |
| [AUDIT-BUG-12](#audit-bug-12) | P2 | États dérivés qui ne suivent pas leur cause : pastille de l'icône et hausse de salaire | 1.13 |
| [AUDIT-BUG-13](#audit-bug-13) | P2 | « Me le rappeler demain » : report accepté en apparence alors qu'il ne l'est pas, et adresse du serveur écrite en dur | 1.14 |
| [AUDIT-BUG-14](#audit-bug-14) | P2 | Panne interne de Google (500 avec texte JSON) prise pour un refus : « Reconnectez-vous » envoyé à tort | 1.14 |
| [AUDIT-BUG-15](#audit-bug-15) | P2 | « Recalculer le plan » garde l'ancien montant de la ligne qu'on vient de décocher, et c'est lui qui est enregistré | 1.9 |
| [AUDIT-BUG-16](#audit-bug-16) | P2 | « J'ai besoin d'argent » : deux lignes sur le même compte dépassent le solde, l'écran affiche −500 € et accepte le retrait prévu | 1.6 |
| [AUDIT-BUG-17](#audit-bug-17) | P2 | Mise à jour des taux des livrets : « 17 » au lieu de « 1,7 » s'applique à tous les livrets, sans garde-fou ni « Annuler » ; plantage si un livret arrive après l'ouverture | 1.6 |
| [AUDIT-BUG-18](#audit-bug-18) | P2 | Champ montant : une saisie illisible garde le début du nombre tout en annonçant « la valeur précédente est conservée » | 1.5 |
| [AUDIT-BUG-19](#audit-bug-19) | P2 | Mouvement rapide : une mise à jour Drive reçue pendant la saisie vide le formulaire | 1.5 |
| [AUDIT-BUG-20](#audit-bug-20) | P2 | Journal : la restitution aux parents apparaît deux fois (19 000 € affichés pour 9 500 € rendus) | 1.2 |
| [AUDIT-BUG-21](#audit-bug-21) | P2 | Relevé à cheval sur deux années : le bouton promet 9,50 € de frais en 2027, seuls 2 € y vont | 1.6 |
| [AUDIT-BUG-22](#audit-bug-22) | P2 | Avantages salariaux : aucun contrôle sur les pourcentages, « −-10,00 € à votre charge » | 1.6 |
| [AUDIT-BUG-23](#audit-bug-23) | P2 | Dons : une date mal tapée est enregistrée puis le don disparaît, et l'ajout n'est jamais confirmé | 1.6 |
| [AUDIT-BUG-24](#audit-bug-24) | P2 | Actualiser, « Total banque » : l'erreur affichée n'empêche pas d'enregistrer l'ancienne valeur tapée | 1.5 |
| [AUDIT-BUG-25](#audit-bug-25) | P2 | Restitution : une date vide ou future est acceptée par l'écran | 1.2 |
| [AUDIT-BUG-26](#audit-bug-26) | P2 | Reprise d'une copie mensuelle quand le fichier a disparu : jamais testée, et deux messages faux | 1.12 |
| [AUDIT-BUG-27](#audit-bug-27) | P2 | « Une page pour un proche » liste comme en cours un paiement en plusieurs fois déjà terminé | 1.9 |
| [AUDIT-BUG-28](#audit-bug-28) | P2 | Mes comptes : retirer la dernière étiquette filtrée vide l'écran | 1.6 |

<a id="audit-bug-01"></a>

#### AUDIT-BUG-01 · `[P1 - Dette Majeure]` · Mouvement rapide : toucher un libellé récent remplace en silence le montant déjà tapé

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (montant affiché dans la puce récente, conservé si l'utilisateur a déjà tapé un montant avec bouton « Reprendre … € » dédié ; protégé par `QuickAddModal.recent.test.tsx` et `e2e/accounts.spec.ts`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/QuickAddModal.tsx:155`, `src/components/QuickAddModal.tsx:293`
- **Preuve** : onClick={() => { … setLabel(sug.label); if (sug.amount > 0) { prefillAmount(sug.amount); } }}<br>
  Sortie :<br>
  [puce] saisi 300<br>
  [puce] après la puce 200<br>
  [puce] enregistré ["la",200,"IN","Épargne du mois","2026-12-24"]
- **Conséquence** : Le montant est le premier champ et reçoit le focus. L'utilisateur tape 300 €, descend, touche la puce « Épargne du mois » (dernier versement : 200 €), puis « Ajouter ». Pécule enregistre 200 €. Le champ Montant est au-dessus de l'endroit touché : rien n'attire l'œil, seul le bandeau de confirmation montre 200 €.
- **Cause racine** : La reprise du dernier montant ne regarde pas si un montant a déjà été saisi. L'ordre des champs (montant puis libellé) fait que c'est le cas normal.
- **Remédiation cible** : Ne reprendre le montant que si le champ est vide ou s'il vient lui-même d'une puce. Sinon, changer seulement le libellé et proposer « Reprendre 200 € » à part. Écrire le montant dans la puce (« Épargne du mois · 200 € ») pour que l'effet soit visible.
- **Tests attendus** : QuickAddModal.recent.test.tsx ne couvre que le champ vide et une puce fixe : ajouter « 300 tapé puis puce récente : 300 reste » et « puce A puis puce B sans saisie : montant de B ».
- **Nuance** : Le montant remplacé reste visible juste au-dessus, et le message de confirmation affiche le montant avec « Annuler ».

<a id="audit-bug-02"></a>

#### AUDIT-BUG-02 · `[P1 - Dette Majeure]` · Montants illisibles avalés en silence dans les champs qui n'utilisent pas NumberInput : charge à 0 €, montant fixe à 1,25 €, frais effacés

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`NumberInput` généralisé à `AssistantPilot`, `RecurringManager`, `SplitProjectionCard` et `AccountForm` avec bornes et édition des charges fixes, messages d'exemple dans `Actualiser`, règle ESLint interdisant `safeNumber` dans `src/` ; protégé par `AssistantPilot.test.tsx`, `AccountForm.test.tsx`, `amountInputs.test.tsx` et `paletteGuard.test.ts`) · **Lot** : 1.5 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/AssistantPilot.tsx:186`, `src/components/AssistantPilot.tsx:570`, `src/components/AccountForm.tsx:184`, `src/components/AccountUpdate.tsx:189`, `src/components/update/AccountUpdateRow.tsx:101`, `src/components/SplitProjectionCard.tsx:40`, `src/components/AssistantPilot.tsx:186-193`, `src/components/AssistantPilot.tsx:500`, `src/lib/numbers.ts:49-52`, `src/components/RecurringManager.tsx:33`, `src/components/RecurringManager.tsx:34`, `src/components/RecurringManager.tsx:71`
- **Preuve** : amount: safeNumber(newExpenseAmount, 0)<br>
  Sorties des mesure, r4, r5 :<br>
  charge « Loyer » « 1.250 » => [Loyer, 0] | message : aucun ; « Assurance » « -50 » => -50 accepté<br>
  montant fixe 600, frappe 1.250 : patchs 1, 1, 1.2, 1.25 | affiché : 1.250 | message : aucun<br>
  frais « 0,85. » → enregistré : frais undefined ; frais « 85 » → 85 accepté ; versements « -1000 » → undefined ; taux « -3 » et « 250 » acceptés<br>
  Total banque « 12.500 » : aucun message, bouton grisé ; frappes jusqu'à « 9800.500 » : enregistré 9 800,50<br>
  projection « 1.200 », « 0 » ou vide : liste vide, aucun message
- **Conséquence** : Ajouter le loyer « 1.250 » : la charge s'enregistre à 0 €, donc l'épargne conseillée est trop haute de 1 250 € chaque mois. Montant fixe d'épargne : on tape 1.250, le champ affiche 1.250, mais 1,25 € est enregistré. Dans la fiche d'une assurance vie, une virgule de trop efface les frais connus.
- **Cause racine** : parseFrenchNumber rend null pour une saisie illisible ou ambiguë ; chaque écran traite ce null à sa façon (0, rien, effacement). Seul NumberInput prévient.
- **Remédiation cible** : Un seul composant de montant pour toute l'app (NumberInput dans TextField) qui rend « illisible » comme un état à part, avec le message « Écrivez 1250 ou 1 250 ». Interdire safeNumber(…, 0) sur une saisie par une règle de lint. Bornes : charge > 0, frais entre 0 et 10 %, taux entre 0 et 20 % comme la commande de clôture. Permettre aussi de modifier une charge (aujourd'hui : supprimer et recréer).
- **Tests attendus** : Pour chaque champ : « 1.250 », « 1 250,50 », « -5 », « abc », vide → message et rien d'enregistré. AssistantPilot.test et AccountForm.test ne couvrent aucun de ces cas.
- **Nuance** : La charge à 0 € apparaît aussitôt dans la liste juste dessous et reste modifiable : l'erreur se voit si l'on regarde, mais aucun message ne la signale.
- **Constats réunis ici** :
  - *Pilotage : une charge au montant illisible est enregistrée à 0 € sans avertissement* — `amount: safeNumber(newExpenseAmount, 0)` avec pour seule garde `newExpenseName && newExpenseAmount`. Mesure : « 12.500 0 », « abc 0 », « 1.234,56 0 ».<br>
    Remédiation : Lire avec parseFrenchNumber, refuser une valeur illisible ou inférieure ou égale à 0 avec un message sous le champ, et réutiliser le message « ambigu » de NumberInput. Supprimer ensuite safeNumber, qui n'aurait plus qu'un usage gardé.
  - *Échéances récurrentes : message d'erreur trompeur, montant non arrondi et aucune modification possible* — const value = safeNumber(amount, 0); if (value &lt;= 0) …. Sortie :<br>
    [échéance] 12.500 -> refusé, alerte « Saisissez un montant supérieur à 0. »<br>
    [échéance] 12,345 -> [12.345] enregistré tel quel<br>
    Remédiation : Utiliser NumberInput et round2. Ouvrir la ligne touchée dans le même formulaire, avec « Enregistrer ». Une erreur par champ, comme AdvanceSheet.

<a id="audit-bug-03"></a>

#### AUDIT-BUG-03 · `[P1 - Dette Majeure]` · Drive qui se tait ou coupe pendant sa réponse : enregistrement bloqué sans message, ou « erreur inattendue » au lieu de « hors ligne »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le délai couvre la réponse entière, pas seulement son début : `src/services/timedFetch.ts`, seul passage des demandes à Drive et au serveur. Un silence ou une coupure devient « hors ligne », un contenu abîmé reste une erreur de contenu. Protégé par `src/services/timedFetch.test.ts`, `googleDriveService.regressions.test.ts` et `backendService.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/services/drive/session.ts:339`, `src/services/drive/session.ts:345`, `src/services/drive/dataFile.ts:38`, `src/services/drive/dataFile.ts:46`, `src/services/drive/dataFile.ts:64`, `src/services/drive/picker.ts:91`, `src/services/backendService.ts:233`, `src/hooks/portfolio/useDriveSync.ts:118`, `src/hooks/portfolio/useDriveSync.ts:135`, `src/hooks/portfolio/useDriveSync.ts:240`, `src/hooks/portfolio/useDriveLoad.ts:241`, `src/lib/syncErrors.ts:47`
- **Preuve** : fetchWithTimeout : `try { return await fetch(url, {signal}) } finally { clearTimeout(timer) }` : le délai de 30 s s'arrête dès les en-têtes, puis `res.json()` se lit sans délai chez les appelants. Le commentaire promet pourtant « Toute requête a un délai maximal : sans lui, [...] le mutex de sauvegarde occupé POUR TOUJOURS ».<br>
  Mesure :<br>
  muet : apres 1.0 s : NetworkError « NETWORK_TIMEOUT » -> offline, transient true<br>
  entetes-puis-silence : apres 6.0 s : TOUJOURS EN ATTENTE<br>
  coupe : apres 0.1 s : TypeError « terminated » -> error, {reason: unexpected, transient: false}
- **Conséquence** : 1) Au retour dans Pécule sur un réseau faible, checkRemote relit le fichier Drive à l'intérieur du verrou des écritures (useDriveSync.ts:240). Drive envoie les en-têtes, puis plus rien. Le verrou reste pris : une épargne de 200 € saisie ensuite ne part pas sur Drive tant que l'app n'est pas rechargée, et rien ne le dit. Le miroir local garde la saisie.<br>
  2) Au démarrage dans le métro, la connexion tombe au milieu du fichier. L'app affiche « Une erreur inattendue s'est produite dans Pécule » au lieu d'ouvrir la copie hors ligne (réservée à « offline », useDriveLoad.ts:241). Aucun nouvel essai ne part, même au retour du réseau (useDriveSync.ts:135 l'exclut), et un faux bug est noté dans le journal.
- **Cause racine** : Le délai et la conversion en NetworkError n'entourent que l'appel fetch, pas la lecture du corps. Gemini (geminiService.ts:105-132) et le Worker (google.ts:134-135) couvrent bien les deux.
- **Remédiation cible** : Lire le corps à l'intérieur du délai : authedFetch rend un corps déjà lu (texte ou octets), ou une aide unique `fetchBody(url, options, delai)` partagée par drive/\* et backendService. Un AbortError ou une coupure pendant la lecture devient NetworkError ; un JSON illisible reste SyntaxError. Prévoir un délai plus long pour les gros fichiers.
- **Tests attendus** : Drive et backendService : en-têtes puis silence -> NetworkError au bout du délai ; coupure au milieu du corps -> NetworkError ; JSON abîmé -> SyntaxError. usePortfolioData : coupure pendant le chargement -> copie hors ligne affichée et nouvel essai programmé ; relecture bloquée puis saisie -> l'écriture part.

<a id="audit-bug-04"></a>

#### AUDIT-BUG-04 · `[P1 - Dette Majeure]` · Une panne de réseau s'affiche comme « aucune sauvegarde » et retire le bouton Restaurer

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (attente, panne et liste vide sont trois états (`useLoaded`, `LoadFailure`) dans les copies mensuelles, la sauvegarde de secours et les appareils connectés ; « Restaurer » reste là pendant une panne, et « Repartir de zéro » rappelle que des copies existent. Protégé par `useLoaded.test.tsx`, `DriveBackupsPanel.test.tsx`, `CloudBackupPanel.test.tsx`, `ServerPanels.test.tsx` et `MissingFileDialog.test.tsx`) · **Lot** : 1.12 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/SettingsPanels.tsx:65`, `src/components/SettingsPanels.tsx:175`, `src/components/SettingsPanels.tsx:316`, `src/components/SettingsPanels.tsx:331`, `src/components/SettingsPanels.tsx:410`, `src/components/SettingsPanels.tsx:68`, `src/components/SettingsPanels.tsx:93`, `src/components/sync/MissingFileDialog.tsx:95`
- **Preuve** : list().then(setItems).catch(() => setItems([])) ; getServerBackups()….catch(() => setDates([])) ; listPushDevices().then(setDevices).catch(() => setDevices([]))<br>
  Mesure, réseau coupé :<br>
  copies Drive : « Pas encore de copie : la première sera créée au prochain enregistrement. »<br>
  copies serveur : « Pas activée sur cet appareil. Aucune copie sur le serveur. » | boutons : Activer<br>
  appareils : « Aucun appareil. »
- **Conséquence** : Nouveau téléphone, connexion faible, besoin de restaurer : l'écran affirme qu'il n'existe aucune copie, ni sur Drive ni sur le serveur, et n'offre que « Activer ». L'utilisateur croit ses données perdues ou active un nouveau code, avec lequel les anciennes copies ne s'ouvrent pas. Un effacement programmé des copies n'est plus annoncé dans cette carte non plus.
- **Cause racine** : Chaque erreur est convertie en liste vide : l'état « échec » n'existe pas dans ces trois panneaux.
- **Remédiation cible** : Trois états distincts : chargement, échec (« Impossible de lire les copies : pas de connexion », bouton Réessayer), liste. En échec, garder « Restaurer » et « J'ai déjà un code de secours », et ne rien résumer dans la carte. Un petit hook commun suffit pour les trois panneaux.
- **Tests attendus** : CloudBackupPanel.test, DriveBackupsPanel.test et un test de ServerSecurityPanel : la lecture échoue → message d'échec et Réessayer, jamais « aucune copie » ; réussite au second essai. Aucun test actuel ne fait échouer la lecture de la liste.
- **Nuance** : Panne passagère : rouvrir l'écran avec du réseau suffit, aucune copie n'est perdue. Le cas du fichier introuvable (MissingFileDialog.tsx) est le plus grave, car ce faux message y précède « Repartir de zéro ».
- **Constats réunis ici** :
  - *Les copies mensuelles de Drive impossibles à lister s'affichent « Pas encore de copie »* — `list().then(setItems).catch(() => setItems([]))`. Reproduit avec une liste qui échoue (« Failed to fetch ») dans la fenêtre « fichier introuvable » : le texte affiché est « Pas encore de copie : la première sera créée au prochain enregistrement. »<br>
    Remédiation : Garder un état d'erreur distinct : « Impossible de lire vos copies pour l'instant » avec un bouton « Réessayer ». Dans la fenêtre « fichier introuvable », le rappeler avant de confirmer « Repartir de zéro ».

<a id="audit-bug-05"></a>

#### AUDIT-BUG-05 · `[P2 - Craft & Polish Pro]` · Mouvements réguliers : deux versements de même montant sur le même compte s'éteignent ensemble, et des intérêts du même montant suffisent

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (chaque échéance prend son mouvement, celui de même libellé d'abord ; intérêts, corrections, cours et soldes de départ n'en valident aucune ; protégé par `finance.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/savings.ts:111`, `src/lib/finance/savings.ts:129`
- **Preuve** : Le contrôle cherche un mouvement du mois de même sens et de même montant, sans retenir qu'il a déjà servi ni regarder sa nature. Mesure : deux réguliers de 50 € le 5, un seul versement fait -> à enregistrer : 0 (attendu 1) ; un seul régulier, et seulement 50 € d'intérêts notés -> 0 (attendu 1).
- **Conséquence** : Deux versements automatiques de 50 € le 5 du mois sur le même Livret A (« Vacances » et « Cadeaux »). Vous enregistrez le premier : le second n'est plus proposé et 50 € manquent au solde, sans aucun rappel. projection.ts:195 compte aussi ces échéances.
- **Cause racine** : Comparaison « existe-t-il un mouvement pareil » au lieu d'un appariement un pour un, comme celui déjà fait pour les relevés (reviewMovements).
- **Remédiation cible** : Apparier un pour un : chaque mouvement du mois ne peut valider qu'un seul régulier (priorité au même libellé, puis au même montant). N'accepter que les mouvements sans nature (ni intérêts, ni valorisation, ni correction).
- **Tests attendus** : finance.test.ts : deux réguliers identiques avec zéro, un puis deux versements ; ajustement et valorisation du même montant ignorés ; versement saisi à la main avec un autre libellé toujours reconnu.

<a id="audit-bug-06"></a>

#### AUDIT-BUG-06 · `[P2 - Craft & Polish Pro]` · « Mouvements qui s'annulent » : le nettoyage rouvre une ligne de paie et laisse des versements cumulés faux

**Statut** : `[RÉSOLU]` le 28 décembre 2026 (`findCancellingGroups` et `removeCancellingMovements` excluent les mouvements avec `payId`, et `depositsWithoutCancelled` rétablit les `totalDeposits` des placements suivis grâce à `depositsDelta` ; protégé par `accountOps.test.ts` et `invariants.test.ts`) · **Lot** : 1.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/accountOps.ts:140`, `src/lib/accountOps.ts:145`, `src/lib/commands/movements.ts:80`, `src/components/Journal.tsx:98`
- **Preuve** : findCancellingGroups écarte virements internes et natures particulières, mais pas les versements rattachés à une paie (payId) ni les placements suivis. Mesure : versement de paie 1 000 € et retrait 1 000 € le même jour sur un PEA (versements 8 000 €) : 1 groupe proposé ; après nettoyage : solde 10 000, versements 8 181,82 (8 000 avant), ligne de paie faite ? 0.
- **Conséquence** : Le jour de la paie, 1 000 € vont sur le PEA, puis vous les ressortez le jour même. Le Journal propose de supprimer ces deux lignes « sans effet ». Vous acceptez : la paie redemande de verser 1 000 € sur le PEA, et les versements cumulés restent à 8 181,82 € alors que l'historique n'explique plus les 181,82 € en trop.
- **Cause racine** : « Somme nulle » est pris pour « sans effet », alors que ces mouvements portent aussi une coche de paie et un effet sur les versements cumulés.
- **Remédiation cible** : Écarter du nettoyage les mouvements avec `payId`. Pour les placements suivis, retirer l'effet enregistré sur les versements (voir le constat sur la suppression d'un retrait), ou ne pas les proposer.
- **Tests attendus** : accountOps.test.ts (bloc findCancellingGroups) : versement de paie et retrait du même jour non proposés ; placement suivi : versements cumulés identiques avant l'aller-retour et après nettoyage.
- **Nuance** : 8 181,82 € est le bon chiffre fiscal si le dépôt et le retrait ont vraiment eu lieu. Il n'est faux que pour des saisies d'essai ou d'erreur, ce que vise justement ce nettoyage. La ligne de paie rouverte est un défaut certain ; les versements faux dépendent du cas.

<a id="audit-bug-07"></a>

#### AUDIT-BUG-07 · `[P2 - Craft & Polish Pro]` · Relevé CSV : un crédit négatif devient une entrée, et le solde peut être pris sur la mauvaise ligne quand toutes les opérations sont du même jour

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (le signe négatif d'un crédit est conservé, et `resolveClosingBalance` retrouve l'ordre par réconciliation ligne à ligne ou marque `balanceUncertain` ; protégé par `statementFiles.test.ts`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/statementFiles/csv.ts:173`, `src/lib/statementFiles/csv.ts:188`
- **Preuve** : Mesure : colonne Crédit « -12,50 » (remise annulée) -> « IN 12.5 », ambigu false. Fichier du plus récent au plus ancien, deux lignes le 05/12 (soldes 560 puis 580) -> solde retenu 580 au lieu de 560, ambigu false.
- **Conséquence** : Votre banque annule une remise en l'écrivant −12,50 € dans la colonne Crédit : la relecture propose une entrée de 12,50 €, soit 25 € d'écart avec la réalité. Autre cas : un export d'une seule journée, le plus récent en haut. Le dernier solde est 560 €, Pécule propose 580 €. Dans les deux cas vous relisez avant d'enregistrer, mais rien ne signale le doute.
- **Cause racine** : Le signe de la colonne Crédit est effacé par une valeur absolue, et l'ordre du fichier est deviné en comparant la première et la dernière date, ce qui ne dit rien si elles sont égales.
- **Remédiation cible** : Garder le signe d'un crédit négatif (sortie) et d'un débit écrit en positif (sortie, comme aujourd'hui). À dates égales, retrouver l'ordre avec les montants : l'ordre juste est celui où chaque solde vaut le précédent plus l'opération. S'il reste incertain, ne pas proposer de solde ou marquer la lecture à vérifier. Cette vérification des soldes ligne à ligne peut servir pour tous les CSV.
- **Tests attendus** : statementFiles : crédit négatif, débit négatif, fichier d'un seul jour dans les deux ordres, soldes incohérents signalés.
- **Nuance** : Les lignes et le solde sont relus avant l'enregistrement, d'où P2.

<a id="audit-bug-08"></a>

#### AUDIT-BUG-08 · `[P2 - Craft & Polish Pro]` · Bons mois : série, record et joker sont recalculés sur 12 mois seulement et contredisent « Votre année »

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (série, record et jokers sur tout le suivi, seuls les douze derniers mois sont affichés ; protégé par `motivation.test.ts` (30 mois) et `yearReview.test.ts`) · **Lot** : 1.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/motivation.ts:212-243`, `src/lib/motivation.ts:280-288`, `src/components/Dashboard.tsx:211`, `src/components/pilot/usePayReceivedForm.ts:114`, `worker/src/reminders.ts:340`, `src/lib/yearReview.ts:183-190`, `src/components/motivation/GoodMonthsCard.tsx:73-74`
- **Preuve** : Mesure. A, bons mois sans interruption : 26/11 série 12, record 12, jalon atteint ; 27/11 série 11, record 11, jalon non atteint ; 28/11 de nouveau 12. B, 19 bons mois : l'Accueil affiche 12. C, deux mois ratés la même année : le 20/01/2027, Accueil « série 11, record 11 », historique entier « série 3, record 10 ».
- **Conséquence** : Chaque jour de paie, un utilisateur à 12 bons mois d'affilée voit son record tomber à 11 et le jalon « 12 bons mois » repasser à « 92 % », jusqu'au versement. Un joker déjà utilisé redevient disponible quand le mois raté sort des 12 mois : une série cassée réapparaît, et le record de l'Accueil dépasse celui de « Votre année ».
- **Cause racine** : computeGoodMonths fait dépendre un cumul (record, joker de l'année) d'une fenêtre d'affichage de 12 mois. Seul yearReview demande tout l'historique.
- **Remédiation cible** : Calculer série, record et jokers sur tout l'historique suivi, puis ne renvoyer que les 12 derniers mois pour l'affichage. Un jalon atteint reste atteint.
- **Tests attendus** : motivation.test.ts : 19 bons mois donnent record 19 ; jour de paie, record inchangé ; joker utilisé en janvier toujours utilisé en décembre ; même série à l'Accueil et dans « Votre année ».
- **Nuance** : Le jalon « 12 bons mois » n'est pas célébré deux fois : il repasse seulement à « non atteint » à l'affichage. Le défaut ne se voit qu'après un an de suivi.

<a id="audit-bug-09"></a>

#### AUDIT-BUG-09 · `[P2 - Craft & Polish Pro]` · Saisie perdue en silence si le réseau revient pendant l'ouverture de la copie hors ligne

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un seul chargement à la fois, et les saisies relues juste avant de changer l'écran. Protégé par `src/hooks/portfolio/syncController.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useDriveLoad.ts:128-137`, `src/hooks/portfolio/useDriveLoad.ts:182-198`, `src/hooks/portfolio/useDriveSync.ts:131-135`, `src/App.tsx:164`
- **Preuve** : L'état hors ligne est relevé au début du chargement, avant que la copie ne s'affiche.<br>
  Sortie du banc :<br>
  copie affichée 100 | hors ligne oui | chargement en cours true<br>
  saisie 180 (Dépôt 80)<br>
  après le chargement 100 | bandeau false | conflit false | miroir false | Drive 100
- **Conséquence** : Ouverture sans réseau ; le réseau revient dans la fraction de seconde où la copie se déchiffre : un second chargement part. La copie s'affiche et reste modifiable pendant ce chargement (App.tsx:164). Sur un réseau lent, on ajoute 80 € : l'arrivée de Drive remplace l'écran, le miroir est effacé, les 80 € ne sont proposés nulle part. Fenêtre étroite, mais perte totale et muette.
- **Cause racine** : Deux chargements peuvent se croiser, et celui qui se termine se fie à une photo prise au départ.
- **Remédiation cible** : Un seul chargement à la fois (le second attend ou rejoint le premier). Juste avant applyData, relire offlineRef et l'état modifié au lieu de la valeur relevée au départ.
- **Tests attendus** : Chargement hors ligne puis chargement normal lancés ensemble, lecture de Drive retardée, saisie pendant l'attente : la saisie reste affichée ou le choix s'ouvre.
- **Nuance** : Fenêtre étroite, vérifiée par lecture seulement : il faut que le réseau revienne et qu'une saisie soit faite pendant l'ouverture de la copie.

<a id="audit-bug-10"></a>

#### AUDIT-BUG-10 · `[P2 - Craft & Polish Pro]` · Faux conflit au changement de mois : l'écran « Vos données ont changé ici » s'ouvre sans aucune saisie

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un point du mois en cours, ajouté par l'app, n'est plus une saisie : la version de Drive s'affiche sans question ; une vraie saisie ouvre toujours le choix. Protégé par `src/hooks/portfolio/syncController.test.ts` et `src/lib/sync/engine.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useMonthlySnapshots.ts:20-36`, `src/lib/monthlyPoints.ts:26-30`, `src/hooks/portfolio/useDriveSync.ts:248-251`, `src/hooks/portfolio/useDriveSync.ts:305-316`
- **Preuve** : Sortie du banc :<br>
  points ajoutés par le téléphone [2026-12-01, 2027-01-02]<br>
  conflit ouvert sans aucune saisie : true
- **Conséquence** : L'ordinateur est simplement ouvert le 1er janvier : il enregistre le point du mois daté du 1er. Le téléphone, resté en arrière-plan depuis décembre, revient le 2 : il ajoute son propre point daté du 2 avant la réponse de Drive, se croit modifié et demande de choisir entre deux versions identiques en euros. Un choix inquiétant pour rien, juste au moment de la restitution aux parents.
- **Cause racine** : Une donnée calculée (le point du mois) est écrite dans le document avec la date du jour, donc comptée comme une saisie et différente d'un appareil à l'autre.
- **Remédiation cible** : Dater le point du 1er du mois (ou ignorer son jour dans la comparaison), et quand le seul écart local vient des points mensuels, adopter Drive en silence puis les recalculer.
- **Tests attendus** : Changement de mois en arrière-plan avec un point déjà écrit ailleurs un autre jour : pas de conflit, version de Drive appliquée. Même test avec une vraie saisie : le conflit s'ouvre toujours.

<a id="audit-bug-11"></a>

#### AUDIT-BUG-11 · `[P2 - Craft & Polish Pro]` · « Tout enregistrer » affiche « Enregistré » alors que seule la saisie précédente est arrivée sur Drive

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (chaque enregistrement confirmé dit s'il contient la dernière saisie. Protégé par `src/hooks/useSaveFeedback.test.tsx` et `src/hooks/portfolio/syncController.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/useSaveFeedback.ts:32-44`, `src/components/AccountUpdate.tsx:238`
- **Preuve** : Commentaire : « tout lastSavedAt strictement postérieur constitue la preuve que NOTRE écriture est bien partie ».<br>
  Sortie du banc :<br>
  statut après « Tout enregistrer » (saisie 2) : pending<br>
  statut à la réponse de la saisie 1 : saved
- **Conséquence** : Dans « Actualiser », on enregistre le Livret A ; l'envoi part 2 s plus tard. Pendant qu'il est en route, on enregistre le LDDS : la réponse du premier envoi fait passer le bouton à « Enregistré » alors que le LDDS n'est pas parti. Si le réseau coupe là, la confirmation était fausse.
- **Cause racine** : La preuve est une date d'écriture, pas la version du document écrite.
- **Remédiation cible** : Fonder le statut sur « ce que je viens d'enregistrer est contenu dans la dernière version confirmée » : numéro de version du document exposé par le moteur, ou lastSavedAt récent et plus rien en attente.
- **Tests attendus** : Deux enregistrements rapprochés : le statut reste « en cours » à la première réponse et passe à « Enregistré » à la seconde.
- **Nuance** : Message en avance, pas de perte : la saisie suivante reste en file et part ensuite.

<a id="audit-bug-12"></a>

#### AUDIT-BUG-12 · `[P2 - Craft & Polish Pro]` · États dérivés qui ne suivent pas leur cause : pastille de l'icône et hausse de salaire

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (pastille recalculée à minuit et effacée à la déconnexion ; hausse de salaire retenue par fiche de paie. Protégé par `src/app/useBackgroundTasks.test.ts` et `src/app/usePayRaise.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/app/useBackgroundTasks.ts:19-26`, `src/app/usePayRaise.ts:19-41`
- **Preuve** : useAppBadge : `if (!enabled) return;` sans effacement, et dépendances [fullData, enabled] seulement (aucun autre appel à clearAppBadge dans src ni public). usePayRaise : `handled` passe à vrai et n'est jamais remis à faux.
- **Conséquence** : Ordinateur : 3 choses à faire, on se déconnecte ; l'icône garde « 3 », trace d'usage pour la personne suivante. App ouverte la nuit : l'échéance du jour n'entre pas dans la pastille avant une modification. Salaire : on écarte la hausse de novembre, on ajoute la fiche de décembre avec une autre hausse dans la même session ; elle n'est proposée qu'à la réouverture.
- **Cause racine** : Effets et drapeaux liés à la session au lieu de ce dont ils dépendent (connexion, jour, fiche de paie).
- **Remédiation cible** : Effacer la pastille à la déconnexion et la recalculer avec useToday. Mémoriser l'identifiant de la fiche traitée au lieu d'un oui/non.
- **Tests attendus** : Pastille effacée quand les données ne sont plus affichées et recalculée à minuit ; deux fiches avec hausse dans la même session : deux propositions.

<a id="audit-bug-13"></a>

#### AUDIT-BUG-13 · `[P2 - Craft & Polish Pro]` · « Me le rappeler demain » : report accepté en apparence alors qu'il ne l'est pas, et adresse du serveur écrite en dur

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le serveur répond `snoozed: false`, le téléphone distingue trop tard, refus et absence de réponse, et laisse réessayer ; le bouton n'existe que si la tournée du lendemain renverrait le rappel ; protégé par `pushSw.test.ts` et `tokenAndReminders.test.ts`) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `worker/src/handlers/snooze.ts:21`, `worker/src/handlers/snooze.ts:26`, `worker/src/handlers/snooze.ts:36`, `public/push-sw.js:7`, `public/push-sw.js:39`, `public/push-sw.js:41`, `MAINTENANCE.md:139`
- **Preuve** : handleSnooze répond toujours `{ ok: true }`, et readSnooze n'essaie que ENCRYPTION_KEY, pas ENCRYPTION_KEY_PREVIOUS. Mesure :<br>
  B1. cle tournee (ancienne gardee) : 200 {"ok":true} | marque encore la (donc aucun rappel demain) : true<br>
  B2. 49 h plus tard : 200 {"ok":true} | marque encore la : true<br>
  B3. jeton valide : 200 {"ok":true} | marque encore la : false<br>
  push-sw.js:39-41 : tout statut en erreur (429, 403, 500) affiche « Pas de réseau ». push-sw.js:7 : `SNOOZE_URL = 'https://api.pecule-app.com/push/snooze'`.
- **Conséquence** : 1) La notification de paie du 27 est encore là le 29 au soir. Vous touchez « Me le rappeler demain » : elle disparaît, aucun message, et ce rappel ne revient pas. La relance de paie, si elle est active, prend le relais.<br>
  2) Même silence pour une notification envoyée juste avant un changement d'ENCRYPTION_KEY.<br>
  3) L'adresse du serveur change : MAINTENANCE.md:139 demande de mettre à jour la console Google et .env.production, pas push-sw.js. Le bouton répond alors « Pas de réseau » à chaque fois. Un fork ou un serveur de test appelle aussi la production.
- **Cause racine** : La réponse uniforme, voulue pour ne rien révéler, cache aussi l'échec au porteur légitime du jeton. Et push-sw.js, fichier statique, ne lit pas la configuration du build.
- **Remédiation cible** : Répondre `{ ok: true, snoozed: false }` si le jeton est périmé ou illisible (il faut déjà détenir un jeton chiffré, rien n'est révélé), et afficher « Trop tard pour reporter ce rappel : ouvrez Pécule ». Utiliser decryptWithFallback. Distinguer panne réseau et refus du serveur. Envoyer l'adresse de report dans la notification chiffrée, depuis l'origine de la requête ou la configuration du Worker, au lieu de la constante.
- **Tests attendus** : snooze : jeton périmé et jeton chiffré avec l'ancienne clé. pushSw.test.ts : réponse snoozed false, 429, 500 et réseau coupé -> textes différents. Contrôle que push-sw.js ne contient aucune adresse de serveur.
- **Nuance** : Répondre « ok » pour un jeton inconnu est un choix écrit dans le code (ne rien révéler) : il est à garder. Ce qui manque est une trace quand le report échoue côté serveur, et un message juste côté téléphone.

<a id="audit-bug-14"></a>

#### AUDIT-BUG-14 · `[P2 - Craft & Polish Pro]` · Panne interne de Google (500 avec texte JSON) prise pour un refus : « Reconnectez-vous » envoyé à tort

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`GoogleAuthError` garde le statut HTTP : 5xx et 429 sont passagers quel que soit le corps, comme une réponse sans jeton ; protégé par `tokenAndReminders.test.ts`) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `worker/src/google.ts:56`, `worker/src/handlers/session.ts:107`, `worker/src/handlers/cron.ts:106`, `worker/test/worker.test.ts:312`
- **Preuve** : `new GoogleAuthError(json.error || `HTTP_${res.status}`, ...)` : dès que la réponse contient un champ error, le statut 500 est perdu, et isTransientGoogleError ne reconnaît que HTTP_5xx.<br>
  Mesure :<br>
  C. 500 {error:internal_failure} -> « Reconnectez-vous » envoye : true<br>
  C. 503 sans corps -> « Reconnectez-vous » envoye : false
- **Conséquence** : À 7 h UTC, Google répond 500 `{"error":"internal_failure"}`. Tous les appareils reçoivent « Reconnectez-vous à Pécule pour garder vos rappels » alors que la connexion est bonne et que la tournée du lendemain passera seule. Le commentaire de cron.ts:106-108 dit exactement l'inverse (« erreur 5xx […] rien à demander à l'utilisateur »).
- **Cause racine** : Le statut HTTP n'est pas gardé dans GoogleAuthError. Un test existant (worker.test.ts:312) fige ce comportement avec un 500, tout en le nommant « erreur passagère ».
- **Remédiation cible** : Ajouter `status` à GoogleAuthError et classer passager tout statut 5xx ou 429, quel que soit le corps.
- **Tests attendus** : Corriger worker.test.ts:312 pour utiliser un vrai refus (400 ou 401) et ajouter 500 avec corps JSON et 429 -> pas de « Reconnectez-vous ».
- **Nuance** : Notification à tort limitée à une tous les trois jours.

<a id="audit-bug-15"></a>

#### AUDIT-BUG-15 · `[P2 - Craft & Polish Pro]` · « Recalculer le plan » garde l'ancien montant de la ligne qu'on vient de décocher, et c'est lui qui est enregistré

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les montants saisis s'effacent au recalcul et à la paie suivante, et décocher ne garde un montant que s'il différait du conseil ; protégé par `PayChecklist.test.tsx`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/PayChecklist.tsx:141`, `src/components/PayChecklist.tsx:157`, `src/components/PayChecklist.tsx:227`, `src/components/PayChecklist.tsx:340`
- **Preuve** : uncheck écrit setDrafts(d => ({ ...d, [l.key]: … })) ; onReset n'y touche pas ; la clé « s:&lt;compte> » est la même dans le nouveau plan.<br>
  Sortie :<br>
  [plan] coché s:la 300, décoché, bouton recalculer présent<br>
  [plan] plan recalculé (conseil Livret A 200, LDDS 100) : Livret A = 300, LDDS = 100<br>
  [plan] coche s:la 300
- **Conséquence** : Paie déclarée, 300 € prévus sur le Livret A. L'utilisateur coche, puis décoche, actualise ses soldes et touche « Recalculer le plan sur les soldes actuels ». Le nouveau conseil est 200 € sur le Livret A et 100 € sur le LDDS. Le champ du Livret A affiche encore 300 € : en cochant tout, 400 € sont enregistrés au lieu de 300 €. Le bouton n'apparaît que lorsque la dernière ligne vient d'être décochée : il est donc sans effet précisément pour cette ligne.
- **Cause racine** : Le brouillon local des montants n'est pas lié au plan qui l'a produit et n'est jamais vidé.
- **Remédiation cible** : Vider drafts dans le gestionnaire du bouton (onReset(); setDrafts({})) et à chaque changement de paie (pay.id) ou de plan figé. Mieux : ne pas écrire de brouillon quand le montant décoché est égal au montant conseillé.
- **Tests attendus** : PayChecklist.test.tsx:244 teste « Recalculer » sans avoir coché avant : ajouter cocher, décocher, changer les étapes, recalculer, et attendre 200.
- **Nuance** : Il faut cocher, décocher, changer les soldes puis recalculer sans quitter l'écran. Le montant gardé est lisible et modifiable avant la coche, chaque ligne se coche une par une, et l'enregistrement s'annule.

<a id="audit-bug-16"></a>

#### AUDIT-BUG-16 · `[P2 - Craft & Polish Pro]` · « J'ai besoin d'argent » : deux lignes sur le même compte dépassent le solde, l'écran affiche −500 € et accepte le retrait prévu

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`NeedMoneySheet` exclut d'une ligne les comptes déjà choisis ailleurs et contrôle la somme demandée par compte ; protégé par `NeedMoneySheet.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/need/NeedMoneySheet.tsx:104`, `src/components/need/NeedMoneySheet.tsx:108`, `src/components/need/NeedMoneySheet.tsx:133`, `src/components/need/NeedMoneySheet.tsx:187`
- **Preuve** : rowsOk compare chaque ligne seule à ownedAmount. Sortie (Livret A 1 000 €, LDDS 1 000 €, besoin 1 500 € dans 40 jours, 2e ligne passée sur le Livret A) :<br>
  [besoin] Il vous restera -500 € sur le Livret A.<br>
  [besoin] bouton grisé ? false<br>
  [besoin] prévu [{la,1000},{la,500}]
- **Conséquence** : L'utilisateur change le compte de la deuxième ligne. La phrase annonce un solde négatif et « Prévoir le retrait » reste actif. Le jour venu, la tâche de l'Accueil échoue (la commande refuse d'entamer la part des parents ou un solde insuffisant). Pour un besoin du jour, le refus arrive après le toucher.
- **Cause racine** : Contrôle ligne par ligne, alors que le calcul du reste (l.108-111) additionne déjà les lignes d'un même compte.
- **Remédiation cible** : Contrôler la somme par compte, afficher l'erreur sous les lignes concernées (« Livret A : 1 500 € demandés, 1 000 € à vous »), et exclure de la liste les comptes déjà pris par une autre ligne.
- **Tests attendus** : Deux lignes sur un compte, immédiat et prévu : bouton grisé, message, jamais de montant négatif.
- **Nuance** : Seul le retrait prévu à une date future passe. Pour un retrait du jour, la commande refuse ; le jour venu, le retrait prévu est refusé aussi : aucun solde négatif n'est enregistré.

<a id="audit-bug-17"></a>

#### AUDIT-BUG-17 · `[P2 - Craft & Polish Pro]` · Mise à jour des taux des livrets : « 17 » au lieu de « 1,7 » s'applique à tous les livrets, sans garde-fou ni « Annuler » ; plantage si un livret arrive après l'ouverture

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`RegulatedRatesEditor` passe par la commande `applyRates` de l'app, avec « Annuler », demande confirmation au-dessus de 6 % ou ±2 points, et lit `drafts[g.key] ?? defaultDraft(g)` ; protégé par `RegulatedRatesEditor.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/RegulatedRatesEditor.tsx:27`, `src/components/RegulatedRatesEditor.tsx:43`, `src/components/RegulatedRatesEditor.tsx:52`, `src/components/AccountsView.tsx:202`, `src/components/Dashboard.tsx:368`
- **Preuve** : Sortie : [taux] 17 appliqué : 17<br>
  [taux] PLANTE Cannot read properties of undefined (reading 'rate')<br>
  onApply={onUpdateAccounts} est branché directement sur data.setAccounts : ni bandeau, ni annulation.
- **Conséquence** : 1) Taper « 17 » puis « Appliquer » : Livret A et LDDS passent à 17 %, les intérêts estimés, les conseils de placement et les projections sont multipliés par dix. Il faut aller dans le Journal pour revenir en arrière, livret par livret. 2) L'écran Mes comptes est ouvert avec un Livret A ; une mise à jour Drive venue d'un autre appareil ajoute un LEP : drafts['lep'] n'existe pas et l'écran tombe en erreur.
- **Cause racine** : Modification de plusieurs comptes faite hors de la couche des commandes, et état initialisé une seule fois au montage.
- **Remédiation cible** : Passer par une commande (applyRateChanges existe dans lib/commands/rates) avec bandeau « 1,7 % appliqué à 2 livrets · Annuler ». Demander confirmation au-dessus de 6 % ou si le taux change de plus de 2 points. Lire drafts[g.key] ?? valeur par défaut.
- **Tests attendus** : Taux 17 : confirmation demandée ; annulation remet taux et historique ; groupe ajouté par un nouveau rendu sans plantage.
- **Nuance** : Le plantage est un peu plus facile à atteindre que décrit : dans Mes comptes, l'éditeur est monté même quand le volet « Mettre à jour les taux » est fermé. L'autre chemin, « Les taux ont changé », a bien un « Annuler ».

<a id="audit-bug-18"></a>

#### AUDIT-BUG-18 · `[P2 - Craft & Polish Pro]` · Champ montant : une saisie illisible garde le début du nombre tout en annonçant « la valeur précédente est conservée »

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`NumberInput` rétablit `valueAtFocus` dès qu'une frappe devient illisible, arrondit aux décimales attendues et bloque `Entrée` ; protégé par `NumberInput.test.tsx`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/NumberInput.tsx:65`, `src/components/NumberInput.tsx:86`
- **Preuve** : Sortie, valeur de départ 500 €, frappe caractère par caractère :<br>
  tape "1,234.56" -> valeur retenue 1.234 | champ 1,23 | alerte Montant non reconnu : la valeur précédente est conservée.<br>
  tape "12..5" -> valeur retenue 12 | même alerte<br>
  tape "1.5.3" -> valeur retenue 1.5 | même alerte<br>
  tape "2.150" -> valeur retenue 500 (cas correct)
- **Conséquence** : Solde à 500 €. Sur un clavier anglais, taper 1,234.56. Le champ se réduit à 1,23 € et le message affirme que l'ancienne valeur est gardée, alors que les 500 € sont perdus. Avec la touche « Valider » du clavier, le formulaire part avant la sortie du champ : 1,23 € est enregistré alors que l'écran montre 1,234.56. La valeur retenue a aussi trois décimales.
- **Cause racine** : onChange est appelé à chaque frappe lisible, donc sur chaque préfixe. À la sortie, on ne revient pas à la valeur d'avant la saisie.
- **Remédiation cible** : Mémoriser la valeur au focus et la rétablir vraiment (onChange(valeurAuFocus)) quand le texte final est illisible. Arrondir au centime. Sur Entrée, valider le champ d'abord et bloquer l'envoi en cas d'erreur.
- **Tests attendus** : NumberInput.test.tsx : frappe progressive de « 1,234.56 » et « 12..5 », la valeur finale est 500 ; Entrée n'envoie pas.

<a id="audit-bug-19"></a>

#### AUDIT-BUG-19 · `[P2 - Craft & Polish Pro]` · Mouvement rapide : une mise à jour Drive reçue pendant la saisie vide le formulaire

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`QuickAddModal` ne réinitialise ses champs qu'à l'ouverture `false → true` et ne corrige que les comptes disparus ; protégé par `QuickAddModal.test.tsx`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/QuickAddModal.tsx:122`, `src/components/QuickAddModal.tsx:139`, `src/hooks/portfolio/useDriveSync.ts:253`
- **Preuve** : useEffect(…, [open, accounts, initialKind, canTransfer, canWish]) remet tout à zéro. Sortie après un nouveau tableau de comptes au contenu identique :<br>
  [maj comptes] bouton grisé ? true Indiquez un montant pour pouvoir ajouter.<br>
  [maj comptes] montant "300" libellé ""
- **Conséquence** : Ouvrir Mouvement, taper 300 € et « Cadeau », passer dans l'app de la banque pour vérifier, revenir. Le retour relit Drive ; si l'ordinateur a enregistré entre-temps, applyData remplace les comptes. Le libellé, la date et le compte sont effacés. Le champ montre encore 300 mais le bouton est grisé avec « Indiquez un montant ».
- **Cause racine** : La remise à zéro dépend de l'identité du tableau accounts au lieu de l'ouverture seule. Le commentaire du code a corrigé le même problème pour les catégories, pas pour les comptes.
- **Remédiation cible** : Ne remettre à zéro qu'au passage de open à vrai (la modale est montée à l'ouverture dans App.tsx:221 : des états initiaux suffisent). Corriger seulement accountId ou destId si le compte a disparu.
- **Tests attendus** : Rendu avec un nouveau tableau accounts pendant la saisie : montant, libellé et date intacts.
- **Nuance** : Aucun montant faux n'est enregistré (le bouton est grisé). Rare avec un usage presque entièrement sur un seul téléphone.

<a id="audit-bug-20"></a>

#### AUDIT-BUG-20 · `[P2 - Craft & Polish Pro]` · Journal : la restitution aux parents apparaît deux fois (19 000 € affichés pour 9 500 € rendus)

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (la ligne du relevé ne s'affiche que si aucun compte ne porte la sortie, et ces montants sont neutres ; protégé par `Journal.test.tsx` et `e2e/restitution.spec.ts`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Journal.tsx:104`, `src/components/Journal.tsx:122`
- **Preuve** : Mesure après recordRestitution :<br>
  Restitution aux parents · Livret A · −7 000 €<br>
  Restitution aux parents · LEP · −2 500 €<br>
  Restitution du capital de vos parents · −9 500 €
- **Conséquence** : Le 1er janvier 2027, vous enregistrez la restitution de 9 500 €. Dans Comptes › Mouvements, trois lignes en rouge s'affichent : −7 000 €, −2 500 € et −9 500 €. En les additionnant, on lit 19 000 € sortis. Le filtre « Parents » montre les trois. Les soldes, eux, sont justes.
- **Cause racine** : Le journal liste à la fois les mouvements créés sur chaque compte et le relevé global parentalRestitution.done, qui décrit les mêmes sorties.
- **Remédiation cible** : N'afficher la ligne globale que si aucun mouvement de restitution n'existe (anciennes données), ou en faire un titre de groupe sans montant signé. Afficher ces montants dans une couleur neutre : ce n'est pas une perte.
- **Tests attendus** : Test Journal : après recordRestitution, la somme des montants affichés vaut −9 500 €. Cas sans mouvement (ancien fichier) : la ligne globale reste.
- **Nuance** : La ligne globale porte une pastille « Restitution », différente de « Parents ». Les soldes sont justes.

<a id="audit-bug-21"></a>

#### AUDIT-BUG-21 · `[P2 - Craft & Polish Pro]` · Relevé à cheval sur deux années : le bouton promet 9,50 € de frais en 2027, seuls 2 € y vont

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`StatementInsights` groupe les frais détectés et les totaux par année ; protégé par `StatementInsights.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/statement/StatementInsights.tsx:67`, `src/components/statement/StatementInsights.tsx:102`
- **Preuve** : Mesure :<br>
  avant : « Frais de la banque sur ce relevé : 9,50 €. Total noté en 2027 : 0 €. Ajouter au total de 2027 »<br>
  après : « Total noté en 2027 : 2 €. Ajoutés »<br>
  enregistré : [[2026-12-20, 7.5], [2027-01-05, 2]]
- **Conséquence** : Le relevé du 15 décembre au 14 janvier contient 7,50 € de frais de carte en décembre et 2 € en janvier. Pécule annonce 9,50 € à « Ajouter au total de 2027 ». Après le toucher, le total 2027 affiche 2 €. Les données sont justes (7,50 € vont en 2026), mais on croit à une erreur. Cas certain au prochain relevé de janvier.
- **Cause racine** : Une seule année est choisie (celle du dernier frais) pour le libellé et le total, alors que les frais sont datés un par un.
- **Remédiation cible** : Grouper les frais par année : « 7,50 € en 2026 et 2 € en 2027 », bouton « Ajouter ces frais », et total de chaque année concernée.
- **Tests attendus** : StatementInsights.test : relevé sur deux années, le texte donne les deux montants et les deux totaux après l'ajout.
- **Nuance** : Seul le libellé est faux : chaque frais est enregistré à sa vraie date, les totaux par année sont justes.

<a id="audit-bug-22"></a>

#### AUDIT-BUG-22 · `[P2 - Craft & Polish Pro]` · Avantages salariaux : aucun contrôle sur les pourcentages, « −-10,00 € à votre charge »

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`NumberField` et `computeIncome` bornent les pourcentages entre 0 et 100 %, affichage via `MoneyText` ou « Rien à votre charge » ; protégé par `Settings.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/settings/SalarySections.tsx:98`, `src/components/settings/SalarySections.tsx:110`, `src/components/settings/SalarySections.tsx:123`, `src/components/settings/fields.tsx:76`
- **Preuve** : Mesure (mutuelle à 50 €) :<br>
  employeur 50 % : « −25,00 € par mois à votre charge »<br>
  employeur 100 % : « −0,00 € par mois à votre charge »<br>
  employeur 120 % : « −-10,00 € par mois à votre charge »
- **Conséquence** : Mutuelle à 50 € payée en entier par l'employeur : l'écran affiche « −0,00 € par mois à votre charge ». Une faute de frappe (120 au lieu de 12) est acceptée et enregistrée, avec deux signes moins à la suite.
- **Cause racine** : NumberField n'a ni borne haute ni message d'erreur, et le signe « − » est écrit à la main devant un montant qui peut être nul ou négatif.
- **Remédiation cible** : Ajouter une borne haute à NumberField : 0 à 100 pour un pourcentage, avec le message « Entre 0 et 100 % » et la valeur précédente gardée. Utiliser MoneyText signed, et « Rien à votre charge » quand le montant est nul.
- **Tests attendus** : Settings.test : 100 % donne « Rien à votre charge » ; 120 % est refusé avec un message et n'est pas enregistré.
- **Nuance** : L'effet dépasse l'affichage : src/lib/finance/income.ts:215-223 utilise ce pourcentage sans le borner. À 120 % sur une mutuelle de 50 €, le net estimé augmente de 10 € par mois.

<a id="audit-bug-23"></a>

#### AUDIT-BUG-23 · `[P2 - Craft & Polish Pro]` · Dons : une date mal tapée est enregistrée puis le don disparaît, et l'ajout n'est jamais confirmé

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`Donations` contrôle la date saisie entre `année - 10` et aujourd'hui, garde visibles les dons déjà enregistrés hors de ces bornes (« Date à corriger »), arrondit au centime et annonce l'ajout avec « Annuler » ; protégé par `Donations.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Donations.tsx:58`, `src/components/Donations.tsx:75`, `src/components/Donations.tsx:84`
- **Preuve** : Mesure-dons :<br>
  année tapée « 24 » : enregistré ["0024-12-10", 30, "Croix-Rouge"], lignes affichées 0, années proposées [2026], titre « Dons 24 et réduction »<br>
  année 2062 : enregistrée, écran basculé sur 2062<br>
  montant 20,555 : enregistré tel quel<br>
  zones annoncées : aucune
- **Conséquence** : Sur ordinateur, vous tapez l'année « 24 » dans le champ date. Le don de 30 € est enregistré à l'an 24 : il n'est dans aucune année, n'entre dans aucune réduction, et ne peut plus être ni vu ni supprimé. Même sur une saisie normale, rien ne dit que le don est noté : le formulaire se vide en bas de l'écran, la liste change plus haut, hors de vue.
- **Cause racine** : Le formulaire ne vérifie que la présence d'une date. La liste des années écarte tout ce qui précède 2001. Le montant n'est pas arrondi au centime, contrairement aux mouvements. Aucun message après l'ajout.
- **Remédiation cible** : Refuser une date future ou de plus de dix ans avec un message sous le champ (min et max sur le champ date). Arrondir avec round2. Afficher « Don de 30 € à Croix-Rouge noté » avec « Annuler ». Ouvrir le formulaire dans une feuille depuis un bouton en tête d'écran.
- **Tests attendus** : Donations.test : dates « 0024 » et 2062 refusées, 20,555 enregistré 20,56, message après l'ajout.
- **Nuance** : L'année mal tapée n'arrive qu'au clavier d'un ordinateur : le sélecteur de date d'Android ne le permet pas. Sur téléphone, il reste l'absence de confirmation et d'arrondi.

<a id="audit-bug-24"></a>

#### AUDIT-BUG-24 · `[P2 - Craft & Polish Pro]` · Actualiser, « Total banque » : l'erreur affichée n'empêche pas d'enregistrer l'ancienne valeur tapée

**Statut** : `[RÉSOLU]` le 29 décembre 2026 (`bankTotal` validé dans `breakdownDraft` avec blocage de l'enregistrement et dépliage de la ligne ; protégé par `draft.test.ts` et `AccountUpdate.test.tsx`) · **Lot** : 1.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountUpdate.tsx:189`, `src/components/AccountUpdate.tsx:214`, `src/components/update/AccountUpdateRow.tsx:101`
- **Preuve** : Mesure, compte à 10 000 € dont 3 000 € aux parents, frappes 10500 puis 2000 : message « Ce total est inférieur à la part de vos parents (3 000 €) » | bouton actif | enregistré : ma part 7500, total 10500
- **Conséquence** : On tape 10 500, on se corrige en 2 000 : le champ montre 2 000 avec une erreur rouge, mais « Tout enregistrer » enregistre 10 500 €.
- **Cause racine** : L'erreur du total banque est calculée dans la ligne à l'affichage ; elle n'entre pas dans breakdown.errors, seul contrôle de l'enregistrement.
- **Remédiation cible** : Déplacer cette règle (et le total illisible) dans breakdownDraft pour qu'elle produise une erreur comme les autres. Bloquer l'enregistrement et déplier la ligne.
- **Tests attendus** : draft.test et AccountUpdate.test : 10500 puis 2000 → refus nommant le compte ; « 12.500 » → message sous le champ.
- **Nuance** : Le récapitulatif de la ligne montre encore l'ancien total : un lecteur attentif peut voir l'écart. Le cas disparaît sur les comptes sans part des parents.

<a id="audit-bug-25"></a>

#### AUDIT-BUG-25 · `[P2 - Craft & Polish Pro]` · Restitution : une date vide ou future est acceptée par l'écran

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (date vide ou future refusée par l'écran et par la commande, confirmation gardée ouverte en cas de refus ; protégé par `RestitutionPanel.test.tsx`, `commands/restitution.test.ts` et `useAccountActions.test.ts`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/RestitutionPanel.tsx:115`, `src/components/RestitutionPanel.tsx:191`, `src/lib/commands/restitution.ts:28`
- **Preuve** : Mesure :<br>
  date effacée, bouton « Changer la date » actif ; appels : [planifier, ""], [restituer, ""] | formulaire encore ouvert : false<br>
  retrait daté du 30 juin 2027, saisi le 24 décembre 2026 : accepté, « Restitution enregistrée : 9 500 € » | relevé [{2027, 117.1}]
- **Conséquence** : Effacer la date puis « Changer la date » enregistre une date vide : les rappels s'arrêtent sans message. Confirmer un retrait daté du 30 juin 2027 retire les 9 500 € dès aujourd'hui et inscrit 117,10 € d'intérêts qui n'existent pas encore. Une date refusée ferme quand même le formulaire.
- **Cause racine** : Aucune validation dans le panneau ; la commande ne contrôle que le format, pas le futur.
- **Remédiation cible** : Bouton inactif et message si la date est vide. max = aujourd'hui sur la date du retrait réel, et refus dans la commande si la date est future. Ne fermer la confirmation que si l'enregistrement a réussi (onRestitute doit rendre un résultat).
- **Tests attendus** : RestitutionPanel.test : date vide, onPlan non appelé ; date future refusée ; formulaire toujours ouvert après un refus. Même contrôle dans restitution.test.

<a id="audit-bug-26"></a>

#### AUDIT-BUG-26 · `[P2 - Craft & Polish Pro]` · Reprise d'une copie mensuelle quand le fichier a disparu : jamais testée, et deux messages faux

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (chaque issue a son message (fichier réapparu, copie invalide, panne, stockage plein) ; « Chercher à nouveau » distingue « toujours introuvable » et « Drive n'a pas pu être consulté ». Protégé par `src/hooks/portfolio/syncController.test.ts`, `MissingFileDialog.test.tsx` et `e2e/drive-sync.spec.ts`) · **Lot** : 1.12 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useMissingFile.ts:129`, `src/hooks/portfolio/useMissingFile.ts:133`, `src/hooks/portfolio/useMissingFile.ts:134`, `src/components/SettingsPanels.tsx:109`
- **Preuve** : `const outcome = await recreate(raw); if (outcome === 'failed') throw new Error('Copie illisible'); return '';` : le cas 'found' (fichier réapparu, copie NON reprise) renvoie aussi ''. Reproduit : retour "" alors que le chargement normal a été lancé. L'écran affiche alors « Copie … restaurée ». Couverture : restoreFromBackup (lignes 129-136) n'est jamais exécutée ; aucun parcours e2e non plus (drive-sync.spec.ts:180 et 208 couvrent les deux autres choix).
- **Conséquence** : Cas 1 : le fichier est sorti de la corbeille depuis un autre appareil, puis l'utilisateur touche « novembre » dans la fenêtre restée ouverte. Pécule ouvre le fichier réapparu (bon réflexe) mais annonce « Copie de novembre 2026 restaurée » : il croit voir les chiffres de novembre. Cas 2 : le réseau coupe pendant la création. Le message dit « Copie illisible » : il croit sa sauvegarde abîmée alors qu'elle est bonne.
- **Cause racine** : Cinq issues possibles (faite, retrouvée, échec, mise de côté refusée, invalide) sont écrasées dans un texte ou une exception pour s'adapter au panneau des Paramètres.
- **Remédiation cible** : Faire renvoyer l'issue à restoreFromBackup et réutiliser les messages de MissingFileDialog (« Fichier retrouvé sur Drive », « Création impossible, réessayez »). Réserver « Copie illisible » à une copie réellement invalide.
- **Tests attendus** : usePortfolioData.missingFile.test.tsx : copie reprise ; copie invalide ; fichier réapparu ; création refusée ; mise de côté refusée (rien créé). Un parcours e2e avec le faux Drive.
- **Nuance** : Aucune perte : la copie de l'appareil est mise de côté avant.

<a id="audit-bug-27"></a>

#### AUDIT-BUG-27 · `[P2 - Craft & Polish Pro]` · « Une page pour un proche » liste comme en cours un paiement en plusieurs fois déjà terminé

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (la page lit `isSubscriptionRunning`, comme le reste de l'app ; protégé par `trustedPage.test.ts`) · **Lot** : 1.9 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/trustedPage.ts:43`
- **Preuve** : const active = o.subscriptions ? subscriptions.filter(s => s.active) : [];<br>
  L'écran Abonnements et le résumé Gemini utilisent isSubscriptionRunning.
- **Conséquence** : Un canapé payé en 4 fois, dernier prélèvement en mars 2026. En décembre, la page remise à un proche l'affiche encore sous « Abonnements en cours », avec 100 € si les montants sont demandés. Le proche cherchera à résilier un contrat qui n'existe plus.
- **Cause racine** : Un paiement en plusieurs fois reste « actif » dans les données après la dernière échéance. Seul isSubscriptionRunning sait qu'il est fini.
- **Remédiation cible** : Filtrer avec isSubscriptionRunning(s, now), la date étant déjà un paramètre de la fonction.
- **Tests attendus** : trustedPage.test.ts : paiement en 4 fois terminé absent, paiement encore en cours présent.

<a id="audit-bug-28"></a>

#### AUDIT-BUG-28 · `[P2 - Craft & Polish Pro]` · Mes comptes : retirer la dernière étiquette filtrée vide l'écran

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (`AccountsView` utilise `effectiveTagFilter` vérifié dans `allTags` ; protégé par `AccountsView.test.tsx`) · **Lot** : 1.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountsView.tsx:44`, `src/components/AccountsView.tsx:71`, `src/components/AccountsView.tsx:98`
- **Preuve** : Mesure-tag (vrai formulaire) :<br>
  Départ : lignes 2 | puces 2 | « 2 comptes »<br>
  Filtre « Voyage » : lignes 1 | puces 2<br>
  Étiquette retirée, enregistré : lignes 0 | puces 0 | « 2 comptes »
- **Conséquence** : Un seul compte porte l'étiquette « Voyage ». Vous filtrez dessus, ouvrez Modifier, retirez l'étiquette et enregistrez. Le titre dit « 2 comptes » mais le tableau est vide et les puces de filtre, dont « Tous », ont disparu. On croit avoir perdu ses comptes. Il faut quitter l'écran pour les revoir.
- **Cause racine** : activeTagFilter reste à « Voyage » alors que l'étiquette n'existe plus. L'affichage des puces dépend de allTags, le filtrage non.
- **Remédiation cible** : Calculer le filtre effectif : const filter = activeTagFilter && allTags.includes(activeTagFilter) ? activeTagFilter : null, et n'utiliser que lui pour les lignes, les puces et le total.
- **Tests attendus** : Test AccountsView : filtrer, retirer la dernière étiquette via le formulaire, vérifier que tous les comptes sont affichés. Même test en supprimant le compte étiqueté.
- **Nuance** : Changer d'écran puis revenir remet la liste complète.

---

## 5. Pilier 2 : ingénierie, architecture et tenue à grande échelle

Le découpage est bon dans son principe : calculs purs dans `src/lib`, commandes qui rendent un nouvel état et leur annulation, écrans qui les appellent, stockage à part. Pas de base de données, donc ni requêtes en cascade ni index : le document entier est en mémoire, et c'est le recalcul complet qui coûte.

### Architecture et duplication

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-ARCH-01](#audit-arch-01) | P2 | Moteur de synchronisation éclaté en hooks : les mêmes règles sont recopiées à la main sur chaque chemin et oubliées sur certains | 1.12 |
| [AUDIT-ARCH-02](#audit-arch-02) | P2 | Règles et aides de calcul recopiées : arrondi au centime, plafond des livrets, comptes exclus de l'épargne, libellé d'intérêts, dates | 2.4 |
| [AUDIT-ARCH-03](#audit-arch-03) | P2 | Écrans trop gros, avec des calculs dans l'interface : Accueil, rituel de paie, Pilotage, clôture, Rendement | 2.5 |
| [AUDIT-ARCH-04](#audit-arch-04) | P2 | Trois copies de l'accès à IndexedDB et deux de la conversion en base64 | 2.4 |
| [AUDIT-ARCH-05](#audit-arch-05) | P2 | Dates mises en forme à la main dans 36 fichiers | 2.4 |
| [AUDIT-ARCH-06](#audit-arch-06) | P2 | Adresse du serveur en dur dans le service worker des notifications, oubliée par la procédure de déménagement | 1.14 |
| [AUDIT-ARCH-07](#audit-arch-07) | P2 | L'argent est calculé en nombres à virgule, arrondis après coup, au lieu de centimes entiers | 2.4 |
| [AUDIT-ARCH-08](#audit-arch-08) | P2 | Trente-huit erreurs ignorées sans raison écrite | 2.1 |

<a id="audit-arch-01"></a>

#### AUDIT-ARCH-01 · `[P2 - Craft & Polish Pro]` · Moteur de synchronisation éclaté en hooks : les mêmes règles sont recopiées à la main sur chaque chemin et oubliées sur certains

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (moteur sans React `src/lib/sync/engine.ts` (`adopt`, `showDrive`, `replace`, `exclusive`), gestes assemblés par `syncController.ts` ; les anciens hooks n'existent plus. Protégé par `engine.test.ts` et `src/hooks/portfolio/syncController.test.ts`, dont des suites d'actions au hasard. Le banc a trouvé une vraie perte, corrigée aux quatre endroits où elle existait : la copie restaurée était effacée avant que l'état affiché soit enregistré (`secureShown`)) · **Lot** : 1.12 · **Effort** : grand · **Vérification** : lu dans le code

- **Emplacements** : `src/hooks/portfolio/useDriveSync.ts:156-181`, `src/hooks/portfolio/syncRefs.ts:1`, `src/hooks/portfolio/useDriveLoad.ts:22-45`, `src/hooks/portfolio/useSaveQueue.ts:25-43`, `src/hooks/portfolio/useSyncConflicts.ts:55-85`, `src/hooks/portfolio/useMissingFile.ts:18-33`, `src/hooks/usePortfolioData.ts:29-90`
- **Preuve** : Mesuré : une vingtaine de références modifiables partagées (syncRefs) ; dépendances injectées : 21 (useDriveLoad), 17 (useSaveQueue), 14 (useMissingFile), 13 (useSyncConflicts). 31 lignes du dossier fixent la révision ou la référence Drive, à la main. 11 appels à applyData ; restoreLocalBackup, sans mise de côté, est l'un d'eux. En-têtes : « Code déplacé tel quel ». Les 92 tests du moteur passent tous par React et jsdom (22 s).
- **Conséquence** : Quatre défauts reproduits de cet audit viennent d'un chemin qui a oublié une règle appliquée ailleurs : mise de côté (« Restaurer »), garde de session (écriture en vol), appartenance de la copie hors ligne (fichier vide), « données chargées » (import après un chargement raté). applyAnnouncedSave oublie aussi la date d'enregistrement (useDriveSync.ts:209-212) que checkRemote met à jour (l.253-256).
- **Cause racine** : Le découpage a réparti le code par fichier, pas les responsabilités : l'état réel vit dans des références modifiables, sans point de passage unique pour « Drive est maintenant à cet état » ni pour « remplacer le document affiché ».
- **Remédiation cible** : Extraire un moteur sans React (src/lib/sync/engine) qui possède l'état et reçoit Drive, le stockage et l'horloge en paramètres. Deux points de passage obligatoires : adopter une version de Drive (révision, référence, signature et date ensemble) et remplacer le document (motif, mise de côté obligatoire, annulation). Garde de session dans la file d'écriture. Le hook ne fait plus que s'abonner. À faire après les correctifs ci-dessus, tests actuels gardés comme filet.
- **Tests attendus** : Tests du moteur sans jsdom, dont des suites aléatoires (saisie, envoi lent, coupure, déconnexion, autre appareil) avec un invariant : toute version ayant contenu un mouvement saisi reste sur Drive, dans une copie locale ou de côté.
- **Nuance** : Dette de structure : ses conséquences concrètes sont comptées à part, en AUDIT-DATA-07, AUDIT-DATA-08, AUDIT-DATA-09 et AUDIT-DATA-13. Elle est traitée dans le même lot, en premier, parce qu'elle en est la cause commune.

<a id="audit-arch-02"></a>

#### AUDIT-ARCH-02 · `[P2 - Craft & Polish Pro]` · Règles et aides de calcul recopiées : arrondi au centime, plafond des livrets, comptes exclus de l'épargne, libellé d'intérêts, dates

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (arrondi : `round2`, `roundTo` et `cents.ts`, le lint refuse le reste ; libellés d'intérêts : `labels.ts`, une table commune (accents composés, décomposés, majuscules) ; plafond (`ceilings.ts`, lot 1.7), comptes hors épargne (`isSavingsAccount`, lot 1.8), `median.ts`, `sameRate`, `shiftMonth`, `addDays`, noms de mois, majuscule en tête : une seule fonction chacun ; champs et rendez-vous jamais affichés retirés. Protégé par `labels.test.ts`, `median.test.ts`, `dates.test.ts`, `lintRules.test.ts`) · **Lot** : 2.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/finance/interest.ts:387`, `src/lib/finance/payPlan.ts:38`, `src/lib/finance/subscriptions.ts:137`, `src/lib/statementFiles/common.ts:96`, `src/lib/motivation.ts:124`, `src/lib/pilotView.ts:68`, `src/lib/planning.ts:247`, `src/components/AccountUpdate.tsx:153`, `src/components/AccountForm.tsx:106`, `src/components/year/YearClosingSheet.tsx:266`, `src/lib/finance/interest.ts:360`, `src/lib/statementImport.ts:224`, `src/lib/commands/movements.ts:31`, `src/lib/commands/pay.ts:113`, `src/lib/commands/rates.ts:21`, `src/lib/commands/yearClosing.ts:18`, `src/lib/salaryPower.ts:29`, `src/lib/withholding.ts:35`, `src/lib/alerts.ts:66-72`, `src/lib/homeAlerts.ts:35-41`, `src/lib/askSnapshot.ts:47-53`, `src/lib/glossary.ts:107`, `src/lib/finance/placement.ts:141-145`, `src/lib/finance/placement.ts:226-231`, `src/lib/motivation.ts:300-308`, `src/lib/motivation.ts:77`, `src/lib/finance/savings.ts:9`, `src/lib/motivation.ts:402`, `src/lib/motivation.ts:419-420`, `src/lib/motivation.ts:474`, `src/lib/pilotView.ts:68-79`, `src/lib/finance/savings.ts`, `src/lib/homeSeries.ts:15`, `src/lib/payCalendar.ts:62`, `src/lib/askSnapshot.ts:47`, `src/lib/homeAlerts.ts:37`, `src/lib/planning.ts:144`, `src/lib/monthSummary.ts:17`, `src/lib/yearReview.ts:63`, `src/lib/lep.ts:85`, `src/lib/fiscalClock.ts:114`, `src/lib/agenda.ts:206`, `src/lib/agenda.ts:26`
- **Preuve** : Une vingtaine de `Math.round(x * 100) / 100` hors de money.ts, alors que son en-tête dit « Un seul endroit plutôt qu'une vingtaine de copies ». Mesure : 1,005 -> round2 1,01 / Math.round 1,00 ; 8,575 -> 8,58 / 8,57. Deux isInterestLabel aux règles différentes : « Intérêts 2026 » écrit en accents décomposés -> false dans finance, true dans statementImport. negativeAfter, sameRate et medianOf existent en double, l'expression de date AAAA-MM-JJ dans une dizaine de fichiers.
- **Conséquence** : Un abonnement annuel de 102,90 € fait 8,575 € par mois : 8,57 € avec l'arrondi recopié, 8,58 € avec celui de l'app. Et le même libellé d'intérêts collé depuis un relevé peut être mis hors épargne à l'import, puis compté comme un dépôt d'épargne dans l'ajout rapide.
- **Cause racine** : Aucune règle automatique n'empêche de réécrire ces aides ; les fichiers extraits au fil des lots ont gardé leur copie.
- **Remédiation cible** : Remplacer par round2 partout où il s'agit d'euros. Garder une seule isInterestLabel (celle qui normalise les accents), une seule negativeAfter, sameRate et medianOf, et isISODay pour toutes les dates enregistrées. Ajouter une règle ESLint (no-restricted-syntax) contre `Math.round(… * 100) / 100` hors de money.ts.
- **Tests attendus** : Cas des demi-centimes dans subscriptions et payPlan ; table de libellés d'intérêts partagée (accents composés, décomposés, majuscules) ; la règle ESLint sert de test permanent.
- **Nuance** : Effet réel très faible aujourd'hui (1,005 € arrondi à 1,01 ou à 1,00). Deux copies d'arrondi s'ajoutent à la liste : usePayReceivedForm.ts:164 et AssistantPilot.tsx:383.
- **Constats réunis ici** :
  - *Plafond des livrets, comptes exclus de l'épargne et arrondi au centime recopiés dans plusieurs modules* — Sept versions de « plafond d'un compte ». Celle des jalons ignore le plafond légal ; mesure, Livret A à 22 950 € sans plafond saisi : « aucun jalon Un livret au plafond | plafond légal 22950 ». SAVINGS_EXCLUDED est la copie exacte de NOT_SAVINGS. money.ts:2 annonce « un seul endroit » pour l'arrondi, encore recopié dans une dizaine de lignes.<br>
    Remédiation : Exporter ceilingOf(compte, paramètres) et la liste des comptes hors épargne depuis finance, remplacer les copies, et utiliser round2 partout. Règle ESLint interdisant `Math.round(… * 100) / 100` hors de money.ts.
  - *Règles recopiées à plusieurs endroits, et champs calculés que personne n'affiche* — Comptes hors épargne : NOT_SAVINGS et SAVINGS_EXCLUDED (même liste). shiftMonth : deux fonctions exportées identiques. Plafond par défaut : trois copies à côté de defaultCeiling. « 1er + mois » : deux copies à côté de frenchDay. Date AAAA-MM-JJ refaite à la main : deux copies à côté de formatISODay.<br>
    subscriptionsYearly et worst : aucun usage hors agenda.ts et ses tests. AgendaKind 'statement' et 'donations' : jamais produits.<br>
    Remédiation : Garder une seule version de chaque règle (comptes hors épargne exportés par finance/savings, shiftMonth et l'ajout de jours dans dates.ts, defaultCeiling, frenchDay, formatISODay). Supprimer subscriptionsYearly, worst et les deux catégories d'agenda inutilisées.

<a id="audit-arch-03"></a>

#### AUDIT-ARCH-03 · `[P2 - Craft & Polish Pro]` · Écrans trop gros, avec des calculs dans l'interface : Accueil, rituel de paie, Pilotage, clôture, Rendement

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (douze fichiers de 652 à 1 156 lignes ramenés sous 230 ; un modèle par écran, sans affichage : `useHomeModel`, `payDraft*.ts`, `pilotModel`, `closingSave` et `closingSteps`, `interestModel`, `taxModel` et leurs voisins, `accountDraft`. Les actions de l'app sont rangées par domaine (`src/app/actions`), l'aiguillage par route (`src/app/routes`) ; `usePortfolioData` ne rend plus le document en double. Une seule date conseillée pour la restitution, un seul calcul de la mutuelle et des titres-restaurant, des sommes en centimes entiers. Le rituel de paie garde des états séparés, rangés en quatre petits hooks, plutôt qu'un `useReducer` : chaque étape ne reçoit que ce qu'elle lit, sans réécrire la saisie. Protégé par `useHomeModel.test.tsx`, `homeActions.test.ts`, `payDraft*.test.ts`, `pilotModel.test.ts`, `closing*.test.ts`, `statementFill.test.ts`, `yieldModels.test.ts`, `accountDraft.test.ts`, `cloudBackupText.test.ts`, `panelTexts.test.ts`, et par la limite de 300 lignes du lint) · **Lot** : 2.5 · **Effort** : grand · **Vérification** : reproduit

- **Emplacements** : `src/components/Dashboard.tsx:67`, `src/components/Dashboard.tsx:180`, `src/components/Dashboard.tsx:331`, `src/app/ScreenRouter.tsx:220`, `src/components/Yield.tsx:80`, `src/hooks/usePortfolioData.ts:29-90`, `src/app/ScreenRouter.tsx:220-268`, `src/app/ScreenRouter.tsx:343`, `src/app/useAccountActions.ts:41-475`, `src/components/pilot/usePayReceivedForm.ts:259`, `src/components/pilot/usePayReceivedForm.ts:264`, `src/components/pilot/usePayReceivedForm.ts:300`, `src/components/pilot/usePayReceivedForm.ts:350`, `src/components/pilot/usePayReceivedForm.ts:369`, `src/components/pilot/PayReceivedSheet.tsx:1`, `src/components/AppLockScreen.tsx:1`, `src/components/AssistantPilot.tsx:124`, `src/components/AssistantPilot.tsx:228`, `src/components/AssistantPilot.tsx:239`, `src/components/year/YearClosingSheet.tsx:1`, `src/components/SettingsPanels.tsx:1`, `src/components/AccountForm.tsx:154`
- **Preuve** : Dashboard calcule disponibilité, alertes, jalons, bons mois, routine, bilan de paie et impôt de fin d'année, puis traduit une trentaine d'actions dans un switch (:331-372). La règle de date de restitution est écrite deux fois (:265-267 et :306-308). Yield fait de même en 509 lignes.
- **Conséquence** : Ajouter une tâche à l'Accueil oblige à toucher cinq endroits : le calcul, l'objet « can », le switch, les propriétés de Dashboard et ScreenRouter. Changer la date conseillée de restitution demande de penser aux deux copies. C'est aussi ce qui rend l'animation du grand chiffre si coûteuse.
- **Cause racine** : L'écran sert à la fois de moteur de calcul, d'aiguilleur d'actions et de mise en page.
- **Remédiation cible** : Un hook useHomeModel(doc, derived) qui rend un objet prêt à afficher (chiffres, blocs, tâches) et une fonction runHomeAction séparée. Dashboard ne garde que la mise en page. Même découpage pour Yield (useYieldModel).
- **Tests attendus** : Tests du hook sans affichage : paie attendue, mode solo, aucun compte, fin d'année. Test unique de la date de restitution.
- **Nuance** : Comptes exacts : 60 propriétés pour Dashboard, 25 actions dans son aiguillage, 93 valeurs rendues par le hook du rituel de paie. Les calculs eux-mêmes sont pour l'essentiel dans src/lib et testés : c'est leur assemblage qui est dans l'écran.
- **Constats réunis ici** :
  - *Façade, aiguillage et actions trop larges : champs exposés deux fois, environ 45 propriétés pour l'Accueil, 477 lignes d'actions* — usePortfolioData expose `doc` et 16 champs du même document à plat ; le statut existe en objet et en champs. ScreenRouter : 354 lignes. useAccountActions : un seul useMemo de plus de 400 lignes couvrant mouvements, paies, restitution, taux, clôture, relevés, jalons, fiscalité et export. `data.setAccounts` brut est passé à l'Accueil et à « Mes comptes » (l.224 et 343), hors des commandes de src/lib/commands.<br>
    Remédiation : Garder `doc` seul et supprimer les champs à plat. Découper useAccountActions par domaine (mouvements, paie, année, réglages) autour du même `commit`. Donner à l'Accueil des groupes d'objets (données, actions, paie). Remplacer onUpdateAccounts par une commande de taux.
  - *Rituel de paie : 931 lignes sur deux fichiers, un hook qui rend environ 80 valeurs et des calculs d'argent dans l'interface* — PayReceivedSheet.tsx 548 lignes, usePayReceivedForm.ts 383 lignes. Le hook calcule leisureLive, sentLines, placed, payShare, fromCurrent et monthly dans submit. Son objet de retour n'a pas de type propre et mélange les trois étapes. AppLockScreen.tsx : 435 lignes pour quatre écrans.<br>
    Remédiation : Extraire dans src/lib/payDraft.ts des fonctions pures : payDraftTotals(lignes, montants, disponible), buildRecordPayInput(brouillon), paySummary(…). Remplacer les useState par un useReducer dont l'état est un seul objet typé. Une étape = un composant qui reçoit seulement ce qu'il utilise. Même découpage par écran pour AppLockScreen.
  - *Écrans trop gros, avec des calculs métier dans le composant* — AssistantPilot 623 lignes et une vingtaine de props ; YearClosingSheet 519 ; SettingsPanels 484 (cinq panneaux) ; AccountForm 372. Dans AssistantPilot : reconstitution des montants d'une fiche (display), occupation des livrets et mois avant remplissage (bookletStats), plafond de secours écrit en dur : defaults[type] || 10000.<br>
    Remédiation : Sortir vers src/lib : répartition d'un compte, revenus affichés, occupation des livrets, conversion net/brut. Découper AssistantPilot en cinq groupes (un fichier chacun), SettingsPanels en un fichier par panneau. Remplacer 10 000 par un plafond absent, traité comme tel.

<a id="audit-arch-04"></a>

#### AUDIT-ARCH-04 · `[P2 - Craft & Polish Pro]` · Trois copies de l'accès à IndexedDB et deux de la conversion en base64

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les trois clés de l'appareil passent par `createKeyStore` (`src/lib/keyStore.ts`) : nouvel essai, puis « illisible », jamais « absente ». Défaut trouvé au passage : une base bloquée affichait la sauvegarde de secours « désactivée » ; le panneau le dit maintenant et propose « Réessayer ». Base64 et lecture de fichier : `base64.ts`, `readFile.ts`, serveur compris. Protégé par `keyStore.test.ts`, `base64.test.ts`, `cloudBackup.device.test.ts`, `CloudBackupPanel.test.tsx`) · **Lot** : 2.4 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/services/backendService.ts:64`, `src/services/backendService.ts:74`, `src/services/cloudBackup.ts:105`, `src/services/localVault.ts:26`, `src/services/localVault.ts:34`, `src/services/statementReader.ts:33`, `src/services/geminiService.ts:36`, `src/lib/cloudBackupCrypto.ts:51`
- **Preuve** : openDb est identique dans cloudBackup.ts:105-110 et localVault.ts:34-39, et réécrit dans keyDb (backendService.ts:74-89). toBase64 (statementReader.ts:33-38) est la copie exacte de fileToBase64 (geminiService.ts:36-41). L'encodage base64url existe dans backendService.ts:64 et cloudBackupCrypto.ts:51.
- **Conséquence** : Seule la clé de l'appareil réessaie une lecture ratée et distingue « illisible » de « absente » (backendService.ts:109-114), parce que la confondre faisait perdre la session. Pour appliquer la même protection à la clé de la copie locale et à celle de la sauvegarde de secours, il faut aujourd'hui réécrire deux autres versions, avec le risque d'en oublier une.
- **Cause racine** : Chaque service de stockage de clé a été écrit à part, sans module commun.
- **Remédiation cible** : Un module src/lib/keyStore.ts (ouvrir, lire avec nouvel essai, écrire, effacer, erreur « illisible ») utilisé par les trois services. Garder une seule fileToBase64 et une seule b64urlEncode, dans un petit module sans dépendance pour ne pas alourdir le démarrage.
- **Tests attendus** : keyStore : base bloquée puis rétablie, lecture ratée distincte de clé absente. Les tests actuels des trois services doivent passer sans changement.
- **Nuance** : Dette sans défaut démontré aujourd'hui. L'encodage de localVault.ts:26 est du base64 simple : il reste distinct de la variante base64url, le format « enc1: » en dépend.

<a id="audit-arch-05"></a>

#### AUDIT-ARCH-05 · `[P2 - Craft & Polish Pro]` · Dates mises en forme à la main dans 36 fichiers

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (douze écritures dans `src/lib/format.ts`, « 1er » compris, et une date illisible s'écrit « date inconnue » ; `toLocale…String` et `Intl.…Format` refusés ailleurs par le lint. Protégé par `format.test.ts`, `lintRules.test.ts`) · **Lot** : 2.4 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountForm.tsx:49`, `src/components/AccountMovementList.tsx:18`, `src/components/Payslips.tsx:75`, `src/components/SettingsPanels.tsx:35`, `src/components/SettingsPanels.tsx:134`, `src/components/Subscriptions.tsx:44`, `src/components/WhatsNew.tsx:32`, `src/components/accounts/AccountDetails.tsx:15`, `src/components/agenda/CalendarSheet.tsx:12`, `src/components/motivation/text.ts:16`, `src/components/year/YearInReviewSheet.tsx:47`
- **Preuve** : grep toLocaleDateString, DateTimeFormat ou split('-').reverse() : 48 occurrences dans 36 fichiers de src/components et src/app, malgré frenchDay et formatMonth dans src/lib/format.ts.
- **Conséquence** : Une même échéance se lit « 01/01/2027 », « 1er janvier 2027 », « 1 janvier 2027 » (dayLabel des Paramètres, sans « er ») ou « 1 janv. 2027 » selon l'écran.
- **Cause racine** : Pas de jeu de formats de date partagé et imposé.
- **Remédiation cible** : Quatre fonctions dans lib/format (jour court, jour long avec « 1er », mois, mois court) et une règle de lint interdisant toLocaleDateString ailleurs.
- **Tests attendus** : Tests des quatre formats au 1er du mois et au changement d'année.

<a id="audit-arch-06"></a>

#### AUDIT-ARCH-06 · `[P2 - Craft & Polish Pro]` · Adresse du serveur en dur dans le service worker des notifications, oubliée par la procédure de déménagement

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (l'adresse vient de `API_URL` (`worker/wrangler.toml`) dans la notification chiffrée ; `pushSw.test.ts` vérifie qu'aucune adresse n'est écrite dans `push-sw.js` et que celle du Worker est celle de l'app) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `public/push-sw.js:7`, `src/services/pushSw.test.ts:57`, `MAINTENANCE.md:139`, `.env.production:2`
- **Preuve** : `const SNOOZE_URL = 'https://api.pecule-app.com/push/snooze';`. Le reste de l'app lit VITE_BACKEND_URL. MAINTENANCE.md:139 : si l'API change d'adresse, « mettre à jour les deux (console Google, .env.production) ». Le test vérifie l'adresse écrite en dur, pas son accord avec .env.production.
- **Conséquence** : L'API change d'adresse et la procédure est suivie à la lettre. Tout marche, sauf « Me le rappeler demain » : la notification disparaît, l'appel part vers l'ancienne adresse et le rappel ne revient pas. Idem pour qui déploie sa propre copie : ses utilisateurs appellent le serveur du propriétaire.
- **Cause racine** : Les fichiers de public/ ne passent pas par Vite et ne reçoivent pas les variables d'environnement.
- **Remédiation cible** : Envoyer l'adresse de report dans la notification (le serveur connaît la sienne), ou remplacer la valeur au build. À défaut, l'ajouter à MAINTENANCE.md:139.
- **Tests attendus** : pushSw.test.ts : l'adresse doit commencer par la valeur de VITE_BACKEND_URL lue dans .env.production.
- **Nuance** : Ne se produit que si l'API change d'adresse ; tant que le domaine est gardé, rien ne casse.

<a id="audit-arch-07"></a>

#### AUDIT-ARCH-07 · `[P2 - Craft & Polish Pro]` · L'argent est calculé en nombres à virgule, arrondis après coup, au lieu de centimes entiers

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (commandes, répartitions, prêt et contrôle des comptes calculent en `Cents`, un type que le compilateur ne confond pas avec des euros ; intérêts et projections restent en nombres réels, arrondis au résultat. Le fichier Drive garde ses euros. Défaut trouvé au passage : cinq centimes partagés en dix parts donnaient une part négative ; `shareOut` coupe au centime inférieur, puis distribue les centimes restants un par un. Protégé par `cents.test.ts` (un million d'additions, répartitions aléatoires), le banc `invariants.test.ts` et les anciens fichiers d'exemple, inchangés) · **Lot** : 2.4 · **Effort** : grand · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/money.ts:14`, `src/lib/accountOps.ts:66`, `src/lib/payDistribution.ts:121`, `src/lib/motivation.ts:124`, `src/lib/planning.ts:247`
- **Preuve** : `round2` est appelée 159 fois hors tests, et l'arrondi est réécrit à la main dans au moins neuf autres endroits (AUDIT-ARCH-02). La répartition de la paie travaille déjà en centimes entiers. Les bancs de l'audit n'ont trouvé aucun écart d'un centime sur 120 000 opérations et 20 000 répartitions : la méthode actuelle est juste aux montants testés.
- **Conséquence** : Chaque nouvelle règle doit penser à arrondir au bon moment. Un oubli ne se voit pas tout de suite : il laisse un solde à 1 234,560000000001 €, puis une comparaison qui échoue ou un « -0 € » à l'écran (AUDIT-UI-06).
- **Cause racine** : Le fichier de données stocke des euros à deux décimales, et les calculs ont gardé cette unité.
- **Remédiation cible** : Créer `src/lib/cents.ts` : un type `Cents` distinct de `number`, `toCents`, `fromCents`, addition, part en pourcentage avec centime résiduel explicite. Convertir à l'entrée et à la sortie des commandes. Commencer par `accountOps`, les commandes et les répartitions ; les intérêts et les projections restent en nombres réels et n'arrondissent qu'au résultat, à un seul endroit. Le format du fichier Drive ne change pas.
- **Tests attendus** : Bancs existants relancés sans aucun écart ; addition d'un million de montants aléatoires égale au centime ; règle de lint interdisant `* 100) / 100` hors de `cents.ts` et `money.ts`.

<a id="audit-arch-08"></a>

#### AUDIT-ARCH-08 · `[P2 - Craft & Polish Pro]` · Trente-huit erreurs ignorées sans raison écrite

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (152 erreurs ignorées passent par `ignore('raison', repli)` (`src/lib/ignore.ts`) ; le lint refuse un `catch` vide ou à valeur fixe, une liste vidée par une panne et une raison absente, dans l'app, le serveur et les en-têtes. Une panne de plus trouvée au passage : l'état des notifications illisible s'affichait « Non disponibles sur cet appareil ». En développement, une erreur ignorée s'écrit dans la console ; elle n'entre pas dans le journal des erreurs, qui ne doit montrer que de vraies pannes. Protégé par `src/lintRules.test.ts`, `src/lib/ignore.test.ts` et `NotificationSettings.test.tsx`) · **Lot** : 2.1 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `eslint.config.js:49`, `src/components/SettingsPanels.tsx:65`, `src/components/SettingsPanels.tsx:175`, `src/components/SettingsPanels.tsx:410`, `src/components/SettingsPanels.tsx:442`, `src/components/sync/SetAsideVersionsPanel.tsx:23`, `src/app/useBackgroundTasks.ts:38`
- **Preuve** : Recherche de `catch {}` et de `.catch(() => undefined | null | false | setX([]))` hors tests : 38 lignes sans commentaire. La plupart sont légitimes (nettoyage, cache). Quatre ne le sont pas et ont produit AUDIT-BUG-04, AUDIT-DATA-16 et AUDIT-UX-16 : une panne y devient une liste vide. `no-empty` est réglé avec `allowEmptyCatch: true`.
- **Conséquence** : Quelqu'un ajoute un appel réseau sur le même modèle : la panne s'affiche comme « rien à montrer », et aucun contrôle ne le remarque.
- **Cause racine** : Aucune règle ne distingue une erreur ignorée volontairement d'une erreur oubliée.
- **Remédiation cible** : Une petite aide `ignore(raison)` dans src/lib, qui note l'erreur dans le journal local en mode développement. Règle ESLint : tout `catch` vide ou `.catch` à valeur fixe doit passer par elle. Une liste qui échoue rend un état « erreur », jamais une liste vide.
- **Tests attendus** : La règle échoue sur un `.catch(() => undefined)` ajouté à la main ; les trois listes de réglages ont un test « la lecture échoue ».

### Rigueur du typage

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-TYPE-01](#audit-type-01) | P2 | Options strictes de TypeScript absentes, avec le nombre d'erreurs de chacune | 2.1 |
| [AUDIT-TYPE-02](#audit-type-02) | P2 | Les tests du serveur et des en-têtes ne sont jamais vérifiés par TypeScript : 18 erreurs cachées | 1.3 |
| [AUDIT-TYPE-03](#audit-type-03) | P3 | `any` autorisé dans les tests : 46 lignes dans une douzaine de fichiers | 2.1 |

<a id="audit-type-01"></a>

#### AUDIT-TYPE-01 · `[P2 - Craft & Polish Pro]` · Options strictes de TypeScript absentes, avec le nombre d'erreurs de chacune

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`noImplicitReturns` partout, `noUncheckedIndexedAccess` hors tests (`tsconfig.strict.json`, `worker/`, `edge/`) : 482 accès par indice traités, sans `!` ; une présence garantie se dit avec `must(valeur, 'attendu')`. Aucun vrai défaut derrière ces accès. Les trois autres options restent coupées : elles demandent des centaines de retouches sans attraper d'erreur connue. Protégé par `npm run typecheck` et `src/lintRules.test.ts`, qui prouve chaque option sur un exemple fautif) · **Lot** : 2.1 · **Effort** : grand · **Vérification** : reproduit

- **Emplacements** : `tsconfig.json:13`, `src/hooks/portfolio/localCopies.ts:145`, `src/components/AccountUpdate.tsx:1`, `src/components/Simulator.tsx:1`, `src/lib/payCalendar.ts:1`
- **Preuve** : Mesuré une option à la fois. noUncheckedIndexedAccess : 1 178 erreurs, dont 361 hors tests dans 91 fichiers (AccountUpdate 26, Simulator 19, History 14) ; serveur 88. exactOptionalPropertyTypes : 445, dont 324 hors tests. noPropertyAccessFromIndexSignature : 420, dont 314 dans 18 fichiers. verbatimModuleSyntax : 272. noImplicitReturns : 2 (localCopies.ts:145 et un test). Autour : 136 « ! » et 253 « as » dans l'app.
- **Conséquence** : Une liste vide et un accès « premier élément » compilent sans avertissement. Le montant lu vaut « indéfini » et l'écran affiche NaN € au lieu d'être refusé à la compilation. Je n'ai pas trouvé de cas réel : c'est un filet manquant, pas un montant faux constaté.
- **Cause racine** : La configuration s'arrête à `strict`, qui ne couvre pas les accès par indice.
- **Remédiation cible** : 1) noImplicitReturns tout de suite (2 corrections). 2) noUncheckedIndexedAccess d'abord sur src/lib et worker/src par un tsconfig dédié, puis les écrans. 3) exactOptionalPropertyTypes ensuite, utile pour distinguer « absent » de « vide » dans le fichier Drive. noPropertyAccessFromIndexSignature : non recommandé.
- **Tests attendus** : Le typecheck en CI ; aucun test nouveau, sauf pour chaque vrai défaut trouvé en chemin.
- **Nuance** : Aucun cas réel d'erreur trouvé : c'est une protection de fond. Remonté de P3 à P2 parce que le cahier des charges de la v1.0 demande un typage strict. noImplicitReturns (deux corrections) se fait tout de suite ; noUncheckedIndexedAccess est le gros morceau (361 erreurs hors tests).

<a id="audit-type-02"></a>

#### AUDIT-TYPE-02 · `[P2 - Craft & Polish Pro]` · Les tests du serveur et des en-têtes ne sont jamais vérifiés par TypeScript : 18 erreurs cachées

**Statut** : `[RÉSOLU]` le 27 décembre 2026 (`worker/tsconfig.test.json` et `edge/tsconfig.test.json` ajoutés à `npm run typecheck`, options strictes alignées sur l'app, abonnement fictif complété et aide `exportJwk` sans conversion forcée ; protégé par `npm run typecheck` en CI) · **Lot** : 1.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `tsconfig.json:19`, `worker/tsconfig.json:8`, `worker/test/reminders.test.ts:237`, `worker/test/cronLog.test.ts:150`, `edge/test/csp.test.ts:4`
- **Preuve** : `npx tsc --listFilesOnly` : aucun fichier de worker/test, ni depuis la racine ni avec `-p worker`. Avec un tsconfig temporaire qui les inclut : worker 13 erreurs, edge 5. Exemple : reminders.test.ts:237, « Property 'debitAccount' is missing » dans un abonnement fictif. worker/tsconfig.json n'a pas non plus noUnusedLocals, noUnusedParameters ni noFallthroughCasesInSwitch, présents dans l'app.
- **Conséquence** : Un champ devient obligatoire dans le format des abonnements. Le code du serveur est corrigé, mais les données fictives des tests gardent l'ancienne forme : les rappels restent verts sur un objet que l'app n'envoie plus.
- **Cause racine** : tsconfig.json exclut worker et edge, et leurs propres configurations n'incluent que src. L'app, elle, vérifie ses tests.
- **Remédiation cible** : Ajouter worker/tsconfig.test.json et edge/tsconfig.test.json (src + test, types node), les appeler dans `npm run typecheck`, corriger les 18 erreurs (surtout JsonWebKey et types node). Aligner les options du serveur sur celles de l'app : 0 erreur à corriger.
- **Tests attendus** : Le typecheck en CI suffit.
- **Nuance** : Presque toutes les erreurs viennent des types de la plateforme (JsonWebKey, node:fs, import.meta.url). Une seule montre une donnée fictive périmée. Aucun défaut réel n'est caché aujourd'hui.

<a id="audit-type-03"></a>

#### AUDIT-TYPE-03 · `[P3 - Évolution Produit]` · `any` autorisé dans les tests : 46 lignes dans une douzaine de fichiers

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`any` refusé par le lint dans tous les fichiers ; fabriques typées dans `src/test/factories.ts`. Protégé par `src/lintRules.test.ts`) · **Lot** : 2.1 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `eslint.config.js:98`, `src/lib/planning.test.ts:7`, `src/lib/projection.test.ts:221`, `src/lib/schema.test.ts:14`, `src/lib/fiscalWatch.test.ts:6`
- **Preuve** : Recherche de `any` : une seule occurrence dans le code de l'app (src/components/ErrorBoundary.tsx:131, justifiée par le type de React.lazy) et 46 lignes dans les tests, où la règle est coupée. Les écrans et hooks testés passent aussi par `as unknown as`.
- **Conséquence** : Un champ change de nom dans `types.ts`. Les tests qui construisent leurs comptes avec `as any` continuent de passer avec l'ancien nom et vérifient une situation qui n'existe plus.
- **Cause racine** : Pas de fabrique commune de données de test : chacun écrit un objet partiel et le force.
- **Remédiation cible** : Un fichier `src/test/factories.ts` : `makeAccount`, `makeMovement`, `makePayRecord`, `makeDoc`, complets et typés. Remplacer les `as any`, puis remettre la règle en erreur dans les tests.
- **Tests attendus** : Lint sans avertissement avec la règle active partout.

### Performance

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-PERF-01](#audit-perf-01) | P2 | L'écran se fige à chaque ajout, dès quelques milliers de mouvements, et l'ouverture triple à 25 000 | 2.7 |
| [AUDIT-PERF-02](#audit-perf-02) | P2 | Accueil : quand le grand chiffre monte, tout l'écran est redessiné à chaque image | 2.7 |
| [AUDIT-PERF-03](#audit-perf-03) | P2 | Temps de calcul de la tâche quotidienne : la documentation le dit sous la limite gratuite, personne ne l'a mesuré | 2.7 |

<a id="audit-perf-01"></a>

#### AUDIT-PERF-01 · `[P2 - Craft & Polish Pro]` · L'écran se fige à chaque ajout, dès quelques milliers de mouvements, et l'ouverture triple à 25 000

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (mouvements rangés par date une fois par liste (`src/lib/movementIndex.ts`), chaque mouvement écrit une seule fois pour les comparaisons (`writeOnce`), rendement mémorisé par compte, `migrate()` sans copie d'un mouvement sain, comparaison à Drive hors de l'affichage, fichier envoyé sans retraits et en bloc binaire, recherche qui suit la frappe sans la retenir, feuilles rares chargées à la demande. Mesuré au navigateur, processeur ralenti quatre fois, meilleur tour de cinq, ancienne version puis nouvelle, sur le même ordinateur. Avec 2 500 mouvements : ouverture 5,4 s puis 2,7 s ; plus long blocage après un ajout 314 ms puis 146 ms ; retour à l'Accueil 309 ms puis 216 ms ; une lettre cherchée 72 ms puis 65 ms. Avec 25 000 : ouverture 11,5 s puis 6,4 s ; ajout 1 841 ms puis 429 ms ; retour à l'Accueil 1 270 ms puis 378 ms ; liste des mouvements 525 ms puis 235 ms ; une lettre cherchée 123 ms puis 72 ms. Pendant l'ouverture elle-même, un blocage d'environ une seconde demeure à 25 000 (2,2 s avant), écran d'attente affiché. Fichier principal 315 ko puis 286 ko, démarrage 748 ko puis 652 ko. Pas de worker de calcul : écrire le document pour le lui passer coûterait autant que le travail à lui confier. Tests : `npm run bench` dans la CI, `scripts/bench.test.ts`, `src/lib/movementIndex.test.ts`, `src/app/SyncStatus.test.tsx` ; mesure à l'écran à la demande dans `e2e/mesures`) · **Lot** : 2.7 · **Effort** : grand · **Vérification** : reproduit

- **Emplacements** : `src/app/useDerivedData.ts:1`, `src/hooks/portfolio/useSaveQueue.ts:265`, `src/lib/homeSeries.ts:1`, `src/components/Journal.tsx:1`, `src/lib/schema.ts:375`
- **Preuve** : Mesure sur la version de production, faux Drive, processeur ralenti quatre fois, ordinateur partagé (ordre de grandeur). Ouverture : 6,0 s avec 25 mouvements, 9,4 s avec 2 500, 20,3 s avec 25 000. Plus long blocage de l'écran lors d'un ajout : 0,43 s, 1,53 s, 2,36 s. Au retour à l'Accueil : 0,89 s, 1,43 s, 2,22 s. Pendant une recherche : 0,10 s, 0,09 s, 0,24 s. La liste des mouvements est déjà affichée par morceaux (environ 3 220 éléments dans la page).
- **Conséquence** : Huit ans d'usage normal donnent un à deux milliers de mouvements : dans ces conditions ralenties, noter un dépôt fige déjà l'écran environ une seconde et demie. À 25 000, cible du test de charge, c'est plus de deux secondes, et vingt secondes à l'ouverture.
- **Cause racine** : Le document est un seul bloc : chaque ajout le relit, le recalcule et le met en forme en entier. Les calculs dérivés parcourent tous les mouvements plusieurs fois, sans index par mois ni par compte.
- **Remédiation cible** : Mesurer d'abord, corriger ensuite, du plus coûteux au moins coûteux : un index des mouvements par compte et par mois, partagé par les calculs ; mémoriser par compte non modifié (les références sont déjà stables) ; mise en forme et chiffrement dans un worker ; `migrate()` sans copie inutile ; recherche sur un index préparé, avec une courte attente entre deux frappes.
- **Tests attendus** : Budget de temps dans la CI sur un document de 25 000 mouvements : chargement et migration, ajout, retour à l'Accueil, recherche. Voir la phase 5 pour les seuils.

<a id="audit-perf-02"></a>

#### AUDIT-PERF-02 · `[P2 - Craft & Polish Pro]` · Accueil : quand le grand chiffre monte, tout l'écran est redessiné à chaque image

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`CountUpAmount` (`src/components/dashboard/HomeHero.tsx`) contient l'animation et n'affiche que le montant. Test : `src/components/Dashboard.test.tsx`, une hausse ne redessine l'Accueil qu'une fois) · **Lot** : 2.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Dashboard.tsx:188`, `src/components/Dashboard.tsx:285`, `src/hooks/useCountUp.ts:18`
- **Preuve** : Mesureb-prod (React en mode production, 6 comptes, 900 mouvements, sur ce PC, DOM simulé) :<br>
  +700 € (le chiffre monte) : 30 images, processeur 1297 ms<br>
  −700 € (sans animation) : 0 image, processeur 94 ms<br>
  2e passage : 1109 ms contre 78 ms
- **Conséquence** : Après chaque paie notée ou versement ajouté, l'Accueil compte de l'ancien total au nouveau pendant une seconde. Cette seconde occupe le processeur en continu, sur un PC : environ 30 images au lieu de 60. L'animation prévue pour récompenser risque donc de saccader sur le téléphone, moins rapide.
- **Cause racine** : useCountUp est appelé dans Dashboard. Chaque image change l'état de l'écran entier, ce qui relance buildHomeTodos et une dizaine de recherches non mémorisées, plus toutes les cartes. Le commentaire « l'écran n'est redessiné que si ses données ou ses choix changent » n'est plus vrai.
- **Remédiation cible** : Créer un petit composant CountUpAmount qui contient useCountUp et n'affiche que le montant. Mémoriser homeTodos (useMemo sur ses entrées et la date du jour) et isoler les cartes avec memo.
- **Tests attendus** : Test avec Profiler : une hausse de 700 € ne redessine Dashboard qu'une fois ou deux. Créer Dashboard.test.
- **Nuance** : Mesuré sur ordinateur avec un navigateur simulé, pas sur le téléphone : l'ordre de grandeur est valable, la saccade réelle n'est pas mesurée. Cela dure une seconde, après une hausse d'au moins 1 €.

<a id="audit-perf-03"></a>

#### AUDIT-PERF-03 · `[P2 - Craft & Polish Pro]` · Temps de calcul de la tâche quotidienne : la documentation le dit sous la limite gratuite, personne ne l'a mesuré

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (temps lu chez Cloudflare sur 30 jours : médiane 29 ms, maximum 64 ms, 22 passages, aucun arrêté ; la limite de 10 ms est donc dépassée, et tolérée parce que la tâche est rare. Le calcul à froid est réparti entre des dizaines de petites fonctions : l'alléger ne ramènerait pas sous 10 ms. Un second passage, une heure après, refait donc les rappels le jour même quand le premier n'a pas abouti, et ne fait rien sinon ; protégé par « second passage du matin », `worker/test/tokenAndReminders.test.ts`. Chiffres dans MAINTENANCE.md § 6, dérive surveillée par `npm run bench`) · **Lot** : 2.7 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `MAINTENANCE.md:232`, `worker/README.md:261`, `worker/src/handlers/cron.ts:113`, `worker/src/google.ts:135`, `worker/src/reminders.ts:123`
- **Preuve** : MAINTENANCE.md:232 : « CPU | 10 ms par requête (cron compris) | en dessous ». Mesure :<br>
  passage 1 : migrate 5.6 ms, rappels 32.8 ms<br>
  passage 2 : 0.9 + 13.4 ms ; passage 4 : 0.5 + 10.2 ms<br>
  Trois autres lancements à froid : 36.9, 21.5 et 27.3 ms (médiane une fois chaud : 7 à 8 ms).
- **Conséquence** : La tâche tourne une fois par jour, donc presque toujours à froid. Avec un fichier de seulement 7 Ko, le premier calcul prend ici 21 à 38 ms, avant même le chiffrement des notifications. Si Cloudflare arrête la tâche, les rappels du jour ne partent pas et health:cron n'est pas écrit : l'alerte vient le lendemain (« dernier passage il y a N h »). Aucun dépassement n'a été constaté en production, que je n'ai pas interrogée : c'est l'affirmation de la documentation qui n'est appuyée par aucune mesure.
- **Cause racine** : Aucune mesure du temps de calcul ni dans les tests ni dans la documentation, alors que le fichier grossit avec les années.
- **Remédiation cible** : Relever une fois la mesure « CPU time » du Worker dans Cloudflare (cron de 7 h UTC) et noter le chiffre et sa date dans MAINTENANCE.md § 7. S'il dépasse 10 ms : ne calculer que ce qu'exigent les rappels du jour (sortie anticipée par date avant les calculs lourds), ou séparer lecture et envoi.
- **Tests attendus** : Test de charge : fichier synthétique de dix ans, avec un plafond large sur le temps médian de migrate + computeReminders, pour détecter une dérive.
- **Nuance** : Aucun signe de dépassement en production sur près de six semaines : le défaut est une affirmation non mesurée, pas un risque démontré. Une mesure Node sur un ordinateur partagé ne vaut pas le temps de calcul de Cloudflare. Correctif suffisant : relever une fois la vraie mesure et l'écrire.

#### Mesure de chaque écran (lot 5.4)

Relevé du 2 janvier 2027 sur le document inventé du lot 5.1, processeur ralenti quatre fois, chaque écran ouvert trois fois. Plus long blocage de l'écran, en millisecondes : première ouverture, puis les suivantes ; 0 veut dire moins de 50 ms, le navigateur ne signale rien en dessous. Budget : 200 ms avec 2 500 mouvements, 500 ms avec 25 000. « Avant » (lot 4.6) et « après » mesurés dans les mêmes minutes, avec le même étalon.

| Écran | 2 500, avant | 2 500, après | 25 000, avant | 25 000, après |
|---|---|---|---|---|
| Évolution | **270**, 172, 161 | 85, 68, 59 | **612**, **524**, **530** | 123, 138, 114 |
| Accueil | 51, 0, 0 | 0, 0, 0 | 120, 100, 103 | 85, 75, 74 |
| Rendement | 76, 0, 0 | 0, 0, 0 | 102, 53, 0 | 64, 53, 0 |
| Mouvements | 0, 0, 0 | 0, 0, 0 | 110, 141, 118 | 111, 140, 129 |

Les douze autres écrans, mesurés après seulement, ne dépassent jamais 100 ms. Un ajout bloque moins de 65 ms avec 2 500 mouvements et environ 100 ms avec 25 000 ; une lettre cherchée, moins de 50 ms.

- **Mémoire** : avec 2 500 mouvements, 17 Mo puis 20 Mo après 336 changements d'écran. La hausse ralentit à chaque relevé (1,4 Mo, puis 1,0, 0,3, 0,2, 0,1, 0,1) : elle se stabilise. Ni élément ni écouteur gardés.
- **Causes et corrections** : la liste des années de « Votre année » refaisait le bilan complet de chaque année (`yearsWithData`) ; chaque solde passé relisait tous les mouvements d'après (`balanceAt`, maintenant une somme gardée par liste) ; l'arrondi au centime passait toujours par un texte (`roundTo`) ; les 110 étiquettes de mois étaient toutes mesurées (`axisLabels`) ; la page et son graphique se dessinaient d'un seul bloc (`ChartFrame`). Anciens et nouveaux calculs comparés sur des dizaines de documents inventés : mêmes montants.
- **Mesures du lot 2.7** : elles comptaient l'enregistreur de Playwright, qui photographie l'écran à chaque geste. Il est coupé depuis : ne pas comparer les durées d'AUDIT-PERF-01 à celles-ci.
- **Protégé par** : `npm run bench` (« Évolution : ouvrir », 4 fois le témoin ; l'ancien calcul en prenait 8) et `e2e/mesures/ecrans.mesure.ts`.

### Tests

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-TEST-01](#audit-test-01) | P2 | Le banc de propriétés des commandes ne vérifie ni la somme des mouvements, ni les versements cumulés après suppression, ni les annulations tardives | 1.3 |
| [AUDIT-TEST-02](#audit-test-02) | P2 | Les parcours de bout en bout dépendent du jour réel : une mise en ligne peut être bloquée sans changement de code | 1.3 |
| [AUDIT-TEST-03](#audit-test-03) | P2 | Invariants et écrans sans test : tâches de fond, hausse de salaire, refus de connexion, Accueil, « Et si », Agenda, éditeur de répartition | 2.3 |
| [AUDIT-TEST-04](#audit-test-04) | P3 | Marge de couverture mince, et fichiers de tests sautés quand la machine est chargée | 1.3 |

<a id="audit-test-01"></a>

#### AUDIT-TEST-01 · `[P2 - Craft & Polish Pro]` · Le banc de propriétés des commandes ne vérifie ni la somme des mouvements, ni les versements cumulés après suppression, ni les annulations tardives

**Statut** : `[RÉSOLU]` le 27 décembre 2026 (invariants complets sur 200 graines avec `importStatement`, `recordYearClosing`, `recordNeedWithdrawal` et `removeCancellingMovements`, écarts restants centralisés dans `src/lib/commands/knownGaps.ts` et testés en échec un par un ; protégé par `src/lib/commands/invariants.test.ts`) · **Lot** : 1.3 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/commands/invariants.test.ts:25`, `src/lib/commands/invariants.test.ts:62`, `src/lib/accountOps.test.ts:21`
- **Preuve** : checkInvariants compare total, parts et centimes, rien d'autre ; une annulation dans le désordre passe la comparaison à « non exacte » (ligne 62) sans aucune autre exigence. `npx vitest run src/lib/commands/invariants.test.ts` : 1 test passé, alors que le banc de l'audit, sur les mêmes commandes, trouve 6 familles d'écarts en 120 000 pas (16 s).
- **Conséquence** : Les trois premiers constats de cette zone (annulations à la suite, versements après suppression d'un retrait, virement orphelin) passent la CI au vert aujourd'hui, et une régression sur ces points passerait aussi.
- **Cause racine** : Le banc vérifie la cohérence interne de chaque compte, pas la cohérence entre le solde, son historique, les virements et les paies.
- **Remédiation cible** : Ajouter à checkInvariants : solde de départ plus somme des mouvements égal au solde (votre part et celle des parents) ; chaque linkId présent exactement deux fois ; chaque payId rattaché à une paie existante ; ajouter puis supprimer rend les mêmes versements cumulés ; computeAccountBalanceAtDate égal à la somme des ownedAmountAt ; une annulation refusée ne change rien du tout. Ajouter aussi importStatement, recordYearClosing, recordNeedWithdrawal et removeCancellingMovements, absents des séquences.
- **Tests attendus** : C'est l'objet du constat. Garder 200 graines en CI et une série plus longue à la demande.

<a id="audit-test-02"></a>

#### AUDIT-TEST-02 · `[P2 - Craft & Polish Pro]` · Les parcours de bout en bout dépendent du jour réel : une mise en ligne peut être bloquée sans changement de code

**Statut** : `[RÉSOLU]` le 27 décembre 2026 (`DEFAULT_E2E_NOW` fixé au 5 novembre 2026 dans `e2e/fixtures.ts` avec dérogation `realClock: true`, relecture E2E du lundi au 1er janvier, au 7 et au 27 du mois dans `.github/workflows/ci.yml` avec ouverture d'issue `panne` en cas d'échec ; protégé par `paletteGuard.test.ts` et `ci.yml`) · **Lot** : 1.3 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `.github/workflows/ci.yml:143`, `e2e/fixtures.ts:13`, `e2e/alerts.spec.ts:13`, `e2e/pay-received.spec.ts:157`
- **Preuve** : CI planifiée : échecs les 16/11 et 23/11 (pay-received.spec.ts:157, « Expected 0, Received 1 »), les 07/12 et 14/12 (alerts.spec.ts:13, élément absent). Déploiement du 26/11 bloqué par un texte « Série : N bons mois ». Seuls 12 fichiers e2e sur 45 figent l'horloge de la page. Le travail « autres-dates » ne lance que `npm test`, alors que fixtures.ts sait déjà lire TEST_NOW.
- **Conséquence** : Le 7 du mois, l'argent qui dort sur le compte courant n'est plus signalé dans la démo : le parcours échoue. Une correction urgente poussée ce jour-là attend, car deploy.yml exige toute la CI. Même risque au 1er janvier 2027, au changement d'année et de mode solo.
- **Cause racine** : La démo construit ses données à partir du jour réel, et la relecture à d'autres dates n'a été branchée que pour les tests unitaires.
- **Remédiation cible** : 1) Figer par défaut la date dans e2e/fixtures.ts (un jour ouvré connu), avec dérogation explicite. 2) Ajouter au travail du lundi un passage e2e avec TEST_NOW : début de mois, 27 du mois, 1er janvier. 3) Ouvrir une issue quand ce travail échoue.
- **Tests attendus** : Les deux parcours cités à TEST_NOW = le 7, le 16 et le 23 du mois. Vérifier qu'un fichier e2e sans horloge figée échoue au lint.
- **Nuance** : Les échecs cités sont déjà corrigés. Celui de novembre était un vrai défaut de l'app, trouvé justement grâce à la date réelle : la date ne se fige qu'en gardant un passage à plusieurs dates. 13 fichiers sur 45 figent l'horloge.

<a id="audit-test-03"></a>

#### AUDIT-TEST-03 · `[P2 - Craft & Polish Pro]` · Invariants et écrans sans test : tâches de fond, hausse de salaire, refus de connexion, Accueil, « Et si », Agenda, éditeur de répartition

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un test par état pour l'Accueil et ses graphiques, « Et si », l'Agenda, la répartition, les colonnes d'un relevé et « Actualiser » ; tâches de fond, verrou, hausse de salaire, refus de connexion, contrôle après écriture et « Repartir de zéro » exécutés, chacun vu rouge une fois la règle cassée ; `keepParentalMoney`, `applyRateChanges` et `revertRateChange` dans le banc aléatoire. Trouvés et corrigés en les écrivant : une hausse de salaire acceptée sur un appareil était reproposée sur l'autre et s'ajoutait deux fois, 460 € devenant 660 € au lieu de 560 € ; répartition : part illisible effacée sans un mot, compte supprimé affiché sous le nom d'un autre, « ramené à 100 % » annoncé avec des parts toutes à 0, exemple dont les parts arrondies ne totalisaient pas la somme. Protégé par `usePayRaise.test.ts`, `SavingsSplitEditor.test.tsx`, `useBackgroundTasks.test.ts`, `useLockFlow.test.ts`, `authCallback.test.ts` et les fichiers `*.states.test.tsx`) · **Lot** : 2.3 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/app/useBackgroundTasks.ts:34`, `src/app/usePayRaise.ts:28`, `src/app/useLockFlow.ts:35`, `src/app/ScreenRouter.tsx:158`, `worker/src/handlers/auth.ts:54`, `worker/src/handlers/auth.ts:80`, `worker/src/handlers/auth.ts:86`, `src/services/drive/dataFile.ts:201`, `src/hooks/portfolio/useMissingFile.ts:124`, `src/services/setAsideVersions.ts:132`, `src/lib/commands/invariants.test.ts:10`, `src/components/Dashboard.tsx:174`, `src/components/SavingsSplitEditor.tsx:28`, `src/components/Simulator.tsx:76`, `src/components/Agenda.tsx:52`, `src/components/AccountUpdate.test.tsx:1`
- **Preuve** : Rapport coverage/ croisé avec une recherche dans src, worker/test et e2e. useBackgroundTasks 0 % ; useLockFlow 0 % ; usePayRaise 56 % des lignes et 15 % des branches, aucun test ne cite « Épargner la différence » ; ScreenRouter 44 % des lignes ; auth.ts : consentement refusé, code absent, échange refusé, scope Drive manquant et jeton durable absent jamais exécutés ; dataFile.ts:201-209 (historique non concluant, relecture après 1,5 s) jamais exécuté.
- **Conséquence** : Exemples de régressions qui passeraient au vert. 1) La sauvegarde de secours part sans attendre le feu vert `ready` : isSettledOnDrive est testé, son branchement non ; une copie faite pendant un conflit remplacerait la bonne. 2) « Épargner la différence » additionne deux fois : 460 € d'épargne et 100 € de hausse donnent 660 € au lieu de 560 €, enregistrés sur Drive. 3) Drive décoché chez Google : la page d'explication disparaît et l'app s'ouvre sans accès. 4) « Repartir de zéro » continue alors que la copie de l'appareil n'a pas pu être mise de côté. 5) Stockage plein : la quarantaine n'est plus écrite.
- **Cause racine** : Les calculs sont très protégés, mais les fils qui les relient (hooks de src/app, chemins de refus) ne sont vus que par des parcours e2e qui passent par le chemin heureux. Le seuil global de couverture les noie.
- **Remédiation cible** : Écrire ces tests par ordre de risque : useCloudBackup, useMissingFile (refus), auth.ts (refus), usePayRaise, verifyWrite non concluant, storeBeforeSetAside. Ajouter useBackgroundTasks, useLockFlow et usePayRaise au groupe DATA_SAFETY de vitest.config.ts. Étendre le test par séquences aléatoires à importStatement, recordYearClosing, recordNeedWithdrawal, updatePay et applyRateChanges, qui en sont absentes.
- **Tests attendus** : Voir ci-dessus. J'ai joué environ 15 400 opérations aléatoires sur besoin d'argent, relevé, clôture, ajout et suppression : aucun total faux, aucune part des parents modifiée, annulations aux mêmes valeurs. Le code est sain aujourd'hui, il n'est simplement pas gardé .
- **Nuance** : Le stockage plein à la mise de côté est testé (setAsideVersions.test.ts:76, 86 et 92). worker/src/handlers/auth.ts est couvert à 95 % des lignes : seuls quelques refus manquent. LockResetNotice est couvert par AppLockScreen.test.tsx. Dashboard et Agenda sont vus par des parcours e2e, mais pas dans leurs cas limites.
- **Constats réunis ici** :
  - *Tests : les écrans les plus lourds et l'éditeur de répartition n'ont pas de test de composant* — Pas de fichier .test.tsx pour : Dashboard, DashboardCharts, Agenda, Simulator, SavingsSplitEditor, InstallPrompt, LockResetNotice, BootSkeleton, AccountTotal, GeminiKeyLink.<br>
    Recherche de « SavingsSplitEditor » et « Mode de répartition » dans src et e2e : aucun test.<br>
    AccountUpdate.test.tsx : aucun test ne touche « Annuler ».<br>
    Remédiation : Commencer par les tests demandés dans les constats précédents. Ajouter un test commun « annuler après avoir quitté l'écran » pour chaque action annulable.

<a id="audit-test-04"></a>

#### AUDIT-TEST-04 · `[P3 - Évolution Produit]` · Marge de couverture mince, et fichiers de tests sautés quand la machine est chargée

**Statut** : `[RÉSOLU]` le 27 décembre 2026 (`maxWorkers: 4` borné dans `vitest.config.ts`, trois séries complètes consécutives à 284 fichiers, seuils relevés à la mesure du 27 décembre 2026 moins 0,3 point ; protégé par `vitest.config.ts` et `npm run test:coverage` en CI) · **Lot** : 1.3 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `vitest.config.ts:27`, `vitest.config.ts:72`, `src/components/QuickAddModal.test.tsx:1`, `src/components/StatementImport.test.tsx:1`
- **Preuve** : coverage.log : 274 fichiers et 3 191 tests réussis, puis « Failed to start forks worker » pour QuickAddModal.test.tsx et StatementImport.test.tsx (« Errors 2 errors »). vitest.config.ts:27 décrit ce défaut comme réglé. Branches mesurées à 81,26 % pour un seuil de 81 : marge 0,26 point, sous les 0,3 point exigés par le commentaire du fichier (mesure faite sans ces deux fichiers).
- **Conséquence** : Un nouvel écran de 60 branches arrive sans test : la CI, donc la mise en ligne, s'arrête pour un seuil global, sans dire quel fichier manque. Sur le poste, le résumé affiche « 274 passed » et l'on croit la série complète. Circonstance atténuante : la machine était partagée avec cet audit.
- **Cause racine** : Processus trop nombreux au démarrage pour le groupe « écrans » ; seuils réglés le 5 novembre et non revus après les lots du 24 décembre.
- **Remédiation cible** : Limiter le groupe « écrans » à un nombre fixe de processus (4) plutôt qu'à 50 % des cœurs. Relever la mesure sur la CI et appliquer la règle écrite. Ajouter des tests aux écrans à 0 % (Dashboard, Simulator, StatementColumns, ScenarioEditor) avant d'en créer d'autres.
- **Tests attendus** : Série complète trois fois de suite sur le poste : même nombre de fichiers à chaque fois.
- **Nuance** : Mesure refaite sur une machine au repos : 276 fichiers et 3 231 tests réussis, 82,73 % des branches pour un seuil de 81. Les deux fichiers sautés l'avaient été pendant l'audit, machine partagée, et deux erreurs étaient bien affichées. Reste à borner le nombre de processus et à relever les seuils.

---

## 6. Pilier 3 : sécurité, confidentialité et résilience

Les défauts de sécurité non corrigés sont décrits sans mode d'emploi, car le dépôt est public. Aucun n'expose de données aujourd'hui. Exports CSV, imports et injections : vérifiés, protégés, voir la partie 3.

### Sécurité et confidentialité

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-SEC-01](#audit-sec-01) | P1 | Une ancienne clé Gemini reste dans l'historique public, et rien ne prouve qu'elle a été supprimée | 1.0 |
| [AUDIT-SEC-02](#audit-sec-02) | P2 | Un retour de connexion raté remplace la clé de l'appareil et ferme une session encore valide | 2.6 |
| [AUDIT-SEC-03](#audit-sec-03) | P2 | Trois routes du serveur échappent au plafond par compte annoncé dans SECURITY.md | 2.6 |
| [AUDIT-SEC-04](#audit-sec-04) | P2 | La réception des rapports de sécurité du navigateur ne borne la taille qu'après lecture | 2.6 |
| [AUDIT-SEC-05](#audit-sec-05) | P2 | Les mentions légales promettent l'anonymat, le dépôt lié ne le tient pas | 2.6 |
| [AUDIT-SEC-06](#audit-sec-06) | P2 | Quelques montants réels figurent dans des documents publics du dépôt | 2.6 |
| [AUDIT-SEC-07](#audit-sec-07) | P2 | Fiche de paie choisie sur Google Drive : aucune limite de taille, et limite de 15 Mo recopiée à la main ailleurs | 2.6 |

<a id="audit-sec-01"></a>

#### AUDIT-SEC-01 · `[P1 - Dette Majeure]` · Une ancienne clé Gemini reste dans l'historique public, et rien ne prouve qu'elle a été supprimée

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (suppression confirmée par le propriétaire ; indication retirée des documents ; aucun test de code possible, la protection des envois de GitHub reste active) · **Lot** : 1.0 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `ROADMAP.md:1`, `MAINTENANCE.md:199`
- **Preuve** : Parcours complet de l'historique Git : un seul secret trouvé, une clé Gemini. L'alerte de GitHub a été fermée à la main comme « révoquée », avec une validité « inconnue », alors que la feuille de route écrite un mois plus tard dit encore que la suppression est à faire. Validité volontairement non testée. Emplacement non recopié ici.
- **Conséquence** : Si la clé est encore active, un inconnu peut consommer le quota Gemini du propriétaire, voire son budget si la facturation est activée.
- **Cause racine** : Clé versionnée avant la mise en place des protections. L'alerte a été fermée sans trace de la suppression.
- **Remédiation cible** : Par le propriétaire : ouvrir Google AI Studio, supprimer l'ancienne clé si elle y figure encore, et le confirmer. Ensuite, retirer de la feuille de route toute indication permettant de la retrouver. Réécrire l'historique n'est pas nécessaire une fois la clé morte ; le constat est alors clos.
- **Tests attendus** : Aucun test de code. La protection des envois de GitHub est active et bloquerait une nouvelle clé.

<a id="audit-sec-02"></a>

#### AUDIT-SEC-02 · `[P2 - Craft & Polish Pro]` · Un retour de connexion raté remplace la clé de l'appareil et ferme une session encore valide

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (la clé d'une connexion en cours est gardée à part (`login`) et ne remplace celle de l'appareil qu'une fois le code échangé ; un code reçu sans connexion lancée ici depuis moins d'un quart d'heure est ignoré. Tests : `src/services/backendService.deviceKey.test.ts`) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/services/backendService.ts:306`, `src/services/backendService.ts:325`, `src/services/drive/session.ts:268`
- **Preuve** : La nouvelle clé de l'appareil est rangée sous son unique emplacement avant l'échange du code de connexion, donc par-dessus la clé de la session valide. Reproduit avec le vrai code du serveur, en local. Le commentaire de session.ts:268 promet l'inverse : « une session plus ancienne reste utilisable ».
- **Conséquence** : Le réseau tombe au retour de Google. L'échange échoue, mais la clé de l'appareil est déjà remplacée : au jeton suivant, dans l'heure, l'app revient à l'écran de connexion sans explication. Il suffit de se reconnecter. Aucune donnée n'est exposée.
- **Cause racine** : La clé est rangée avant de savoir si la connexion réussit, et rien ne vérifie que ce navigateur avait lancé une connexion.
- **Remédiation cible** : Garder la nouvelle paire sous un nom provisoire et ne remplacer l'ancienne qu'après un échange réussi. Ignorer un code de connexion reçu sans demande préalable s'il existe déjà une session.
- **Tests attendus** : Session liée, puis code refusé et coupure réseau : la requête suivante est signée avec l'ancienne clé et la session reste.

<a id="audit-sec-03"></a>

#### AUDIT-SEC-03 · `[P2 - Craft & Polish Pro]` · Trois routes du serveur échappent au plafond par compte annoncé dans SECURITY.md

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une table unique des routes (`worker/src/routes.ts`) ; toute route avec session qui n'est pas une lecture passe d'office par le plafond du compte (`limitWrites`), et une alerte d'effacement part au plus une fois par heure. Test : `worker/test/routes.test.ts` parcourt la table) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `worker/src/handlers/backup.ts:186`, `worker/src/handlers/backup.ts:201`, `worker/src/handlers/push.ts:108`, `SECURITY.md:61`
- **Preuve** : SECURITY.md:61 annonce un plafond par compte sur les routes qui écrivent. Lecture des routes et essai local avec un limiteur simulé : trois d'entre elles ne l'appellent pas.
- **Conséquence** : Une session déjà ouverte et détournée, ou un code emballé, peut user le quota gratuit du jour. Il faut une session signée d'un compte autorisé, et une limite par adresse freine déjà.
- **Cause racine** : Le plafond est ajouté route par route ; aucun test ne parcourt toutes les routes qui écrivent.
- **Remédiation cible** : Déclarer le plafond dans la table des routes (worker/src/index.ts:88) pour toute route authentifiée autre que GET, afin qu'une nouvelle route soit couverte d'office. Ne pas renvoyer une alerte identique dans l'heure.
- **Tests attendus** : Parcourir toutes les routes authentifiées qui écrivent avec un limiteur qui refuse : réponse 429 et aucune écriture.

<a id="audit-sec-04"></a>

#### AUDIT-SEC-04 · `[P2 - Craft & Polish Pro]` · La réception des rapports de sécurité du navigateur ne borne la taille qu'après lecture

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une seule lecture bornée, arrêtée à la limite, pour les deux serveurs (`src/lib/boundedBody.ts`). Test : `edge/test/csp-header.test.ts`, envoi sans taille annoncée) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `edge/src/index.ts:170`, `edge/test/csp-header.test.ts:108`, `worker/src/security.ts:1`
- **Preuve** : La taille annoncée est vérifiée, puis le corps est lu en entier avant un second contrôle. Le serveur principal lit, lui, par morceaux et s'arrête à la limite.
- **Conséquence** : Un envoi volumineux qui n'annonce pas sa taille est chargé en mémoire avant d'être refusé. Cloudflare plafonne déjà la taille d'un envoi et une règle de débit freine les rafales. Aucune donnée n'est exposée.
- **Cause racine** : La lecture bornée du serveur principal n'a pas été reprise dans le Worker qui pose les en-têtes.
- **Remédiation cible** : Partager l'aide de lecture bornée de worker/src/security.ts.
- **Tests attendus** : Envoi sans taille annoncée : refus dès la limite dépassée, lecture interrompue.

<a id="audit-sec-05"></a>

#### AUDIT-SEC-05 · `[P2 - Craft & Polish Pro]` · Les mentions légales promettent l'anonymat, le dépôt lié ne le tient pas

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (les mentions légales disent que le code est public et publié depuis le compte GitHub de son auteur, sans afficher son nom (ARB-11) ; les commits du poste portent l'adresse masquée de GitHub. Reste un geste du propriétaire : les deux réglages « Emails » de GitHub) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `public/mentions-legales.html:46`, `README.md:388`, `src/components/settings/AboutSection.tsx:10`
- **Preuve** : Les mentions légales présentent l'éditeur comme anonyme. L'app et la page de présentation renvoient au dépôt public, dont le propriétaire est identifiable. L'adresse Git du poste n'est pas l'adresse masquée proposée par GitHub.
- **Conséquence** : Un lecteur des mentions légales suit le lien « À propos » et identifie l'éditeur. Ce n'est pas une infraction (l'identité est connue des hébergeurs), mais une promesse non tenue.
- **Cause racine** : L'anonymat a été choisi pour le site sans vérifier le dépôt lié.
- **Remédiation cible** : Choix du propriétaire (voir les arbitrages) : retirer la promesse d'anonymat des mentions légales, ou retirer le nom des documents. Dans les deux cas, passer Git à l'adresse masquée de GitHub pour les prochains commits. Les anciens restent tels quels.
- **Tests attendus** : Aucun test de code. Vérifier l'adresse du prochain commit.

<a id="audit-sec-06"></a>

#### AUDIT-SEC-06 · `[P2 - Craft & Polish Pro]` · Quelques montants réels figurent dans des documents publics du dépôt

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (montants retirés de `ROADMAP.md`, règle étendue aux messages de commit (`CONTRIBUTING.md`), et contrôle automatique : un montant au centime absent de la liste relue (`scripts/doc-amounts.json`) arrête le commit et la CI. Test : `scripts/check-doc-amounts.test.ts`. L'historique Git n'est pas réécrit : les anciens commits gardent leurs textes) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `ROADMAP.md:1`, `CONTRIBUTING.md:10`
- **Preuve** : La feuille de route historique cite des variations de comptes réels, et deux messages de commit d'août 2026 citent des chiffres tirés de documents réels. Aucune valeur ni référence recopiée ici. CONTRIBUTING.md:10 interdit pourtant toute donnée réelle, mais ne vise que les issues, les captures et les tests.
- **Conséquence** : Un visiteur du dépôt peut rapprocher ces chiffres d'une personne.
- **Cause racine** : La feuille de route et les messages de commit servent de carnet de bord.
- **Remédiation cible** : Retirer les montants de la feuille de route. Étendre la règle aux documents et aux messages de commit (déjà fait dans CLAUDE.md). Pour les deux messages : les effacer impose de réécrire la branche principale, que la protection interdit ; recommandation : l'accepter.
- **Tests attendus** : Contrôle simple dans la CI : signaler un montant précis dans les documents, hors plafonds et taux officiels.

<a id="audit-sec-07"></a>

#### AUDIT-SEC-07 · `[P2 - Craft & Polish Pro]` · Fiche de paie choisie sur Google Drive : aucune limite de taille, et limite de 15 Mo recopiée à la main ailleurs

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une seule limite, `FILE_MAX_BYTES` (`src/lib/fileLimit.ts`), pour l'appareil comme pour Drive, dont la taille est demandée avant le téléchargement. Tests : `src/services/drive/picker.test.ts`, `src/components/Payslips.test.tsx`) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/services/drive/picker.ts:89`, `src/components/payslips/usePayslipImport.ts:167`, `src/components/payslips/usePayslipImport.ts:144`, `src/components/TaxNoticePanel.tsx:59`, `src/components/year/YearClosingSheet.tsx:229`, `src/services/statementReader.ts:15`
- **Preuve** : downloadFileAsBase64 : `const buffer = await res.arrayBuffer();` puis conversion complète en base64, sans contrôle. Un fichier de l'appareil est refusé au-delà de STATEMENT_MAX_BYTES (usePayslipImport.ts:144), pas un fichier du sélecteur Drive (:167). TaxNoticePanel et YearClosingSheet écrivent `15 * 1024 * 1024` au lieu de la constante.
- **Conséquence** : Clé du sélecteur Google réglée, vous choisissez par erreur un PDF scanné de 60 Mo. Le téléphone le télécharge en entier en données mobiles, puis le convertit en un texte d'environ 80 Mo gardé en mémoire et envoyé à Gemini. Le même fichier pris sur l'appareil donne tout de suite « 15 Mo au plus ».
- **Cause racine** : La limite est vérifiée dans chaque écran et non dans le code qui lit le fichier : le chemin Drive l'a manquée.
- **Remédiation cible** : Demander `fields=size` avant le téléchargement, et refuser au-delà de STATEMENT_MAX_BYTES avec le même message. Remplacer les deux valeurs recopiées par la constante.
- **Tests attendus** : picker : taille annoncée de 16 Mo -> refus sans téléchargement du contenu. usePayslipImport : même message pour les deux origines.
- **Nuance** : Cas rare : il faut une clé du sélecteur Google et un fichier choisi par erreur. Bas de P2.

### Résilience et surveillance

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-RES-01](#audit-res-01) | P0 | Le certificat du site expire le 31 décembre 2026, son renouvellement est bloqué, et la surveillance affiche « tout va bien » | 1.0 |
| [AUDIT-RES-02](#audit-res-02) | P1 | Rappels quotidiens : une panne du jeton Google est comptée comme une tournée réussie | 1.14 |
| [AUDIT-RES-03](#audit-res-03) | P2 | Rappel marqué « envoyé » pour 400 jours alors que le service de notifications le jette après 24 heures | 1.14 |
| [AUDIT-RES-04](#audit-res-04) | P2 | /status attend le site sans limite : un site lent se lit comme un serveur en panne | 1.14 |
| [AUDIT-RES-05](#audit-res-05) | P2 | La surveillance « chaque matin à 6 h 30 UTC » passe l'après-midi ou le soir, et saute des jours | 1.14 |
| [AUDIT-RES-06](#audit-res-06) | P3 | Copie de secours abîmée : l'erreur est présentée comme une panne du serveur | 2.6 |

<a id="audit-res-01"></a>

#### AUDIT-RES-01 · `[P0 - Bloquant Prod / Risque Données]` · Le certificat du site expire le 31 décembre 2026, son renouvellement est bloqué, et la surveillance affiche « tout va bien »

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (certificat valable jusqu'au 25 mars 2027 ; protégé par `scripts/check-origin-certificate.test.ts` et la surveillance quotidienne) · **Lot** : 1.0 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `.github/workflows/monitor.yml:190`, `MAINTENANCE.md:291`, `MAINTENANCE.md:295`, `.github/workflows/deploy.yml:158`
- **Preuve** : État lu chez GitHub le 24 décembre 2026 : « The ACME authorization is in a bad state. We need to start over. », état `bad_authz`, expiration le 31 décembre. Vérifié en direct avec openssl : le certificat servi par GitHub Pages expire le 31 décembre 2026 à 13 h 49 GMT (14 h 49 à Paris) ; celui de Cloudflare est valable jusqu'au 28 janvier 2027. monitor.yml:190-192 ne mesure que le second : « Certificat TLS (34 jours restants) », tout au vert.
- **Conséquence** : Le 31 décembre après-midi, le certificat présenté par GitHub à Cloudflare expire. En mode « Full (strict) », celui que MAINTENANCE.md:291 impose, Cloudflare refuse alors la connexion et affiche l'erreur 526 : site, page de présentation et confidentialité inaccessibles, la veille de la restitution et de la clôture de l'année. Toute mise en ligne faite alors échoue au contrôle et déclenche un retour arrière inutile. Deux limites : le mode réellement réglé chez Cloudflare n'a pas été relu, et l'app déjà installée continue de s'ouvrir hors ligne. L'API a son propre certificat.
- **Cause racine** : Derrière le relais de Cloudflare, GitHub ne peut plus prouver qu'il gère le domaine, donc ne peut plus renouveler. Le cas est documenté (MAINTENANCE.md:295), mais la surveillance regarde le mauvais certificat. L'étape qui interroge GitHub en direct ne passera au rouge que le jour de la panne.
- **Remédiation cible** : Avant le 31 décembre, par le propriétaire, dans le navigateur : Cloudflare → DNS, passer les lignes A, AAAA et www de pecule-app.com en « DNS only » ; attendre que GitHub → Settings → Pages annonce un certificat valide ; repasser les lignes en « Proxied ». Ensuite, dans le code : faire mesurer par monitor.yml le certificat servi par GitHub lui-même, avec le même seuil de 14 jours et une ligne à part. Enfin, choisir une solution durable, car le problème revient environ tous les trois mois (voir l'arbitrage correspondant).
- **Tests attendus** : Contrôle extrait dans un script testé avec trois dates (valide, 10 jours, expiré). Lancer la surveillance à la main avant le renouvellement : elle doit passer au rouge ; après : au vert.

<a id="audit-res-02"></a>

#### AUDIT-RES-02 · `[P1 - Dette Majeure]` · Rappels quotidiens : une panne du jeton Google est comptée comme une tournée réussie

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (tout échec du jeton met la tournée en échec, avec la catégorie `token`, et la suivante rattrape ; `invalid_client` a son propre message ; protégé par `tokenAndReminders.test.ts`, « jeton Google refusé ou muet ») · **Lot** : 1.14 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `worker/src/handlers/cron.ts:98`, `worker/src/handlers/cron.ts:105`, `worker/src/handlers/cron.ts:145`, `worker/src/handlers/cron.ts:183`, `worker/src/handlers/cron.ts:47`, `worker/src/reminders.ts:119`, `worker/src/cronLog.ts:32`, `MAINTENANCE.md:162`, `.github/workflows/monitor.yml:76`
- **Preuve** : Le catch de accessTokenFor fait `console.error(...)` puis `return`, jamais `errors.add(e)` ; même chose dans sweepUserRecords. La catégorie « token » de cronLog n'est donc jamais produite par ces chemins.<br>
  Mesure :<br>
  token503, 10 à 12 nov. PANNE : /status cron.ok = true ; 13 nov. ok : rattrapage = 0, nouveaux envois = -<br>
  invalid_client, 10 à 12 nov. PANNE : /status cron.ok = true ; 13 nov. : rattrapage = 0, nouveaux envois = -<br>
  drive503 (témoin), 10 à 12 nov. PANNE : cron.ok = false ; 13 nov. : rattrapage = 3, envoi = sent:u1:money-back:d1:2026-11-10
- **Conséquence** : 1) Google refuse les jetons trois jours : le rappel « 900 € à récupérer » est perdu. La même panne côté Drive est rattrapée.<br>
  2) Le secret client Google est changé ou supprimé : plus aucun rappel, « Reconnectez-vous » tous les 3 jours, et la surveillance reste verte sans limite de durée.<br>
  3) Changement d'ENCRYPTION_KEY : MAINTENANCE.md étape 6 dit d'effacer l'ancienne clé après « un passage réussi » selon /status. Si Google était en panne ce matin-là, /status dit réussi alors que le jeton n'a pas été réécrit : l'ancienne clé supprimée, le serveur ne peut plus le lire et efface le compte (reconnexion obligatoire).
- **Cause racine** : L'échec du jeton est traité comme un cas de l'utilisateur (message « Reconnectez-vous ») et jamais signalé à CronErrors, qui décide de `ok`, de `lastOkAt` et du rattrapage.
- **Remédiation cible** : Appeler `errors.add(e)` dans les deux catch pour tout échec autre qu'invalid_grant, passager ou non. `ok`, `lastOkAt`, le rattrapage et l'alerte GitHub suivent alors sans autre changement. Donner aussi à invalid_client un message adapté : une reconnexion ne répare pas une mauvaise configuration du serveur.
- **Tests attendus** : tokenAndReminders.test.ts vérifie déjà l'absence de « Reconnectez-vous » sur une panne, mais pas health:cron. Ajouter : délai, 503 et invalid_client -> health.ok false, errors ['token'], lastOkAt inchangé ; trois jours de panne puis reprise -> le rappel part ; même chose pour un compte sans notification (sweepUserRecords) ; invalid_grant -> ok reste true.
- **Nuance** : Une panne d'un ou deux jours est absorbée : le rappel de paie reste possible pendant trois jours (reminders.ts:68). Le vrai dommage est une surveillance verte pendant une panne longue ou un changement de clé raté.

<a id="audit-res-03"></a>

#### AUDIT-RES-03 · `[P2 - Craft & Polish Pro]` · Rappel marqué « envoyé » pour 400 jours alors que le service de notifications le jette après 24 heures

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (chaque rappel porte sa durée utile (`usefulDays`), 28 jours au plus, limite du service de Google, et un texte daté ; `reminders.test.ts` la compare à la fenêtre d'envoi, jour après jour sur dix mois) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `worker/src/webpush.ts:152`, `worker/src/handlers/cron.ts:79`, `worker/src/handlers/cron.ts:23`
- **Preuve** : webpush.ts:152 : `TTL: String(24 * 3600)`. cron.ts:78-79 : « Marqué envoyé seulement si au moins un appareil l'a reçu », puis `if (delivered > 0) await env.STORE.put(sentKey, SENT_MARK, { expirationTtl: ttl })`. Or `delivered` compte les réponses 2xx du service push, qui a seulement pris le message en charge.
- **Conséquence** : Votre téléphone est éteint ou sans réseau du vendredi matin au samedi soir. Le rappel « Dépôt à récupérer : 900 € » part le vendredi à 7 h UTC, Google l'accepte (201) puis le supprime le samedi à 7 h. La marque « envoyé » empêche tout nouvel envoi le samedi et le dimanche, alors que la fenêtre de trois jours prévue pour ce rappel est encore ouverte. La tâche reste visible dans l'app.
- **Cause racine** : Acceptation par le service push confondue avec réception par l'appareil, et durée de vie du message plus courte que la période où le rappel est utile.
- **Remédiation cible** : Donner au message une durée de vie égale à sa période utile : 3 jours pour paie, dépôt et restitution, jusqu'au prélèvement pour un abonnement. Passer cette durée de computeReminders à sendPush. Corriger le commentaire de cron.ts:78.
- **Tests attendus** : webpush.test.ts : l'en-tête TTL suit la durée demandée. reminders.test.ts : chaque type de rappel porte une durée au moins égale à sa fenêtre d'envoi.
- **Nuance** : La tâche reste visible dans l'app : c'est un rappel perdu, pas une donnée perdue.

<a id="audit-res-04"></a>

#### AUDIT-RES-04 · `[P2 - Craft & Polish Pro]` · /status attend le site sans limite : un site lent se lit comme un serveur en panne

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (un seul délai de 8 s pour les pages et le script ; protégé par `siteCheck.test.ts` et `status.test.ts`) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `worker/src/siteCheck.ts:48`, `worker/src/siteCheck.ts:58`, `worker/src/siteCheck.ts:75`, `worker/src/handlers/status.ts:79`, `.github/workflows/monitor.yml:58`
- **Preuve** : `const REQUEST = { redirect: 'follow', headers: {...} }` : pas de signal, alors que tous les autres appels sortants du Worker en ont un (google.ts:48, webpush.ts:146, fiscalSources.ts:61).<br>
  Mesure : /status, site muet : toujours en attente apres 21 s ; signal passe au fetch : false
- **Conséquence** : GitHub Pages accepte la connexion mais ne répond pas. /status attend avec lui, et la surveillance abandonne à 20 s (curl --max-time 20). L'issue « panne » annonce « Serveur …/status : code HTTP 000 » : vous cherchez du côté de Cloudflare alors que le serveur va bien et que la tâche quotidienne a réussi. Les autres contrôles qui dépendent de status.json sont sautés.
- **Cause racine** : Le contrôle du site a été ajouté sans le délai maximal appliqué ailleurs, et il est attendu avant de répondre.
- **Remédiation cible** : Ajouter `signal: AbortSignal.timeout(8000)` à chaque requête, créé au moment de l'appel. Une page trop lente devient « injoignable » dans `site.failing`, et le reste de /status répond.
- **Tests attendus** : siteCheck.test.ts : fetch qui ne répond jamais -> résultat en moins de 10 s avec « (injoignable) ». status.test.ts : site muet -> cron et notifications toujours rendus.

<a id="audit-res-05"></a>

#### AUDIT-RES-05 · `[P2 - Craft & Polish Pro]` · La surveillance « chaque matin à 6 h 30 UTC » passe l'après-midi ou le soir, et saute des jours

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (la surveillance signale son passage, le serveur prévient au-delà de 36 h (`monitorCheck.ts`) ; documents corrigés ; protégé par `tokenAndReminders.test.ts` (20, 36 et 50 heures) et `status.test.ts`) · **Lot** : 1.14 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `README.md:277`, `MAINTENANCE.md:301`, `.github/workflows/monitor.yml:11`
- **Preuve** : Historique des passages de décembre : départs réels entre 12 h 35 et 23 h 50 UTC, aucun passage daté du 01/12 ni du 14/12, deux le 16/12. Réglage : cron '30 6 \* \* \*'.
- **Conséquence** : La tâche quotidienne du serveur tombe à 6 h. Le propriétaire, qui compte sur un contrôle du matin, n'est prévenu que le soir, ou le lendemain si le passage est sauté : un rappel de paie est déjà perdu.
- **Cause racine** : GitHub ne garantit pas l'heure des tâches planifiées. La documentation prend l'heure demandée pour l'heure réelle, et rien ne remarque un passage manquant.
- **Remédiation cible** : Écrire « une fois par jour, à une heure variable ». Décaler le cron à une minute moins demandée. Faire vérifier par le serveur la date du dernier passage de la surveillance, ou l'inverse déjà en place, et prévenir après 36 heures.
- **Tests attendus** : Test du calcul « dernier passage trop ancien » avec 20, 36 et 50 heures.
- **Nuance** : Les départs de décembre vont de 2 h 29 à 23 h 50 UTC ; ceux de la nuit sont sans doute ceux de la veille, très en retard. La cause est l'horloge de GitHub, sans garantie d'heure : la documentation se corrige d'abord.

<a id="audit-res-06"></a>

#### AUDIT-RES-06 · `[P3 - Évolution Produit]` · Copie de secours abîmée : l'erreur est présentée comme une panne du serveur

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (chaque champ de la copie est contrôlé avant d'être déchiffré : une copie abîmée se dit abîmée. Tests : `src/lib/cloudBackupCrypto.test.ts`, `src/services/cloudBackup.test.ts`) · **Lot** : 2.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/cloudBackupCrypto.ts:57-64`, `src/lib/cloudBackupCrypto.ts:212`, `src/services/cloudBackup.ts:70-74`
- **Preuve** : Mesure : b64urlDecode('abcde') → « DOMException InvalidCharacterError », `instanceof CloudBackupError` faux. failureCode renvoie alors 'SERVER'. Le décodage du sel (l.212) est hors du bloc qui traduit les erreurs en CORRUPTED.
- **Conséquence** : Une copie dont le sel est tronqué d'un caractère : l'utilisateur lit un message de panne du serveur et réessaie sans fin, au lieu d'apprendre que la copie est abîmée. Aucune donnée n'est perdue ni écrite.
- **Cause racine** : Seuls les caractères sont vérifiés, pas la longueur ; l'exception d'atob n'est pas convertie.
- **Remédiation cible** : Dans b64urlDecode, refuser une longueur impossible et convertir toute exception en CloudBackupError('CORRUPTED').
- **Tests attendus** : cloudBackupCrypto.test.ts : sel, vecteur ou contenu tronqué d'un caractère, code CORRUPTED.
- **Nuance** : Aucun chemin trouvé vers un sel abîmé seul : théorique. Variante plus plausible à traiter en même temps : une réponse coupée en cours de restauration donne une erreur de lecture, classée « serveur ».

---

## 7. Pilier 4 : direction artistique, design system et expérience

### Diagnostic sans filtre

**Ce qui fait « gabarit généré »**
- **Tout est une carte bordée du même poids** : icône verte, titre de 16 px, phrase grise, contenu. L'Accueil en aligne huit. Rien ne distingue un état, une action et un souvenir (AUDIT-UI-15).
- **Le texte parle à la place des chiffres.** 521 mots sur l'Accueil, 682 sur Rendement. Presque chaque valeur est suivie d'une phrase qui l'explique, en 12 ou 14 px (AUDIT-UX-01, AUDIT-UX-05).
- **Une icône devant chaque titre**, 122 fois : elles ne servent plus à reconnaître quoi que ce soit.
- **Quatre tailles de texte sur une page entière**, puis un grand chiffre : l'échelle existe, la hiérarchie non.

**Ce qui est incohérent**
- Le vert signifie à la fois la marque, un gain, une sélection, un bouton et une barre d'objectif.
- L'ambre signifie l'argent des parents, une alerte, un joker, un jalon, un gain estimé et l'épargne projets (AUDIT-UI-01).
- Le chiffre principal est dans une carte en relief sur l'Accueil, grise sur Rendement, bordée sur « Et si » (AUDIT-UI-04).
- « 8 200 € » et « 15 200,00 € » voisinent ; deux signes moins différents (AUDIT-UI-06, AUDIT-UI-07).
- Quatre tailles de titre de feuille ; hauteur des boutons corrigée à la main 89 fois (AUDIT-UI-03, AUDIT-UI-04).

**Ce qui se lit mal**
- L'option choisie, les boutons secondaires et le bouton flottant sont ton sur ton (contraste 4,57 à 4,59) : ils paraissent éteints (AUDIT-UI-02).
- Les barres du taux d'épargne sont lourdes et presque toutes de la même hauteur : le graphique n'apprend rien (AUDIT-UI-12).
- Six lignes par écran dans les Mouvements : 113 px par ligne, deux boutons sous chacune (AUDIT-UX-09).
- 183 à 377 px vides en bas de chaque écran du téléphone (AUDIT-UI-14).

### Plan Directeur DA et UX

**Direction recommandée : « le carnet calme ».** Pécule n'est pas un terminal de trading ni un tableau de bord d'entreprise. C'est un carnet tenu une fois par mois, sur un téléphone, en deux minutes. La direction garde ce qui fait la marque (vert sapin, or, Google Sans Flex, Material 3) et retire ce qui l'encombre. Trois principes :

1. **Un chiffre par écran.** Un seul élément a le droit d'être grand.
2. **Le blanc sépare, la bordure signale.** Une bordure veut dire « ici, on décide quelque chose ».
3. **Une phrase au plus.** Le détail est à un toucher, jamais en gris dessous.

#### Couleurs : un rôle, un sens

Les valeurs sortent du générateur (`scripts/m3-theme.mjs`), jamais d'un écran. Contrastes calculés sur la surface indiquée.

| Rôle | Sens, et rien d'autre | Clair | Sombre |
|---|---|---|---|
| `primary` | marque, action principale, votre épargne | `#003b1b` (inchangé) | `#96d5a3` (inchangé) |
| `secondary-container` | sélection, bouton secondaire | fond `#cce7ce`, texte **`#1f3525`** (9,97 au lieu de 4,59) | fond `#354c3a`, texte **`#d3ecd4`** (7,44 au lieu de 4,57) |
| `primary-container` | bouton flottant | fond `#14532d`, texte **`#d6f5dc`** (7,79 au lieu de 4,57) | même principe |
| `gain` | argent gagné, avec le signe « + » | `#006d43` (6,42 sur blanc) | `#72dba0` |
| `loss` | perte réelle, solde négatif, avec le signe « − » | `#b91d00` (6,48 sur blanc) | `#ffb4a5` |
| `parents` | argent des parents, seulement | `#795900` (6,48 sur blanc) | `#f9bd22` |
| **`attention`** (nouveau) | échéance proche, alerte à traiter | `#9a4600` (6,46) ; fond `#ffdbc8`, texte `#331200` | `#ffb68b` (10,08) ; fond `#6b3a17`, texte `#ffdbc8` |
| **`projets`** (nouveau) | épargne projets et envies | `#31608f` (6,56) ; fond `#d1e4ff`, texte `#001d36` | `#9dcaff` (10,09) ; fond `#14497a`, texte `#d1e4ff` |
| `error` | saisie refusée, action destructrice | inchangé | inchangé |

Règles d'emploi :
- Une dépense prévue, un virement fixe ou un retrait voulu s'écrit en encre normale avec « − ». Le rouge est réservé à ce qui va mal.
- Un virement entre deux de vos comptes est neutre, avec l'icône « ⇄ » : ni vert, ni rouge.
- Un joker ou un jalon prend `primary-container`, plus l'or.
- `projets` et `gain` ont la même luminosité (1,02) : jamais côte à côte sans filet de séparation ni motif. Aucun sens n'est porté par la couleur seule.

#### Typographie

| Rôle | Taille / interligne | Graisse | Emploi |
|---|---|---|---|
| Chiffre | 44 / 48 | 500 | un par écran, dans `HeroCard` |
| Titre d'écran | 28 / 34 | 500 | un par écran |
| Titre de feuille | 22 / 28 | 500 | toutes les feuilles, sans exception |
| Titre de section | 16 / 22 | 500 | section ou carte |
| Corps | 14 / 20 | 400, 500 pour un montant | tout le reste |
| Légende | 12 / 16 | 400 | date, unité, axe ; jamais plus d'une ligne |

Chiffres à largeur fixe partout (acquis), alignés à droite dans une colonne. Espace insécable avant « € », « % », « : » et « ? » (AUDIT-UI-08). Tailles en `rem`, aucune taille arbitraire.

**Écriture des montants**, une règle : patrimoine et soldes d'un écran de synthèse à l'euro ; tout ce qui se vérifie à la banque ou se saisit, au centime ; jamais les deux dans une même colonne. Le signe est « − » (U+2212). Zéro s'écrit « 0 € », sans signe. Une hausse de 0,40 € s'écrit « +0,40 € ».

#### Espace, formes, relief

- Échelle d'espacement : 4, 8, 12, 16, 24, 32. Rien entre.
- Rayons : 8 (puce, champ interne), 16 (champ, bloc), 20 (carte), 28 (feuille), plein (bouton). `--radius-md` et `--radius-lg` fusionnent.
- Relief : aucune ombre sur une carte. Ombre réservée à ce qui flotte (bouton, menu, message).
- Trois niveaux de surface, dans l'ordre : page, section teintée, carte.

#### Composants à créer ou à compléter

| Composant | Rôle | Remplace |
|---|---|---|
| `HeroCard` | le chiffre de l'écran : libellé, montant, variation, une courbe | trois apparences différentes |
| `Section` | titre et liste sans bordure | la majorité des cartes |
| `SheetHeader` | titre 22, sous-titre, fermeture | quatre tailles de titre |
| `AmountField` | montant avec unité, erreur, dernière valeur | champs recopiés, montants avalés (AUDIT-BUG-02) |
| `Badge` | état court : attention, parents, projets, neutre | pastilles variées (AUDIT-UI-05) |
| `CheckboxRow` | case et texte, ligne entière de 48 px | cases de 16 à 20 px (AUDIT-A11Y-01) |
| `StateView` | chargement, vide, erreur avec « Réessayer » | listes vides trompeuses (AUDIT-BUG-04) |
| `Button` | 48 px au téléphone, 40 px à l'ordinateur, sans surcharge | 89 corrections à la main |

#### Écrans : cible

**Accueil** (3,8 écrans → **2,2 au plus** ; 521 mots → **280 au plus** ; 27 boutons → **14 au plus**, mesurés en mode démo à 412 × 915)
1. `HeroCard` : épargne nette, variation sur 30 jours, courbe. La disponibilité tient sur une ligne, le détail à un toucher.
2. **À faire** : trois lignes au plus, une action chacune. La routine du mois et la paie attendue y entrent au lieu de se répéter.
3. **Ce mois-ci** : un seul bloc pour l'objectif et le taux d'épargne.
4. **Bientôt** : trois échéances.
5. **Bons mois** : une ligne et la pousse. Le reste dans « Plus de détails ».

**Mouvements** (6 lignes par écran → **10 au moins**) : une ligne de 64 px, libellé et montant, puis compte et date en légende. Toucher ouvre le détail, où vivent les actions. Une seule barre : recherche, compte, type, période.

**Rendement** (682 mots → **300 au plus**) : trois chiffres, la liste des comptes, le tableau à la demande.

**Pilotage, paie** : les lignes à cocher d'abord ; chaque réglage replié montre sa valeur (AUDIT-UX-06).

**Paramètres** : quatre familles titrées (Mes données, Sécurité, Affichage, Calculs) au lieu de quatorze cartes identiques.

#### Graphiques

- Barres du taux d'épargne : largeur 60 % du pas, ligne d'objectif, zéro visible, retraits **sous** zéro, étiquette sur la dernière barre et sur celle touchée. Zone à toucher : toute la colonne, sans recouvrement.
- Évolution : votre part en trait plein et remplissage léger, total en trait fin neutre, part des parents en or seulement si elle existe. Le chiffre de tête suit **votre part** (AUDIT-FIN-08).
- Une seule courbe miniature par écran. Toujours une phrase de lecture et le tableau.
- Axes à l'euro, deux ou trois graduations, aucune grille verticale.

#### Micro-interactions

| Geste | Réponse |
|---|---|
| Cocher une ligne de paie | coche en 150 ms, montant qui passe au total en 250 ms, vibration courte |
| Enregistrer | le bouton devient « Enregistré » une seconde, à sa place, seulement quand Drive a répondu |
| Supprimer | la ligne se replie en 200 ms, « Annuler » reste 10 s (30 s au clavier) |
| Changer d'écran | fondu de 150 ms, jamais de glissement de page |
| Grand chiffre | montée d'une seconde, isolée pour ne pas redessiner l'écran (AUDIT-PERF-02) |

Tout est coupé si le mouvement réduit est demandé, comme aujourd'hui.

#### Les cinq états, écran par écran

L'état nominal est celui des captures. « Rien relevé » veut dire qu'aucun défaut n'a été trouvé, pas que l'état a été dessiné avec soin.

| Écran | Chargement | Vide | Erreur | Valeurs extrêmes |
|---|---|---|---|---|
| Accueil | gabarit sans rapport avec l'écran (AUDIT-UX-31) | rien relevé | rien relevé | parts qui font 101 % (AUDIT-UI-06) |
| Comptes | idem | **aucun** (AUDIT-UI-23) ; filtre bloqué (AUDIT-BUG-28) | rien relevé | libellés coupés (AUDIT-UX-11) |
| Mouvements | idem | rien relevé | rien relevé | gros volume (AUDIT-PERF-01) |
| Pilotage | idem | rien relevé | montant illisible à 0 € (AUDIT-BUG-02) | valeurs cachées (AUDIT-UX-06) |
| Rendement, « Et si » | idem | liste vide sans explication (AUDIT-UX-25) | rien relevé | négatif accepté dans le plan solo (AUDIT-UI-22) |
| Dons | idem | rien relevé | date mal tapée acceptée (AUDIT-BUG-23) | un nom long cache le montant (AUDIT-UI-18) |
| Paramètres, copies | rien relevé | — | **panne affichée comme « vide »** (AUDIT-BUG-04, AUDIT-DATA-16) | rien relevé |
| Fichier introuvable | — | — | « Chercher à nouveau » muet (AUDIT-UX-17) | rien relevé |

Règle cible : une liste a toujours ses quatre rendus (attente, vide, erreur, contenu), fournis par `StateView`, et un test pour chacun.

### Apparence et système graphique

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-UI-01](#audit-ui-01) | P2 | L'ambre a six sens différents : argent des parents, alerte, joker, jalon, gain estimé, épargne projets | 3.1 |
| [AUDIT-UI-02](#audit-ui-02) | P2 | Boutons secondaires, bouton flottant et option choisie paraissent éteints ; en sombre, les deux plus grosses parts de la paie ont la même luminosité | 3.1 |
| [AUDIT-UI-03](#audit-ui-03) | P2 | Kit d'interface contourné : hauteur des boutons corrigée à la main 89 fois, champs montant et fonds de carte recopiés | 3.2 |
| [AUDIT-UI-04](#audit-ui-04) | P2 | Le même élément change de forme d'un écran à l'autre : titres de feuille, carte du chiffre principal, survol | 3.2 |
| [AUDIT-UI-05](#audit-ui-05) | P2 | Pastilles, rayons et retraits différents pour le même élément | 3.2 |
| [AUDIT-UI-06](#audit-ui-06) | P2 | Signes et arrondis incohérents : « -0 € », « +0 € », « en hausse de 0 € », deux signes moins différents, parts qui font 101 % | 3.3 |
| [AUDIT-UI-07](#audit-ui-07) | P2 | Le même argent s'écrit de trois façons, parfois sur un même écran | 3.3 |
| [AUDIT-UI-08](#audit-ui-08) | P2 | Typographie : signes et unités seuls en début de ligne | 3.3 |
| [AUDIT-UI-09](#audit-ui-09) | P2 | Échéance à l'Accueil arrondie à l'euro alors que le montant exact est enregistré | 3.3 |
| [AUDIT-UI-10](#audit-ui-10) | P2 | Alertes de placement : « l'Linxea Spirit » au lieu de « le Linxea Spirit » | 3.3 |
| [AUDIT-UI-11](#audit-ui-11) | P2 | Jalons : « 100 % » alors que le jalon n'est pas atteint | 3.3 |
| [AUDIT-UI-12](#audit-ui-12) | P2 | Barres du taux d'épargne : cibles qui se recouvrent, retraits dessinés vers le haut, aucun repère d'échelle | 3.4 |
| [AUDIT-UI-13](#audit-ui-13) | P2 | Évolution : la courbe or se lit comme « capital des parents » alors qu'elle montre le total, et le tableau s'allonge sans fin | 3.4 |
| [AUDIT-UI-14](#audit-ui-14) | P2 | 320 px de vide à la fin de chaque écran du téléphone | 3.5 |
| [AUDIT-UI-15](#audit-ui-15) | P2 | Tout est une carte bordée de même poids : l'œil ne sait pas où se poser, et l'ensemble rappelle un gabarit | 3.2 |
| [AUDIT-UI-18](#audit-ui-18) | P2 | Dons : un nom d'association un peu long cache le montant | 4.2 |
| [AUDIT-UI-19](#audit-ui-19) | P2 | Notification à l'écran : l'information porte l'icône de réussite, et un long nom d'un seul tenant déborde | 3.2 |
| [AUDIT-UI-21](#audit-ui-21) | P2 | Types de compte affichés avec leur valeur enregistrée au lieu de leur nom | 3.6 |
| [AUDIT-UI-22](#audit-ui-22) | P2 | Plan solo : montant négatif accepté, champ figé, détail illisible sur téléphone | 1.2 |
| [AUDIT-UI-23](#audit-ui-23) | P2 | Mes comptes : aucun état vide, un tableau sans lignes quand il n'y a pas de compte | 3.8 |
| [AUDIT-UI-24](#audit-ui-24) | P2 | Actualiser : deux boutons d'enregistrement, et une barre flottante qui ignore la zone de gestes du téléphone | 3.8 |
| [AUDIT-UI-25](#audit-ui-25) | P2 | Envies : « 0 € » pour une catégorie sans prix, et la même phrase répétée sur chaque ligne | 4.4 |
| [AUDIT-UI-16](#audit-ui-16) | P3 | Sur ordinateur, l'app est une seule colonne étirée | 3.9 |
| [AUDIT-UI-17](#audit-ui-17) | P3 | Le bouton « Mouvement » recouvre du contenu, et « Plus » s'allume au lieu de dire où l'on est | 3.5 |
| [AUDIT-UI-20](#audit-ui-20) | P3 | Petites finitions des feuilles | 3.2 |
| [AUDIT-UI-26](#audit-ui-26) | P3 | Sélecteur à segments : sur un écran de 320 ou 360 px, il touche le bord de sa carte ou en dépasse | 3.2 |

<a id="audit-ui-01"></a>

#### AUDIT-UI-01 · `[P2 - Craft & Polish Pro]` · L'ambre a six sens différents : argent des parents, alerte, joker, jalon, gain estimé, épargne projets

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.1) : le rôle « tertiaire » a disparu, remplacé par `attention` (orange) et `projects` (bleu) ; l'or ne reste que dans dix fichiers qui parlent des parents, un conseil n'a plus de couleur, un retrait voulu ou un virement fixe s'écrit en encre normale (`src/lib/movementTone.ts`). Protégé par `src/components/paletteGuard.test.ts` (« un rôle, un sens »), `src/lib/themeTokens.test.ts` et `src/lib/movementTone.test.ts` · **Lot** : 3.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/theme/m3.css:88`, `src/theme/m3.css:100`, `src/theme/m3.css:137`, `src/theme/m3.css:149`, `src/components/pilot/BookletFill.tsx:37`, `src/components/pilot/PayBar.tsx:17`, `src/components/ErrorBoundary.tsx:107`, `src/components/QuickAddModal.tsx:281`, `src/components/need/NeedMoneySheet.tsx:225`, `src/components/PayChecklist.tsx:281`, `src/components/pilot/PayReceivedSheet.tsx:466`, `src/components/Wishes.tsx:149`, `src/components/FiscalWatchCard.tsx:133`, `src/components/dashboard/SavingsCard.tsx:135`, `src/components/pilot/BudgetWaterfall.tsx:9`, `src/components/SeasonMark.tsx:23`, `src/components/ParentalShare.tsx:89`, `src/components/update/AccountUpdateRow.tsx:123`, `src/components/update/AccountUpdateRow.tsx:180`, `src/components/Payslips.tsx:147`, `src/components/Payslips.tsx:201`, `src/components/AssistantPilot.tsx:360`, `src/components/AssistantPilot.tsx:532`, `src/components/AssistantPilot.tsx:585`, `src/components/motivation/PayReviewCard.tsx:29`, `src/components/motivation/GoodMonthsCard.tsx:51`, `src/components/SplitProjectionCard.tsx:86`, `src/components/TaxReturnHelper.tsx:24`, `src/components/capture/CaptureReader.tsx:95`, `src/components/AccountsView.tsx:139`, `src/components/accounts/AccountDetails.tsx:88`
- **Preuve** : --md-tertiary: #795900 et --md-parents: #795900 (clair) ; #f9bd22 pour les deux (sombre). Même teinte pour : capital des parents, épargne projets, conseil, erreur d'écran, « Prix à compléter », barre sélectionnée. BudgetWaterfall écrit les virements fixes en text-loss (rouge), LowPointCard:47 et AdvancesCard:54 les laissent neutres.
- **Conséquence** : Dans Pilotage › Ce mois, le segment ambre veut dire « épargne projets ». Dans Réglages › Épargne, sur le même écran, la même teinte veut dire « Parents ». Un loyer de 800 € payé normalement est rouge dans « Comment c'est calculé », comme une perte.
- **Cause racine** : Le rôle métier « parents » est un simple double du rôle tertiaire, qui sert aussi de couleur d'accent et d'avertissement.
- **Remédiation cible** : Écrire une table des sens (épargne, projets, parents, conseil, avertissement, erreur) avec un rôle par sens. Réserver l'ambre aux parents, donner une teinte propre aux projets, un rôle « warning » distinct, et des conseils sur fond neutre avec icône. Rouge seulement pour une perte, un découvert ou une erreur. Sortir #fbbf24 de SeasonMark vers un jeton.
- **Tests attendus** : Test de garde : deux rôles métier n'ont pas la même valeur ; interdiction de bg-tertiary et text-tertiary hors du kit.
- **Nuance** : L'or des parents est une règle écrite (ParentalShare.tsx:4) et testée : le défaut n'est pas là, mais dans l'emploi du même or pour les alertes et les gains estimés. Le rouge des virements fixes est un second sujet, traité dans le même lot.
- **Constats réunis ici** :
  - *L'ambre signifie à la fois « argent des parents », alerte, joker, jalon et épargne projets* — --md-tertiary: #795900 et --md-parents: #795900 (identiques, comme leurs containers et leur version sombre). Dans la zone : 24 usages de tertiary et 2 de parents. ParentalShare et RestitutionPanel utilisent tertiary, AccountForm:250 et AccountDetails:88 utilisent parents.<br>
    Remédiation : Fixer les sens : parents = rôle parents partout ; alerte = nouveau rôle warning distinct ; joker, jalon et référence = secondaire ou neutre avec icône ; épargne projets = teinte propre des graphiques. Écrire la règle dans m3.css et la garder par le lint.
  - *Parents et alerte ont exactement la même couleur* — clair : --md-tertiary: #795900 et --md-parents: #795900 (conteneurs : #ffdf9f tous les deux)<br>
    sombre : --md-tertiary: #f9bd22 et --md-parents: #f9bd22<br>
    Remédiation : Donner aux parents une teinte propre dans la palette générée, claire et sombre. Réserver le doré à une seule idée (à revérifier). Montrer les sorties normales en couleur de texte neutre, le rouge restant aux pertes de valeur.

<a id="audit-ui-02"></a>

#### AUDIT-UI-02 · `[P2 - Craft & Polish Pro]` · Boutons secondaires, bouton flottant et option choisie paraissent éteints ; en sombre, les deux plus grosses parts de la paie ont la même luminosité

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.1) : texte des boutons secondaires et des options choisies à 9,7 en clair et 7,2 en sombre (4,6 avant), bouton flottant à 7,1 ; dans la barre de la paie, les virements fixes sont gris, l'épargne verte, les projets bleus et hachurés. Protégé par `src/lib/appearance.test.ts` (7 au moins pour les boutons, 1,5 au moins entre deux parts voisines, dans les 18 thèmes, en clair et en sombre) et `src/lib/themeTokens.test.ts` · **Lot** : 3.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/theme/m3.css:1`, `src/components/ui/SegmentedButton.tsx:1`, `src/components/Button.tsx:30`, `src/components/pilot/PayBar.tsx:15`, `src/components/pilot/PayBar.tsx:16`, `src/theme/m3.css`, `src/components/RestitutionPanel.tsx:136`, `src/components/year/YearInReviewCard.tsx:65`, `src/components/QuickAddFab.tsx`
- **Preuve** : Contrastes calculés depuis m3.css : on-secondary-container sur secondary-container 4,59 (clair) et 4,57 (sombre), contre 9,34 pour le texte secondaire sur une carte. secondary contre primary : 1,98 en clair, 1,00 en sombre.<br>
  Captures : « Patrimoine » (choisi) est plus pâle que « Charges fixes » (non choisi) ; « Je l'achète », « Voir vos jalons », « Ouvrir la clôture » semblent désactivés.
- **Conséquence** : Sur Évolution, l'œil lit « Charges fixes » comme l'onglet actif parce que son texte est le plus contrasté. En thème sombre, « Virements fixes » et « Épargne » sont deux verts pâles que seul un petit écart de teinte distingue : une personne qui voit mal les couleurs ne peut pas relier la barre à la légende.
- **Cause racine** : Palette générée au minimum réglementaire (4,5) pour les conteneurs, et parts de la paie prises dans la même famille de vert.
- **Remédiation cible** : Assombrir on-secondary-container (viser 7) pour tous les boutons secondaires et segments choisis. Dans PayBar, donner aux virements fixes un gris neutre et garder le vert à l'épargne seule. Ajouter un motif ou une étiquette directe sur les segments larges.
- **Tests attendus** : Compléter le test de contraste : au moins 7 pour les conteneurs de boutons, au moins 1,5 de luminosité entre deux segments voisins, dans les deux thèmes.
- **Nuance** : Tous ces textes passent le minimum légal de 4,5 : c'est un choix de finition, pas une illisibilité. Les boutons pleins (blanc sur #003b1b) ne sont pas concernés. L'état choisi porte aussi une coche. La barre de paie est accompagnée d'une légende chiffrée dans le même ordre.
- **Constats réunis ici** :
  - *Boutons pleins et tonals ton sur ton : l'action se lit comme désactivée* — Contrastes calculés sur m3.css, clair : texte #516855 sur secondary-container #cce7ce = 4,59 ; texte #87c695 sur primary-container #14532d = 4,57. Texte courant : 8,89. Sombre : 4,57 et 4,57.<br>
    Remédiation : Régler le générateur pour viser au moins 7 sur les paires on-container / container (texte plus foncé en clair, plus clair en sombre). Garder le gris effacé pour le seul état désactivé.

<a id="audit-ui-03"></a>

#### AUDIT-UI-03 · `[P2 - Craft & Polish Pro]` · Kit d'interface contourné : hauteur des boutons corrigée à la main 89 fois, champs montant et fonds de carte recopiés

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : `Button` et `Chip` font 48 px au téléphone sans surcharge, et grandissent avec leur texte ; champ montant unique `AmountField` ; les 108 corrections de hauteur ont disparu, le lint les refuse. Tests : `src/components/ui/kit.test.tsx`, `src/components/kitGuard.test.ts`, `src/components/Dialog.test.tsx` · **Lot** : 3.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/QuickAddModal.tsx:218`, `src/components/advances/AdvanceSheet.tsx:49`, `src/components/need/NeedMoneySheet.tsx:142`, `src/components/pilot/PayReceivedSheet.tsx:162`, `src/components/MovedNotice.tsx:66`, `src/components/dashboard/HomeCards.tsx:28`, `src/components/AppLockScreen.tsx:256`, `src/components/PayChecklist.tsx:231`, `src/components/pilot/PayReceivedSheet.tsx:148`, `src/components/pilot/PayReceivedSheet.tsx:491`, `src/components/dashboard/HomeMore.tsx:104`, `src/components/FiscalCalendar.tsx:33`, `src/components/pilot/Disclosure.tsx:37`, `src/components/Button.tsx:42`, `src/components/Button.tsx`, `src/components/motivation/MilestonesSheet.tsx:64`, `src/components/motivation/PayReviewCard.tsx:87`, `src/components/motivation/GoodMonthsCard.tsx:95`, `src/components/RestitutionPanel.tsx:115`, `src/components/AssistantPilot.tsx:493`, `src/components/year/YearInReviewCard.tsx:79`
- **Preuve** : Titres de feuilles : text-xl (AdvanceSheet, NeedMoney, rituel), text-2xl (Mouvement, partage), text-[22px] (MovedNotice, nouveautés), text-[28px] (bienvenue), text-2xl font-bold (verrou). « max-sm:h-12 » écrit sur 89 lignes de composants alors que Button size="sm" l'a déjà. Le même champ montant (« w-24 h-12 sm:h-10 px-2 … ») est copié trois fois. Le fond de carte est réécrit dans FiscalCalendar, FiscalWatchCard et Disclosure.
- **Conséquence** : Passer de « Mouvement » à « J'ai besoin d'argent » (un lien relie les deux feuilles) change la taille du titre de 24 à 20 px. Un bouton où la classe a été oubliée fait 40 px à côté d'un voisin de 48 px.
- **Cause racine** : Pas de composant SheetHeader ni de champ montant compact dans le kit, et une hauteur par défaut pensée pour l'ordinateur.
- **Remédiation cible** : Button md : h-12 sm:h-10 par défaut, puis suppression des 89 surcharges. Ajouter SheetHeader (titre, sous-titre, fermeture, taille unique), AmountField compact et une variante « ligne » de Card. Trois tailles de titre au plus : écran 28, feuille 22, carte 16.
- **Tests attendus** : Test de garde sur le code : aucun h2 de feuille hors SheetHeader, aucun « max-sm:h-12 » sur Button.
- **Nuance** : 89 occurrences dans les composants hors tests. Quelques-unes sont sur des puces ou des champs, pas sur Button. La zone à toucher reste de 48 px : défaut d'aspect et d'entretien.
- **Constats réunis ici** :
  - *Bouton du kit à 40 px, corrigé à la main 108 fois* — grep dans src/components et src/app : 89 max-sm:h-12, 16 h-12!, 1 max-md:h-12!, 2 pointer-coarse:h-12.<br>
    mobile-clair-update.png : « Lire un relevé » et « Tout enregistrer » à 40 px, « Tout est inchangé » à 48 px sur le même écran.<br>
    Remédiation : Mettre max-sm:h-12 dans la taille par défaut de Button (et Chip), prévoir une taille explicite « compacte » pour les cas voulus, retirer les 108 corrections et interdire h-\* dans className par le lint.

<a id="audit-ui-04"></a>

#### AUDIT-UI-04 · `[P2 - Craft & Polish Pro]` · Le même élément change de forme d'un écran à l'autre : titres de feuille, carte du chiffre principal, survol

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : `SheetHeader` dans toutes les feuilles (titre de 22 px, une place pour la croix, focus sur le titre à l'ouverture) ; `HeroCard` pour le chiffre principal ; un seul survol, 8 % ; tailles déclarées en rem dans `src/index.css`, valeurs arbitraires refusées par le lint. Tests : `src/components/kitGuard.test.ts`, `src/components/Modal.test.tsx` · **Lot** : 3.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/SoloWelcome.tsx:25`, `src/components/ask/AskPecule.tsx:97`, `src/components/capture/CaptureReader.tsx:89`, `src/components/motivation/MilestonesSheet.tsx:24`, `src/components/WhatsNew.tsx:49`, `src/components/year/YearInReviewSheet.tsx:52`, `src/components/year/YearShareSheet.tsx:55`, `src/components/agenda/CalendarSheet.tsx:20`, `src/components/wishes/WishCategoriesSheet.tsx:58`, `src/components/wishes/WishSheet.tsx:65`, `src/components/year/YearClosingSheet.tsx:491`, `src/components/year/YearStory.tsx:43`, `src/components/Dashboard.tsx:436`, `src/components/Yield.tsx:335`, `src/components/Simulator.tsx:271`, `src/components/BottomNav.tsx:51`, `src/components/rates/RateChangesSheet.tsx:93`, `src/components/settings/TrustedPageSheet.tsx:34`, `src/components/StatementImport.tsx:363`, `src/components/glossary/GlossarySheet.tsx:25`, `src/components/AccountsView.tsx:133`, `src/components/settings/SettingsCard.tsx:68`, `src/components/Agenda.tsx:85`
- **Preuve** : 28 px (SoloWelcome), 24 px (AskPecule, CaptureReader), 22 px (4 feuilles), 20 px (4 feuilles), 16 px (YearStory). Tailles arbitraires text-[28px], text-[22px], text-[44px], text-[32px]. Croix : -mr-3, -mr-3 -mt-2, -m-3 ; marges p-4 sm:p-6, p-6 ou p-0.
- **Conséquence** : « Mettre dans Google Agenda » (20 px), « Lire un relevé » (24 px) et « Vos jalons » (22 px) s'ouvrent depuis des écrans voisins : le titre change de taille et la croix de place à chaque fois.
- **Cause racine** : Modal ne fournit que le contenant ; chaque feuille réécrit son en-tête.
- **Remédiation cible** : Créer SheetHeader (titre, icône facultative, sous-titre, croix) dans components/ui, avec une seule taille (22 px, titre Material « large »), et rendre SheetFooter systématique. Déclarer les tailles dans @theme et interdire text-[…] au lint.
- **Tests attendus** : Test qui parcourt les feuilles : un seul composant d'en-tête, focus sur le titre à l'ouverture.
- **Nuance** : Compte sur toute l'app : 14 titres de feuille en text-2xl, 9 en text-xl, 3 en text-lg, 2 en text-base, plus quelques tailles arbitraires. YearStory est une vue plein écran, à compter à part.
- **Constats réunis ici** :
  - *Direction artistique : la même chose n'a pas la même forme d'un écran à l'autre* — Carte du chiffre principal : elevated (Accueil), filled (Rendement), outlined (Et si).<br>
    Titre de feuille : text-2xl (5 fenêtres), text-xl (2), text-base (1).<br>
    Survol : on-surface à 4 % (AccountsView, Dashboard, TodoList), 5 % (SettingsCard), 8 % (Agenda, Chip, IconButton).<br>
    Remédiation : Créer HeroCard (chiffre principal, une seule apparence) et SheetHeader (titre, croix, taille unique), et les utiliser partout. Une seule valeur de survol, dans une classe partagée. Regrouper les Paramètres en trois ou quatre familles titrées.

<a id="audit-ui-05"></a>

#### AUDIT-UI-05 · `[P2 - Craft & Polish Pro]` · Pastilles, rayons et retraits différents pour le même élément

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : `Badge` est la seule pastille ; un seul rayon pour les cartes ; listes posées à même la page, alignées sur leur titre. Tests : `src/components/ui/kit.test.tsx`, `src/components/kitGuard.test.ts` · **Lot** : 3.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/TaxReturnHelper.tsx:72`, `src/components/TaxReturnHelper.tsx:62`, `src/components/Payslips.tsx:200`, `src/components/Subscriptions.tsx:188`, `src/components/year/YearInReviewCard.tsx:71`, `src/components/year/YearInReviewCard.tsx:65`, `src/components/accounts/AccountDetails.tsx:83`, `src/components/motivation/PayReviewCard.tsx:46`
- **Preuve** : Pastille d'état : rounded-full (TaxReturnHelper), rounded-sm h-6 (Payslips, Subscriptions), rounded-sm sans hauteur (AccountDetails), rounded-lg (YearInReviewCard), h-8 (PayReviewCard). Carte rounded-3xl contre rounded-2xl ailleurs.<br>
  Captures : titre de carte à 37 px du bord, lignes de liste dessous à 33 px (Abonnements, Envies) ; montant à droite 4 px plus loin que le contenu.
- **Conséquence** : Dans Abonnements, « Musique » n'est pas aligné sous « Vos abonnements ». Trois formes de pastille se croisent entre Fiches de paie, Impôts et Évolution.
- **Cause racine** : Aucun composant Badge dans le kit ; ListItem a un retrait de 16 px, Card de 20 px.
- **Remédiation cible** : Ajouter Badge au kit (une forme, une hauteur, variantes de sens) et l'imposer. Aligner le retrait de ListItem sur celui de Card. Une seule valeur de rayon pour les cartes.
- **Tests attendus** : Test du kit pour Badge ; test visuel de l'alignement titre / première ligne.

<a id="audit-ui-06"></a>

#### AUDIT-UI-06 · `[P2 - Craft & Polish Pro]` · Signes et arrondis incohérents : « -0 € », « +0 € », « en hausse de 0 € », deux signes moins différents, parts qui font 101 %

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : `formatEUR` et `formatSignedEUR` décident du signe sur la valeur écrite (`shownSign`), avec le seul signe « − » ; `DeltaBadge` dit « stable » quand l'écart écrit vaut zéro ; `approxEUR` garde les centimes sous un euro ; `wholeShares` répartit des parts qui totalisent 100. Tests : `src/lib/amountRules.test.ts`, `src/components/ui/ui.test.tsx`, `src/components/dashboard/SavingsCard.test.tsx` · **Lot** : 3.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/format.ts:29`, `src/components/ui/DeltaBadge.tsx:19`, `src/components/dashboard/SavingsCard.tsx:37`, `src/components/dashboard/SavingsCard.tsx:71`, `src/components/dashboard/HomeMore.tsx:69`, `src/components/dashboard/AvailabilityBar.tsx:27`, `src/lib/format.ts:29-39`, `src/lib/yearReview.ts:168`, `src/lib/chartData.ts:43`, `src/components/ui/DeltaBadge.tsx:21`, `src/components/update/AccountUpdateRow.tsx:133`
- **Preuve** : Sortie :<br>
  formatEUR(-500,0) « -500 € » U+002D | formatSignedEUR(-500,0) « −500 € » U+2212<br>
  formatSignedEUR(0.3,0) « +0 € » | (-0.3,0) « −0 € »<br>
  [badge] « +0 € sur 30 jours » + lecteur d'écran « en hausse de 0 € » / « −0 € en baisse de 0 € »<br>
  [carte] 499,60 € épargnés : « 500 € / 773 € » puis « Bon mois dès 500 € : encore 0 € »<br>
  [dispo] 335 / 335 / 330 € : 34 % + 34 % + 33 % = 101 %
- **Conséquence** : Avec 499,60 € épargnés, la carte affiche 500 €, dit qu'il faut 500 € pour un bon mois et qu'il manque encore 0 €. Avec 30 centimes d'intérêts, le badge vert annonce une hausse de 0 €.
- **Cause racine** : Le sens (hausse, atteint) est décidé sur la valeur exacte et le texte sur la valeur arrondie. Deux fonctions de format n'emploient pas le même signe moins.
- **Remédiation cible** : Décider du sens sur la valeur arrondie à l'affichage (une variation arrondie à 0 est « stable »). Sous un euro restant, afficher les centimes (« encore 0,40 € »). Même signe U+2212 dans formatEUR. Répartir les pourcentages pour qu'ils totalisent 100.
- **Tests attendus** : Table de cas dans format.test.ts, DeltaBadge à 0,30 €, savingsGauge à 499,60 €, availabilityShares avec trois parts.
- **Nuance** : src/lib/chartData.ts:43 n'est pas concerné : la différence y est déjà arrondie et un écart nul s'écrit « est restée à ».
- **Constats réunis ici** :
  - *Montants proches de zéro et négatifs : « -0 € », « +0 € » et deux signes moins différents* — Mesure : formatEUR(-0.3, 0) → « -0 € » ; formatEUR(-0.004) → « -0 € » ; formatSignedEUR(0.3, 0) → « +0 € » ; formatEUR(-250) → « -250 € » (trait d'union) contre formatSignedEUR(-250) → « −250 € » (signe moins).<br>
    Remédiation : Arrondir d'abord, ramener zéro négatif à zéro, puis poser le signe « − » dans les deux fonctions.
  - *Une hausse de 0,40 € s'affiche « +0 € » dans Actualiser* — Mesure : 0.4 → « +0 € », lu « en hausse de 0 € » ; -0.4 → « −0 € » ; 0.6 → « +1 € »<br>
    Remédiation : Ajouter une prop decimals à DeltaBadge, la passer à 2 dans Actualiser (soldes affichés au centime), et afficher « stable » si l'arrondi donne 0.

<a id="audit-ui-07"></a>

#### AUDIT-UI-07 · `[P2 - Craft & Polish Pro]` · Le même argent s'écrit de trois façons, parfois sur un même écran

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : règle écrite en tête de `formatEUR` ; `DataTable` choisit les centimes pour toute la colonne (`amount`), `SameDecimals` pour une liste ; `NumberInput` écrit « 90,80 ». Tests : `src/components/ui/ui.test.tsx`, `src/components/NumberInput.test.tsx`, `e2e/typography.spec.ts` (même solde sur Mes comptes, Parents et Rendement) · **Lot** : 3.3 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/lib/format.ts:29`, `src/components/AccountTotal.tsx:17`, `src/components/AccountsView.tsx:151`, `src/components/Yield.tsx:301`, `src/components/NumberInput.tsx:19`, `src/components/ParentalShare.tsx:117`, `src/components/RestitutionPanel.tsx:171`, `src/components/AccountTotal.tsx`, `src/components/AssistantPilot.tsx:600`
- **Preuve** : Mesure-divers : 250 € / 204,35 € / 95,07 € | 8 200 € | 8 200,00 €<br>
  node : (90.8).toLocaleString('fr-FR', { maximumFractionDigits: 2 }) → « 90,8 »
- **Conséquence** : Dans une même colonne de Rendement : 250 €, 204,35 €, 95,07 €. Les virgules ne s'alignent pas et la comparaison à l'œil est faussée. Sur ordinateur, Mes comptes écrit 8 200 € puis « Total banque : 15 200,00 € » juste dessous. Un champ de saisie affiche « 90,8 » pour 90,80 €, alors que format.ts promet « jamais 13,5 € ».
- **Cause racine** : Le format « auto » décide ligne par ligne, et NumberInput a son propre format sans minimum de décimales.
- **Remédiation cible** : Une règle par usage : centimes partout ou nulle part dans une colonne (DataTable décide pour toute la colonne), euro rond pour les estimations, centimes pour un solde de banque. NumberInput : deux décimales pour les euros dès qu'il y a des centimes.
- **Tests attendus** : DataTable : une colonne qui contient 204,35 € affiche 250,00 €. NumberInput.test : 90,8 s'affiche « 90,80 ».
- **Nuance** : « Centimes seulement s'il y en a » est un choix écrit dans le code ; le défaut est qu'il n'est pas suivi partout.
- **Constats réunis ici** :
  - *Le même montant change d'arrondi sur un même écran* — mobile-clair-parental.png : « 8 200 € » et juste dessous « Total banque : 15 200,00 € » ; « environ 10 mois à 773,34 € par mois » puis « Épargne par mois 773 € ».<br>
    Pilotage : 820,99 € dans la carte, 821 € dans le panneau « Virements fixes ».<br>
    Remédiation : Écrire la règle : soldes et mouvements au centime seulement si nécessaire ; projections, moyennes et rythmes à l'euro. La porter par deux composants (solde, estimation) plutôt que par une prop.

<a id="audit-ui-08"></a>

#### AUDIT-UI-08 · `[P2 - Craft & Polish Pro]` · Typographie : signes et unités seuls en début de ligne

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : les textes de la page reçoivent leurs espaces insécables dans le JSX de l'app (`src/jsx`, `src/lib/typography.ts`) : aucune phrase à retoucher, aucune règle à retenir ; `formatRate` rend une espace insécable. Tests : `src/lib/typography.test.ts`, `src/jsx/jsx.test.tsx`, `e2e/typography.spec.ts` (320, 360 et 412 px) · **Lot** : 3.3 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/agenda.ts:115`, `src/components/Yield.tsx:340`, `src/components/Donations.tsx:166`, `src/components/Donations.tsx:246`
- **Preuve** : Captures en 412 px : « Livret A, LDDS, LEP / : reportez », « Rythme actuel / : ≈ 652,78 € », « dans la limite de 20 / % du revenu », « au lieu de 66 / %. »
- **Conséquence** : Sur le Pixel 8, plusieurs phrases vont à la ligne juste avant un « : » ou un « % ». Un chiffre se retrouve séparé de son unité.
- **Cause racine** : Les textes écrits dans le code utilisent des espaces ordinaires. Seuls les montants formatés ont une espace insécable.
- **Remédiation cible** : Espaces insécables avant « : ; ? ! % € » et dans « », via une fonction de texte partagée ou une correction en une passe, avec une règle ESLint sur les textes affichés.
- **Tests attendus** : Garde-fou de code : aucun texte affiché ne contient une espace ordinaire avant « % » ou « : ».
- **Nuance** : formatRate (src/lib/format.ts) met lui aussi un espace ordinaire avant « % » : le corriger là règle déjà tous les taux affichés.

<a id="audit-ui-09"></a>

#### AUDIT-UI-09 · `[P2 - Craft & Polish Pro]` · Échéance à l'Accueil arrondie à l'euro alors que le montant exact est enregistré

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : l'échéance s'écrit avec ses centimes. Test : `src/lib/home.test.ts` · **Lot** : 3.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/homeTodos.ts:234`, `src/lib/homeTodos.ts:187`
- **Preuve** : Mesure : échéance de 50,50 € → « Échéance du 5 janvier : Virement auto, +51 € sur Livret A ». Les tâches voisines (l.243 et l.290) montrent les centimes.
- **Conséquence** : Un virement automatique de 50,50 € s'affiche « +51 € » ; « Enregistrer » ajoute 50,50 €. L'utilisateur valide un montant qui n'est pas celui affiché.
- **Cause racine** : Formatage « arrondi à l'euro », prévu pour les estimations, appliqué à un montant exact à valider.
- **Remédiation cible** : Utiliser formatEUR(montant), qui n'affiche les centimes que s'il y en a.
- **Tests attendus** : home.test.ts : échéance de 50,50 € affichée « +50,50 € », échéance de 50 € affichée « +50 € ».

<a id="audit-ui-10"></a>

#### AUDIT-UI-10 · `[P2 - Craft & Polish Pro]` · Alertes de placement : « l'Linxea Spirit » au lieu de « le Linxea Spirit »

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : les deux alertes passent par `elideLe`. Test : `src/lib/alerts.test.ts` · **Lot** : 3.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/alerts.ts:193`, `src/lib/alerts.ts:230`
- **Preuve** : Mesure : « Votre Livret A sera plein vers mai 2027 : prévoyez la suite sur l'Linxea Spirit. »
- **Conséquence** : Toute assurance vie dont le nom commence par une consonne donne une phrase fautive dans une alerte de l'Accueil ; un PEA nommé « Avenir » donne à l'inverse « le Avenir ».
- **Cause racine** : L'article est choisi d'après le type du compte, pas d'après son nom, alors que elideLe (déjà importé, utilisé l.148 et l.248) le fait.
- **Remédiation cible** : Remplacer les deux expressions par elideLe(nom).
- **Tests attendus** : alerts.test.ts : « Linxea Spirit » donne « le Linxea Spirit », « Assurance vie » donne « l'Assurance vie ».

<a id="audit-ui-11"></a>

#### AUDIT-UI-11 · `[P2 - Craft & Polish Pro]` · Jalons : « 100 % » alors que le jalon n'est pas atteint

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.3) : `progressPct` arrondit vers le bas et s'arrête à 99 tant que le but n'est pas atteint ; aussi pour le remplissage des livrets et les jauges. Tests : `src/lib/amountRules.test.ts`, `src/components/motivation/motivationCards.test.tsx` · **Lot** : 3.3 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/motivation/GoodMonthsCard.tsx:92`, `src/components/motivation/MilestonesSheet.tsx:33`
- **Preuve** : Math.round((next.progress ?? 0) \* 100) dans les deux fichiers.
- **Conséquence** : 24 900 € pour un jalon à 25 000 € : 99,6 % s'affiche « Prochain jalon : 25 000 € 100 % », sans que le jalon soit obtenu.
- **Cause racine** : Arrondi au plus proche pour une progression vers un seuil.
- **Remédiation cible** : Arrondir vers le bas et plafonner à 99 tant que le jalon n'est pas atteint, dans une fonction commune. Mieux : « encore 100 € ».
- **Tests attendus** : Progression 0,996 non atteinte → 99 % ; atteinte → pas de pourcentage.

<a id="audit-ui-12"></a>

#### AUDIT-UI-12 · `[P2 - Craft & Polish Pro]` · Barres du taux d'épargne : cibles qui se recouvrent, retraits dessinés vers le haut, aucun repère d'échelle

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.4) : chaque barre occupe toute sa part de la largeur et répond d'un bord à l'autre ; ligne de zéro, objectif en pointillé, valeur écrite sur le mois en cours ou choisi. · **Lot** : 3.4 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/dashboard/SavingsCard.tsx:125`, `src/components/dashboard/SavingsCard.tsx:129`, `src/components/dashboard/SavingsCard.tsx:135`, `src/components/dashboard/SavingsCard.tsx:145`, `src/index.css:137`, `e2e/display.spec.ts:164`
- **Preuve** : flex-1 avec gap-1 : à 12 barres sur un écran de 412 px, il reste (338 − 44) / 12 = 24,5 px par barre. La règle tactile ajoute à chaque bouton une zone de 48 px, peinte par-dessus le bouton précédent : la barre suivante prend 7,7 px, soit le tiers droit de chaque barre.<br>
  Hauteur = Math.abs(rate) ; sortie pour −15 % : « w-full rounded-t-xs bg-loss 60% ». Le test e2e accepte « un autre contrôle voisin » et ne voit donc pas le problème.
- **Conséquence** : Toucher le tiers droit de la barre d'octobre ouvre novembre. Un mois à −300 € apparaît comme une barre rouge montante, plus haute qu'un mois à +5 %. Sur la capture mobile-clair-dashboard, huit barres pleines de même hauteur forment un bloc vert, sans valeur, sans ligne d'objectif, et il faut lire trois lignes de légende pour comprendre.
- **Cause racine** : Un bouton par barre, plus étroit que la cible minimale, et un graphique sans ligne de zéro.
- **Remédiation cible** : Une seule surface tactile pour le graphique, qui choisit la barre la plus proche du doigt (la barre garde un bouton pour le clavier). Ligne de zéro avec les retraits vers le bas. Trait de la moyenne ou de l'objectif avec sa valeur, et pourcentage au-dessus de la barre choisie et de la dernière. Réduire la légende à « Touchez un mois ».
- **Tests attendus** : e2e tactile : toucher à 80 % de la largeur de chaque barre sélectionne ce mois-là. Unité : une valeur négative va sous la ligne de zéro.
- **Nuance** : Le recouvrement d'un tiers ne vaut qu'à 12 barres ; avec 9 barres il est d'environ 3 px. Les mois négatifs sont dessinés vers le haut mais en rouge, et la légende le dit.

<a id="audit-ui-13"></a>

#### AUDIT-UI-13 · `[P2 - Craft & Polish Pro]` · Évolution : la courbe or se lit comme « capital des parents » alors qu'elle montre le total, et le tableau s'allonge sans fin

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.4) : votre part en tête, « Total » et « dont vos parents » en légende, valeurs au bout des courbes ; douze mois, puis les plus anciens par année. · **Lot** : 3.4 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/History.tsx:88`, `src/components/History.tsx:170`, `src/components/History.tsx:186`, `src/components/History.tsx:62`
- **Preuve** : Capture ordi-clair-history : la ligne or passe à 36 400 € sur l'axe, la légende or dit « Capital de vos parents 9 500 € ». Aucune étiquette « Total » sur le graphique (seulement dans la bulle). Sur mobile-clair-history, le tableau « Mois par mois » a une ligne de 40 px par mois, sans limite.
- **Conséquence** : En lisant l'axe, on conclut que les parents ont 36 000 €. Après trois ans d'usage, le tableau fera 36 lignes, soit environ 1 450 px à faire défiler avant la clôture et le bilan annuel.
- **Cause racine** : Aires empilées légendées comme des courbes indépendantes, et table rendue en entier.
- **Remédiation cible** : Étiqueter les courbes à leur extrémité (« Total 36 400 € », « Votre part 26 900 € ») et nommer la surface entre les deux « dont vos parents ». Montrer 12 mois, puis « Voir les mois plus anciens », groupés par année. Quand le total est égal à votre part, retirer la colonne en double sur ordinateur.
- **Tests attendus** : History.test : 36 points, 12 lignes au départ ; légende « Total » présente avec capital des parents.
- **Nuance** : Le résumé au-dessus écrit le total avec le capital des parents, et la bulle donne le total. Après la restitution, la bande or ne concernera plus que les mois passés.

<a id="audit-ui-14"></a>

#### AUDIT-UI-14 · `[P2 - Craft & Polish Pro]` · 320 px de vide à la fin de chaque écran du téléphone

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.5) : une seule marge de bas de page, dans `AppShell` (barre, bouton, zone de sécurité) ; 80 px vides au plus sur les 16 écrans et onglets. Tests : `e2e/home-budget.spec.ts` (moins de 96 px partout), `src/components/kitGuard.test.ts` · **Lot** : 3.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/app/AppShell.tsx:137`, `src/app/AppShell.tsx:138`, `src/components/AssistantPilot.tsx:618`, `src/components/Subscriptions.tsx:159`, `src/components/Settings.tsx:217`, `src/components/ParentalShare.tsx:53`, `src/components/Payslips.tsx:139`
- **Preuve** : main pb-40 (160 px) + conteneur pb-20 (80 px) + écran pb-20 (80 px) = 320 px.<br>
  Mesuré sur les captures 412 px : Pilotage finit à 1 028 sur 1 349, Abonnements à 1 948 sur 2 269, Paramètres à 1 602 sur 1 922.
- **Conséquence** : En bas des Abonnements, on fait défiler plus d'un tiers d'écran vide. Sur un écran court comme Pilotage, un écran qui tiendrait presque devient défilable.
- **Cause racine** : Trois marges de bas de page empilées par trois couches.
- **Remédiation cible** : Une seule marge dans AppShell : hauteur de la barre (80 px), du bouton flottant (56 px + 16 px) et zone de sécurité. Retirer pb-20 du conteneur et de tous les écrans.
- **Tests attendus** : Test visuel ou e2e : distance entre le dernier élément et la fin du défilement inférieure à 170 px sur chaque écran.
- **Nuance** : Une partie est nécessaire (barre du bas de 80 px et bouton flottant) : l'excès est d'environ 170 px. Mesuré sur les captures : 183 à 377 px vides selon l'écran.

<a id="audit-ui-15"></a>

#### AUDIT-UI-15 · `[P2 - Craft & Polish Pro]` · Tout est une carte bordée de même poids : l'œil ne sait pas où se poser, et l'ensemble rappelle un gabarit

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : `Section`, sans cadre, pour les listes ; `Card` réservée à ce qui se décide ou se règle ; un seul `HeroCard` par écran ; 37 icônes de titre décoratives retirées. Tests : `src/components/kitGuard.test.ts`, `src/components/ui/kit.test.tsx` · **Lot** : 3.2 · **Effort** : grand · **Vérification** : reproduit

- **Emplacements** : `src/components/ui/Card.tsx:9`, `src/components/Dashboard.tsx:436`, `src/index.css:62`
- **Preuve** : 72 utilisations de `<Card>` dans les écrans, presque toutes en variante « outlined » avec le même en-tête (icône verte, titre 16 px, phrase grise). Relevé des classes : text-sm 467 fois, text-xs 247, text-base 57 ; font-medium 426 ; 122 icônes de titre. Quatre tailles de texte seulement sur une page entière (12, 14, 16, 28), plus le grand chiffre. Accueil : 521 mots et 27 boutons ; Rendement : 682 mots. Espacements de mt-0.5 à mt-6 sans échelle, et deux rayons de même valeur (`--radius-md` et `--radius-lg`, 12 px).
- **Conséquence** : On ouvre l'Accueil : épargne nette, épargne du mois, À faire, routine, bilan, bons mois, échéances et détails ont le même cadre, le même titre et la même marge. Rien ne dit que l'un est un état, l'autre une action et le troisième un souvenir.
- **Cause racine** : La carte sert à la fois à grouper, à titrer et à mettre en avant. Il n'existe pas de composant pour une simple section, ni de règle sur le nombre de cartes par écran.
- **Remédiation cible** : Voir le Plan Directeur (partie 4). En résumé : une seule carte forte par écran (`HeroCard`), des sections sans bordure pour les listes, la carte bordée réservée à ce qui se décide. Icône de titre supprimée partout où elle n'aide pas à reconnaître une ligne.
- **Tests attendus** : Garde de code : au plus une `HeroCard` par écran, aucun `<h2>` ou `<h3>` à la main hors du kit. Captures de référence des écrans principaux, clair et sombre.

<a id="audit-ui-18"></a>

#### AUDIT-UI-18 · `[P2 - Craft & Polish Pro]` · Dons : un nom d'association un peu long cache le montant

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Donations.tsx:186`
- **Preuve** : &lt;p className="text-sm font-medium text-on-surface truncate">{d.organization} · &lt;MoneyText value={d.amount} /> &lt;span>{d.rate} %&lt;/span>&lt;/p>
- **Conséquence** : « Fondation Abbé Pierre pour le logement des défavorisés · 20 € 75 % ». À côté des deux boutons Modifier et Supprimer, il reste environ 250 px sur un téléphone de 412 px, soit à peu près 32 caractères. La ligne coupe après « logement… » : le montant et le taux, seules informations utiles, ne s'affichent pas et rien ne permet de les voir.
- **Cause racine** : Nom, montant et taux partagent une seule ligne tronquée, au lieu du composant ListItem de l'app, qui réserve une place au montant.
- **Remédiation cible** : Utiliser ListItem : nom sur deux lignes au plus, montant dans la zone de droite (jamais tronqué), taux et date en seconde ligne. Regrouper Modifier et Supprimer dans OverflowMenu.
- **Tests attendus** : Donations.test : le montant est hors de l'élément tronqué. Capture mobile avec un nom de 150 caractères.
- **Nuance** : Largeur estimée, non mesurée. Le montant reste visible en touchant « Modifier » et dans l'export CSV.

<a id="audit-ui-19"></a>

#### AUDIT-UI-19 · `[P2 - Craft & Polish Pro]` · Notification à l'écran : l'information porte l'icône de réussite, et un long nom d'un seul tenant déborde

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : une icône par sens, aucune coche pour une suppression ; le message rétrécit et se coupe à trois lignes, « Annuler » reste visible à 360 px avec un nom de 150 caractères d'un seul tenant. Tests : `src/components/Toast.test.tsx`, `e2e/wishes.spec.ts` · **Lot** : 3.2 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Toast.tsx:104`, `src/components/Toast.tsx:105`
- **Preuve** : t.kind === 'error' ? &lt;AlertCircle/> : &lt;CheckCircle2/> ; &lt;span className="flex-1">{t.message}&lt;/span> sans min-w-0 ni break-words.
- **Conséquence** : « Mouvement supprimé » et une simple information affichent la même coche verte qu'un enregistrement réussi. Un compte nommé avec une longue référence sans espace pousse « Annuler » hors de l'écran, donc la suppression n'est plus annulable.
- **Cause racine** : Le type info n'a pas de rendu propre ; un élément flexible ne rétrécit pas sous la largeur de son plus long mot.
- **Remédiation cible** : Icône Info pour info, aucune icône de réussite pour une suppression. min-w-0 et break-words sur le message, trois lignes au plus.
- **Tests attendus** : Toast.test : icône par type ; test visuel avec un nom de 150 caractères sans espace, « Annuler » visible à 360 px.
- **Nuance** : Le débordement demande un nom de compte d'un seul tenant plus large que l'écran : très rare, non reproduit. L'icône est le défaut courant.

<a id="audit-ui-21"></a>

#### AUDIT-UI-21 · `[P2 - Craft & Polish Pro]` · Types de compte affichés avec leur valeur enregistrée au lieu de leur nom

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : les types de compte viennent d'`ACCOUNT_TYPE_LABELS` (`src/lib/accountTypeNames.ts`), et ne s'écrivent à côté du nom que s'il ne les dit pas. Tests : `accountTypeNames.test.ts`, `AccountForm.test.tsx`, `FiscalCalendar.test.tsx` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/ParentalShare.tsx:38`, `src/components/ParentalShare.tsx:117`, `src/components/AccountForm.tsx:171`
- **Preuve** : &lt;div className="text-xs …">{r.type}&lt;/div> ; name: … || `${type} - ${institution.trim()}`<br>
  mobile-clair-parental.png : « Compte courant / Compte Courant », « Livret A / Livret A », « LEP / LEP ».
- **Conséquence** : Dans l'écran Parents, chaque compte répète son nom, parfois avec une autre majuscule. Un compte créé sans nom s'appelle « Compte Courant - BP », alors que le texte d'exemple du champ annonçait « Compte courant - BP ».
- **Cause racine** : Valeur enregistrée dans le fichier (AccountType) utilisée comme texte, au lieu d'ACCOUNT_TYPE_LABELS.
- **Remédiation cible** : Passer par ACCOUNT_TYPE_LABELS aux deux endroits. Dans la liste, n'afficher le type que s'il diffère du nom.
- **Tests attendus** : ParentalShare.test et AccountForm.test : libellé d'affichage, pas la valeur de l'enum.
- **Nuance** : FiscalCalendar.tsx affiche lui aussi le type brut. L'écart est surtout une majuscule et une répétition.

<a id="audit-ui-22"></a>

#### AUDIT-UI-22 · `[P2 - Craft & Polish Pro]` · Plan solo : montant négatif accepté, champ figé, détail illisible sur téléphone

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (montant négatif refusé avec une phrase, champ qui suit le plan du mois, barres empilées par compte et tableau en second ; protégé par `SoloPlanCard.test.tsx`) · **Lot** : 1.2 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/SoloPlanCard.tsx:29`, `src/components/SoloPlanCard.tsx:46`, `src/components/SoloPlanCard.tsx:69`
- **Preuve** : Mesure-solo :<br>
  −500 €/mois : 2027 | 16 014 € … aucun message d'erreur<br>
  plan du mois passé à 900 € → champ : 500<br>
  détail 2030 : « LEP 10 811 € · Livret A 23 834 € · Compte courant 7 224 € » dans une seule cellule text-xs
- **Conséquence** : Vous tapez −500 € : le plan se calcule comme si vous versiez 0 €, sans le dire. Si votre plan du mois passe de 500 € à 900 € pendant que l'écran est ouvert, le champ garde 500 €. Le détail par compte est une suite de montants séparés par des points, impossible à comparer d'une année à l'autre.
- **Cause racine** : Le seul contrôle est « nombre lisible ». La valeur de départ n'est lue qu'une fois. Le tableau empile tous les comptes dans une cellule.
- **Remédiation cible** : Refuser un montant négatif avec un message. Suivre monthPlan tant que le champ n'a pas été touché. Remplacer la colonne Détail par des barres empilées par compte, avec le tableau en accès secondaire (ChartFrame le permet déjà).
- **Tests attendus** : SoloPlanCard.test : −500 affiche une erreur ; le champ suit le plan s'il n'a pas été modifié.
- **Nuance** : Le champ figé ne se voit que si le plan change pendant que l'écran reste ouvert.

<a id="audit-ui-23"></a>

#### AUDIT-UI-23 · `[P2 - Craft & Polish Pro]` · Mes comptes : aucun état vide, un tableau sans lignes quand il n'y a pas de compte

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : Comptes sans compte : un accueil et un seul bouton, sans tableau ni lien vers les mouvements. · **Lot** : 3.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/AccountsView.tsx:114`, `src/app/ScreenRouter.tsx:342`
- **Preuve** : Mesure-tag, 0 compte : « Mes comptes · 0 compte · voir les mouvements · Ajouter un compte · Vos comptes · Compte · Ma part · Actions »
- **Conséquence** : Premier lancement, ou après « Repartir de zéro » : l'onglet Comptes montre « 0 compte », un lien vers des mouvements inexistants et une barre de titres de colonnes sur rien. Accueil et Actualiser ont, eux, un vrai accueil.
- **Cause racine** : Le tableau est rendu sans condition et le composant EmptyState n'est pas utilisé ici.
- **Remédiation cible** : Sans compte : EmptyState « Ajoutez votre premier compte » avec le bouton, sans tableau ni lien vers les mouvements.
- **Tests attendus** : AccountsView.test : liste vide, présence de l'état vide et absence de tableau.
- **Nuance** : Le bouton « Ajouter un compte » reste visible en haut de l'écran : rien n'est bloqué.

<a id="audit-ui-24"></a>

#### AUDIT-UI-24 · `[P2 - Craft & Polish Pro]` · Actualiser : deux boutons d'enregistrement, et une barre flottante qui ignore la zone de gestes du téléphone

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : un seul bouton, « Tout enregistrer », dans la barre du bas, avec l’erreur au même endroit. La hauteur de la barre du bas, zone de gestes comprise, est une seule variable (`--bottom-bar`) que tout élément flottant utilise. · **Lot** : 3.8 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/AccountUpdate.tsx:344`, `src/components/AccountUpdate.tsx:290`, `src/components/BottomNav.tsx:42`, `index.html:5`
- **Preuve** : barre : « fixed left-4 right-4 bottom-20 … z-30 »<br>
  menu du bas : « fixed bottom-0 … z-40 … pb-[env(safe-area-inset-bottom)] »<br>
  page : viewport-fit=cover. Toast, bouton « + » et AccountForm ajoutent, eux, env(safe-area-inset-bottom).
- **Conséquence** : Pécule installé, avec une zone de gestes de 24 px en bas : le menu du bas grandit d'autant et passe au-dessus de la barre « 1 compte modifié · Abandonner · Enregistrer », dont il recouvre le bas. En plus, « Tout enregistrer » en haut et « Enregistrer » en bas font la même chose avec deux noms.
- **Cause racine** : La barre a une position fixe de 80 px, alors que la hauteur réelle du menu dépend de l'appareil.
- **Remédiation cible** : bottom-[calc(5rem+env(safe-area-inset-bottom))], ou une variable commune de hauteur du menu utilisée par la barre, le toast et le bouton « + ». Sur téléphone, ne garder que la barre flottante.
- **Tests attendus** : Test de disposition Playwright avec une zone de gestes simulée : la barre et le menu ne se chevauchent pas. Un seul bouton d'enregistrement visible en 412 px.
- **Nuance** : Recouvrement déduit du code, non mesuré sur le téléphone : il vaut la hauteur de la zone de gestes, et est nul si Android n'en signale pas.

<a id="audit-ui-25"></a>

#### AUDIT-UI-25 · `[P2 - Craft & Polish Pro]` · Envies : « 0 € » pour une catégorie sans prix, et la même phrase répétée sur chaque ligne

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.4) : « Sans prix », ou « 45 € + 1 sans prix », en tête de catégorie ; la phrase par ligne disparaît quand tout est achetable ; modifier et supprimer sont dans le menu de la ligne. Tests : `Wishes.test.tsx`, `e2e/wishes.spec.ts` · **Lot** : 4.4 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Wishes.tsx:198`, `src/components/Wishes.tsx:127`, `src/components/Wishes.tsx:149`, `src/components/Wishes.tsx:181`
- **Preuve** : action={&lt;MoneyText value={g.total} />}. Capture mobile-clair-wishes : « Loisirs 0 € » au-dessus de « Valise cabine · Prix à compléter ». « Possible sans toucher à la précaution » figure sous les quatre envies, alors que le résumé dit déjà « Vous pouvez tout acheter sans y toucher ». Trois boutons par ligne, dont une corbeille visible en permanence.
- **Conséquence** : Le total de Loisirs semble gratuit. Chaque envie prend environ 130 px de haut pour un nom et un prix : quatre envies remplissent deux écrans de téléphone.
- **Cause racine** : Total calculé sans regarder si un prix manque, et statut répété même quand il est identique pour toutes les lignes.
- **Remédiation cible** : Afficher « Prix à compléter » ou « 45 € + 1 sans prix » en tête de catégorie. N'écrire le statut que sur les envies qui posent problème. Garder « Je l'achète » visible, et ranger modifier et supprimer dans OverflowMenu ou derrière la ligne touchable.
- **Tests attendus** : Wishes.test : catégorie sans prix, catégorie mixte ; statut absent quand tout est achetable.
- **Nuance** : Le « 0 € » est un défaut réel. La répétition par ligne est un choix écrit (« chaque envie est jugée à part ») : la phrase ne se retire que lorsque tout est achetable en même temps.

<a id="audit-ui-26"></a>

#### AUDIT-UI-26 · `[P3 - Évolution Produit]` · Sélecteur à segments : sur un écran de 320 ou 360 px, il touche le bord de sa carte ou en dépasse

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : le sélecteur rétrécit, puis passe à la ligne ; largeur réglée par le kit (`width`). Mesuré sur les 15 écrans à 320 px et avec un texte à 200 %. Test : `e2e/display.spec.ts` · **Lot** : 3.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : sélecteur à segments du kit ; `src/components/SavingsSplitEditor.tsx` (choix en tête), Paramètres › Affichage (« Thème », « Contraste »)
- **Preuve** : mode démo, Pilotage › Répartition, écran de 320 px : les deux segments remplissent toute la largeur et arrivent sur la bordure de la carte. Paramètres › Affichage, mesuré : « Thème » dépasse de sa carte de 67 px à 320 px et de 27 px à 360 px, « Contraste » de 14 px à 320 px ; rien ne dépasse à 412 px.
- **Conséquence** : « Sombre » et « Maximal » sont coupés sur un petit écran ou avec un texte agrandi ; dans Répartition, les deux choix restent lisibles.
- **Cause racine** : le sélecteur ne rétrécit pas sous la largeur de ses libellés.
- **Remédiation cible** : dans le kit, permettre au sélecteur de rétrécir puis de passer sur deux lignes, sans changer son aspect à 412 px.
- **Tests attendus** : mesure du débordement à 320 px et avec un texte à 200 %.

<a id="audit-ui-16"></a>

#### AUDIT-UI-16 · `[P3 - Évolution Produit]` · Sur ordinateur, l'app est une seule colonne étirée

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.9) : colonne de lecture de 720 px au plus, calée à gauche ; Accueil et Rendement sur deux colonnes dès 1 200 px ; les tableaux de Rendement suivent leur propre largeur ; « Demander à Pécule » est un bouton à contour. Tests : `e2e/desktop.spec.ts`, `navigation.test.ts` · **Lot** : 3.9 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/app/AppShell.tsx:138`, `src/components/Dashboard.tsx:436`
- **Preuve** : Capture à 1 440 px : cartes de 1 088 px de large, barres de disponibilité et d'objectif sur toute la largeur, deux chiffres perdus à gauche d'une ligne vide. Dans le menu, « Demander à Pécule » et l'écran sélectionné ont la même pilule verte.
- **Conséquence** : Sur un grand écran, il faut défiler autant que sur un téléphone, avec la moitié de la surface vide.
- **Cause racine** : L'app est pensée pour le téléphone, et `max-w-7xl` laisse la colonne s'étirer.
- **Remédiation cible** : Largeur de lecture limitée (environ 720 px) pour les écrans de texte et de saisie ; deux colonnes sur l'Accueil et Rendement. « Demander à Pécule » prend l'apparence d'un bouton, pas d'un écran sélectionné. Priorité basse : l'usage est presque entièrement sur téléphone.
- **Tests attendus** : Captures à 1 440 px, clair et sombre. Un parcours `@ordinateur` existant relancé.

<a id="audit-ui-17"></a>

#### AUDIT-UI-17 · `[P3 - Évolution Produit]` · Le bouton « Mouvement » recouvre du contenu, et « Plus » s'allume au lieu de dire où l'on est

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.5) : le bouton est toujours une icône ; à l'ouverture de l'Accueil il se pose là où il ne cache ni chiffre ni action (`src/lib/clearSpot.ts`) ; Soldes et Mouvements ont le bouton dans leur en-tête, et celui qui flotte n'y vient qu'après défilement ; il n'est plus sur Pilotage, Analyses et Calendrier fiscal. La dernière entrée de la barre prend le nom de l'écran ouvert. Tests : `src/lib/clearSpot.test.ts`, `src/components/QuickAddFab.test.tsx`, `src/components/BottomNav.test.tsx`, `e2e/home-budget.spec.ts` · **Lot** : 3.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/QuickAddFab.tsx:20`, `src/components/BottomNav.tsx:40`
- **Preuve** : Captures à 412 px : à l'arrêt en haut de page, le bouton large couvre le chiffre « 320 € / 773 € » de l'Accueil, du texte dans Agenda et Rendement, et la fin de la dernière ligne de Comptes. Il se réduit à une icône dès 80 px de défilement. Dans Analyses, Impôts et Paramètres, seule l'entrée « Plus » est allumée.
- **Conséquence** : À l'ouverture, le chiffre le plus consulté du mois est à moitié caché tant qu'on n'a pas fait défiler.
- **Cause racine** : Le bouton est posé par-dessus la page sans zone réservée, et la barre du bas n'a que quatre places nommées.
- **Remédiation cible** : Bouton réduit à l'icône par défaut, large seulement tant que rien ne se trouve dessous. Quand un écran de « Plus » est ouvert, écrire son nom à la place de « Plus » (« Analyses », « Impôts »).
- **Tests attendus** : Parcours e2e : aucun élément interactif ni montant sous le bouton à l'ouverture des écrans principaux. Test de composant : libellé de la dernière entrée selon l'écran.

<a id="audit-ui-20"></a>

#### AUDIT-UI-20 · `[P3 - Évolution Produit]` · Petites finitions des feuilles

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.2) : « Autre fichier » après un PDF ; un seul bouton pour l'année, plein écran sur téléphone. La liste vide de « Mettre dans Google Agenda » ne peut pas arriver : la déclaration de revenus est toujours à venir, vérifié jour par jour sur un an ; ce qui manquait de sens, la révision des taux annoncée à qui n'a aucun livret concerné, a disparu. Tests : `src/components/capture/CaptureReader.test.tsx`, `src/components/year/YearInReviewCard.test.tsx`, `src/components/agenda/CalendarSheet.test.tsx`, `src/lib/agenda.test.ts` · **Lot** : 3.2 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/capture/CaptureReader.tsx:120`, `src/components/agenda/CalendarSheet.tsx:24`, `src/components/year/YearInReviewCard.tsx:77`, `src/components/year/YearInReviewCard.tsx:79`
- **Preuve** : {file ? 'Autre image' : 'Choisir'} même pour un PDF ; CalendarSheet affiche une liste vide sans texte si dates est vide ; « Voir votre année 2026 » et « En plein écran » ouvrent deux présentations de la même histoire.
- **Conséquence** : Après avoir choisi un relevé PDF, le bouton propose « Autre image ». Un nouvel utilisateur sans échéance ouvre « Mettre dans Google Agenda » : une consigne, puis rien.
- **Cause racine** : Cas secondaires non prévus.
- **Remédiation cible** : « Autre fichier » ; un état vide « Aucune date à venir » ; un seul bouton pour l'année (plein écran sur téléphone, feuille sur ordinateur).
- **Tests attendus** : CaptureReader avec un PDF ; CalendarSheet sans date.

### Usage

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-UX-01](#audit-ux-01) | P2 | Accueil : près de quatre écrans de haut, et la même information y revient jusqu'à quatre fois | 3.5 |
| [AUDIT-UX-02](#audit-ux-02) | P2 | Des saisies et des lectures payées en quota sont perdues sans confirmation ni « Annuler » | 4.1 |
| [AUDIT-UX-03](#audit-ux-03) | P2 | Clôture de l'année : quitter la feuille perd les montants tapés, sans avertir | 1.1 |
| [AUDIT-UX-04](#audit-ux-04) | P2 | Geste Retour d'Android sans effet dans les feuilles en plusieurs étapes | 4.1 |
| [AUDIT-UX-05](#audit-ux-05) | P2 | Vocabulaire instable (Ma part, Votre part, Mon épargne nette, Moi) et textes trop longs avant d'agir | 3.6 |
| [AUDIT-UX-06](#audit-ux-06) | P2 | Réglages repliés du Pilotage : leur valeur est cachée sur téléphone | 4.3 |
| [AUDIT-UX-07](#audit-ux-07) | P2 | Boutons grisés sans explication, contre la règle écrite du kit | 4.3 |
| [AUDIT-UX-08](#audit-ux-08) | P2 | Recherche : résultats annoncés mais non montrés, et un mouvement trouvé ouvre la fiche du compte | 4.2 |
| [AUDIT-UX-09](#audit-ux-09) | P2 | Journal : deux actions sous chaque ligne, dont une qui se lit comme un état | 4.2 |
| [AUDIT-UX-10](#audit-ux-10) | P2 | Journal : recherche, filtre par compte et filtre par type sont trois outils séparés | 4.2 |
| [AUDIT-UX-11](#audit-ux-11) | P2 | Libellés coupés sans moyen de les lire en entier | 3.5 |
| [AUDIT-UX-12](#audit-ux-12) | P2 | Calendrier fiscal : une assurance vie ou un PEA retirables sont affichés « Bloqué » avec un cadenas | 3.6 |
| [AUDIT-UX-14](#audit-ux-14) | P2 | Barème de l'impôt : une tranche se supprime d'un toucher, sans question ni « Annuler » | 4.1 |
| [AUDIT-UX-15](#audit-ux-15) | P2 | Répartition de l'épargne : toucher « Automatique » efface la répartition personnalisée et sa date | 4.1 |
| [AUDIT-UX-16](#audit-ux-16) | P2 | Retirer un appareil notifié : ni confirmation, ni « Annuler », ni message en cas d'échec | 4.1 |
| [AUDIT-UX-17](#audit-ux-17) | P2 | Fichier introuvable : « Chercher à nouveau » ne répond rien | 3.8 |
| [AUDIT-UX-18](#audit-ux-18) | P2 | Téléphone : « Confirmer le solde » est proposé à côté d'un montant qui n'est pas celui de la banque | 1.2 |
| [AUDIT-UX-19](#audit-ux-19) | P2 | Verrou : le code PIN se tape une seule fois, à l'aveugle | 4.5 |
| [AUDIT-UX-20](#audit-ux-20) | P2 | Verrou : « non disponible sur cet appareil » s'affiche à chaque ouverture avant la vérification | 4.5 |
| [AUDIT-UX-21](#audit-ux-21) | P2 | Agenda : « Paie attendue » affiche le montant à placer, pas la paie | 3.6 |
| [AUDIT-UX-22](#audit-ux-22) | P2 | Abonnements : « Modifier » semble ne rien faire sur téléphone | 4.3 |
| [AUDIT-UX-23](#audit-ux-23) | P2 | Écran Parents : le total est au troisième écran, sous deux longues cartes à boutons pleins | 1.2 |
| [AUDIT-UX-24](#audit-ux-24) | P2 | Paramètres : « Modifications enregistrées » s'affiche avant l'écriture sur Drive | 3.8 |
| [AUDIT-UX-25](#audit-ux-25) | P2 | Projection selon la répartition : liste vide sans explication, et « le plus élevé » affiché plusieurs fois à égalité | 3.8 |
| [AUDIT-UX-26](#audit-ux-26) | P2 | Le premier enregistrement de chaque ouverture n'affiche jamais « Enregistré » | 1.13 |
| [AUDIT-UX-27](#audit-ux-27) | P2 | Le détail de la synchronisation dit faux dans deux cas : « nouvel essai prévu » et « À jour » | 1.13 |
| [AUDIT-UX-28](#audit-ux-28) | P2 | Fenêtre « Utiliser les chiffres réels » : le mois s'affiche en code (« la fiche de 2026-08 ») | 3.6 |
| [AUDIT-UX-29](#audit-ux-29) | P2 | « Demander à Pécule » : souvent plusieurs minutes d'attente possibles, sans bouton pour arrêter | 4.4 |
| [AUDIT-UX-30](#audit-ux-30) | P2 | Taux du Livret A et du LDDS : la tâche peut annoncer « 1,5 % → 1,5 % » | 1.7 |
| [AUDIT-UX-13](#audit-ux-13) | P3 | Veille fiscale : jargon technique affiché (« neurones », nom du modèle, « (= app) », « cliquez ») | 3.6 |
| [AUDIT-UX-31](#audit-ux-31) | P3 | L'écran d'attente ne ressemble à aucun écran réel | 3.8 |
| [AUDIT-UX-32](#audit-ux-32) | P3 | La légende des mots ne couvre que la finance, pas les mots propres à l'app | 3.6 |

<a id="audit-ux-01"></a>

#### AUDIT-UX-01 · `[P2 - Craft & Polish Pro]` · Accueil : près de quatre écrans de haut, et la même information y revient jusqu'à quatre fois

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.5) : la routine entre dans « À faire », trois lignes d'une phrase et une action ; la paie s'y annonce une seule fois ; un seul bloc pour le mois, une ligne pour les bons mois, le reste dans « Plus de détails ». Mesuré en démo à 412 × 915, aux trois dates : de 3,9 écrans, 477 à 500 mots et 27 boutons à 2,18 écrans, 243 à 261 mots et 12 boutons. Tests : `e2e/home-budget.spec.ts`, `e2e/pay-received.spec.ts`, `src/components/TodoList.test.tsx`, `src/components/dashboard/useHomeModel.test.tsx` · **Lot** : 3.5 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Dashboard.tsx:448`, `src/components/dashboard/SavingsCard.tsx:78`, `src/components/dashboard/MonthRoutineCard.tsx:28`, `src/components/dashboard/HomeCards.tsx:77`, `src/components/dashboard/SavingsCard.tsx:100`, `src/components/dashboard/SavingsCard.tsx:105`, `src/components/History.tsx:186`, `src/components/Dashboard.tsx:436`, `src/components/Dashboard.tsx:445`, `src/components/Dashboard.tsx:396`
- **Preuve** : Capture mobile-clair-dashboard : 412 × 3517 px. Le jour de paie on y lit « Jour de paie : 2 minutes pour la répartir », « Paie attendue le 24 décembre : reçue ? [J'ai reçu ma paie] », « Paie reçue et répartie [J'ai reçu ma paie] », « Paie attendue · épargne de j… jeudi 24 décembre ». Le seuil de 500 € est expliqué deux fois dans la carte Épargne puis repris par Bons mois ; la restitution est dans À faire et dans Prochaines échéances.
- **Conséquence** : L'utilisateur ouvre l'app pour voir où il en est. Il traverse neuf cartes au même dessin (fond blanc, trait fin, icône, titre de 16 px), dont deux portent le même bouton. Rien n'indique laquelle est la plus importante après le grand chiffre.
- **Cause racine** : Chaque fonction a ajouté sa carte et sa phrase d'explication sans règle commune sur ce qui est déjà dit plus haut.
- **Remédiation cible** : Un seul bloc « Paie » le jour de paie : une seule phrase et un seul bouton, les autres cartes ne la mentionnent plus. Fusionner Routine et À faire. Afficher les explications (« Le trait marque… », « Touchez une barre… ») les premières fois seulement ou derrière une icône d'aide. Donner un poids visuel différent aux cartes d'action et aux cartes d'information.
- **Tests attendus** : e2e jour de paie : un seul bouton « J'ai reçu ma paie » visible sur l'Accueil. Budget de hauteur (moins de trois écrans avec les données de démo).
- **Nuance** : Les quatre mentions de la paie n'existent que du jour de paie jusqu'à sa déclaration ; ensuite la routine terminée tient sur une ligne (MonthRoutineCard.tsx:17-26).
- **Constats réunis ici** :
  - *Accueil : trop de chiffres qui répètent la même histoire* — Capture mobile-clair-dashboard : 3 517 px de haut. Même carte : DeltaBadge « sur 30 jours » (+770 €) et « depuis le début du mois » (+120 €). La paie est citée dans la phrase du haut, la carte du mois, la routine et les échéances.<br>
    Remédiation : Une seule variation dans la carte principale : celle du mois d'épargne en cours, la même que la jauge. L'autre passe dans « Voir plus ». La paie n'apparaît qu'à un endroit à la fois : la phrase avant le jour, la routine ensuite. Viser deux hauteurs d'écran au plus pour l'essentiel.

<a id="audit-ux-02"></a>

#### AUDIT-UX-02 · `[P2 - Craft & Polish Pro]` · Des saisies et des lectures payées en quota sont perdues sans confirmation ni « Annuler »

**Statut** : `[RÉSOLU]` · **Lot** : 4.1 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/payslips/PayslipImportParts.tsx:62`, `src/components/payslips/PayslipImportParts.tsx:161`, `src/components/payslips/usePayslipImport.ts:201`, `src/components/share/ShareTargetHost.tsx:158`, `src/components/pilot/usePayReceivedForm.ts:290`, `src/components/TaxNoticePanel.tsx:100`, `src/components/StatementImport.tsx:360`, `src/components/StatementImport.tsx:367`, `src/components/StatementImport.tsx:377`, `src/components/Modal.tsx:94`
- **Preuve** : closeDraft = () => { setDraft(null); setBadFields({}); } ; choix du partage : &lt;Modal open onClose={onDone}> fermable en touchant le voile ; goToPlan : setRows({}) à chaque passage à l'étape 2 ; TaxNoticePanel enregistre d'un geste RFR, parts et solde, à la place des valeurs existantes.
- **Conséquence** : 1) Fiche lue par Gemini, onze montants relus, « Annuler » touché à la place d'« Enregistrer » : tout est perdu, il faut une nouvelle lecture. 2) Fichier partagé depuis une autre app : un toucher à côté de la feuille l'efface, il faut refaire le partage. 3) Étape 2 du rituel, montants ajustés, « Retour » pour corriger la date, « Voir la répartition » : montants et cases remis au conseil. 4) Avis d'impôt relu : l'ancien revenu fiscal de 24 000 € est remplacé sans retour possible.
- **Cause racine** : La règle « saisie commencée = protégée » existe dans QuickAddModal (dirty) mais pas dans ces quatre parcours.
- **Remédiation cible** : Fermeture d'un brouillon commencé : confirmation courte ou bandeau « Fiche abandonnée · Annuler ». ShareTargetHost : closeOnScrim={false}. Rituel : ne vider les lignes que si le montant, la date ou la nature ont changé. Avis d'impôt : bandeau « Avis 2025 enregistré · Annuler » qui remet RFR, parts et solde.
- **Tests attendus** : Un test par parcours : abandon puis reprise, retour à l'étape 1 sans changement, remplacement d'un avis puis annulation.
- **Nuance** : Dans « Lire un relevé », le geste Retour n'est pas en cause : pendant la relecture, Modal garde la fenêtre ouverte. Restent la croix, « Annuler », « Autre relevé » et Échap.
- **Constats réunis ici** :
  - *Lire un relevé : fermer pendant la relecture perd tout le travail sans prévenir* — &lt;Modal open onClose={onClose} … closeOnScrim={step === 'pick'}> ; le geste Retour appelle onCloseRef.current() (Modal.tsx:94) ; « Autre relevé » : setStep('pick'); setData(null); setChoices([]) …<br>
    Remédiation : Pendant la relecture, demander « Abandonner cette lecture ? » si une case ou un montant a été modifié. Ou garder la lecture en mémoire de l'onglet et la reproposer à la réouverture (« Reprendre la lecture de 14 h 05 »), comme les brouillons d'Actualiser.

<a id="audit-ux-03"></a>

#### AUDIT-UX-03 · `[P2 - Craft & Polish Pro]` · Clôture de l'année : quitter la feuille perd les montants tapés, sans avertir

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (saisie gardée tant que l'app reste ouverte (douze heures au plus), rendue à la réouverture, effacée à l'enregistrement et à la déconnexion ; protégé par `closingDrafts.test.ts` et `YearClosingSheet.test.tsx`) · **Lot** : 1.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/year/YearClosingSheet.tsx:180`, `src/components/year/YearClosingSheet.tsx:186`, `src/components/year/YearClosingSheet.tsx:487`, `src/components/year/YearClosingSheet.tsx:494`
- **Preuve** : Mesure : saisie 10 310 puis Fermer : onClose appelé 1 fois, avertissement : non | brouillon en sessionStorage : 0
- **Conséquence** : On a recopié six soldes depuis les relevés, on touche « Préparer la restitution », le geste Retour ou la croix : tout est à refaire. « Actualiser les soldes », pour la même tâche, garde les brouillons et les restaure.
- **Cause racine** : Brouillons gardés seulement dans l'état du composant, qui disparaît avec la feuille.
- **Remédiation cible** : Réutiliser le stockage de brouillons d'Actualiser (saveStoredDrafts, loadStoredDrafts) avec une clé par année, restaurer à la réouverture avec la mention « saisie restaurée », effacer après l'enregistrement.
- **Tests attendus** : Taper un solde, fermer, rouvrir : la valeur est là. Enregistrer, rouvrir : plus de brouillon.

<a id="audit-ux-04"></a>

#### AUDIT-UX-04 · `[P2 - Craft & Polish Pro]` · Geste Retour d'Android sans effet dans les feuilles en plusieurs étapes

**Statut** : `[RÉSOLU]` · **Lot** : 4.1 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Modal.tsx:93`, `src/components/pilot/PayReceivedSheet.tsx:170`, `src/components/need/NeedMoneySheet.tsx:148`, `src/components/advances/AdvanceSheet.tsx:46`
- **Preuve** : if (!closeOnScrimRef.current || …) { popped = false; pushModalEntry(); return; } : avec closeOnScrim={false}, l'entrée d'historique est simplement remise.
- **Conséquence** : À l'étape 2 de « J'ai besoin d'argent » ou du rituel de paie, le geste Retour ne fait rien, sans message. Sur Android, on s'attend à revenir à l'étape 1. Il faut trouver le bouton « Retour » en bas de la feuille.
- **Cause racine** : Un seul réglage couvre deux gestes différents : toucher le voile par accident, et demander à revenir.
- **Remédiation cible** : Ajouter une prop onBack à Modal : étape précédente si elle existe, sinon demande de confirmation si la saisie est commencée, sinon fermeture. Garder closeOnScrim pour le voile seul.
- **Tests attendus** : Modal.back.test.tsx et e2e back-gesture : étape 2 vers étape 1, étape 1 vide se ferme, étape 1 remplie demande confirmation.
- **Nuance** : Ce n'est pas un oubli : le comportement est écrit dans Modal (l. 24-29) et protégé par Modal.back.test.tsx, pour ne pas perdre une saisie. C'est une décision d'usage à revoir, avec le test.

<a id="audit-ux-05"></a>

#### AUDIT-UX-05 · `[P2 - Craft & Polish Pro]` · Vocabulaire instable (Ma part, Votre part, Mon épargne nette, Moi) et textes trop longs avant d'agir

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : lexique écrit (`docs/LEXIQUE.md`) et appliqué ; Rendement passe de 593 à 260 mots, « Et si » de 409 à 267, les explications dans des replis. Tests : `wordsGuard.test.ts`, `e2e/home-budget.spec.ts` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/pilot/BookletFill.tsx:44`, `src/components/pilot/BookletFill.tsx:48`, `src/components/dashboard/HomeMore.tsx:97`, `src/components/RecurringManager.tsx:63`, `src/components/FiscalWatchCard.tsx:85`, `src/components/QuickAddModal.tsx:218`, `src/components/NotificationSettings.tsx:70`, `src/components/dashboard/HomeCards.tsx:52`, `src/components/History.tsx:186`, `src/components/pilot/PayReceivedSheet.tsx:536`, `src/components/AccountsView.tsx:121`, `src/components/AccountForm.tsx:252`, `src/components/Dashboard.tsx:440`, `src/components/DashboardCharts.tsx:57`, `src/components/DashboardCharts.tsx:187`, `src/components/StatementImport.tsx:200`, `src/components/StatementImport.tsx:208`, `src/components/Yield.tsx:331`, `src/components/Yield.tsx:477`, `src/components/Donations.tsx:163`, `src/components/AccountForm.tsx:205`, `src/components/SettingsPanels.tsx:288`, `src/components/Subscriptions.tsx:160`, `src/components/update/AccountUpdateRow.tsx:213`, `src/components/Settings.tsx:219`
- **Preuve** : La même somme s'appelle « Moi » (livrets), « Votre part » (Évolution), « Mon épargne nette » (Accueil). « Plein dans ~4 mois ». « en un clic », « cliquez » dans une app tactile. La feuille « Ajouter un mouvement » sert aussi à une envie, dont l'écran dit « Rien ici ne modifie vos soldes ». Paragraphes de trois à quatre lignes en tête de carte.
- **Conséquence** : Un nouvel utilisateur ne sait pas si « Moi 5 000 € » et « Votre part 5 000 € » sont la même chose. Sous « Mois par mois », il lit 46 mots avant la première ligne du tableau.
- **Cause racine** : Pas de lexique de référence : l'app passe du « je » au « vous » selon l'écran.
- **Remédiation cible** : Fixer un lexique (Votre part, Capital de vos parents, touchez, environ) et l'appliquer. Titre de la feuille : « Ajouter », ou « Ajouter une envie » quand ce choix est actif. Une phrase au plus sous un titre, le reste derrière « En savoir plus ».
- **Tests attendus** : Test de garde sur les chaînes : pas de « cliquez », « clic » ni « ~ » dans src/components.
- **Nuance** : ParentalShare ajoute « Mon capital » et une colonne « Moi ». L'avertissement sur Gemini est utile et reste. « Stockage ordinaire » est dans settings/DeviceSection.tsx:19.
- **Constats réunis ici** :
  - *Vocabulaire : « Ma part », « Votre part », « Mon épargne nette », « Votre épargne nette » pour la même somme* — AccountsView : « Ma part » ; AccountForm : « Votre part » ; Dashboard:440 « Mon épargne nette » puis :447 « Votre part, hors capital de vos parents » dans la même carte ; DashboardCharts:57 « Votre épargne nette ».<br>
    Remédiation : Choisir un seul nom et une seule personne : « Votre épargne » pour le total, « Votre part » quand les parents existent, « Solde » en mode solo. Les mettre dans un fichier de libellés partagé.
  - *Textes trop longs ou répétés avant d'agir* — « Un fichier OFX ou CSV est lu sur votre téléphone, sans Gemini ni clé. Fichier lu sur votre téléphone : rien n'est envoyé. »<br>
    Remédiation : Une phrase et le bouton en premier. Un tableau court « OFX, CSV : reste sur l'appareil / PDF, image : envoyé à Google Gemini ». Le reste derrière « En savoir plus » ou le glossaire, déjà présent. Garder l'avertissement Gemini visible, en une ligne.
  - *Textes trop longs là où l'on saisit* — Sous « Rendement annuel supposé » : hypothèse, performance observée, durée de suivi, bornes et repli de la projection, en un paragraphe. Paramètres : « Stockage ordinaire · aucune erreur notée ». Actualiser : le même total dans l'en-tête, le champ et le récapitulatif de la ligne.<br>
    Remédiation : Une ligne d'aide au plus par champ, le reste derrière le composant Term déjà présent ou « Comment c'est calculé ». Remplacer le vocabulaire technique de la carte Appareil. Récapitulatif d'une ligne affiché seulement s'il y a une part des parents.

<a id="audit-ux-06"></a>

#### AUDIT-UX-06 · `[P2 - Craft & Polish Pro]` · Réglages repliés du Pilotage : leur valeur est cachée sur téléphone

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.3) : le résumé passe sous le titre au téléphone, jamais caché ni coupé, et se lit dans le nom du bouton. Tests : `Disclosure.test.tsx`, `e2e/pilot-settings.spec.ts` (360 px) · **Lot** : 4.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/pilot/Disclosure.tsx:54`, `src/components/AssistantPilot.tsx:358`, `src/components/AssistantPilot.tsx:488`, `src/components/AssistantPilot.tsx:552`, `src/components/AssistantPilot.tsx:600`, `src/components/AssistantPilot.tsx:604`, `src/components/PayChecklist.tsx:300`, `src/components/pilot/LowPointCard.tsx:41`, `src/components/pilot/Disclosure.tsx:52`
- **Preuve** : &lt;span className="hidden sm:inline text-sm …">{summary}&lt;/span><br>
  Capture ordi-sombre-pilot : « Paie habituelle · 1 944 € nets · le 27 du mois », « Virements fixes · 821 € par mois ». Capture mobile-clair-pilot : cinq titres nus.
- **Conséquence** : L'app sert presque uniquement sur téléphone. Pour vérifier le montant de l'épargne visée ou du plaisir, il faut ouvrir les panneaux un par un (cinq gestes), alors que l'ordinateur montre tout d'un coup d'œil.
- **Cause racine** : Résumé masqué sous 640 px faute de place sur la même ligne.
- **Remédiation cible** : Sous 640 px, placer le résumé sur une deuxième ligne sous le titre, en text-sm, comme les cartes des Paramètres le font déjà (capture mobile-clair-settings). Pas de troncature.
- **Tests attendus** : e2e mobile : le résumé de « Virements fixes » est visible sans ouvrir. ui.test : Disclosure rend le résumé quelle que soit la largeur.
- **Constats réunis ici** :
  - *Les panneaux de réglages du Pilotage cachent leur valeur sur téléphone* — &lt;span className="hidden sm:inline text-sm …">{summary}&lt;/span><br>
    Captures : sur ordinateur, « Paie habituelle 1 944 € nets · le 27 du mois », « Épargne 773 € par paie · Livret A d'abord » ; sur téléphone, cinq titres sans aucune valeur.<br>
    Remédiation : Sous sm, afficher le résumé sur une deuxième ligne sous le titre, comme le font déjà les cartes des Paramètres.

<a id="audit-ux-07"></a>

#### AUDIT-UX-07 · `[P2 - Craft & Polish Pro]` · Boutons grisés sans explication, contre la règle écrite du kit

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.3) : un seul composant, `WhyDisabled` (`reason` de `SheetFooter`), écrit la raison et y relie le bouton inactif. `WhyDisabled.test.tsx` parcourt le code et refuse un bouton inactif muet · **Lot** : 4.3 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/need/NeedMoneySheet.tsx:161`, `src/components/need/NeedMoneySheet.tsx:166`, `src/components/need/NeedMoneySheet.tsx:253`, `src/components/pilot/PayReceivedSheet.tsx:422`, `src/components/RegulatedRatesEditor.tsx:72`
- **Preuve** : Button.tsx:12 : « Dire POURQUOI à côté du bouton (texte d'aide visible, relié par aria-describedby) ». Ici : &lt;Button onClick={propose} disabled={!step1Ok}> sans texte. error={needDate !== '' && !dateOk ? … : undefined} : une date effacée ne donne aucun message.
- **Conséquence** : « J'ai besoin d'argent » : 800 € saisis, date effacée. « Voir où le prendre » est gris, sans erreur sous la date. Rituel de paie : une fiche de paie est en cours de relecture au milieu de la page, « Voir la répartition » reste gris et rien ne dit qu'il faut d'abord enregistrer ou abandonner la fiche.
- **Cause racine** : Le mécanisme whyDisabled de QuickAddModal n'a pas été généralisé.
- **Remédiation cible** : Donner à SheetFooter une prop « raison » reliée au bouton, et l'employer dans toutes les feuilles. À défaut, laisser le bouton actif et placer le focus sur le premier champ fautif avec son message (modèle d'AdvanceSheet).
- **Tests attendus** : Pour chaque feuille : bouton désactivé implique aria-describedby vers un texte non vide.

<a id="audit-ux-08"></a>

#### AUDIT-UX-08 · `[P2 - Craft & Polish Pro]` · Recherche : résultats annoncés mais non montrés, et un mouvement trouvé ouvre la fiche du compte

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/search/SearchSheet.tsx:22`, `src/components/search/SearchSheet.tsx:42`, `src/components/search/SearchSheet.tsx:59`, `src/components/search/SearchSheet.tsx:63`, `src/components/search/SearchSheet.tsx:75`
- **Preuve** : entries.slice(0, 8) sans mention du reste, alors que le nombre annoncé au lecteur d'écran compte tout. onClick={() => onOpenAccount(account)} pour un mouvement : App.tsx:228 ouvre le formulaire de modification du compte.
- **Conséquence** : Chercher « 250 » pour retrouver un versement mal saisi, toucher la ligne : on arrive dans le formulaire du compte (nom, taux, plafond), pas sur le mouvement. Il faut ensuite passer par le Journal et chercher à nouveau.
- **Cause racine** : La cible « mouvement » n'existe pas dans la navigation, le compte sert de repli.
- **Remédiation cible** : Ouvrir le Journal filtré sur le mouvement (ligne mise en évidence, modifier et supprimer à portée). Écrire « 8 sur 12 » ou proposer « Voir tout ». Relier les raccourcis suggérés par identifiant, pas par libellé.
- **Tests attendus** : SearchSheet : toucher un mouvement appelle onOpenMovement avec son identifiant ; 12 entrées, le reste est annoncé.
- **Nuance** : Les mouvements disent bien « 20 plus récents sur … » (:72) : le défaut d'annonce ne concerne que les entrées de l'app.

<a id="audit-ux-09"></a>

#### AUDIT-UX-09 · `[P2 - Craft & Polish Pro]` · Journal : deux actions sous chaque ligne, dont une qui se lit comme un état

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Journal.tsx:235`, `src/app/useAccountActions.ts:322`
- **Preuve** : {e.kind === 'adjustment' ? 'Compter comme épargne' : "Pas de l'épargne"} + IconButton Trash2 sur chaque ligne.<br>
  Capture mobile-clair-journal : 25 opérations sur 4 097 px, environ 113 px par ligne.
- **Conséquence** : Sous un versement de 700 € « Épargne du mois », on lit « Pas de l'épargne » : cela ressemble à une information, alors que c'est un bouton. Un toucher sort les 700 € de l'épargne du mois, de la jauge et des bilans, sans message. L'écran montre six ou sept opérations à la fois, la corbeille rouge répétée à chaque ligne attirant plus l'œil que les montants.
- **Cause racine** : Des actions rares sont affichées en permanence. toggleAdjustment écrit directement les comptes, sans la commande avec annulation utilisée par le reste du journal.
- **Remédiation cible** : Ligne compacte de 56 à 64 px. Les actions passent dans un menu ou une feuille ouverte en touchant la ligne : « Ne pas compter comme épargne », « Supprimer ». Message « 700 € ne comptent plus dans l'épargne de décembre » avec « Annuler ».
- **Tests attendus** : Journal.test : une ligne n'affiche pas d'action visible ; le changement affiche un message annulable qui rend l'état exact.
- **Nuance** : Le geste se défait en touchant de nouveau le même bouton, devenu « Compter comme épargne » : c'est l'absence de message qui compte.

<a id="audit-ux-10"></a>

#### AUDIT-UX-10 · `[P2 - Craft & Polish Pro]` · Journal : recherche, filtre par compte et filtre par type sont trois outils séparés

**Statut** : `[RÉSOLU]` · **Lot** : 4.2 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/MovementSearch.tsx:60`, `src/components/Journal.tsx:128`
- **Preuve** : &lt;ul className="… max-h-96 overflow-y-auto" aria-label="Mouvements trouvés"> : résultats dans une autre carte, liste du journal inchangée dessous.
- **Conséquence** : Vous cherchez « prime » pour supprimer un doublon de 300 €. Les résultats s'affichent dans une petite zone qui défile dans la page qui défile, sans aucune action. Il faut retenir la date, puis redescendre dans le journal complet, qui n'est pas filtré, pour y supprimer la ligne. Un filtre « LEP » posé sur le journal ne s'applique pas à la recherche.
- **Cause racine** : La recherche a été ajoutée comme une carte à part, avec sa propre liste.
- **Remédiation cible** : Un seul champ en tête du journal, qui filtre la liste principale avec les puces de type et de compte. Le nombre et le solde net restent au-dessus. Supprimer la seconde liste.
- **Tests attendus** : Journal.test : taper « prime » réduit la liste principale, la suppression y est possible, et les filtres se cumulent.

<a id="audit-ux-11"></a>

#### AUDIT-UX-11 · `[P2 - Craft & Polish Pro]` · Libellés coupés sans moyen de les lire en entier

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.5) : les échéances passent à la ligne, date en court (« ven. 1er janv. ») ; même correction aux dix autres endroits qui coupaient un nom. Une coupe restante s'inscrit avec sa raison dans `src/components/kitGuard.test.ts`. Tests : le même, et `src/components/dashboard/HomeCards.test.tsx` (libellé de plus de 150 caractères) · **Lot** : 3.5 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/dashboard/HomeCards.tsx:82`, `src/components/dashboard/HomeCards.tsx:107`, `src/components/pilot/BookletFill.tsx:31`
- **Preuve** : &lt;span className="min-w-0 truncate …">{e.title}&lt;/span>. Capture mobile-clair-dashboard, texte normal, 412 px : « Paie attendue · épargne de j… », « Restitution du capital de vo… ».
- **Conséquence** : Deux des trois prochaines échéances de l'Accueil sont illisibles sur le téléphone du propriétaire, avec les textes de l'app elle-même. Ces lignes ne sont pas touchables : impossible de voir la suite sans passer par « Tout voir ». À 200 % de taille de texte, il reste quelques lettres.
- **Cause racine** : Titre et date en toutes lettres (« vendredi 1er janvier ») forcés sur une seule ligne.
- **Remédiation cible** : Laisser le titre passer à la ligne (line-clamp-2 au plus) et mettre la date dessous ou en court (« ven. 1er janv. »). Rendre la ligne touchable vers la date dans l'Agenda.
- **Tests attendus** : e2e mobile à 100 % et 200 % : scrollWidth ≤ clientWidth pour chaque titre d'échéance ; libellé de 150 caractères.
- **Nuance** : BookletFill.tsx:31 est dans Pilotage, avec des noms de livrets courts. « Tout voir » donne le titre entier : l'information reste accessible en un toucher.

<a id="audit-ux-12"></a>

#### AUDIT-UX-12 · `[P2 - Craft & Polish Pro]` · Calendrier fiscal : une assurance vie ou un PEA retirables sont affichés « Bloqué » avec un cadenas

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : trois statuts, « Bloqué » et le cadenas pour l'épargne salariale seulement, une phrase à la place des trois compteurs. Tests : `FiscalCalendar.test.tsx`, `fiscalClock.test.ts` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/FiscalCalendar.tsx:26`, `src/components/FiscalCalendar.tsx:40`, `src/components/FiscalCalendar.tsx:59`
- **Preuve** : {item.isAvailable ? 'Disponible' : 'Bloqué'}. Sortie :<br>
  « Encore bloqués 2 · Bloqué · Assurance Vie · Assurance vie · Retirable avant, avec plus d'impôt … »<br>
  L'Accueil dit du même argent « Disponible avec impôt : 4 300 € » (capture mobile-clair-dashboard).
- **Conséquence** : L'utilisateur a besoin d'argent, ouvre le calendrier et lit « Bloqué » sur 4 300 € qu'il peut retirer aujourd'hui avec environ 38 € d'impôt en plus. La phrase juste en dessous dit l'inverse du badge.
- **Cause racine** : Un booléen « échéance passée » sert de statut de disponibilité, alors que seul le PEE est réellement bloqué.
- **Remédiation cible** : Trois statuts : « Sans surcoût », « Retirable avec impôt » (les mêmes mots et la même hachure que l'Accueil) et « Bloqué » pour le PEE. Remplacer les trois grands compteurs (1 / 0 / 1 sur la capture) par une phrase : « 4 300 € seront libres de surcoût le 15 juin 2032 ». Écrire « 5 ans et 6 mois », pas « 5a 6m », et ne pas répéter « Assurance Vie / Assurance vie ».
- **Tests attendus** : FiscalCalendar n'a pas de test : assurance vie, PEA et PEE avant échéance, avec leur statut exact.
- **Nuance** : Le sous-titre de l'écran précise « disponible sans surcoût d'impôt » : la contradiction est dans le badge et le compteur. Le PEE, lui, est vraiment bloqué et garde ce mot.

<a id="audit-ux-14"></a>

#### AUDIT-UX-14 · `[P2 - Craft & Polish Pro]` · Barème de l'impôt : une tranche se supprime d'un toucher, sans question ni « Annuler »

**Statut** : `[RÉSOLU]` · **Lot** : 4.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `src/components/settings/SalarySections.tsx:148`, `src/components/settings/SalarySections.tsx:247`, `src/components/settings/SalarySections.tsx:142`
- **Preuve** : const removeBracket = (index) => setFiscal(prev => ({ ...prev, taxBrackets: prev.taxBrackets.filter((_, i) => i !== index) }));<br>
  Mesure : impôt sur 25 000 € imposables : 1474.00 | tranche 11 % supprimée : 4020.00<br>
  Mesure, après « Ajouter une tranche » : « Au-delà de 0 € » pour la tranche à 45 %
- **Conséquence** : Sur le téléphone, la corbeille est juste à côté du champ Taux. Un toucher de trop retire la tranche à 11 %, enregistrée aussitôt : l'impôt avant décote sur 25 000 € imposables passe de 1 474 € à 4 020 € dans toutes les estimations. À l'inverse, « Ajouter une tranche » enregistre tout de suite une tranche vide, et la dernière ligne affiche « Au-delà de 0 € » à 45 %.
- **Cause racine** : Le barème est modifié et enregistré à chaque geste, sans étape de validation, alors que les autres suppressions de l'app proposent « Annuler ». Le calcul trie les tranches : la tranche vide ne fausse donc pas l'impôt, seulement l'affichage. Le retour au barème officiel existe (« Appliquer le barème »), mais pas à un barème personnalisé.
- **Remédiation cible** : Passer par useUndoableRemove pour la suppression. Ajouter une tranche avec une limite entre les deux voisines, ou dans un brouillon à valider. Mieux : montrer le barème en lecture seule et le modifier dans une feuille avec « Enregistrer ».
- **Tests attendus** : Settings.test : supprimer une tranche affiche « Annuler », qui rend le barème exact. Ajouter une tranche n'affiche jamais « Au-delà de 0 € ».
- **Nuance** : « Appliquer le barème » apparaît dès que le barème diffère de l'officiel : la réparation tient en un toucher, sauf pour un barème personnalisé.

<a id="audit-ux-15"></a>

#### AUDIT-UX-15 · `[P2 - Craft & Polish Pro]` · Répartition de l'épargne : toucher « Automatique » efface la répartition personnalisée et sa date

**Statut** : `[RÉSOLU]` · **Lot** : 4.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/SavingsSplitEditor.tsx:54`, `src/components/AssistantPilot.tsx:83`
- **Preuve** : onChange={v => { if (v === 'auto') onChange(undefined, undefined); ... }}<br>
  Mesure-divers : « Automatique » → [["undefined","undefined"]]
- **Conséquence** : Vous avez réglé 35 % sur le Livret A et 65 % sur l'assurance vie à partir du 1er janvier 2027. Vous touchez « Automatique » pour comparer, puis revenez à « Personnalisée » : l'app propose 50 % et 50 %, sans date. Vos réglages sont perdus, sans message ni « Annuler ».
- **Cause racine** : Le choix du mode et les pourcentages sont une seule et même donnée : passer en automatique revient à l'effacer.
- **Remédiation cible** : Au minimum, un message avec « Annuler » qui remet la répartition et la date. Mieux : garder les derniers pourcentages en mémoire dans l'écran et les reprendre au retour sur « Personnalisée ».
- **Tests attendus** : Créer SavingsSplitEditor.test : 35/65, « Automatique », « Personnalisée », on retrouve 35/65 et la date. « Annuler » rend l'état exact.

<a id="audit-ux-16"></a>

#### AUDIT-UX-16 · `[P2 - Craft & Polish Pro]` · Retirer un appareil notifié : ni confirmation, ni « Annuler », ni message en cas d'échec

**Statut** : `[RÉSOLU]` · **Lot** : 4.1 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/SettingsPanels.tsx:441`
- **Preuve** : onClick={async () => { await removePushDevice(d.id).catch(() => undefined); refresh(); }}
- **Conséquence** : Toucher la corbeille par erreur sur « Android / Chrome » : cet appareil ne reçoit plus aucun rappel, sans le savoir. Hors ligne, rien ne se passe et rien ne le dit ; refresh affiche même « Aucun appareil. »
- **Cause racine** : Action traitée hors du circuit habituel (boîte de confirmation et toast), erreur ignorée.
- **Remédiation cible** : Confirmation nommant l'appareil et sa conséquence (« ne recevra plus de rappels, à réactiver depuis cet appareil »), toast de succès, toast d'erreur « Serveur injoignable, réessayez » comme les deux boutons du dessous.
- **Tests attendus** : ServerSecurityPanel : clic → confirmation ; échec réseau → message et liste inchangée.

<a id="audit-ux-17"></a>

#### AUDIT-UX-17 · `[P2 - Craft & Polish Pro]` · Fichier introuvable : « Chercher à nouveau » ne répond rien

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : « Chercher à nouveau » dit « Recherche… », une seule à la fois, puis le résultat ; les appareils connectés se relisent avec « Réessayer ». · **Lot** : 3.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/sync/MissingFileDialog.tsx:85`, `src/hooks/portfolio/useMissingFile.ts:139`, `src/components/settings/ServerSessionsList.tsx:45`
- **Preuve** : onClick={() => { setFailure(null); void onRetryFind(); }}<br>
  Mesure-aside :<br>
  pendant la recherche : bouton désactivé false | texte changé false<br>
  fichier toujours absent : texte changé false | recherches lancées 2
- **Conséquence** : Votre fichier est dans la corbeille de Drive. Vous touchez « Chercher à nouveau le fichier » : rien ne bouge, ni pendant la recherche, ni après l'échec. On retouche, une deuxième recherche part en parallèle. C'est l'écran où l'on craint d'avoir tout perdu. Même famille : « Liste indisponible (serveur injoignable). » dans Appareils connectés, sans bouton « Réessayer ».
- **Cause racine** : L'action ne passe pas par run(), qui gère l'attente et l'échec des autres choix, et le résultat (faux) de loadDriveData est jeté.
- **Remédiation cible** : Afficher « Recherche… » et désactiver les boutons pendant l'appel. Si le résultat est faux : « Toujours introuvable. Vérifiez la corbeille de Drive, puis réessayez. » dans la zone annoncée. Ajouter « Réessayer » (refresh) à la liste des appareils.
- **Tests attendus** : MissingFileDialog.test : bouton désactivé pendant la recherche, message après échec, une seule recherche à la fois. ServerSessionsList.test : « Réessayer » relance la lecture.

<a id="audit-ux-18"></a>

#### AUDIT-UX-18 · `[P2 - Craft & Polish Pro]` · Téléphone : « Confirmer le solde » est proposé à côté d'un montant qui n'est pas celui de la banque

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (« 10 000 € à la banque » et « Confirmer 10 000 € », visibles aussi sur téléphone ; protégé par `AccountsView.test.tsx` et `e2e/accounts.spec.ts`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/AccountsView.tsx:142`, `src/components/AccountsView.tsx:151`, `src/components/AccountsView.tsx:152`, `src/components/accounts/AccountDetails.tsx:86`
- **Preuve** : &lt;AccountTotal account={acc} className="max-sm:hidden" /> et colonne Parents « hidden md:table-cell ».<br>
  Capture mobile-sombre-accounts : « LEP · Solde vérifié il y a 4 mois · Confirmer le solde · 7 500 € », sans mention des parents.
- **Conséquence** : Le LEP contient 7 500 € à vous et 2 500 € à vos parents. L'application de la banque affiche 10 000 €. Sur le téléphone, la ligne montre 7 500 € et demande de confirmer. Soit on croit à une erreur de 2 500 €, soit on confirme sans avoir vraiment comparé. Le total n'apparaît qu'en dépliant la fiche. Actualiser, lui, montre bien 10 000,00 €. Le cas disparaît après la restitution.
- **Cause racine** : Pour gagner de la place, le total de la banque est masqué sous 640 px, alors que l'action de confirmation, elle, reste.
- **Remédiation cible** : Quand la part des parents existe et que « Confirmer le solde » est proposé, afficher « 10 000 € à la banque » dans la ligne d'état et dans le nom du bouton (« Confirmer 10 000 € »).
- **Tests attendus** : AccountsView.test : compte à deux parts et solde à revérifier, le total de la banque est présent dans la ligne sans classe de masquage mobile.
- **Nuance** : Ne concerne que les comptes à deux parts : le cas disparaît avec la restitution du 1er janvier 2027. À vérifier en mode solo, sans travail dédié si le cas a disparu.

<a id="audit-ux-19"></a>

#### AUDIT-UX-19 · `[P2 - Craft & Polish Pro]` · Verrou : le code PIN se tape une seule fois, à l'aveugle

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.5) : le code se tape deux fois, sur le clavier de l'écran de verrouillage, avec « Afficher le code ». Deux codes différents : rien n'est enregistré. Un seul composant, `CreatePin`, pour les Paramètres et « Renforcez votre code ». Tests : `LockSection.test.tsx`, `AppLockScreen.test.tsx`, `e2e/app-lock.spec.ts` · **Lot** : 4.5 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/settings/LockSection.tsx:54`, `src/components/settings/LockSection.tsx:126`, `src/components/AppLockScreen.tsx:199`, `src/components/AppLockScreen.tsx:275`
- **Preuve** : &lt;input id="pin-setup" type="password" … /> puis « Définir » appelle directement enablePin(pinDraft). Même chose pour « Changer le code » à l'écran verrouillé.
- **Conséquence** : Vous choisissez 6 chiffres, un doigt glisse, vous touchez « Définir ». Le code enregistré n'est pas celui que vous croyez. À la prochaine ouverture sans biométrie : « Code incorrect », puis « Code oublié », 24 heures d'attente et une reconnexion Google complète.
- **Cause racine** : Ni seconde saisie, ni bouton « Afficher le code », dans les deux endroits qui créent un code.
- **Remédiation cible** : Un composant unique de création de code, utilisé aux deux endroits : saisie, puis « Retapez le code », avec un bouton œil et le même clavier à touches que l'écran de verrouillage.
- **Tests attendus** : LockSection.test et AppLockScreen.test : deux saisies différentes sont refusées et aucun code n'est enregistré ; deux saisies identiques l'activent.
- **Nuance** : Si la biométrie est aussi active, elle ouvre l'app et permet de redéfinir le code : les 24 heures d'attente ne concernent que le code seul.

<a id="audit-ux-20"></a>

#### AUDIT-UX-20 · `[P2 - Craft & Polish Pro]` · Verrou : « non disponible sur cet appareil » s'affiche à chaque ouverture avant la vérification

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.5) : tant que l'appareil n'a pas répondu, l'interrupteur est à sa place, désactivé, et rien n'est affirmé. Tests : `LockSection.test.tsx` · **Lot** : 4.5 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/settings/LockSection.tsx:27`, `src/components/settings/LockSection.tsx:103`
- **Preuve** : const [lockAvailable, setLockAvailable] = useState(false);<br>
  Mesure-aside : verrou, 1er affichage, texte « non disponible sur cet appareil » présent : true
- **Conséquence** : Vous ouvrez Paramètres › Verrou sur un téléphone avec empreinte. L'écran affirme d'abord que l'empreinte n'est pas disponible, puis l'interrupteur la remplace et décale le contenu.
- **Cause racine** : L'état « je ne sais pas encore » est confondu avec « indisponible ».
- **Remédiation cible** : Partir de null et réserver la place de l'interrupteur (désactivé) tant que la réponse n'est pas arrivée. N'afficher le message qu'une fois la réponse négative connue.
- **Tests attendus** : LockSection.test : au premier affichage, le message d'indisponibilité est absent ; il apparaît seulement si isLockAvailable répond non.
- **Nuance** : Éclair le plus souvent bref, à l'ouverture de cette carte seulement. Bas de P2.

<a id="audit-ux-21"></a>

#### AUDIT-UX-21 · `[P2 - Craft & Polish Pro]` · Agenda : « Paie attendue » affiche le montant à placer, pas la paie

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : l'Agenda écrit « à placer » sous le montant. Au passage, à 200 %, un titre écrit lettre par lettre (Agenda, choix d'Évolution) est corrigé, et la mesure le repère partout. Tests : `agenda.test.ts`, `e2e/display.spec.ts` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/agenda.ts:79`, `src/components/Agenda.tsx:120`
- **Preuve** : title: `Paie attendue · épargne ${…}`, detail: "Montant à placer : …", amount<br>
  Capture mobile-clair-agenda : « Paie attendue · épargne de janvier … 773,34 € » pour une paie de 1 944 €.
- **Conséquence** : La ligne titre « Paie attendue » et montre 773,34 € à droite. On lit que la paie sera de 773,34 €. La précision est en petit dessous. De plus, le sous-titre promet « Les douze prochains mois : paies, … » alors que seules trois paies sont listées ; seule la limite des abonnements est expliquée.
- **Cause racine** : Le titre nomme un événement et le montant en décrit un autre.
- **Remédiation cible** : Titre « À placer après la paie · épargne de janvier », ou montant libellé « 773,34 € à placer ». Préciser dans le sous-titre que les paies sont listées sur trois mois.
- **Tests attendus** : agenda.test : le titre et le montant parlent de la même chose. Sous-titre conforme au nombre de paies.
- **Nuance** : Le détail affiché dessous dit « Montant à placer : à répartir… » : c'est un choix écrit (agenda.ts:76-77). Le défaut est que le titre et le montant ne parlent pas de la même chose, et que la limite à trois paies n'est pas dite.

<a id="audit-ux-22"></a>

#### AUDIT-UX-22 · `[P2 - Craft & Polish Pro]` · Abonnements : « Modifier » semble ne rien faire sur téléphone

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.3) : « Modifier » ouvre la feuille « Modifier Netflix », le curseur dans le nom, le montant avec une virgule ; une erreur s’écrit sous son champ ; « Abonnement modifié » s’annule. Tests : `Subscriptions.test.tsx`, `e2e/pilot-settings.spec.ts` · **Lot** : 4.3 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/Subscriptions.tsx:137`, `src/components/Subscriptions.tsx:131`, `src/components/Subscriptions.tsx:115`
- **Preuve** : Mesure : champ rempli : Netflix | montant : 13.99 | focus sur : BUTTON Modifier Netflix | défilements : 0<br>
  Capture mobile-clair-subscriptions.png : crayon à 697 px du haut, formulaire à 1 000 px, sous la barre de navigation.
- **Conséquence** : Toucher le crayon de Netflix : rien ne bouge. Il faut deviner que « Nouvel abonnement », plus bas, s'est rempli. Après l'enregistrement, aucun message non plus. Le montant à modifier s'affiche « 13.99 » avec un point.
- **Cause racine** : Le formulaire d'ajout sert aussi à la modification, sans défilement ni focus, alors que la lecture d'une facture (onBillRead) déplace bien le focus.
- **Remédiation cible** : Ouvrir une feuille de modification (comme WishSheet) ou au minimum amener le formulaire et le focus dessus. Montant à la virgule (toInputAmount). Toast « Abonnement modifié » avec « Annuler ». Passer par des mises à jour fonctionnelles pour onUpdate.
- **Tests attendus** : Cliquer « Modifier » : focus dans le champ Nom, titre « Modifier Netflix », montant « 13,99 ». Enregistrer : message visible.

<a id="audit-ux-23"></a>

#### AUDIT-UX-23 · `[P2 - Craft & Polish Pro]` · Écran Parents : le total est au troisième écran, sous deux longues cartes à boutons pleins

**Statut** : `[RÉSOLU]` le 25 décembre 2026 (totaux, comptes, restitution, puis plan solo replié ; un seul bouton plein selon la date ; protégé par `ParentalShare.test.tsx` et `RestitutionPanel.test.tsx`) · **Lot** : 1.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/ParentalShare.tsx:56`, `src/components/ParentalShare.tsx:66`, `src/components/RestitutionPanel.tsx:115`, `src/components/RestitutionPanel.tsx:184`
- **Preuve** : mobile-clair-parental.png (412 px de large) : « Mon capital 26 900 € / Capital parents 9 500 € » commence vers 2 050 px, après « Restitution du capital » puis « Votre plan solo ». Avant planification, « Planifier (rappels) » et « J'ai rendu l'argent » sont tous deux pleins.
- **Conséquence** : On ouvre « Parents » pour savoir combien leur appartient : il faut faire défiler plus de deux écrans. Deux boutons pleins dans la même carte rendent l'action attendue peu claire, et l'irréversible est aussi voyant que le rappel.
- **Cause racine** : Les cartes ajoutées pour la restitution ont été empilées avant le contenu d'origine.
- **Remédiation cible** : Ordre : totaux, compte par compte, restitution, plan solo repliable. Un seul bouton plein à la fois : « Planifier » avant la date, « J'ai rendu l'argent » à partir de la date. Remplacer le sous-titre par la réponse (« 9 500 € sont à vos parents, sur 2 comptes »).
- **Tests attendus** : ParentalShare.test : ordre des titres ; un seul bouton plein selon la date.
- **Nuance** : Le total à rendre et le détail par compte figurent déjà dans le panneau de restitution, en haut de l'écran. L'enregistrement demande une confirmation et s'annule. L'écran perd son objet après la restitution : aucun gros chantier à y ouvrir.

<a id="audit-ux-24"></a>

#### AUDIT-UX-24 · `[P2 - Craft & Polish Pro]` · Paramètres : « Modifications enregistrées » s'affiche avant l'écriture sur Drive

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : « Enregistré sur Drive » seulement après une écriture complète ; une clé Gemini se dit « gardée sur cet appareil ». · **Lot** : 3.8 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Settings.tsx:133`, `src/components/Settings.tsx:156`, `src/components/Settings.tsx:223`, `src/hooks/useSaveFeedback.ts:14`
- **Preuve** : setTimeout(() => { flush(); setSavedHint(true); }, 700)<br>
  useSaveFeedback explique le piège : « annoncer la réussite dès la mise à jour de l'état LOCAL, avant toute écriture sur Drive ».
- **Conséquence** : Hors ligne, changer le Navigo : « Modifications enregistrées » apparaît, alors que Drive n'a rien reçu. Seul l'indicateur du haut dit autre chose. La mention reste ensuite affichée pour toujours.
- **Cause racine** : Écran resté sur un indicateur local alors que le hook honnête existe.
- **Remédiation cible** : Utiliser useSaveFeedback : « Enregistrement… », puis « Enregistré sur Drive », puis retour à « Enregistrement automatique ».
- **Tests attendus** : Settings.test : lastSavedAt inchangé → pas de « enregistré » ; il avance → message.
- **Nuance** : « Pour toujours » veut dire jusqu'à ce qu'on quitte l'écran. Les clés Gemini et Picker suivent un autre chemin que les réglages : le message corrigé en tient compte.

<a id="audit-ux-25"></a>

#### AUDIT-UX-25 · `[P2 - Craft & Polish Pro]` · Projection selon la répartition : liste vide sans explication, et « le plus élevé » affiché plusieurs fois à égalité

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : champ vidé : le calcul garde le dernier montant compris et l’écrit ; deux répartitions au même total sont « à égalité », sans gagnante. · **Lot** : 3.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/SplitProjectionCard.tsx:43`, `src/components/SplitProjectionCard.tsx:64`, `src/components/SplitProjectionCard.tsx:73`
- **Preuve** : Mesure : montants « 0 », « 1.200 » et vide → 0 ligne affichée, aucune erreur.<br>
  const isBest = sc.result.total === best
- **Conséquence** : On efface 500 pour taper un autre montant : les trois cartes disparaissent et la page saute. À égalité (répartition personnalisée égale à 100 % Livret A), deux lignes sont surlignées « (le plus élevé) ».
- **Cause racine** : Montant illisible assimilé à 0, puis liste vide. Égalité stricte sans cas « équivalent ».
- **Remédiation cible** : Garder le dernier résultat valide avec un message sous le champ. À égalité, n'en surligner aucun ou écrire « à égalité ».
- **Tests attendus** : Champ vidé : trois lignes toujours là et message ; deux totaux égaux : pas de double mention.
- **Nuance** : La partie « montant illisible » a la même cause que AUDIT-BUG-02 ; l'égalité est propre à cette carte.

<a id="audit-ux-26"></a>

#### AUDIT-UX-26 · `[P2 - Craft & Polish Pro]` · Le premier enregistrement de chaque ouverture n'affiche jamais « Enregistré »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (« Enregistré » dès le premier envoi confirmé, et jamais quand l'app n'a envoyé que son point du mois. Protégé par `src/app/sync.test.tsx`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/app/SyncBanners.tsx:120-129`, `src/app/sync.test.tsx:96-106`
- **Preuve** : if (lastToastedSaveRef.current !== null) addToast(« Enregistré »). lastSavedAt vaut null au montage : la première valeur observée est un vrai enregistrement, pas « le montage ».<br>
  Sortie du banc : messages après la 1re écriture 0 | après la 2e écriture 1
- **Conséquence** : Usage normal au téléphone : on ouvre, on ajoute 200 €, on ferme. L'envoi réussit mais aucune confirmation n'apparaît ; à la deuxième saisie de la même session, elle apparaît. Le test part d'une date déjà présente au montage, cas qui n'existe pas dans l'app.
- **Cause racine** : Garde écrite pour une valeur initiale non vide que useDriveSync ne fournit jamais.
- **Remédiation cible** : Mémoriser la valeur du montage (null compris) et confirmer tout changement.
- **Tests attendus** : useSyncToasts avec null au départ puis une date : un message.

<a id="audit-ux-27"></a>

#### AUDIT-UX-27 · `[P2 - Craft & Polish Pro]` · Le détail de la synchronisation dit faux dans deux cas : « nouvel essai prévu » et « À jour »

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (le détail reprend la phrase du bandeau (nouvel essai ou non) et dit quand une copie attend un choix. Protégé par `src/app/SyncStatus.test.tsx` et `src/lib/sync/syncStatus.test.ts`) · **Lot** : 1.13 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/app/SyncStatus.tsx:61-64`, `src/hooks/portfolio/useDriveSync.ts:108-115`, `src/hooks/portfolio/useDriveSync.ts:348`, `src/App.tsx:212`
- **Preuve** : case 'error' : « Un nouvel essai est prévu ». Or failSync ne programme rien quand l'échec est durable (Drive plein, droits retirés) : `if (info.transient) scheduleRetry(); else clearTimeout(...)`. L'état affiché ne reçoit pas la raison.<br>
  Sortie du banc (texte rendu) : Le dernier envoi sur Drive a échoué. Un nouvel essai est prévu ; vous pouvez aussi réessayer maintenant.
- **Conséquence** : Drive plein : le bandeau dit de libérer de la place puis de réessayer, la feuille de détail dit qu'un essai est prévu. On attend, rien ne part. Autre cas (lu dans le code) : une copie jamais envoyée attend un choix dans le bandeau, et la feuille affiche « À jour : vos données sont sur votre Drive », car hasPendingEdits ignore cette copie que hasUnsyncedChanges compte.
- **Cause racine** : La phase affichée ne contient ni la nature de l'échec ni la copie en attente.
- **Remédiation cible** : Passer la raison et `transient` à la phase « erreur » et réutiliser syncErrorText. Ajouter le cas « une copie de cet appareil attend votre choix ».
- **Tests attendus** : syncHeadline : échec durable sans « nouvel essai » ; copie locale en attente sans « À jour ».

<a id="audit-ux-28"></a>

#### AUDIT-UX-28 · `[P2 - Craft & Polish Pro]` · Fenêtre « Utiliser les chiffres réels » : le mois s'affiche en code (« la fiche de 2026-08 »)

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : le mois s'écrit en toutes lettres (« de la fiche d'août 2026 »). Test : `useAccountActions.test.ts` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/app/useAccountActions.ts:376`, `src/lib/format.ts:56`
- **Preuve** : `…les montants exacts de la fiche de ${p.extracted.period || 'cette fiche'}…`, alors que formatPeriod existe et sert dans Payslips.tsx:67.
- **Conséquence** : On applique la fiche d'août : « les montants exacts de la fiche de 2026-08 ». Sans mois lu : « la fiche de cette fiche ».
- **Cause racine** : Période brute insérée dans une phrase.
- **Remédiation cible** : « de la fiche d'août 2026 » (formatPeriod et elideDe), et « de cette fiche » si le mois manque.
- **Tests attendus** : applyPayslip : texte avec et sans période.

<a id="audit-ux-29"></a>

#### AUDIT-UX-29 · `[P2 - Craft & Polish Pro]` · « Demander à Pécule » : souvent plusieurs minutes d'attente possibles, sans bouton pour arrêter

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 4.4) : une question reçoit une réponse ou un message en 90 secondes au plus, les deux essais compris ; « Arrêter » dès la première seconde, et fermer arrête aussi la requête. Tout autre appel a une limite, deux minutes par défaut. Tests : `askPecule.test.ts`, `AskPecule.test.tsx` · **Lot** : 4.4 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/services/geminiService.ts:507`, `src/services/geminiService.ts:512`, `src/services/geminiService.ts:159`, `src/services/geminiService.ts:313`, `src/services/geminiService.ts:150`, `src/components/ask/AskPecule.tsx:69`
- **Preuve** : askGeminiChat et askGeminiWithSearch appellent generate sans deadlineMs, qui vaut alors Number.POSITIVE_INFINITY, alors que le commentaire dit « jamais plusieurs minutes d'attente sans réponse ». Les lectures de documents, elles, passent 150 à 240 s. AskPecule n'a ni annulation ni AbortSignal.<br>
  Mesure :<br>
  Gemini muet : OVERLOADED apres 272 s simulees, 3 requetes<br>
  503 rendu en 85 s : OVERLOADED apres 810 s simulees, 9 requetes
- **Conséquence** : Gemini est saturé un soir. Vous posez une question : « Pécule réfléchit… » reste affiché 4 min 30 si Google ne répond pas, 13 min 30 s'il répond « saturé » très lentement à chaque essai. La seule sortie est de fermer la fenêtre, et les requêtes continuent alors en arrière-plan sur votre quota gratuit.
- **Cause racine** : La durée totale est facultative dans generate et vaut « infini » par défaut : tout nouvel usage qui l'oublie n'a aucune limite.
- **Remédiation cible** : Rendre deadlineMs obligatoire, ou lui donner 120 s par défaut. Passer 60 à 90 s pour la conversation, commune aux deux essais (avec puis sans exécution de code). Ajouter un AbortSignal et un bouton « Arrêter » dans AskPecule, déclenché aussi à la fermeture.
- **Tests attendus** : askPecule.test.ts : Gemini muet -> erreur OVERLOADED avant la durée totale ; 400 puis silence -> une seule limite partagée. AskPecule.test.tsx : « Arrêter » et fermeture annulent la requête.
- **Nuance** : Les 13 minutes sont un pire cas théorique (neuf réponses lentes de suite) ; le cas courant lent est de 4 min 30.

<a id="audit-ux-30"></a>

#### AUDIT-UX-30 · `[P2 - Craft & Polish Pro]` · Taux du Livret A et du LDDS : la tâche peut annoncer « 1,5 % → 1,5 % »

**Statut** : `[RÉSOLU]` le 30 décembre 2026 (la tâche et l'éditeur nomment chaque compte en retard avec son propre taux, `groupRatesText` ; protégé par `rateChanges.test.ts`, `fiscalWatch.test.ts` et `RegulatedRatesEditor.test.tsx`) · **Lot** : 1.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/lib/fiscalWatch.ts:131-139`, `src/lib/homeTodos.ts:276`, `src/lib/rateChanges.ts:16-17`
- **Preuve** : Mesure, Livret A déjà à 1,5 % et LDDS resté à 1,7 % : { c: '1,5 %', p: '1,5 % au 01/08/2026' }.
- **Conséquence** : L'utilisateur a corrigé son Livret A à la main mais oublié le LDDS. L'Accueil dit « Les taux ont changé : Livret A et LDDS 1,5 % → 1,5 % ». La proposition est juste (le LDDS est à corriger), mais elle paraît absurde et sera ignorée ; le LDDS reste calculé à 1,7 %.
- **Cause racine** : Le taux « actuel » affiché est celui du premier compte du groupe, pas celui d'un compte à corriger.
- **Remédiation cible** : Afficher les seuls comptes dont le taux diffère, avec leur taux : « LDDS 1,7 % → 1,5 % ».
- **Tests attendus** : fiscalWatch.test.ts et home.test.ts : un seul compte du groupe en retard, le texte nomme ce compte et son taux.

<a id="audit-ux-13"></a>

#### AUDIT-UX-13 · `[P3 - Évolution Produit]` · Veille fiscale : jargon technique affiché (« neurones », nom du modèle, « (= app) », « cliquez »)

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : ni neurones, ni nom de modèle, ni code d'erreur : `src/lib/fiscalWatchError.ts` traduit, et l'erreur inconnue va au journal. Tests : `fiscalWatchError.test.ts`, `useFiscalWatch.test.ts` · **Lot** : 3.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/FiscalWatchCard.tsx:38`, `src/components/FiscalWatchCard.tsx:39`, `src/components/FiscalWatchCard.tsx:85`, `src/components/FiscalWatchCard.tsx:133`, `src/components/FiscalWatchCard.tsx:144`
- **Preuve** : if (/API_KEY_INVALID|API key not valid|401|403/i.test(e)) return `clé Gemini refusée : vérifiez-la dans Paramètres` : BACKEND_403 y tombe avant les lignes BACKEND_502 et BACKEND_503 ; BACKEND_429 est lu comme « quota Gemini dépassé ».<br>
  Textes affichés : « (= app) », « (≠ app) », « Modèle : … · environ 1 200 neurones (offre gratuite : 10 000 par jour) », « cliquez sur ».
- **Conséquence** : Le serveur Pécule refuse la demande (403) : l'app envoie l'utilisateur vérifier une clé Gemini qui n'y est pour rien. Dans le détail d'une vérification réussie, il lit un nom de modèle et un nombre de « neurones ».
- **Cause racine** : Classement par motif de texte dans un ordre qui laisse passer les codes du serveur, et bloc de diagnostic destiné au développeur laissé dans l'écran.
- **Remédiation cible** : Traiter d'abord les codes BACKEND_\* (403 : « le serveur a refusé, reconnectez-vous », 429 : « trop de vérifications aujourd'hui »). Écrire « comme dans Pécule » et « différent de Pécule : 1,7 % ». Déplacer modèle et neurones dans Paramètres › Appareil. Remplacer « cliquez » par « touchez ».
- **Tests attendus** : Table de cas pour friendlyError : BACKEND_401, 403, 429, 502, 503 et erreurs Gemini.
- **Nuance** : Le scénario « 403 pris pour une clé Gemini refusée » n'est pas atteignable en usage normal ; il reste un ordre fragile à corriger.

<a id="audit-ux-31"></a>

#### AUDIT-UX-31 · `[P3 - Évolution Produit]` · L'écran d'attente ne ressemble à aucun écran réel

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.8) : trois attentes (chiffre, liste, formulaire), une par écran, sans décalage mesuré. · **Lot** : 3.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/BootSkeleton.tsx:33`, `src/app/screens.tsx:71`
- **Preuve** : Un même gabarit sert partout : un bloc, deux blocs côte à côte, un grand bloc. L'Accueil n'a pas de blocs côte à côte, les Mouvements sont une liste. Les coins font 28 px au démarrage et 20 px entre deux écrans. Le décalage de mise en page mesuré reste nul, car le contenu remplace le gabarit d'un coup.
- **Conséquence** : Au démarrage, on voit une page, puis une autre : l'attente paraît plus longue et l'app moins finie.
- **Cause racine** : Un gabarit unique écrit avant les écrans actuels.
- **Remédiation cible** : Trois gabarits, dessinés sur les vrais écrans et avec les mêmes composants : chiffre principal plus sections, liste, formulaire. Un seul rayon.
- **Tests attendus** : Test de composant par gabarit ; décalage de mise en page nul au passage au contenu (déjà mesurable dans e2e).

<a id="audit-ux-32"></a>

#### AUDIT-UX-32 · `[P3 - Évolution Produit]` · La légende des mots ne couvre que la finance, pas les mots propres à l'app

**Statut** : `[RÉSOLU]` le 1er janvier 2027 (lot 3.6) : huit mots de Pécule dans la même légende, au toucher, au clavier et au survol, Échap referme. Tests : `GlossarySheet.test.tsx`, `glossary.test.ts`, `wordsGuard.test.ts` · **Lot** : 3.6 · **Effort** : moyen · **Vérification** : demande du propriétaire, 25 décembre 2026

- **Emplacements** : `src/lib/glossary.ts`, `src/components/glossary/Term.tsx`
- **Preuve** : le glossaire explique 14 mots, tous de finance ou d'impôt, et `Term` ne souligne un mot qu'à sept endroits. Aucun mot du fonctionnement de l'app n'y figure : synchronisation, copie de secours chiffrée, clé de secours, relevé OFX ou CSV, Gemini, part propre, correction de solde, capital à rendre.
- **Conséquence** : On lit « copie de secours chiffrée » ou « OFX » sans savoir ce que c'est, ni où le demander, alors que la légende existe à deux écrans de là pour « décote ».
- **Cause racine** : La légende a été conçue pour l'impôt et n'a pas été reprise ailleurs.
- **Remédiation cible** : Ajouter les mots de l'app au même glossaire, avec la même feuille : au toucher sur téléphone, au survol et au clavier sur ordinateur. Un mot n'est souligné qu'à sa première apparition sur un écran. Avant d'expliquer un mot, se demander s'il peut être remplacé par un mot simple : la légende ne sert pas à garder du jargon.
- **Tests attendus** : chaque mot du glossaire est trouvable dans la loupe ; l'explication s'ouvre au toucher, au survol et au clavier, et se ferme avec Échap ; garde de code : un mot du lexique technique affiché est soit remplacé, soit relié à sa définition.

### Accessibilité

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-A11Y-01](#audit-a11y-01) | P2 | Liens, cases à cocher et champs faits à la main sous la taille tactile de 48 px | 3.7 |
| [AUDIT-A11Y-02](#audit-a11y-02) | P2 | À l'ouverture, le focus va au mauvais endroit dans plusieurs fenêtres | 3.7 |
| [AUDIT-A11Y-03](#audit-a11y-03) | P2 | À faire : après « Plus tard », le focus tombe dans le vide et rien n'est annoncé | 3.7 |
| [AUDIT-A11Y-04](#audit-a11y-04) | P2 | Tirer pour synchroniser annonce « Synchronisation vérifiée » même hors ligne ou session expirée | 3.7 |
| [AUDIT-A11Y-05](#audit-a11y-05) | P2 | Taille de texte du navigateur à 200 % : les titres ne grandissent pas | 3.7 |

<a id="audit-a11y-01"></a>

#### AUDIT-A11Y-01 · `[P2 - Craft & Polish Pro]` · Liens, cases à cocher et champs faits à la main sous la taille tactile de 48 px

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.7) : une case ou un choix est une ligne entière de 48 px (`CheckboxRow`, `RadioRow`) ; liens et champs atteignent 48 px au doigt, mesurés sur sept écrans. · **Lot** : 3.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/NotificationSettings.tsx:124`, `src/components/AppLockScreen.tsx:412`, `src/components/AppLockScreen.tsx:416`, `src/components/FiscalWatchCard.tsx:110`, `src/components/pilot/PayReceivedSheet.tsx:405`, `src/components/SavingsSplitEditor.tsx:74`, `src/components/SavingsSplitEditor.tsx:89`, `src/components/SavingsSplitEditor.tsx:107`, `src/components/rates/RateChangesSheet.tsx:115`, `src/components/Yield.tsx:405`, `src/index.css:139`, `src/components/update/AccountUpdateRow.tsx:248`, `src/index.css:135`
- **Preuve** : &lt;label className="flex items-start gap-3 text-sm …"> : une ligne de 20 px, 8 px d'écart avec la suivante. index.css:130 prévient : « Une case à cocher native n'a pas de ::before : l'entourer d'un &lt;label> qui couvre toute la ligne ». Le test e2e ne regarde que button, role et summary, donc ni les cases ni les liens.
- **Conséquence** : Paramètres › Notifications : les types de notifications sont espacés de 28 px, un pouce coche facilement le voisin. Sur l'écran de verrouillage, les deux choix « Les garder » et « Les effacer » (perte définitive) sont à 8 px l'un de l'autre.
- **Cause racine** : La règle globale de 48 px ne peut pas s'appliquer aux champs natifs, et ces libellés n'ont pas repris le modèle de PayChecklist (min-h-12 py-2).
- **Remédiation cible** : Créer CheckboxRow et RadioRow dans le kit (min-h-12, toute la ligne sensible, fond au survol) et remplacer ces occurrences. Donner aux liens texte la classe touch-target.
- **Tests attendus** : Étendre display.spec.ts:145 à « label:has(input) » et « a[href] », sur l'écran de verrouillage et la section Notifications.
- **Nuance** : Un champ de 40 px reste utilisable, et toucher le texte coche aussi la case : les liens d'une ligne et les notifications sont le vrai point. PayReceivedSheet.tsx:405 et l'écran de verrouillage ne sont pas en cause.
- **Constats réunis ici** :
  - *Zones à toucher sous 48 px : liens et champs faits à la main* — règle globale : :where(button, [role="button"], [role="switch"], …, summary)::before { 48px } : ni &lt;a>, ni &lt;input>, ni &lt;select>.<br>
    SavingsSplitEditor : « h-10 px-3 rounded-xs … » (40 px).<br>
    RateChangesSheet : lien « Source » en text-xs, sans touch-target.<br>
    Remédiation : Classe touch-target sur ces liens (elle existe déjà dans index.css). Passer SavingsSplitEditor à TextField et au sélecteur commun.
  - *Case à cocher de 16 px dans Actualiser* — &lt;label className="flex items-center gap-2 text-sm">&lt;input type="checkbox" className="w-4 h-4 accent-primary" …<br>
    index.css:135 : « Une case à cocher native n'a pas de ::before : l'entourer d'un label qui couvre toute la ligne ». Ici, la ligne fait environ 20 px de haut.<br>
    Remédiation : min-h-12 sur le label et w-5 h-5 sur la case, ou un composant CheckRow dans le kit pour toutes les cases.

<a id="audit-a11y-02"></a>

#### AUDIT-A11Y-02 · `[P2 - Craft & Polish Pro]` · À l'ouverture, le focus va au mauvais endroit dans plusieurs fenêtres

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.7) : une feuille s'ouvre sur son titre ; un formulaire court qui veut son champ le demande par `initialFocusRef`. Un fichier, une case ou un champ masqué ne reçoit jamais ce premier focus. · **Lot** : 3.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Modal.tsx:131`, `src/components/capture/CaptureReader.tsx:96`, `src/components/wishes/WishCategoriesSheet.tsx:58`, `src/components/year/YearShareSheet.tsx:55`
- **Preuve** : initialFocusRef?.current ?? panel?.querySelector('input:not([disabled]), select, textarea')<br>
  CaptureReader : premier input = &lt;input type="file" className="hidden" tabIndex={-1}>, qui ne peut pas recevoir le focus.
- **Conséquence** : « Lire un relevé » : le focus vise le champ de fichier masqué et n'entre donc pas dans la fenêtre ; un lecteur d'écran n'annonce rien. « Catégories » : le focus saute sur « Nouvelle catégorie » en bas, le clavier s'ouvre et cache la liste. « Partager votre année » : focus sur une case à cocher.
- **Cause racine** : Règle par défaut « premier champ », sans exclure les champs masqués, et initialFocusRef rarement fourni.
- **Remédiation cible** : Par défaut, focus sur le titre de la fenêtre (le futur SheetHeader). Réserver le focus dans un champ aux formulaires courts qui le demandent. Exclure type=file, type=checkbox et les éléments masqués.
- **Tests attendus** : Modal.test : champ de fichier masqué en premier → focus sur le titre. Un cas par feuille citée.
- **Nuance** : Le cas de « Lire un relevé » est le vrai défaut. « Partager votre année » est mineur : le focus est bien dans la fenêtre.

<a id="audit-a11y-03"></a>

#### AUDIT-A11Y-03 · `[P2 - Craft & Polish Pro]` · À faire : après « Plus tard », le focus tombe dans le vide et rien n'est annoncé

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.7) : « Plus tard » : le focus passe à la tâche suivante, un message dit jusqu'à quand, avec « Annuler ». · **Lot** : 3.7 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/TodoList.tsx:127`
- **Preuve** : onClick={() => { setAsking(null); postpone(item.key, c.until); }}<br>
  Mesure-divers : après « Plus tard » : focus sur BODY | annonce []
- **Conséquence** : Avec TalkBack ou au clavier, vous reportez une tâche à demain. La ligne disparaît, la lecture repart du haut de la page et rien ne dit que la tâche est reportée. Il faut retraverser l'en-tête pour traiter la suivante. Aucun « Annuler » non plus en cas de mauvais choix.
- **Cause racine** : La ligne est retirée sans utiliser focusAfterRemoval, que Dons, Abonnements, Envies et Fiches de paie utilisent déjà.
- **Remédiation cible** : Appeler focusAfterRemoval sur la liste (tâche voisine, sinon le titre « À faire ») et afficher « Reporté à demain » avec « Annuler ».
- **Tests attendus** : TodoList.test : après un report, le focus est sur la tâche suivante ; message annoncé ; « Annuler » remet la tâche.

<a id="audit-a11y-04"></a>

#### AUDIT-A11Y-04 · `[P2 - Craft & Polish Pro]` · Tirer pour synchroniser annonce « Synchronisation vérifiée » même hors ligne ou session expirée

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.7) : le geste dit ce que Drive a vraiment répondu (à jour, mis à jour, pas de réseau, session expirée, deux versions, panne). · **Lot** : 3.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/app/PullToSync.tsx:45-55`, `src/app/PullToSync.tsx:68`, `src/App.tsx:122`, `src/hooks/portfolio/useDriveSync.ts:231-266`
- **Preuve** : phase 'done' est posée quoi qu'il arrive ; checkRemote sort aussitôt si !browserOnline(), session expirée ou conflit, et avale ses erreurs sans rien renvoyer.
- **Conséquence** : Hors ligne avec TalkBack : on tire, on entend « Synchronisation… » puis « Synchronisation vérifiée » alors qu'aucune requête n'est partie. À l'œil, le geste tourne puis disparaît sans rien dire.
- **Cause racine** : checkRemote ne rend aucun résultat, donc le geste ne peut pas dire ce qui s'est passé.
- **Remédiation cible** : Faire renvoyer un résultat (à jour, mis à jour, hors ligne, session, conflit, échec) et l'annoncer, avec un message visible quand ce n'est pas « à jour ».
- **Tests attendus** : PullToSync : annonce différente pour chaque résultat ; hors ligne, jamais « vérifiée ».
- **Nuance** : À l'œil, le bandeau « Hors ligne » et l'état de l'en-tête restent visibles : le message faux concerne surtout les lecteurs d'écran.

<a id="audit-a11y-05"></a>

#### AUDIT-A11Y-05 · `[P2 - Craft & Polish Pro]` · Taille de texte du navigateur à 200 % : les titres ne grandissent pas

**Statut** : `[RÉSOLU]` le 2 janvier 2027 (lot 3.7) : à 200 %, les titres doublent comme le reste et restent plus grands que le texte ; rien ne sort de l'écran. · **Lot** : 3.7 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/ui/PageHeader.tsx:33`, `src/components/ui/StatTile.tsx:19`, `src/components/BootSkeleton.tsx:26`
- **Preuve** : text-[28px] leading-9 ; text-[44px] leading-[52px] ; text-[22px], alors que les autres textes sont en rem (text-sm, text-base).
- **Conséquence** : Avec la taille de police par défaut du navigateur doublée, le texte courant de 14 px passe à 28 px. Le titre d'écran reste à 28 px : titre et paragraphe ont la même taille, et le grand chiffre à 44 px ne domine presque plus. leading-9, lui, est en rem et double : les titres se retrouvent avec un interligne trop grand.
- **Cause racine** : Trois tailles Material 3 sont écrites en pixels fixes au lieu de passer par des tailles du thème.
- **Remédiation cible** : Déclarer les tailles display, headline et title en rem dans le thème (2,75 rem, 1,75 rem, 1,375 rem) et remplacer ces classes. Prévoir un retour à la ligne pour un montant à sept chiffres.
- **Tests attendus** : display.spec : à 200 %, la taille calculée du titre est supérieure à celle du texte courant, sans défilement horizontal en 412 px.
- **Nuance** : Le défaut n'apparaît que si la taille de police de base du navigateur change, donc sur ordinateur. Effet probablement nul sur Android, non mesuré. Bas de P2.

---

## 8. Pilier 5 : hygiène du dépôt et écosystème

Licence (AGPL-3.0), `.nvmrc`, `.editorconfig`, modèles d'issue et de pull request, code de conduite et politique de sécurité sont en place et cohérents. Le changelog existe dans l'app (`src/changelog.ts`) et chaque mise en ligne crée une version GitHub.

### Dépôt et outils

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-REPO-01](#audit-repo-01) | P2 | Les règles de travail partagées ne sont pas versionnées : `.claude/` est ignoré en entier | 2.1 |
| [AUDIT-REPO-02](#audit-repo-02) | P2 | Ni formateur ni contrôle avant commit : lignes jusqu'à 1 023 caractères | 2.1 |
| [AUDIT-REPO-03](#audit-repo-03) | P2 | Cinq dérogations ESLint sans raison écrite, dont une qui cache un vrai défaut | 2.1 |
| [AUDIT-REPO-04](#audit-repo-04) | P3 | Exports superflus et deux réexports morts | 2.1 |
| [AUDIT-REPO-05](#audit-repo-05) | P3 | Présentation du dépôt minimale sur GitHub | 2.8 |
| [AUDIT-REPO-06](#audit-repo-06) | P3 | Version technique « 0.0.0 » et mesures datées qui ne correspondent plus | 2.2 |

<a id="audit-repo-01"></a>

#### AUDIT-REPO-01 · `[P2 - Craft & Polish Pro]` · Les règles de travail partagées ne sont pas versionnées : `.claude/` est ignoré en entier

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`.gitignore` garde `.claude/commands/` et ignore le reste ; `/roadmap` est versionnée) · **Lot** : 2.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `.gitignore:18`
- **Preuve** : `git check-ignore .claude/commands/roadmap.md` répond `.gitignore:18:.claude/`. La commande `/roadmap` installée aujourd'hui n'existe donc que sur cet ordinateur.
- **Conséquence** : Le dépôt est cloné ailleurs, ou le dossier est nettoyé : « Continue la roadmap » marche encore grâce à `CLAUDE.md`, mais `/roadmap` a disparu.
- **Cause racine** : La ligne a été écrite pour les réglages personnels, avant qu'il y ait quelque chose à partager.
- **Remédiation cible** : Remplacer `.claude/` par `.claude/*`, puis `!.claude/commands/`. Les réglages locaux restent ignorés.
- **Tests attendus** : `git check-ignore` : la commande n'est plus ignorée, `.claude/settings.local.json` l'est toujours.

<a id="audit-repo-02"></a>

#### AUDIT-REPO-02 · `[P2 - Craft & Polish Pro]` · Ni formateur ni contrôle avant commit : lignes jusqu'à 1 023 caractères

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (Prettier (120 caractères), `npm run format` et `format:check`, étape bloquante de la CI, contrôle avant commit des seuls fichiers du commit (`scripts/pre-commit.mjs`) ; remise en forme en un seul commit, noté dans `.git-blame-ignore-revs`. Protégé par `scripts/pre-commit.test.ts`) · **Lot** : 2.1 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `package.json:1`, `src/components/Dashboard.tsx:171`, `src/components/Yield.tsx:1`, `src/components/AssistantPilot.tsx:68`, `src/lib/taxReturn.ts:1`
- **Preuve** : Aucun Prettier, Biome, Husky ni lint-staged. 561 lignes de plus de 200 caractères dans 148 fichiers (Yield 25, AssistantPilot 21, taxReturn 20). La signature du composant Dashboard tient sur une seule ligne.
- **Conséquence** : Une relecture de Dashboard.tsx sur GitHub montre une ligne entière modifiée pour une propriété ajoutée : impossible de voir laquelle. Deux branches qui touchent cette ligne entrent en conflit. Une erreur de lint n'est vue qu'en CI, 4 minutes après l'envoi.
- **Cause racine** : Le style repose sur .editorconfig, qui ne dit rien de la longueur des lignes.
- **Remédiation cible** : Ajouter Prettier (largeur 120), reformater en un seul commit noté dans .git-blame-ignore-revs, puis `prettier --check` en CI. Hook léger avant commit sur les seuls fichiers modifiés (lint et format).
- **Tests attendus** : L'étape de format en CI.
- **Nuance** : Confort de relecture seulement : ESLint sans avertissement, types et tests bloquent déjà la CI.

<a id="audit-repo-03"></a>

#### AUDIT-REPO-03 · `[P2 - Craft & Polish Pro]` · Cinq dérogations ESLint sans raison écrite, dont une qui cache un vrai défaut

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (toute dérogation nomme sa règle, vise une ligne et donne sa raison ; une dérogation devenue inutile est une erreur. Protégé par `src/lintRules.test.ts`) · **Lot** : 2.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/hooks/portfolio/useDriveSync.ts:142`, `src/components/AccountUpdate.tsx:92`, `src/components/Payslips.tsx:106`, `src/components/QuickAddModal.tsx:138`, `src/components/Subscriptions.tsx:81`, `src/components/Yield.tsx:221`, `src/components/need/NeedMoneySheet.tsx:85`, `src/hooks/useCountUp.ts:30`, `src/components/ErrorBoundary.tsx:130`, `worker/src/deviceProof.ts:128`
- **Preuve** : 17 `eslint-disable` au total, 10 sans explication, dont 8 coupent react-hooks/exhaustive-deps. Exemple : `// eslint-disable-next-line react-hooks/exhaustive-deps` seul, useDriveSync.ts:142.
- **Conséquence** : Quelqu'un ajoute une valeur à l'effet de useDriveSync.ts. La règle qui signalerait l'oubli dans la liste est coupée, et rien ne dit si l'omission d'origine était voulue : l'effet travaille sur une ancienne valeur sans avertissement.
- **Cause racine** : Aucune règle n'exige de motif, alors que le reste du code est très commenté.
- **Remédiation cible** : Écrire la raison après « -- » sur chacune, ou corriger la liste. Activer eslint-comments/require-description et reportUnusedDisableDirectives.
- **Tests attendus** : Le lint en CI.
- **Nuance** : Les cinq : AccountUpdate.tsx:92, Subscriptions.tsx:81, Yield.tsx:221, NeedMoneySheet.tsx:85, useCountUp.ts:30. Celle de Subscriptions.tsx:81 cache AUDIT-TIME-07. Dans la synchronisation Drive, la raison est bien écrite.

<a id="audit-repo-04"></a>

#### AUDIT-REPO-04 · `[P3 - Évolution Produit]` · Exports superflus et deux réexports morts

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (exports morts retirés (`monthsBetween`, `safeNumber`, l'ancienne annulation par instantané, une dizaine de relais) ; `npm run dead-exports` donne la liste dans la CI, sans bloquer. Protégé par `scripts/check-dead-exports.test.ts`) · **Lot** : 2.1 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `src/components/ui/index.ts:11`, `src/hooks/useFiscalWatch.ts:19`, `src/lib/dates.ts:59`, `src/lib/motivation.ts:20`, `src/lib/projection.ts:109`
- **Preuve** : Analyse des imports : 150 exports jamais importés ailleurs, presque tous des types utilisés dans leur propre fichier. Réexports sans aucun lecteur : OverflowAction et ServerWatchRow. monthsBetween, exportée par dates.ts, n'est appelée que par son test. PAY_WINDOW_DAYS et IDLE_ACCOUNT_ID ne sont réexportées que pour des tests.
- **Conséquence** : Un développeur corrige monthsBetween, voit ses tests passer et croit avoir corrigé un calcul de l'app : aucune ligne de l'app ne s'en sert.
- **Cause racine** : Pas d'outil de détection dans la CI.
- **Remédiation cible** : Supprimer monthsBetween et son test ainsi que les deux réexports ; retirer `export` des types internes au fil de l'eau. Ajouter knip en mode informatif.
- **Tests attendus** : Typecheck et lint après suppression.

<a id="audit-repo-05"></a>

#### AUDIT-REPO-05 · `[P3 - Évolution Produit]` · Présentation du dépôt minimale sur GitHub

**Statut** : `[OUVERT]` (31 décembre 2026 : image d'aperçu et textes prêts, dans le lot 2.8 de la feuille de route ; reste à les coller dans GitHub, geste du propriétaire) · **Lot** : 2.8 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `README.md:1`, `README.md:378`
- **Preuve** : Description : « Pécule » ; aucun sujet (topics) ; le nom du dépôt est resté suivi-epargne ; 61 tags et une Release par mise en ligne.
- **Conséquence** : Dans une recherche GitHub ou un lien partagé, rien n'indique qu'il s'agit d'une app d'épargne française, sans serveur de données, sous licence AGPL.
- **Cause racine** : Réglages GitHub jamais complétés après le changement de nom.
- **Remédiation cible** : Description en une phrase, sujets (pwa, react, epargne, google-drive, cloudflare-workers), image d'aperçu tirée de public/presentation. Garder le nom du dépôt est un choix déjà fait.
- **Tests attendus** : Aucun.

<a id="audit-repo-06"></a>

#### AUDIT-REPO-06 · `[P3 - Évolution Produit]` · Version technique « 0.0.0 » et mesures datées qui ne correspondent plus

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (`package.json` en `0.9.0`, règle des deux numéros dans MAINTENANCE.md § 2 ; mesures recopiées retirées des commentaires ; `sitemap.xml` écrit au build ; protégé par `scripts/dependencies.test.ts` et `scripts/sitemap.test.ts`) · **Lot** : 2.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `package.json:5`, `scripts/check-bundle-size.mjs:18`, `vite.config.ts:194`, `public/sitemap.xml:5`
- **Preuve** : package.json : "version": "0.0.0" ; la vraie version est la tête de src/changelog.ts (2026.12.24-13). Commentaire du contrôle de taille : principal 232 kB, démarrage 586 kB en 20 fichiers ; mesuré le 24/12 : 277,73 kB et 643,14 kB en 21 fichiers. vite.config.ts annonce 89 entrées préchargées, il y en a 141. sitemap : 2026-11-08.
- **Conséquence** : Avant une « v1.0 », on lit 0.0.0 dans le dépôt et 2026.12.24-13 dans l'app. En réglant les plafonds de taille d'après le commentaire, on croit avoir 118 kB de marge sur le fichier principal, il en reste 72.
- **Cause racine** : Chiffres recopiés à la main dans des commentaires, version tenue ailleurs sans le dire dans package.json.
- **Remédiation cible** : Décider du nom de la v1.0 et de son lien avec la version datée, puis le noter dans MAINTENANCE.md. Retirer les mesures des commentaires et laisser le script les afficher. Générer lastmod au build.
- **Tests attendus** : changelogVersion.test.ts : ajouter la concordance avec package.json si la version y est écrite.

### Intégration et livraison

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-CI-01](#audit-ci-01) | P2 | Une fusion sur main n'attend que les types et tests unitaires : parcours e2e, tags et actions restent libres | 2.2 |
| [AUDIT-CI-02](#audit-ci-02) | P2 | Mises à jour de sécurité des outils en attente, et contrôle jamais bloquant, même pour le code livré | 2.2 |

<a id="audit-ci-01"></a>

#### AUDIT-CI-01 · `[P2 - Craft & Polish Pro]` · Une fusion sur main n'attend que les types et tests unitaires : parcours e2e, tags et actions restent libres

**Statut** : `[OUVERT]` (31 décembre 2026 : contrôle quotidien des règles en place, `scripts/check-repo-rules.mjs` ; reste le réglage sur GitHub, marche à suivre dans MAINTENANCE.md § 2) · **Lot** : 2.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `.github/workflows/ci.yml:184`, `.github/workflows/deploy.yml:1`
- **Preuve** : Règle « Protection de main » (gh, lecture) : seul contrôle exigé « Types, tests, build » ; les deux travaux « Tests de bout en bout » n'y sont pas ; le rôle administrateur contourne toujours. Aucune règle sur les tags v\*, pourtant autorisés dans les environnements cloudflare et github-pages. sha_pinning_required = false. Environnements « Preview » et « Production » sans règle.
- **Conséquence** : Une PR Dependabot casse le parcours de la paie : le bouton « Merge » est vert dès les tests unitaires. Le déploiement s'arrête ensuite (deploy.yml attend toute la CI), mais main est cassé et aucune correction urgente ne part avant réparation. Un tag v\* créé par erreur sur un ancien commit peut aussi être publié à la main.
- **Cause racine** : Les e2e ont été séparés en deux travaux sans mettre la règle à jour.
- **Remédiation cible** : Exiger les deux travaux e2e. Ajouter une règle sur v\* (ni déplacement ni suppression). Activer l'épinglage obligatoire par SHA, déjà respecté partout. Supprimer Preview et Production s'ils ne servent plus. Garder le contournement administrateur est un choix acceptable pour un projet à une personne.
- **Tests attendus** : Vérifier les réglages par `gh api` dans la surveillance hebdomadaire.
- **Nuance** : La mise en ligne reste protégée : deploy.yml attend toute la CI, parcours compris. Le risque se limite à une branche main cassée, avec un seul mainteneur.

<a id="audit-ci-02"></a>

#### AUDIT-CI-02 · `[P2 - Craft & Polish Pro]` · Mises à jour de sécurité des outils en attente, et contrôle jamais bloquant, même pour le code livré

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (audit du code livré bloquant, audit des outils informatif ; mises à jour de plus d'une semaine installées, aucune pull request Dependabot ouverte ; `allowScripts` au numéro installé ; protégé par `scripts/dependencies.test.ts`) · **Lot** : 2.2 · **Effort** : petit · **Vérification** : reproduit

- **Emplacements** : `.github/workflows/ci.yml:137`, `worker/package.json:22`, `edge/package.json:20`
- **Preuve** : npm audit : worker 3 failles « high » et edge 3 (ws, via miniflare et wrangler), correctif disponible ; app 1 « high » et 5 « moderate » (jsdom, outils). Étape en `continue-on-error: true`. PR ouvertes : n° 31 et 32 depuis le 01/12, n° 36 (14 mises à jour) depuis le 16/12. `allowScripts` autorise esbuild 0.28.1 et workerd 1.20261006.1, alors que 0.28.2 et 1.20261123.1 sont installés (avertissement npm dans les journaux).
- **Conséquence** : Une faille sérieuse touche un jour une dépendance livrée aux utilisateurs. L'étape reste verte, comme aujourd'hui, et la PR s'ajoute aux trois en attente. Les failles actuelles ne touchent que le poste de développement et la CI, pas l'app publiée.
- **Cause racine** : Un seul contrôle pour les outils et pour le code livré, donc jamais bloquant ; pas de rendez-vous pour vider les PR.
- **Remédiation cible** : Fusionner 31, 32 et 36. Séparer : `npm audit --omit=dev --audit-level=high` bloquant, le reste informatif. Mettre `allowScripts` à jour avec chaque montée de version.
- **Tests attendus** : L'étape bloquante elle-même ; vérifier qu'elle passe aujourd'hui.
- **Nuance** : Un rendez-vous mensuel existe (MAINTENANCE.md:128), et les alertes Dependabot signalent les failles. L'étape non bloquante est un choix écrit. Restent deux points : rendre bloquant l'audit du seul code livré, et remettre allowScripts à jour. Aucune faille ne touche l'app publiée ; la faille élevée de l'app est parse5, un outil de test.

### Documentation

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-DOC-01](#audit-doc-01) | P2 | README en retard sur l'app et très long, sans image ni fichier d'exemple pour la configuration | 2.8 |
| [AUDIT-DOC-02](#audit-doc-02) | P2 | Deux feuilles de route, et quatre documents qui se recouvrent | 2.8 |

<a id="audit-doc-01"></a>

#### AUDIT-DOC-01 · `[P2 - Craft & Polish Pro]` · README en retard sur l'app et très long, sans image ni fichier d'exemple pour la configuration

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (README ramené de 404 à moins de 150 lignes, avec trois captures récentes ; fonctions dans `docs/FONCTIONS.md`, code dans `docs/ARCHITECTURE.md` ; `.env.example`, et client Google lu dans `VITE_GOOGLE_CLIENT_ID`. Démarrage essayé sur un clone neuf. Tests : `src/services/drive/session.config.test.ts`, `scripts/check-doc-links.test.ts`) · **Lot** : 2.8 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `README.md:110`, `README.md:233`, `README.md:256`, `README.md:262`, `README.md:267`, `ROADMAP.md:112`, `src/services/drive/session.ts:15`
- **Preuve** : README.md : 53 658 octets, 19 paragraphes de plus de 600 caractères, aucune capture alors que public/presentation contient accueil.jpg, besoin.jpg et ma-paie.jpg. Dernière modification le 07/11, 13 mises à jour le 24/12. Zéro mention du répit, des liens Google Agenda, de la hausse de prix, du tableur, du paiement en plusieurs fois, de la page pour un proche ni de src/lib/clock.ts. Pas de .env.example à la racine.
- **Conséquence** : Un développeur clone le dépôt. La démo marche. Pour tester la connexion, il doit trouver que CLIENT_ID est écrit en dur dans session.ts et le remplacer dans un fichier versionné, puis créer .env.development.local à la main. Un visiteur, lui, ne voit pas à quoi ressemble l'app. Coquilles : « ; Les nouveaux taux » (ligne 110) et phrase finie par « ; » (ligne 267).
- **Cause racine** : Le README sert à la fois de vitrine, de manuel et de référence interne : trop lourd pour être mis à jour à chaque lot.
- **Remédiation cible** : Ramener le README à 150 lignes environ : une phrase, trois captures, démarrage, architecture en un schéma, liens. Déplacer le catalogue des fonctions dans docs/. Ajouter .env.example (VITE_BACKEND_URL, VITE_GOOGLE_CLIENT_ID) et lire l'identifiant client dans l'environnement avec la valeur actuelle par défaut.
- **Tests attendus** : Contrôle en CI des chemins, scripts et ancres cités (le script de l'audit n'en trouve aucun cassé aujourd'hui).
- **Nuance** : Le mode démo marche sans compte, et la section « Configuration Google Cloud » nomme CLIENT_ID et son fichier : le projet démarre, mais il faut chercher. Un CLIENT_ID est public par nature.

<a id="audit-doc-02"></a>

#### AUDIT-DOC-02 · `[P2 - Craft & Polish Pro]` · Deux feuilles de route, et quatre documents qui se recouvrent

**Statut** : `[RÉSOLU]` le 31 décembre 2026 (une seule feuille de route ; l'ancienne est `docs/HISTORIQUE.md`, close, ses notes techniques sont dans MAINTENANCE.md § 10 et ses échéances au § 4. `npm run check:docs`, bloquant dans la CI, refuse tout lien, chemin ou commande qui ne mène nulle part. Test : `scripts/check-doc-links.test.ts`) · **Lot** : 2.8 · **Effort** : moyen · **Vérification** : reproduit

- **Emplacements** : `ROADMAP.md:1`, `MAINTENANCE.md:1`, `README.md:1`, `CONTRIBUTING.md:1`
- **Preuve** : ROADMAP.md (47 Ko) mêle historique, idées refusées, notes techniques et travaux à venir. README.md fait 54 Ko, MAINTENANCE.md 73 Ko. Depuis aujourd'hui, `docs/ROADMAP.md` pilote la v1.0 : le dépôt a deux fichiers du même nom.
- **Conséquence** : Une session future lit le mauvais fichier, reprend une ligne « à faire » déjà refusée ou déjà faite.
- **Cause racine** : ROADMAP.md a servi à la fois de carnet de bord et de plan.
- **Remédiation cible** : `docs/ROADMAP.md` devient le seul plan. L'ancien fichier devient `docs/HISTORIQUE.md` (journal clos, idées refusées), ses notes techniques vont dans MAINTENANCE.md, ses échéances datées dans le calendrier de MAINTENANCE.md § 4. Un pointeur d'une ligne reste à la racine le temps de corriger les liens (scripts/check-backend.mjs:51 cite ROADMAP.md).
- **Tests attendus** : Contrôle des liens internes des fichiers .md dans la CI ; aucun lien mort après le déplacement.

---

## 9. Pilier 6 : critique produit et évolutions

### Ce que Pécule fait mieux que les autres

Les grandes apps du domaine se battent sur l'agrégation bancaire et l'assistant. Finary a ajouté en 2026 une vue des objectifs, un repérage des abonnements et un connecteur pour les assistants ([journal des versions](https://finary.com/fr/changelog)). Monarch mise sur la prévision de trésorerie et les objectifs, Copilot Money sur la qualité visuelle. Pécule tient une autre place : **aucune connexion bancaire, aucun compte tiers, un fichier qui vous appartient, et la fiscalité française de l'épargne** (quinzaines, PEA, assurance vie, PER, livrets, déclaration). Il ne faut pas courir après l'agrégation : elle est exclue par choix. Il faut rendre la saisie si courte et les chiffres si sûrs que la connexion ne manque pas.

Pour l'interface, la référence utile est Linear, qui a documenté sa façon de retirer du bruit sans retirer de fonctions ([refonte de l'interface](https://linear.app/now/how-we-redesigned-the-linear-ui), [dernière évolution](https://linear.app/now/behind-the-latest-design-refresh)).

### Ce qui est inachevé, redondant ou frustrant

| Constat de produit | Pourquoi c'est un problème | Où |
|---|---|---|
| Un mouvement ne se corrige pas | une faute de frappe oblige à supprimer et à ressaisir | AUDIT-PROD-04 |
| La recherche trouve sans montrer | un mouvement trouvé ouvre la fiche du compte, pas le mouvement | AUDIT-UX-08 |
| Trois outils pour filtrer les mouvements | recherche, compte et type ne se combinent pas | AUDIT-UX-10 |
| La paie est annoncée quatre fois le même jour | l'Accueil répète au lieu de guider | AUDIT-UX-01 |
| « Modifier » un abonnement semble sans effet | le formulaire s'ouvre hors de vue | AUDIT-UX-22 |
| Deux présentations de la même année | on ne sait pas laquelle ouvrir | AUDIT-UI-20 |
| « Demander à Pécule » ne s'arrête pas | plusieurs minutes d'attente sans issue | AUDIT-UX-29 |
| Les scénarios « Et si » se perdent | trois simulations effacées en changeant d'onglet | AUDIT-PROD-01 |
| L'écran Parents sera sans objet en janvier | aucun investissement à y faire | AUDIT-UX-23 |

### Évolutions proposées

Critère : fort effet, adapté à l'architecture (un document, des commandes pures, un téléphone), sans nouvelle entrée de menu ni carte permanente à l'Accueil. Les idées déjà refusées par le propriétaire (liste dans [`HISTORIQUE.md`](HISTORIQUE.md)) n'y figurent pas.

| Évolution | Effet | Recommandation |
|---|---|---|
| Rapprocher chaque compte de sa banque (AUDIT-PROD-03) | transforme « je crois que c'est juste » en « expliqué au centime » | **à garder pour la v1.0** |
| Corriger un mouvement (AUDIT-PROD-04) | supprime la plus grosse friction de saisie, et répare les données abîmées | **à garder pour la v1.0** |
| Total des comptes, scénarios gardés, plafond du LDDS, suppression en un geste (AUDIT-PROD-01) | quatre petites finitions très visibles | **à garder pour la v1.0** |
| Retraits prévus dans l'agenda (AUDIT-PROD-02) | cohérence, coût minime | **à garder pour la v1.0** |
| Historique des opérations (AUDIT-PROD-06) | filet de sécurité supplémentaire | après la v1.0 |
| Parcours guidé (AUDIT-PROD-07) | rend l'app compréhensible sans personne à côté | demandé par le propriétaire, une fois les écrans stabilisés |
| Raccourcis clavier globaux (AUDIT-PROD-05) | usage presque entièrement sur téléphone | ne pas faire |

### Évolutions

| Constat | Sév. | Titre | Lot |
|---|---|---|---|
| [AUDIT-PROD-01](#audit-prod-01) | P3 | Évolutions utiles : total des comptes, scénarios gardés, plafond du LDDS, suppression en un geste | 4.6 |
| [AUDIT-PROD-02](#audit-prod-02) | P3 | L'agenda n'affiche pas les retraits prévus par « J'ai besoin d'argent » | 4.6 |
| [AUDIT-PROD-03](#audit-prod-03) | P3 | Évolution : rapprocher chaque compte de sa banque, et dire « expliqué au centime » ou « 12,40 € sans explication » | 4.6 |
| [AUDIT-PROD-04](#audit-prod-04) | P3 | Évolution : corriger le montant ou la date d'un mouvement sans le supprimer | 4.6 |
| [AUDIT-PROD-05](#audit-prod-05) | P3 | Évolution : raccourcis clavier sur ordinateur | 4.6 |
| [AUDIT-PROD-06](#audit-prod-06) | P3 | Évolution : un historique des opérations, pour revenir en arrière après la disparition du message « Annuler » | 4.6 |
| [AUDIT-PROD-07](#audit-prod-07) | P3 | Évolution : un parcours guidé, une fois au premier lancement, puis dans les Paramètres | 4.6 |

<a id="audit-prod-01"></a>

#### AUDIT-PROD-01 · `[P3 - Évolution Produit]` · Évolutions utiles : total des comptes, scénarios gardés, plafond du LDDS, suppression en un geste

**Statut** : `[RÉSOLU]` · **Lot** : 4.6 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/components/AccountsView.tsx:114`, `src/components/Simulator.tsx:81`, `src/components/Simulator.tsx:265`, `src/components/settings/SalarySections.tsx:189`, `src/app/useAccountActions.ts:278`
- **Preuve** : Simulator : const [scenarios, setScenarios] = useState&lt;Scenario[]>([]) ; value={target} avec target = 0.<br>
  SalarySections : champs « Plafond du Livret A » et « Plafond du LEP » seulement, alors que ceilings.ldds est lu par AssistantPilot.tsx:232 et planning.ts:144.
- **Conséquence** : Mes comptes liste 8 200 €, 7 500 €, 3 000 €, 4 300 € et 3 900 € sans jamais donner les 26 900 €. Dans « Et si », trois scénarios composés sont perdus en changeant d'onglet, et l'objectif facultatif affiche « 0 ». Si le plafond du LDDS change, on ne peut pas le corriger à la main comme celui du Livret A. Supprimer un mouvement demande une confirmation puis propose encore « Annuler » : une seule des deux sécurités suffit.
- **Cause racine** : Points laissés de côté au fil des ajouts, sans effet sur les données.
- **Remédiation cible** : Ligne de total en bas du tableau (votre part, et total banque tant que les parents existent). Garder les scénarios dans la mémoire de l'onglet. Champ d'objectif vide par défaut. Ajouter le plafond du LDDS. Pour un mouvement simple, supprimer directement avec « Annuler » ; garder la question pour un virement à deux comptes ou un compte entier.
- **Tests attendus** : Total affiché égal à la somme des lignes. Scénarios retrouvés après un changement d'onglet. Plafond du LDDS modifiable et repris par le Pilotage.

<a id="audit-prod-02"></a>

#### AUDIT-PROD-02 · `[P3 - Évolution Produit]` · L'agenda n'affiche pas les retraits prévus par « J'ai besoin d'argent »

**Statut** : `[RÉSOLU]` · **Lot** : 4.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/agenda.ts:26`, `src/lib/plannedWithdrawals.ts:1`, `src/components/Dashboard.tsx:322`
- **Preuve** : plannedWithdrawals est lu par l'Accueil (duePlannedWithdrawals), jamais par buildAgenda ni par calendarLinks.
- **Conséquence** : Il prévoit de retirer 1 500 € le 15 février. L'Accueil le lui rappellera le moment venu, mais l'agenda de février ne montre rien d'ici là.
- **Cause racine** : Les retraits prévus sont arrivés après l'agenda et n'y ont pas été branchés.
- **Remédiation cible** : Ajouter une catégorie « Retrait prévu » à buildAgenda, avec compte et montant, sans l'envoyer d'office vers Google Agenda.
- **Tests attendus** : agenda.test.ts : retrait prévu présent à sa date, absent une fois enregistré ou supprimé.

<a id="audit-prod-03"></a>

#### AUDIT-PROD-03 · `[P3 - Évolution Produit]` · Évolution : rapprocher chaque compte de sa banque, et dire « expliqué au centime » ou « 12,40 € sans explication »

**Statut** : `[RÉSOLU]` · **Lot** : 4.6 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/freshness.ts:1`, `src/lib/statementImport.ts:295`, `src/components/AccountsView.tsx:1`
- **Preuve** : Pécule sait déjà quand un solde a été vérifié (`balanceCheckedAt`), lit des relevés et calcule l'écart d'un relevé. Aucun écran ne dit si les mouvements notés expliquent le solde d'un compte.
- **Conséquence** : Vous actualisez votre livret : la banque affiche 8 212,40 €, vos mouvements en expliquent 8 200 €. Pécule enregistre l'écart comme une actualisation, et la question « d'où viennent ces 12,40 € ? » reste sans réponse.
- **Cause racine** : Fonction jamais demandée : le solde est la vérité, les mouvements en sont la conséquence.
- **Remédiation cible** : S'appuyer sur `auditDocument` (AUDIT-DATA-12). Dans la fiche d'un compte : « Expliqué au centime jusqu'au 24 décembre » ou l'écart, avec trois réponses en un geste (intérêts, dépôt oublié, correction). Ni entrée de menu, ni carte de plus à l'Accueil. C'est la réponse d'une app sans connexion bancaire à ce que les agrégateurs font avec elle.
- **Tests attendus** : Compte entièrement expliqué, écart positif, écart négatif, part des parents ; chaque réponse ramène l'écart à zéro et s'annule.

<a id="audit-prod-04"></a>

#### AUDIT-PROD-04 · `[P3 - Évolution Produit]` · Évolution : corriger le montant ou la date d'un mouvement sans le supprimer

**Statut** : `[RÉSOLU]` · **Lot** : 4.6 · **Effort** : moyen · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/commands/edits.ts:12`, `src/lib/commands/movements.ts:44`, `src/components/Journal.tsx:1`
- **Preuve** : Les commandes sur un mouvement existant se limitent à renommer, marquer « Pas de l'épargne » et supprimer. Ni le montant ni la date ne se corrigent.
- **Conséquence** : Vous avez tapé 150 € au lieu de 105 €. Il faut supprimer le mouvement puis le ressaisir, en perdant au passage son lien avec la paie ou l'autre moitié du virement. C'est aussi la seule réparation possible d'un mouvement sans date (AUDIT-DATA-04).
- **Cause racine** : Aucune commande de modification, sans doute à cause des soldes, des versements cumulés et des virements liés qu'elle doit tenir ensemble.
- **Remédiation cible** : Une commande pure `editMovement` (montant, date, libellé, nature) qui défait puis rejoue par `applyMovement`, garde `payId`, `linkId` et l'autre moitié d'un virement, et s'annule exactement. Toucher une ligne du Journal ouvre une feuille de détail où se rangent aussi les deux actions posées aujourd'hui sous chaque ligne (AUDIT-UX-09).
- **Tests attendus** : Banc de propriétés étendu à `editMovement` ; virement interne corrigé des deux côtés ; mouvement de paie, retrait d'un PEA, restitution refusée ; annulation exacte.

<a id="audit-prod-05"></a>

#### AUDIT-PROD-05 · `[P3 - Évolution Produit]` · Évolution : raccourcis clavier sur ordinateur

**Statut** : `[NON RETENU]` · **Lot** : 4.6 · **Effort** : petit · **Vérification** : lu dans le code

- **Emplacements** : `src/components/Modal.tsx:146`, `src/lib/tablist.ts:11`
- **Preuve** : Le clavier est bien géré dans les fenêtres, onglets, menus et formulaires (Échap, flèches, Début, Fin, Entrée). Il n'existe aucun raccourci global (rechercher, ajouter un mouvement).
- **Conséquence** : Sur ordinateur, ajouter dix mouvements demande dix allers-retours à la souris.
- **Cause racine** : Usage presque entièrement sur téléphone.
- **Remédiation cible** : Deux raccourcis seulement s'ils sont demandés : « / » pour la recherche, « n » pour un mouvement, inactifs dans un champ. Recommandation : ne pas le faire tant que l'usage reste sur téléphone.
- **Décision** : non retenu le 1er janvier 2027, sans code, comme l'arbitrage le recommande. À rouvrir si l'usage passe à l'ordinateur.
- **Tests attendus** : Raccourci sans effet dans un champ de saisie et dans une fenêtre ouverte.

<a id="audit-prod-06"></a>

#### AUDIT-PROD-06 · `[P3 - Évolution Produit]` · Évolution : un historique des opérations, pour revenir en arrière après la disparition du message « Annuler »

**Statut** : `[NON RETENU]` · **Lot** : 4.6 · **Effort** : grand · **Vérification** : lu dans le code

- **Emplacements** : `src/lib/commands/types.ts:28`, `src/components/Toast.tsx:75`, `src/services/setAsideVersions.ts:1`
- **Preuve** : L'annulation vit 10 secondes au doigt, 30 au clavier. Ensuite, il reste les copies mensuelles et les versions mises de côté, qui remplacent tout le fichier.
- **Conséquence** : Vous remarquez le soir une suppression faite le matin. Aucun moyen de la défaire seule.
- **Cause racine** : Une opération n'est pas enregistrée comme telle : seul son résultat l'est.
- **Remédiation cible** : Une fois l'annulation refaite par opérations inverses (AUDIT-DATA-01), garder les trente dernières sur l'appareil, avec « Défaire » quand c'est encore possible et une explication sinon. Recommandation : après la v1.0, car tout dépend de la solidité de AUDIT-DATA-01.
- **Décision** : non retenu pour la v1.0, sans code, comme l'arbitrage le recommande. À reprendre après elle.
- **Tests attendus** : Défaire une opération ancienne avec et sans opérations postérieures sur le même compte ; refus expliqué ; aucune donnée envoyée sur Drive.

<a id="audit-prod-07"></a>

#### AUDIT-PROD-07 · `[P3 - Évolution Produit]` · Évolution : un parcours guidé, une fois au premier lancement, puis dans les Paramètres

**Statut** : `[RÉSOLU]` · **Lot** : 4.6 · **Effort** : moyen · **Vérification** : demande du propriétaire, 25 décembre 2026

- **Emplacements** : `src/components/dashboard/HomeCards.tsx:28`, `src/components/Settings.tsx`
- **Preuve** : au premier lancement, une carte « Bienvenue dans Pécule » résume l'app en trois étapes, puis disparaît dès le premier compte. Rien ne présente ensuite Actualiser, la paie, les projets ou la sauvegarde, et rien ne permet d'y revenir.
- **Conséquence** : On découvre l'app par hasard. Des fonctions utiles restent ignorées, et une personne à qui l'on montre Pécule a besoin d'explications.
- **Cause racine** : L'app a grandi avec un seul utilisateur, qui connaissait chaque ajout.
- **Remédiation cible** : Cinq ou six étapes au plus, une idée et une phrase par étape, posées sur les vrais écrans : ajouter un compte, actualiser un solde, enregistrer une paie, suivre un projet, retrouver sa sauvegarde. Proposé une seule fois, à la création du premier compte ; « Passer » à chaque étape ; repris là où l'on s'était arrêté. Ensuite, « Revoir le parcours guidé » dans les Paramètres, sans nouvelle entrée de menu. Il ne modifie aucune donnée. Un utilisateur déjà installé ne le voit pas s'ouvrir tout seul. À écrire après la phase 3, sur les écrans définitifs.
- **Tests attendus** : proposé une fois et une seule, y compris sur un second appareil ; passé, repris, rouvert depuis les Paramètres ; clavier, lecteur d'écran et mouvement réduit ; aucune donnée changée ; 320 px et texte à 200 %.

---

## 10. Table de tous les constats

Par lot d'exécution. À la clôture d'un lot, le statut de chaque constat passe à `[RÉSOLU]` ci-dessous **et** dans son détail.

| Lot | Constat | Sév. | Titre | Statut |
|---|---|---|---|---|
| 1.0 | [AUDIT-RES-01](#audit-res-01) | P0 | Le certificat du site expire le 31 décembre 2026, son renouvellement est bloqué, et la surveillance affiche « tout va bien » | `[RÉSOLU]` |
| 1.0 | [AUDIT-SEC-01](#audit-sec-01) | P1 | Une ancienne clé Gemini reste dans l'historique public, et rien ne prouve qu'elle a été supprimée | `[RÉSOLU]` |
| 1.1 | [AUDIT-DATA-06](#audit-data-06) | P1 | Clôture de l'année : un champ vidé enregistre 0 €, et un chiffre en trop passe sans question | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-01](#audit-fin-01) | P1 | Clôture : « Enregistrer mes saisies » enregistre aussi les intérêts calculés que vous n'avez pas tapés, et marque le solde comme vérifié | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-02](#audit-fin-02) | P1 | Clôture : la coche « Déjà enregistrés » est ignorée, les intérêts sont ajoutés une seconde fois au solde | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-03](#audit-fin-03) | P1 | Clôture : intérêts notés en janvier, puis solde bancaire du 31 décembre saisi : comptés deux fois, et en épargne | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-04](#audit-fin-04) | P1 | Livret bancaire, CEL et PEL : intérêts proposés avant impôt, alors que la banque crédite le net | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-05](#audit-fin-05) | P1 | Clôture : toute correction positive depuis le 31 décembre passe pour « intérêts enregistrés » | `[RÉSOLU]` |
| 1.1 | [AUDIT-FIN-06](#audit-fin-06) | P1 | Clôture d'un placement : « Versements 2026 » déduit les retraits, d'où de faux versements | `[RÉSOLU]` |
| 1.1 | [AUDIT-UX-03](#audit-ux-03) | P2 | Clôture de l'année : quitter la feuille perd les montants tapés, sans avertir | `[RÉSOLU]` |
| 1.2 | [AUDIT-FIN-07](#audit-fin-07) | P1 | Restitution datée du 2 janvier 2027 ou après : les intérêts 2026 offerts disparaissent du relevé, et l'écran conseille d'attendre le 1er janvier 2028 | `[RÉSOLU]` |
| 1.2 | [AUDIT-FIN-08](#audit-fin-08) | P1 | Évolution : dès la restitution aux parents, le chiffre de tête annonce une grosse perte en rouge alors que votre part augmente | `[RÉSOLU]` |
| 1.2 | [AUDIT-FIN-09](#audit-fin-09) | P1 | Fiche d'un compte : baisser « Votre part » crée du capital des parents, sans champ visible en mode solo | `[RÉSOLU]` |
| 1.2 | [AUDIT-BUG-20](#audit-bug-20) | P2 | Journal : la restitution aux parents apparaît deux fois (19 000 € affichés pour 9 500 € rendus) | `[RÉSOLU]` |
| 1.2 | [AUDIT-BUG-25](#audit-bug-25) | P2 | Restitution : une date vide ou future est acceptée par l'écran | `[RÉSOLU]` |
| 1.2 | [AUDIT-DATA-17](#audit-data-17) | P2 | Supprimer un ancien mouvement de la part des parents peut effacer leur capital restant, sans refus ni message | `[RÉSOLU]` |
| 1.2 | [AUDIT-FIN-10](#audit-fin-10) | P2 | Plan solo : les intérêts de l'année écoulée et les versements d'ici la restitution manquent | `[RÉSOLU]` |
| 1.2 | [AUDIT-FIN-11](#audit-fin-11) | P2 | Intérêts d'un compte ajouté en cours d'année : la part des parents compte depuis le 1er janvier, et une date d'ouverture inconnue ampute l'année | `[RÉSOLU]` |
| 1.2 | [AUDIT-UI-22](#audit-ui-22) | P2 | Plan solo : montant négatif accepté, champ figé, détail illisible sur téléphone | `[RÉSOLU]` |
| 1.2 | [AUDIT-UX-18](#audit-ux-18) | P2 | Téléphone : « Confirmer le solde » est proposé à côté d'un montant qui n'est pas celui de la banque | `[RÉSOLU]` |
| 1.2 | [AUDIT-UX-23](#audit-ux-23) | P2 | Écran Parents : le total est au troisième écran, sous deux longues cartes à boutons pleins | `[RÉSOLU]` |
| 1.3 | [AUDIT-TEST-01](#audit-test-01) | P2 | Le banc de propriétés des commandes ne vérifie ni la somme des mouvements, ni les versements cumulés après suppression, ni les annulations tardives | `[RÉSOLU]` |
| 1.3 | [AUDIT-TEST-02](#audit-test-02) | P2 | Les parcours de bout en bout dépendent du jour réel : une mise en ligne peut être bloquée sans changement de code | `[RÉSOLU]` |
| 1.3 | [AUDIT-TYPE-02](#audit-type-02) | P2 | Les tests du serveur et des en-têtes ne sont jamais vérifiés par TypeScript : 18 erreurs cachées | `[RÉSOLU]` |
| 1.3 | [AUDIT-TEST-04](#audit-test-04) | P3 | Marge de couverture mince, et fichiers de tests sautés quand la machine est chargée | `[RÉSOLU]` |
| 1.4 | [AUDIT-DATA-01](#audit-data-01) | P1 | « Annuler » n'est exact que pour la dernière opération : deux annulations à la suite remettent l'opération qu'on vient d'annuler, ou font disparaître de l'argent | `[RÉSOLU]` |
| 1.4 | [AUDIT-DATA-02](#audit-data-02) | P1 | Actualiser : « Annuler » efface un mouvement ajouté juste après, sur n'importe quel compte | `[RÉSOLU]` |
| 1.4 | [AUDIT-BUG-06](#audit-bug-06) | P2 | « Mouvements qui s'annulent » : le nettoyage rouvre une ligne de paie et laisse des versements cumulés faux | `[RÉSOLU]` |
| 1.4 | [AUDIT-DATA-03](#audit-data-03) | P2 | Une annulation refusée est muette, et la paie (ou la restitution, les taux, le retrait prévu) est remise quand même | `[RÉSOLU]` |
| 1.4 | [AUDIT-FIN-20](#audit-fin-20) | P2 | Décocher une ligne ou supprimer la paie après « Tout est fait » fait baisser le patrimoine : l'argent ne revient pas sur le compte courant | `[RÉSOLU]` |
| 1.5 | [AUDIT-BUG-01](#audit-bug-01) | P1 | Mouvement rapide : toucher un libellé récent remplace en silence le montant déjà tapé | `[RÉSOLU]` |
| 1.5 | [AUDIT-BUG-02](#audit-bug-02) | P1 | Montants illisibles avalés en silence dans les champs qui n'utilisent pas NumberInput : charge à 0 €, montant fixe à 1,25 €, frais effacés | `[RÉSOLU]` |
| 1.5 | [AUDIT-DATA-04](#audit-data-04) | P1 | « Ajouter un mouvement » accepte une date vide : le montant sort de l'épargne du mois et l'historique du taux d'épargne disparaît | `[RÉSOLU]` |
| 1.5 | [AUDIT-DATA-05](#audit-data-05) | P1 | La fiche d'un compte réécrit un solde périmé : un dépôt fait pendant qu'elle est ouverte est annulé | `[RÉSOLU]` |
| 1.5 | [AUDIT-BUG-18](#audit-bug-18) | P2 | Champ montant : une saisie illisible garde le début du nombre tout en annonçant « la valeur précédente est conservée » | `[RÉSOLU]` |
| 1.5 | [AUDIT-BUG-19](#audit-bug-19) | P2 | Mouvement rapide : une mise à jour Drive reçue pendant la saisie vide le formulaire | `[RÉSOLU]` |
| 1.5 | [AUDIT-BUG-24](#audit-bug-24) | P2 | Actualiser, « Total banque » : l'erreur affichée n'empêche pas d'enregistrer l'ancienne valeur tapée | `[RÉSOLU]` |
| 1.5 | [AUDIT-DATA-20](#audit-data-20) | P2 | Fiche d'un compte : « Solde total » vidé enregistre 0 €, sans question ni « Annuler » | `[RÉSOLU]` |
| 1.5 | [AUDIT-FIN-30](#audit-fin-30) | P2 | Pilotage : passer sur « Brut mensuel » change le salaire, et vider le net enregistre un brut négatif | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-07](#audit-bug-07) | P2 | Relevé CSV : un crédit négatif devient une entrée, et le solde peut être pris sur la mauvaise ligne quand toutes les opérations sont du même jour | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-16](#audit-bug-16) | P2 | « J'ai besoin d'argent » : deux lignes sur le même compte dépassent le solde, l'écran affiche −500 € et accepte le retrait prévu | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-17](#audit-bug-17) | P2 | Mise à jour des taux des livrets : « 17 » au lieu de « 1,7 » s'applique à tous les livrets, sans garde-fou ni « Annuler » ; plantage si un livret arrive après l'ouverture | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-21](#audit-bug-21) | P2 | Relevé à cheval sur deux années : le bouton promet 9,50 € de frais en 2027, seuls 2 € y vont | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-22](#audit-bug-22) | P2 | Avantages salariaux : aucun contrôle sur les pourcentages, « −-10,00 € à votre charge » | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-23](#audit-bug-23) | P2 | Dons : une date mal tapée est enregistrée puis le don disparaît, et l'ajout n'est jamais confirmé | `[RÉSOLU]` |
| 1.6 | [AUDIT-BUG-28](#audit-bug-28) | P2 | Mes comptes : retirer la dernière étiquette filtrée vide l'écran | `[RÉSOLU]` |
| 1.6 | [AUDIT-DATA-18](#audit-data-18) | P2 | Relecture d'une fiche de paie : « Enregistrer » accepte un mois illisible et perd un montant signalé en erreur | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-12](#audit-fin-12) | P1 | Supprimer un retrait (ou un virement sortant) d'un placement gonfle ses versements cumulés : l'impôt affiché devient trop bas | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-13](#audit-fin-13) | P1 | PEA de moins de 5 ans : l'impôt d'un retrait partiel est très sous-estimé, car la clôture rend tout le gain imposable | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-14](#audit-fin-14) | P1 | Un nouveau plafond légal accepté dans la veille fiscale n'atteint jamais les comptes existants | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-15](#audit-fin-15) | P1 | Un transfert d'un PER vers un autre est compté comme un versement déductible | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-21](#audit-fin-21) | P2 | Plafonds légaux du PEL et du PEA absents de la répartition de la paie | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-22](#audit-fin-22) | P2 | Corriger les « Versements cumulés » dans la fiche d'un placement crée une épargne fictive, sans le dire | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-23](#audit-fin-23) | P2 | Deux calculs du solde à une date passée : « Votre année » et l'archive annuelle se contredisent | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-28](#audit-fin-28) | P2 | Veille fiscale : un changement de taux du barème est proposé sans être montré, et un barème ancien ou incomplet est accepté | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-32](#audit-fin-32) | P2 | Rendement : taux et plafonds écrits en dur dans les textes, et colonne « Si tout retiré » trompeuse | `[RÉSOLU]` |
| 1.7 | [AUDIT-FIN-33](#audit-fin-33) | P3 | Intérêts de l'année affichés avant impôt dans « Votre année », le résumé donné à Gemini et les rappels du serveur | `[RÉSOLU]` |
| 1.7 | [AUDIT-UX-30](#audit-ux-30) | P2 | Taux du Livret A et du LDDS : la tâche peut annoncer « 1,5 % → 1,5 % » | `[RÉSOLU]` |
| 1.8 | [AUDIT-FIN-16](#audit-fin-16) | P1 | Supprimer un livret vidé par virement transforme ce virement en épargne nouvelle (« Placé », bon mois, taux d'épargne) | `[RÉSOLU]` |
| 1.8 | [AUDIT-FIN-17](#audit-fin-17) | P1 | La trajectoire et « livret plein dans X mois » ignorent « Repartir de zéro » | `[RÉSOLU]` |
| 1.8 | [AUDIT-FIN-19](#audit-fin-19) | P1 | Les mois d'avant le premier versement comptent comme des mois à 0 € : taux d'épargne et fourchette du simulateur faux la première année | `[RÉSOLU]` |
| 1.8 | [AUDIT-BUG-05](#audit-bug-05) | P2 | Mouvements réguliers : deux versements de même montant sur le même compte s'éteignent ensemble, et des intérêts du même montant suffisent | `[RÉSOLU]` |
| 1.8 | [AUDIT-BUG-08](#audit-bug-08) | P2 | Bons mois : série, record et joker sont recalculés sur 12 mois seulement et contredisent « Votre année » | `[RÉSOLU]` |
| 1.8 | [AUDIT-FIN-25](#audit-fin-25) | P2 | « Votre année » : la note « vos mouvements n'expliquent pas… » s'affiche à cause des intérêts et des cours pourtant enregistrés | `[RÉSOLU]` |
| 1.8 | [AUDIT-FIN-27](#audit-fin-27) | P2 | Bilan du mois et repères de la courbe : le compte courant passe pour un retrait d'épargne | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-18](#audit-fin-18) | P1 | « Avant la paie » : un virement coché après le solde noté disparaît du calcul, le plus bas annoncé est trop haut | `[RÉSOLU]` |
| 1.9 | [AUDIT-BUG-15](#audit-bug-15) | P2 | « Recalculer le plan » garde l'ancien montant de la ligne qu'on vient de décocher, et c'est lui qui est enregistré | `[RÉSOLU]` |
| 1.9 | [AUDIT-BUG-27](#audit-bug-27) | P2 | « Une page pour un proche » liste comme en cours un paiement en plusieurs fois déjà terminé | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-24](#audit-fin-24) | P2 | Paie avec frais remboursés : corriger le montant d'après la fiche ne met plus à jour « ce qui restait avant la paie » | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-26](#audit-fin-26) | P2 | Simulateur : un achat est payé avec de l'argent bloqué (compte à terme, PEL de moins de 4 ans, compte marqué « bloqué ») | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-29](#audit-fin-29) | P2 | Rituel de paie : si l'épargne saisie est trop haute, Pécule dit qu'il manque de l'argent « pour les virements fixes » | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-31](#audit-fin-31) | P2 | Deux fiches de paie d'un même mois ne sont jamais additionnées : courbe fausse, fausse hausse de salaire, paie sous-estimée | `[RÉSOLU]` |
| 1.9 | [AUDIT-FIN-34](#audit-fin-34) | P3 | Paie déclarée après un prélèvement du mois : il est retiré deux fois de l'argent à répartir | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-01](#audit-time-01) | P1 | « Résiliez avant le… » : date trop tardive de un à trois jours quand le prélèvement tombe en fin de mois | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-02](#audit-time-02) | P1 | « Demander à Pécule » : du jour de paie de décembre au 31, le total « depuis le 1er janvier » repart presque de zéro | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-03](#audit-time-03) | P2 | Un taux annoncé pour plus tard s'affiche et sert tout de suite | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-04](#audit-time-04) | P2 | Préavis déjà passé : l'écran demande encore de résilier avant une date dépassée, et l'agenda perd l'abonnement | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-05](#audit-time-05) | P2 | Fiche de paie enregistrée entre minuit et 1 h (2 h l'été) : le mois d'épargne commence la veille | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-06](#audit-time-06) | P2 | « Jour de paie » vers Google Agenda : le 27 décembre 2026, un dimanche, alors que Pécule attend la paie le 24 | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-07](#audit-time-07) | P2 | Abonnements : dates figées si l'app reste ouverte plusieurs jours | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-08](#audit-time-08) | P2 | Conflit entre appareils : fichier exporté daté de la veille après minuit, et zone de confirmation mal décrite | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-09](#audit-time-09) | P2 | Bilan de paie : le mois passé est jugé avec le plan d'épargne d'aujourd'hui | `[RÉSOLU]` |
| 1.10 | [AUDIT-TIME-10](#audit-time-10) | P2 | Simulateur : les paies déclarées ne sont pas transmises, un versement fait le jour d'une paie en avance compte dans le mauvais mois | `[RÉSOLU]` |
| 1.10 | [AUDIT-FIN-37](#audit-fin-37) | P3 | Assurance vie en fonds euros : les prélèvements sociaux retenus chaque année par l'assureur ne sont pas retirés des intérêts affichés | `[RÉSOLU]` |
| 1.10 | [AUDIT-FIN-38](#audit-fin-38) | P3 | « Votre année 2025 » : les intérêts d'avant 2026 sont calculés avec les prélèvements sociaux de 2026 | `[RÉSOLU]` |
| 1.11 | [AUDIT-DATA-11](#audit-data-11) | P1 | Un fichier à la date ou à la fréquence illisible fige l'app, et peut arrêter la tournée de rappels du serveur | `[RÉSOLU]` |
| 1.11 | [AUDIT-DATA-12](#audit-data-12) | P2 | Aucun contrôle ne vérifie que l'historique des mouvements explique bien les soldes | `[RÉSOLU]` |
| 1.11 | [AUDIT-DATA-19](#audit-data-19) | P2 | Réponse de l'IA gardée sans contrôle de forme : une tranche vide fait échouer l'app à chaque ouverture | `[RÉSOLU]` |
| 1.12 | [AUDIT-BUG-04](#audit-bug-04) | P1 | Une panne de réseau s'affiche comme « aucune sauvegarde » et retire le bouton Restaurer | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-07](#audit-data-07) | P1 | « Restaurer cette sauvegarde » écrase Drive sans comparer, sans mettre de côté et sans « Annuler » ; « Ignorer » efface la seule copie | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-08](#audit-data-08) | P1 | Fichier Drive illisible : la copie « restaurée » ou importée s'affiche mais n'est jamais enregistrée | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-09](#audit-data-09) | P1 | Un nouveau fichier Drive vide remplace la dernière copie complète du téléphone, sans avertissement | `[RÉSOLU]` |
| 1.12 | [AUDIT-ARCH-01](#audit-arch-01) | P2 | Moteur de synchronisation éclaté en hooks : les mêmes règles sont recopiées à la main sur chaque chemin et oubliées sur certains | `[RÉSOLU]` |
| 1.12 | [AUDIT-BUG-26](#audit-bug-26) | P2 | Reprise d'une copie mensuelle quand le fichier a disparu : jamais testée, et deux messages faux | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-13](#audit-data-13) | P2 | Déconnexion pendant un envoi : la réponse de Drive réécrit une copie complète et un portefeuille vide proposé à « restaurer » | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-14](#audit-data-14) | P2 | Versions mises de côté effacées quand la session expire seule, bien avant les 30 jours annoncés | `[RÉSOLU]` |
| 1.12 | [AUDIT-DATA-16](#audit-data-16) | P2 | Versions mises de côté illisibles : l'écran dit « Aucune version » et toute restauration est refusée sans issue | `[RÉSOLU]` |
| 1.13 | [AUDIT-BUG-03](#audit-bug-03) | P1 | Drive qui se tait ou coupe pendant sa réponse : enregistrement bloqué sans message, ou « erreur inattendue » au lieu de « hors ligne » | `[RÉSOLU]` |
| 1.13 | [AUDIT-DATA-10](#audit-data-10) | P1 | Stockage du navigateur plein : la saisie n'est plus protégée sur l'appareil, et rien ne le dit | `[RÉSOLU]` |
| 1.13 | [AUDIT-BUG-09](#audit-bug-09) | P2 | Saisie perdue en silence si le réseau revient pendant l'ouverture de la copie hors ligne | `[RÉSOLU]` |
| 1.13 | [AUDIT-BUG-10](#audit-bug-10) | P2 | Faux conflit au changement de mois : l'écran « Vos données ont changé ici » s'ouvre sans aucune saisie | `[RÉSOLU]` |
| 1.13 | [AUDIT-BUG-11](#audit-bug-11) | P2 | « Tout enregistrer » affiche « Enregistré » alors que seule la saisie précédente est arrivée sur Drive | `[RÉSOLU]` |
| 1.13 | [AUDIT-BUG-12](#audit-bug-12) | P2 | États dérivés qui ne suivent pas leur cause : pastille de l'icône et hausse de salaire | `[RÉSOLU]` |
| 1.13 | [AUDIT-DATA-15](#audit-data-15) | P2 | Miroir des saisies : un échec d'écriture est avalé, et deux onglets se partagent la même place | `[RÉSOLU]` |
| 1.13 | [AUDIT-DATA-21](#audit-data-21) | P2 | Deux comptes Google sur le même appareil : les copies locales connaissent leur fichier, pas leur compte | `[RÉSOLU]` |
| 1.13 | [AUDIT-UX-26](#audit-ux-26) | P2 | Le premier enregistrement de chaque ouverture n'affiche jamais « Enregistré » | `[RÉSOLU]` |
| 1.13 | [AUDIT-UX-27](#audit-ux-27) | P2 | Le détail de la synchronisation dit faux dans deux cas : « nouvel essai prévu » et « À jour » | `[RÉSOLU]` |
| 1.14 | [AUDIT-RES-02](#audit-res-02) | P1 | Rappels quotidiens : une panne du jeton Google est comptée comme une tournée réussie | `[RÉSOLU]` |
| 1.14 | [AUDIT-ARCH-06](#audit-arch-06) | P2 | Adresse du serveur en dur dans le service worker des notifications, oubliée par la procédure de déménagement | `[RÉSOLU]` |
| 1.14 | [AUDIT-BUG-13](#audit-bug-13) | P2 | « Me le rappeler demain » : report accepté en apparence alors qu'il ne l'est pas, et adresse du serveur écrite en dur | `[RÉSOLU]` |
| 1.14 | [AUDIT-BUG-14](#audit-bug-14) | P2 | Panne interne de Google (500 avec texte JSON) prise pour un refus : « Reconnectez-vous » envoyé à tort | `[RÉSOLU]` |
| 1.14 | [AUDIT-RES-03](#audit-res-03) | P2 | Rappel marqué « envoyé » pour 400 jours alors que le service de notifications le jette après 24 heures | `[RÉSOLU]` |
| 1.14 | [AUDIT-RES-04](#audit-res-04) | P2 | /status attend le site sans limite : un site lent se lit comme un serveur en panne | `[RÉSOLU]` |
| 1.14 | [AUDIT-RES-05](#audit-res-05) | P2 | La surveillance « chaque matin à 6 h 30 UTC » passe l'après-midi ou le soir, et saute des jours | `[RÉSOLU]` |
| 2.1 | [AUDIT-ARCH-08](#audit-arch-08) | P2 | Trente-huit erreurs ignorées sans raison écrite | `[RÉSOLU]` |
| 2.1 | [AUDIT-REPO-01](#audit-repo-01) | P2 | Les règles de travail partagées ne sont pas versionnées : `.claude/` est ignoré en entier | `[RÉSOLU]` |
| 2.1 | [AUDIT-REPO-02](#audit-repo-02) | P2 | Ni formateur ni contrôle avant commit : lignes jusqu'à 1 023 caractères | `[RÉSOLU]` |
| 2.1 | [AUDIT-REPO-03](#audit-repo-03) | P2 | Cinq dérogations ESLint sans raison écrite, dont une qui cache un vrai défaut | `[RÉSOLU]` |
| 2.1 | [AUDIT-TYPE-01](#audit-type-01) | P2 | Options strictes de TypeScript absentes, avec le nombre d'erreurs de chacune | `[RÉSOLU]` |
| 2.1 | [AUDIT-REPO-04](#audit-repo-04) | P3 | Exports superflus et deux réexports morts | `[RÉSOLU]` |
| 2.1 | [AUDIT-TYPE-03](#audit-type-03) | P3 | `any` autorisé dans les tests : 46 lignes dans une douzaine de fichiers | `[RÉSOLU]` |
| 2.2 | [AUDIT-CI-01](#audit-ci-01) | P2 | Une fusion sur main n'attend que les types et tests unitaires : parcours e2e, tags et actions restent libres | `[OUVERT]` |
| 2.2 | [AUDIT-CI-02](#audit-ci-02) | P2 | Mises à jour de sécurité des outils en attente, et contrôle jamais bloquant, même pour le code livré | `[RÉSOLU]` |
| 2.2 | [AUDIT-REPO-06](#audit-repo-06) | P3 | Version technique « 0.0.0 » et mesures datées qui ne correspondent plus | `[RÉSOLU]` |
| 2.3 | [AUDIT-TEST-03](#audit-test-03) | P2 | Invariants et écrans sans test : tâches de fond, hausse de salaire, refus de connexion, Accueil, « Et si », Agenda, éditeur de répartition | `[RÉSOLU]` |
| 2.4 | [AUDIT-ARCH-02](#audit-arch-02) | P2 | Règles et aides de calcul recopiées : arrondi au centime, plafond des livrets, comptes exclus de l'épargne, libellé d'intérêts, dates | `[RÉSOLU]` |
| 2.4 | [AUDIT-ARCH-04](#audit-arch-04) | P2 | Trois copies de l'accès à IndexedDB et deux de la conversion en base64 | `[RÉSOLU]` |
| 2.4 | [AUDIT-ARCH-05](#audit-arch-05) | P2 | Dates mises en forme à la main dans 36 fichiers | `[RÉSOLU]` |
| 2.4 | [AUDIT-ARCH-07](#audit-arch-07) | P2 | L'argent est calculé en nombres à virgule, arrondis après coup, au lieu de centimes entiers | `[RÉSOLU]` |
| 2.4 | [AUDIT-FIN-39](#audit-fin-39) | P3 | Corriger ensemble les deux parts d'un compte pouvait dater une correction un jour trop tard | `[RÉSOLU]` |
| 2.5 | [AUDIT-ARCH-03](#audit-arch-03) | P2 | Écrans trop gros, avec des calculs dans l'interface : Accueil, rituel de paie, Pilotage, clôture, Rendement | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-02](#audit-sec-02) | P2 | Un retour de connexion raté remplace la clé de l'appareil et ferme une session encore valide | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-03](#audit-sec-03) | P2 | Trois routes du serveur échappent au plafond par compte annoncé dans SECURITY.md | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-04](#audit-sec-04) | P2 | La réception des rapports de sécurité du navigateur ne borne la taille qu'après lecture | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-05](#audit-sec-05) | P2 | Les mentions légales promettent l'anonymat, le dépôt lié ne le tient pas | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-06](#audit-sec-06) | P2 | Quelques montants réels figurent dans des documents publics du dépôt | `[RÉSOLU]` |
| 2.6 | [AUDIT-SEC-07](#audit-sec-07) | P2 | Fiche de paie choisie sur Google Drive : aucune limite de taille, et limite de 15 Mo recopiée à la main ailleurs | `[RÉSOLU]` |
| 2.6 | [AUDIT-RES-06](#audit-res-06) | P3 | Copie de secours abîmée : l'erreur est présentée comme une panne du serveur | `[RÉSOLU]` |
| 2.7 | [AUDIT-PERF-01](#audit-perf-01) | P2 | L'écran se fige à chaque ajout, dès quelques milliers de mouvements, et l'ouverture triple à 25 000 | `[RÉSOLU]` |
| 2.7 | [AUDIT-PERF-02](#audit-perf-02) | P2 | Accueil : quand le grand chiffre monte, tout l'écran est redessiné à chaque image | `[RÉSOLU]` |
| 2.7 | [AUDIT-PERF-03](#audit-perf-03) | P2 | Temps de calcul de la tâche quotidienne : la documentation le dit sous la limite gratuite, personne ne l'a mesuré | `[RÉSOLU]` |
| 2.8 | [AUDIT-DOC-01](#audit-doc-01) | P2 | README en retard sur l'app et très long, sans image ni fichier d'exemple pour la configuration | `[RÉSOLU]` |
| 2.8 | [AUDIT-DOC-02](#audit-doc-02) | P2 | Deux feuilles de route, et quatre documents qui se recouvrent | `[RÉSOLU]` |
| 2.8 | [AUDIT-REPO-05](#audit-repo-05) | P3 | Présentation du dépôt minimale sur GitHub | `[OUVERT]` |
| 3.1 | [AUDIT-UI-01](#audit-ui-01) | P2 | L'ambre a six sens différents : argent des parents, alerte, joker, jalon, gain estimé, épargne projets | `[RÉSOLU]` |
| 3.1 | [AUDIT-UI-02](#audit-ui-02) | P2 | Boutons secondaires, bouton flottant et option choisie paraissent éteints ; en sombre, les deux plus grosses parts de la paie ont la même luminosité | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-03](#audit-ui-03) | P2 | Kit d'interface contourné : hauteur des boutons corrigée à la main 89 fois, champs montant et fonds de carte recopiés | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-04](#audit-ui-04) | P2 | Le même élément change de forme d'un écran à l'autre : titres de feuille, carte du chiffre principal, survol | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-05](#audit-ui-05) | P2 | Pastilles, rayons et retraits différents pour le même élément | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-15](#audit-ui-15) | P2 | Tout est une carte bordée de même poids : l'œil ne sait pas où se poser, et l'ensemble rappelle un gabarit | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-19](#audit-ui-19) | P2 | Notification à l'écran : l'information porte l'icône de réussite, et un long nom d'un seul tenant déborde | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-20](#audit-ui-20) | P3 | Petites finitions des feuilles | `[RÉSOLU]` |
| 3.2 | [AUDIT-UI-26](#audit-ui-26) | P3 | Sélecteur à segments : sur un écran de 320 ou 360 px, il touche le bord de sa carte ou en dépasse | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-06](#audit-ui-06) | P2 | Signes et arrondis incohérents : « -0 € », « +0 € », « en hausse de 0 € », deux signes moins différents, parts qui font 101 % | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-07](#audit-ui-07) | P2 | Le même argent s'écrit de trois façons, parfois sur un même écran | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-08](#audit-ui-08) | P2 | Typographie : signes et unités seuls en début de ligne | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-09](#audit-ui-09) | P2 | Échéance à l'Accueil arrondie à l'euro alors que le montant exact est enregistré | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-10](#audit-ui-10) | P2 | Alertes de placement : « l'Linxea Spirit » au lieu de « le Linxea Spirit » | `[RÉSOLU]` |
| 3.3 | [AUDIT-UI-11](#audit-ui-11) | P2 | Jalons : « 100 % » alors que le jalon n'est pas atteint | `[RÉSOLU]` |
| 3.4 | [AUDIT-UI-12](#audit-ui-12) | P2 | Barres du taux d'épargne : cibles qui se recouvrent, retraits dessinés vers le haut, aucun repère d'échelle | `[RÉSOLU]` |
| 3.4 | [AUDIT-UI-13](#audit-ui-13) | P2 | Évolution : la courbe or se lit comme « capital des parents » alors qu'elle montre le total, et le tableau s'allonge sans fin | `[RÉSOLU]` |
| 3.4 | [AUDIT-FIN-36](#audit-fin-36) | P3 | Évolution : le repère « Livret A plein » disparaît si la loi relève ensuite le plafond | `[RÉSOLU]` |
| 3.5 | [AUDIT-UI-14](#audit-ui-14) | P2 | 320 px de vide à la fin de chaque écran du téléphone | `[RÉSOLU]` |
| 3.5 | [AUDIT-UX-01](#audit-ux-01) | P2 | Accueil : près de quatre écrans de haut, et la même information y revient jusqu'à quatre fois | `[RÉSOLU]` |
| 3.5 | [AUDIT-UX-11](#audit-ux-11) | P2 | Libellés coupés sans moyen de les lire en entier | `[RÉSOLU]` |
| 3.5 | [AUDIT-UI-17](#audit-ui-17) | P3 | Le bouton « Mouvement » recouvre du contenu, et « Plus » s'allume au lieu de dire où l'on est | `[RÉSOLU]` |
| 3.6 | [AUDIT-UI-21](#audit-ui-21) | P2 | Types de compte affichés avec leur valeur enregistrée au lieu de leur nom | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-05](#audit-ux-05) | P2 | Vocabulaire instable (Ma part, Votre part, Mon épargne nette, Moi) et textes trop longs avant d'agir | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-12](#audit-ux-12) | P2 | Calendrier fiscal : une assurance vie ou un PEA retirables sont affichés « Bloqué » avec un cadenas | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-21](#audit-ux-21) | P2 | Agenda : « Paie attendue » affiche le montant à placer, pas la paie | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-28](#audit-ux-28) | P2 | Fenêtre « Utiliser les chiffres réels » : le mois s'affiche en code (« la fiche de 2026-08 ») | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-13](#audit-ux-13) | P3 | Veille fiscale : jargon technique affiché (« neurones », nom du modèle, « (= app) », « cliquez ») | `[RÉSOLU]` |
| 3.6 | [AUDIT-UX-32](#audit-ux-32) | P3 | La légende des mots ne couvre que la finance, pas les mots propres à l'app | `[RÉSOLU]` |
| 3.7 | [AUDIT-A11Y-01](#audit-a11y-01) | P2 | Liens, cases à cocher et champs faits à la main sous la taille tactile de 48 px | `[RÉSOLU]` |
| 3.7 | [AUDIT-A11Y-02](#audit-a11y-02) | P2 | À l'ouverture, le focus va au mauvais endroit dans plusieurs fenêtres | `[RÉSOLU]` |
| 3.7 | [AUDIT-A11Y-03](#audit-a11y-03) | P2 | À faire : après « Plus tard », le focus tombe dans le vide et rien n'est annoncé | `[RÉSOLU]` |
| 3.7 | [AUDIT-A11Y-04](#audit-a11y-04) | P2 | Tirer pour synchroniser annonce « Synchronisation vérifiée » même hors ligne ou session expirée | `[RÉSOLU]` |
| 3.7 | [AUDIT-A11Y-05](#audit-a11y-05) | P2 | Taille de texte du navigateur à 200 % : les titres ne grandissent pas | `[RÉSOLU]` |
| 3.8 | [AUDIT-UI-23](#audit-ui-23) | P2 | Mes comptes : aucun état vide, un tableau sans lignes quand il n'y a pas de compte | `[RÉSOLU]` |
| 3.8 | [AUDIT-UI-24](#audit-ui-24) | P2 | Actualiser : deux boutons d'enregistrement, et une barre flottante qui ignore la zone de gestes du téléphone | `[RÉSOLU]` |
| 3.8 | [AUDIT-UX-17](#audit-ux-17) | P2 | Fichier introuvable : « Chercher à nouveau » ne répond rien | `[RÉSOLU]` |
| 3.8 | [AUDIT-UX-24](#audit-ux-24) | P2 | Paramètres : « Modifications enregistrées » s'affiche avant l'écriture sur Drive | `[RÉSOLU]` |
| 3.8 | [AUDIT-UX-25](#audit-ux-25) | P2 | Projection selon la répartition : liste vide sans explication, et « le plus élevé » affiché plusieurs fois à égalité | `[RÉSOLU]` |
| 3.8 | [AUDIT-UX-31](#audit-ux-31) | P3 | L'écran d'attente ne ressemble à aucun écran réel | `[RÉSOLU]` |
| 3.9 | [AUDIT-UI-16](#audit-ui-16) | P3 | Sur ordinateur, l'app est une seule colonne étirée | `[RÉSOLU]` |
| 4.1 | [AUDIT-UX-02](#audit-ux-02) | P2 | Des saisies et des lectures payées en quota sont perdues sans confirmation ni « Annuler » | `[RÉSOLU]` |
| 4.1 | [AUDIT-UX-04](#audit-ux-04) | P2 | Geste Retour d'Android sans effet dans les feuilles en plusieurs étapes | `[RÉSOLU]` |
| 4.1 | [AUDIT-UX-14](#audit-ux-14) | P2 | Barème de l'impôt : une tranche se supprime d'un toucher, sans question ni « Annuler » | `[RÉSOLU]` |
| 4.1 | [AUDIT-UX-15](#audit-ux-15) | P2 | Répartition de l'épargne : toucher « Automatique » efface la répartition personnalisée et sa date | `[RÉSOLU]` |
| 4.1 | [AUDIT-UX-16](#audit-ux-16) | P2 | Retirer un appareil notifié : ni confirmation, ni « Annuler », ni message en cas d'échec | `[RÉSOLU]` |
| 4.2 | [AUDIT-UI-18](#audit-ui-18) | P2 | Dons : un nom d'association un peu long cache le montant | `[RÉSOLU]` |
| 4.2 | [AUDIT-UX-08](#audit-ux-08) | P2 | Recherche : résultats annoncés mais non montrés, et un mouvement trouvé ouvre la fiche du compte | `[RÉSOLU]` |
| 4.2 | [AUDIT-UX-09](#audit-ux-09) | P2 | Journal : deux actions sous chaque ligne, dont une qui se lit comme un état | `[RÉSOLU]` |
| 4.2 | [AUDIT-UX-10](#audit-ux-10) | P2 | Journal : recherche, filtre par compte et filtre par type sont trois outils séparés | `[RÉSOLU]` |
| 4.2 | [AUDIT-FIN-35](#audit-fin-35) | P3 | Noter un retrait sur un PEA de moins de 5 ans ne dit pas que le plan se ferme | `[RÉSOLU]` |
| 4.2 | [AUDIT-FIN-40](#audit-fin-40) | P3 | Un versement dont le libellé parle d’intérêts compte à la fois comme épargne et comme intérêts | `[RÉSOLU]` |
| 4.3 | [AUDIT-UX-06](#audit-ux-06) | P2 | Réglages repliés du Pilotage : leur valeur est cachée sur téléphone | `[RÉSOLU]` |
| 4.3 | [AUDIT-UX-07](#audit-ux-07) | P2 | Boutons grisés sans explication, contre la règle écrite du kit | `[RÉSOLU]` |
| 4.3 | [AUDIT-UX-22](#audit-ux-22) | P2 | Abonnements : « Modifier » semble ne rien faire sur téléphone | `[RÉSOLU]` |
| 4.4 | [AUDIT-UI-25](#audit-ui-25) | P2 | Envies : « 0 € » pour une catégorie sans prix, et la même phrase répétée sur chaque ligne | `[RÉSOLU]` |
| 4.4 | [AUDIT-UX-29](#audit-ux-29) | P2 | « Demander à Pécule » : souvent plusieurs minutes d'attente possibles, sans bouton pour arrêter | `[RÉSOLU]` |
| 4.5 | [AUDIT-UX-19](#audit-ux-19) | P2 | Verrou : le code PIN se tape une seule fois, à l'aveugle | `[RÉSOLU]` |
| 4.5 | [AUDIT-UX-20](#audit-ux-20) | P2 | Verrou : « non disponible sur cet appareil » s'affiche à chaque ouverture avant la vérification | `[RÉSOLU]` |
| 4.6 | [AUDIT-PROD-01](#audit-prod-01) | P3 | Évolutions utiles : total des comptes, scénarios gardés, plafond du LDDS, suppression en un geste | `[RÉSOLU]` |
| 4.6 | [AUDIT-PROD-02](#audit-prod-02) | P3 | L'agenda n'affiche pas les retraits prévus par « J'ai besoin d'argent » | `[RÉSOLU]` |
| 4.6 | [AUDIT-PROD-03](#audit-prod-03) | P3 | Évolution : rapprocher chaque compte de sa banque, et dire « expliqué au centime » ou « 12,40 € sans explication » | `[RÉSOLU]` |
| 4.6 | [AUDIT-PROD-04](#audit-prod-04) | P3 | Évolution : corriger le montant ou la date d'un mouvement sans le supprimer | `[RÉSOLU]` |
| 4.6 | [AUDIT-PROD-05](#audit-prod-05) | P3 | Évolution : raccourcis clavier sur ordinateur | `[NON RETENU]` |
| 4.6 | [AUDIT-PROD-06](#audit-prod-06) | P3 | Évolution : un historique des opérations, pour revenir en arrière après la disparition du message « Annuler » | `[NON RETENU]` |
| 4.6 | [AUDIT-PROD-07](#audit-prod-07) | P3 | Évolution : un parcours guidé, une fois au premier lancement, puis dans les Paramètres | `[RÉSOLU]` |
| 5.2 | [AUDIT-FIN-41](#audit-fin-41) | P3 | « Votre année » pouvait afficher 1 € de moins sur le total mis de côté | `[RÉSOLU]` |
| 5.2 | [AUDIT-FIN-42](#audit-fin-42) | P3 | Le résumé donné à Gemini comptait déjà un mouvement daté de plus tard | `[RÉSOLU]` |
| 5.3 | [AUDIT-DATA-22](#audit-data-22) | P3 | Import : un ancien fichier dont un montant est écrit en texte était refusé | `[RÉSOLU]` |
