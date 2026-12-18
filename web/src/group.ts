/*
 * Groupes chiffrés : création, invitation, entrée, envoi et réception
 * d'événements, positions, nouvelle clé à l'exclusion, salle d'attente.
 *
 * L'interface (app.js) reçoit des événements déjà déchiffrés et vérifiés.
 * Ici, aucune donnée lisible ne part vers le serveur.
 */
import * as C from "@essaim/crypto";
import { ORGA_ONLY, medicCells, type GroupEvent, type MedicAlert, type MedicStatus, type ServerFrame } from "@essaim/protocol";
import { PUBLIC_ORIGIN, RELAY_URL } from "./config";
import { Net } from "./net";
import type { Session } from "./vault";

/** Un groupe tel qu'il est rangé sur le téléphone. Les champs d'affichage sont gérés par app.js. */
export interface G {
  gid: string;
  key: string;
  /** Clé de la salle d'attente (groupes avec validation). */
  waitKey: string | null;
  /** Vrai tant que l'orga n'a pas accepté ma demande. */
  pending: boolean;
  orgaPk: string;
  /** Secret de l'orga pour fermer le salon sur le serveur. */
  admin: string | null;
  /** Mon emplacement de position (aléatoire, propre à ce groupe). */
  slot: string;
  since: Record<string, number>;
  seen: string[];
  roles: Record<string, string>;
  groupEnds: number;
  [k: string]: unknown;
}

/** Un événement à envoyer : son identifiant `e` est ajouté à l'envoi. */
export type NewEvent = GroupEvent extends infer T ? (T extends unknown ? Omit<T, "e"> & { e?: string } : never) : never;

/** Événement reçu, et qui l'a émis (clé publique de signature). */
export type Apply = (g: G, ev: GroupEvent, from: string, mine: boolean) => void;

export interface GroupUI {
  apply: Apply;
  pos(g: G, from: string, ev: Extract<GroupEvent, { k: "pos" }>, slot: string): void;
  posoff(g: G, from: string): void;
  /** Le salon a été fermé (fin de l'événement ou orga), ou on a été exclu. */
  gone(g: G, why: "closed" | "kicked" | "denied"): void;
  /** Demande acceptée : on est entré dans le groupe. */
  admitted(g: G): void;
  medic(a: MedicAlert): void;
  medicRm(id: string): void;
  online(on: boolean): void;
  /** Trames qui ne concernent pas les groupes (admin, événements publics). */
  other(f: ServerFrame): void;
  /** Nombre d'appareils branchés sur le salon du groupe. */
  count?(g: G, n: number): void;
}

const SEEN_MAX = 3000;

export class Groups {
  readonly me: C.Identity;
  readonly net: Net;
  /** Salon → groupe (salon principal et salle d'attente). */
  private byRoom = new Map<string, { g: G; wait: boolean }>();
  /** Emplacement de position → auteur, par groupe. */
  private slots = new Map<string, Map<string, string>>();

  constructor(private readonly s: Session, private readonly ui: GroupUI) {
    this.me = s.data.id;
    this.net = new Net(RELAY_URL, {
      frame: (f) => this.frame(f),
      state: (on) => ui.online(on),
      since: (room) => {
        const r = this.byRoom.get(room);
        return r ? r.g.since[room] ?? 0 : 0;
      },
    });
  }

  get list(): G[] {
    return this.s.data.groups as G[];
  }

  /** À l'ouverture : on reprend chaque groupe encore valable. */
  resume(): void {
    for (const g of [...this.list]) {
      if (g.groupEnds <= Date.now()) this.forget(g);
      else this.connect(g);
    }
  }

  /** Salons suivis (pour les notifications « appli fermée ») : identifiants opaques. */
  roomIds(): string[] {
    return [...this.byRoom.keys()];
  }

  isOrga(g: G, pk = this.me.signPk): boolean {
    return pk === g.orgaPk || g.roles[pk] === "coorga";
  }

  /* ---------- Salons ---------- */

  private room(key: string): C.RoomCreds {
    return C.roomCreds(key);
  }

