/*
 * Comptes locaux : pseudo + code PIN à 4 chiffres.
 *
 * Tout ce qui concerne la personne (clés, profil, groupes, carte perso) est
 * rangé dans un coffre chiffré avec une clé tirée du PIN, dans le stockage du
 * navigateur (IndexedDB). Rien de tout ça n'est envoyé au serveur.
 * Fermer la page ne perd rien : on rouvre avec le même pseudo et le même PIN.
 */
import * as C from "@essaim/crypto";

export const MAX_FAILS = 10;

export interface AccountRec {
  /** Clé de rangement : pseudo en minuscules. */
  k: string;
  pseudo: string;
  box: C.VaultBox;
  fails: number;
  /** Empreinte du code de panique (facultatif). Tapé à la place du vrai code, il efface le compte. */
  panic?: { salt: string; h: string };
}

const DB = "essaim";
const STORE = "accounts";
/** Rangement de « rester connecté » (voir remember.ts). */
export const DEVICE = "device";

export function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 2);
    r.onupgradeneeded = () => {
      if (!r.result.objectStoreNames.contains(STORE)) r.result.createObjectStore(STORE, { keyPath: "k" });
      if (!r.result.objectStoreNames.contains(DEVICE)) r.result.createObjectStore(DEVICE);
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

export async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>, store = STORE): Promise<T> {
  const d = await db();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode);
    const q = fn(t.objectStore(store));
    t.oncomplete = () => {
      d.close();
      res(q.result);
    };
    t.onerror = () => {
      d.close();
      rej(t.error);
    };
  });
}

export const keyOf = (pseudo: string): string => pseudo.trim().toLowerCase();

export async function listAccounts(): Promise<{ k: string; pseudo: string }[]> {
  const all = await tx<AccountRec[]>("readonly", (s) => s.getAll() as IDBRequest<AccountRec[]>);
  return all.map((a) => ({ k: a.k, pseudo: a.pseudo }));
}

export const getAccount = (k: string): Promise<AccountRec | undefined> =>
  tx<AccountRec | undefined>("readonly", (s) => s.get(k) as IDBRequest<AccountRec | undefined>);

export const putAccount = (rec: AccountRec): Promise<IDBValidKey> => tx("readwrite", (s) => s.put(rec));

/**
 * Efface un compte du téléphone, et avec lui ce qui pourrait trahir son usage :
 * la session « rester connecté » et le cache de la carte (zones consultées).
 */
export async function deleteAccount(k: string): Promise<undefined> {
  await tx("readwrite", (s) => s.delete(k) as IDBRequest<undefined>);
  await tx("readwrite", (s) => s.clear() as IDBRequest<undefined>, DEVICE).catch(() => undefined);
  try {
    if ("caches" in globalThis) for (const n of await caches.keys()) if (n === "ofm" || n.includes("tuiles")) await caches.delete(n);
  } catch {
    /* pas de cache */
  }
  return undefined;
}

/** Contenu du coffre. Les champs inconnus sont conservés tels quels. */
export interface AccountData {
  v: 1;
  id: C.Identity;
  prof: { name: string; contact: string; contactDefault: boolean; medic: boolean; home?: [number, number] | null };
  groups: unknown[];
  perso: unknown[];
  layers: Record<string, boolean>;
  pinned: string[];
  myMedics: Record<string, string>;
  last?: [number, number];
  activeGid?: string | null;
  [k: string]: unknown;
}

export interface Session {
  /** Clé de rangement du compte (pseudo en minuscules). */
  k: string;
  pseudo: string;
  data: AccountData;
  /** Enregistre bientôt (regroupe les écritures). */
  save(): void;
  /** Enregistre tout de suite. */
  saveNow(): Promise<void>;
  /** Change le code PIN. */
  changePin(pin: string): Promise<void>;
  /** Efface le compte de ce téléphone. */
  destroy(): Promise<void>;
  /** Clé du coffre (dérivée du code), pour « rester connecté ». */
  vaultKey(): string;
  /** Définit (ou retire, avec null) le code de panique. */
  setPanic(pin: string | null): Promise<void>;
  hasPanic(): boolean;
}

