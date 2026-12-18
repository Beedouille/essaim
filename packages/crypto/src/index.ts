/*
 * ESSAIM — couche de chiffrement.
 *
 * Seule porte d'accès à la cryptographie du projet. Tout passe par libsodium
 * (bibliothèque éprouvée) : aucune primitive n'est réimplémentée ici.
 *
 * AVERTISSEMENT : ce code n'a pas encore été audité. Un audit de sécurité
 * externe est obligatoire avant tout usage réel en manifestation.
 */
import _sodium from "libsodium-wrappers-sumo";

export const CRYPTO_VERSION = 1;

type Sodium = typeof _sodium;
let S: Sodium | null = null;

/** À appeler (et attendre) une fois avant toute autre fonction. */
export async function ready(): Promise<void> {
  await _sodium.ready;
  S = _sodium;
}

function s(): Sodium {
  if (!S) throw new Error("crypto: appeler ready() d'abord");
  return S;
}

/* ---------- Encodages ---------- */

export function toB64(b: Uint8Array): string {
  return s().to_base64(b, s().base64_variants.URLSAFE_NO_PADDING);
}
export function fromB64(t: string): Uint8Array {
  return s().from_base64(t, s().base64_variants.URLSAFE_NO_PADDING);
}
const enc = new TextEncoder();
const dec = new TextDecoder();
export const utf8 = (t: string): Uint8Array => enc.encode(t);
export const fromUtf8 = (b: Uint8Array): string => dec.decode(b);

export function randomBytes(n: number): Uint8Array {
  return s().randombytes_buf(n);
}
/** Identifiant aléatoire court (base64url), pour les ids d'événements. */
export function randomId(bytes = 12): string {
  return toB64(randomBytes(bytes));
}

/* ---------- Identité ---------- */

/** Clés d'une personne : Ed25519 pour signer, X25519 pour recevoir une clé scellée. */
export interface Identity {
  signPk: string;
  signSk: string;
  boxPk: string;
  boxSk: string;
}

export function newIdentity(): Identity {
  const sg = s().crypto_sign_keypair();
  const bx = s().crypto_box_keypair();
  return {
    signPk: toB64(sg.publicKey),
    signSk: toB64(sg.privateKey),
    boxPk: toB64(bx.publicKey),
    boxSk: toB64(bx.privateKey),
  };
}

/* ---------- Clé de groupe et salon ---------- */

export const KEY_BYTES = 32;

/** Nouvelle clé de groupe (ou de salle d'attente), en base64url. */
export function newGroupKey(): string {
  return toB64(s().crypto_aead_xchacha20poly1305_ietf_keygen());
}

export interface RoomCreds {
  /** Identifiant du salon sur le serveur. */
  room: string;
  /** Jeton d'accès présenté au serveur. */
  token: string;
}

/**
 * Dérive, à sens unique, ce que le serveur a le droit de connaître.
 * Le serveur ne peut pas retrouver la clé à partir de ces valeurs.
 */
export function roomCreds(groupKey: string): RoomCreds {
  const k = fromB64(groupKey);
  const room = s().crypto_kdf_derive_from_key(16, 1, "essaim_r", k);
  const token = s().crypto_kdf_derive_from_key(32, 2, "essaim_r", k);
  return { room: toB64(room), token: toB64(token) };
}

/** Empreinte d'un jeton, pour que le serveur stocke seulement l'empreinte. */
export function tokenHash(token: string): string {
  return toB64(s().crypto_generichash(32, fromB64(token), null));
}

/* ---------- Messages de groupe : signés puis chiffrés ---------- */

export interface Opened {
  /** Clé publique de signature de l'auteur (son identifiant). */
  from: string;
  /** Contenu en clair. */
  body: string;
}

const SIG_CTX = utf8("essaim-msg-v1");

