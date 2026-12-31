---
description: Avancer sur la feuille de route v1.0, lot par lot, sans raccourci
argument-hint: "[lot, phase ou constat : 1.4, phase 2, AUDIT-FIN-07]"
---

Portée demandée : `$ARGUMENTS`

1. **Lis** `CLAUDE.md` en entier, puis le tableau de bord, les notes de relais et les arbitrages de `docs/ROADMAP.md`. Vérifie `git status` et `git log -5` : un travail commencé se termine d'abord. Signale en une phrase toute échéance proche.
2. **Choisis la portée.**
   - Portée vide : tous les lots `- [ ]` restants de la **phase active**, dans l'ordre.
   - Un lot (`1.4`) ou une phase (`phase 2`) : celui-ci ou celle-ci seulement. Si un lot précédent est nécessaire, dis-le et fais-le avant.
   - Un constat (`AUDIT-FIN-07`) : son lot, limité à ce constat ; ne coche le lot que si tous ses constats sont fermés.
   - Portée introuvable : montre les lots restants et demande.
3. **Lis les constats** de chaque lot dans `docs/AUDIT.md` (`grep -n "AUDIT-…"`, puis la fiche entière) avant de toucher au code.
4. **Pour chaque lot**, déroule les six étapes de `CLAUDE.md` § 6 : reconnaissance et base verte, spécification courte, implémentation complète avec les docs, tests de non-régression, vérifications réellement vertes et contre-lecture du diff, mise à jour de l'état et commit atomique `type(portée): … (lot N.N)`. Aucun raccourci, aucun test affaibli, aucun `TODO`. Ne passe au lot suivant que lorsque celui-ci est commité et vert.
5. **Mise en ligne** : selon l'arbitrage ARB-18 s'il est confirmé ; sinon, demande avant de pousser sur `main`. Les gestes du propriétaire ne se font jamais à sa place : donne les clics exacts.
6. **Bilan de fin**, factuel et court : lots terminés et commits, résultats de `typecheck`, `lint`, `test`, `build` et des parcours, décisions et arbitrages appliqués, ce qui n'a pas été vérifié, prochain lot prêt.
