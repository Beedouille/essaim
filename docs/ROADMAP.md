# ESSAIM — feuille de route

## Phase 1 — Serveur + PWA (tester entre potes)

But : une vraie version utilisable à plusieurs, installable depuis le navigateur.

- Serveur relais WebSocket chiffré de bout en bout, sans logs, avec effacement automatique des groupes.
- PWA reprise de `prototype/essaim-demo.html` : carte, ambiances, mode groupe, signalements, fil, medic, outils.
- Les éléments simulés de la démo deviennent réels : vrais membres, vraies positions, vrais messages.
- `deploy/` : docker-compose + Caddy, et un guide pas à pas pour un serveur Oracle Cloud gratuit.

Fini quand : 3 téléphones rejoignent un groupe par QR code, se voient en direct, échangent messages et signalements, et le groupe s'efface à la fin.

## Phase 2 — Appli Android native

- React Native / Expo, en réutilisant `packages/`.
- Position en arrière-plan (téléphone en poche), notifications.
- Cartes hors ligne pour une zone.
- APK installable directement.

Fini quand : le partage de position continue écran éteint pendant 2 h sans vider la batterie.

## Phase 3 — Relais Bluetooth + iPhone

- Relais Bluetooth de téléphone à téléphone quand le réseau sature.
- Build iOS (compte Apple Developer 99 $/an, TestFlight).

## Phase 4 — Avant usage public

- Audit de sécurité externe du chiffrement et du serveur.
- Auto-hébergement de Valhalla et des tuiles.
- Publication sur F-Droid, Play Store, App Store.
