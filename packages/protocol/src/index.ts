/*
 * ESSAIM — protocole entre les téléphones et le serveur relais.
 *
 * Deux niveaux :
 *  1. Les trames « fil » (Client* / Server*), en JSON, que le serveur lit.
 *     Elles ne transportent que des paquets chiffrés opaques (`data`), sauf
 *     le canal MEDIC, public par nature.
 *  2. Les événements de groupe (GroupEvent), qui voyagent DANS `data`,
 *     chiffrés : le serveur ne les voit jamais.
 */

export const PROTOCOL_VERSION = 1;

/* ---------- Limites ---------- */

export const LIMITS = {
  /** Taille max d'une trame (photo floutée ou plan compressé compris). */
  frameBytes: 3_000_000,
  /** Taille max d'un paquet chiffré de position. */
  posBytes: 2_000,
  /** Messages gardés par salon pour ceux qui ont perdu le réseau. */
  mailboxCount: 200,
  /** Octets gardés par salon pour ces messages. */
  mailboxBytes: 20_000_000,
  /** Durée de vie max d'un salon : 3 jours d'événement + 1 jour d'avance. */
  roomMaxMs: 4 * 24 * 3600_000,
  /** Salons qu'une connexion peut suivre en même temps. */
  roomsPerConn: 20,
  /** Trames par seconde et par connexion (moyenne glissante). */
  framesPerSec: 30,
  /** Durée de vie max d'une alerte MEDIC. */
  medicMs: 90 * 60_000,
  /** Une alerte « prise en charge » disparaît après ce délai. */
  medicDoneMs: 3 * 60_000,
  /** Cases suivies pour les alertes MEDIC. */
  medicCells: 9,
  /* ----- Protection contre la saturation (mémoire vive seulement) ----- */
  /** Salons ouverts en même temps sur le serveur. */
  maxRooms: 20_000,
  /** Mémoire totale des boîtes aux lettres, tous salons confondus. */
  totalMailBytes: 600_000_000,
  /** Positions gardées par salon. */
  posPerRoom: 300,
  /** Débit par connexion : octets par seconde, et réserve pour une photo. */
  bytesPerSec: 300_000,
  bytesBurst: 7_000_000,
  /** Par adresse IP (oubliées au bout d'une heure, jamais écrites) : connexions, créations de salons (10 min), pseudos réservés (1 h). Larges : en 4G, beaucoup de téléphones partagent une même adresse. */
  ipConns: 2000,
  ipNewRooms: 300,
  ipRegs: 6,
  /** Client trop lent : au-delà de ces octets en attente d'envoi, la connexion est coupée. */
  maxBuffered: 16_000_000,
} as const;

/* ---------- Trames client → serveur ---------- */

