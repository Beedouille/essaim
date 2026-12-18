/*
 * Pont vers le téléphone, dans l'appli Android / iPhone (Capacitor).
 * Dans un navigateur, tout ceci se replie sur les API web habituelles.
 *
 * - Position : un « observateur » natif. Pendant un partage, il passe en
 *   arrière-plan : Android affiche alors une notification permanente
 *   (obligatoire) et l'appli continue d'envoyer la position écran éteint.
 * - Notifications : notifications locales, créées par le téléphone lui-même.
 *   Leur texte ne passe par aucun serveur.
 * - Premier plan / arrière-plan : signalé à l'appli pour qu'elle rattrape
 *   tout au retour.
 */
import { App } from "@capacitor/app";
import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

export const isNative = Capacitor.isNativePlatform();

/* ---------- Premier plan ---------- */

let active = true;
const wakeCbs: (() => void)[] = [];
if (isNative) {
  void App.addListener("appStateChange", ({ isActive }) => {
    active = isActive;
    if (isActive) for (const f of wakeCbs) f();
  });
}

/** Vrai si l'appli est à l'écran. */
export const appVisible = (): boolean => (isNative ? active : document.visibilityState === "visible");

/** Appelle `f` à chaque retour au premier plan (appli native). */
export function onAppResume(f: () => void): void {
  wakeCbs.push(f);
}

/* ---------- Position ---------- */

interface BgLocation {
  latitude: number;
  longitude: number;
  bearing: number | null;
  accuracy: number;
  time: number | null;
}
interface BgGeo {
  addWatcher(
    o: { backgroundMessage?: string; backgroundTitle?: string; requestPermissions?: boolean; stale?: boolean; distanceFilter?: number },
    cb: (loc?: BgLocation, err?: { code?: string; message?: string }) => void,
  ): Promise<string>;
  removeWatcher(o: { id: string }): Promise<void>;
  openSettings(): Promise<void>;
}
const BackgroundGeolocation = registerPlugin<BgGeo>("BackgroundGeolocation");

export interface Fix {
  lng: number;
  lat: number;
  heading: number | null;
}

let watcher: string | null = null;
let watcherBg = false;

/**
 * Suit la position. `background` : continuer écran éteint (partage actif).
 * Retourne false si la position est refusée.
 */
export async function watchPosition(background: boolean, onFix: (f: Fix) => void, onDenied: () => void): Promise<void> {
  if (!isNative) return;
  if (watcher && watcherBg === background) return;
  if (watcher) await stopPosition();
  watcherBg = background;
  watcher = await BackgroundGeolocation.addWatcher(
    {
      ...(background
        ? { backgroundTitle: "ESSAIM · partage de position", backgroundMessage: "Ton groupe voit ta position. Coupe le partage dans l'appli pour l'arrêter." }
        : {}),
      requestPermissions: true,
      stale: false,
      distanceFilter: 5,
    },
    (loc, err) => {
      if (err) {
        if (err.code === "NOT_AUTHORIZED") onDenied();
        return;
      }
      if (loc) onFix({ lng: loc.longitude, lat: loc.latitude, heading: typeof loc.bearing === "number" ? loc.bearing : null });
    },
  );
}

export async function stopPosition(): Promise<void> {
  if (!watcher) return;
  const id = watcher;
  watcher = null;
  await BackgroundGeolocation.removeWatcher({ id }).catch(() => undefined);
}

export const openLocationSettings = (): Promise<void> => BackgroundGeolocation.openSettings();

/* ---------- Notifications ---------- */

let notifId = 1;
const tagIds = new Map<string, number>();

export async function nativeNotifState(): Promise<"granted" | "denied" | "default"> {
  const p = await LocalNotifications.checkPermissions();
  return p.display === "granted" ? "granted" : p.display === "denied" ? "denied" : "default";
}

export async function nativeAskNotif(): Promise<"granted" | "denied" | "default"> {
  const p = await LocalNotifications.requestPermissions();
  return p.display === "granted" ? "granted" : p.display === "denied" ? "denied" : "default";
}

/** Même `tag` : la nouvelle notification remplace l'ancienne. */
export async function nativeNotify(title: string, body: string, tag: string, urgent: boolean): Promise<boolean> {
  let id = tagIds.get(tag);
  if (!id) {
    id = notifId++;
    tagIds.set(tag, id);
  }
  try {
    await LocalNotifications.schedule({
      notifications: [{ id, title, body, channelId: urgent ? "urgent-p" : "groupe-p", group: "essaim", extra: { tag } }],
    });
    return true;
  } catch {
    return false;
  }
}

/** Canaux Android : « Urgent » (MEDIC, binôme, ping) passe en priorité haute. */
export async function setupNotifChannels(): Promise<void> {
  if (!isNative || Capacitor.getPlatform() !== "android") return;
  // visibility 0 (privée) : sur l'écran verrouillé, le contenu des notifications est masqué.
  await LocalNotifications.createChannel({ id: "groupe-p", name: "Groupe", description: "Messages, signalements, trajet", importance: 4, vibration: true, visibility: 0 }).catch(() => undefined);
  await LocalNotifications.createChannel({ id: "urgent-p", name: "Urgent", description: "MEDIC, aide, binôme perdu, ping", importance: 5, vibration: true, visibility: 0 }).catch(() => undefined);
  // Anciens canaux (contenu visible sur l'écran verrouillé) : retirés.
  await LocalNotifications.deleteChannel({ id: "groupe" }).catch(() => undefined);
  await LocalNotifications.deleteChannel({ id: "urgent" }).catch(() => undefined);
}

/** Toucher une notification de l'appli native : `cb` reçoit son sujet (tag). */
export function onNotifTap(cb: (tag: string) => void): void {
  if (!isNative) return;
  void LocalNotifications.addListener("localNotificationActionPerformed", (a) => {
    const extra = a.notification.extra as { tag?: string } | undefined;
    cb(extra?.tag ?? "");
  });
}
