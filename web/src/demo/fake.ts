/*
 * DÉMO — fausse couche réseau. Elle remplace Groups/Net : tout reste dans la
 * page, rien ne part vers le serveur. Les événements émis par l'appli sont
 * appliqués localement, et un petit « serveur d'événements publics »
 * simulé répond aux demandes (fiche, chat, signalements, je participe).
 */
import type { EvFull, EvSummary } from "@essaim/protocol";
import type { Session } from "../vault";
import { PUBLIC_ORIGIN } from "../config";

type Any = Record<string, any>;
const rid = (): string => Math.random().toString(36).slice(2, 11);

export class FakeNet {
  medicCells: string[] = [];
  /** Événement public simulé (rempli par la simulation). */
  ev: EvFull | null = null;
  going = new Set<string>();

  constructor(private readonly ui: Any) {}

  summary(): EvSummary[] {
    if (!this.ev) return [];
    const { id, title, desc, start, ends, n, at, city } = this.ev;
    return [{ id, title, desc, start, ends, n, at, city, going: this.ev.going + this.going.size, draft: false }];
  }
  pushList(): void {
    this.ui.other({ t: "evs", list: this.summary() });
  }
  full(): EvFull {
    return { ...(this.ev as EvFull), going: (this.ev as EvFull).going + this.going.size };
  }

  frame(f: Any): boolean {
    const E = this.ev;
    if (!E) return true;
    switch (f.t) {
      case "evjoin":
        setTimeout(() => this.ui.other({ t: "evstate", ev: this.full() }), 150);
        break;
      case "evpeek":
        setTimeout(() => this.ui.other({ t: "evpreview", ev: { ...this.full(), chat: [], sigs: [] } }), 150);
        break;
      case "evmsg": {
        const m = { id: rid(), t: Date.now(), who: f.who, txt: f.txt, pid: f.pid, admin: false };
        E.chat.push(m);
        setTimeout(() => this.ui.other({ t: "evmsg", id: E.id, m }), 100);
        break;
      }
      case "evsig": {
        E.sigs.push({ id: f.sid, type: f.type, at: f.at, t: Date.now(), exp: Date.now() + 15 * 60_000, conf: 1, by: "PARTICIPANT" });
        setTimeout(() => this.ui.other({ t: "evsigs", id: E.id, sigs: E.sigs }), 100);
        break;
      }
      case "evsigconf": {
        const s = E.sigs.find((x) => x.id === f.sid);
        if (s) {
          s.conf++;
          s.exp = Math.max(s.exp, Date.now() + 15 * 60_000);
        }
        setTimeout(() => this.ui.other({ t: "evsigs", id: E.id, sigs: E.sigs }), 100);
        break;
      }
      case "evsiggone":
        E.sigs = E.sigs.filter((x) => x.id !== f.sid);
        setTimeout(() => this.ui.other({ t: "evsigs", id: E.id, sigs: E.sigs }), 100);
        break;
      case "evgo":
        if (f.on) this.going.add(f.pid);
        else this.going.delete(f.pid);
        setTimeout(() => this.pushList(), 100);
        break;
      default:
        break;
    }
    return true;
  }
  wake(): void {}
  medsub(): void {}
}

export class FakeGroups {
  readonly me: Any;
  readonly net: FakeNet;
  private readonly s: Session;
  private readonly ui: Any;

  constructor(s: Session, ui: Any) {
    this.s = s;
    this.ui = ui;
    this.me = s.data.id;
    this.net = new FakeNet(ui);
  }

  get list(): Any[] {
    return this.s.data.groups as Any[];
  }

  resume(): void {}
  isOrga(g: Any, pk: string = this.me.signPk): boolean {
    return pk === g.orgaPk || g.roles?.[pk] === "coorga";
  }

  private make(init: Any, orgaPk: string): Any {
    const g = { ...init, gid: rid(), key: "demo", waitKey: null, pending: false, orgaPk, admin: null, slot: rid(), since: {}, seen: [], roles: init.roles ?? {} };
    this.list.unshift(g);
    return g;
  }
  create(init: Any): Any {
    return this.make(init, this.me.signPk);
  }
  join(_inv: Any, init: Any): Any {
    return this.make(init, "orga-" + rid());
  }
  findByInvite(): undefined {
    return undefined;
  }
  inviteLink(): string {
    return PUBLIC_ORIGIN + "/demo/#lien-de-demonstration";
  }

  emit(g: Any, ev: Any): void {
    const full = { ...ev, e: ev.e ?? rid() };
    this.ui.apply(g, full, this.me.signPk, true);
  }
  emitWait(): void {}
  sharePos(): void {}
  shareOff(): void {}
  admit(g: Any, pk: string): void {
    const q = (g.reqs ?? []).find((x: Any) => x.pk === pk);
    this.ui.apply(g, { e: rid(), k: "hello", name: q ? q.name : "Membre", boxPk: "" }, pk, false);
  }
  deny(): void {}
  rekey(g: Any, pk: string, ban: boolean, name: string): void {
    this.emit(g, { k: "kick", pk, ban, name, keys: {} });
  }
  newWaitKey(): void {}
  end(g: Any): void {
    this.emit(g, { k: "end" });
    this.forget(g);
  }
  leave(g: Any): void {
    this.forget(g);
  }
  forget(g: Any): void {
    const i = this.list.indexOf(g);
    if (i >= 0) this.list.splice(i, 1);
  }
  roomIds(): string[] {
    return [];
  }
  medicWatch(): void {}
  medicSend(at: [number, number], note: string): string {
    const id = rid();
    (this.s.data.myMedics as Any)[id] = "demo";
    setTimeout(() => this.ui.medic({ id, at, t: Date.now(), note, status: "open" }), 100);
    // Un medic simulé répond, puis arrive.
    setTimeout(() => this.ui.medic({ id, at, t: Date.now(), note, status: "enroute" }), 6000);
    setTimeout(() => this.ui.medic({ id, at, t: Date.now(), note, status: "onsite" }), 20000);
    return id;
  }
  medicUpdate(): void {}
  medicCancel(id: string): void {
    this.ui.medicRm(id);
  }
}