export type ClientFrame =
  /** Entrer dans un salon (le crée s'il n'existe pas). `since` : dernier numéro reçu. */
  | { t: "join"; room: string; token: string; ends: number; since?: number; admin?: string }
  | { t: "leave"; room: string }
  /** Publier un événement chiffré (gardé dans la boîte aux lettres). */
  | { t: "pub"; room: string; data: string; alert?: boolean }
  /** Ma dernière position chiffrée (remplace la précédente). */
  | { t: "pos"; room: string; slot: string; data: string; until: number }
  /** Couper mon partage : la position est effacée du serveur. */
  | { t: "posoff"; room: string; slot: string }
  /** Fermer un salon pour tout le monde (orga). */
  | { t: "close"; room: string; admin: string }
  /** Suivre les alertes MEDIC de ces cases (voir medicCell). */
  | { t: "medsub"; cells: string[] }
  | { t: "medpub"; alert: MedicAlert; ctl: string }
  | { t: "medupd"; id: string; status: MedicStatus; ctl?: string }
  /** Annuler son alerte (seulement avec le code de contrôle reçu à la création). */
  | { t: "medcancel"; id: string; ctl: string }
  /* Administrateurs : prouver son identité en signant le défi reçu dans « hi ». */
  | { t: "admin"; id: string; sig: string }
  | { t: "adminadd"; id: string; pk: string }
  | { t: "admindel"; id: string }
  | { t: "adminlist" }
  | { t: "adminpw"; pk: string }
  /* Comptes organisateurs : pseudo unique + clé tirée d'un code à 6 chiffres. */
  | { t: "userreg"; id: string; pk: string; sig: string }
  | { t: "userlogin"; id: string; sig: string }
  | { t: "userpw"; pk: string; sig: string }
  | { t: "userdel" }
  | { t: "userout" }
  | { t: "userlist"; q: string }
  | { t: "userban"; id: string; on: boolean }
  /** Trouver un événement par son adresse personnalisée. */
  | { t: "evfind"; slug: string }
  /** Après reconnexion : les événements que je connais déjà (lien ouvert, « je participe »). */
  | { t: "evknow"; ids: string[] }
  /* Événements publics (non chiffrés, visibles par tous). */
  | { t: "evcreate"; ev: EvMeta }
  | { t: "evset"; id: string; patch: EvPatch }
  | { t: "evend"; id: string }
  | { t: "evjoin"; id: string; pid?: string }
  | { t: "evleave"; id: string }
  | { t: "evmsg"; id: string; pid: string; who: string; txt: string }
  | { t: "evsig"; id: string; pid: string; sid: string; type: SigType; at: LngLat }
  | { t: "evsigconf"; id: string; pid: string; sid: string }
  | { t: "evsiggone"; id: string; pid: string; sid: string }
  | { t: "evdel"; id: string; mid: string }
  | { t: "evmute"; id: string; pid: string; on: boolean }
  /** Notifications « appli fermée » (version web) : adresse de notification + salons et cases MEDIC suivis. */
  | { t: "pushsub"; sub: { endpoint: string; keys: { p256dh: string; auth: string } }; rooms: string[]; cells: string[] }
  /** Voir la fiche d'un événement (infos, trajet) sans le rejoindre. */
  | { t: "evpeek"; id: string }
  /** « Je participe » : compté une fois par participant (identifiant propre à l'événement). */
  | { t: "evgo"; id: string; pid: string; on: boolean }
  /* Anti-abus (admins) : liste à surveiller, sourdine, bannissement. */
  | { t: "evwatch"; id: string }
  | { t: "evmuffle"; id: string; pid: string; on: boolean }
  | { t: "evban"; id: string; pid: string }
  /** Carte du cortège : sa case de ~150 m (null = j'arrête). Aucun identifiant. */
  | { t: "evcell"; id: string; cell: string | null }
  | { t: "ping" };

/* ---------- Trames serveur → client ---------- */

export type ServerFrame =
  | { t: "joined"; room: string; seq: number; pos: { slot: string; data: string }[] }
  | { t: "msg"; room: string; seq: number; data: string }
  | { t: "pos"; room: string; slot: string; data: string }
  | { t: "posoff"; room: string; slot: string }
  /** Nombre d'appareils branchés sur le salon (pour repérer une écoute silencieuse). */
  | { t: "count"; room: string; n: number }
  | { t: "closed"; room: string }
  | { t: "med"; alert: MedicAlert }
  | { t: "medrm"; id: string }
  | { t: "err"; code: ErrCode; room?: string }
  /** Défi à signer pour se connecter en admin. */
  | { t: "hi"; nonce: string; vapid?: string }
  | { t: "adminok"; id: string; root: boolean }
  /** Connecté au compte organisateur `id`. */
  | { t: "userok"; id: string }
  /** Déconnecté du compte (supprimé, banni, ou à sa demande). */
  | { t: "userout"; why: "deleted" | "banned" | "logout" }
  | { t: "users"; list: UserRow[] }
  | { t: "evfound"; id: string; slug: string }
  /** Ton événement vient de passer en public (seuil atteint). */
  | { t: "evlisted"; id: string }
  | { t: "admins"; list: { id: string; root: boolean }[] }
  | { t: "evs"; list: EvSummary[] }
  | { t: "evstate"; ev: EvFull }
  /** Fiche d'un événement vue sans le rejoindre (sans chat ni signalements). */
  | { t: "evpreview"; ev: EvFull }
  | { t: "evmeta"; ev: EvFull }
  | { t: "evmsg"; id: string; m: EvMsg }
  | { t: "evdelmsg"; id: string; mid: string }
  | { t: "evsigs"; id: string; sigs: EvSig[] }
  | { t: "evheat"; id: string; cells: [string, number][] }
  | { t: "evended"; id: string }
  /** Panel « À surveiller » (admins). */
  | { t: "evwatch"; id: string; list: EvWatch[] }
  /** Tu es en sourdine dans cet événement (ou plus). */
  | { t: "evmuffled"; id: string; on: boolean }
  /** Réponse à l'admin qui vient de créer un événement. */
  | { t: "evcreated"; id: string }
  | { t: "pong" };

