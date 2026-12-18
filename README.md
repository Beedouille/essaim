# ESSAIM

Personne ne reste derrière.

Carte collaborative et coordination de groupe. Voir `CLAUDE.md` pour le contexte, `docs/` pour la spec et la feuille de route, `prototype/` pour la démo.

## Sur ton Mac

```sh
npm install
npm test      # tests du chiffrement, du protocole et du serveur
npm run dev   # lance le relais (port 8787) et l'appli : http://localhost:5173
```

Pour tester à plusieurs sur un même ordinateur : un onglet par personne, et **un pseudo différent par onglet**. Un même compte ne s'ouvre que dans un onglet à la fois.

Sur un téléphone, `http://<ip-du-mac>:5173` affiche l'appli, mais le GPS et l'installation demandent du HTTPS : pour un vrai test sur téléphones, passe par le serveur en ligne (`deploy/GUIDE-ORACLE.md`).

## En ligne

Voir `deploy/GUIDE-ORACLE.md`.

## Propriété intellectuelle

ESSAIM est un projet bénévole. ESSAIM est et sera toujours gratuit. Aucune donnée personnelle n'est stockée sur nos serveurs : le relais transmet des messages chiffrés qu'il ne peut pas lire. Seule exception, la liste des admins (identifiant et clé publique, jamais de mot de passe). Les événements publics sont lisibles par tous et effacés à leur fin. Nous soutenons pleinement la liberté d'expression et la communication libre. Nous sommes contre la censure et contre la collecte de données.

## Administrateurs et événements publics

1. Sur ton ordinateur : `npm run admin:cle` (ton identifiant et ton mot de passe ne quittent pas l'ordinateur).
2. Colle les deux lignes `ADMIN_ROOT_ID` et `ADMIN_ROOT_PK` dans `deploy/.env` sur le serveur, puis `docker compose up -d`.
3. Dans l'appli : Menu → Groupes & profil → Administration → connexion. Tu peux alors créer des événements publics et ajouter d'autres admins (un mot de passe leur est généré, affiché une seule fois).

## Licence

ESSAIM est un logiciel libre, publié sous licence [GNU AGPL v3](LICENSE). Tu peux l'utiliser, l'étudier, le modifier et le redistribuer ; si tu fais tourner une version modifiée sur un serveur, tu dois en publier le code source.
