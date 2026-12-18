/*
 * ESSAIM — point d'entrée de la PWA.
 * 1. prépare le chiffrement, 2. connexion (pseudo + code), 3. lance l'appli.
 */
import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/jetbrains-mono/500.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "./styles/app.css";
import * as C from "@essaim/crypto";
import { registerSW } from "virtual:pwa-register";
import { Groups } from "./group";
import { login } from "./login";
import { recall } from "./remember";
import { unlockWithKey, type Session } from "./vault";

async function main(): Promise<void> {
  // Un ancien service worker a servi l'appli à la place d'une autre page du
  // site (démo, téléchargement) : on le retire et on recharge, une seule fois.
  if (/^\/(demo|telecharger|privacy|confidentialite)(\/|$)/.test(location.pathname) && "serviceWorker" in navigator && !sessionStorage.getItem("essaim-sw-reset")) {
    sessionStorage.setItem("essaim-sw-reset", "1");
    const regs = await navigator.serviceWorker.getRegistrations();
    await Promise.all(regs.map((r) => r.unregister()));
    location.reload();
    return;
  }
  registerSW({ immediate: true });
  await C.ready();
  // Lien d'invitation : la clé est après « # », elle n'est jamais envoyée au serveur.
  // On l'efface aussitôt de la barre d'adresse et de l'historique.
  const inv = location.hash.length > 1 ? Groups.parseInvite(location.hash) : null;
  // Lien d'événement : essaim-app.fr/e/<adresse>.
  const em = location.pathname.match(/^\/e\/([a-z0-9-]{3,40})\/?$/);
  const evSlug = em ? em[1] : null;
  const q = new URLSearchParams(location.search);
  const moved = q.has("ailleurs");
  // Ouverte depuis une notification : la conversation à afficher.
  if (q.get("ouvrir")) sessionStorage.setItem("essaim-ouvrir", q.get("ouvrir") ?? "");
  if (location.hash || location.search || location.pathname !== "/") history.replaceState(null, "", "/");
  // « Rester connecté » : on rouvre directement, sauf si ce compte vient d'être ouvert ailleurs.
  let session: Session | null = null;
  if (!moved) {
    const kept = await recall();
    if (kept) session = await unlockWithKey(kept.k, kept.key);
  }
  if (!session) session = await login(inv ? inv.n || "un groupe" : evSlug ? "un événement" : null, moved);
  // Un compte ne s'utilise que dans un onglet à la fois : si on l'ouvre ailleurs,
  // celui-ci enregistre et se verrouille (sinon les deux écraseraient le coffre).
  if ("BroadcastChannel" in window) {
    const bc = new BroadcastChannel("essaim-compte:" + session.k);
    const me = C.randomId(8);
    bc.onmessage = (e: MessageEvent<{ t: string; id: string }>) => {
      if (e.data?.t !== "open" || e.data.id === me) return;
      bc.close();
      void session.saveNow().then(() => location.replace("/?ailleurs=1"));
    };
    bc.postMessage({ t: "open", id: me });
  }
  const { boot } = await import("./app.js");
  boot(session, inv, evSlug ? { slug: evSlug } : {});
}

void main();
