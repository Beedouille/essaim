/*
 * ESSAIM — relais temps réel.
 *
 * Ce que ce module garde, et seulement en mémoire vive :
 *  - pour chaque salon : l'empreinte du jeton d'accès, la date de fin,
 *    des paquets chiffrés illisibles pour lui (boîte aux lettres limitée),
 *    et UNE dernière position chiffrée par membre, avec sa date d'expiration ;
 *  - les alertes MEDIC publiques (sans nom), le temps de leur vie.
 * Il n'écrit rien sur disque, ne journalise ni IP, ni salon, ni contenu.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { Admins, newNonce, type Admin } from "./admins.js";
import { Events } from "./events.js";
import { Users } from "./users.js";
import { Push } from "./push.js";
import {
  LIMITS,
  MEDIC_ORDER,
  medicCell,
  parseClient,
  type ErrCode,
  type MedicAlert,
  type ServerFrame,
} from "@essaim/protocol";

/** Ce dont le relais a besoin d'une connexion : envoyer, et fermer. */
export interface Conn {
  send(text: string): void;
  close(): void;
  /** Adresse IP (mémoire vive seulement, pour les limites anti-saturation). */
  ip?: string;
}

/** Compteurs par adresse IP : en mémoire vive, oubliés au bout d'une heure, jamais écrits. */
interface IpUse {
  conns: number;
  rooms: number[];
  regs: number[];
  seen: number;
}

interface Room {
  tokenHash: Buffer;
  adminHash: Buffer | null;
  ends: number;
  seq: number;
  mail: { seq: number; data: string }[];
  mailBytes: number;
  pos: Map<string, { data: string; until: number }>;
  conns: Set<Conn>;
}

interface Alert {
  alert: MedicAlert;
  ctlHash: Buffer;
  doneAt: number | null;
}

interface ConnState {
  /** Défi à signer pour se connecter en admin. */
  nonce: string;
  admin: Admin | null;
  /** Compte organisateur connecté sur cette connexion. */
  user: string | null;
  /** Pseudos réservés depuis cette connexion (3 au plus). */
  regs: number;
  rooms: Set<string>;
  cells: Set<string>;
  bucket: number;
  last: number;
  /** Seau d'octets (débit). */
  bytes: number;
}

const hash = (s: string): Buffer => createHash("sha256").update(s).digest();
const same = (a: Buffer, b: Buffer): boolean => a.length === b.length && timingSafeEqual(a, b);

export class Relay {
  readonly rooms = new Map<string, Room>();
  readonly alerts = new Map<string, Alert>();
  /** Pour les tests et le suivi : octets en boîte aux lettres. */
  mailBytes(): number {
    return this.mailTotal;
  }
  private readonly conns = new Map<Conn, ConnState>();
  private readonly ips = new Map<string, IpUse>();
  /** Octets gardés dans toutes les boîtes aux lettres. */
  private mailTotal = 0;
  readonly admins: Admins;
  readonly users: Users;
  readonly events: Events;
  readonly push: Push;

  constructor(
    private readonly now: () => number = Date.now,
    opts: { admins?: Admins; users?: Users; eventsFile?: string | null; push?: Push } = {},
  ) {
    this.admins = opts.admins ?? new Admins(null);
    this.users = opts.users ?? new Users(null, now);
    this.push = opts.push ?? new Push(null, { now });
    this.events = new Events(
      () => this.conns.keys(),
      now,
      (c) => {
        const st = this.conns.get(c as Conn);
        return { admin: !!st?.admin, user: st?.user ?? null };
      },
      opts.eventsFile ?? null,
    );
  }

  /* ---------- Connexions ---------- */

  private ipUse(c: Conn): IpUse | null {
    if (!c.ip) return null;
    let u = this.ips.get(c.ip);
    if (!u) this.ips.set(c.ip, (u = { conns: 0, rooms: [], regs: [], seen: this.now() }));
    u.seen = this.now();
    return u;
  }

