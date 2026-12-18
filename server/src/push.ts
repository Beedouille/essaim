/*
 * ESSAIM — notifications « appli fermée » pour la version web (iPhone compris).
 *
 * Le téléphone donne son adresse de notification (fournie par Apple, Google
 * ou Mozilla) et la liste des salons qui l'intéressent : des identifiants
 * opaques, sans nom de groupe. Quand un paquet arrive dans un de ces salons
 * et que le téléphone n'est pas connecté, on lui envoie une notification
 * chiffrée (standard Web Push) au contenu générique.
 *
 * Ces adresses restent en mémoire vive seulement, et disparaissent avec les
 * salons. La clé d'envoi du serveur (VAPID) est gardée dans /data.
 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import webpush from "web-push";

export interface PushSub {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface PushConn {
  send(text: string): void;
}

type Sender = (sub: PushSub, payload: string, urgent: boolean) => Promise<unknown>;

interface Entry {
  sub: PushSub;
  rooms: Set<string>;
  cells: Set<string>;
  /** Connexion ouverte en ce moment pour ce téléphone (null : appli fermée). */
  conn: PushConn | null;
  /** Dernier envoi, pour ne pas inonder (une notification par minute au plus). */
  last: number;
  seen: number;
}

const GAP = 60_000;
const FORGET = 4 * 24 * 3600_000;

export class Push {
  readonly publicKey: string;
  private entries = new Map<string, Entry>();
  private readonly send: Sender;

  constructor(file: string | null, opts: { send?: Sender; now?: () => number } = {}) {
    let keys: { publicKey: string; privateKey: string } | null = null;
    if (file) {
      try {
        keys = JSON.parse(readFileSync(file, "utf8"));
      } catch {
        keys = webpush.generateVAPIDKeys();
        try {
          mkdirSync(dirname(file), { recursive: true });
          writeFileSync(file, JSON.stringify(keys));
        } catch {
          /* clé gardée en mémoire seulement */
        }
      }
    } else keys = webpush.generateVAPIDKeys();
    this.publicKey = keys!.publicKey;
    const priv = keys!.privateKey;
    this.now = opts.now ?? Date.now;
    this.send =
      opts.send ??
      ((sub, payload, urgent) =>
        webpush.sendNotification(sub, payload, {
          vapidDetails: { subject: "https://essaim-app.fr", publicKey: this.publicKey, privateKey: priv },
          TTL: urgent ? 600 : 3600,
          urgency: urgent ? "high" : "normal",
          topic: urgent ? "medic" : "groupe",
        }));
  }
  private readonly now: () => number;

  /** Le téléphone (re)donne son adresse et ce qui l'intéresse. */
  register(conn: PushConn, sub: PushSub, rooms: string[], cells: string[]): void {
    const t = this.now();
    const e = this.entries.get(sub.endpoint) ?? { sub, rooms: new Set(), cells: new Set(), conn: null, last: 0, seen: t };
    e.sub = sub;
    e.rooms = new Set(rooms);
    e.cells = new Set(cells);
    e.conn = conn;
    e.seen = t;
    this.entries.set(sub.endpoint, e);
  }

  /** La connexion se ferme : ce téléphone recevra désormais des notifications. */
  gone(conn: PushConn): void {
    for (const e of this.entries.values()) if (e.conn === conn) e.conn = null;
  }

  private fire(e: Entry, payload: object, urgent: boolean): void {
    const t = this.now();
    if (e.conn || (!urgent && t - e.last < GAP)) return;
    e.last = t;
    this.send(e.sub, JSON.stringify(payload), urgent).catch((err: { statusCode?: number }) => {
      // Adresse expirée ou révoquée : on l'oublie.
      if (err && (err.statusCode === 404 || err.statusCode === 410)) this.entries.delete(e.sub.endpoint);
    });
  }

  /**
   * Un paquet chiffré vient d'arriver dans un salon. `alert` : l'expéditeur
   * l'a marqué urgent (ping, appel à l'aide) ; on ne sait rien d'autre.
   */
  roomActivity(room: string, from: PushConn, alert = false): void {
    for (const e of this.entries.values()) {
      if (e.conn === from || !e.rooms.has(room)) continue;
      if (alert) this.fire(e, { t: "PING", b: "Ton groupe demande ton attention. Ouvre ESSAIM.", tag: "ping" }, true);
      else this.fire(e, { t: "ESSAIM", b: "Nouvelle activité dans un de tes groupes.", tag: "groupe" }, false);
    }
  }

  /** Alerte MEDIC publiée dans une case : on prévient les medics de la zone. */
  medic(cell: string, from: PushConn): void {
    for (const e of this.entries.values()) {
      if (e.conn === from || !e.cells.has(cell)) continue;
      this.fire(e, { t: "ALERTE MEDIC", b: "Un blessé est signalé près de toi. Ouvre ESSAIM.", tag: "medic" }, true);
    }
  }

  /** Fin d'un salon : on l'oublie partout. */
  roomClosed(room: string): void {
    for (const [k, e] of this.entries) {
      e.rooms.delete(room);
      if (!e.rooms.size && !e.cells.size) this.entries.delete(k);
    }
  }

  sweep(): void {
    const t = this.now();
    for (const [k, e] of this.entries) if (!e.conn && t - e.seen > FORGET) this.entries.delete(k);
  }

  /** Pour les tests. */
  size(): number {
    return this.entries.size;
  }
}
