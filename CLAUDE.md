# ESSAIM

Carte collaborative 3D et coordination de groupe en temps réel : manifs, festivals, conventions, randos, urbex.
Slogan : « Personne ne reste derrière. »

L'interface est en **français**, au **tutoiement**, sans point d'exclamation ni emoji. Les réponses dans ce terminal aussi sont en français.

## Où trouver quoi

- `prototype/essaim-demo.html` : la démo cliquable de référence (un seul fichier, MapLibre + three.js). Elle fixe l'UX et les comportements attendus. Les autres membres, les medics, le trafic et le serveur y sont **simulés**.
- `docs/SPEC.md` : toutes les fonctionnalités, regroupées par domaine.
- `docs/ROADMAP.md` : les phases, dans l'ordre, avec les critères de fin.
- `design/BRAND-BOOK.md` et `design/tokens.json` : la DA (couleurs, typo, formes, règles d'usage).
- `design/logo/` : le logo (symbole « Cap » + mot ESSAIM) et l'icône d'appli.

## Règles non négociables

1. **Aucun service payant.** Sources gratuites et ouvertes uniquement :
   - fonds de carte : OpenFreeMap (OpenStreetMap), photos aériennes IGN Géoplateforme, relief AWS Terrain Tiles ;
   - itinéraires piétons : Valhalla (serveur FOSSGIS, 1 requête/s max), OSRM FOSSGIS en secours ; à terme, Valhalla auto-hébergé ;
   - points utiles : Overpass (OpenStreetMap) ;
   - météo, altitude, coucher du soleil : Open-Meteo ;
   - avions : adsb.lol, puis adsb.fi, puis OpenSky, relayés par notre serveur (case de 0,5°) ;
   - trafic routier : Bison Futé (open data de l'État, autoroutes et routes nationales).
2. **Vie privée par conception** dans le mode groupe :
   - chiffrement de bout en bout (bibliothèques éprouvées uniquement : libsodium, MLS ; jamais de crypto maison) ;
   - la clé du groupe circule par le QR code ou le lien d'invitation, jamais par le serveur ;
   - comptes par pseudo, sans email ni numéro ;
   - le serveur ne garde que la dernière position de chacun, puis l'efface ; aucun historique, aucun journal des connexions ;
   - groupes et contenus effacés automatiquement à la fin de l'événement ;
   - exclure un membre renouvelle la clé du groupe.
   - **Événements publics** (manifs globales créées par les admins) : publics par nature, NON chiffrés, lisibles par tous les participants, police comprise. L'appli le dit avant d'entrer. Préparés en brouillon (visibles des seuls admins) puis publiés. Leurs infos publiques (titre, dates, trajet, ralliements, horaires, infos) sont gardées dans /data/events.json jusqu'à la fin ; chat et signalements en mémoire vive seulement. Tout est effacé à la fin.
   - **Admins** : seule donnée écrite sur disque par le serveur, sous la forme identifiant + clé publique (jamais de mot de passe). Admin racine fixé dans `deploy/.env`.
   - **Comptes organisateurs** (facultatifs, seulement pour créer des événements publics) : pseudo unique + clé publique tirée d'un code à 6 chiffres (Argon2id), dans /data/users.json. Jamais de code, d'email, de numéro ni d'IP. 5 mauvais codes bloquent le pseudo 15 min. Les groupes privés restent sans compte.
   - **Événements d'organisateurs** : non listés au départ (visibles par lien `/e/<adresse>` ou QR code), publics à 15 comptes « je participe » ou 15 connectés, jusqu'à la fin. Le créateur et les admins les gèrent. Le pseudo du créateur est caché sauf s'il choisit de l'afficher. On ne garde pas qui participe : seulement des identifiants propres à l'événement.
   - **Carte du cortège** : volontaire, une case de ~150 m sans identifiant ; publiée seulement à partir de 5 personnes, oubliée au bout de 2 min.
   - **Visibilité des événements publics** : seulement à moins de 20 km de leur lieu central. Le filtre se fait sur le téléphone : la position ne part jamais au serveur.
   - **Anti-abus des signalements** : « plus là » est un vote (2 votes minimum, au moins autant que les confirmations ; l'auteur, l'orga/admin ou un membre « de confiance » retire tout de suite). Réputation anonyme par événement, en mémoire vive ; sourdine annoncée à la personne (signalements visibles après 2 confirmations, votes ignorés). **On ne montre jamais de fausses informations à personne**, et on ne surveille pas la position des gens pour les classer.
3. **Consentement** : on ne voit la position que des personnes qui l'ont accepté, pour une durée choisie, coupable à tout moment.
4. **Wifi** : uniquement communautaire et ajouté à la main (réseaux publics ou codes donnés aux clients). **Caméras** : uniquement publiques ou ajoutées à la main. Pas de collecte automatique.
5. **Alerte MEDIC** : publique (visible hors groupe), sans nom, logo = croix blanche sur fond rouge (jamais une croix rouge sur fond blanc, emblème protégé).
6. Avant tout usage réel en manif : **audit de sécurité externe** du chiffrement. Le signaler dans les PR qui touchent à la crypto.

## DA, en bref

- Fond presque noir, pas de thème d'interface clair. La carte a une ambiance de jour en option.
- Magenta `#ff2e93` = toi / l'action / où aller. Cyan `#33e1ff` = les autres. Rouge `#ff3448` = MEDIC.
- Signalements : jaune acide (gaz, ne pas passer), bleu (police, hélico), violet (cortège), orange (accident, nasse). Toujours pictogramme + mot.
- Formes : rond = personne, carré au coin coupé = signalement, losange = ralliement.
- Polices : Chakra Petch (titres, étiquettes en capitales), IBM Plex Sans (texte), JetBrains Mono (chiffres).
- Le nom s'écrit ESSAIM, en blanc, **sans lettre colorée**.

## Architecture visée (à valider en mode plan avant de coder)

```
server/      relais temps réel chiffré (Node 22 + TypeScript, WebSocket), sans logs
web/         PWA (Vite + TypeScript + MapLibre), reprise de la démo
packages/    code partagé (types, protocole, crypto)
mobile/      plus tard : React Native / Expo (Android d'abord)
deploy/      docker-compose.yml + Caddy (HTTPS automatique) + guide d'installation
```

- Déploiement cible : un seul `docker compose up -d` sur un petit serveur (Oracle Cloud gratuit ou VPS à ~6 €/mois).
- Le serveur ne voit que des paquets chiffrés et une dernière position chiffrée par membre, avec une date d'expiration.

## Façon de travailler

- Une phase de `docs/ROADMAP.md` à la fois. Commencer chaque phase par un plan, puis coder.
- Petits commits clairs. Tests pour le protocole et la crypto.
- Ne jamais committer de secrets (`.env`, clés).
- Expliquer simplement : le porteur du projet n'est pas développeur de métier.