  private connect(g: G): void {
    if (!g.pending) {
      const r = this.room(g.key);
      this.byRoom.set(r.room, { g, wait: false });
      this.net.join(r.room, r.token, g.groupEnds, g.admin ?? undefined);
    }
    // L'orga écoute la salle d'attente ; le nouveau venu y attend.
    if (g.waitKey && (g.pending || this.isOrga(g))) {
      const w = this.room(g.waitKey);
      this.byRoom.set(w.room, { g, wait: true });
      this.net.join(w.room, w.token, g.groupEnds);
    }
  }

  private disconnect(g: G): void {
    for (const [room, r] of [...this.byRoom]) if (r.g === g) {
      this.byRoom.delete(room);
      this.net.leave(room);
    }
  }

  /* ---------- Créer, inviter, rejoindre ---------- */

  create(init: Record<string, unknown> & { groupEnds: number; approve: boolean }): G {
    const g: G = {
      ...init,
      gid: C.randomId(9),
      key: C.newGroupKey(),
      waitKey: init.approve ? C.newGroupKey() : null,
      pending: false,
      orgaPk: this.me.signPk,
      admin: C.randomId(24),
      slot: C.randomId(12),
      since: {},
      seen: [],
      roles: {},
    };
    this.list.unshift(g);
    this.connect(g);
    this.s.save();
    return g;
  }

  inviteLink(g: G): string {
    const inv: C.Invite = { v: 1, k: g.waitKey ?? g.key, w: !!g.waitKey, o: g.orgaPk, n: String(g.gname ?? ""), e: g.groupEnds };
    return `${PUBLIC_ORIGIN}/r#${C.encodeInvite(inv)}`;
  }

  static parseInvite(text: string): C.Invite | null {
    const i = text.indexOf("#");
    return C.decodeInvite(i >= 0 ? text.slice(i + 1) : text.trim());
  }

  /** Retrouve un groupe déjà présent pour cette invitation. */
  findByInvite(inv: C.Invite): G | undefined {
    return this.list.find((g) => g.key === inv.k || g.waitKey === inv.k);
  }

  join(inv: C.Invite, init: Record<string, unknown>): G {
    const g: G = {
      ...init,
      gid: C.randomId(9),
      key: inv.w ? "" : inv.k,
      waitKey: inv.w ? inv.k : null,
      pending: inv.w,
      orgaPk: inv.o,
      admin: null,
      slot: C.randomId(12),
      since: {},
      seen: [],
      roles: {},
      groupEnds: inv.e,
    };
    this.list.unshift(g);
    this.connect(g);
    if (inv.w) this.emitWait(g, { k: "ask", name: this.myName(), boxPk: this.me.boxPk });
    this.s.save();
    return g;
  }

  private myName(): string {
    return this.s.data.prof.name.trim() || "Sans pseudo";
  }

  /* ---------- Émettre ---------- */

  /** Envoie un événement au groupe, et l'applique tout de suite chez soi. */
  emit(g: G, ev: NewEvent): void {
    if (g.pending || !g.key) return;
    const full = { ...ev, e: ev.e ?? C.randomId() } as GroupEvent;
    const { room } = this.room(g.key);
    this.markSeen(g, full.e);
    this.ui.apply(g, full, this.me.signPk, true);
    // Ping ou appel à l'aide : marqué urgent pour la notification « appli fermée » (le contenu reste chiffré).
    const alert = full.k === "msg" && (!!full.m.ping || full.m.st === "help");
    this.net.pub(room, C.seal(g.key, room, this.me, JSON.stringify(full)), alert);
    this.s.save();
  }

  emitWait(g: G, ev: NewEvent): void {
    if (!g.waitKey) return;
    const full = { ...ev, e: C.randomId() } as GroupEvent;
    const { room } = this.room(g.waitKey);
    this.markSeen(g, full.e);
    this.net.pub(room, C.seal(g.waitKey, room, this.me, JSON.stringify(full)));
  }

  sharePos(g: G, at: [number, number], hd: number | null, until: number): void {
    if (g.pending || !g.key) return;
    const { room } = this.room(g.key);
    const ev = { e: C.randomId(6), k: "pos", at, hd, until, t: Date.now() };
    this.net.pos(room, g.slot, C.seal(g.key, room, this.me, JSON.stringify(ev)), until);
  }