export type ErrCode = "bad-frame" | "bad-token" | "too-big" | "too-fast" | "too-many-rooms" | "not-joined" | "expired" | "forbidden" | "muted" | "unknown" | "taken" | "locked" | "banned" | "limit";

/* ---------- Événements publics ---------- */

export interface EvMeta {
  title: string;
  desc: string;
  start: number;
  ends: number;
  /** Brouillon : visible seulement par les admins, le temps de le préparer. */
  draft?: boolean;
  /** Lieu central (ville). Les téléphones n'affichent l'événement qu'à moins de 20 km. */
  at?: LngLat;
  /** Nom de la ville, pour l'affichage. */
  city?: string;
  /** Adresse personnalisée : essaim-app.fr/e/<slug>. */
  slug?: string;
  /** Afficher le pseudo du créateur (« Organisé par … »). Faux par défaut. */
  showOwner?: boolean;
}
export interface EvPatch {
  draft?: boolean;
  at?: LngLat;
  city?: string;
  slug?: string;
  showOwner?: boolean;
  /** Réservé aux admins : forcer l'affichage public, ou le retirer. */
  listed?: boolean;
  title?: string;
  desc?: string;
  start?: number;
  ends?: number;
  route?: LngLat[];
  rallies?: { id: string; name: string; at: LngLat }[];
  prog?: { id: string; t: string; title: string; at: LngLat | null }[];
  infos?: string;
}
export interface EvSummary extends EvMeta {
  id: string;
  /** Nombre de participants connectés. */
  n: number;
  /** Nombre de « je participe ». */
  going: number;
  /** Affiché à tous (à moins de 20 km). Sinon : seulement par lien ou QR code. */
  listed?: boolean;
  /** « Je participe » de comptes organisateurs (pour le seuil des 15). */
  regGoing?: number;
  /** Pseudo du créateur : envoyé aux admins, au créateur, ou à tous s'il l'a choisi. */
  owner?: string;
  /** Tu peux gérer cet événement (admin ou créateur). */
  mine?: boolean;
}

/** Ligne de la liste des comptes (admin racine). */
export interface UserRow {
  id: string;
  t: number;
  banned: boolean;
  events: number;
}

/** Adresse personnalisée d'un événement. */
export const isSlug = (x: unknown): x is string => typeof x === "string" && /^[a-z0-9](?:[a-z0-9-]{1,38})[a-z0-9]$/.test(x);
export interface EvMsg {
  id: string;
  t: number;
  who: string;
  txt: string;
  pid: string;
  admin: boolean;
}
export interface EvSig {
  id: string;
  type: SigType;
  at: LngLat;
  t: number;
  exp: number;
  conf: number;
  by: string;
  /** Identifiant (propre à l'événement) de l'auteur. */
  pid?: string;
  /** Auteur en sourdine : visible seulement après 2 confirmations d'autres participants. */
  pending?: boolean;
  /** Nombre de votes « plus là ». */
  gone?: number;
}