function makeSession(rec: AccountRec, key: string, data: AccountData): Session {
  let salt = rec.box.salt;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let writing: Promise<void> = Promise.resolve();
  const write = async () => {
    timer = null;
    rec.box = C.vaultLockWithKey(key, salt, JSON.stringify(data));
    rec.pseudo = data.prof.name.trim() || rec.pseudo;
    rec.fails = 0;
    writing = writing.then(() => putAccount(rec).then(() => undefined)).catch(() => undefined);
    await writing;
  };
  const s: Session = {
    k: rec.k,
    pseudo: rec.pseudo,
    data,
    save() {
      if (timer) clearTimeout(timer);
      timer = setTimeout(write, 1200);
    },
    async saveNow() {
      if (timer) clearTimeout(timer);
      await write();
    },
    async changePin(pin: string) {
      const box = C.vaultLock(pin, JSON.stringify(data));
      salt = box.salt;
      key = C.vaultKey(pin, salt);
      rec.box = box;
      await putAccount(rec);
    },
    async destroy() {
      if (timer) clearTimeout(timer);
      await deleteAccount(rec.k);
    },
    vaultKey: () => key,
    async setPanic(pin: string | null) {
      if (pin === null) delete rec.panic;
      else {
        // Le code de panique ne doit pas être le vrai code (salt = sel du coffre).
        if (C.vaultKey(pin, salt) === key) throw new Error("same-as-pin");
        const ps = C.toB64(C.randomBytes(16));
        rec.panic = { salt: ps, h: C.vaultKey(pin, ps) };
      }
      await putAccount(rec);
    },
    hasPanic: () => !!rec.panic,
  };
  // Enregistre avant que l'onglet soit mis en arrière-plan ou fermé.
  addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") void s.saveNow();
  });
  addEventListener("pagehide", () => void s.saveNow());
  return s;
}

export function freshData(pseudo: string): AccountData {
  return {
    v: 1,
    id: C.newIdentity(),
    prof: { name: pseudo, contact: "", contactDefault: false, medic: false, home: null },
    groups: [],
    perso: [],
    layers: { friends: true, wifi: true, cam: true, pin: true, poi: false },
    pinned: [],
    myMedics: {},
    activeGid: null,
  };
}

export async function createAccount(pseudo: string, pin: string): Promise<Session> {
  const k = keyOf(pseudo);
  if (await getAccount(k)) throw new Error("exists");
  const data = freshData(pseudo.trim());
  const box = C.vaultLock(pin, JSON.stringify(data));
  const rec: AccountRec = { k, pseudo: pseudo.trim(), box, fails: 0 };
  await putAccount(rec);
  return makeSession(rec, C.vaultKey(pin, box.salt), data);
}

export type UnlockResult = { ok: true; session: Session } | { ok: false; left: number; erased: boolean; missing?: boolean };

/** Rouvre un compte avec la clé gardée par « rester connecté ». */
export async function unlockWithKey(k: string, key: string): Promise<Session | null> {
  const rec = await getAccount(k);
  if (!rec) return null;
  const txt = C.vaultUnlockWithKey(key, rec.box);
  if (txt === null) return null;
  return makeSession(rec, key, JSON.parse(txt) as AccountData);
}

export async function unlock(pseudo: string, pin: string): Promise<UnlockResult> {
  const rec = await getAccount(keyOf(pseudo));
  if (!rec) return { ok: false, left: MAX_FAILS, erased: false, missing: true };
  const key = C.vaultKey(pin, rec.box.salt);
  const txt = C.vaultUnlockWithKey(key, rec.box);
  if (txt === null) {
    // Code de panique : on efface tout, et l'écran fait comme si le compte n'avait jamais existé.
    if (rec.panic && C.vaultKey(pin, rec.panic.salt) === rec.panic.h) {
      await deleteAccount(rec.k);
      return { ok: false, left: MAX_FAILS, erased: false, missing: true };
    }
    rec.fails += 1;
    if (rec.fails >= MAX_FAILS) {
      await deleteAccount(rec.k);
      return { ok: false, left: 0, erased: true };
    }
    await putAccount(rec);
    return { ok: false, left: MAX_FAILS - rec.fails, erased: false };
  }
  rec.fails = 0;
  await putAccount(rec);
  const data = JSON.parse(txt) as AccountData;
  return { ok: true, session: makeSession(rec, key, data) };
}