function concat(...parts: Uint8Array[]): Uint8Array {
  const n = parts.reduce((a, p) => a + p.length, 0);
  const out = new Uint8Array(n);
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

/**
 * Signe `body` avec l'identité de l'auteur, puis chiffre le tout avec la clé
 * du groupe (XChaCha20-Poly1305). L'identifiant du salon est lié comme
 * donnée associée : un message ne peut pas être rejoué dans un autre salon.
 * Retourne une chaîne base64url opaque pour le serveur.
 */
export function seal(groupKey: string, room: string, id: Identity, body: string): string {
  const so = s();
  const b = utf8(body);
  const signPk = fromB64(id.signPk);
  const sig = so.crypto_sign_detached(concat(SIG_CTX, utf8(room), b), fromB64(id.signSk));
  const plain = concat(signPk, sig, b);
  const nonce = so.randombytes_buf(so.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES);
  const ct = so.crypto_aead_xchacha20poly1305_ietf_encrypt(plain, utf8(room), null, nonce, fromB64(groupKey));
  return toB64(concat(new Uint8Array([CRYPTO_VERSION]), nonce, ct));
}

/** Déchiffre et vérifie la signature. Retourne null si quoi que ce soit cloche. */
export function open(groupKey: string, room: string, data: string): Opened | null {
  const so = s();
  try {
    const raw = fromB64(data);
    if (raw[0] !== CRYPTO_VERSION) return null;
    const NB = so.crypto_aead_xchacha20poly1305_ietf_NPUBBYTES;
    const nonce = raw.subarray(1, 1 + NB);
    const ct = raw.subarray(1 + NB);
    const plain = so.crypto_aead_xchacha20poly1305_ietf_decrypt(null, ct, utf8(room), nonce, fromB64(groupKey));
    const PK = so.crypto_sign_PUBLICKEYBYTES;
    const SG = so.crypto_sign_BYTES;
    if (plain.length < PK + SG) return null;
    const signPk = plain.subarray(0, PK);
    const sig = plain.subarray(PK, PK + SG);
    const b = plain.subarray(PK + SG);
    if (!so.crypto_sign_verify_detached(sig, concat(SIG_CTX, utf8(room), b), signPk)) return null;
    return { from: toB64(signPk), body: fromUtf8(b) };
  } catch {
    return null;
  }
}

/* ---------- Envoi d'une clé à une seule personne ---------- */

/** Chiffre `secret` pour la seule personne qui possède la clé privée de `boxPk`. */
export function sealFor(boxPk: string, secret: string): string {
  return toB64(s().crypto_box_seal(utf8(secret), fromB64(boxPk)));
}

export function openSealed(id: Identity, data: string): string | null {
  try {
    return fromUtf8(s().crypto_box_seal_open(fromB64(data), fromB64(id.boxPk), fromB64(id.boxSk)));
  } catch {
    return null;
  }
}

/* ---------- Lien d'invitation ---------- */

export interface Invite {
  v: 1;
  /** Clé du groupe, ou clé de la salle d'attente si `w` est vrai. */
  k: string;
  /** true : la clé n'ouvre que la salle d'attente (validation par l'orga). */
  w: boolean;
  /** Clé publique de signature de l'orga. */
  o: string;
  /** Nom du groupe (pour l'afficher avant d'entrer). */
  n: string;
  /** Fin du groupe (ms depuis 1970). */
  e: number;
}

/** Encode l'invitation pour la partie après `#` du lien (jamais envoyée au serveur). */
export function encodeInvite(inv: Invite): string {
  return toB64(utf8(JSON.stringify(inv)));
}

export function decodeInvite(frag: string): Invite | null {
  try {
    const x = JSON.parse(fromUtf8(fromB64(frag.replace(/^#/, "")))) as Partial<Invite>;
    if (x.v !== 1 || typeof x.k !== "string" || typeof x.o !== "string" || typeof x.e !== "number") return null;
    if (fromB64(x.k).length !== KEY_BYTES) return null;
    return { v: 1, k: x.k, w: !!x.w, o: x.o, n: String(x.n ?? "").slice(0, 60), e: x.e };
  } catch {
    return null;
  }
}

/* ---------- Coffre local protégé par le code PIN ---------- */

export interface VaultBox {
  v: 1;
  salt: string;
  nonce: string;
  ct: string;
}

/**
 * Dérive une clé à partir du code PIN (Argon2id, réglage « interactif » pour
 * rester supportable sur un téléphone). Un PIN à 4 chiffres reste faible face
 * à quelqu'un qui a copié le contenu du téléphone : il protège contre un
 * accès rapide, pas contre une analyse poussée.
 */
function pinKey(pin: string, salt: Uint8Array): Uint8Array {
  const so = s();
  return so.crypto_pwhash(
    so.crypto_secretbox_KEYBYTES,
    utf8("essaim-pin:" + pin),
    salt,
    so.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    so.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    so.crypto_pwhash_ALG_ARGON2ID13,
  );
}

export function vaultLock(pin: string, data: string, saltB64?: string): VaultBox {
  const so = s();
  const salt = saltB64 ? fromB64(saltB64) : so.randombytes_buf(so.crypto_pwhash_SALTBYTES);
  const key = pinKey(pin, salt);
  const nonce = so.randombytes_buf(so.crypto_secretbox_NONCEBYTES);
  const ct = so.crypto_secretbox_easy(utf8(data), nonce, key);
  so.memzero(key);
  return { v: 1, salt: toB64(salt), nonce: toB64(nonce), ct: toB64(ct) };
}

/** Clé dérivée du PIN, à garder en mémoire pendant la session pour réenregistrer vite. */
export function vaultKey(pin: string, saltB64: string): string {
  return toB64(pinKey(pin, fromB64(saltB64)));
}

export function vaultLockWithKey(keyB64: string, saltB64: string, data: string): VaultBox {
  const so = s();
  const nonce = so.randombytes_buf(so.crypto_secretbox_NONCEBYTES);
  const ct = so.crypto_secretbox_easy(utf8(data), nonce, fromB64(keyB64));
  return { v: 1, salt: saltB64, nonce: toB64(nonce), ct: toB64(ct) };
}

/** Retourne le contenu, ou null si le PIN est faux. */
export function vaultUnlockWithKey(keyB64: string, box: VaultBox): string | null {
  try {
    return fromUtf8(s().crypto_secretbox_open_easy(fromB64(box.ct), fromB64(box.nonce), fromB64(keyB64)));
  } catch {
    return null;
  }
}

export function vaultUnlock(pin: string, box: VaultBox): string | null {
  return vaultUnlockWithKey(vaultKey(pin, box.salt), box);
}

/* ---------- Comptes administrateur ---------- */

export const ADMIN_PW_MIN = 12;

/** Identifiant admin normalisé : minuscules, lettres, chiffres, point, tiret. */
export const adminIdOk = (id: string): boolean => /^[a-z0-9._-]{3,32}$/.test(id);

/**
 * Paire de clés de signature d'un admin, tirée de son identifiant et de son
 * mot de passe (Argon2id). Mêmes identifiant + mot de passe = même clé, sur
 * n'importe quel téléphone. Le serveur ne connaît que la clé publique.
 */
export function adminKeys(id: string, password: string): { pk: string; sk: string } {
  const so = s();
  const salt = so.crypto_generichash(so.crypto_pwhash_SALTBYTES, utf8("essaim-admin:" + id.trim().toLowerCase()), null);
  const seed = so.crypto_pwhash(
    so.crypto_sign_SEEDBYTES,
    utf8("essaim-admin-pw:" + password),
    salt,
    so.crypto_pwhash_OPSLIMIT_MODERATE,
    so.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    so.crypto_pwhash_ALG_ARGON2ID13,
  );
  const kp = so.crypto_sign_seed_keypair(seed);
  so.memzero(seed);
  return { pk: toB64(kp.publicKey), sk: toB64(kp.privateKey) };
}

/* ---------- Comptes organisateurs (pseudo unique + code à 6 chiffres) ---------- */

/** Pseudo de compte : 3 à 24 caractères, lettres, chiffres, point, tiret, souligné (en minuscules). */
export const userIdOk = (id: string): boolean => /^[a-z0-9._-]{3,24}$/.test(id);
export const normUserId = (id: string): string => id.trim().toLowerCase();
/** Code d'un compte organisateur : exactement 6 chiffres. */
export const userCodeOk = (code: string): boolean => /^[0-9]{6}$/.test(code);

/**
 * Paire de clés de signature d'un compte organisateur, tirée du pseudo et du
 * code (Argon2id). Même pseudo + même code = même clé, sur n'importe quel
 * téléphone. Le serveur ne connaît que la clé publique, jamais le code.
 */
export function userKeys(id: string, code: string): { pk: string; sk: string } {
  const so = s();
  const salt = so.crypto_generichash(so.crypto_pwhash_SALTBYTES, utf8("essaim-user:" + normUserId(id)), null);
  const seed = so.crypto_pwhash(
    so.crypto_sign_SEEDBYTES,
    utf8("essaim-user-code:" + code),
    salt,
    so.crypto_pwhash_OPSLIMIT_MODERATE,
    so.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    so.crypto_pwhash_ALG_ARGON2ID13,
  );
  const kp = so.crypto_sign_seed_keypair(seed);
  so.memzero(seed);
  return { pk: toB64(kp.publicKey), sk: toB64(kp.privateKey) };
}

/** Texte signé pour prouver qu'on tient un compte organisateur, lié au défi du serveur. */
export const userChallenge = (nonce: string): string => "essaim-user-v1|" + nonce;

/** Texte signé pour prouver qu'on est admin, lié au défi envoyé par le serveur. */
export const adminChallenge = (nonce: string): string => "essaim-admin-v1|" + nonce;

export function signText(sk: string, text: string): string {
  return toB64(s().crypto_sign_detached(utf8(text), fromB64(sk)));
}

export function verifyText(pk: string, text: string, sig: string): boolean {
  try {
    return s().crypto_sign_verify_detached(fromB64(sig), utf8(text), fromB64(pk));
  } catch {
    return false;
  }
}

/** Mot de passe lisible généré pour un nouvel admin (16 caractères, ~80 bits). */
export function newAdminPassword(): string {
  const A = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const r = randomBytes(16);
  let out = "";
  for (let i = 0; i < 16; i++) out += A[(r[i] as number) % A.length];
  return out.replace(/(.{4})(?=.)/g, "$1-");
}

/** Identifiant de participant à un événement public : stable dans l'événement, impossible à relier ailleurs. */
export function eventParticipantId(id: Identity, eventId: string): string {
  return toB64(s().crypto_generichash(16, utf8("essaim-ev:" + eventId), fromB64(id.signSk)));
}
