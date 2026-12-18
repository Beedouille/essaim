/*
 * Adresses publiques d'ESSAIM.
 * Dans le navigateur : l'adresse du site lui-même.
 * Dans l'appli native : l'adresse du serveur, fixée à la compilation
 * (variable VITE_PUBLIC_ORIGIN, voir web/.env.native).
 */
import { Capacitor } from "@capacitor/core";

const native = Capacitor.isNativePlatform();
const fixed = (import.meta.env.VITE_PUBLIC_ORIGIN as string | undefined)?.replace(/\/$/, "");

/** Adresse publique du site (liens d'invitation). */
// Ouverte depuis un fichier (démo hors ligne) : pas d'adresse propre, on utilise celle fixée à la compilation.
export const PUBLIC_ORIGIN: string = (native || location.protocol === "file:") && fixed ? fixed : location.origin;

/** Adresse du relais temps réel. */
export const RELAY_URL: string = PUBLIC_ORIGIN.replace(/^http/, "ws") + "/ws";