  shareOff(g: G): void {
    if (g.pending || !g.key) return;
    this.net.posoff(this.room(g.key).room, g.slot);
  }

  /** L'orga accepte un nouveau venu : la clé du groupe lui est scellée, à lui seul. */
  admit(g: G, pk: string, boxPk: string): void {
    this.emitWait(g, { k: "admit", pk, key: C.sealFor(boxPk, g.key) });
  }

  deny(g: G, pk: string): void {
    this.emitWait(g, { k: "deny", pk });
  }

  /**
   * Exclure (ou renouveler la clé) : nouvelle clé scellée pour chaque membre
   * restant, annoncée dans l'ancien salon, puis tout le monde change de salon.
   */
  rekey(g: G, kickPk: string, ban: boolean, name: string, keep: { pk: string; boxPk: string }[]): void {
    const k2 = C.newGroupKey();
    const keys: Record<string, string> = {};
    for (const m of keep) if (m.pk !== kickPk && m.boxPk) keys[m.pk] = C.sealFor(m.boxPk, k2);
    this.emit(g, { k: "kick", pk: kickPk, ban, name, keys });
    this.switchKey(g, k2);
  }

  /** Nouvelle salle d'attente (le lien précédent ne marche plus). */
  newWaitKey(g: G): void {
    if (!g.waitKey) return;
    const old = this.room(g.waitKey).room;
    this.byRoom.delete(old);
    this.net.leave(old);
    g.waitKey = C.newGroupKey();
    this.connect(g);
    this.s.save();
  }

  private switchKey(g: G, k2: string): void {
    const old = this.room(g.key).room;
    this.byRoom.delete(old);
    this.net.leave(old);
    this.shareOffRoom(old, g.slot);
    g.key = k2;
    g.slot = C.randomId(12);
    this.connect(g);
    this.s.save();
    this.emit(g, { k: "hello", name: this.myName(), boxPk: this.me.boxPk, ...(g.myContact ? { contact: this.s.data.prof.contact } : {}) });
  }

  private shareOffRoom(room: string, slot: string): void {
    this.net.posoff(room, slot);
  }

  /** Fin du groupe pour tout le monde (orga). */
  end(g: G): void {
    this.emit(g, { k: "end" });
    const { room } = this.room(g.key);
    if (g.admin) this.net.close(room, g.admin);
    this.forget(g);
  }

  /** Quitter le groupe (les autres le voient partir). */
  leave(g: G): void {
    if (!g.pending) {
      this.shareOff(g);
      this.emit(g, { k: "bye" });
    }
    this.forget(g);
  }

  /** Efface le groupe de ce téléphone. */
  forget(g: G): void {
    if (!g.pending && g.key) this.shareOff(g);
    this.disconnect(g);
    const i = this.list.indexOf(g);
    if (i >= 0) this.list.splice(i, 1);
    this.slots.delete(g.gid);
    this.s.save();
  }

  /* ---------- Recevoir ---------- */

  private markSeen(g: G, e: string): boolean {
    if (g.seen.includes(e)) return false;
    g.seen.push(e);
    if (g.seen.length > SEEN_MAX) g.seen.splice(0, g.seen.length - SEEN_MAX);
    return true;
  }

  private frame(f: ServerFrame): void {
    switch (f.t) {
      case "joined": {
        const r = this.byRoom.get(f.room);
        if (r) for (const p of f.pos) this.onPos(r.g, f.room, p.slot, p.data);
        return;
      }
      case "msg": {
        const r = this.byRoom.get(f.room);
        if (!r) return;
        r.g.since[f.room] = Math.max(r.g.since[f.room] ?? 0, f.seq);
        this.onMsg(r.g, f.room, r.wait, f.data);
        this.s.save();
        return;
      }
      case "pos": {
        const r = this.byRoom.get(f.room);
        if (r && !r.wait) this.onPos(r.g, f.room, f.slot, f.data);
        return;
      }
      case "count": {
        const r = this.byRoom.get(f.room);
        if (r && !r.wait) this.ui.count?.(r.g, f.n);
        return;
      }
      case "posoff": {
        const r = this.byRoom.get(f.room);
        const from = r && this.slots.get(r.g.gid)?.get(f.slot);
        if (r && from) this.ui.posoff(r.g, from);
        return;
      }
      case "closed": {
        const r = this.byRoom.get(f.room);
        if (r && !r.wait) {
          this.forget(r.g);
          this.ui.gone(r.g, "closed");
        }
        return;
      }
      case "err": {
        // Erreur d'un salon de groupe : rien à faire de plus ici. Les autres vont à l'appli.
        if (!f.room) this.ui.other(f);
        return;
      }
      case "med":
        return this.ui.medic(f.alert);
      case "medrm":
        return this.ui.medicRm(f.id);
      default:
        return this.ui.other(f);
    }
  }

