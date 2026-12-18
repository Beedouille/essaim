/*
 * Notifications système (messages, signalements, MEDIC, binôme…).
 *
 * Quand ESSAIM est à l'écran, l'appli affiche déjà ses propres bandeaux :
 * on ne notifie que si elle est en arrière-plan. Dans la version web, ça ne
 * marche que tant que le navigateur garde la page en vie. L'appli native
 * (Capacitor) prendra le relais pour l'arrière-plan.
 *
 * Le texte des notifications reste sur le téléphone : rien ne passe par un
 * serveur de notifications ici.
 */

import { appVisible, isNative, nativeAskNotif, nativeNotifState, nativeNotify, setupNotifChannels } from "./native";

export type NotifState = "granted" | "denied" | "default" | "unsupported";

let nativeState: NotifState = "default";
if (isNative) {
  void setupNotifChannels();
  void nativeNotifState().then((s) => (nativeState = s));
}

export function notifState(): NotifState {
  if (isNative) return nativeState;
  return "Notification" in window ? (Notification.permission as NotifState) : "unsupported";
}

export async function askNotif(): Promise<NotifState> {
  if (isNative) return (nativeState = await nativeAskNotif());
  if (!("Notification" in window)) return "unsupported";
  try {
    return (await Notification.requestPermission()) as NotifState;
  } catch {
    return notifState();
  }
}

let swReg: ServiceWorkerRegistration | null = null;
if (!isNative && "serviceWorker" in navigator) {
  void navigator.serviceWorker.ready.then((r) => (swReg = r)).catch(() => undefined);
}

/**
 * Affiche une notification si l'appli n'est pas au premier plan.
 * `tag` regroupe les notifications d'un même sujet (la nouvelle remplace l'ancienne).
 * Retourne true si une notification a été affichée.
 */
export async function notify(title: string, body: string, tag: string, urgent = false): Promise<boolean> {
  if (appVisible()) return false;
  if (notifState() !== "granted") return false;
  if (isNative) return nativeNotify(title, body.slice(0, 180), tag, urgent);
  const opts: NotificationOptions & { renotify?: boolean; vibrate?: number[] } = {
    body: body.slice(0, 180),
    tag,
    renotify: true,
    icon: "/icon-192.png",
    badge: "/favicon.svg",
    silent: false,
    requireInteraction: urgent,
    vibrate: urgent ? [300, 120, 300, 120, 300] : [120, 60, 120],
    data: { url: "/" },
  };
  try {
    if (swReg) await swReg.showNotification(title, opts);
    else new Notification(title, opts);
    return true;
  } catch {
    return false;
  }
}

/* ---------- Notifications « appli fermée » (version web, iPhone compris) ---------- */

/** iPhone / iPad dans Safari, pas encore ajouté à l'écran d'accueil : Apple n'y autorise pas les notifications. */
export function iosNeedsHomeScreen(): boolean {
  const ios = /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true || matchMedia("(display-mode: standalone)").matches;
  return !isNative && ios && !standalone;
}

const b64ToBytes = (b64: string): Uint8Array => {
  const s = atob(b64.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((b64.length + 3) % 4));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
};

/** Abonne ce navigateur aux notifications du serveur. Retourne l'adresse, ou null. */
export async function pushSubscription(vapid: string): Promise<{ endpoint: string; keys: { p256dh: string; auth: string } } | null> {
  if (isNative || notifState() !== "granted" || !("serviceWorker" in navigator) || !("PushManager" in window)) return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    let sub = await reg.pushManager.getSubscription();
    if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToBytes(vapid) as BufferSource });
    const j = sub.toJSON() as { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
    return j.endpoint && j.keys?.p256dh && j.keys.auth ? { endpoint: j.endpoint, keys: { p256dh: j.keys.p256dh, auth: j.keys.auth } } : null;
  } catch {
    return null;
  }
}