  open(c: Conn): void {
    const u = this.ipUse(c);
    if (u && u.conns >= LIMITS.ipConns) {
      try {
        c.close();
      } catch {
        /* déjà fermée */
      }
      return;
    }
    if (u) u.conns++;
    const nonce = newNonce();
    this.conns.set(c, { nonce, admin: null, user: null, regs: 0, rooms: new Set(), cells: new Set(), bucket: LIMITS.framesPerSec, last: this.now(), bytes: LIMITS.bytesBurst });
    this.out(c, { t: "hi", nonce, vapid: this.push.publicKey });
    this.events.hello(c);
  }

  gone(c: Conn): void {
    const st = this.conns.get(c);
    if (!st) return;
    for (const r of st.rooms) {
      const room = this.rooms.get(r);
      if (room?.conns.delete(c)) this.count(r, room);
    }
    this.conns.delete(c);
    const u = c.ip ? this.ips.get(c.ip) : undefined;
    if (u) u.conns = Math.max(0, u.conns - 1);
    this.events.gone(c);
    this.push.gone(c);
  }

  /** Déconnecte un compte partout (supprimé ou banni). */
  private kickUser(id: string, why: "deleted" | "banned"): void {
    for (const [conn, s2] of this.conns) if (s2.user === id) {
      s2.user = null;
      this.out(conn, { t: "userout", why });
      this.events.hello(conn);
    }
  }

  private out(c: Conn, f: ServerFrame): void {
    try {
      c.send(JSON.stringify(f));
    } catch {
      /* connexion déjà fermée */
    }
  }

  /** Annonce au salon combien d'appareils y sont branchés. */
  private count(id: string, room: Room): void {
    this.toRoom(room, { t: "count", room: id, n: room.conns.size });
  }

  private err(c: Conn, code: ErrCode, room?: string): void {
    this.out(c, room ? { t: "err", code, room } : { t: "err", code });
  }

  private toRoom(room: Room, f: ServerFrame, except?: Conn): void {
    const s = JSON.stringify(f);
    for (const c of room.conns) if (c !== except) {
      try {
        c.send(s);
      } catch {
        /* ignorée */
      }
    }
  }

  /** Limite de débit : seaux de trames (30/s) et d'octets (300 ko/s, réserve de 7 Mo). */
  private allow(st: ConnState, size: number): boolean {
    const t = this.now();
    const dt = (t - st.last) / 1000;
    st.bucket = Math.min(LIMITS.framesPerSec * 2, st.bucket + dt * LIMITS.framesPerSec);
    st.bytes = Math.min(LIMITS.bytesBurst, st.bytes + dt * LIMITS.bytesPerSec);
    st.last = t;
    if (st.bucket < 1 || st.bytes < size) return false;
    st.bucket -= 1;
    st.bytes -= size;
    return true;
  }

  /** Mémoire totale dépassée : on retire les plus vieux messages des plus gros salons. */
  private trimMail(): void {
    while (this.mailTotal > LIMITS.totalMailBytes) {
      let big: Room | null = null;
      for (const r of this.rooms.values()) if (!big || r.mailBytes > big.mailBytes) big = r;
      const x = big?.mail.shift();
      if (!big || !x) break;
      big.mailBytes -= x.data.length;
      this.mailTotal -= x.data.length;
    }
  }

  /* ---------- Trames ---------- */