/** Ligne du panel « À surveiller » (admins seulement). */
export interface EvWatch {
  pid: string;
  who: string;
  sigs: number;
  /** Signalements démentis par la majorité dans les 5 min, sans aucune confirmation. */
  falseSig: number;
  gones: number;
  /** Votes « plus là » suivis de 2 confirmations « toujours là » par d'autres. */
  badGone: number;
  score: number;
  muffled: boolean;
  muted: boolean;
  banned: boolean;
}
export interface EvFull extends EvSummary {
  route: LngLat[];
  rallies: { id: string; name: string; at: LngLat }[];
  prog: { id: string; t: string; title: string; at: LngLat | null }[];
  infos: string;
  sigs: EvSig[];
  chat: EvMsg[];
}

export const EV_LIMITS = {
  events: 300,
  /** Comptes organisateurs : événements à venir ou en cours par compte, et délai entre deux créations. */
  perUser: 3,
  createEveryMs: 10 * 60_000,
  /** Un événement d'organisateur devient public à 15 comptes « je participe » ou 15 connectés. */
  publicAt: 15,
  title: 80,
  desc: 500,
  infos: 2000,
  routePts: 500,
  rallies: 30,
  prog: 50,
  chat: 300,
  sigs: 300,
  msgLen: 280,
  /** Un message toutes les 10 s, un signalement toutes les 30 s, par connexion. */
  msgEveryMs: 10_000,
  sigEveryMs: 30_000,
  /** Durée max d'un événement. */
  maxMs: 3 * 24 * 3600_000,
  /** Anti-abus : votes « plus là » nécessaires, seuil de sourdine, fenêtre d'un faux signalement. */
  goneMin: 2,
  muffleAt: 3,
  falseSigMs: 5 * 60_000,
  /** Carte du cortège : seuil d'anonymat et oubli. */
  heatMin: 5,
  heatForgetMs: 2 * 60_000,
} as const;

/** Rayon autour du lieu central dans lequel un événement public est affiché. */
export const EV_RADIUS_KM = 20;

/** Case de ~150 m pour la carte du cortège. */
export function crowdCell(lng: number, lat: number): string {
  return Math.floor(lat / 0.00135) + ":" + Math.floor(lng / 0.0019);
}
/** Coins de la case (pour la dessiner). */
export function crowdCellBox(cell: string): [number, number, number, number] | null {
  const m = /^(-?\d+):(-?\d+)$/.exec(cell);
  if (!m) return null;
  const i = Number(m[1]);
  const j = Number(m[2]);
  return [j * 0.0019, i * 0.00135, (j + 1) * 0.0019, (i + 1) * 0.00135];
}

/* ---------- MEDIC (public, sans nom) ---------- */

export type MedicStatus = "open" | "enroute" | "onsite" | "ok";
export const MEDIC_ORDER: MedicStatus[] = ["open", "enroute", "onsite", "ok"];

export interface MedicAlert {
  id: string;
  /** [longitude, latitude] */
  at: [number, number];
  /** Heure de création (ms). Recalée par le serveur. */
  t: number;
  /** État du blessé et précision du lieu. Jamais de nom. */
  note: string;
  status: MedicStatus;
  /** Position du medic en route, s'il la partage. */
  resp?: [number, number] | null;
  /** Fixé par le serveur. */
  cell?: string;
}

/**
 * Case d'environ 11 km × 8 km. Le serveur ne connaît que ça : la ville,
 * pas la rue. Le téléphone filtre ensuite à 1 km près.
 */
export function medicCell(lng: number, lat: number): string {
  return Math.floor(lat * 10) + ":" + Math.floor(lng * 10);
}

/** La case et ses 8 voisines. */
export function medicCells(lng: number, lat: number): string[] {
  const a = Math.floor(lat * 10);
  const o = Math.floor(lng * 10);
  const out: string[] = [];
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) out.push(a + i + ":" + (o + j));
  return out;
}

/* ---------- Validation des trames reçues par le serveur ---------- */

const isStr = (x: unknown, max = 200): x is string => typeof x === "string" && x.length > 0 && x.length <= max;
const isNum = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const B64 = /^[A-Za-z0-9_-]+$/;
const isB64 = (x: unknown, max: number): x is string => isStr(x, max) && B64.test(x);
const isLL = (x: unknown): x is [number, number] =>
  Array.isArray(x) && x.length === 2 && isNum(x[0]) && isNum(x[1]) && Math.abs(x[0]) <= 180 && Math.abs(x[1]) <= 90;
