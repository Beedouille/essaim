/*
 * ESSAIM — démo hors ligne (essaim-app.fr/demo/).
 * La vraie interface, sans compte et sans serveur : groupe, membres,
 * événement public et alertes sont simulés (voir sim.ts).
 */
import "@fontsource/chakra-petch/500.css";
import "@fontsource/chakra-petch/600.css";
import "@fontsource/chakra-petch/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/jetbrains-mono/500.css";
import "maplibre-gl/dist/maplibre-gl.css";
import "../styles/app.css";
import * as C from "@essaim/crypto";
import type { Session } from "../vault";
import { freshData } from "../vault";
import { FakeGroups } from "./fake";
import { runDemo } from "./sim";

async function main(): Promise<void> {
  await C.ready();
  const data = freshData("Nova");
  data.prof.medic = true;
  const session: Session = {
    k: "demo",
    pseudo: "Nova",
    data,
    save() {},
    async saveNow() {},
    async changePin() {},
    async destroy() {},
    vaultKey: () => "",
    async setPanic() {},
    hasPanic: () => false,
  };
  let fake: FakeGroups | null = null;
  const { boot } = await import("../app.js");
  const H = boot(session, null, { groups: (s, ui) => (fake = new FakeGroups(s, ui)) });
  H.setSheet("peek");
  runDemo(H, fake!);
}

void main();