  handle(c: Conn, raw: string): void {
    const st = this.conns.get(c);
    if (!st) return;
    if (raw.length > LIMITS.frameBytes + 2000) return this.err(c, "too-big");
    if (!this.allow(st, raw.length)) return this.err(c, "too-fast");
    const f = parseClient(raw);
    if (!f) return this.err(c, "bad-frame");
    const t = this.now();

    switch (f.t) {
      case "ping":
        return this.out(c, { t: "pong" });

      case "join": {
        let room = this.rooms.get(f.room);
        if (room && room.ends <= t) {
          this.closeRoom(f.room);
          room = undefined;
        }
        const th = hash(f.token);
        if (!st.rooms.has(f.room) && st.rooms.size >= LIMITS.roomsPerConn) return this.err(c, "too-many-rooms", f.room);
        if (!room) {
          if (f.ends <= t) return this.err(c, "expired", f.room);
          if (this.rooms.size >= LIMITS.maxRooms) return this.err(c, "too-many-rooms", f.room);
          const u = this.ipUse(c);
          if (u) {
            u.rooms = u.rooms.filter((x) => t - x < 10 * 60_000);
            if (u.rooms.length >= LIMITS.ipNewRooms) return this.err(c, "too-fast", f.room);
            u.rooms.push(t);
          }
          room = {
            tokenHash: th,
            adminHash: f.admin ? hash(f.admin) : null,
            ends: Math.min(f.ends, t + LIMITS.roomMaxMs),
            seq: 0,
            mail: [],
            mailBytes: 0,
            pos: new Map(),
            conns: new Set(),
          };
          this.rooms.set(f.room, room);
        } else if (!same(room.tokenHash, th)) {
          return this.err(c, "bad-token", f.room);
        } else if (!room.adminHash && f.admin) {
          room.adminHash = hash(f.admin);
        }
        st.rooms.add(f.room);
        const added = !room.conns.has(c);
        room.conns.add(c);
        const pos = [...room.pos].filter(([, p]) => p.until > t).map(([slot, p]) => ({ slot, data: p.data }));
        this.out(c, { t: "joined", room: f.room, seq: room.seq, pos });
        const since = f.since ?? 0;
        for (const m of room.mail) if (m.seq > since) this.out(c, { t: "msg", room: f.room, seq: m.seq, data: m.data });
        if (added) this.count(f.room, room);
        else this.out(c, { t: "count", room: f.room, n: room.conns.size });
        return;
      }

      case "leave": {
        st.rooms.delete(f.room);
        const lr = this.rooms.get(f.room);
        if (lr?.conns.delete(c)) this.count(f.room, lr);
        return;
      }

      case "pub": {
        const room = this.member(c, st, f.room);
        if (!room) return;
        room.seq += 1;
        room.mail.push({ seq: room.seq, data: f.data });
        room.mailBytes += f.data.length;
        this.mailTotal += f.data.length;
        while (room.mail.length > LIMITS.mailboxCount || room.mailBytes > LIMITS.mailboxBytes) {
          const x = room.mail.shift();
          if (!x) break;
          room.mailBytes -= x.data.length;
          this.mailTotal -= x.data.length;
        }
        this.trimMail();
        this.push.roomActivity(f.room, c, !!f.alert);
        return this.toRoom(room, { t: "msg", room: f.room, seq: room.seq, data: f.data });
      }

      case "pos": {
        const room = this.member(c, st, f.room);
        if (!room) return;
        const until = Math.min(f.until, room.ends);
        if (until <= t) return;
        if (!room.pos.has(f.slot) && room.pos.size >= LIMITS.posPerRoom) {
          for (const [slot, p] of room.pos) if (p.until <= t) room.pos.delete(slot);
          if (room.pos.size >= LIMITS.posPerRoom) return this.err(c, "too-many-rooms", f.room);
        }
        room.pos.set(f.slot, { data: f.data, until });
        return this.toRoom(room, { t: "pos", room: f.room, slot: f.slot, data: f.data }, c);
      }

      case "posoff": {
        const room = this.member(c, st, f.room);
        if (!room) return;
        room.pos.delete(f.slot);
        return this.toRoom(room, { t: "posoff", room: f.room, slot: f.slot }, c);
      }

      case "close": {
        const room = this.rooms.get(f.room);
        if (!room) return;
        if (!room.adminHash || !same(room.adminHash, hash(f.admin))) return this.err(c, "forbidden", f.room);
        return this.closeRoom(f.room);
      }

      case "medsub": {
        st.cells = new Set(f.cells);
        for (const a of this.alerts.values()) if (a.alert.cell && st.cells.has(a.alert.cell)) this.out(c, { t: "med", alert: a.alert });
        return;
      }

      case "medpub": {
        if (this.alerts.has(f.alert.id)) return this.err(c, "forbidden");
        const alert: MedicAlert = {
          id: f.alert.id,
          at: f.alert.at,
          t,
          note: f.alert.note.slice(0, 300),
          status: "open",
          resp: null,
          cell: medicCell(f.alert.at[0], f.alert.at[1]),
        };
        this.alerts.set(alert.id, { alert, ctlHash: hash(f.ctl), doneAt: null });
        if (alert.cell) this.push.medic(alert.cell, c);
        return this.toCell(alert);
      }

      case "medupd": {
        const a = this.alerts.get(f.id);
        if (!a) return;
        if (MEDIC_ORDER.indexOf(f.status) <= MEDIC_ORDER.indexOf(a.alert.status)) return;
        a.alert.status = f.status;
        if (f.status === "ok") a.doneAt = t;
        return this.toCell(a.alert);
      }

      case "pushsub":
        return this.push.register(c, f.sub, f.rooms, f.cells);

      /* ----- Administrateurs ----- */
      case "admin": {
        const a = this.admins.check(f.id, st.nonce, f.sig);
        if (!a) return this.err(c, "forbidden");
        st.admin = a;
        this.out(c, { t: "adminok", id: a.id, root: a.root });
        // Les brouillons deviennent visibles pour cet admin.
        return this.events.hello(c);
      }
      case "adminadd":
      case "admindel":
      case "adminlist": {
        if (!st.admin?.root) return this.err(c, "forbidden");
        if (f.t === "adminadd" && !this.admins.add(f.id, f.pk)) return this.err(c, "forbidden");
        if (f.t === "admindel") {
          if (!this.admins.remove(f.id)) return this.err(c, "forbidden");
          for (const s2 of this.conns.values()) if (s2.admin?.id === f.id) s2.admin = null;
        }
        return this.out(c, { t: "admins", list: this.admins.all() });
      }
      case "adminpw": {
        if (!st.admin || st.admin.root) return this.err(c, "forbidden");
        this.admins.setPk(st.admin.id, f.pk);
        return this.out(c, { t: "adminok", id: st.admin.id, root: false });
      }
      /* ----- Comptes organisateurs ----- */
      case "userreg": {
        if (st.regs >= 3) return this.err(c, "limit");
        const ipu = this.ipUse(c);
        if (ipu) {
          ipu.regs = ipu.regs.filter((x) => t - x < 3600_000);
          if (ipu.regs.length >= LIMITS.ipRegs) return this.err(c, "limit");
        }
        const r = this.users.register(f.id, f.pk, st.nonce, f.sig);
        if (r !== "ok") return this.err(c, r === "reserved" ? "taken" : r);
        st.regs++;
        ipu?.regs.push(t);
        st.user = f.id;
        this.out(c, { t: "userok", id: f.id });
        return this.events.hello(c);
      }
      case "userlogin": {
        const r = this.users.login(f.id, st.nonce, f.sig);
        if (!r.ok) return this.err(c, r.code);
        if (r.user.banned) return this.err(c, "banned");
        st.user = r.user.id;
        this.out(c, { t: "userok", id: r.user.id });
        return this.events.hello(c);
      }
      case "userpw": {
        if (!st.user || !this.users.setPk(st.user, f.pk, st.nonce, f.sig)) return this.err(c, "forbidden");
        return this.out(c, { t: "userok", id: st.user });
      }
      case "userout": {
        st.user = null;
        this.out(c, { t: "userout", why: "logout" });
        return this.events.hello(c);
      }
      case "userdel": {
        if (!st.user) return this.err(c, "forbidden");
        const id = st.user;
        this.users.remove(id);
        return this.kickUser(id, "deleted");
      }
      case "userlist":
      case "userban": {
        if (!st.admin?.root) return this.err(c, "forbidden");
        if (f.t === "userban") {
          if (!this.users.ban(f.id, f.on)) return this.err(c, "unknown");
          if (f.on) this.kickUser(f.id, "banned");
        }
        const q = f.t === "userlist" ? f.q : "";
        return this.out(c, { t: "users", list: this.users.search(q).map((u) => ({ id: u.id, t: u.t, banned: u.banned, events: this.events.countOwned(u.id) })) });
      }
      /* ----- Événements publics ----- */
      case "evfind":
      case "evknow":
      case "evcreate":
      case "evset":
      case "evend":
      case "evjoin":
      case "evleave":
      case "evmsg":
      case "evsig":
      case "evsigconf":
      case "evsiggone":
      case "evdel":
      case "evmute":
      case "evcell":
      case "evpeek":
      case "evgo":
      case "evwatch":
      case "evmuffle":
      case "evban":
        return this.events.handle(c, f, st.admin?.id ?? null);

      case "medcancel": {
        const a = this.alerts.get(f.id);
        if (!a || !same(a.ctlHash, hash(f.ctl))) return this.err(c, "forbidden");
        this.alerts.delete(f.id);
        return this.toCellRm(a.alert);
      }
    }
  }