const isStatus = (x: unknown): x is MedicStatus => typeof x === "string" && (MEDIC_ORDER as string[]).includes(x);

function validMedic(a: unknown): a is MedicAlert {
  if (!a || typeof a !== "object") return false;
  const m = a as Record<string, unknown>;
  return (
    isB64(m.id, 40) &&
    isLL(m.at) &&
    isNum(m.t) &&
    typeof m.note === "string" &&
    m.note.length <= 300 &&
    isStatus(m.status) &&
    (m.resp === undefined || m.resp === null || isLL(m.resp))
  );
}

const SIG_TYPES = ["gaz", "stop", "police", "helico", "cortege", "accident", "nasse"];
const isSig = (x: unknown): x is SigType => typeof x === "string" && SIG_TYPES.includes(x);
const isText = (x: unknown, max: number): x is string => typeof x === "string" && x.length <= max;

function validMeta(m: unknown): m is EvMeta {
  if (!m || typeof m !== "object") return false;
  const e = m as Record<string, unknown>;
  return isStr(e.title, EV_LIMITS.title) && isText(e.desc, EV_LIMITS.desc) && isNum(e.start) && isNum(e.ends) && e.ends > e.start && e.ends - e.start <= EV_LIMITS.maxMs && (e.draft === undefined || typeof e.draft === "boolean") && (e.at === undefined || isLL(e.at)) && (e.city === undefined || isText(e.city, 60)) && (e.slug === undefined || isSlug(e.slug)) && (e.showOwner === undefined || typeof e.showOwner === "boolean");
}

function validPatch(p: unknown): p is EvPatch {
  if (!p || typeof p !== "object") return false;
  const e = p as Record<string, unknown>;
  const keys = ["draft", "at", "city", "slug", "showOwner", "listed", "title", "desc", "start", "ends", "route", "rallies", "prog", "infos"];
  if (e.draft !== undefined && typeof e.draft !== "boolean") return false;
  if (e.at !== undefined && !isLL(e.at)) return false;
  if (e.city !== undefined && !isText(e.city, 60)) return false;
  if (e.slug !== undefined && !isSlug(e.slug)) return false;
  if (e.showOwner !== undefined && typeof e.showOwner !== "boolean") return false;
  if (e.listed !== undefined && typeof e.listed !== "boolean") return false;
  if (Object.keys(e).some((k) => !keys.includes(k))) return false;
  if (e.title !== undefined && !isStr(e.title, EV_LIMITS.title)) return false;
  if (e.desc !== undefined && !isText(e.desc, EV_LIMITS.desc)) return false;
  if (e.infos !== undefined && !isText(e.infos, EV_LIMITS.infos)) return false;
  if (e.start !== undefined && !isNum(e.start)) return false;
  if (e.ends !== undefined && !isNum(e.ends)) return false;
  if (e.route !== undefined && !(Array.isArray(e.route) && e.route.length <= EV_LIMITS.routePts && e.route.every(isLL))) return false;
  if (e.rallies !== undefined && !(Array.isArray(e.rallies) && e.rallies.length <= EV_LIMITS.rallies && e.rallies.every((r) => r && isB64((r as Record<string, unknown>).id, 40) && isStr((r as Record<string, unknown>).name, 60) && isLL((r as Record<string, unknown>).at)))) return false;
  if (e.prog !== undefined && !(Array.isArray(e.prog) && e.prog.length <= EV_LIMITS.prog && e.prog.every((r) => { const x = r as Record<string, unknown>; return r && isB64(x.id, 40) && isStr(x.t, 5) && isStr(x.title, 60) && (x.at === null || isLL(x.at)); }))) return false;
  return true;
}

