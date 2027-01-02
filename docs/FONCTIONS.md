# Ce que fait Pécule, écran par écran

Une ligne par fonction. Les nouveautés, dans l'ordre où elles sont arrivées, sont dans [`src/changelog.ts`](../src/changelog.ts) ; le mode d'emploi est dans le [guide](https://github.com/antoninnourisson-cloud/suivi-epargne/wiki). Une fonction ajoutée ou retirée se met à jour ici.

Sept écrans : Accueil, Actualiser, Comptes, Pilotage, Analyses, Impôts, Paramètres ([`src/navigation.ts`](../src/navigation.ts)). La **loupe**, en haut de l'écran, trouve un écran, un réglage, un compte, un mouvement ou un mot expliqué. Un mot souligné en pointillé (impôt, banque, ou propre à Pécule) s'explique quand on le touche, avec vos chiffres. Un parcours guidé en cinq étapes accueille la première ouverture ; il se revoit dans Paramètres › À propos.

## Accueil

- **Votre épargne** : un chiffre, sa variation sur 30 jours, sa courbe sur un an, et ce qui est disponible tout de suite. Un toucher ouvre le reste : retirable avec impôt (assurance vie et PEA récents), bloqué (PER, PEE).
- **À faire** : trois lignes, une phrase et une action chacune. La paie à noter ou à répartir en tête, puis par date, en euros quand c'est possible. La routine du mois (paie, fiche de paie, soldes) en fait partie. « Voir tout » montre la suite, les explications et « Plus tard », qui laisse choisir quand.
- **L'essentiel**, à la première ouverture du jour, en une phrase. Se coupe dans les Paramètres.
- **Bilan du mois**, en une ligne jusqu'à sa validation ; **épargne du mois**, une jauge de la paie reçue à la suivante ; **Bientôt**, les trois prochaines échéances ; **bons mois**, la série et sa pousse.
- **Plus de détails** : taux d'épargne mois par mois, jalons, joker et répit, épargne de précaution, projection à 6 et 12 mois, évolution.
- **Demander à Pécule** : une question en français sur vos chiffres. Gemini répond avec votre clé, d'après un résumé sans nom ni texte libre. Il ne modifie rien.
- **Bouton « + »** : dépôt, retrait, virement, envie, argent avancé, « J'ai besoin d'argent ». Il flotte sur l'Accueil ; dans Comptes, c'est le bouton « Mouvement » en haut de page.
- **« J'ai besoin d'argent »** : sur quel compte le prendre, du moins cher au plus cher, avec le coût et le meilleur jour ([`src/lib/needMoney.ts`](../src/lib/needMoney.ts)). Jamais dans la part des parents, ni dans la somme réservée à un prêt.

## Actualiser

- **Une ligne par compte** : le solde affiché par la banque, ou « Inchangé ». « Tout est inchangé » confirme les livrets d'un toucher.
- **Lire un relevé** : PDF, capture, OFX ou CSV. Pécule propose le compte, le solde et les opérations, sans doublon ; il signale un abonnement, une hausse de prix, des frais, une paie. PDF et images sont lus par Gemini, OFX et CSV sur l'appareil.
- **Partager vers Pécule** (Android) : le même relevé, une fiche de paie ou une facture, envoyés depuis une autre app.
- Un zéro de trop, un solde à 0 € ou une date douteuse posent une question avant d'enregistrer.

## Comptes

- **Tous les types** : livrets réglementés et bancaires, CEL, PEL, compte à terme, compte courant, PEA, compte-titres, assurance vie, PER, PEE, crypto, immobilier, argent à récupérer.
- **Votre part et celle des parents**, séparées sur chaque compte. Leur part ne se retire jamais ; ses intérêts sont à vous. Elle finit rendue, ou gardée, compte par compte, et cela s'annule.
- **Solde expliqué** : la fiche dit si les mouvements expliquent le solde au centime, ou l'écart et d'où il peut venir.
- **Mouvements** : recherche, correction sur place (montant, date, nom), étiquettes, virements liés, mouvements réguliers, « Pas de l'épargne », point de départ du suivi, « Vers un tableur ».
- **Taux datés** : chaque taux a sa date d'effet, et peut s'annuler.
- **Versements cumulés** des placements, avec leur gain et leur rendement par an.
- **Argent avancé** : qui vous doit quoi, avec un message prêt à envoyer. Les prénoms ne partent jamais chez Gemini.

## Pilotage

- **« J'ai reçu ma paie »** : toute la paie reçue est répartie par une seule règle (virements fixes, épargne par compte, projets, prêt, argent plaisir), puis cochée virement par virement ([`src/components/pilot/PayReceivedSheet.tsx`](../src/components/pilot/PayReceivedSheet.tsx)).
- **« Super net »** : ce qui reste du salaire après impôt, transport, mutuelle et titres-restaurant.
- **Mois d'épargne** : une paie reçue à partir du 15 compte pour le mois suivant ([`src/lib/payCalendar.ts`](../src/lib/payCalendar.ts)). Un week-end ou un jour férié, elle est attendue le jour ouvré d'avant.
- **Frais remboursés dans la paie** : ils ne comptent pas comme du salaire.
- **Avant la paie** : le solde le plus bas du compte courant d'ici la prochaine paie, et une alerte sous votre plancher.
- **Répartition de l'épargne** selon les taux et les plafonds, ou la vôtre à partir d'une date.
- **Abonnements** : rappel avant le prélèvement, part d'un abonnement partagé, paiement en plusieurs fois, revue annuelle, frais de banque de l'année.
- **Fiches de paie** : lues par Gemini, relues par vous. Net mois par mois, hausse de salaire, salaire face aux prix, écart inhabituel signalé.
- **Envies** : prix, catégorie, ce que l'achat laisse, « Encore envie ? » une semaine après.
- **Prêt étudiant** : mensualités restantes, celles que les parents paient, part d'épargne réservée, et chaque mois un conseil entre la paie et la réserve. Lecture du tableau de la banque ; rembourser d'avance ou garder placé, pour information ([`src/lib/loan.ts`](../src/lib/loan.ts)).

## Analyses

- **Rendement** : intérêts déjà acquis par quinzaines, intérêts attendus au 31 décembre, rendement après impôt et inflation, comparaison au Livret A, gain net si vous retiriez.
- **Évolution** : la courbe explique ses sauts, mois par mois, « Il y a un an », et **« Votre année »** en quelques pages, à partager en image sans aucun montant.
- **Clôture de l'année** (janvier et février) : soldes au 31 décembre, intérêts versés, relevés, objectif, archive. Rien ne s'enregistre sans être tapé ou coché.
- **Agenda** des douze mois ; une date s'ouvre déjà remplie dans Google Agenda, sans montant.
- **Et si…** : un achat, une pause, un autre montant d'épargne, sur 1 à 5 ans, avec une fourchette tirée de vos mois passés. Et la comparaison de deux emplois.

## Impôts

- **Calendrier fiscal** : pour chaque PEA, assurance vie et épargne salariale, « Sans surcoût », « Retirable avec impôt » ou « Bloqué », et ce qui se libère ensuite.
- **Impôt estimé** d'après le salaire ou les fiches de paie, et comparé à celui déjà prélevé.
- **Dons et déclaration** : réductions, reçus, cases à remplir, date limite.
- **« Avant le 31 décembre »** : ce qu'un versement sur le PER ou un don ferait économiser.
- **LEP** : droit d'après l'avis d'impôt, alerte avant une fermeture.
- **Veille fiscale**, chaque lundi : le serveur relit les pages officielles et propose les nouveaux taux et plafonds avec leur source. Le **1er février** et le **1er août**, « Les taux ont changé » les applique à vos livrets, si vous validez.

## Motivation

- **Bon mois** : au moins 500 € de côté (seuil réglable). Une série, un joker par an, deux **mois de répit** par an, et une pousse qui grandit.
- **Jalons** : premier bon mois, livret plein, 10 000 €, prêt à moitié remboursé… Chacun est fêté une fois, avec une date estimée.

## Paramètres et protections

- **Affichage** : clair ou sombre, six couleurs, contraste renforcé, moins d'animations, mode discret (« •••• € »).
- **Notifications**, type par type et appareil par appareil, avec ou sans montant.
- **Verrou** : biométrie ou code de 6 à 8 chiffres, après le délai choisi.
- **Sauvegardes** : copie chaque mois sur Drive (12 mois), copie chiffrée sur l'appareil, sauvegarde de secours chiffrée sur le serveur (facultative), export et import. « Essayer la sauvegarde » la vérifie sans rien remplacer.
- **Vérifier mes données** : l'historique explique-t-il chaque solde ? Sinon, une réparation annulable ([`src/lib/audit`](../src/lib/audit)).
- **Deux appareils en désaccord** : l'app montre les deux versions, vous choisissez, l'autre reste récupérable 30 jours.
- **Fichier absent, vide ou illisible sur Drive** : rien n'est recréé ni écrasé sans vous.
- **Page pour un proche** : vos banques et vos comptes, à imprimer. Sans mot de passe ni numéro de compte.
