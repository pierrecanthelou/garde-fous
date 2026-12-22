# Méthode de travail

Une demande, un plan validé, du code, un résultat validé.

1. **Lire** le code concerné avant de proposer. Si c'est déjà fait, le dire.
2. **Proposer, puis s'arrêter** :
   - ce que tu as compris, en une ligne ;
   - le plan, en cinq points au plus ;
   - cinq critères d'acceptation observables au plus ;
   - ce que tu as décidé seul, avec l'option écartée.
3. **Coder** après accord, sur une branche. Une correction commence par un test qui échoue. Cherche les autres endroits qui ont le même défaut.
4. **Vérifier** avec `node outils/garde-fous/scripts/verifier.mjs`. Sur une zone sensible, appelle `relecteur-adverse`.
5. **Montrer** le résultat : fichiers changés, chaque critère avec sa preuve, ce qui n'a pas été vérifié. Puis attendre.
6. **Committer** après accord.