/** Lit une trame client. Retourne null si elle n'est pas conforme. */
export function parseClient(raw: string): ClientFrame | null {
  let f: Record<string, unknown>;
  try {
    f = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!f || typeof f !== "object") return null;
  switch (f.t) {
    case "join":
      return isB64(f.room, 40) && isB64(f.token, 64) && isNum(f.ends) && (f.since === undefined || isNum(f.since)) && (f.admin === undefined || isB64(f.admin, 64))
        ? { t: "join", room: f.room, token: f.token, ends: f.ends, since: f.since as number | undefined, admin: f.admin as string | undefined }
        : null;
    case "leave":
      return isB64(f.room, 40) ? { t: "leave", room: f.room } : null;
    case "pub":
      return isB64(f.room, 40) && isB64(f.data, LIMITS.frameBytes) && (f.alert === undefined || typeof f.alert === "boolean") ? { t: "pub", room: f.room, data: f.data, alert: f.alert === true } : null;
    case "pos":
      return isB64(f.room, 40) && isB64(f.slot, 40) && isB64(f.data, LIMITS.posBytes) && isNum(f.until)
        ? { t: "pos", room: f.room, slot: f.slot, data: f.data, until: f.until }
        : null;
    case "posoff":
      return isB64(f.room, 40) && isB64(f.slot, 40) ? { t: "posoff", room: f.room, slot: f.slot } : null;
    case "close":
      return isB64(f.room, 40) && isB64(f.admin, 64) ? { t: "close", room: f.room, admin: f.admin } : null;
    case "medsub":
      return Array.isArray(f.cells) && f.cells.length <= LIMITS.medicCells && f.cells.every((c) => typeof c === "string" && /^-?\d+:-?\d+$/.test(c))
        ? { t: "medsub", cells: f.cells as string[] }
        : null;
    case "medpub":
      return validMedic(f.alert) && isB64(f.ctl, 64) ? { t: "medpub", alert: f.alert, ctl: f.ctl } : null;
    case "medupd":
      return isB64(f.id, 40) && isStatus(f.status) && (f.ctl === undefined || isB64(f.ctl, 64))
        ? { t: "medupd", id: f.id, status: f.status, ctl: f.ctl as string | undefined }
        : null;
    case "admin":
      return isStr(f.id, 32) && isB64(f.sig, 120) ? { t: "admin", id: f.id.toLowerCase(), sig: f.sig } : null;
    case "adminadd":
      return isStr(f.id, 32) && /^[a-z0-9._-]{3,32}$/.test(f.id) && isB64(f.pk, 64) ? { t: "adminadd", id: f.id, pk: f.pk } : null;
    case "admindel":
      return isStr(f.id, 32) ? { t: "admindel", id: f.id } : null;
    case "adminlist":
      return { t: "adminlist" };
    case "adminpw":
      return isB64(f.pk, 64) ? { t: "adminpw", pk: f.pk } : null;
    case "userreg":
      return isStr(f.id, 24) && /^[a-z0-9._-]{3,24}$/.test(f.id) && isB64(f.pk, 64) && isB64(f.sig, 120) ? { t: "userreg", id: f.id, pk: f.pk, sig: f.sig } : null;
    case "userlogin":
      return isStr(f.id, 24) && isB64(f.sig, 120) ? { t: "userlogin", id: f.id.toLowerCase(), sig: f.sig } : null;
    case "userpw":
      return isB64(f.pk, 64) && isB64(f.sig, 120) ? { t: "userpw", pk: f.pk, sig: f.sig } : null;
    case "userdel":
    case "userout":
      return { t: f.t };
    case "userlist":
      return typeof f.q === "string" && f.q.length <= 24 ? { t: "userlist", q: f.q.toLowerCase() } : null;
    case "userban":
      return isStr(f.id, 24) && typeof f.on === "boolean" ? { t: "userban", id: f.id, on: f.on } : null;
    case "evfind":
      return isSlug(f.slug) ? { t: "evfind", slug: f.slug } : null;
    case "evknow":
      return Array.isArray(f.ids) && f.ids.length <= 50 && f.ids.every((x) => isB64(x, 40)) ? { t: "evknow", ids: f.ids as string[] } : null;
    case "evcreate":
      return validMeta(f.ev) ? { t: "evcreate", ev: f.ev } : null;
    case "evset":
      return isB64(f.id, 40) && validPatch(f.patch) ? { t: "evset", id: f.id, patch: f.patch } : null;
    case "evjoin":
      return isB64(f.id, 40) && (f.pid === undefined || isB64(f.pid, 40)) ? { t: "evjoin", id: f.id, pid: f.pid as string | undefined } : null;
    case "evend":
    case "evleave":
    case "evwatch":
      return isB64(f.id, 40) ? { t: f.t, id: f.id } : null;
    case "evmuffle":
      return isB64(f.id, 40) && isB64(f.pid, 40) && typeof f.on === "boolean" ? { t: "evmuffle", id: f.id, pid: f.pid, on: f.on } : null;
    case "evban":
      return isB64(f.id, 40) && isB64(f.pid, 40) ? { t: "evban", id: f.id, pid: f.pid } : null;
    case "evmsg":
      return isB64(f.id, 40) && isB64(f.pid, 40) && typeof f.who === "string" && f.who.length <= 24 && isStr(f.txt, EV_LIMITS.msgLen)
        ? { t: "evmsg", id: f.id, pid: f.pid, who: f.who, txt: f.txt }
        : null;
    case "evsig":
      return isB64(f.id, 40) && isB64(f.pid, 40) && isB64(f.sid, 40) && isSig(f.type) && isLL(f.at) ? { t: "evsig", id: f.id, pid: f.pid, sid: f.sid, type: f.type, at: f.at } : null;
    case "evsigconf":
    case "evsiggone":
      return isB64(f.id, 40) && isB64(f.pid, 40) && isB64(f.sid, 40) ? { t: f.t, id: f.id, pid: f.pid, sid: f.sid } : null;
    case "evdel":
      return isB64(f.id, 40) && isB64(f.mid, 40) ? { t: "evdel", id: f.id, mid: f.mid } : null;
    case "evmute":
      return isB64(f.id, 40) && isB64(f.pid, 40) && typeof f.on === "boolean" ? { t: "evmute", id: f.id, pid: f.pid, on: f.on } : null;
    case "pushsub": {
      const sub = f.sub as Record<string, unknown> | undefined;
      const keys = sub?.keys as Record<string, unknown> | undefined;
      const ok =
        !!sub && typeof sub.endpoint === "string" && /^https:\/\/[^\s]{10,600}$/.test(sub.endpoint) &&
        !!keys && isB64(keys.p256dh, 200) && isB64(keys.auth, 60) &&
        Array.isArray(f.rooms) && f.rooms.length <= LIMITS.roomsPerConn && f.rooms.every((r) => isB64(r, 40)) &&
        Array.isArray(f.cells) && f.cells.length <= LIMITS.medicCells && f.cells.every((c) => typeof c === "string" && /^-?\d+:-?\d+$/.test(c));
      return ok ? { t: "pushsub", sub: { endpoint: sub!.endpoint as string, keys: { p256dh: keys!.p256dh as string, auth: keys!.auth as string } }, rooms: f.rooms as string[], cells: f.cells as string[] } : null;
    }
    case "evpeek":
      return isB64(f.id, 40) ? { t: "evpeek", id: f.id } : null;
    case "evgo":
      return isB64(f.id, 40) && isB64(f.pid, 40) && typeof f.on === "boolean" ? { t: "evgo", id: f.id, pid: f.pid, on: f.on } : null;
    case "evcell":
      return isB64(f.id, 40) && (f.cell === null || (typeof f.cell === "string" && /^-?\d{1,6}:-?\d{1,6}$/.test(f.cell))) ? { t: "evcell", id: f.id, cell: f.cell as string | null } : null;
    case "medcancel":
      return isB64(f.id, 40) && isB64(f.ctl, 64) ? { t: "medcancel", id: f.id, ctl: f.ctl } : null;
    case "ping":
      return { t: "ping" };
    default:
      return null;
  }
}

