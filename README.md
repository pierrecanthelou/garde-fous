# garde-fous

**Des contrôles qui savent dire non à un agent de code.**

Une consigne écrite en majuscules n'arrête pas un agent. Un script qui refuse, si. Ce dépôt rassemble quatre garde-fous pour [Claude Code](https://code.claude.com/docs/en/hooks), utilisables séparément.

| Garde-fou | Ce qu'il refuse |
|---|---|
| [`hooks/porte-commit.mjs`](hooks/porte-commit.mjs) | Un commit ou une fusion dont le code n'a pas été vérifié dans son état exact, qui contient un secret, ou qui touche une zone sensible sans relecture |
| [`scripts/cliquet-types.mjs`](scripts/cliquet-types.mjs) | Une erreur de type de plus que la veille, sans exiger zéro erreur dès le premier jour |
| [`worker/auth.mjs`](worker/auth.mjs) | Une requête sans clé autorisée vers un Worker Cloudflare, y compris quand le secret manque |
| [`agents/relecteur-adverse.md`](agents/relecteur-adverse.md) | Rien : il cherche ce que les scripts ne voient pas |

## Le principe

1. **Une règle importante devient un script.** Si elle reste une phrase, elle finira par être oubliée.
2. **Un contrôle doit avoir prouvé qu'il sait échouer.** Chaque refus a son test, avec un vrai dépôt git temporaire.
3. **L'humain valide le plan avant le code.** Après, il ne reste souvent qu'à dire oui. Voir [`exemples/CLAUDE.md`](exemples/CLAUDE.md).
4. **On peut contourner, mais en l'écrivant.** Un contournement sans raison est refusé, les autres sont consignés.

## Essayer

```bash
npm install
npm test
```

## Installer la porte de commit

1. Copie `src/`, `hooks/` et `scripts/` dans un dossier `outils/garde-fous/` de ton projet.
2. Copie `garde-fous.config.json` à la racine, puis indique tes dossiers de code (`codeDirs`), tes commandes de vérification (`checks`) et tes zones sensibles (`expensivePaths`).
3. Ajoute à `.claude/settings.json` le contenu de [`exemples/settings.json`](exemples/settings.json).
4. Ajoute `.claude/state/` et `.claude/reviews/` à `.gitignore`.
5. Lance `node outils/garde-fous/scripts/verifier.mjs` avant chaque commit. L'agent le fera de lui-même : la porte le lui demande.

## Limites

- La porte ne voit que les commandes lancées par Claude Code. Elle ne remplace ni une CI, ni la protection de branche.
- Elle lit le texte des commandes. Un commit caché dans un script lui échappe. C'est une garde contre l'oubli, pas contre la malveillance.
- La recherche de secrets reconnaît des formats connus. Un mot de passe ordinaire passe.
- Le cliquet compte les erreurs par fichier. Une erreur remplacée par une autre dans le même fichier passe.

## D'où ça vient

Ces garde-fous sont extraits et réécrits à partir d'un projet personnel privé, dont l'historique n'est pas repris ici. Développé avec Claude Code.
