# Mettre ESSAIM en ligne sur un serveur Oracle Cloud gratuit

Ce guide part de zéro. À la fin, ESSAIM tourne à une adresse du type
`https://mon-essaim.duckdns.org`, et tes potes l'installent depuis leur navigateur.

Compte une heure la première fois. Tu tapes les commandes dans le Terminal de ton Mac
(appli « Terminal »), puis dans le serveur une fois connecté.

> Rappel : ESSAIM n'a pas encore eu d'audit de sécurité externe. Teste-le entre potes,
> pas dans une vraie manif, tant que cet audit n'est pas fait.

---

## 1. Ce qu'il te faut

- Un compte **Oracle Cloud** (offre « Always Free », gratuite à vie).
  Oracle demande une carte bancaire pour vérifier ton identité. Les ressources de ce
  guide restent dans l'offre gratuite : rien n'est débité.
- Un compte **DuckDNS** (gratuit) pour avoir une adresse web.
- Le dossier `essaim` sur ton Mac (celui de ce dépôt).

## 2. Créer une clé pour te connecter au serveur

Sur ton Mac, dans le Terminal :

```sh
ssh-keygen -t ed25519 -f ~/.ssh/essaim -N ""
cat ~/.ssh/essaim.pub
```

La deuxième commande affiche une ligne qui commence par `ssh-ed25519`. Garde-la sous la
main : c'est la partie publique de ta clé, tu vas la coller dans Oracle.

## 3. Créer la machine chez Oracle

1. Connecte-toi sur cloud.oracle.com.
2. Menu ☰ → **Compute** → **Instances** → **Create instance**.
3. Nom : `essaim`.
4. **Image** : clique « Edit » puis « Change image » → **Canonical Ubuntu 24.04**.
5. **Shape** : « Change shape » → **Ampere** → `VM.Standard.A1.Flex`, 1 OCPU et 6 Go de mémoire.
   Si Oracle répond qu'il n'y a plus de place, prends `VM.Standard.E2.1.Micro` (aussi gratuit).
6. **Add SSH keys** : choisis « Paste public keys » et colle la ligne `ssh-ed25519 …` de l'étape 2.
7. Clique **Create**. Attends que l'état passe à « Running ».
8. Note l'**adresse IP publique** affichée (par exemple `152.67.10.20`).

## 4. Ouvrir les portes du web (ports 80 et 443)

Dans la page de ton instance :

1. Clique sur le lien du **Subnet**, puis sur la **Security List** par défaut.
2. **Add Ingress Rules**, deux fois :
   - Source CIDR `0.0.0.0/0`, protocole TCP, port de destination `80`.
   - Source CIDR `0.0.0.0/0`, protocole TCP, port de destination `443`.

## 5. Obtenir ton adresse avec DuckDNS

1. Va sur duckdns.org et connecte-toi.
2. Choisis un nom, par exemple `mon-essaim`, puis clique **add domain**.
3. Dans le champ **current ip**, mets l'adresse IP publique de l'étape 3, puis clique **update ip**.

Ton adresse est maintenant `mon-essaim.duckdns.org`.

## 6. Te connecter au serveur