/* ---------- Événements de groupe (chiffrés, jamais vus par le serveur) ---------- */

export type LngLat = [number, number];
export type SigType = "gaz" | "stop" | "police" | "helico" | "cortege" | "accident" | "nasse";
export type Role = "membre" | "coorga" | "eclaireur" | "medic" | "referent";
export type Status = "ok" | "lost" | "home" | "help";

export interface FeedMsg {
  id: string;
  t: number;
  txt: string;
  ping?: boolean;
  st?: Status;
  img?: string;
  at?: LngLat;
  voice?: { url: string; dur: number };
  poll?: { q: string; o: string[] };
}

export interface GroupMeta {
  name: string;
  kind: string;
  start: number;
  ends: number;
  approve: boolean;
  membersSignal: boolean;
}

/** Ce que l'orga renvoie aux nouveaux venus : l'état partagé du groupe. */
export interface GroupStateSnap {
  meta: GroupMeta;
  route: LngLat[];
  notes: string;
  rallies: { id: string; name: string; at: LngLat; by: string }[];
  zones: { id: string; name: string; poly: LngLat[] }[];
  prog: { id: string; t: string; title: string; at: LngLat | null }[];
  plans: { id: string; name: string; floor: string; url: string; op: number; c: LngLat[] }[];
  roles: Record<string, Role>;
  muted: string[];
  banned: { pk: string; name: string }[];
  /** Membres « de confiance » (connus en vrai de l'orga). */
  trusted?: string[];
}

