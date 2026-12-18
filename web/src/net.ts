/*
 * Connexion au serveur relais (WebSocket), avec reconnexion automatique.
 * Ne transporte que des paquets déjà chiffrés, sauf les alertes MEDIC.
 */
import type { ClientFrame, MedicAlert, MedicStatus, ServerFrame } from "@essaim/protocol";

export interface NetHandlers {
  frame(f: ServerFrame): void;
  state(online: boolean): void;
  /** Avant chaque (re)connexion : numéro du dernier message reçu pour ce salon. */
  since(room: string): number;
}

interface Joined {
  token: string;
  ends: number;
  admin?: string;
}

export class Net {
  private ws: WebSocket | null = null;
  private rooms = new Map<string, Joined>();
  private cells: string[] = [];
  private outbox: ClientFrame[] = [];
  private retry = 0;
  private pongWait: ReturnType<typeof setTimeout> | null = null;
  online = false;

  constructor(private readonly url: string, private readonly h: NetHandlers) {
    this.connect();
    setInterval(() => this.raw({ t: "ping" }), 25_000);
    addEventListener("online", () => this.connect());
  }

  private connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) return;
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch {
      return this.later();
    }
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.online = true;
      this.h.state(true);
      for (const [room, j] of this.rooms) this.raw({ t: "join", room, token: j.token, ends: j.ends, since: this.h.since(room), admin: j.admin });
      if (this.cells.length) this.raw({ t: "medsub", cells: this.cells });
      const q = this.outbox;
      this.outbox = [];
      for (const f of q) this.send(f);
    };
    ws.onmessage = (e) => {
      if (this.pongWait) {
        clearTimeout(this.pongWait);
        this.pongWait = null;
      }
      try {
        this.h.frame(JSON.parse(String(e.data)) as ServerFrame);
      } catch {
        /* trame illisible ignorée */
      }
    };
    ws.onclose = () => {
      const was = this.online;
      this.online = false;
      this.ws = null;
      if (was) this.h.state(false);
      this.later();
    };
    ws.onerror = () => ws.close();
  }

  /**
   * Au retour sur l'appli (écran rallumé, onglet revenu au premier plan) :
   * le téléphone a pu couper la connexion sans prévenir. On vérifie tout de
   * suite, et on se reconnecte sans attendre si elle ne répond plus.
   */
  wake(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.raw({ t: "ping" });
      if (this.pongWait) clearTimeout(this.pongWait);
      this.pongWait = setTimeout(() => {
        this.pongWait = null;
        const dead = this.ws;
        if (dead) {
          dead.onclose = null;
          dead.onerror = null;
          dead.onmessage = null;
          try {
            dead.close();
          } catch {
            /* déjà fermée */
          }
        }
        this.ws = null;
        if (this.online) this.h.state(false);
        this.online = false;
        this.retry = 0;
        this.connect();
      }, 4000);
      return;
    }
    this.retry = 0;
    this.connect();
  }

  private later(): void {
    this.retry = Math.min(this.retry + 1, 6);
    setTimeout(() => this.connect(), 500 * 2 ** this.retry);
  }

  private raw(f: ClientFrame): boolean {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(f));
      return true;
    }
    return false;
  }

  /** Envoie, ou garde pour plus tard si on est hors ligne (sauf positions, qui vieillissent). */
  private send(f: ClientFrame): void {
    if (this.raw(f)) return;
    if (f.t === "pos" || f.t === "ping") return;
    this.outbox.push(f);
    if (this.outbox.length > 300) this.outbox.shift();
  }

  /** Trame directe (admin, événements publics). Perdue si hors ligne : l'appli renvoie l'état à la reconnexion. */
  frame(f: ClientFrame): boolean {
    return this.raw(f);
  }

  join(room: string, token: string, ends: number, admin?: string): void {
    this.rooms.set(room, { token, ends, admin });
    this.raw({ t: "join", room, token, ends, since: this.h.since(room), admin });
  }

  leave(room: string): void {
    this.rooms.delete(room);
    this.outbox = this.outbox.filter((f) => !("room" in f) || f.room !== room);
    this.raw({ t: "leave", room });
  }

  pub(room: string, data: string, alert = false): void {
    this.send(alert ? { t: "pub", room, data, alert } : { t: "pub", room, data });
  }
  pos(room: string, slot: string, data: string, until: number): void {
    this.send({ t: "pos", room, slot, data, until });
  }
  posoff(room: string, slot: string): void {
    this.send({ t: "posoff", room, slot });
  }
  close(room: string, admin: string): void {
    this.send({ t: "close", room, admin });
  }
  /** Cases MEDIC suivies en ce moment. */
  get medicCells(): string[] {
    return this.cells;
  }

  medsub(cells: string[]): void {
    if (cells.join() === this.cells.join()) return;
    this.cells = cells;
    this.raw({ t: "medsub", cells });
  }
  medpub(alert: MedicAlert, ctl: string): void {
    this.send({ t: "medpub", alert, ctl });
  }
  medupd(id: string, status: MedicStatus): void {
    this.send({ t: "medupd", id, status });
  }
  medcancel(id: string, ctl: string): void {
    this.send({ t: "medcancel", id, ctl });
  }
}
