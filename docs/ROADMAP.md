# Feuille de route v1.0 de Pécule

> Seul plan de travail du projet. Dites **« Continue la roadmap »** ou tapez **`/roadmap`** : Claude lit ce fichier, prend le premier lot non coché et le mène au bout selon la boucle en six étapes de [`CLAUDE.md`](../CLAUDE.md#6-boucle-dexécution-obligatoire).
> Preuves et remédiations détaillées : [`docs/AUDIT.md`](AUDIT.md). Ce qui a été fait avant, et les idées refusées : [`docs/HISTORIQUE.md`](HISTORIQUE.md).

## Tableau de bord

| | |
|---|---|
| **Statut global** | Phase 1 terminée (lots 1.0 à 1.15), phase 2 écrite et publiée. 44 lots sur 45, 211 constats fermés sur 213. Le lot 2.2 est écrit et publié ; restent les protections GitHub, mises de côté le 31 décembre 2026, et le site servi par Cloudflare : choix fait le 1er janvier 2027, à lancer avant le 4 mars 2027 **en demandant au propriétaire juste avant de commencer** |
| **Phase active** | Phase 5 : Stress-test, contre-audit et recette v1.0 |
| **Prochain lot à exécuter** | La fin du [lot 2.2](#lot-2-2) : le site servi par Cloudflare, en février, avant le 4 mars 2027. La documentation entière (app, dépôt, wiki) a été relue le 2 janvier 2027 |
| **Dernier lot validé** | [Lot 5.6](#lot-5-6), [lot 5.5](#lot-5-5), [lot 3.4](#lot-3-4), [lot 3.7](#lot-3-7), [lot 3.8](#lot-3-8), [lot 4.3](#lot-4-3), [lot 4.4](#lot-4-4), [lot 4.5](#lot-4-5) et [lot 5.4](#lot-5-4), 2 janvier 2027 (`git log --grep "lot 4.5"`). La veille : [lot 4.6](#lot-4-6) (`6994ba3`), [lot 4.2](#lot-4-2) (`f697c38`), [lot 4.1](#lot-4-1) (`462d5dc`), [lot 3.9](#lot-3-9) (`git log --grep "lot 3.9"`), [lot 3.6](#lot-3-6) (`f1093e1`, `3525ac7`), [lot 3.5](#lot-3-5) (`0b663e3`), [lot 3.3](#lot-3-3) (`3cdde58`), [lot 3.2](#lot-3-2) (`76643ae`, `1d29b90`), [lot 3.1](#lot-3-1), [lot 2.7](#lot-2-7), clos (`3ab8638`, `git log --grep "lot 2.7"`), et [lot 2.8](#lot-2-8) (`d1659b7`). Avant eux : [lot 5.3](#lot-5-3) et [lot 5.2](#lot-5-2) (`7351fa6`), [lot 2.6](#lot-2-6) (`e593084`), [lot 2.5](#lot-2-5) (`cbf5bbc`), [lot 2.4](#lot-2-4) (`77874fc`), [lot 2.3](#lot-2-3) (`0bca9c4`), [lot 2.2](#lot-2-2) (`f4abf74`, publié, pas clos), [lot 2.1](#lot-2-1) (`86a4292`), [lot 1.14](#lot-1-14) (`ded0eec`), [lot 1.13](#lot-1-13) (`662488f`), [lot 1.12](#lot-1-12) (`ce7d180`), [lot 1.11](#lot-1-11) (`801b006`), [lot 1.10](#lot-1-10) (`902be22`), [lot 1.9](#lot-1-9) (`9d30d19`), [lot 1.8](#lot-1-8) (`2cafd28`), [lot 1.7](#lot-1-7) (`31c2e99`, `70aee53`, `26ed164`), [lot 1.15](#lot-1-15) (`8aa97dc`, `a024616`, `0fae857`, `f6043f0`), [lot 1.6](#lot-1-6) (`c34aa5f`), [lot 1.5](#lot-1-5) (`8568b4d`), [lot 1.4](#lot-1-4) (`6b03bd7`), [lot 1.3](#lot-1-3) (`c93a0cb`), [lot 1.2](#lot-1-2) (`6889205`), [lot 1.1](#lot-1-1) (`c8a339c`), [lot 1.0](#lot-1-0) (`0cc10de`, `bd3a50f`). Point de départ audité : commit `3bc3df1` |
| **Échéances** | ✅ ~~31 décembre 2026 : certificat (1.0)~~, renouvelé jusqu'au **25 mars 2027** · ✅ ~~1er janvier 2027 : clôture (1.1)~~ · ✅ ~~1er janvier 2027 : restitution (1.2)~~, remplacée par l'argent gardé (1.15) : le propriétaire touche « Garder cet argent » dans Comptes › Parents |
| **Vérifications au départ** | types 0 erreur · lint 0 · 3 231 tests verts (276 fichiers) · build correct · couverture 87,68 / 82,73 / 81,05 / 90,83 % |

### Notes de passage de relais pour la prochaine session

- Rien du code n'a été touché pendant l'audit. Une seule branche de travail depuis le 31 décembre 2026 : `main`, à la demande du propriétaire. La pousser met en ligne (CLAUDE.md § 6.6). Les commits d'avant ont été faits sur `rituels`, au même contenu.
- **Ordre à respecter** : 1.0, 1.1 et 1.2 d'abord, à cause des dates. Le lot 1.3 pose les filets de test avant 1.4. Dans 1.12, commencer par AUDIT-ARCH-01 (le moteur), sinon chaque correction se fait deux fois. Dans 1.13, faire l'IndexedDB après 1.12.
- Lot 1.0 clos le 25 décembre 2026 : ancienne clé Gemini supprimée par le propriétaire, certificat renouvelé. Prochain renouvellement avant le 25 mars 2027, marche à suivre dans MAINTENANCE.md § 8.
- Lot 1.1 clos le 25 décembre 2026. Une seule fonction lit la saisie d'un compte (`planOf`, `src/lib/yearClosingSheet.ts`) : ne pas en écrire une seconde. Lignes de la clôture : `tag: 'reading'` (solde relu), `'reread'` (reprise sur un solde déjà relu), `'deposit-correction'` (versement noté en trop), `groupId` (lignes d'un même compte à supprimer ensemble). Tout nouveau lecteur de mouvements passe par `settledMovements`, `isDepositFlow` et `isWithdrawalFlow` (`src/lib/finance/savings.ts`) ; les lignes d'une même relecture se lisent, se marquent et se suppriment ensemble (`readingLines`). Une sortie `tag: 'initial'` corrige le solde initial : jamais de l'épargne.
- Lot 1.1, seconde contre-lecture : 24 défauts de plus, tous reproduits puis corrigés (même argent compté deux fois, part des parents entamée au 31 décembre, réponse « Oui » appliquée à des comptes périmés, intérêts proposés deux fois par « Lire un relevé »…). Tests : `yearClosingQuestions.test.ts`, avec ses aides dans `closingTestHelpers.ts`. À retenir : une fenêtre de confirmation agit sur l'état du moment (`latest`, `saveRef`), jamais sur celui où elle s'est ouverte.
- Lot 1.1, troisième contre-lecture : 25 défauts de plus. Cause commune : la feuille essayait de deviner QUEL mouvement de janvier était déjà dans le solde tapé. Elle ne devine plus : elle annonce le solde d'aujourd'hui qui résulte de la saisie, que l'utilisateur compare à sa banque (`accountDoubts`, `src/lib/yearClosingSheet.ts`). Chaque doute est indépendant, aucun n'en cache un autre. Autres règles nées de là : une reprise nomme les lectures qu'elle corrige (`rereadOf`), jamais « tout ce qui est du même jour » ; une correction de versements va dans les deux sens (`depositCorrections`) et se reprend à l'identique ; un relevé demandé à Gemini arrive dans la feuille du moment (`deliverReading`). Tests : `yearClosingToday.test.ts`, dont trois règles essayées sur des saisies au hasard.
- Lot 1.1, dernière contre-lecture : 14 défauts corrigés (6 nés du lot, 8 plus anciens), tests dans `yearClosingCredit.test.ts` et `statementImport.test.ts`. Règles : un intérêt noté après le 31 décembre ne compte pour l'année que s'il peut être ce crédit (`plausibleInterest`), sinon il reste à sa date ; une correction de versements nomme le versement qu'elle corrige (`correctionOf`) et le suit s'il est supprimé ou change de nature ; une question à trancher montre toujours ses montants (`withClearAmounts`), même masqués ailleurs. Choix gardé : un petit écart relu début janvier, avant l'affichage des intérêts, est pris pour un solde qui les comprend ; la feuille le dit deux fois et renvoie à « Actualiser »
- Lot 1.2 clos le 27 décembre 2026. La part des parents ne se déduit jamais d'une autre saisie : `src/lib/accountSplit.ts` est la seule arithmétique des deux parts. Un compte ajouté avec une part des parents porte deux soldes de départ, le second marqué `parental` et `initial` : `isInitialBalance` ne parle que de votre part, `isStartingBalance` (`src/lib/finance/savings.ts`) couvre les deux (intérêts, existence à une date, fraîcheur, repères de courbe). `suggestedRestitutionDate()` ne rend rien quand le 1er janvier est à plus de 100 jours. Une restitution future est refusée par la commande : tout essai doit fixer la date (`e2e/restitution.spec.ts`, 2 et 16 janvier 2027). Dans la clôture (`yearClosing.ts`), une restitution enregistrée jusqu'à fin février clôt l'année écoulée (`[AAAA-03-01, (AAAA+1)-03-01)`), et son virement bancaire est reconnu comme doublon à l'import d'un relevé (`statementImport.ts`). Un intérêt calculé sans date d'ouverture s'affiche partout avec `ESTIMATED_NOTE` (clôture, Actualiser, Rendement année en cours et année écoulée), sans jamais mordre sur l'année qui précède l'ajout.
- Lot 1.3 clos le 27 décembre 2026. Le banc de propriétés (`src/lib/commands/invariants.test.ts`) vérifie après chaque pas la somme des mouvements (propres et parents), l'appariement des `linkId`, le rattachement des `payId`, la concordance `computeAccountBalanceAtDate` / `ownedAmountAt`, l'aller-retour `totalDeposits` et l'atomicité des annulations refusées, sur toutes les commandes de solde (`importStatement`, `recordYearClosing`, `recordNeedWithdrawal` et `removeCancellingMovements` compris) ; les six écarts restants sont isolés dans `src/lib/commands/knownGaps.ts` et un test échoue dès qu'une dérogation devient caduque (à vider aux lots 1.4, 1.7 et 1.8). Les parcours E2E démarrent par défaut au jeudi 5 novembre 2026 (`DEFAULT_E2E_NOW` dans `e2e/fixtures.ts`, dérogation `realClock: true` pour le service worker réel de `share-target.spec.ts`, `e2eNow()` côté Node), et la CI du lundi les rejoue au 1er janvier, au 7 et au 27 du mois avec issue `panne` en cas d'échec. `npm run typecheck` couvre désormais `worker/tsconfig.test.json` et `edge/tsconfig.test.json` (0 erreur), `maxWorkers` est borné à 4 et les seuils de couverture sont relevés à la mesure du jour moins 0,3 point.
- Lot 1.4 clos le 28 décembre 2026 (`6b03bd7`). Toute commande passe par `prepareAccountsUndo` (`src/lib/accountOps.ts`) et renvoie un `UndoResult` (`CommandPatch | CommandError`, `src/lib/commands/types.ts`) : retour instantané si rien n'a touché les comptes concernés, sinon opération inverse sur l'état du moment (sans écraser suppressions, renommages, marques d'ajustement ni coches de paie faites depuis), ou refus explicite sans rien modifier (`applyUndo` dans `src/app/useAccountActions.ts`, seul appelant de `.undo(` hors commandes, protégé par un test sur les sources). `AccountUpdate` délègue l'enregistrement à `actions.updateBalances` (`onSave`). `PayRecord.currentReading` garde le constat posé sur le compte courant par « Tout est fait » : décocher ou recocher une ligne le réajuste tant qu'aucun solde plus récent n'a été lu (et `deletePay` avec ses versements le retire), sinon le message invite à vérifier le compte courant. `findCancellingGroups` exclut les versements de paie (`payId`), et `removeCancellingMovements` rétablit les `totalDeposits` des placements suivis (`depositsDelta` noté sur les retraits au prorata). Trois dérogations retirées de `knownGaps.ts` (il n'en reste que trois pour 1.7 et 1.8) ; banc validé sur 100 000 pas (2 000 graines × 50 pas) avec annulations tardives.
- Lot 1.5 clos le 30 décembre 2026 (`8568b4d`). `isISODay` valide les dates dans `quickAdd`, `linkedTransfer`, `recordNeedWithdrawal` et `QuickAddModal` (et `migrate()` répare les dates de mouvements vides ou inexistantes au calendrier à partir de `lastWrite.savedAt` ou des dates du compte). `NumberInput` rétablit `valueAtFocus` dès qu'une frappe progressive devient illisible (« 1,234.56 », « 12..5 »), bloque `Entrée`, n'émet rien quand on quitte le champ sans le modifier, supporte `emptyBehavior="keep"` et des bornes `max` ; tous les champs de montant/taux de `AssistantPilot` (charges fixes désormais éditables, montant fixe par paie, salaires bornés ≥ 0), `RecurringManager`, `SplitProjectionCard` et `AccountForm` (frais 0..10 %, taux 0..20 %, fonds euros 0..100 %, versements ≥ 0, confirmation `isUnlikelyBalance` à 0 € ou ×10) passent par `NumberInput`, et ESLint interdit `safeNumber` dans `src/`. `AccountForm` transmet `touched` à `saveAccount`, qui ne réécrit que les champs modifiés sur le compte du moment. Dans `QuickAddModal`, une puce récente affiche son montant et ne remplace jamais un montant tapé à la main (bouton « Reprendre … € » à part), et une mise à jour Drive de `accounts` ne réinitialise plus la feuille ouverte. Dans `AccountUpdate`, `breakdownDraft` valide `bankTotal` (illisible ou sous la part parentale) et bloque l'enregistrement.
- Lot 1.6 clos le 30 décembre 2026. Dans `csv.ts`, un crédit négatif conserve son signe négatif (sortie), et `resolveClosingBalance` déduit l'ordre chronologique ou antéchronologique en vérifiant `solde précédent + opération = solde` (même sur une seule journée), ou marque `balanceUncertain` sans cocher le solde d'office. `StatementInsights` ventile par année les frais bancaires d'un relevé à cheval sur deux exercices. `RegulatedRatesEditor` passe par `applyRateChanges` (toast + « Annuler »), demande confirmation au-delà de 6 % ou de ±2 points et lit `drafts[g.key] ?? defaultDraft(g)`. `NeedMoneySheet` exclut d'une ligne les comptes déjà choisis ailleurs et contrôle la somme demandée par compte. `NumberField` et `computeIncome` bornent les pourcentages d'avantages salariaux à `0..100 %` (« Rien à votre charge » à 100 %). `Donations` borne la date (`[année - 10, aujourd'hui]`), arrondit au centime et annonce l'ajout avec « Annuler ». `normalizePayslipPeriod` convertit « 08/2026 » et « août 2026 » en `'YYYY-MM'`, `usePayslipImport` bloque l'enregistrement tant que le mois ou un montant est en erreur, et `Payslips` signale les fiches anciennes au mois illisible (« Non comptée : corrigez le mois »). `AccountsView` utilise `effectiveTagFilter` pour réafficher toute la liste quand la dernière étiquette filtrée disparaît. **Relecture du même jour, avant publication** : trois tests du lot échouaient encore et huit défauts ont été reproduits puis corrigés. `csv.ts` lit le solde écrit une fois par jour, au début et à la fin, ou répété sur toutes les lignes ; le mois d'une fiche a son module (`src/lib/payslipPeriod.ts`, de 2000 à l'an prochain) et `migrate()` le range en AAAA-MM pour tous les calculs ; « Corriger le mois » garde la fiche, sa date d'ajout et la référence du Pilotage ; les dons à une date impossible ou ancienne restent visibles et « Annuler » ne rend que ce que la correction a changé ; `RegulatedRatesEditor` n'a plus qu'un chemin, la commande de l'app, et affiche son refus. Nouvel outil commun : `src/lib/sameContent.ts` (`sameContent`, `revertFields`), à utiliser dans toute annulation au lieu de comparer des références.
- Relecture des lots 1.2 à 1.5, le 30 décembre 2026 : huit défauts déjà en ligne corrigés (tableau dans `docs/AUDIT.md`, partie 1). À retenir : un constat du compte courant garde l'identifiant de son mouvement quand il se déplace ; un solde relu à la banque ne bouge jamais par une annulation ; hors `proposal`, `NumberInput` garde le texte fautif à l'écran et tout formulaire avec un bouton d'envoi branche `onUnreadableChange` ; « pas de valeur » s'écrit `NaN`, un vrai 0 s'affiche.
- Lot 1.15, partie 1, le 30 décembre 2026. L'argent gardé s'écrit en deux lignes du même jour marquées `kept` (part des parents qui sort, vôtre qui entre). `computeAccruedInterest` les ignore ensemble : lues comme un retrait puis un dépôt, elles feraient perdre une quinzaine. `isRestitutionMovement` couvre les deux issues, rendue ou gardée. Le prêt (`loan`, `src/lib/loan.ts`) n'enregistre rien chaque mois : l'échéancier part du prochain prélèvement connu et avance avec le calendrier ; la réserve baisse d'une mensualité à chaque prélèvement à la charge de l'utilisateur, qu'il l'ait payé avec sa paie ou avec elle. `Button` vaut `type="button"` par défaut : un formulaire ne part que par `type="submit"`.
- Lot 1.15, partie 2, le 30 décembre 2026. Une seule réponse à « qui paie ce mois-ci » : `loanPayments` (parents, paie ou réserve), lue par le plan de paie, le solde le plus bas, l'agenda, les rappels du serveur (`loanReminders`) et le conseil (`loanAdvice`). Un prélèvement appartient au mois d'épargne qui court ce jour-là (`loanMonthOf`, fenêtres de `payCalendar`), pas à son mois civil : avec une paie le 27, le prélèvement du 31 mai est gardé par la paie du 27 mai. `fromReserve`, lui, est rangé par mois du prélèvement. La ligne `t:loan` ne s'enregistre jamais dans une paie (`storedPayLines`) : elle suit le choix du moment, même plan figé. Modifier la fiche fait repartir l'échéancier du prochain prélèvement et range les précédents dans `past`. La somme protégée est `loanReserveOf` : jamais plus que vos mensualités, ni que l'argent encore là (`reservableOf`). `MonthTarget.goal` (Accueil) retire la mensualité prise dans la réserve, `total` reste ce qu'il faut placer. Limite connue, gardée pour le lot 1.9 : AUDIT-FIN-34.
- Lot 1.15, partie 3, le 30 décembre 2026. `computeMonthlySavingsCapacity` reste brute (elle dit ce que la paie permet) ; ce que le prêt en retire passe par `loanOutflows`, mois par mois, donné au moteur commun (`runProjection`, option `loanOut`). Avec un montant fixe d'épargne par paie, seule la réserve sort de l'épargne : sinon, c'est le plaisir qui baisse. `ProjectionState.deposited` suit ce qui a vraiment été versé, pour ne pas compter comme intérêts un argent qui manquait. Bon mois = mis de côté + prêt remboursé (`MonthResult.loan`) ; une mensualité prise sur la réserve compte seulement si l'argent a bien quitté l'épargne (`loanRepaid`), un virement entre deux livrets n'en est pas une.
- Lot 1.15, partie 3, corrections de relecture. `loanOutflows` sépare `pay` et `reserve` : la paie place d'autant moins, jamais moins que rien ; la réserve sort de l'épargne (`depositAfterLoan`, seule règle des projections). La case d'une mensualité payée avec la paie est celle de la paie qui la garde, pas du prélèvement : celle du mois d'épargne en cours est déjà gardée. Un virement de la réserve compte le jour où l'argent sort (`loanReserveMoves`, dès dix jours avant le prélèvement), donc parfois le mois d'épargne d'avant. La réserve se vide au fil des mois (`loanReserveAhead`) : sans cela, la date de la précaution comptait le prêt deux fois. L'objectif d'un mois passé passe par `loanGoalCut`. L'alerte « livret plein » annonçait un mois de plus que « Vos jalons » : même moteur et même mois maintenant.
- Lot 1.15, partie 4, le 30 décembre 2026. `capital` et `rate` du prêt vont toujours ensemble (`loanTerms.ts`) ; `loanFromToday` fait baisser le capital avec les mensualités passées. Ce qui dépasse la mensualité calculée est l'assurance, supposée fixe ; au-delà de 25 %, les chiffres sont refusés. `prepayLoan` garde la mensualité et enlève les dernières. L'écart est mesuré à la fin du prêt, même si l'horizon choisi est plus court, dans le scénario affiché : achats et pauses compris, avec et sans ce remboursement. Du tableau d'amortissement, on ne croit que les lignes : le nombre de mensualités et le capital sont calculés par `readLoanTable`, qui signale une page manquante. `NumberInput` a un troisième comportement à vide, `none` (aucune valeur), pour un champ facultatif où 0 a un sens.
- Lot 1.15, parties 3 et 4, seconde relecture : douze défauts, tous corrigés et testés. À retenir : l'objectif d'un mois et le retrait de la réserve se rangent dans le même mois d'épargne, celui où l'argent sort vraiment (`loanReserveOut`) ; un repère du serveur se calcule comme celui de l'Accueil (seuil moins ce qui est déjà remboursé) ; une année se compte mois par mois (`loanYearOutflows`), jamais d'un bloc ; ce qu'il reste à mettre de côté part du vrai chiffre du mois, même négatif ; l'alerte et « Vos jalons » reçoivent la même date de restitution, prévue ou conseillée.
- Test sensible à la charge : `e2e/production.spec.ts` (service worker actif hors ligne) attend 15 s, les contrôles d'accessibilité et de contraste attendent la fin du chargement 5 s ; il échoue parfois quand trois parties tournent ensemble sur un ordinateur occupé, passe toujours seul (3 fois sur 3 le 25 décembre 2026). Cause à chercher au premier lot qui touche aux parcours, sans simplement rallonger l'attente.
- Lot 1.7, partie 1, le 30 décembre 2026. `depositsDelta` d'un mouvement dit de combien il a changé les versements cumulés ; toute suppression passe par `removeMovements` (`accountOps.ts`), et un mouvement qui change de nature par `keepDepositsEffect` : le lot 1.8 (AUDIT-FIN-16) doit s'en servir. Un mouvement marqué « Pas de l'épargne » avant ce lot n'a pas cette note : son effet reste inconnu. `null` : un effet qu'on sait perdu. Quand une suppression ferait passer les versements cumulés sous 0 €, `settleDeposits` reporte le manque sur la note des retraits restants : c'est ce qui permet de supprimer dans n'importe quel ordre. Dans une projection, seule la mensualité du prêt prise sur la réserve peut fermer un PEA (`settleMonth`), et `closedPeaText` le dit. La relecture séparée a trouvé onze défauts, tous corrigés et testés avant publication. Deux retraits le même jour qu'un versement, nettoyés ensemble, peuvent laisser un écart de quelques euros, parce que chaque retrait se calcule sur le solde du moment (accepté). PEA de moins de 5 ans : règle vérifiée le 30 décembre 2026 (service-public F2385 et F22449, BOFiP BOI-RPPM-RCM-40-50). Reste à vérifier : la place d'un PEA après un retrait partiel. Un montant fixé par la loi s'écrit avec `legalEUR`, un taux avec `formatFraction`.
- Lot 1.7, partie 2, le 30 décembre 2026. Un plafond ne se lit que par `src/lib/finance/ceilings.ts` : `accountCeiling` (comparé au solde) et `depositRoom` (ce qu'on peut encore verser). Le plafond d'un compte n'est gardé que s'il est personnel ; une copie de l'ancien plafond légal suit la loi, sans réécrire le fichier. Limite acceptée : 22 950 € tout rond ne pourra pas être un plafond personnel le jour où la loi changera. Quand un plafond légal change, la liste `COPIED_LEGAL_CEILINGS` ne change pas : plus aucun compte ne recopie la loi. Seuls les types de `hasCeiling` ont un plafond, jamais au-dessus de la loi : changer le type d'un compte laissait l'ancien, invisible. Un Livret A à 12 000 € reste un plafond personnel (choix possible, visible et modifiable dans la fiche). PEL : les intérêts notés, et ceux de la projection (`underCeiling`), ne prennent pas de place.
- Lot 1.7, partie 3, le 30 décembre 2026. Un solde passé ne se lit que par `src/lib/finance/balanceAt.ts` (`computeAccountBalanceAtDate` et `ownedAmountAt` n'existent plus). Trois questions, trois fonctions : combien il y avait ce jour-là (`balanceAt`), combien aujourd'hui (`currentBalance`, qui ignore une ouverture notée dans le futur par erreur), de combien c'est monté (`ownedChange` : un compte ajouté à Pécule n'est pas une hausse). Un solde de départ compte depuis l'ouverture du compte si elle est connue, ou depuis un mouvement plus ancien (`countsFrom`). Une date d'ouverture à venir est refusée à la saisie. `YearReview.netStart` est toujours la fin de l'année d'avant ; le relevé mensuel ne sert plus qu'à repérer un écart. Les intérêts affichés passent par `computeCreditedInterest`, ou `yearInterestByAccount` pour une année finie (le montant noté d'abord) : `computeAccruedInterest`, avant impôt, est réservé à la déclaration, au tableau « brut » du Rendement et aux calculs intermédiaires. Le bilan du mois et la notification lisent les mêmes comptes et les mêmes bornes (`bookletInterestBetween`). Restent lus tels quels, sans reconstruction : les relevés mensuels de l'Historique (décembre y est donc sans les intérêts saisis en janvier).
- Lot 1.8 clos le 30 décembre 2026. Trois règles uniques : `isSavingsAccount` (`src/lib/finance/savings.ts`) dit ce qu'est un compte d'épargne, `trackedWindows` (`src/lib/motivation.ts`) quels mois étaient suivis, `withClosedAccounts` (`src/lib/closedAccounts.ts`) quels comptes compter dans le passé. Un compte supprimé garde une trace à 0 € dans `closedAccounts`. Tout calcul d'un mois, d'un solde ou d'intérêts PASSÉS lit `withClosedAccounts` ; un solde d'aujourd'hui, un placement ou une liste de comptes lit `accounts`. `computeGoodMonths` calcule sur tout le suivi et ne rend que `count` mois : ne jamais recompter une série ou un joker à partir de `months`. Un rythme se mesure de quantième à quantième (`monthsEarlier`, `src/lib/dates.ts`), jamais sur 90 jours : deux ou trois versements mensuels y tiennent selon le jour. `src/lib/commands/knownGaps.ts` n'existe plus : le banc de propriétés n'a plus aucune dérogation.
- Lot 1.9 clos le 31 décembre 2026. Règles uniques : `payslipMonths` (`src/lib/payslipChecks.ts`) lit les fiches mois par mois, `receivedTotal` (`src/lib/payDistribution.ts`) dit ce qui est arrivé sur le compte, frais remboursés compris, `knownDebits` ce qui a déjà été prélevé, `depositLeftThisMonth` (`src/lib/payRecords.ts`) ce qu'il reste à placer ce mois-ci. Deux champs facultatifs de plus sur une coche (`on`, `seen`) et deux sur le solde de la paie (`withPay`, `debited`) : absents des paies d'avant, qui se lisent comme avant, donc `APP_SCHEMA_VERSION` ne change pas. Une ligne cochée après le solde noté reste retirée de ce solde : c'est voulu, elle disparaît dès qu'un solde plus récent est noté. Rendement et « Et si… » comptent en mois glissants à partir d'aujourd'hui, pas en mois du calendrier : leur premier versement est celui du mois prochain, ils n'avaient pas ce défaut.
- Lot 1.10 clos le 31 décembre 2026. `interestRate` garde le dernier taux noté, même annoncé pour plus tard : pour afficher ou comparer, passer par `rateOn(compte, jour)` ou `withRateOn` (`src/lib/finance/interest.ts`) ; seules les projections le lisent directement. Un taux relevé (veille, rituel, clôture) s'applique avec `applyRateFrom`, qui garde un changement déjà annoncé ; `applyRateChange` remplace tout ce qui suit. Un mois passé se juge avec le plan figé de sa paie (`frozenSavings`, `src/lib/payRecords.ts`), jamais avec celui du jour ; l'épargne conseillée sans compte pour la recevoir est figée à part (`unplaced`). Un instant se range dans un jour par `parisDayOf` (`src/lib/dates.ts`) ; `utcDayKey` ne sert qu'aux clés techniques. Un écran qui garde un calcul en mémoire prend le jour de `useToday`. Prélèvements sociaux : `socialChargesRateFor` choisit le taux par l'année des intérêts.
- Lot 1.11 clos le 31 décembre 2026. Une liste du fichier se nettoie dans `src/lib/schemaLists.ts` : champ illisible neutralisé, entrée gardée, jamais jetée. `nextSubscriptionDate` rend `undefined` sans date lisible : à traiter chez chaque nouvel appelant. `auditAccounts` tourne après chaque commande dans `invariants.test.ts` : une commande qui laisse un écart fait échouer la série. Un écart se corrige par `repairGaps`, qui change l'historique, jamais un solde depuis le premier jour du compte ; « Tout corriger » laisse les versements cumulés, souvent recopiés de la banque à la main (ARB-06). Limite acceptée : un virement resté seul dont l'autre compte a été renommé est dit dans le détail, sans être compté comme un écart.
- Lot 1.12 clos le 31 décembre 2026. La synchronisation vit dans `src/lib/sync/engine.ts` (sans React ni réseau) ; `syncController.ts` assemble les gestes, `useDriveSync.ts` ne fait que brancher React. Règles : on ne change l'écran que par `showDrive`, `replace` ou `showChosen` ; une copie locale ne s'efface qu'une fois l'état affiché à l'abri (`secureShown`) ; `adopt(…, { diverges: true })` quand l'écran garde une autre version que Drive, sans quoi le miroir se croirait à jour ; après chaque attente réseau, `engine.live`. Un écran qui lit une liste ailleurs passe par `useLoaded` : attente, panne et vide sont trois états. Un nouveau chemin qui remplace les données s'ajoute à la liste `PATHS` de `syncController.test.ts`.
- Lot 1.13 clos le 31 décembre 2026. Toute demande à Drive ou au serveur passe par `timedFetch` (`src/services/timedFetch.ts`), jamais par `fetch` directement. Une copie de l'appareil s'écrit avec `writeCopy` ou `storeUnsent` et s'efface avec `dropCopy` (`src/services/copyStore.ts`) : une place de `localStorage` peut ne contenir qu'un renvoi `idb1:…`. Une nouvelle place de ce genre s'ajoute à la liste `PLACES` du même fichier, sinon son contenu serait balayé. Une valeur ajoutée d'office par l'app dans le document doit être ignorée par `withoutMonthPoints`, sans quoi elle ouvre un faux conflit. À qui est une copie se demande à `placeOf` (`localCopies.ts`), jamais au seul identifiant de fichier ; hors ligne, on ne sait pas quels fichiers existent encore, donc une copie d'un autre fichier attend. Se déconnecter n'efface que les copies du compte qui part. La place libérée par un sacrifice est rendue s'il n'a servi à rien. Toute base IndexedDB passe par `createKeyValueDb` (`src/lib/idb.ts`), qui refuse d'attendre plus de 10 secondes. Limites acceptées : revenir à une version de l'app d'avant ce lot rend illisible une copie de plus d'un million de caractères (le fichier d'aujourd'hui en est loin, et Drive a tout sauf la dernière saisie) ; si Drive ne dit pas le compte, les copies sont reconnues à leur fichier, comme avant.
- Lot 1.14 clos le 31 décembre 2026. Tout nouveau rappel (`worker/src/reminders.ts`) dit combien de jours il reste utile (`usefulDays`), aujourd'hui compris : `UNDATED` s'il n'a pas de date limite, `usefulUntil(date)` sinon. Son texte porte alors des dates, jamais « demain » ni « dans 3 jours » : un test le vérifie sur dix mois. Un échec du jeton Google passe par `errors.add` : c'est lui qui déclenche l'alerte et le rattrapage. L'adresse du serveur vit à deux endroits comparés par un test : `VITE_BACKEND_URL` et `API_URL`.
- Lot 2.1 clos le 31 décembre 2026. `npm install` branche le contrôle avant commit (`core.hooksPath`). Une dérogation ESLint se place juste au-dessus de la ligne visée APRÈS mise en forme (pour un `useMemo` coupé, au-dessus de la liste de dépendances). Prettier demande parfois deux passages pour se stabiliser : relancer `npm run format` si `format:check` se plaint encore. Un test qui lit le code source (`searchIndex.test.ts`) accepte les retours à la ligne (`\s*`). Seuils de couverture relevés à la mesure du jour. `must` ne sert qu'à une présence garantie par le code d'à côté : une liste venue du fichier, d'un écran ou du réseau se traite comme pouvant être vide.
- Lot 2.2, le 31 décembre 2026. `package.json` porte la version du produit (`0.9.0`, puis `1.0.0` au lot 5.6) ; l'app garde ses versions datées. Après une montée d'`esbuild` ou de `workerd`, reporter le numéro dans `allowScripts` (`scripts/dependencies.test.ts` l'exige). Un test qui lit un fichier du dépôt passe par `readNear` (`src/test/readNear.ts`).
- Lot 2.3 clos le 31 décembre 2026. Ce qui change un montant du fichier et le repère « c'est fait » se rangent au même endroit : la hausse de salaire traitée est notée dans `config.payRaiseSeen`, avec `paydayAmount` ; un repère gardé sur l'appareil (`MARK`) ne sert qu'à l'affichage. Un champ étroit dans une rangée se sert de `NumberInput` avec `inRow` : le message d'erreur passe sous la rangée. `useBackgroundTasks`, `useLockFlow` et `usePayRaise` sont dans le groupe `DATA_SAFETY`.
- Lot 2.4 clos le 31 décembre 2026. Un calcul d'argent se fait en `Cents` (`src/lib/cents.ts`) : `toCents` à l'entrée, `fromCents` à la sortie, comparaison à `ZERO`, jamais `if (montant)`. Une somme se partage avec `shareOut`, qui dit où vont les centimes restants. Intérêts et projections restent en nombres réels, arrondis au résultat. Une date ou un nombre devient du texte dans `src/lib/format.ts` seulement (le lint refuse le reste, `src/lintRules.test.ts`). Une clé de l'appareil passe par `createKeyStore` (`src/lib/keyStore.ts`) : illisible (`KeyUnreadableError`) n'est jamais « absente ». Autres sources uniques : `labels.ts`, `median.ts`, `base64.ts`, `readFile.ts`, `shiftMonth` et `addDays` dans `dates.ts`.
- Lot 2.5 clos le 31 décembre 2026. Où est passé le code des grands écrans : l'Accueil calcule dans `src/components/dashboard/useHomeModel.ts` et ses boutons agissent dans `homeActions.ts` (une tâche de plus : `src/lib/home` et ce fichier, rien d'autre) ; `ScreenRouter` choisit une route de `src/app/routes`, chaque route branche un écran ; les actions sont rangées par domaine dans `src/app/actions` ; le rituel de paie vit dans `src/lib/payDraft*.ts` (calculs) et `src/components/pilot/pay` ; la clôture dans `src/components/year/closing` ; Rendement dans `src/components/yield` ; la fiche d'un compte dans `src/lib/accountDraft.ts` et `src/components/accounts/form` ; le verrou dans `src/components/lock`. Les emplacements cités par l'audit pour ces écrans datent d'avant. Le lint refuse plus de 300 lignes dans un fichier de ces dossiers : quand un écran grossit, on sort un modèle ou une carte, on ne relève pas la limite. Le contrôle « rien n'a changé à l'écran » s'est fait sur 111 écrans, en trois largeurs, avant et après : même contenu de page une fois l'écran posé, même feuille de style. Comparer les images au pixel ne suffit pas : le navigateur lisse les courbes différemment d'une fois à l'autre.
- Lot 2.6 clos le 31 décembre 2026. Une route du serveur s'ajoute dans `worker/src/routes.ts` : le plafond par compte vient tout seul pour ce qui écrit. Un corps reçu se lit avec `readBodyText` (`src/lib/boundedBody.ts`), jamais avec `req.text()`. Un fichier envoyé à Gemini se mesure avec `FILE_MAX_BYTES`. Un nouvel exemple au centime dans un document s'ajoute à `scripts/doc-amounts.json` après relecture, sinon le commit est refusé ; un montant réel se retire.
- Lots 5.2 et 5.3 faits le 31 décembre 2026, en avance, pendant que les données extrêmes étaient fraîches. `src/test/chaos/witness.ts` recalcule tout à part, en centimes, sans rien importer des calculs de l'app : un nouvel écran qui montre un solde, une épargne ou des intérêts s'ajoute à `concordance.test.ts`. Un écart se règle dans l'app, jamais dans le témoin sans raison écrite. Reste ouvert AUDIT-FIN-40 (lot 4.2), gardé par un test qui échouera le jour où il sera corrigé. Mille graines avant la recette (lot 5.6).
- Lot 2.7 clos le 1er janvier 2027. Temps de calcul de la tâche du matin lu chez Cloudflare : médiane 29 ms, maximum 64 ms, pour une limite de 10 ms tolérée tant qu'elle est rarement dépassée. Un second passage à 8 h UTC (`SECOND_ROUND_CRON`) refait les rappels le jour même si le premier n'a pas abouti ; chiffres et suite possible dans MAINTENANCE.md § 6. À retenir : une période se lit avec `movementIndex.ts` ; un état n'est jamais modifié en place, plusieurs résultats sont mémorisés par objet ; `hasPendingEdits` compare tout le document, jamais pendant un affichage ; une commande rare (`commands/repair`) s'importe directement depuis sa carte, pas par `commands/index.ts`. Règles et outils : MAINTENANCE.md, « Rapidité ».
- Lot 2.8 clos le 1er janvier 2027. Six documents, un rôle chacun (tableau « Documents » du README) : une fonction ajoutée ou retirée se note dans `docs/FONCTIONS.md`, un dossier dans `docs/ARCHITECTURE.md`. `npm run check:docs` contrôle aussi les liens, les chemins et les commandes cités ; l'audit, la feuille de route et l'historique ne sont contrôlés que pour leurs liens.
- 1er janvier 2027 : le contrôle du lundi 28 décembre (« Tests à une autre date ») avait échoué sans être relevé. Rejoué à la main aux 1er janvier 2027 et 2028 et au 29 février 2028 : un défaut réel corrigé, sans gain dans l'année Rendement ne disait plus qu'un retrait fermerait un PEA de moins de 5 ans (`computeGainsWithdrawal`, test dans `finance.withdrawal.test.ts`). À chaque reprise : lire le dernier contrôle programmé (`gh run list --event schedule`), pas seulement celui de la mise en ligne.
- Lot 3.1 clos le 1er janvier 2027. Le sens des couleurs est un tableau dans `docs/ARCHITECTURE.md` ; un nouvel usage de l'or ou du rouge s'ajoute exprès à la liste de `src/components/paletteGuard.test.ts`. La couleur d'un montant qui bouge vient de `movementTone` (`src/lib/movementTone.ts`) : `auto` pour un cours, `flow` pour l'argent qui bouge exprès. Le bandeau (fond, icône, texte) est encore écrit à la main sur une trentaine d'écrans : `Notice` attend le lot 3.2, qui le fera entrer dans le kit. Les couleurs des comptes dans les graphiques (`ACCOUNT_PALETTE`) sont une identité, pas un sens : la deuxième est ocre, à regarder au lot 3.4.
- Lot 3.2, partie 1, le 1er janvier 2027 : ses sept constats sont fermés. Formes et règles dans `docs/ARCHITECTURE.md`, tenues par `src/components/kitGuard.test.ts`. À retenir : un bouton n'a pas de hauteur fixe ; la place sous le bouton « Mouvement » vient d'`AppShell`, jamais de l'écran ; une largeur minimale s'écrit `basis-48 min-w-0`. Pas d'images de référence comparées dans la CI : les polices changent d'une machine à l'autre, et `e2e/display.spec.ts` mesure à la place ce qui déborde ou se coupe, sur les 15 écrans.
- Lot 3.2 clos le 1er janvier 2027. Un message posé dans un écran est un `Notice`, une liste lue ailleurs passe par `StateView` (donné par `useLoaded`) ; l'encart propre aux Paramètres a disparu. `kitGuard.test.ts` refuse un fond orange, rouge ou vert hors du kit : une exception s'y ajoute avec sa raison. `Notice` en `error` s'annonce seul : ne pas l'entourer d'un `aria-live`, il serait lu deux fois. `LoadFailure` seul ne sert que si le reste de l'endroit reste utile (sauvegarde de secours). Reste écrit à la main, exprès, pour ne pas croiser un travail en cours : le rappel « J'ai reçu ma paie » de `SavingsCard.tsx`. Le lot 3.8 étend `StateView` au reste.
- Lot 3.3 clos le 1er janvier 2027. La règle des centimes est en tête de `formatEUR` (`src/lib/format.ts`). Une colonne de montants d'un `DataTable` donne `amount` en plus de `cell`, et y écrit un `MoneyText` : la table décide des centimes ; une liste alignée à droite s'enveloppe dans `SameDecimals`. Les intérêts d'une année sont arrondis compte par compte à la source (`yearInterestByAccount`) : les lignes écrites font le total écrit. Un sens (couleur, mot, signe) se demande à `shownSign`, une progression à `progressPct`, un reste à `approxEUR`, des parts à `wholeShares`. Les phrases s'écrivent avec des espaces ordinaires : `src/jsx` pose les insécables dans la page. Les tests unitaires gardent le JSX de React ; dans un parcours, une expression régulière sur un texte de la page écrit donc `\s` avant « : », « % » ou « € ». Sur Mac, `Control+A` ne sélectionne pas un champ : écrire `ControlOrMeta+A`.
- Lot 3.5 clos le 1er janvier 2027, avant le 3.4. L'Accueil a un budget, mesuré par `e2e/home-budget.spec.ts` à trois dates (jour de paie, milieu de mois, janvier) : 2,2 écrans, 280 mots, 14 boutons. Il est à 2,18 écrans : une ligne de plus sur l'Accueil demande d'en retirer une autre. La routine du mois n'a plus de carte : ses étapes restantes sont des lignes de « À faire » (`RoutineStep.todo`), la paie en tête (`lead`). Un jour de paie ne s'écrit qu'à un endroit : `homeAgenda` le retire de « Bientôt » quand il est dit ailleurs. Repliée, une tâche montre une phrase, une date et une action ; l'explication et « Plus tard » viennent avec « Voir tout ». Le bouton flottant n'est que sur l'Accueil, Soldes et Mouvements (`SHOWN_ON` dans `QuickAddFab.tsx`). Dans un parcours : `openTodos`, `openDetails` et `moreButton` de `e2e/nav.ts`.
- Après le lot 3.5, le 1er janvier 2027 : sa mise en ligne a été arrêtée par un fichier abîmé tiré au hasard (`schemaLists.test.ts`), sans rapport avec l'Accueil. Un ancien retrait qui ne laisse qu'un centime sur un placement faisait planter le contrôle du fichier, et la suppression de ce retrait. `proportion` (`src/lib/cents.ts`) rend `undefined` quand il n'y a pas de réponse : l'appelant le traite, il ne l'invente pas. Le cas est gardé comme exemple fixe ; 45 000 autres tirages n'ont rien trouvé.
- Lot 3.9 clos le 1er janvier 2027. Un écran fait 720 px au plus, sauf ceux de `isWidePlace` (`src/navigation.ts`) ; `wide:` (1 200 px) est le seuil des deux colonnes. Dans une demi-largeur, un tableau suit sa propre place : `@max-xl:hidden` sur la colonne, jamais `max-sm:hidden`. Un écran qui n'est pas dans cette liste ne prend pas de grille à plus de deux colonnes.
- Lot 4.1 clos le 1er janvier 2027. Une feuille où l'on saisit ferme par `useCloseGuard` (croix, « Annuler », Échap, Retour : une seule question) ; `closeOnScrim` ne parle plus que du voile, et `onBack` mène à l'étape précédente. `src/components/closeMatrix.test.tsx` liste toutes les fenêtres : une nouvelle y entre, ou dit pourquoi elle n'a rien à perdre. Une lecture payée en quota qui vit dans un écran se garde avec `createKeptState` (`src/lib/keptState.ts`), oubliée à la déconnexion. Un message « Annuler » peut être touché après avoir quitté l'écran : il lit l'état du moment et écrit dans les données, jamais dans un brouillon d'écran démonté. Reste hors de ce lot : un abonnement rempli par une facture lue, perdu si l'on change d'écran (`Subscriptions.tsx`, à prendre avec le lot 4.3).
- Lot 4.2 clos le 1er janvier 2027. Le journal tient dans `src/components/journal/` : `journalEntries.ts` (lignes, filtres, recherche), `EntrySheet.tsx` (détail et actions d'une ligne), `target.ts` (ce que la loupe demande). La nature d'un mouvement change par `setMovementNature` seulement (`src/lib/commands/edits.ts`), annoncée et annulable. Intérêts ou épargne : `countsAsInterest` fait les totaux, `asksIfInterest` dit si la question reste à poser, et la réponse « versement » se garde dans `tag: 'deposit'`. Sans réponse, le mouvement reste de l'épargne. Une liste compacte passe par `ListItem` avec `onOpen` ; des actions rares vont dans `menu`.
- Lot 4.6 clos le 1er janvier 2027. Un mouvement se corrige par `editMovement` (`src/lib/commands/editMovement.ts`), qui dit aussi pourquoi certains ne se corrigent pas (`editLock` : solde de départ, solde relu, ligne de clôture). `src/lib/reconcile.ts` dit ce que les mouvements n'expliquent pas du solde lu à la banque ; `explainGaps` y répond sans jamais changer un solde, et s'importe depuis la fiche du compte, pas depuis l'index des commandes. Le parcours guidé garde son étape dans `config.guidedTour` : absente, il ne s'ouvre pas de lui-même. Une nouvelle étape s'ajoute dans `src/lib/guidedTour.ts` (six au plus). Un mouvement seul se supprime sans question ; un virement, une ligne de clôture ou un retrait dont l'effet sur les versements est perdu la gardent.
- Lot 5.4 clos le 2 janvier 2027. Tableau avant et après dans l'audit, sous AUDIT-PERF-03. Un solde à une date passée coûte une recherche, pas une relecture (`laterOf`, `src/lib/finance/balanceAt.ts`). Pour savoir si une année a quelque chose à raconter, `isEmptyYear` ne fait pas le bilan de l'année. Un graphique neuf passe par `ChartFrame`, qui le dessine après la page. Les durées au navigateur se prennent sans l'enregistreur de Playwright (`e2e/mesures/playwright.config.ts`), et se comparent seulement entre deux versions mesurées à la suite.
- Lot 4.5 clos le 2 janvier 2027. Un code se crée à un seul endroit, `src/components/lock/CreatePin.tsx` (Paramètres et « Renforcez votre code ») : ne pas rappeler `enablePin` ailleurs. Un état « je ne sais pas encore » vaut `null`, jamais « non ».
- Lot 4.4 clos le 2 janvier 2027. Tout appel à Gemini a une durée totale (`DEFAULT_DEADLINE_MS`, `geminiService.ts`) et accepte un `signal`. Un arrêt demandé est l'erreur `STOPPED` : ce n'est pas une panne, ne pas l'afficher comme telle.
- Lot 4.3 clos le 2 janvier 2027. Un bouton inactif passe par `WhyDisabled` ou `reason` de `SheetFooter` : ne pas écrire d'`aria-describedby` à la main. Champs et contrôles d'un abonnement : `src/components/subscriptions/`, pour l'ajout comme pour la modification.
- Lot 3.8 clos le 2 janvier 2027. Matrice des cinq états : `e2e/five-states.spec.ts` (seize écrans : attente, vide, erreur, nominal, extrêmes ; captures avec `PECULE_SHOTS`). Un nouvel écran s'y ajoute et choisit son attente dans `src/app/skeletons.ts`. Elle a trouvé et fait corriger : l'en-tête qui élargissait l'écran à 320 px, un montant à sept chiffres écrit sur son voisin dans Dons, et « Vos livrets sont pleins » dit à qui n'en a aucun.
- Lot 3.7 clos le 2 janvier 2027. Une case à cocher passe par `CheckboxRow`, jamais un `<input>` nu. Le passage d'axe couvre tous les écrans et trois feuilles de plus. Reste un geste du propriétaire : cinq minutes avec TalkBack.
- Lot 3.4 clos le 2 janvier 2027. Géométrie des graphiques : `src/lib/chartGeometry.ts` ; lignes d'Évolution : `src/lib/wealthRows.ts`. Un plafond se change par `withNewCeiling`, qui garde l'ancien.
- Lot 5.5 clos le 2 janvier 2027. Contre-audit : serveur, chiffrement, écriture sur Drive, verrou, calculs d'argent et aide à la déclaration relus sans lire les conclusions d'abord. Aucun P0, P1 ni P2 nouveau dans l'argent, les données ou la sécurité. Trouvés et corrigés : une demande d'ouverture passée par l'adresse se perdait quand la fermeture d'une feuille remontait l'historique (`src/components/year/yearRequest.ts` ; ne jamais écrire dans l'adresse pour ouvrir un écran de l'intérieur) ; l'attente après des codes faux durait jusqu'à la date de ces échecs quand l'horloge avait été remise à l'heure (`getPinCooldownSeconds`) ; dix commentaires posés au-dessus de la mauvaise fonction. Clone neuf, en suivant seulement le README : `npm ci` (app et deux serveurs), démo sans erreur, 5 735 tests, types, lint et build réussis ; la CI refait cette installation à chaque envoi. Aucune faille connue dans les dépendances ; versions majeures en attente, avec la raison : MAINTENANCE.md § 4. Les 213 constats concordent entre le détail, la table et ce fichier. Deux restent ouverts et attendent le propriétaire : AUDIT-CI-01 (protections GitHub, mises de côté par lui le 31 décembre 2026) et AUDIT-REPO-05 (page du dépôt, à faire avec la documentation finale).
- Lot 5.6 clos le 2 janvier 2027. Publié en 1.0.0 pour que le propriétaire l'essaie sur son téléphone ; l'étiquette et la version GitHub `v1.0.0` se posent après son essai, dont le résultat s'écrit dans la recette. `docs/RECETTE-V1.md` : notes, mesures, limites, retour arrière essayé. Ne jamais quitter un retour arrière sans avoir vu la dernière version revenue : une vérification capricieuse peut refuser la remise en ligne de `main`, et le site reste alors sur l'ancienne. Une mesure de durée garde le plus court des essais, jamais la médiane.
- Geste Retour, corrigé le 2 janvier 2027 (`src/app/backHistory.ts`) : un `history.go` n'est servi qu'au `popstate` suivant. Toute écriture dans l'historique passe par `whenSettled`, qui attend ce retour.
- Un parcours qui touche « Annuler » le fait tout de suite : le message reste dix secondes, et la machine de GitHub est lente.
- Lot 3.6 clos le 1er janvier 2027, avant le 3.4. Un mot affiché suit `docs/LEXIQUE.md` ; `src/components/wordsGuard.test.ts` lit tous les textes du code et refuse les mots abandonnés, y compris dans `src/lib`. Une explication de plus d'une phrase va dans un `Disclosure` « Comment c'est calculé ». Le type d'un compte s'écrit avec `typeBesideName`, jamais avec sa valeur enregistrée. Un mot de plus dans la légende s'ajoute à `src/lib/glossary.ts` (`app: true` s'il est propre à Pécule) et se relie avec `Term`, une seule fois par écran. Le statut d'un placement (« Sans surcoût », « Retirable avec impôt », « Bloqué ») vient de `computeFiscalClock`.
- La grande boucle aléatoire de `invariants.test.ts` est coupée en huit parts : une seule dépassait deux minutes sur un ordinateur occupé.
- `NumberInput` a un mode « proposition » (`proposal`) : champ vidé = aucune saisie. Le lot 1.5 l'étend aux autres champs (AUDIT-DATA-20 en fait partie).
- Le jour où Claude travaille compte : certains défauts de janvier ne se voient qu'avec `TEST_NOW=2027-01-04T09:00`.
- Ouvert côté propriétaire, sans urgence : supprimer la vieille copie `suivi-epargne.vercel.app`, activer « Always Use HTTPS » chez Cloudflare, essayer sur le téléphone les liens vers Google Agenda.

### Avancement

| Phase | Lots | Constats | P0 | P1 | P2 | P3 |
|---|---|---|---|---|---|---|
| 1. Fiabilité financière, données et infrastructure de test | 16 / 16 | 114 | 1 | 35 | 73 | 5 |
| 2. Architecture, typage, sécurité, performance et dépôt | 7 / 8 | 30 |  |  | 24 | 6 |
| 3. Direction artistique, design system et cinq états | 9 / 9 | 41 |  |  | 33 | 8 |
| 4. Finitions fonctionnelles et évolutions retenues | 6 / 6 | 25 |  |  | 16 | 9 |
| 5. Stress-Test Chaos, contre-audit et recette v1.0 | 6 / 6 | 3 |  |  |  | 3 |
| **Ensemble** | **44 / 45** | **213** | **1** | **35** | **146** | **31** |

Constats fermés : 211 sur 213, dont deux non retenus (lot 3.4 : AUDIT-UI-12, AUDIT-UI-13, AUDIT-FIN-36 ; lot 3.7 : AUDIT-A11Y-01, AUDIT-A11Y-02, AUDIT-A11Y-03, AUDIT-A11Y-04, AUDIT-A11Y-05 ; lot 3.8 : AUDIT-UI-23, AUDIT-UI-24, AUDIT-UX-17, AUDIT-UX-24, AUDIT-UX-25, AUDIT-UX-31 ; lot 4.3 : AUDIT-UX-06, AUDIT-UX-07, AUDIT-UX-22 ; lot 4.4 : AUDIT-UX-29, AUDIT-UI-25 ; lot 4.5 : AUDIT-UX-19, 20 ; lot 4.6 : AUDIT-PROD-01 à 07 ; lot 4.2 : AUDIT-UI-18, AUDIT-UX-08 à 10, AUDIT-FIN-35, 40 ; lot 4.1 : AUDIT-UX-02, 04, 14, 15, 16 ; lot 3.9 : AUDIT-UI-16 ; lot 3.6 : AUDIT-UI-21, AUDIT-UX-05, 12, 13, 21, 28, 32 ; lot 3.5 : AUDIT-UI-14, 17, AUDIT-UX-01, 11 ; lot 3.3 : AUDIT-UI-06 à 11 ; lot 3.2 : AUDIT-UI-03 à 05, 15, 19, 20, 26 ; lot 3.1 : AUDIT-UI-01, 02 ; lot 2.8 : AUDIT-DOC-01, 02 ; lot 2.7 : AUDIT-PERF-01 à 03 ; lot 5.3 : AUDIT-DATA-22 ; lot 5.2 : AUDIT-FIN-41, 42 ; lot 2.6 : AUDIT-SEC-02 à 07, AUDIT-RES-06 ; lot 2.5 : AUDIT-ARCH-03 ; lot 2.4 : AUDIT-ARCH-02, 04, 05, 07, AUDIT-FIN-39 ; lot 2.3 : AUDIT-TEST-03 ; lot 2.2 : AUDIT-CI-02, AUDIT-REPO-06 ; lot 2.1 : AUDIT-ARCH-08, AUDIT-REPO-01 à 04, AUDIT-TYPE-01, 03 ; lot 1.14 : AUDIT-RES-02 à 05, AUDIT-ARCH-06, AUDIT-BUG-13, 14 ; lot 1.13 : AUDIT-BUG-03, 09 à 12, AUDIT-DATA-10, 15, 21, AUDIT-UX-26, AUDIT-UX-27 ; lot 1.12 : AUDIT-ARCH-01, AUDIT-BUG-04, AUDIT-BUG-26, AUDIT-DATA-07 à 09, 13, 14, 16 ; lot 1.11 : AUDIT-DATA-11, 12, 19 ; lot 1.10 : AUDIT-TIME-01 à 10, AUDIT-FIN-37, AUDIT-FIN-38 ; lot 1.9 : AUDIT-FIN-18, 24, 26, 29, 31, 34, AUDIT-BUG-15, AUDIT-BUG-27 ; lot 1.8 : AUDIT-FIN-16, 17, 19, 27, AUDIT-BUG-05, AUDIT-BUG-08 ; lot 1.7 : AUDIT-FIN-12 à 15, 21 à 23, 25, 28, 32, 33, AUDIT-UX-30 ; lot 1.0 : AUDIT-RES-01, AUDIT-SEC-01 ; lot 1.1 : AUDIT-DATA-06, AUDIT-FIN-01 à 06, AUDIT-UX-03 ; lot 1.2 : AUDIT-FIN-07 à 11, AUDIT-BUG-20, AUDIT-BUG-25, AUDIT-DATA-17, AUDIT-UI-22, AUDIT-UX-18, AUDIT-UX-23 ; lot 1.3 : AUDIT-TEST-01, AUDIT-TEST-02, AUDIT-TYPE-02, AUDIT-TEST-04 ; lot 1.4 : AUDIT-DATA-01 à 03, AUDIT-BUG-06, AUDIT-FIN-20 ; lot 1.5 : AUDIT-BUG-01, AUDIT-BUG-02, AUDIT-DATA-04, AUDIT-DATA-05, AUDIT-BUG-18, AUDIT-DATA-20, AUDIT-BUG-19, AUDIT-BUG-24, AUDIT-FIN-30 ; lot 1.6 : AUDIT-BUG-07, AUDIT-BUG-16, AUDIT-BUG-17, AUDIT-BUG-21 à 23, AUDIT-BUG-28, AUDIT-DATA-18).

---

## Arbitrages Produit & DA

**Tous les choix par défaut ont été confirmés par le propriétaire le 24 décembre 2026.** Une ligne se change à tout moment : il suffit de le dire, le choix et la date sont alors notés dans « État ».

| N° | Sujet | Choix par défaut | Autres choix | Lots | État |
|---|---|---|---|---|---|
| ARB-01 | Direction esthétique | **« Le carnet calme »** : on garde le vert sapin, l'or et Google Sans Flex ; un chiffre par écran, moins de cartes, une phrase au plus | « Tableau dense » (plus de chiffres, moins d'air) · refonte complète de l'identité | 3.1 à 3.5 | confirmé le 24 déc. 2026 |
| ARB-02 | Sens des couleurs | **Or = argent des parents seulement.** Orange pour une alerte, bleu pour les projets et envies, vert pour l'épargne et les jalons, rouge pour une perte ou une erreur | Garder l'ambre pour plusieurs sens | 3.1 | confirmé le 24 déc. 2026 |
| ARB-03 | Longueur de l'Accueil | **2,2 écrans au plus** : à faire, ce mois-ci, bientôt, une ligne de bons mois. Le reste dans « Plus de détails » | Garder l'Accueil complet et seulement retirer les répétitions | 3.5 | confirmé le 24 déc. 2026 |
| ARB-04 | Calcul de l'argent | **Centimes entiers dans les calculs, fichier Drive inchangé** (euros à deux décimales) : aucune migration de vos données | Changer aussi le format du fichier (migration, sauvegarde et retour arrière obligatoires) | 2.4 | confirmé le 24 déc. 2026 |
| ARB-05 | « Annuler » après d'autres opérations | **Défaire l'opération elle-même**, ou refuser en disant pourquoi | Ne laisser qu'un seul « Annuler » à la fois (plus simple, moins utile) | 1.4 | confirmé le 24 déc. 2026 |
| ARB-06 | Corriger les « versements cumulés » d'un placement | **Une simple correction ne compte pas comme de l'épargne** ; l'écran demande si c'est un vrai versement | Garder la règle actuelle et seulement l'annoncer | 1.7 | confirmé le 24 déc. 2026 |
| ARB-07 | Données déjà abîmées par un ancien défaut | **Montrer et proposer** : « Vérifier mes données » explique chaque écart et propose une correction annulable | Corriger d'office au chargement · ne rien faire | 1.11 | confirmé le 24 déc. 2026 |
| ARB-08 | Copies mises de côté quand la session expire | **Les garder 30 jours**, rattachées au fichier ; effacées seulement à la déconnexion voulue | Les effacer, en le disant | 1.12 | confirmé le 24 déc. 2026 |
| ARB-09 | Geste Retour dans une feuille à étapes | **Étape précédente**, puis confirmation si une saisie est commencée | Garder l'effet actuel (rien ne se passe) | 4.1 | confirmé le 24 déc. 2026 |
| ARB-10 | Certificat du site, solution durable | **Contrôle du bon certificat et rappel trois semaines avant** ; en parallèle, étudier un site servi directement par Cloudflare, ce qui supprimerait le problème. Décision avant fin février 2027 | Renouveler à la main tous les trois mois sans rien changer | 1.0, 2.2 | confirmé le 24 déc. 2026 ; le 1er janv. 2027, le propriétaire choisit le **site servi par Cloudflare**, plus tard : le lui demander juste avant de commencer |
| ARB-11 | Mentions légales | **Retirer la promesse d'anonymat**, sans afficher votre nom sur le site | Rester anonyme et retirer votre nom du dépôt · afficher votre nom | 2.6 | confirmé le 24 déc. 2026 |
| ARB-12 | Anciens messages de commit avec des chiffres réels | **Les laisser** : les effacer oblige à réécrire toute l'histoire du dépôt | Réécrire l'historique (risqué, protection à lever) | 2.6 | confirmé le 24 déc. 2026 |
| ARB-13 | Formateur de code et contrôle avant commit | **Prettier, 120 caractères, et contrôle léger avant commit** | Ne rien changer | 2.1 | confirmé le 24 déc. 2026 |
| ARB-14 | Typage strict | **`noImplicitReturns` et `noUncheckedIndexedAccess` hors tests** (361 endroits à revoir) | Seulement la première | 2.1 | confirmé le 24 déc. 2026 |
| ARB-15 | Évolutions de produit | **Garder** : corriger un mouvement, rapprocher un compte, les quatre finitions, retraits prévus dans l'agenda. **Écarter** : raccourcis clavier. **Après la v1.0** : historique des opérations | Tout garder · seulement les finitions | 4.6 | confirmé le 24 déc. 2026 |
| ARB-16 | Ordinateur | **Correct, pas prioritaire** : largeur de lecture et deux colonnes sur deux écrans | Vraie version ordinateur · ne rien faire | 3.9 | confirmé le 24 déc. 2026 |
| ARB-17 | Écran Parents | **Corriger ce qui est faux, rien de plus** : il perd son objet après la restitution | Le refaire | 1.2 | confirmé le 24 déc. 2026 |
| ARB-18 | Rythme des mises en ligne | **Un lot terminé et vert est mis en ligne**, avec une nouveauté dans l'app s'il change quelque chose de visible | Une mise en ligne par phase · seulement sur votre demande | tous | confirmé le 24 déc. 2026 |
| ARB-19 | Nom de la version | **`1.0.0` dans `package.json` et une étiquette `v1.0.0`** à la recette ; l'app garde ses versions datées | Abandonner les versions datées | 2.2, 5.6 | confirmé le 24 déc. 2026 |
| ARB-20 | Argent des parents | **Gardé** : il devient l'argent de l'utilisateur, sans compter comme épargne ni comme gain ; plus de restitution | Le rendre (l'app sait toujours l'enregistrer) | 1.15 | décidé par le propriétaire le 30 déc. 2026 |
| ARB-21 | Payer le prêt étudiant | **Avec la paie, et la réserve pour les mois serrés.** Chaque mensualité payée avec la paie libère le même montant de la réserve | Tout payer avec la réserve d'abord | 1.15 | proposé le 30 déc. 2026 |

**Déjà tranché, à ne pas reproposer** : pas de connexion bancaire, pas de nouvelle entrée de menu ni de carte permanente sur l'Accueil, téléphone d'abord, restitution faite à la main, fusion automatique des saisies de deux appareils, « acheter un logement » et les autres idées refusées de [`docs/HISTORIQUE.md`](HISTORIQUE.md).

---

## Phase 1 : Fiabilité financière, données et infrastructure de test

**But** : Plus aucun montant faux, plus aucune donnée perdue en silence, plus aucune panne présentée comme normale. Tous les P0 et P1 se ferment ici.

<a id="lot-1-0"></a>

- [x] **Lot 1.0 : Urgences hors code : certificat du site et ancienne clé** · commits `0cc10de`, `bd3a50f` · 25 décembre 2026 · ⏰ avant le **31 décembre 2026, 14 h 49**
  - **But** : Le site reste ouvert le 31 décembre, et la surveillance voit enfin le bon certificat.
  - **Constats** (1 P0, 1 P1) : [AUDIT-RES-01](AUDIT.md#audit-res-01) P0 · [AUDIT-SEC-01](AUDIT.md#audit-sec-01) P1
  - **Fichiers** : `MAINTENANCE.md`, `.github/workflows/deploy.yml`, `.github/workflows/monitor.yml`, `ROADMAP.md`, `scripts/check-origin-certificate.mjs` (nouveau)
  - **Critères d'acceptation**
    - Le certificat servi par GitHub Pages pour pecule-app.com expire après le 1er mars 2027 ; l'état lu chez GitHub n'est plus `bad_authz`.
    - `monitor.yml` mesure deux certificats sur deux lignes : Cloudflare et GitHub (connexion directe avec le nom du site), chacun avec le seuil de 14 jours.
    - MAINTENANCE.md § 8 et le calendrier § 4 portent la date du prochain renouvellement et la marche à suivre.
    - La suppression de l'ancienne clé est confirmée par le propriétaire, et aucun document ne permet de la retrouver.
  - **Tests attendus**
    - Script de contrôle : trois dates (valide, 10 jours, expiré) et connexion impossible.
    - Exécution manuelle de la surveillance après correction : verte, avec les deux dates.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - Certificat, dans Cloudflare puis GitHub : 1) Cloudflare → pecule-app.com → DNS, passer les lignes A, AAAA et www en « DNS only » (nuage gris) ; 2) GitHub → Settings → Pages, attendre « certificate » valide (si rien ne bouge au bout d'une heure : retirer puis remettre le domaine personnalisé) ; 3) repasser les lignes en « Proxied » (nuage orange).
    - Clé Gemini : Google AI Studio → API keys, supprimer l'ancienne clé si elle y figure, puis le confirmer dans la discussion.
  - **Avancement** (25 décembre 2026) : certificat renouvelé par Claude, à la demande du propriétaire, valable jusqu'au 25 mars 2027 ; surveillance des deux certificats, chacun sur sa ligne (14 jours pour celui de Cloudflare, 21 pour celui de GitHub, selon ARB-10), vérifiée au vert par un lancement à la main ; guide et calendrier à jour ; indication sur l'ancienne clé retirée ; suppression de l'ancienne clé confirmée par le propriétaire.

<a id="lot-1-1"></a>

- [x] **Lot 1.1 : Clôture de l'année juste** · commit `c8a339c` · 25 décembre 2026 · ⏰ avant le **1er janvier 2027 (ouverture de la clôture)**
  - **But** : Ce qui n'a pas été saisi ou confirmé n'est jamais enregistré ; un intérêt n'est compté qu'une fois, après impôt.
  - **Constats** (7 P1, 1 P2) : [AUDIT-DATA-06](AUDIT.md#audit-data-06) P1 · [AUDIT-FIN-01](AUDIT.md#audit-fin-01) P1 · [AUDIT-FIN-02](AUDIT.md#audit-fin-02) P1 · [AUDIT-FIN-03](AUDIT.md#audit-fin-03) P1 · [AUDIT-FIN-04](AUDIT.md#audit-fin-04) P1 · [AUDIT-FIN-05](AUDIT.md#audit-fin-05) P1 · [AUDIT-FIN-06](AUDIT.md#audit-fin-06) P1 · [AUDIT-UX-03](AUDIT.md#audit-ux-03) P2
  - **Fichiers** : `src/lib/yearClosingSheet.ts`, `src/components/year/YearClosingSheet.tsx`, `src/lib/yearClosing.ts`, `src/components/NumberInput.tsx`, `src/components/update/draft.ts`, `src/lib/finance/interest.ts`, `src/components/AccountUpdate.tsx`, `src/components/year/YearClosingSheet.test.tsx`, `src/lib/accountTypes.ts`, `src/lib/commands/balances.ts`, `src/services/geminiService.ts`, `src/lib/yearClosingSheet.test.ts`, `src/lib/yearClosing.test.ts`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Feuille ouverte sans rien toucher : le bouton d'enregistrement est inactif et la commande ne produit aucune mise à jour.
    - Deux livrets, un seul rempli : un seul compte modifié, l'autre garde sa date de vérification.
    - « Déjà enregistrés » coché : aucun mouvement d'intérêts, quel que soit le reste de la saisie.
    - Intérêts notés en janvier puis solde du 31 décembre saisi : le solde final égale celui de la banque, l'épargne du mois ne bouge pas.
    - Livret bancaire, CEL et PEL : la proposition est nette d'impôt et le dit.
    - Champ vidé : aucune saisie. Solde ramené à 0 € ou multiplié par dix : question avant l'enregistrement.
    - « Versements 2026 » d'un placement ne déduit pas les retraits, affichés à part.
    - Fermer la feuille puis la rouvrir rend la saisie.
  - **Tests attendus**
    - Un test par critère, dans `yearClosingSheet.test.ts` (calcul) et `YearClosingSheet.test.tsx` (écran).
    - `TEST_NOW=2027-01-04T09:00` sur les tests de clôture et sur `e2e/year-closing-sheet.spec.ts`.

<a id="lot-1-2"></a>

- [x] **Lot 1.2 : Restitution aux parents et passage en solo** · commit `6889205` · 27 décembre 2026 · ⏰ avant le **1er janvier 2027 (restitution prévue)**
  - **But** : Quelle que soit la date de la restitution, le relevé, l'Évolution et la fiche d'un compte disent la vérité.
  - **Constats** (3 P1, 8 P2) : [AUDIT-FIN-07](AUDIT.md#audit-fin-07) P1 · [AUDIT-FIN-08](AUDIT.md#audit-fin-08) P1 · [AUDIT-FIN-09](AUDIT.md#audit-fin-09) P1 · [AUDIT-BUG-20](AUDIT.md#audit-bug-20) P2 · [AUDIT-BUG-25](AUDIT.md#audit-bug-25) P2 · [AUDIT-DATA-17](AUDIT.md#audit-data-17) P2 · [AUDIT-FIN-10](AUDIT.md#audit-fin-10) P2 · [AUDIT-FIN-11](AUDIT.md#audit-fin-11) P2 · [AUDIT-UI-22](AUDIT.md#audit-ui-22) P2 · [AUDIT-UX-18](AUDIT.md#audit-ux-18) P2 · [AUDIT-UX-23](AUDIT.md#audit-ux-23) P2
  - **Fichiers** : `src/components/RestitutionPanel.tsx`, `src/components/AccountsView.tsx`, `src/components/SoloPlanCard.tsx`, `src/lib/finance/interest.ts`, `src/components/History.tsx`, `src/lib/finance/restitution.ts`, `src/lib/planning.ts`, `src/components/AccountForm.tsx`, `src/components/Journal.tsx`, `src/components/ParentalShare.tsx`, `src/lib/commands/accounts.ts`, `src/lib/commands/movements.ts`, `src/lib/commands/restitution.ts`, `src/components/accounts/AccountDetails.tsx`, `src/components/SoloWelcome.tsx`, `src/lib/accountOps.ts`, `src/lib/finance/restitution.properties.test.ts`, `src/lib/commands/restitution.test.ts`, `e2e/restitution.spec.ts`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Restitution datée du 1er, 2, 16 janvier et 3 mars 2027 : le relevé contient tous les intérêts de 2026, plus ceux de 2027 jusqu'au retrait s'ils ne sont pas nuls.
    - Aucun conseil d'attendre le 1er janvier 2028 quand l'année 2026 est déjà acquise.
    - Évolution : le chiffre de tête suit votre part ; aucune perte affichée à cause de la restitution.
    - Baisser « Votre part » dans la fiche d'un compte ne crée jamais de capital des parents ; en solo, un seul champ « Solde ».
    - Date de restitution vide ou future : refusée par l'écran et par la commande ; la confirmation ne se ferme qu'après réussite.
    - Journal : la restitution n'est comptée qu'une fois.
    - Plan solo : montant négatif refusé, intérêts et versements d'ici la restitution comptés.
    - Supprimer un mouvement qui rendrait la part des parents négative est refusé avec une phrase.
  - **Tests attendus**
    - `finance/restitution.properties.test.ts` : les quatre dates ci-dessus, intérêts au centime.
    - Bout en bout à `TEST_NOW=2027-01-02` puis `2027-01-16` : restitution, relevé, Évolution, Journal, annulation.

<a id="lot-1-3"></a>

- [x] **Lot 1.3 : Filets de sécurité : banc de propriétés, dates, tests typés** · commit `c93a0cb` · 27 décembre 2026
  - **But** : Les défauts corrigés ensuite ne peuvent plus revenir, et aucune mise en ligne n'est bloquée par le jour de la semaine.
  - **Constats** (3 P2, 1 P3) : [AUDIT-TEST-01](AUDIT.md#audit-test-01) P2 · [AUDIT-TEST-02](AUDIT.md#audit-test-02) P2 · [AUDIT-TYPE-02](AUDIT.md#audit-type-02) P2 · [AUDIT-TEST-04](AUDIT.md#audit-test-04) P3
  - **Fichiers** : `src/lib/commands/invariants.test.ts`, `vitest.config.ts`, `.github/workflows/ci.yml`, `e2e/alerts.spec.ts`, `e2e/fixtures.ts`, `e2e/pay-received.spec.ts`, `edge/test/csp.test.ts`, `src/components/QuickAddModal.test.tsx`, `src/components/StatementImport.test.tsx`, `src/lib/accountOps.test.ts`, `tsconfig.json`, `worker/test/cronLog.test.ts`, `worker/test/reminders.test.ts`, `worker/tsconfig.json`, `worker/tsconfig.test.json` (nouveau), `edge/tsconfig.test.json` (nouveau)
  - **Critères d'acceptation**
    - Le banc vérifie en plus : solde égal au départ plus mouvements (votre part et parents), chaque virement en deux moitiés, chaque `payId` rattaché, versements cumulés identiques après ajout puis suppression, annulation refusée sans effet.
    - Il échoue sur le code d'avant le lot 1.4 : c'est la preuve qu'il voit AUDIT-DATA-01. Les écarts connus sont listés dans un seul fichier, vidé au fil des lots.
    - Les parcours de bout en bout ont une date fixe par défaut ; la CI du lundi les rejoue au 1er janvier, au 7 et au 27 du mois.
    - `npm run typecheck` couvre `worker/test` et `edge/test` : 0 erreur.
    - Nombre de processus de test borné ; trois séries complètes de suite trouvent le même nombre de fichiers.
    - Seuils de couverture relevés à la mesure du jour, moins 0,3 point.
  - **Tests attendus**
    - Le lot est lui-même du test. Vérifier le banc en réintroduisant un défaut connu.

<a id="lot-1-4"></a>

- [x] **Lot 1.4 : « Annuler » exact, dans n'importe quel ordre** · 28 décembre 2026
  - **But** : Annuler une opération défait cette opération et elle seule, ou refuse en disant pourquoi.
  - **Constats** (2 P1, 3 P2) : [AUDIT-DATA-01](AUDIT.md#audit-data-01) P1 · [AUDIT-DATA-02](AUDIT.md#audit-data-02) P1 · [AUDIT-BUG-06](AUDIT.md#audit-bug-06) P2 · [AUDIT-DATA-03](AUDIT.md#audit-data-03) P2 · [AUDIT-FIN-20](AUDIT.md#audit-fin-20) P2
  - **Fichiers** : `src/lib/commands/pay.ts`, `src/lib/accountOps.ts`, `src/app/useAccountActions.ts`, `src/components/Toast.tsx`, `src/lib/commands/movements.ts`, `src/components/AccountUpdate.tsx`, `src/components/Journal.tsx`, `src/lib/commands/quickAdd.ts`, `src/lib/commands/restitution.ts`, `src/lib/commands/transfer.ts`, `src/lib/commands/yearClosing.ts`, `src/lib/accountOps.test.ts`, `src/lib/commands/invariants.test.ts`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Deux dépôts annulés dans les deux ordres : le solde revient exactement au départ.
    - Suppression, puis suppression d'un virement, puis annulation de la première : le virement reste entier ou absent, jamais à moitié.
    - « Annuler » d'Actualiser ne touche pas un mouvement ajouté ensuite.
    - Une annulation impossible n'applique rien, ni soldes ni paie, et affiche sa raison.
    - Décocher une ligne de paie après « Tout est fait » ne fait pas baisser le patrimoine, ou demande de vérifier le compte courant.
    - Plus aucun `.undo(` hors de l'état courant ; l'en-tête de `types.ts` décrit le comportement réel.
  - **Tests attendus**
    - Banc de propriétés : 100 000 pas avec annulations tardives, 0 écart ; liste des écarts connus vide pour cette famille.
    - Bout en bout : deux ajouts, deux annulations, dans l'ordre qui échouait.

<a id="lot-1-5"></a>

- [x] **Lot 1.5 : Saisies justes : date, montant illisible, remplacement silencieux** · 29 décembre 2026
  - **But** : Une saisie vide, illisible ou périmée est refusée avec une phrase, jamais transformée.
  - **Constats** (4 P1, 5 P2) : [AUDIT-BUG-01](AUDIT.md#audit-bug-01) P1 · [AUDIT-BUG-02](AUDIT.md#audit-bug-02) P1 · [AUDIT-DATA-04](AUDIT.md#audit-data-04) P1 · [AUDIT-DATA-05](AUDIT.md#audit-data-05) P1 · [AUDIT-BUG-18](AUDIT.md#audit-bug-18) P2 · [AUDIT-DATA-20](AUDIT.md#audit-data-20) P2 · [AUDIT-BUG-19](AUDIT.md#audit-bug-19) P2 · [AUDIT-BUG-24](AUDIT.md#audit-bug-24) P2 · [AUDIT-FIN-30](AUDIT.md#audit-fin-30) P2
  - **Fichiers** : `src/components/AssistantPilot.tsx`, `src/components/QuickAddModal.tsx`, `src/components/AccountForm.tsx`, `src/components/AccountUpdate.tsx`, `src/components/RecurringManager.tsx`, `src/components/NumberInput.tsx`, `src/components/update/AccountUpdateRow.tsx`, `src/lib/commands/transfer.ts`, `src/lib/schema.ts`, `src/app/ScreenRouter.tsx`, `src/app/useAccountActions.ts`, `src/components/QuickAddFab.tsx`, `src/components/SplitProjectionCard.tsx`, `src/hooks/portfolio/useDriveSync.ts`, `src/lib/commands/accounts.ts`, `src/lib/commands/quickAdd.ts`, `src/lib/dates.ts`, `src/lib/numbers.ts`, `src/lib/statementDates.ts`, `eslint.config.js`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Aucune commande n'accepte une date vide, « 2026-02-31 » ou un texte ; le bouton dit « Choisissez une date ».
    - Un seul composant de montant dans l'app ; « 12.500 » et « abc » sont refusés partout avec un exemple.
    - Fiche d'un compte : « Solde total » vidé ne change rien ; ramené à 0 € ou multiplié par dix, une question.
    - Aucun montant illisible ne devient 0 € ; règle de lint contre `safeNumber(…, 0)` sur une saisie.
    - Toucher un libellé récent ne remplace pas un montant déjà tapé.
    - Enregistrer la fiche d'un compte n'écrit que les champs modifiés, sur le compte du moment.
    - Passer sur un champ sans le changer n'enregistre rien.
    - Une mise à jour reçue pendant la saisie ne vide pas le formulaire.
  - **Tests attendus**
    - Tests de commande pour chaque date refusée ; tests de composant pour chaque champ remplacé.
    - Bout en bout : montant tapé puis puce ; date effacée ; fiche ouverte pendant un dépôt fait dans un autre onglet.

<a id="lot-1-6"></a>

- [x] **Lot 1.6 : Relevés, taux, dons, fiches de paie et besoin d'argent** · 30 décembre 2026
  - **But** : Les saisies secondaires ont les mêmes garde-fous que les principales.
  - **Constats** (8 P2) : [AUDIT-BUG-07](AUDIT.md#audit-bug-07) P2 · [AUDIT-BUG-16](AUDIT.md#audit-bug-16) P2 · [AUDIT-BUG-17](AUDIT.md#audit-bug-17) P2 · [AUDIT-BUG-21](AUDIT.md#audit-bug-21) P2 · [AUDIT-BUG-22](AUDIT.md#audit-bug-22) P2 · [AUDIT-BUG-23](AUDIT.md#audit-bug-23) P2 · [AUDIT-BUG-28](AUDIT.md#audit-bug-28) P2 · [AUDIT-DATA-18](AUDIT.md#audit-data-18) P2
  - **Fichiers** : `src/components/AccountsView.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/payslips/usePayslipImport.ts`, `src/components/Donations.tsx`, `src/components/RegulatedRatesEditor.tsx`, `src/components/settings/SalarySections.tsx`, `src/components/statement/StatementInsights.tsx`, `src/lib/statementFiles/csv.ts`, `src/components/Dashboard.tsx`, `src/components/payslips/PayslipImportParts.tsx`, `src/components/settings/fields.tsx`, `src/lib/lep.ts`, `src/lib/payRecords.ts`, `src/lib/taxReturn.ts`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Relevé CSV : un crédit négatif reste une sortie ; à dates égales, le solde retenu est celui de l'ordre qui s'additionne, sinon il est marqué à vérifier.
    - Taux de livret : 17 % demande confirmation ; le changement s'annule ; aucun plantage si un livret arrive ensuite.
    - Pourcentage borné de 0 à 100 dans les avantages salariaux, à l'écran et dans le calcul.
    - Besoin d'argent : la somme par compte ne dépasse jamais votre part.
    - Don : date et montant contrôlés, message avec « Annuler ».
    - Fiche de paie : mois illisible ou montant en erreur bloquent l'enregistrement, avec la raison.
    - Mes comptes : retirer la dernière étiquette filtrée montre toute la liste.
  - **Tests attendus**
    - Un test par critère ; CSV : trois ordres d'opérations du même jour.

<a id="lot-1-15"></a>

- [x] **Lot 1.15 : Argent des parents gardé et prêt étudiant** · demandé le 30 décembre 2026, passe avant le lot 1.7
  - **But** : Plus de restitution : l'argent des parents devient celui de l'utilisateur, et l'app aide à rembourser son prêt étudiant avec.
  - **Constats** : aucun, c'est une demande du propriétaire (ARB-20 et ARB-21).
  - **En quatre parties** : les deux premières publiées sous les noms « 1/3 » et « 2/3 », les deux dernières ensemble sous « 3/3 » (deux relectures ont trouvé douze défauts chacune, tous corrigés avant la mise en ligne)
    - 1, **argent gardé et fiche du prêt** (faite le 30 décembre 2026) : commande `keepParentalMoney`, écran Parents, rappels arrêtés (téléphone et serveur), clôture, bilan, courbe et exports ; au Pilotage, ce qui reste à prélever, la date de fin, le relais avec les parents, la somme réservée au prêt et ce qu'elle couvre.
    - 2, **chaque mois** (faite le 30 décembre 2026) : mensualité payée par les parents, avec la paie ou avec la réserve ; conseil du mois (la paie d'abord, la réserve les mois serrés) ; plan de paie, point bas du compte courant, « Besoin d'argent », agenda et rappels.
    - 3, **bons mois, prévisions et jalons** (faite le 30 décembre 2026) : le prêt remboursé compte pour le bon mois ; Rendement, « Et si… », plan solo, dates des jalons, objectif de l'année et bilan déduisent les mensualités à venir ; ce qui reste à prélever dans Évolution ; deux jalons.
    - 4, **rembourser d'avance et tableau d'amortissement** (faite le 30 décembre 2026) : scénario « Rembourser le prêt » de « Et si… », comparé au même argent gardé placé (un écart en euros, jamais un conseil) ; capital et taux facultatifs dans la fiche ; lecture du tableau d'amortissement par Gemini.
  - **Critères d'acceptation**
    - Garder l'argent ne change ni le total d'un compte, ni ses intérêts, ni l'épargne du mois, ni un gain ; l'annulation remet tout ou dit pourquoi elle refuse.
    - Une mensualité payée par les parents ne compte ni comme une dépense, ni comme une épargne.
    - La somme réservée n'est jamais proposée pour un autre besoin, ni comptée deux fois.
    - Aucun montant réel dans le dépôt : les exemples et les tests sont inventés.
  - **Tests attendus**
    - Intérêts identiques avant et après, à toute date ; totaux exacts pour des montants tirés au hasard ; refus quand l'argent est dépensé ou le compte supprimé.
    - Échéancier : dernière mensualité plus petite, taux nul, février, week-end, prêt fini.

<a id="lot-1-7"></a>

- [x] **Lot 1.7 : Placements, impôt, plafonds et solde à une date** · fait le 30 décembre 2026, en trois parties
  - **But** : Un seul calcul du solde passé, un impôt juste sur le PEA, des plafonds qui suivent la loi.
  - **Constats** (4 P1, 6 P2, 1 P3) : [AUDIT-FIN-12](AUDIT.md#audit-fin-12) P1 · [AUDIT-FIN-13](AUDIT.md#audit-fin-13) P1 · [AUDIT-FIN-14](AUDIT.md#audit-fin-14) P1 · [AUDIT-FIN-15](AUDIT.md#audit-fin-15) P1 · [AUDIT-FIN-21](AUDIT.md#audit-fin-21) P2 · [AUDIT-FIN-22](AUDIT.md#audit-fin-22) P2 · [AUDIT-FIN-23](AUDIT.md#audit-fin-23) P2 · [AUDIT-FIN-28](AUDIT.md#audit-fin-28) P2 · [AUDIT-FIN-32](AUDIT.md#audit-fin-32) P2 · [AUDIT-UX-30](AUDIT.md#audit-ux-30) P2 · [AUDIT-FIN-33](AUDIT.md#audit-fin-33) P3
  - **Fichiers** : `src/components/Yield.tsx`, `src/lib/finance/capitalTax.ts`, `src/lib/finance/placement.ts`, `src/components/AccountForm.tsx`, `src/lib/agenda.ts`, `src/lib/fiscalWatch.ts`, `src/lib/accountOps.ts`, `src/lib/commands/accounts.ts`, `src/lib/finance/availability.ts`, `src/lib/finance/savings.ts`, `src/components/Dashboard.tsx`, `src/components/FiscalWatchCard.tsx`, `src/components/settings/SalarySections.tsx`, `src/lib/alerts.ts`, `src/lib/commands/edits.ts`, `src/lib/commands/movements.ts`, `src/lib/commands/pay.ts`, `src/lib/commands/transfer.ts`, `src/lib/finance/interest.ts`, `src/lib/homeAlerts.ts`, `src/lib/homeChart.ts`, `src/lib/homeTodos.ts`, `src/lib/rateChanges.ts`, `src/lib/retirement.ts`, `src/lib/simulator.ts`, `src/lib/yearClosing.ts`, `src/lib/yearEndTax.ts`, `src/lib/yearReview.ts`, `worker/src/reminders.ts`, `src/lib/finance.withdrawal.test.ts`, `src/lib/finance/capitalTax.properties.test.ts`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Supprimer un retrait ou un versement rend exactement les versements cumulés d'avant.
    - PEA de moins de 5 ans : un retrait partiel est imposé sur tout le gain du plan, et l'écran dit que le plan se ferme.
    - Un plafond légal accepté s'applique aux comptes existants, jalon « livret plein » compris.
    - Transfert de PER à PER non déductible.
    - `balanceAt` est la seule fonction de solde à une date ; « Votre année » et l'archive donnent le même chiffre au centime.
    - « Votre année » 2027 : les intérêts de 2026 saisis en janvier et datés du 31 décembre ne sont comptés qu'une fois dans le solde de départ.
    - Correction des versements cumulés : l'effet sur l'épargne est annoncé avant l'enregistrement.
    - Barème proposé par la veille : chaque tranche affiche son taux et ce qui change.
    - Aucun taux ni plafond écrit en dur dans un texte affiché.
    - « Votre année », le résumé donné à Gemini et les rappels annoncent les mêmes intérêts que la clôture, après impôt quand la banque le retient.
  - **Tests attendus**
    - Cas chiffrés à la main pour le PEA (clôture, partiel, plus de 5 ans), vérifiés sur la doctrine officielle avant d'écrire le test.
    - Concordance `balanceAt` sur 10 000 tirages entre les cinq appelants.

<a id="lot-1-8"></a>

- [x] **Lot 1.8 : Rythme d'épargne et bons mois** (fait le 30 décembre 2026)
  - **But** : L'épargne d'un mois et les séries racontent ce qui s'est vraiment passé.
  - **Déjà fermé par le lot 1.7** : AUDIT-FIN-25. À y ajouter : supprimer un compte retire aussi son argent des soldes passés reconstruits (`balanceAt`), donc de « Votre année » et de la courbe.
  - **Constats** (3 P1, 4 P2) : [AUDIT-FIN-16](AUDIT.md#audit-fin-16) P1 · [AUDIT-FIN-17](AUDIT.md#audit-fin-17) P1 · [AUDIT-FIN-19](AUDIT.md#audit-fin-19) P1 · [AUDIT-BUG-05](AUDIT.md#audit-bug-05) P2 · [AUDIT-BUG-08](AUDIT.md#audit-bug-08) P2 · [AUDIT-FIN-25](AUDIT.md#audit-fin-25) P2 · [AUDIT-FIN-27](AUDIT.md#audit-fin-27) P2
  - **Fichiers** : `src/lib/finance/savings.ts`, `src/lib/agenda.ts`, `src/lib/yearReview.ts`, `src/components/Dashboard.tsx`, `src/lib/homeChart.ts`, `src/lib/motivation.ts`, `src/app/useAccountActions.ts`, `src/components/AssistantPilot.tsx`, `src/components/motivation/GoodMonthsCard.tsx`, `src/components/pilot/usePayReceivedForm.ts`, `src/lib/askSnapshot.ts`, `src/lib/commands/accounts.ts`, `src/lib/commands/balances.ts`, `src/lib/curveStory.ts`, `src/lib/homeTodos.ts`, `src/lib/monthSummary.ts`, `src/lib/simulator.ts`, `worker/src/reminders.ts`, `src/lib/motivation.test.ts`, `src/lib/finance/savings.properties.test.ts`
  - **Critères d'acceptation**
    - Supprimer un compte vidé par virement ne crée aucune épargne.
    - « Repartir de zéro » est respecté par toutes les projections.
    - Les mois d'avant le premier versement n'entrent dans aucune moyenne.
    - Série, record et joker sont calculés sur tout l'historique : même résultat que « Votre année ».
    - Deux versements réguliers identiques se valident un pour un.
    - Le compte courant n'est jamais lu comme un retrait d'épargne.
  - **Tests attendus**
    - Un test par critère ; suivi commencé en cours d'année ; historique de 30 mois.

<a id="lot-1-9"></a>

- [x] **Lot 1.9 : Paie et trésorerie** (fait le 31 décembre 2026)
  - **But** : Les chiffres du jour de paie restent justes après une coche, une correction ou une seconde fiche.
  - **Constats** (1 P1, 6 P2, 1 P3) : [AUDIT-FIN-18](AUDIT.md#audit-fin-18) P1 · [AUDIT-BUG-15](AUDIT.md#audit-bug-15) P2 · [AUDIT-BUG-27](AUDIT.md#audit-bug-27) P2 · [AUDIT-FIN-24](AUDIT.md#audit-fin-24) P2 · [AUDIT-FIN-26](AUDIT.md#audit-fin-26) P2 · [AUDIT-FIN-29](AUDIT.md#audit-fin-29) P2 · [AUDIT-FIN-31](AUDIT.md#audit-fin-31) P2 · [AUDIT-FIN-34](AUDIT.md#audit-fin-34) P3
  - **Fichiers** : `src/components/PayChecklist.tsx`, `src/components/Payslips.tsx`, `src/app/useAccountActions.ts`, `src/lib/commands/pay.ts`, `src/lib/lowPoint.ts`, `src/lib/payDistribution.ts`, `src/lib/simulator.ts`, `src/app/usePayRaise.ts`, `src/components/pilot/PayBar.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/pilot/usePayReceivedForm.ts`, `src/lib/askSnapshot.ts`, `src/lib/finance/availability.ts`, `src/lib/pilotView.ts`, `src/lib/planning.ts`, `src/lib/projection.ts`, `src/lib/trustedPage.ts`, `worker/src/reminders.ts`, `src/lib/lowPoint.test.ts`, `src/lib/payDistribution.test.ts`
  - **Critères d'acceptation**
    - Cocher un virement après avoir noté le solde ne remonte pas le plus bas annoncé.
    - Deux fiches du même mois s'additionnent dans la courbe, la hausse de salaire et le résumé.
    - Paie corrigée avec des frais remboursés : le reste avant la paie suit aux trois endroits.
    - Le simulateur ne paie jamais avec de l'argent bloqué.
    - Plan des mois à venir : la paie du mois déjà enregistrée ne compte pas un dépôt de plus.
    - Quand l'épargne est trop haute, la phrase le dit et propose le maximum.
    - Une ligne décochée puis recalculée prend le nouveau conseil.
  - **Tests attendus**
    - Un test par critère, avec les montants de l'audit.

<a id="lot-1-10"></a>

- [x] **Lot 1.10 : Dates, préavis et taux à venir** (fait le 31 décembre 2026)
  - **But** : Une date affichée est toujours atteignable, et un taux futur ne sert pas avant son jour.
  - **Constats** (2 P1, 8 P2, 2 P3) : [AUDIT-FIN-37](AUDIT.md#audit-fin-37) P3 · [AUDIT-FIN-38](AUDIT.md#audit-fin-38) P3 · [AUDIT-TIME-01](AUDIT.md#audit-time-01) P1 · [AUDIT-TIME-02](AUDIT.md#audit-time-02) P1 · [AUDIT-TIME-03](AUDIT.md#audit-time-03) P2 · [AUDIT-TIME-04](AUDIT.md#audit-time-04) P2 · [AUDIT-TIME-05](AUDIT.md#audit-time-05) P2 · [AUDIT-TIME-06](AUDIT.md#audit-time-06) P2 · [AUDIT-TIME-07](AUDIT.md#audit-time-07) P2 · [AUDIT-TIME-08](AUDIT.md#audit-time-08) P2 · [AUDIT-TIME-09](AUDIT.md#audit-time-09) P2 · [AUDIT-TIME-10](AUDIT.md#audit-time-10) P2
  - **Fichiers** : `src/components/Subscriptions.tsx`, `src/lib/askSnapshot.ts`, `src/lib/calendarLinks.ts`, `src/lib/planning.ts`, `src/components/sync/ConflictDialog.tsx`, `src/lib/finance/interest.ts`, `src/app/ScreenRouter.tsx`, `src/components/agenda/CalendarSheet.tsx`, `src/components/Dashboard.tsx`, `src/components/payslips/usePayslipImport.ts`, `src/components/pilot/usePayReceivedForm.ts`, `src/components/RegulatedRatesEditor.tsx`, `src/components/Simulator.tsx`, `src/components/Yield.tsx`, `src/lib/calendarLinks.test.ts`, `src/lib/finance/placement.ts`, `src/lib/motivation.ts`, `src/lib/needMoney.ts`, `src/lib/payCalendar.ts`, `src/lib/simulator.ts`, `src/lib/planning.test.ts`, `src/lib/askSnapshot.test.ts`
  - **Critères d'acceptation**
    - « Résiliez avant le » n'est jamais trop tard, pour un prélèvement le 29, le 30 ou le 31, tous les mois de 2026 à 2028.
    - Préavis dépassé : l'écran dit « trop tard » et donne la date suivante, dans l'agenda aussi.
    - « Depuis le 1er janvier » ne repart pas à zéro après la paie de décembre.
    - Taux annoncé pour plus tard : affiché avec sa date, appliqué à partir de ce jour.
    - App ouverte trois jours : la date du jour suit partout.
    - Aucune date civile tirée d'une heure universelle ; règle de lint sur `toISOString().slice`.
  - **Tests attendus**
    - Balayage de toutes les fins de mois sur trois ans, année bissextile 2028 comprise.
    - Passages au 27 et au 31 décembre, à minuit et à 1 h, heure d'été et heure d'hiver.

<a id="lot-1-11"></a>

- [x] **Lot 1.11 : Contrôle du fichier de données** (fait le 31 décembre 2026)
  - **But** : Un fichier abîmé n'arrête ni l'app ni le serveur, et un écart ancien se voit.
  - **Constats** (1 P1, 2 P2) : [AUDIT-DATA-11](AUDIT.md#audit-data-11) P1 · [AUDIT-DATA-12](AUDIT.md#audit-data-12) P2 · [AUDIT-DATA-19](AUDIT.md#audit-data-19) P2
  - **Fichiers** : `src/lib/schema.ts`, `src/lib/fiscalWatch.ts`, `src/hooks/useFiscalWatch.ts`, `worker/src/handlers/cron.ts`, `src/App.tsx`, `src/lib/accountOps.ts`, `src/lib/finance/subscriptions.ts`, `src/lib/statementImport.ts`, `src/lib/audit/auditDocument.ts` (nouveau), `src/components/Settings.tsx`
  - **Critères d'acceptation**
    - Abonnement, charge, don, récurrent ou avis à la date ou à la fréquence illisible : écarté ou neutralisé par `migrate()`, sans boucle infinie, côté app et côté serveur.
    - `auditDocument` rend les écarts par famille ; zéro écart sur la démo et sur les fichiers d'exemple.
    - Paramètres › Mes données › « Vérifier mes données » : résultat en une phrase, détail par compte, correction proposée et annulable, jamais d'office.
    - La réponse de Gemini est contrôlée champ par champ avant d'être gardée.
  - **Tests attendus**
    - Un document abîmé par famille d'écart.
    - Tirages aléatoires de champs abîmés passés à `migrate()` puis à tous les calculs : aucune exception, moins d'une seconde.

<a id="lot-1-12"></a>

- [x] **Lot 1.12 : Restaurer sans jamais perdre** (31 décembre 2026)
  - **But** : Toute restauration met de côté ce qu'elle remplace, s'enregistre vraiment et s'annule.
  - **Constats** (4 P1, 5 P2) : [AUDIT-BUG-04](AUDIT.md#audit-bug-04) P1 · [AUDIT-DATA-07](AUDIT.md#audit-data-07) P1 · [AUDIT-DATA-08](AUDIT.md#audit-data-08) P1 · [AUDIT-DATA-09](AUDIT.md#audit-data-09) P1 · [AUDIT-ARCH-01](AUDIT.md#audit-arch-01) P2 · [AUDIT-BUG-26](AUDIT.md#audit-bug-26) P2 · [AUDIT-DATA-13](AUDIT.md#audit-data-13) P2 · [AUDIT-DATA-14](AUDIT.md#audit-data-14) P2 · [AUDIT-DATA-16](AUDIT.md#audit-data-16) P2
  - **Fichiers** : `src/components/SettingsPanels.tsx`, `src/hooks/portfolio/useDriveSync.ts`, `src/hooks/portfolio/useMissingFile.ts`, `src/hooks/portfolio/useSaveQueue.ts`, `src/hooks/portfolio/useDriveLoad.ts`, `src/hooks/portfolio/useSyncConflicts.ts`, `src/services/setAsideVersions.ts`, `MAINTENANCE.md`, `SECURITY.md`, `src/app/SyncBanners.tsx`, `src/app/SyncDialogs.tsx`, `src/app/useAuthSession.ts`, `src/components/sync/ConflictDialog.tsx`, `src/components/sync/MissingFileDialog.tsx`, `src/components/sync/SetAsideVersionsPanel.tsx`, `src/hooks/portfolio/localCopies.ts`, `src/hooks/portfolio/syncRefs.ts`, `src/hooks/portfolio/useRestoreActions.ts`, `src/hooks/usePortfolioData.ts`, `src/lib/syncErrors.ts`, `src/lib/sync/engine.ts` (nouveau), `src/hooks/usePortfolioData.test.tsx`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Un seul passage obligé pour remplacer le document : mise de côté, garde de session, annulation. Les hooks l'appellent, aucun ne le contourne.
    - « Restaurer cette sauvegarde » met de côté l'état affiché et compare avec Drive ; « Ignorer » garde la copie 30 jours.
    - Copie restaurée après un fichier illisible : enregistrée sur Drive, vérifiée après rechargement.
    - Un nouveau fichier vide ne remplace jamais une copie qui contient des comptes sans demander.
    - Session expirée : les versions mises de côté restent, ou le message dit qu'elles partent (voir l'arbitrage).
    - Panne de lecture des copies : message, « Réessayer », et bouton « Restaurer » conservé.
  - **Tests attendus**
    - Les 92 tests du moteur restent verts sans modification d'attente.
    - Un test par chemin de remplacement × (réseau coupé, session expirée, stockage plein).
    - Bout en bout avec faux Drive : fichier illisible, restauration, rechargement.

<a id="lot-1-13"></a>

- [x] **Lot 1.13 : Enregistrement sûr : délais, file et stockage plein** (31 décembre 2026)
  - **But** : Une saisie est enregistrée, protégée sur l'appareil, ou signalée. Jamais entre les deux.
  - **Constats** (2 P1, 8 P2) : [AUDIT-BUG-03](AUDIT.md#audit-bug-03) P1 · [AUDIT-DATA-10](AUDIT.md#audit-data-10) P1 · [AUDIT-BUG-09](AUDIT.md#audit-bug-09) P2 · [AUDIT-BUG-10](AUDIT.md#audit-bug-10) P2 · [AUDIT-BUG-11](AUDIT.md#audit-bug-11) P2 · [AUDIT-BUG-12](AUDIT.md#audit-bug-12) P2 · [AUDIT-DATA-15](AUDIT.md#audit-data-15) P2 · [AUDIT-DATA-21](AUDIT.md#audit-data-21) P2 · [AUDIT-UX-26](AUDIT.md#audit-ux-26) P2 · [AUDIT-UX-27](AUDIT.md#audit-ux-27) P2
  - **Fichiers** : `src/hooks/portfolio/useDriveSync.ts`, `src/hooks/portfolio/localCopies.ts`, `src/hooks/portfolio/driveLoad.ts`, `src/services/drive/dataFile.ts`, `src/App.tsx`, `src/app/SyncBanners.tsx`, `src/services/drive/session.ts`, `src/app/sync.test.tsx`, `src/app/SyncStatus.tsx`, `src/app/useBackgroundTasks.ts`, `src/app/usePayRaise.ts`, `src/components/AccountUpdate.tsx`, `src/hooks/portfolio/useMonthlySnapshots.ts`, `src/hooks/portfolio/saveQueue.ts`, `src/hooks/useSaveFeedback.ts`, `src/lib/monthlyPoints.ts`, `src/lib/storage.ts`, `src/lib/syncErrors.ts`, `src/services/backendService.ts`, `src/services/drive/picker.ts`, `src/services/setAsideVersions.ts`, `src/lib/idb.ts` (nouveau), `src/changelog.ts`
  - **Critères d'acceptation**
    - Drive qui se tait pendant sa réponse : échec classé « réseau » dans le délai, puis nouvel essai.
    - Fichier de 25 000 mouvements hors ligne : la saisie survit au rechargement.
    - Stockage plein : la copie hors ligne est sacrifiée d'abord ; si rien n'y fait, un message le dit.
    - Changement de mois sans saisie : aucun conflit affiché.
    - « Enregistré » n'apparaît que lorsque la dernière saisie est sur Drive, dès le premier enregistrement.
    - Le détail de la synchronisation dit vrai dans tous ses états.
    - Deux comptes Google sur le même appareil : la copie de l'un n'est jamais proposée à l'autre.
  - **Tests attendus**
    - Faux Drive qui coupe après les en-têtes, au milieu du corps et après l'écriture.
    - Migration des copies de `localStorage` vers IndexedDB, avec retour possible à la version précédente.

<a id="lot-1-14"></a>

- [x] **Lot 1.14 : Rappels et surveillance qui disent la vérité** (31 décembre 2026)
  - **But** : Une panne du serveur se voit le jour même ; un rappel arrive tant qu'il est utile.
  - **Constats** (1 P1, 6 P2) : [AUDIT-RES-02](AUDIT.md#audit-res-02) P1 · [AUDIT-ARCH-06](AUDIT.md#audit-arch-06) P2 · [AUDIT-BUG-13](AUDIT.md#audit-bug-13) P2 · [AUDIT-BUG-14](AUDIT.md#audit-bug-14) P2 · [AUDIT-RES-03](AUDIT.md#audit-res-03) P2 · [AUDIT-RES-04](AUDIT.md#audit-res-04) P2 · [AUDIT-RES-05](AUDIT.md#audit-res-05) P2
  - **Fichiers** : `worker/src/handlers/cron.ts`, `MAINTENANCE.md`, `public/push-sw.js`, `.github/workflows/monitor.yml`, `worker/src/handlers/snooze.ts`, `worker/src/siteCheck.ts`, `.env.production`, `README.md`, `src/services/pushSw.test.ts`, `worker/src/cronLog.ts`, `worker/src/google.ts`, `worker/src/handlers/session.ts`, `worker/src/handlers/status.ts`, `worker/src/reminders.ts`, `worker/src/webpush.ts`, `worker/test/worker.test.ts`, `worker/test/tokenAndReminders.test.ts`
  - **Critères d'acceptation**
    - Échec du jeton Google : la tournée est notée en échec et la surveillance ouvre une alerte.
    - Erreur 5xx ou 429 de Google : jamais « Reconnectez-vous ».
    - Durée de vie d'une notification égale à la période utile du rappel.
    - Report refusé ou perdu : le téléphone le dit ; l'adresse du serveur n'est plus écrite en dur.
    - `/status` répond en moins de 10 secondes même si le site est lent.
    - Surveillance muette depuis 36 heures : signalée. La documentation ne promet plus d'heure fixe.
  - **Tests attendus**
    - Un test par critère côté serveur, avec faux KV et horloge fixée.

**Fin de la phase 1** : tous les lots cochés, types, lint, tests, build et parcours de bout en bout verts, notes de relais à jour, bilan donné dans la discussion.

---

## Phase 2 : Architecture, typage, sécurité, performance et dépôt

**But** : Le code se lit, se vérifie et se livre comme celui d'une équipe.

<a id="lot-2-1"></a>

- [x] **Lot 2.1 : Rigueur du code : formateur, règles, options strictes**
  - **But** : Les règles de CLAUDE.md sont vérifiées par des outils, pas par la mémoire.
  - **Constats** (5 P2, 2 P3) : [AUDIT-ARCH-08](AUDIT.md#audit-arch-08) P2 · [AUDIT-REPO-01](AUDIT.md#audit-repo-01) P2 · [AUDIT-REPO-02](AUDIT.md#audit-repo-02) P2 · [AUDIT-REPO-03](AUDIT.md#audit-repo-03) P2 · [AUDIT-TYPE-01](AUDIT.md#audit-type-01) P2 · [AUDIT-REPO-04](AUDIT.md#audit-repo-04) P3 · [AUDIT-TYPE-03](AUDIT.md#audit-type-03) P3
  - **Fichiers** : `src/components/SettingsPanels.tsx`, `eslint.config.js`, `src/components/AccountUpdate.tsx`, `src/components/Yield.tsx`, `.gitignore`, `package.json`, `src/app/useBackgroundTasks.ts`, `src/components/AssistantPilot.tsx`, `src/components/Dashboard.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/Payslips.tsx`, `src/components/QuickAddModal.tsx`, `src/components/Simulator.tsx`, `src/components/Subscriptions.tsx`, `src/components/sync/SetAsideVersionsPanel.tsx`, `src/components/ui/index.ts`, `src/hooks/portfolio/localCopies.ts`, `src/hooks/portfolio/useDriveSync.ts`, `src/hooks/useCountUp.ts`, `src/hooks/useFiscalWatch.ts`, `src/lib/dates.ts`, `src/lib/fiscalWatch.test.ts`, `src/lib/motivation.ts`, `src/lib/payCalendar.ts`, `src/lib/planning.test.ts`, `src/lib/projection.test.ts`, `src/lib/projection.ts`, `src/lib/schema.test.ts`, `src/lib/taxReturn.ts`, `tsconfig.json`, `worker/src/deviceProof.ts`, `.prettierrc.json` (nouveau), `.git-blame-ignore-revs` (nouveau), `src/test/factories.ts` (nouveau)
  - **Critères d'acceptation**
    - `npm run format:check` et `npm run format` ; reformatage en un seul commit, noté dans `.git-blame-ignore-revs`.
    - Contrôle avant commit sur les seuls fichiers modifiés : format et lint.
    - `noImplicitReturns` et `noUncheckedIndexedAccess` actifs hors tests : 0 erreur, sans `!` ajouté pour contourner.
    - `any` interdit dans les tests aussi ; fabriques typées.
    - Chaque dérogation ESLint a sa raison ; chaque erreur ignorée passe par `ignore(raison)`.
    - `.claude/commands/` versionné, le reste de `.claude/` toujours ignoré.
    - Aucun export mort (contrôle informatif dans la CI).
  - **Tests attendus**
    - Série complète inchangée avant et après le reformatage.
    - Chaque règle ajoutée échoue sur un exemple fautif.

<a id="lot-2-2"></a>

- [ ] **Lot 2.2 : Livraison : protections, dépendances, version**
  - **But** : Une branche principale toujours publiable, et des alertes qui comptent.
  - **Constats** (2 P2, 1 P3) : [AUDIT-CI-01](AUDIT.md#audit-ci-01) P2 · [AUDIT-CI-02](AUDIT.md#audit-ci-02) P2 · [AUDIT-REPO-06](AUDIT.md#audit-repo-06) P3
  - **Fichiers** : `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `edge/package.json`, `package.json`, `public/sitemap.xml`, `scripts/check-bundle-size.mjs`, `vite.config.ts`, `worker/package.json`, `.github/dependabot.yml`, `MAINTENANCE.md`
  - **Critères d'acceptation**
    - Audit du code livré bloquant (`npm audit --omit=dev --audit-level=high`) ; audit des outils informatif.
    - Mises à jour proposées par Dependabot traitées ; plus aucune ouverte depuis plus d'un mois.
    - `allowScripts` accordé aux versions installées.
    - Règle de version écrite (voir l'arbitrage) et contrôlée par un test.
    - Solution durable du certificat étudiée et tranchée avant fin février 2027 (voir l'arbitrage).
  - **Tests attendus**
    - Série complète après chaque montée de version ; build comparé en taille.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - GitHub → Settings → Rules : exiger les deux travaux de bout en bout, protéger les tags `v*`.
  - **Avancement** (31 décembre 2026) : les quatre premiers critères sont remplis. Versions à jour (fichier principal 320,05 → 316,90 kB, démarrage 752,13 → 746,99 kB). `@vitejs/plugin-react` 6.4, laissé de côté ce jour-là, est passé le 1er janvier 2027. Laissées de côté : les versions de moins d'une semaine, les versions majeures (ESLint 10, TypeScript 7 : calendrier de MAINTENANCE.md). La surveillance relit chaque matin les protections du dépôt. **Restent** : le réglage GitHub ci-dessus (AUDIT-CI-01), puis passer `A REGLER` en `ECHEC` dans `scripts/check-repo-rules.mjs` ; la décision sur le certificat, étude et recommandation dans MAINTENANCE.md § 8.

<a id="lot-2-3"></a>

- [x] **Lot 2.3 : Tests des écrans lourds et des chemins sans filet** (31 décembre 2026)
  - **But** : Écrire le filet avant de découper.
  - **Constats** (1 P2) : [AUDIT-TEST-03](AUDIT.md#audit-test-03) P2
  - **Fichiers** : `worker/src/handlers/auth.ts`, `src/app/ScreenRouter.tsx`, `src/app/useBackgroundTasks.ts`, `src/app/useLockFlow.ts`, `src/app/usePayRaise.ts`, `src/components/AccountUpdate.test.tsx`, `src/components/Agenda.tsx`, `src/components/Dashboard.tsx`, `src/components/SavingsSplitEditor.tsx`, `src/components/Simulator.tsx`, `src/hooks/portfolio/useMissingFile.ts`, `src/lib/commands/invariants.test.ts`, `src/services/drive/dataFile.ts`, `src/services/setAsideVersions.ts`, `src/components/Dashboard.test.tsx` (nouveau), `src/components/Simulator.test.tsx` (nouveau), `src/components/Agenda.test.tsx` (nouveau), `vitest.config.ts`
  - **Critères d'acceptation**
    - Accueil, « Et si », Agenda, répartition et colonnes de relevé ont un test de composant par état : attente, vide, erreur, nominal, extrêmes.
    - Tâches de fond, hausse de salaire, refus de connexion et contrôle après écriture sont couverts.
    - Ces fichiers rejoignent les groupes à seuil élevé ; aucun seuil baissé.
  - **Tests attendus**
    - Couverture des branches au-dessus de 84 % dans l'ensemble.

<a id="lot-2-4"></a>

- [x] **Lot 2.4 : Une seule source pour chaque règle, et l'argent en centimes** (31 décembre 2026)
  - **But** : Un arrondi, un plafond, un format de date, un accès au stockage : un seul endroit chacun.
  - **Constats** (4 P2, 1 P3) : [AUDIT-ARCH-02](AUDIT.md#audit-arch-02) P2 · [AUDIT-ARCH-04](AUDIT.md#audit-arch-04) P2 · [AUDIT-ARCH-05](AUDIT.md#audit-arch-05) P2 · [AUDIT-ARCH-07](AUDIT.md#audit-arch-07) P2 · [AUDIT-FIN-39](AUDIT.md#audit-fin-39) P3
  - **Fichiers** : `src/lib/motivation.ts`, `src/lib/planning.ts`, `src/components/AccountForm.tsx`, `src/components/SettingsPanels.tsx`, `src/lib/agenda.ts`, `src/lib/askSnapshot.ts`, `src/lib/finance/interest.ts`, `src/lib/finance/placement.ts`, `src/lib/finance/savings.ts`, `src/lib/homeAlerts.ts`, `src/lib/pilotView.ts`, `src/services/backendService.ts`, `src/services/localVault.ts`, `src/components/AccountMovementList.tsx`, `src/components/accounts/AccountDetails.tsx`, `src/components/AccountUpdate.tsx`, `src/components/agenda/CalendarSheet.tsx`, `src/components/motivation/text.ts`, `src/components/Payslips.tsx`, `src/components/Subscriptions.tsx`, `src/components/WhatsNew.tsx`, `src/components/year/YearClosingSheet.tsx`, `src/components/year/YearInReviewSheet.tsx`, `src/lib/accountOps.ts`, `src/lib/alerts.ts`, `src/lib/cloudBackupCrypto.ts`, `src/lib/commands/movements.ts`, `src/lib/commands/pay.ts`, `src/lib/commands/rates.ts`, `src/lib/commands/yearClosing.ts`, `src/lib/finance/payPlan.ts`, `src/lib/finance/subscriptions.ts`, `src/lib/fiscalClock.ts`, `src/lib/glossary.ts`, `src/lib/homeSeries.ts`, `src/lib/lep.ts`, `src/lib/money.ts`, `src/lib/monthSummary.ts`, `src/lib/payCalendar.ts`, `src/lib/payDistribution.ts`, `src/lib/salaryPower.ts`, `src/lib/statementFiles/common.ts`, `src/lib/statementImport.ts`, `src/lib/withholding.ts`, `src/lib/yearReview.ts`, `src/services/cloudBackup.ts`, `src/services/geminiService.ts`, `src/services/statementReader.ts`, `src/lib/cents.ts` (nouveau), `src/lib/keyStore.ts` (nouveau), `src/lib/format.ts`, `eslint.config.js`
  - **Critères d'acceptation**
    - Commandes et répartitions calculent en centimes entiers, avec un type distinct ; le fichier Drive garde ses euros à deux décimales.
    - Aucun arrondi écrit à la main hors de `cents.ts` et `money.ts` ; règle de lint.
    - Une seule fonction pour le plafond d'un compte, pour les comptes hors épargne et pour le libellé d'intérêts.
    - Quatre fonctions de date dans `format.ts` ; `toLocaleDateString` interdit ailleurs.
    - Un seul module pour les clés IndexedDB.
  - **Tests attendus**
    - Banc de propriétés rejoué : 0 écart avant et après.
    - Un million d'additions aléatoires, égales au centime.
    - Anciens fichiers d'exemple : instantané inchangé.

<a id="lot-2-5"></a>

- [x] **Lot 2.5 : Découpage des grands écrans** (31 décembre 2026)
  - **But** : Un écran met en page ; un modèle calcule ; une action agit.
  - **Constats** (1 P2) : [AUDIT-ARCH-03](AUDIT.md#audit-arch-03) P2
  - **Fichiers** : `src/components/pilot/usePayReceivedForm.ts`, `src/app/ScreenRouter.tsx`, `src/components/AssistantPilot.tsx`, `src/components/Dashboard.tsx`, `src/app/useAccountActions.ts`, `src/components/AccountForm.tsx`, `src/components/AppLockScreen.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/SettingsPanels.tsx`, `src/components/year/YearClosingSheet.tsx`, `src/components/Yield.tsx`, `src/hooks/usePortfolioData.ts`, `src/components/dashboard/useHomeModel.ts` (nouveau)
  - **Critères d'acceptation**
    - Aucun composant au-delà de 300 lignes ni de 20 propriétés parmi ceux cités.
    - Aucun calcul d'argent ni de date dans un fichier `.tsx` : le modèle est une fonction pure testée.
    - Ajouter une tâche à l'Accueil touche deux fichiers au plus.
    - Aucun changement visible : captures avant et après identiques.
  - **Tests attendus**
    - Tests du lot 2.3 verts sans modification d'attente.
    - Tests unitaires de chaque modèle extrait.

<a id="lot-2-6"></a>

- [x] **Lot 2.6 : Sécurité et vie privée** (31 décembre 2026)
  - **But** : SECURITY.md, les mentions légales et le code disent la même chose.
  - **Constats** (6 P2, 1 P3) : [AUDIT-SEC-02](AUDIT.md#audit-sec-02) P2 · [AUDIT-SEC-03](AUDIT.md#audit-sec-03) P2 · [AUDIT-SEC-04](AUDIT.md#audit-sec-04) P2 · [AUDIT-SEC-05](AUDIT.md#audit-sec-05) P2 · [AUDIT-SEC-06](AUDIT.md#audit-sec-06) P2 · [AUDIT-SEC-07](AUDIT.md#audit-sec-07) P2 · [AUDIT-RES-06](AUDIT.md#audit-res-06) P3
  - **Fichiers** : `src/components/payslips/usePayslipImport.ts`, `src/lib/cloudBackupCrypto.ts`, `src/services/backendService.ts`, `worker/src/handlers/backup.ts`, `CONTRIBUTING.md`, `edge/src/index.ts`, `edge/test/csp-header.test.ts`, `public/mentions-legales.html`, `README.md`, `ROADMAP.md`, `SECURITY.md`, `src/components/settings/AboutSection.tsx`, `src/components/TaxNoticePanel.tsx`, `src/components/year/YearClosingSheet.tsx`, `src/services/cloudBackup.ts`, `src/services/drive/picker.ts`, `src/services/drive/session.ts`, `src/services/statementReader.ts`, `worker/src/handlers/push.ts`, `worker/src/security.ts`
  - **Critères d'acceptation**
    - Connexion ratée : la session précédente reste utilisable.
    - Toute route authentifiée qui écrit est plafonnée par compte, par construction.
    - Lecture bornée de tout corps reçu, sur les deux Workers et pour tout fichier choisi sur Drive.
    - Aucun montant réel dans les documents ; règle étendue aux messages de commit.
    - Mentions légales conformes au choix d'arbitrage.
  - **Tests attendus**
    - Parcours automatique de la table des routes.
    - Session liée puis échange refusé ; corps sans taille annoncée.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - GitHub → Settings → Emails : « Keep my email addresses private » et « Block command line pushes that expose my email ».

<a id="lot-2-7"></a>

- [x] **Lot 2.7 : Performance à gros volume** (1er janvier 2027)
  - **But** : Fluide à 2 500 mouvements, utilisable à 25 000.
  - **Constats** (3 P2) : [AUDIT-PERF-01](AUDIT.md#audit-perf-01) P2 · [AUDIT-PERF-02](AUDIT.md#audit-perf-02) P2 · [AUDIT-PERF-03](AUDIT.md#audit-perf-03) P2
  - **Fichiers** : `src/components/Dashboard.tsx`, `MAINTENANCE.md`, `src/app/useDerivedData.ts`, `src/components/Journal.tsx`, `src/hooks/portfolio/useSaveQueue.ts`, `src/hooks/useCountUp.ts`, `src/lib/homeSeries.ts`, `src/lib/schema.ts`, `worker/README.md`, `worker/src/google.ts`, `worker/src/handlers/cron.ts`, `worker/src/reminders.ts`, `src/lib/movementIndex.ts` (nouveau), `scripts/bench.mjs` (nouveau), `.github/workflows/ci.yml`
  - **Critères d'acceptation**
    - À 2 500 mouvements, processeur ralenti quatre fois : aucun blocage au-delà de 200 ms après un ajout.
    - À 25 000 : ouverture en moins de 8 s, aucun blocage au-delà de 500 ms, recherche au-dessous de 100 ms par frappe.
    - Le grand chiffre s'anime sans redessiner l'Accueil.
    - Temps de calcul réel de la tâche quotidienne relevé chez Cloudflare et écrit, daté, dans MAINTENANCE.md.
    - Poids : fichier principal sous 300 Ko, démarrage sous 700 Ko.
  - **Tests attendus**
    - Budget de temps dans la CI, en rapport avec une mesure témoin pour ne pas dépendre de la machine.

<a id="lot-2-8"></a>

- [x] **Lot 2.8 : Documentation et présentation du dépôt** (1er janvier 2027)
  - **But** : Un développeur démarre en dix minutes ; un visiteur comprend en dix secondes.
  - **Constats** (2 P2, 1 P3) : [AUDIT-DOC-01](AUDIT.md#audit-doc-01) P2 · [AUDIT-DOC-02](AUDIT.md#audit-doc-02) P2 · [AUDIT-REPO-05](AUDIT.md#audit-repo-05) P3
  - **Fichiers** : `README.md`, `ROADMAP.md`, `CONTRIBUTING.md`, `MAINTENANCE.md`, `src/services/drive/session.ts`, `.env.example` (nouveau), `docs/HISTORIQUE.md` (nouveau), `package.json`
  - **Critères d'acceptation**
    - README de 200 lignes au plus : une phrase, trois captures, démarrage, schéma d'architecture, variables, scripts, liens.
    - `.env.example` complet, sans valeur secrète ; démarrage vérifié sur un clone neuf.
    - Une seule feuille de route ; idées refusées et historique dans `docs/HISTORIQUE.md`.
    - Aucun lien interne mort, contrôlé dans la CI.
  - **Tests attendus**
    - Contrôle des liens ; clone neuf, installation et démarrage en mode démo.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - GitHub → page du dépôt → roue dentée à côté de *About*. Description : « Pécule, une app d'épargne personnelle pour la France. Vos données restent dans un fichier, sur votre Google Drive. » Site : `https://pecule-app.com/presentation.html`. Sujets : `pwa`, `react`, `typescript`, `epargne`, `finance-personnelle`, `google-drive`, `cloudflare-workers`.
    - GitHub → *Settings* → *General* → *Social preview* : l'image `public/presentation/apercu.jpg`.

**Fin de la phase 2** : tous les lots cochés, types, lint, tests, build et parcours de bout en bout verts, notes de relais à jour, bilan donné dans la discussion.

---

## Phase 3 : Direction artistique, design system et cinq états

**But** : Appliquer le Plan Directeur de l'audit (partie 7) : un chiffre par écran, le blanc sépare, une phrase au plus.

<a id="lot-3-1"></a>

- [x] **Lot 3.1 : Couleurs : un rôle, un sens** (1er janvier 2027)
  - **But** : L'or ne parle que des parents ; l'action et la sélection se voient.
  - **Constats** (2 P2) : [AUDIT-UI-01](AUDIT.md#audit-ui-01) P2 · [AUDIT-UI-02](AUDIT.md#audit-ui-02) P2
  - **Fichiers** : `src/theme/m3.css`, `src/components/AssistantPilot.tsx`, `src/components/pilot/PayBar.tsx`, `src/components/Payslips.tsx`, `src/components/update/AccountUpdateRow.tsx`, `src/components/accounts/AccountDetails.tsx`, `src/components/AccountsView.tsx`, `src/components/Button.tsx`, `src/components/capture/CaptureReader.tsx`, `src/components/dashboard/SavingsCard.tsx`, `src/components/ErrorBoundary.tsx`, `src/components/FiscalWatchCard.tsx`, `src/components/motivation/GoodMonthsCard.tsx`, `src/components/motivation/PayReviewCard.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/ParentalShare.tsx`, `src/components/PayChecklist.tsx`, `src/components/pilot/BookletFill.tsx`, `src/components/pilot/BudgetWaterfall.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/QuickAddFab.tsx`, `src/components/QuickAddModal.tsx`, `src/components/RestitutionPanel.tsx`, `src/components/SeasonMark.tsx`, `src/components/SplitProjectionCard.tsx`, `src/components/TaxReturnHelper.tsx`, `src/components/ui/SegmentedButton.tsx`, `src/components/Wishes.tsx`, `src/components/year/YearInReviewCard.tsx`, `scripts/m3-theme.mjs`, `src/components/paletteGuard.test.ts`, `src/lib/themeTokens.test.ts`
  - **Critères d'acceptation**
    - Rôles `attention` et `projets` produits par le générateur, dans les deux thèmes et les deux contrastes.
    - Texte des boutons secondaires, du bouton flottant et des options choisies à 7 au moins.
    - Aucun usage de `tertiary` ou `parents` hors de l'argent des parents ; garde de code.
    - Virement fixe et retrait voulu en encre neutre ; rouge réservé à une perte ou une erreur.
    - Barre de paie lisible en sombre : parts voisines séparées par un filet ou un motif.
  - **Tests attendus**
    - Contrastes de toutes les paires de rôles calculés dans un test unitaire.
    - `e2e/contrast.spec.ts` sur tous les écrans, clair et sombre.

<a id="lot-3-2"></a>

- [x] **Lot 3.2 : Kit complété et appliqué partout** · commits `76643ae` (1/2) et `1d29b90` (2/2) · 1er janvier 2027
  - **But** : Le même élément a la même forme sur tous les écrans.
  - **Constats** (5 P2, 2 P3) : [AUDIT-UI-03](AUDIT.md#audit-ui-03) P2 · [AUDIT-UI-04](AUDIT.md#audit-ui-04) P2 · [AUDIT-UI-05](AUDIT.md#audit-ui-05) P2 · [AUDIT-UI-15](AUDIT.md#audit-ui-15) P2 · [AUDIT-UI-19](AUDIT.md#audit-ui-19) P2 · [AUDIT-UI-20](AUDIT.md#audit-ui-20) P3 · [AUDIT-UI-26](AUDIT.md#audit-ui-26) P3
  - **Fichiers** : `src/components/year/YearInReviewCard.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/agenda/CalendarSheet.tsx`, `src/components/Button.tsx`, `src/components/capture/CaptureReader.tsx`, `src/components/Dashboard.tsx`, `src/components/motivation/MilestonesSheet.tsx`, `src/components/motivation/PayReviewCard.tsx`, `src/components/TaxReturnHelper.tsx`, `src/components/Toast.tsx`, `src/components/accounts/AccountDetails.tsx`, `src/components/AccountsView.tsx`, `src/components/advances/AdvanceSheet.tsx`, `src/components/Agenda.tsx`, `src/components/AppLockScreen.tsx`, `src/components/ask/AskPecule.tsx`, `src/components/AssistantPilot.tsx`, `src/components/BottomNav.tsx`, `src/components/dashboard/HomeCards.tsx`, `src/components/dashboard/HomeMore.tsx`, `src/components/FiscalCalendar.tsx`, `src/components/glossary/GlossarySheet.tsx`, `src/components/motivation/GoodMonthsCard.tsx`, `src/components/MovedNotice.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/PayChecklist.tsx`, `src/components/Payslips.tsx`, `src/components/pilot/Disclosure.tsx`, `src/components/QuickAddModal.tsx`, `src/components/rates/RateChangesSheet.tsx`, `src/components/RestitutionPanel.tsx`, `src/components/settings/SettingsCard.tsx`, `src/components/settings/TrustedPageSheet.tsx`, `src/components/Simulator.tsx`, `src/components/SoloWelcome.tsx`, `src/components/StatementImport.tsx`, `src/components/Subscriptions.tsx`, `src/components/ui/Card.tsx`, `src/components/WhatsNew.tsx`, `src/components/wishes/WishCategoriesSheet.tsx`, `src/components/wishes/WishSheet.tsx`, `src/components/year/YearClosingSheet.tsx`, `src/components/year/YearInReviewSheet.tsx`, `src/components/year/YearShareSheet.tsx`, `src/components/year/YearStory.tsx`, `src/components/Yield.tsx`, `src/index.css`, `src/components/ui/HeroCard.tsx` (nouveau), `src/components/ui/Section.tsx` (nouveau), `src/components/ui/SheetHeader.tsx` (nouveau), `src/components/ui/AmountField.tsx` (nouveau), `src/components/ui/Badge.tsx` (nouveau), `src/components/ui/StateView.tsx` (nouveau)
  - **Critères d'acceptation**
    - `Button` : 48 px au téléphone sans aucune surcharge ; les 89 corrections ont disparu.
    - Toutes les feuilles utilisent `SheetHeader` : un titre de 22 px, une place pour la croix.
    - Au plus une `HeroCard` par écran ; aucune carte bordée autour d'une simple liste.
    - Espacements et rayons dans l'échelle ; tailles arbitraires interdites par le lint.
    - Icône de titre retirée là où elle n'aide pas à reconnaître une ligne.
  - **Tests attendus**
    - Test par composant du kit, clavier et lecteur d'écran compris.
    - Captures de référence des écrans principaux.

<a id="lot-3-3"></a>

- [x] **Lot 3.3 : Montants, signes et typographie** · commit `3cdde58` · 1er janvier 2027
  - **But** : Le même argent s'écrit partout de la même façon.
  - **Constats** (6 P2) : [AUDIT-UI-06](AUDIT.md#audit-ui-06) P2 · [AUDIT-UI-07](AUDIT.md#audit-ui-07) P2 · [AUDIT-UI-08](AUDIT.md#audit-ui-08) P2 · [AUDIT-UI-09](AUDIT.md#audit-ui-09) P2 · [AUDIT-UI-10](AUDIT.md#audit-ui-10) P2 · [AUDIT-UI-11](AUDIT.md#audit-ui-11) P2
  - **Fichiers** : `src/lib/format.ts`, `src/components/AccountTotal.tsx`, `src/components/dashboard/SavingsCard.tsx`, `src/components/Donations.tsx`, `src/components/ui/DeltaBadge.tsx`, `src/components/Yield.tsx`, `src/lib/alerts.ts`, `src/lib/homeTodos.ts`, `src/components/AccountsView.tsx`, `src/components/AssistantPilot.tsx`, `src/components/dashboard/AvailabilityBar.tsx`, `src/components/dashboard/HomeMore.tsx`, `src/components/motivation/GoodMonthsCard.tsx`, `src/components/motivation/MilestonesSheet.tsx`, `src/components/NumberInput.tsx`, `src/components/ParentalShare.tsx`, `src/components/RestitutionPanel.tsx`, `src/components/update/AccountUpdateRow.tsx`, `src/lib/agenda.ts`, `src/lib/chartData.ts`, `src/lib/yearReview.ts`, `src/lib/format.test.ts`, `src/components/ui/MoneyText.tsx`
  - **Critères d'acceptation**
    - Une règle écrite dans `format.ts` : euro rond pour une synthèse, centimes pour un solde de banque ou une saisie, jamais les deux dans une colonne.
    - Aucun « -0 € », « +0 € » ni « hausse de 0 € » ; un seul signe moins.
    - Des parts affichées totalisent 100 %.
    - Aucun signe ni unité seul en début de ligne à 320, 360 et 412 px.
    - Un jalon à 99,8 % n'affiche pas 100 %.
    - « le Linxea Spirit » : l'article est juste pour tous les noms de la liste d'essai.
  - **Tests attendus**
    - Table de cas : ±0,004, ±0,40, ±0,99, 0, 1 234 567,89, −1 234 567,89.
    - Concordance : même compte, même date, même texte sur tous les écrans.

<a id="lot-3-4"></a>

- [x] **Lot 3.4 : Graphiques qui apprennent quelque chose**
  - **But** : On lit la réponse avant l'axe.
  - **Constats** (2 P2, 1 P3) : [AUDIT-UI-12](AUDIT.md#audit-ui-12) P2 · [AUDIT-UI-13](AUDIT.md#audit-ui-13) P2 · [AUDIT-FIN-36](AUDIT.md#audit-fin-36) P3
  - **Fichiers** : `src/components/dashboard/SavingsCard.tsx`, `src/components/History.tsx`, `e2e/display.spec.ts`, `src/index.css`, `src/components/charts/ChartParts.tsx`
  - **Critères d'acceptation**
    - Barres du taux d'épargne : zéro visible, retraits sous zéro, ligne d'objectif, étiquette sur la dernière barre.
    - Une seule zone à toucher, sans recouvrement, à 12 barres et 320 px de large.
    - Évolution : courbes étiquetées à leur extrémité, 12 mois puis « voir plus », votre part en tête.
    - Phrase de lecture et tableau conservés partout.
  - **Tests attendus**
    - Tests de géométrie : aucun recouvrement ; valeurs négatives ; un seul point ; série vide.

<a id="lot-3-5"></a>

- [x] **Lot 3.5 : Accueil recomposé** · 1er janvier 2027
  - **But** : Ouvrir, comprendre, agir en dix secondes.
  - **Constats** (3 P2, 1 P3) : [AUDIT-UI-14](AUDIT.md#audit-ui-14) P2 · [AUDIT-UX-01](AUDIT.md#audit-ux-01) P2 · [AUDIT-UX-11](AUDIT.md#audit-ux-11) P2 · [AUDIT-UI-17](AUDIT.md#audit-ui-17) P3
  - **Fichiers** : `src/components/Dashboard.tsx`, `src/components/dashboard/HomeCards.tsx`, `src/components/dashboard/SavingsCard.tsx`, `src/app/AppShell.tsx`, `src/components/AssistantPilot.tsx`, `src/components/BottomNav.tsx`, `src/components/dashboard/MonthRoutineCard.tsx`, `src/components/History.tsx`, `src/components/ParentalShare.tsx`, `src/components/Payslips.tsx`, `src/components/pilot/BookletFill.tsx`, `src/components/QuickAddFab.tsx`, `src/components/Settings.tsx`, `src/components/Subscriptions.tsx`, `src/components/TodoList.tsx`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Mode démo, 412 × 915, jour de paie compris : 2,2 écrans au plus, 280 mots au plus, 14 boutons au plus.
    - La paie attendue est annoncée une seule fois.
    - Aucun chiffre ni action sous le bouton flottant à l'ouverture.
    - Moins de 96 px vides sous le dernier élément de chaque écran.
    - Dernière entrée du menu : le nom de l'écran ouvert.
    - Aucun libellé coupé sans moyen de le lire.
  - **Tests attendus**
    - Mesure automatique (hauteur, mots, boutons) dans un parcours, à trois dates : jour de paie, milieu de mois, janvier.
    - Captures avant et après, clair et sombre.

<a id="lot-3-6"></a>

- [x] **Lot 3.6 : Des mots courts et constants** · 1er janvier 2027
  - **But** : Un seul mot par chose, une phrase au plus avant d'agir.
  - **Constats** (5 P2, 2 P3) : [AUDIT-UI-21](AUDIT.md#audit-ui-21) P2 · [AUDIT-UX-05](AUDIT.md#audit-ux-05) P2 · [AUDIT-UX-12](AUDIT.md#audit-ux-12) P2 · [AUDIT-UX-21](AUDIT.md#audit-ux-21) P2 · [AUDIT-UX-28](AUDIT.md#audit-ux-28) P2 · [AUDIT-UX-13](AUDIT.md#audit-ux-13) P3 · [AUDIT-UX-32](AUDIT.md#audit-ux-32) P3
  - **Fichiers** : `src/lib/glossary.ts`, `src/components/glossary/Term.tsx`, `src/components/FiscalWatchCard.tsx`, `src/components/AccountForm.tsx`, `src/components/FiscalCalendar.tsx`, `src/components/DashboardCharts.tsx`, `src/components/ParentalShare.tsx`, `src/components/pilot/BookletFill.tsx`, `src/components/StatementImport.tsx`, `src/components/Yield.tsx`, `src/app/useAccountActions.ts`, `src/components/AccountsView.tsx`, `src/components/Agenda.tsx`, `src/components/Dashboard.tsx`, `src/components/dashboard/HomeCards.tsx`, `src/components/dashboard/HomeMore.tsx`, `src/components/Donations.tsx`, `src/components/History.tsx`, `src/components/NotificationSettings.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/QuickAddModal.tsx`, `src/components/RecurringManager.tsx`, `src/components/Settings.tsx`, `src/components/SettingsPanels.tsx`, `src/components/Subscriptions.tsx`, `src/components/update/AccountUpdateRow.tsx`, `src/lib/agenda.ts`, `src/lib/format.ts`, `docs/LEXIQUE.md` (nouveau), `src/lib/accountTypes.ts`
  - **Critères d'acceptation**
    - Lexique écrit : votre part, capital de vos parents, disponible, retirable avec impôt, bloqué. Appliqué partout.
    - Rendement et « Et si » sous 300 mots visibles ; aucune aide de plus de deux lignes sans repli.
    - Aucun mot technique affiché : ni neurone, ni nom de modèle, ni code de mois.
    - « Bloqué » réservé à ce qui ne peut pas sortir.
    - La légende des mots couvre aussi ceux de l'app (synchronisation, copie de secours, OFX…) : au toucher, au survol et au clavier.
  - **Tests attendus**
    - Garde de code sur les mots abandonnés.
    - Comptage de mots dans le parcours du lot 3.5, étendu aux écrans cités.

<a id="lot-3-7"></a>

- [x] **Lot 3.7 : Accessibilité au toucher, au clavier et à la voix**
  - **But** : Tout s'atteint d'un pouce, au clavier et avec TalkBack.
  - **Constats** (5 P2) : [AUDIT-A11Y-01](AUDIT.md#audit-a11y-01) P2 · [AUDIT-A11Y-02](AUDIT.md#audit-a11y-02) P2 · [AUDIT-A11Y-03](AUDIT.md#audit-a11y-03) P2 · [AUDIT-A11Y-04](AUDIT.md#audit-a11y-04) P2 · [AUDIT-A11Y-05](AUDIT.md#audit-a11y-05) P2
  - **Fichiers** : `src/components/SavingsSplitEditor.tsx`, `src/app/PullToSync.tsx`, `src/components/AppLockScreen.tsx`, `src/index.css`, `src/App.tsx`, `src/components/BootSkeleton.tsx`, `src/components/capture/CaptureReader.tsx`, `src/components/FiscalWatchCard.tsx`, `src/components/Modal.tsx`, `src/components/NotificationSettings.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/rates/RateChangesSheet.tsx`, `src/components/TodoList.tsx`, `src/components/ui/PageHeader.tsx`, `src/components/ui/StatTile.tsx`, `src/components/update/AccountUpdateRow.tsx`, `src/components/wishes/WishCategoriesSheet.tsx`, `src/components/year/YearShareSheet.tsx`, `src/components/Yield.tsx`, `src/hooks/portfolio/useDriveSync.ts`, `src/components/ui/CheckboxRow.tsx` (nouveau), `e2e/accessibility.spec.ts`
  - **Critères d'acceptation**
    - Liens, cases et champs : zone de 48 px ou ligne entière sensible.
    - À l'ouverture d'une feuille, le focus est sur son titre ; à la fermeture, il revient.
    - Après « Plus tard » ou une suppression, le focus va à l'élément voisin et l'action est annoncée.
    - Le geste de synchronisation annonce le vrai résultat.
    - Texte à 200 % : titres compris, sans débordement.
  - **Tests attendus**
    - axe sur tous les écrans et feuilles ; mesure des zones à toucher sur les liens et les champs.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - Essai de cinq minutes avec TalkBack sur le téléphone, liste fournie.

<a id="lot-3-8"></a>

- [x] **Lot 3.8 : Les cinq états partout**
  - **But** : Attente, vide, erreur, nominal et extrêmes sont dessinés, pas subis.
  - **Constats** (5 P2, 1 P3) : [AUDIT-UI-23](AUDIT.md#audit-ui-23) P2 · [AUDIT-UI-24](AUDIT.md#audit-ui-24) P2 · [AUDIT-UX-17](AUDIT.md#audit-ux-17) P2 · [AUDIT-UX-24](AUDIT.md#audit-ux-24) P2 · [AUDIT-UX-25](AUDIT.md#audit-ux-25) P2 · [AUDIT-UX-31](AUDIT.md#audit-ux-31) P3
  - **Fichiers** : `src/components/Settings.tsx`, `src/components/SplitProjectionCard.tsx`, `src/components/AccountUpdate.tsx`, `index.html`, `src/app/ScreenRouter.tsx`, `src/app/screens.tsx`, `src/components/AccountsView.tsx`, `src/components/BootSkeleton.tsx`, `src/components/BottomNav.tsx`, `src/components/settings/ServerSessionsList.tsx`, `src/components/sync/MissingFileDialog.tsx`, `src/hooks/portfolio/useMissingFile.ts`, `src/hooks/useSaveFeedback.ts`, `src/components/ui/StateView.tsx` (créé en 3.2)
  - **Critères d'acceptation**
    - Trois gabarits d'attente à la forme des vrais écrans ; décalage de mise en page nul.
    - Chaque liste a un vide utile, une erreur avec « Réessayer » et un test pour chaque état.
    - « Chercher à nouveau » répond toujours.
    - Paramètres : « Enregistré » seulement après l'écriture.
    - Un nom de 150 caractères et un montant à sept chiffres tiennent sur 320 px.
  - **Tests attendus**
    - Matrice écrans × cinq états dans un parcours, avec captures.

<a id="lot-3-9"></a>

- [x] **Lot 3.9 : Ordinateur : correct, sans plus** · 1er janvier 2027
  - **But** : Une largeur de lecture et deux colonnes là où elles servent.
  - **Constats** (1 P3) : [AUDIT-UI-16](AUDIT.md#audit-ui-16) P3
  - **Fichiers** : `src/app/AppShell.tsx`, `src/components/Dashboard.tsx`, `src/components/AskNavButton.tsx`
  - **Critères d'acceptation**
    - Écrans de texte et de saisie : 720 px au plus.
    - Accueil et Rendement sur deux colonnes dès 1 200 px.
    - « Demander à Pécule » ne ressemble plus à un écran sélectionné.
  - **Tests attendus**
    - Parcours `@ordinateur` et captures à 1 440 px.

**Fin de la phase 3** : tous les lots cochés, types, lint, tests, build et parcours de bout en bout verts, notes de relais à jour, bilan donné dans la discussion.

---

## Phase 4 : Finitions fonctionnelles et évolutions retenues

**But** : Supprimer les frictions restantes et ajouter les quelques évolutions qui comptent.

<a id="lot-4-1"></a>

- [x] **Lot 4.1 : Rien ne se perd sans prévenir**
  - **But** : Quitter une saisie commencée se confirme ou s'annule.
  - **Constats** (5 P2) : [AUDIT-UX-02](AUDIT.md#audit-ux-02) P2 · [AUDIT-UX-04](AUDIT.md#audit-ux-04) P2 · [AUDIT-UX-14](AUDIT.md#audit-ux-14) P2 · [AUDIT-UX-15](AUDIT.md#audit-ux-15) P2 · [AUDIT-UX-16](AUDIT.md#audit-ux-16) P2
  - **Fichiers** : `src/components/settings/SalarySections.tsx`, `src/components/StatementImport.tsx`, `src/components/Modal.tsx`, `src/components/payslips/PayslipImportParts.tsx`, `src/components/advances/AdvanceSheet.tsx`, `src/components/AssistantPilot.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/payslips/usePayslipImport.ts`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/pilot/usePayReceivedForm.ts`, `src/components/SavingsSplitEditor.tsx`, `src/components/SettingsPanels.tsx`, `src/components/share/ShareTargetHost.tsx`, `src/components/TaxNoticePanel.tsx`, `src/components/Modal.back.test.tsx`
  - **Critères d'acceptation**
    - Toute feuille avec une saisie commencée : fermeture confirmée ou annulable, par la croix, Échap et le geste Retour.
    - Geste Retour dans une feuille à étapes : étape précédente (voir l'arbitrage).
    - Barème, répartition personnalisée et appareil notifié : action nommée, « Annuler » ou confirmation.
    - Une lecture payée en quota n'est jamais perdue par un geste involontaire.
  - **Tests attendus**
    - Une matrice feuilles × moyens de fermer.

<a id="lot-4-2"></a>

- [x] **Lot 4.2 : Mouvements : densité, recherche et filtres**
  - **But** : Trouver et comprendre un mouvement en deux gestes.
  - **Constats** (4 P2, 2 P3) : [AUDIT-UI-18](AUDIT.md#audit-ui-18) P2 · [AUDIT-UX-08](AUDIT.md#audit-ux-08) P2 · [AUDIT-UX-09](AUDIT.md#audit-ux-09) P2 · [AUDIT-UX-10](AUDIT.md#audit-ux-10) P2 · [AUDIT-FIN-35](AUDIT.md#audit-fin-35) P3 · [AUDIT-FIN-40](AUDIT.md#audit-fin-40) P3
  - **Fichiers** : `src/components/search/SearchSheet.tsx`, `src/components/Journal.tsx`, `src/app/useAccountActions.ts`, `src/components/Donations.tsx`, `src/components/MovementSearch.tsx`
  - **Critères d'acceptation**
    - Dix lignes au moins par écran à 412 × 915.
    - Un seul champ de recherche, combiné aux filtres de compte, de type et de période.
    - Toucher un résultat ouvre le mouvement, mis en évidence dans sa liste.
    - Les actions d'une ligne sont dans son détail ; « Pas de l'épargne » s'annonce et s'annule.
    - Un nom long ne cache jamais un montant.
    - Un mouvement qui parle d'intérêts est de l'épargne ou des intérêts, selon votre réponse, jamais les deux.
  - **Tests attendus**
    - Recherche avec accents, montant, date et compte ; 25 000 mouvements.

<a id="lot-4-3"></a>

- [x] **Lot 4.3 : Pilotage et abonnements**
  - **But** : Chaque réglage montre sa valeur, chaque bouton son effet.
  - **Constats** (3 P2) : [AUDIT-UX-06](AUDIT.md#audit-ux-06) P2 · [AUDIT-UX-07](AUDIT.md#audit-ux-07) P2 · [AUDIT-UX-22](AUDIT.md#audit-ux-22) P2
  - **Fichiers** : `src/components/AssistantPilot.tsx`, `src/components/need/NeedMoneySheet.tsx`, `src/components/Subscriptions.tsx`, `src/components/pilot/Disclosure.tsx`, `src/components/PayChecklist.tsx`, `src/components/pilot/LowPointCard.tsx`, `src/components/pilot/PayReceivedSheet.tsx`, `src/components/RegulatedRatesEditor.tsx`, `src/components/ui/SheetFooter.tsx`
  - **Critères d'acceptation**
    - Réglage replié : sa valeur est visible au téléphone.
    - « Modifier » un abonnement ouvre le formulaire sous les yeux, focus compris.
    - Un bouton inactif dit pourquoi, partout, par le même composant.
  - **Tests attendus**
    - Tests de composant à 360 px de large.

<a id="lot-4-4"></a>

- [x] **Lot 4.4 : Demander à Pécule et Envies**
  - **But** : Une attente courte et une issue ; aucun prix inventé.
  - **Constats** (2 P2) : [AUDIT-UI-25](AUDIT.md#audit-ui-25) P2 · [AUDIT-UX-29](AUDIT.md#audit-ux-29) P2
  - **Fichiers** : `src/services/geminiService.ts`, `src/components/Wishes.tsx`, `src/components/ask/AskPecule.tsx`
  - **Critères d'acceptation**
    - Réponse ou message en 90 secondes au plus ; bouton « Arrêter » actif dès la première seconde.
    - Une catégorie sans prix n'affiche pas « 0 € ».
  - **Tests attendus**
    - Faux service lent, muet, puis en erreur ; arrêt au milieu d'une réponse.

<a id="lot-4-5"></a>

- [x] **Lot 4.5 : Verrou et Paramètres**
  - **But** : Un code qu'on ne peut pas mal taper, quatre familles de réglages.
  - **Constats** (2 P2) : [AUDIT-UX-19](AUDIT.md#audit-ux-19) P2 · [AUDIT-UX-20](AUDIT.md#audit-ux-20) P2
  - **Fichiers** : `src/components/settings/LockSection.tsx`, `src/components/AppLockScreen.tsx`, `src/components/Settings.tsx`
  - **Critères d'acceptation**
    - Code tapé deux fois, avec affichage possible, par le même clavier que l'écran de verrouillage.
    - Aucun message « non disponible » avant la réponse de l'appareil.
    - Paramètres rangés en quatre familles titrées.
  - **Tests attendus**
    - Deux codes différents, code affiché, biométrie absente ou lente.

<a id="lot-4-6"></a>

- [x] **Lot 4.6 : Évolutions retenues**
  - **But** : Corriger un mouvement, rapprocher un compte de sa banque, un parcours guidé, et quatre finitions.
  - **Constats** (7 P3) : [AUDIT-PROD-01](AUDIT.md#audit-prod-01) P3 · [AUDIT-PROD-02](AUDIT.md#audit-prod-02) P3 · [AUDIT-PROD-03](AUDIT.md#audit-prod-03) P3 · [AUDIT-PROD-04](AUDIT.md#audit-prod-04) P3 · [AUDIT-PROD-05](AUDIT.md#audit-prod-05) P3 · [AUDIT-PROD-06](AUDIT.md#audit-prod-06) P3 · [AUDIT-PROD-07](AUDIT.md#audit-prod-07) P3
  - **Fichiers** : `src/components/AccountsView.tsx`, `src/components/Simulator.tsx`, `src/app/useAccountActions.ts`, `src/components/Dashboard.tsx`, `src/components/Journal.tsx`, `src/components/Modal.tsx`, `src/components/settings/SalarySections.tsx`, `src/components/Toast.tsx`, `src/lib/agenda.ts`, `src/lib/commands/edits.ts`, `src/lib/commands/movements.ts`, `src/lib/commands/types.ts`, `src/lib/freshness.ts`, `src/lib/plannedWithdrawals.ts`, `src/lib/statementImport.ts`, `src/lib/tablist.ts`, `src/services/setAsideVersions.ts`, `src/lib/commands/editMovement.ts` (nouveau), `src/components/accounts/AccountDetails.tsx`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Montant, date et libellé d'un mouvement se corrigent ; virement lié et paie suivent ; annulation exacte.
    - Fiche d'un compte : « Expliqué au centime jusqu'au … » ou l'écart, avec trois réponses.
    - Total des comptes, scénarios gardés, plafond du LDDS, suppression directe avec « Annuler ».
    - Retraits prévus visibles dans l'agenda.
    - Parcours guidé en six étapes au plus, proposé une seule fois à la création du premier compte, toujours disponible dans les Paramètres ; il ne modifie aucune donnée.
    - Les évolutions écartées par l'arbitrage sont notées « non retenues », sans code.
  - **Tests attendus**
    - Banc de propriétés étendu à `editMovement`.
    - Rapprochement : écart nul, positif, négatif, part des parents.

**Fin de la phase 4** : tous les lots cochés, types, lint, tests, build et parcours de bout en bout verts, notes de relais à jour, bilan donné dans la discussion.

---

## Phase 5 : Stress-Test Chaos, contre-audit et recette v1.0

**But** : Essayer de casser l'app, avec des données fausses et énormes, avant de l'appeler v1.0.

<a id="lot-5-1"></a>

- [x] **Lot 5.1 : Générateur de données extrêmes, strictement isolé** (31 décembre 2026, en avance : utile dès le lot 2.7)
  - **But** : Un document de plus de huit ans et 25 000 mouvements, piégé, qui ne peut pas atteindre de vraies données.
  - **Constats revérifiés à grande échelle** : [AUDIT-TEST-01](AUDIT.md#audit-test-01) · [AUDIT-PERF-01](AUDIT.md#audit-perf-01)
  - **Fichiers** : `src/test/chaos/generate.ts` (nouveau), `src/test/chaos/generate.test.ts` (nouveau), `vitest.config.ts`, `.gitignore`
  - **Critères d'acceptation**
    - Graine fixe : même graine, même document, octet pour octet.
    - Au moins 25 000 mouvements du 1er janvier 2019 au 29 février 2028, sur dix types de compte, avec et sans part des parents.
    - Pièges présents et comptés : centimes impairs, virements croisés le même jour, remboursements, 29 février, 31 décembre et 1er janvier, changement d'heure, paie avancée, deux paies le même mois, périodes vides de plusieurs mois, montants de 0,01 € à 9 999 999,99 €, libellés de plus de 150 caractères avec accents, émojis, écriture de droite à gauche, guillemets, retours à la ligne et débuts de formule (`=`, `+`, `-`, `@`).
    - Isolation : en mémoire ou dans un dossier temporaire ignoré par Git ; le générateur refuse de démarrer si une adresse Google, Drive ou de production est configurée ; il n'est présent dans aucun fichier publié.
  - **Tests attendus**
    - Le générateur est lui-même testé : graine, volume, présence de chaque piège, refus hors isolement.

<a id="lot-5-2"></a>

- [x] **Lot 5.2 : Concordance au centime entre toutes les vues** (31 décembre 2026, en avance)
  - **But** : Un même chiffre, calculé par deux chemins, est le même partout.
  - **Constats revérifiés à grande échelle** : [AUDIT-FIN-16](AUDIT.md#audit-fin-16) · [AUDIT-FIN-23](AUDIT.md#audit-fin-23) · [AUDIT-FIN-25](AUDIT.md#audit-fin-25) · [AUDIT-TIME-02](AUDIT.md#audit-time-02) · [AUDIT-DATA-12](AUDIT.md#audit-data-12)
  - **Fichiers** : `src/test/chaos/concordance.test.ts` (nouveau)
  - **Critères d'acceptation**
    - Contrôle par un calcul indépendant, écrit à part, en centimes entiers, sans importer `src/lib/finance`.
    - Au centime : soldes, votre part, part des parents, épargne par mois, « Votre année », Évolution, Rendement, archive annuelle, export CSV et résumé donné à Gemini.
    - À 24 dates choisies, dont les 31 décembre, 1er janvier et 29 février.
    - Virements internes et remboursements comptés comme écrit dans CLAUDE.md § 4.
    - `auditDocument` : aucun écart.
  - **Tests attendus**
    - Dix graines dans la CI, mille en local avant la recette. Tout écart devient un constat et un test.

<a id="lot-5-3"></a>

- [x] **Lot 5.3 : Aller-retour des exports et des imports** (31 décembre 2026, en avance)
  - **But** : Exporter puis importer rend exactement le même document.
  - **Constats revérifiés à grande échelle** : [AUDIT-DATA-07](AUDIT.md#audit-data-07) · [AUDIT-DATA-08](AUDIT.md#audit-data-08) · [AUDIT-DATA-10](AUDIT.md#audit-data-10) · [AUDIT-DATA-11](AUDIT.md#audit-data-11) · [AUDIT-RES-06](AUDIT.md#audit-res-06)
  - **Fichiers** : `src/test/chaos/roundtrip.test.ts` (nouveau)
  - **Critères d'acceptation**
    - Export JSON puis import : document identique, champs inconnus compris.
    - Sauvegarde chiffrée, copie mensuelle et version mise de côté : même garantie.
    - CSV relu par un lecteur strict et par un tableur : aucune formule exécutée, accents et montants justes.
    - Import coupé, tronqué, trop gros, d'une version future ou d'un autre type : refusé sans rien changer.
    - Fichiers d'exemple de chaque époque : migrés, exportés, relus à l'identique.
  - **Tests attendus**
    - Coupure à dix positions tirées au hasard ; fichiers de 0 octet, 10 Mo et 10 Mo plus un octet.

<a id="lot-5-4"></a>

- [x] **Lot 5.4 : Mesure et correction de chaque lenteur**
  - **But** : Les budgets du lot 2.7 tiennent sur le document piégé.
  - **Constats revérifiés à grande échelle** : [AUDIT-PERF-01](AUDIT.md#audit-perf-01) · [AUDIT-PERF-02](AUDIT.md#audit-perf-02) · [AUDIT-PERF-03](AUDIT.md#audit-perf-03)
  - **Fichiers** : `scripts/bench.mjs` (créé en 2.7), `docs/AUDIT.md`
  - **Critères d'acceptation**
    - Les budgets du lot 2.7 sont tenus sur le document du lot 5.1, toutes les vues ouvertes une fois.
    - Mémoire stable après cent navigations.
    - Toute mesure au-delà du budget est corrigée dans ce lot, pas notée pour plus tard.
  - **Tests attendus**
    - Tableau avant et après, versé dans l'audit.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - Ouvrir la version d'essai sur le téléphone et y passer trois minutes, liste fournie.

<a id="lot-5-5"></a>

- [x] **Lot 5.5 : Contre-audit et clone neuf**
  - **But** : Relire l'app et le dépôt comme si on ne les connaissait pas.
  - **Constats revérifiés à grande échelle** : [AUDIT-REPO-01](AUDIT.md#audit-repo-01) · [AUDIT-DOC-01](AUDIT.md#audit-doc-01) · [AUDIT-DOC-02](AUDIT.md#audit-doc-02) · [AUDIT-SEC-01](AUDIT.md#audit-sec-01)
  - **Fichiers** : `docs/AUDIT.md`, `README.md`
  - **Critères d'acceptation**
    - Clone dans un dossier vide, en suivant seulement le README : installation, démo, tests et build réussis.
    - Aucun secret, aucune donnée réelle, aucun fichier orphelin ; dépendances à jour ou justifiées.
    - Relecture indépendante des six piliers, sans lire les conclusions d'abord. Tout nouveau P0, P1 ou P2 est corrigé avant la recette.
    - Chaque constat de l'audit est `[RÉSOLU]` ou explicitement écarté par un arbitrage.
  - **Tests attendus**
    - Installation rejouée dans la CI sur une machine neuve.

<a id="lot-5-6"></a>

- [x] **Lot 5.6 : Recette et rapport de clôture v1.0**
  - **But** : Une version nommée, publiée et vérifiée en ligne.
  - **Constats revérifiés à grande échelle** : [AUDIT-RES-01](AUDIT.md#audit-res-01) · [AUDIT-REPO-06](AUDIT.md#audit-repo-06)
  - **Fichiers** : `docs/RECETTE-V1.md` (nouveau), `package.json`, `src/changelog.ts`
  - **Critères d'acceptation**
    - Rapport : nouvelle note des six piliers avec preuves, mesures avant et après, constats fermés, limites connues et assumées.
    - Version 1.0.0 selon la règle du lot 2.2, étiquette et version GitHub.
    - Vérification en ligne après publication : ouverture, connexion, lecture, saisie, annulation, copie de secours, rappels.
    - Retour arrière essayé une fois avant la publication.
  - **Tests attendus**
    - Série complète, parcours de production et surveillance au vert le jour de la recette.
  - **Gestes du propriétaire** (dans le navigateur ou sur le téléphone, jamais par Claude)
    - Relire la recette, faire le parcours sur le téléphone, donner le feu vert.

**Fin de la phase 5** : tous les lots cochés, rapport de clôture publié, version en ligne vérifiée.

---

## Échéances datées, hors des lots

Elles arrivent à leur date, quelle que soit la phase en cours. La marche à suivre est dans `MAINTENANCE.md` § 4. **Chaque chiffre est vérifié sur une source officielle avant d'être codé.**

| Quand | Quoi | Où |
|---|---|---|
| Janvier 2027 | Barème de l'impôt 2027, transport (mesure temporaire), plafond des dons à 75 %, inflation 2026 | `src/constants.ts`, `TRANSPORT_TEMPORARY_LAST_YEAR` (`src/lib/finance/income.ts`), `ANNUAL_INFLATION` (`src/lib/salaryPower.ts`) |
| Janvier 2027 | Retirer l'ancienne adresse github.io et son bandeau | `LEGACY_APP_URL`, `MovedNotice` |
| 1er février 2027 | Taux du Livret A, du LDDS et du LEP | `LIVRET_A_OFFICIAL_RATES` (`src/lib/performance.ts`) |
| Février 2027 | Modèles Gemini encore proposés ; site servi par Cloudflare (ARB-10) : demander au propriétaire avant de commencer, puis le faire avant le 4 mars | `src/services/geminiModel.ts`, lot 2.2 |
| Fin mars 2027 | Prochain renouvellement du certificat | lot 1.0 |
| Avril 2027 | Calendrier de la déclaration de revenus | `TAX_RETURN_CALENDAR` (`src/lib/taxReturn.ts`) |
| 1er août 2027 | Seconde révision possible des taux | `LIVRET_A_OFFICIAL_RATES` |

---

## Tenir ce fichier à jour

À la fin de chaque lot, dans le même commit que le code :

1. cocher le lot `- [x]` et ajouter à sa première ligne `· commit \`abc1234\` · JJ mois AAAA` (le numéro du commit s'écrit au lot suivant, puisqu'un commit ne peut pas contenir le sien) ;
2. passer chaque constat du lot à `[RÉSOLU]` dans `AUDIT.md`, avec la date et le test qui le protège, dans sa fiche et dans la table finale ;
3. mettre à jour le tableau de bord, l'avancement et les notes de relais ;
4. ajouter à la suite de sa famille, dans `AUDIT.md`, tout défaut découvert en chemin, et le rattacher à un lot ;
5. noter dans « État » tout arbitrage confirmé ou changé, avec la date.