/** Chaque événement porte un `e` (identifiant unique) pour ignorer les doublons. */
export type GroupEvent = { e: string } & (
  | { k: "hello"; name: string; boxPk: string; contact?: string }
  | { k: "bye" }
  | { k: "pos"; at: LngLat; hd: number | null; until: number; t: number }
  | { k: "status"; st: Status | null }
  | { k: "msg"; m: FeedMsg }
  | { k: "react"; id: string; r: string; on: boolean }
  | { k: "vote"; id: string; i: number }
  | { k: "sig"; id: string; type: SigType; at: LngLat; t: number }
  /** « Toujours là ». `t` : heure de la confirmation (absente dans les anciennes versions). */
  | { k: "sigconf"; id: string; t?: number }
  | { k: "siggone"; id: string }
  /* Réservés à l'orga et aux co-orgas : */
  | { k: "state"; s: GroupStateSnap }
  | { k: "pin"; id: string; on: boolean }
  | { k: "route"; coords: LngLat[] }
  | { k: "notes"; txt: string }
  | { k: "rally"; id: string; name: string; at: LngLat }
  | { k: "rallydel"; id: string }
  | { k: "zone"; id: string; name: string; poly: LngLat[] }
  | { k: "zonedel"; id: string }
  | { k: "prog"; id: string; t: string; title: string; at: LngLat | null }
  | { k: "progdel"; id: string }
  | { k: "plan"; id: string; name: string; floor: string; url: string; op: number; c: LngLat[] }
  | { k: "plandel"; id: string }
  | { k: "role"; pk: string; role: Role }
  /** « De confiance » : son « plus là » retire tout de suite, ses signalements portent une coche. */
  | { k: "trust"; pk: string; on: boolean }
  | { k: "mute"; pk: string; on: boolean }
  | { k: "kick"; pk: string; ban: boolean; name: string; keys: Record<string, string> }
  | { k: "unban"; pk: string }
  | { k: "meta"; meta: GroupMeta }
  | { k: "end" }
  /* Salle d'attente (groupes avec validation) : */
  | { k: "ask"; name: string; boxPk: string }
  | { k: "admit"; pk: string; key: string }
  | { k: "deny"; pk: string }
);

export type GroupEventKind = GroupEvent["k"];

/** Événements qu'un simple membre n'a pas le droit d'émettre. */
export const ORGA_ONLY: ReadonlySet<GroupEventKind> = new Set<GroupEventKind>([
  "state", "pin", "route", "notes", "rally", "rallydel", "zone", "zonedel", "prog", "progdel",
  "plan", "plandel", "role", "trust", "mute", "kick", "unban", "meta", "end", "admit", "deny",
]);