Sur ton Mac (remplace l'IP par la tienne) :

```sh
ssh -i ~/.ssh/essaim ubuntu@152.67.10.20
```

Réponds `yes` la première fois. Tu es maintenant « dans » le serveur : les commandes
suivantes s'y exécutent.

## 7. Préparer le serveur

Ouvre les ports dans le pare-feu d'Ubuntu (les images Oracle les bloquent par défaut) :

```sh
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo netfilter-persistent save
```

Installe Docker, avec le script officiel de Docker :

```sh
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker ubuntu
exit
```

`exit` te déconnecte. Reconnecte-toi (commande de l'étape 6) pour que le droit d'utiliser
Docker soit pris en compte.

## 8. Envoyer le code sur le serveur

Depuis **ton Mac** (ouvre un second onglet du Terminal, sans être connecté au serveur),
dans le dossier qui contient `essaim` :

```sh
cd ~/Downloads
rsync -az --exclude node_modules --exclude dist --exclude .git -e "ssh -i ~/.ssh/essaim" essaim/ ubuntu@152.67.10.20:essaim/
```

## 9. Lancer ESSAIM

Sur le **serveur** :

```sh
cd ~/essaim/deploy
cp .env.example .env
nano .env
```

Dans l'éditeur, remplace `mon-essaim.duckdns.org` par ton adresse. Enregistre avec
`Ctrl+O` puis `Entrée`, quitte avec `Ctrl+X`.

Puis :

```sh
docker compose up -d --build
```

La première fois, la construction prend 5 à 10 minutes. Ensuite, Caddy obtient tout seul
le certificat HTTPS (moins d'une minute).

## 10. Vérifier

- Sur ton téléphone, ouvre `https://mon-essaim.duckdns.org` : l'écran ESSAIM s'affiche.
- Sur le serveur, `curl -s https://mon-essaim.duckdns.org/health` répond `ok`.
- Sur le serveur, `docker compose ps` montre `server` et `caddy` en état « running ».

Pour l'installer comme une appli : dans le menu du navigateur, « Ajouter à l'écran
d'accueil » (Android : Chrome ; iPhone : Safari, bouton Partager).

## 11. Le test entre potes (fin de la phase 1)

1. Sur trois téléphones, ouvre l'adresse et crée un compte (pseudo + code à 4 chiffres).
2. Le premier crée un groupe et montre le QR d'invitation.
3. Les deux autres scannent le QR avec l'appareil photo et rejoignent.
4. Chacun active le GPS et partage sa position : vous vous voyez sur la carte.
5. Envoyez des messages et posez un signalement.
6. Créez un groupe de 2 h et attendez la fin, ou faites « Terminer pour tous » :
   le groupe disparaît de tous les téléphones et du serveur.

## Mettre à jour

Depuis ton Mac, renvoie le code (commande de l'étape 8), puis sur le serveur :

```sh
cd ~/essaim/deploy && docker compose up -d --build
```

Attention : un redémarrage du serveur efface les groupes en cours de la mémoire du serveur.
Les téléphones les recréent tout seuls quand ils se reconnectent, mais les messages envoyés
pendant que quelqu'un était hors ligne sont perdus pour lui. Mets à jour hors événement.

## En cas de souci

- **La page ne s'ouvre pas** : vérifie les règles de l'étape 4, les commandes `iptables`
  de l'étape 7, et que DuckDNS pointe sur la bonne IP.
- **Erreur de certificat** : attends 2 minutes après le premier lancement. Le DNS doit déjà
  pointer vers le serveur au moment du lancement.
- **Pour voir ce qui se passe** : les journaux sont désactivés exprès (vie privée).
  Pour un diagnostic ponctuel, lance `docker compose up` (sans `-d`) dans un terminal,
  regarde, puis `Ctrl+C` et relance avec `-d`. Rien n'est gardé.
- **Tout recommencer** : `docker compose down` puis `docker compose up -d --build`.

## Ce que voit le serveur, et ce qu'il ne voit pas

- Il ne voit **jamais** les messages, positions, trajets ou noms des groupes : ils
  arrivent chiffrés, et la clé ne passe que par le QR ou le lien d'invitation.
- Il garde en mémoire vive, jusqu'à la fin de chaque groupe : les paquets chiffrés récents
  et une seule dernière position chiffrée par membre. Rien sur le disque.
- Les alertes MEDIC sont publiques par nature : position, état du blessé, sans nom.
- Comme tout serveur web, il voit les adresses IP qui se connectent. Il ne les enregistre pas,
  et Docker n'enregistre aucun journal. Oracle, comme tout hébergeur, peut voir le trafic
  réseau (chiffré) qui arrive sur la machine.