  private onPos(g: G, room: string, slot: string, data: string): void {
    const o = C.open(g.key, room, data);
    if (!o || o.from === this.me.signPk) return;
    let ev: GroupEvent;
    try {
      ev = JSON.parse(o.body);
    } catch {
      return;
    }
    if (ev.k !== "pos") return;
    let m = this.slots.get(g.gid);
    if (!m) this.slots.set(g.gid, (m = new Map()));
    m.set(slot, o.from);
    this.ui.pos(g, o.from, ev, slot);
  }

  private onMsg(g: G, room: string, wait: boolean, data: string): void {
    const key = wait ? g.waitKey : g.key;
    if (!key) return;
    const o = C.open(key, room, data);
    if (!o) return;
    let ev: GroupEvent;
    try {
      ev = JSON.parse(o.body);
    } catch {
      return;
    }
    if (!ev || typeof ev.e !== "string" || !this.markSeen(g, ev.e)) return;
    const mine = o.from === this.me.signPk;
    if (ORGA_ONLY.has(ev.k) && !this.isOrga(g, o.from)) return;

    if (wait) {
      if (ev.k === "admit" && ev.pk === this.me.signPk && g.pending) {
        const k = C.openSealed(this.me, ev.key);
        if (!k) return;
        this.disconnect(g);
        g.key = k;
        g.pending = false;
        this.connect(g);
        this.s.save();
        this.emit(g, { k: "hello", name: this.myName(), boxPk: this.me.boxPk });
        this.ui.admitted(g);
        return;
      }
      if (ev.k === "deny" && ev.pk === this.me.signPk && g.pending) {
        this.forget(g);
        this.ui.gone(g, "denied");
        return;
      }
      if (ev.k === "ask" || ev.k === "admit" || ev.k === "deny") this.ui.apply(g, ev, o.from, mine);
      return;
    }

    if (ev.k === "kick") {
      if (ev.pk === this.me.signPk) {
        this.forget(g);
        this.ui.gone(g, "kicked");
        return;
      }
      this.ui.apply(g, ev, o.from, mine);
      const sealed = ev.keys[this.me.signPk];
      const k2 = sealed ? C.openSealed(this.me, sealed) : null;
      if (k2 && k2 !== g.key) this.switchKey(g, k2);
      return;
    }
    if (ev.k === "end") {
      this.ui.apply(g, ev, o.from, mine);
      this.forget(g);
      this.ui.gone(g, "closed");
      return;
    }
    this.ui.apply(g, ev, o.from, mine);
  }

  /* ---------- MEDIC (public) ---------- */

  medicWatch(at: [number, number]): void {
    this.net.medsub(medicCells(at[0], at[1]));
  }

  medicSend(at: [number, number], note: string): string {
    const id = C.randomId(9);
    const ctl = C.randomId(18);
    this.s.data.myMedics[id] = ctl;
    this.s.save();
    this.net.medpub({ id, at, t: Date.now(), note, status: "open" }, ctl);
    this.medicWatch(at);
    return id;
  }

  medicUpdate(id: string, status: MedicStatus): void {
    this.net.medupd(id, status);
  }

  medicCancel(id: string): void {
    const ctl = this.s.data.myMedics[id];
    if (ctl) this.net.medcancel(id, ctl);
    delete this.s.data.myMedics[id];
    this.s.save();
  }
}
