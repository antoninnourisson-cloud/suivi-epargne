# Lexique de Pécule

Un seul mot par chose, le même partout : écrans, messages, notifications, exports. Un écran qui a besoin d'un
autre mot commence par le changer ici.

## Les mots à employer

| On écrit | Pour dire | On n'écrit plus |
|---|---|---|
| **Votre épargne** | le total de ce qui est à vous, sur l'Accueil et les graphiques | Mon épargne nette, votre épargne nette |
| **Votre part** | ce qui est à vous sur un compte que vos parents ont aussi alimenté | Ma part, Moi, Mon capital, part propre |
| **Capital de vos parents** | leur argent sur vos comptes ; « Parents » suffit dans une colonne étroite | Capital parents, capital parental |
| **Solde** | le montant d'un compte quand il n'y a pas de part des parents | |
| **Disponible** | retirable quand on veut, sans rien perdre | |
| **Retirable avec impôt** | retirable aujourd'hui, avec plus d'impôt (PEA, assurance vie récents) | Disponible avec impôt, bloqué |
| **Bloqué** | ne peut pas sortir avant une date : épargne salariale, retraite, PEL | |
| **Correction** | un écart remis juste, qui ne compte pas comme épargne | ajustement, régularisation |
| **Toucher** | l'action sur un bouton | cliquer, clic |
| **Environ** | une valeur approchée, dans une phrase ; « ≈ » dans un tableau | « ~ » |
| **Sauvegarde de secours** | la copie chiffrée gardée par le serveur | backup |

## Les règles

- **L'app dit « vous ».** Jamais « je », « mon » ou « ma » dans un libellé.
- **Un compte s'appelle par son nom.** Son type ne s'écrit à côté que si le nom ne le dit pas déjà
  (`typeBesideName`), et toujours par `ACCOUNT_TYPE_LABELS`, jamais par la valeur enregistrée.
- **Un mois s'écrit en toutes lettres** : « août 2026 », jamais `2026-08`.
- **Une phrase au plus avant d'agir**, deux lignes au plus sous un champ. Le reste va dans un repli : « Comment c'est
  calculé », « Comment lire ce tableau », « En savoir plus ».
- **Aucun mot de technicien** : ni code d'erreur, ni nom de modèle, ni unité de calcul du serveur.

## Expliquer un mot

D'abord, chercher un mot plus simple. S'il n'y en a pas (le mot est celui de la banque, de l'impôt ou de Google), il entre
dans `src/lib/glossary.ts` et se relie avec `Term` :

- il n'est souligné qu'une fois par écran ;
- il s'explique au toucher, au clavier, et au survol sur ordinateur ; Échap referme ;
- il se trouve avec la loupe.

`src/components/wordsGuard.test.ts` refuse les mots abandonnés dans les écrans.
