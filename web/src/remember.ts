/*
 * « Rester connecté sur ce téléphone ».
 *
 * La clé du coffre (tirée du code à 4 chiffres) est gardée sur le téléphone,
 * chiffrée par une clé AES que le navigateur crée « non extractible » : le
 * script peut s'en servir, mais personne ne peut la lire ni la copier.
 * Dans l'appli native, ce rangement passera par le coffre sécurisé du
 * téléphone (Keystore Android, Keychain iOS).
 *
 * Contrepartie : quelqu'un qui a le téléphone déverrouillé ouvre ESSAIM.
 * D'où la durée limitée, « Verrouiller » et le code de panique.
 */
import { DEVICE, tx } from "./vault";

interface Kept {
  k: string;
  iv: ArrayBuffer;
  ct: ArrayBuffer;
  until: number;
}

export const REMEMBER_DAYS = 30;

const get = <T>(id: string) => tx<T | undefined>("readonly", (s) => s.get(id) as IDBRequest<T | undefined>, DEVICE);
const put = (id: string, v: unknown) => tx("readwrite", (s) => s.put(v, id), DEVICE);
const del = (id: string) => tx("readwrite", (s) => s.delete(id), DEVICE);

async function deviceKey(): Promise<CryptoKey> {
  const old = await get<CryptoKey>("aes");
  if (old) return old;
  const k = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await put("aes", k);
  return k;
}

/** Garde la clé du coffre pour `days` jours. */
export async function remember(k: string, vaultKey: string, days = REMEMBER_DAYS): Promise<void> {
  if (!crypto?.subtle) return;
  const key = await deviceKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, new TextEncoder().encode(vaultKey));
  const kept: Kept = { k, iv: iv.buffer, ct, until: Date.now() + days * 24 * 3600_000 };
  await put("session", kept);
}

/** Retrouve le compte gardé, s'il y en a un et qu'il n'a pas expiré. */
export async function recall(): Promise<{ k: string; key: string } | null> {
  try {
    if (!crypto?.subtle) return null;
    const kept = await get<Kept>("session");
    if (!kept) return null;
    if (kept.until < Date.now()) {
      await forget();
      return null;
    }
    const key = await deviceKey();
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: new Uint8Array(kept.iv) }, key, kept.ct);
    return { k: kept.k, key: new TextDecoder().decode(plain) };
  } catch {
    return null;
  }
}

export async function isRemembered(k: string): Promise<boolean> {
  try {
    const kept = await get<Kept>("session");
    return !!kept && kept.k === k && kept.until > Date.now();
  } catch {
    return false;
  }
}

/** Oublie la session gardée : le code sera redemandé. */
export async function forget(): Promise<void> {
  try {
    await del("session");
  } catch {
    /* rien à oublier */
  }
}
