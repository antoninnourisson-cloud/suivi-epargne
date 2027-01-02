# Recette de la version 1.0.0

> État du 2 janvier 2027, mesuré sur la version en ligne `2027.01.02-10`. Point de départ : l'audit du 25 décembre 2026 ([`AUDIT.md`](AUDIT.md)). Plan suivi : [`ROADMAP.md`](ROADMAP.md).

## Ce que dit cette recette

Les défauts graves de l'audit sont corrigés, chacun protégé par un test. Pécule est prêt pour un usage quotidien. Il reste deux réglages à faire sur GitHub, le changement d'hébergement avant le 25 mars 2027, et deux essais que seul le propriétaire peut faire : l'app avec son vrai compte, et le lecteur d'écran sur son téléphone.

## Notes sur 10

Les notes sont données par l'auteur des corrections : elles valent pour la comparaison avec le départ, pas comme un avis extérieur.

| Pilier | Au départ | Aujourd'hui | Preuve | Ce qui manque |
|---|---|---|---|---|
| 1. Exactitude de l'argent | 6 | **9** | les 33 constats P1 résolus ; mêmes montants par deux calculs écrits à part ; annulations vérifiées dans le désordre sur des milliers de suites d'opérations | impôt du PER et de l'immobilier non calculé, dit dans l'app |
| 2. Architecture et volume | 7 | **8** | aucun écran ne fige plus de 150 ms avec 25 000 mouvements ; 5 735 tests | quelques fichiers de calcul de plus de 800 lignes ; 3 ko de marge sur le fichier principal |
| 3. Sécurité et résilience | 7 | **8** | pannes de Drive, du serveur et de l'appareil jouées une à une ; aucune faille connue dans les dépendances | certificat du site valable jusqu'au 25 mars 2027 seulement ; protections GitHub incomplètes |
| 4. Apparence et usage | 6 | **8** | cinq états dessinés sur chaque écran ; contrastes, tailles tactiles et clavier contrôlés automatiquement | lecteur d'écran jamais essayé sur un vrai téléphone |
| 5. Dépôt | 7 | **8** | installation dans un dossier vide réussie avec le seul README ; documents sans lien mort, contrôlés à chaque envoi | page du dépôt à compléter ; ESLint 10 et TypeScript 7 bloqués par des extensions |
| 6. Produit | 7 | **8** | mouvement corrigé sur place, rapprochement avec la banque, scénarios gardés, parcours guidé | raccourcis clavier et historique des opérations écartés |
| **Ensemble** | **6,5** | **8** | | |

## Avant et après

| Mesure | 25 décembre 2026 | 2 janvier 2027 |
|---|---|---|
| Constats résolus | 0 | 209 sur 213, et 2 non retenus |
| Tests | 3 231 | 5 735 |
| Parcours complets dans Chrome | 216 | 292 |
| Couverture : lignes · branches · fonctions · instructions | 90,8 · 82,7 · 81,1 · 87,7 % | 95,2 · 90,1 · 91,2 · 94,0 % |
| Failles connues dans les dépendances | 7 graves, dans les outils | aucune |
| Fichier principal | 277,7 ko (plafond 350) | 296,9 ko (plafond 300) |
| Démarrage | 643,1 ko (plafond 800) | 680,7 ko (plafond 700) |
| Blocage le plus long, 25 000 mouvements | 3,96 s, à l'ouverture | 0,14 s, en passant d'un écran à l'autre |

L'app pèse 6 % de plus au démarrage : c'est le prix des fonctions ajoutées, sous des plafonds abaissés. Les deux durées de blocage ne viennent pas du même essai : la première comptait aussi l'outil de mesure, qui photographiait l'écran. L'ordre de grandeur compte, pas le rapport exact. Détail : [mesure de chaque écran](AUDIT.md#mesure-de-chaque-écran-lot-54).

## Constats encore ouverts

| Constat | État |
|---|---|
| [AUDIT-CI-01](AUDIT.md#audit-ci-01) · protections GitHub | mis de côté par le propriétaire le 31 décembre 2026. La mise en ligne reste protégée : elle attend tous les contrôles |
| [AUDIT-REPO-05](AUDIT.md#audit-repo-05) · page du dépôt | textes et image prêts, à coller dans GitHub |
| [AUDIT-PROD-05](AUDIT.md#audit-prod-05), [AUDIT-PROD-06](AUDIT.md#audit-prod-06) | non retenus : raccourcis clavier, historique des opérations |

## Limites connues et assumées

- **Hébergement** : le certificat de GitHub Pages expire le 25 mars 2027. Le site passe chez Cloudflare avant le 4 mars (ARB-10).
- **Verrou de l'app** : il arrête quelqu'un qui ramasse le téléphone, pas quelqu'un qui sait ouvrir les données du navigateur ([SECURITY.md](../SECURITY.md#limites-connues)).
- **Impôts** : Pécule aide à vérifier la déclaration et ne la remplace pas. L'impôt du PER et de l'immobilier n'est pas calculé.
- **Valeurs légales** : elles viennent des pages officielles à une date donnée. La veille propose les changements, l'utilisateur valide.
- **Lecture de documents** : Gemini lit les relevés et les fiches de paie ; chaque montant se relit avant d'être enregistré.
- **Une personne, un compte Google** : deux appareils oui, deux personnes sur le même fichier non.

## Vérification en ligne

| Point | Résultat |
|---|---|
| Ouverture du site et du serveur | ✅ 2 janvier 2027, version servie conforme |
| Retour arrière | ✅ 2 janvier 2027 : la version 2027.01.02-2 remise en ligne en 7 minutes, site et serveur ensemble. Le retour à la dernière version a d'abord été refusé : la mesure de rapidité s'était trompée sur une machine de GitHub occupée. Le site est resté sur l'ancienne version, en état de marche, le temps d'une relance. La mesure est corrigée (`src/test/perf/timing.ts`) et la marche à suivre complétée (`MAINTENANCE.md`) |
| Démo : chaque écran, saisie, annulation | ✅ parcours complets sur le build publié |
| Connexion, lecture, saisie, « Annuler » avec le vrai compte | ⏳ propriétaire |
| Copie de secours et rappel reçu | ⏳ propriétaire |
| Lecteur d'écran (TalkBack), cinq minutes | ⏳ propriétaire |

### Le parcours du propriétaire, sur le téléphone

1. Ouvrir Pécule : le total de l'Accueil est celui attendu.
2. Ajouter un dépôt de 1 €, vérifier le solde du compte, toucher « Annuler » : le solde d'avant revient.
3. Changer d'écran plusieurs fois, puis toucher Retour : chaque écran précédent revient.
4. Paramètres : la date de la dernière sauvegarde de secours est récente, et « Envoyer un test » fait arriver une notification.
5. Couper le réseau, ouvrir Pécule : les chiffres sont là, avec la mention « Hors ligne ».
6. TalkBack allumé : lire l'Accueil, ouvrir un compte, ajouter un mouvement puis l'annuler.