  private member(c: Conn, st: ConnState, id: string): Room | null {
    const room = this.rooms.get(id);
    if (!room || !st.rooms.has(id)) {
      this.err(c, "not-joined", id);
      return null;
    }
    return room;
  }

  private toCell(a: MedicAlert): void {
    const s = JSON.stringify({ t: "med", alert: a } satisfies ServerFrame);
    for (const [c, st] of this.conns) if (a.cell && st.cells.has(a.cell)) {
      try {
        c.send(s);
      } catch {
        /* ignorée */
      }
    }
  }

  private toCellRm(a: MedicAlert): void {
    const s = JSON.stringify({ t: "medrm", id: a.id } satisfies ServerFrame);
    for (const [c, st] of this.conns) if (a.cell && st.cells.has(a.cell)) {
      try {
        c.send(s);
      } catch {
        /* ignorée */
      }
    }
  }

  /** Efface un salon : boîte aux lettres, positions, tout. */
  closeRoom(id: string): void {
    const room = this.rooms.get(id);
    if (!room) return;
    this.toRoom(room, { t: "closed", room: id });
    for (const c of room.conns) this.conns.get(c)?.rooms.delete(id);
    this.mailTotal -= room.mailBytes;
    room.mail.length = 0;
    room.mailBytes = 0;
    room.pos.clear();
    this.rooms.delete(id);
    this.push.roomClosed(id);
  }

  /** Passe régulièrement : efface tout ce qui a expiré. */
  sweep(): void {
    const t = this.now();
    for (const [ip, u] of this.ips) if (u.conns === 0 && t - u.seen > 3600_000) this.ips.delete(ip);
    this.events.sweep();
    this.push.sweep();
    for (const [id, room] of this.rooms) {
      if (room.ends <= t) {
        this.closeRoom(id);
        continue;
      }
      for (const [slot, p] of room.pos) if (p.until <= t) {
        room.pos.delete(slot);
        this.toRoom(room, { t: "posoff", room: id, slot });
      }
    }
    for (const [id, a] of this.alerts) {
      const old = t - a.alert.t > LIMITS.medicMs;
      const done = a.doneAt !== null && t - a.doneAt > LIMITS.medicDoneMs;
      if (old || done) {
        this.alerts.delete(id);
        this.toCellRm(a.alert);
      }
    }
  }
}
