/*
 * ESSAIM — événements publics (manifs globales).
 *
 * Contrairement aux groupes, tout est PUBLIC et en clair : trajet, horaires,
 * infos, signalements et chat se lisent par tous les participants.
 * Tout reste en mémoire vive et s'efface à la fin de l'événement.
 *
 * Carte du cortège : chaque volontaire envoie seulement sa case de ~150 m,
 * sans pseudo ni identifiant. On ne publie que les cases où se trouvent au
 * moins 5 personnes, et on oublie une case 2 min après son dernier envoi.
 *
 * Planification : un événement peut être préparé des jours à l'avance, en
 * brouillon (visible des seuls admins), puis publié. Pour survivre à un
 * redémarrage, ses infos publiques (titre, dates, trajet, ralliements,
 * horaires, infos) sont gardées dans /data/events.json jusqu'à sa fin.
 * Le chat et les signalements, eux, restent en mémoire vive seulement.
 */
import { randomBytes } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { EV_LIMITS, type ClientFrame, type EvFull, type EvMsg, type EvSig, type EvSummary, type EvWatch, type ServerFrame } from "@essaim/protocol";

const SIG_LIFE = 15 * 60_000;

export interface EvConn {
  send(text: string): void;
}

type Frame<T extends ClientFrame["t"]> = Extract<ClientFrame, { t: T }>;

interface Ev {
  full: Omit<EvFull, "n" | "going">;
  members: Set<EvConn>;
  muted: Set<string>;
  /** Carte du cortège : connexion → case et heure du dernier envoi. */
  crowd: Map<EvConn, { cell: string; t: number }>;
  /** Confirmations « toujours là » : signalement → participants. */
  confs: Map<string, Set<string>>;
  /** « Je participe » : identifiants propres à l'événement (on ne garde que ça, pour compter). */
  going: Set<string>;
  /* ----- Anti-abus (mémoire vive, effacé avec l'événement) ----- */
  /** Votes « plus là » : signalement → participants. */
  gones: Map<string, Set<string>>;
  /** Pour chaque vote « plus là » : nombre de confirmations au moment du vote. */
  goneAt: Map<string, Map<string, number>>;
  /** Réputation par participant (identifiant propre à l'événement). */
  rep: Map<string, Rep>;
  banned: Set<string>;
  /** Connexion → participant (pour le prévenir s'il passe en sourdine). */
  who: Map<EvConn, string>;
  /** « Je participe » venus de comptes organisateurs (seuil des 15). Identifiants propres à l'événement, sans pseudo. */
  goingReg: Set<string>;
  /** Connexions qui connaissent l'événement (lien ouvert, « je participe ») : il apparaît dans leur liste même non listé. */
  known: Set<EvConn>;
}

interface Rep {
  who: string;
  sigs: number;
  falseSig: number;
  gones: number;
  badGone: number;
  muffled: boolean;
}

/*
 * Règles anti-abus des signalements publics (sans jamais montrer de fausses
 * informations à personne) :
 *  - « plus là » est un vote : le signalement disparaît quand au moins 2
 *    participants l'ont voté ET qu'ils sont au moins aussi nombreux que ceux
 *    qui l'ont confirmé. Un admin, ou l'auteur qui retire le sien, le retire
 *    tout de suite ;
 *  - un point si ton signalement est démenti par la majorité dans les 5 min
 *    sans que personne ne l'ait confirmé ; un point si tu votes « plus là »
 *    et que 2 autres confirment ensuite qu'il est toujours là ;
 *  - à 3 points : sourdine (annoncée à la personne). Ses signalements ne
 *    s'affichent chez les autres qu'après 2 confirmations, ses votes ne
 *    comptent plus. Elle voit toujours les vraies informations.
 */

const mkEv = (full: Ev["full"], going: string[] = [], goingReg: string[] = []): Ev => ({
  full,
  members: new Set(),
  muted: new Set(),
  crowd: new Map(),
  confs: new Map(),
  going: new Set(going),
  gones: new Map(),
  goneAt: new Map(),
  rep: new Map(),
  banned: new Set(),
  who: new Map(),
  goingReg: new Set(goingReg),
  known: new Set(),
});

/** Adresse proposée à partir du titre : « manif-du-5-comedie-x3k9 ». */
export function slugify(title: string): string {
  const base = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 30)
    .replace(/-+$/g, "");
  return (base.length >= 2 ? base + "-" : "ev-") + randomBytes(3).toString("hex").slice(0, 4);
}

export class Events {
  private evs = new Map<string, Ev>();
  /** Dernière création par compte (1 toutes les 10 min). */
  private lastCreate = new Map<string, number>();
  private rate = new WeakMap<EvConn, { msg: number; sig: number; go: number }>();

  constructor(
    private readonly all: () => Iterable<EvConn>,
    private readonly now: () => number = Date.now,
    private readonly who: (c: EvConn) => { admin: boolean; user: string | null } = () => ({ admin: false, user: null }),
    private readonly file: string | null = null,
  ) {
    this.load();
  }

  /* ---------- Sauvegarde des infos publiques des événements à venir ---------- */

  private load(): void {
    if (!this.file) return;
    try {
      const list = JSON.parse(readFileSync(this.file, "utf8")) as (Omit<EvFull, "n" | "going" | "sigs" | "chat"> & { goingIds?: string[]; goingRegIds?: string[] })[];
      const t = this.now();
      for (const x of list) {
        if (!x || typeof x.id !== "string" || x.ends <= t) continue;
        const { goingIds, goingRegIds, ...f } = x;
        this.evs.set(f.id, mkEv({ ...f, sigs: [], chat: [] }, Array.isArray(goingIds) ? goingIds : [], Array.isArray(goingRegIds) ? goingRegIds : []));
      }
    } catch {
      /* pas encore de fichier */
    }
  }

  private saveTimer: ReturnType<typeof setTimeout> | null = null;
  /** Écriture regroupée (« je participe » en rafale). */
  private saveSoon(): void {
    if (this.saveTimer) return;
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.save();
    }, 5000);
    this.saveTimer.unref?.();
  }

  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const out = [...this.evs.values()].map(({ full: { sigs: _s, chat: _c, ...rest }, going, goingReg }) => ({ ...rest, goingIds: [...going], goingRegIds: [...goingReg] }));
      writeFileSync(this.file + ".tmp", JSON.stringify(out));
      renameSync(this.file + ".tmp", this.file);
    } catch {
      /* disque indisponible : l'événement reste en mémoire */
    }
  }

  /* ---------- Envoi ---------- */

  private out(c: EvConn, f: ServerFrame): void {
    try {
      c.send(JSON.stringify(f));
    } catch {
      /* connexion fermée */
    }
  }
  private toEv(e: Ev, f: ServerFrame): void {
    const s = JSON.stringify(f);
    for (const c of e.members) {
      try {
        c.send(s);
      } catch {
        /* ignorée */
      }
    }
  }
  /**
   * La liste part à chaque connexion, filtrée pour elle : les événements
   * publics, ceux qu'elle connaît (lien, « je participe »), les siens, et
   * tout pour un admin. Un événement non listé n'apparaît pas chez les autres.
   */
  broadcastList(): void {
    // Liste publique préparée une seule fois ; liste personnalisée seulement pour les admins,
    // les comptes organisateurs et ceux qui connaissent un événement non listé.
    const special = new Set<EvConn>();
    for (const e of this.evs.values()) if (e.full.draft || e.full.listed === false) {
      for (const c of e.known) special.add(c);
      for (const c of e.members) special.add(c);
    }
    let pub: string | null = null;
    for (const c of this.all()) {
      const w = this.who(c);
      if (w.admin || w.user || special.has(c)) {
        this.out(c, { t: "evs", list: this.list(c) });
        continue;
      }
      pub ??= JSON.stringify({ t: "evs", list: this.list(null) } satisfies ServerFrame);
      try {
        c.send(pub);
      } catch {
        /* ignorée */
      }
    }
  }

  private isAdmin(c: EvConn): boolean {
    return this.who(c).admin;
  }
  /** Admin, ou compte organisateur créateur de l'événement. */
  canManage(e: Ev, c: EvConn): boolean {
    const w = this.who(c);
    return w.admin || (!!w.user && e.full.owner === w.user);
  }
  private canSee(e: Ev, c: EvConn): boolean {
    if (this.canManage(e, c)) return true;
    if (e.full.draft) return false;
    return e.full.listed !== false || e.known.has(c) || e.members.has(c);
  }
  private summary(e: Ev, c: EvConn | null): EvSummary {
    const mgr = !!c && this.canManage(e, c);
    const f = e.full;
    return { id: f.id, title: f.title, desc: f.desc, start: f.start, ends: f.ends, draft: !!f.draft, at: f.at, city: f.city, slug: f.slug, showOwner: !!f.showOwner, listed: f.listed !== false, n: e.members.size, going: e.going.size, regGoing: e.goingReg.size, owner: mgr || f.showOwner ? f.owner : undefined, mine: mgr };
  }

  /** Compteurs (connectés, « je participe ») : regroupés, envoyés au plus toutes les 10 s. */
  private soon: ReturnType<typeof setTimeout> | null = null;
  private listSoon(): void {
    if (this.soon) return;
    this.soon = setTimeout(() => {
      this.soon = null;
      this.broadcastList();
    }, 10_000);
    this.soon.unref?.();
  }

  /** Liste vue par une connexion (null : seulement les événements publics). */
  list(c: EvConn | null = null): EvSummary[] {
    return [...this.evs.values()].filter((e) => (c ? this.canSee(e, c) : !e.full.draft && e.full.listed !== false)).map((e) => this.summary(e, c));
  }

  /** Fiche complète pour une connexion : le pseudo du créateur n'y figure que pour lui, les admins, ou s'il l'a choisi. */
  private state(e: Ev, c: EvConn | null = null): EvFull {
    const mgr = !!c && this.canManage(e, c);
    const { owner, ...rest } = e.full;
    return { ...rest, ...(mgr || e.full.showOwner ? { owner } : {}), listed: e.full.listed !== false, n: e.members.size, going: e.going.size, regGoing: e.goingReg.size, mine: mgr };
  }
  private sendMeta(e: Ev): void {
    for (const m of e.members) this.out(m, { t: "evmeta", ev: this.state(e, m) });
  }

  /** Nombre d'événements à venir ou en cours d'un compte. */
  countOwned(user: string): number {
    const t = this.now();
    return [...this.evs.values()].filter((e) => e.full.owner === user && e.full.ends > t).length;
  }

  /** Seuil atteint (15 comptes « je participe » ou 15 connectés) : public jusqu'à la fin. */
  private checkListed(e: Ev): void {
    if (e.full.listed !== false || e.full.draft) return;
    if (e.goingReg.size < EV_LIMITS.publicAt && e.members.size < EV_LIMITS.publicAt) return;
    e.full.listed = true;
    this.save();
    for (const c of this.all()) if (e.full.owner && this.who(c).user === e.full.owner) this.out(c, { t: "evlisted", id: e.full.id });
    this.broadcastList();
  }

  hello(c: EvConn): void {
    this.out(c, { t: "evs", list: this.list(c) });
  }

  gone(c: EvConn): void {
    for (const e of this.evs.values()) {
      if (e.members.delete(c)) this.listSoon();
      e.crowd.delete(c);
      e.known.delete(c);
    }
  }

  /* ---------- Trames ---------- */

  /** `admin` : identifiant de l'admin connecté sur cette connexion, ou null. */
  handle(c: EvConn, f: ClientFrame, admin: string | null): void {
    const t = this.now();
    const err = (code: "forbidden" | "too-fast" | "muted" | "unknown" | "expired" | "limit" | "taken") => this.out(c, { t: "err", code });
    const ev = "id" in f && typeof f.id === "string" ? this.evs.get(f.id) : undefined;
    const user = this.who(c).user;
    /** Peut gérer cet événement : admin, ou son créateur. */
    const mgr = !!admin || (!!ev && !!user && ev.full.owner === user);

    switch (f.t) {
      case "evcreate": {
        if (!admin && !user) return err("forbidden");
        if (this.evs.size >= EV_LIMITS.events) return err("limit");
        if (f.ev.ends <= t) return err("expired");
        if (!admin && user) {
          if (this.countOwned(user) >= EV_LIMITS.perUser) return err("limit");
          if (t - (this.lastCreate.get(user) ?? -Infinity) < EV_LIMITS.createEveryMs) return err("too-fast");
        }
        if (f.ev.slug && this.bySlug(f.ev.slug)) return err("taken");
        let slug = f.ev.slug;
        while (!slug || this.bySlug(slug)) slug = slugify(f.ev.title);
        const id = randomBytes(9).toString("base64url");
        this.evs.set(id, mkEv({ id, title: f.ev.title, desc: f.ev.desc, start: f.ev.start, ends: Math.min(f.ev.ends, f.ev.start + EV_LIMITS.maxMs), draft: f.ev.draft !== false, at: f.ev.at, city: f.ev.city?.slice(0, 60), slug, showOwner: !!f.ev.showOwner, owner: user ?? undefined, listed: !!admin, route: [], rallies: [], prog: [], infos: "", sigs: [], chat: [] }));
        if (!admin && user) this.lastCreate.set(user, t);
        this.save();
        this.out(c, { t: "evcreated", id });
        return this.broadcastList();
      }
      case "evfind": {
        const e = this.bySlug(f.slug);
        if (!e || (e.full.draft && !this.canManage(e, c))) return err("unknown");
        e.known.add(c);
        this.hello(c);
        return this.out(c, { t: "evfound", id: e.full.id, slug: f.slug });
      }
      case "evknow": {
        for (const id of f.ids) {
          const e = this.evs.get(id);
          if (e && !e.full.draft) e.known.add(c);
        }
        return this.hello(c);
      }
      case "evset": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        const p = f.patch;
        if (p.listed !== undefined && !admin) return err("forbidden");
        if (p.slug !== undefined && p.slug !== ev.full.slug && this.bySlug(p.slug)) return err("taken");
        if (p.ends !== undefined && p.ends - (p.start ?? ev.full.start) > EV_LIMITS.maxMs) return err("forbidden");
        Object.assign(ev.full, p);
        this.save();
        this.sendMeta(ev);
        // Repassé en brouillon : seuls l'admin et le créateur restent.
        if (p.draft) for (const m of [...ev.members]) if (!this.canManage(ev, m)) { ev.members.delete(m); this.out(m, { t: "evended", id: f.id }); }
        if (p.draft === false) this.checkListed(ev);
        return this.broadcastList();
      }
      case "evend": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        return this.end(f.id);
      }
      case "evjoin": {
        if (!ev || (ev.full.draft && !mgr)) return err("unknown");
        if (f.pid && ev.banned.has(f.pid) && !mgr) return err("forbidden");
        ev.members.add(c);
        ev.known.add(c);
        this.checkListed(ev);
        if (f.pid) {
          ev.who.set(c, f.pid);
          if (ev.rep.get(f.pid)?.muffled) this.out(c, { t: "evmuffled", id: f.id, on: true });
        }
        this.listSoon();
        this.out(c, { t: "evstate", ev: this.state(ev, c) });
        this.out(c, { t: "evheat", id: f.id, cells: this.heat(ev) });
        return;
      }
      case "evpeek": {
        if (!ev || (ev.full.draft && !mgr)) return err("unknown");
        ev.known.add(c);
        return this.out(c, { t: "evpreview", ev: { ...this.state(ev, c), sigs: [], chat: [] } });
      }
      case "evgo": {
        if (!ev || (ev.full.draft && !mgr)) return err("unknown");
        const r = this.rateOf(c);
        if (t - r.go < 2000) return err("too-fast");
        r.go = t;
        const had = ev.going.has(f.pid);
        if (f.on === had) return;
        if (f.on) {
          ev.going.add(f.pid);
          if (user) ev.goingReg.add(f.pid);
          ev.known.add(c);
        } else {
          ev.going.delete(f.pid);
          ev.goingReg.delete(f.pid);
        }
        this.saveSoon();
        this.checkListed(ev);
        return this.listSoon();
      }
      case "evleave": {
        if (!ev) return;
        ev.members.delete(c);
        ev.crowd.delete(c);
        return this.listSoon();
      }
      case "evmsg": {
        if (!ev || !ev.members.has(c)) return err("unknown");
        if (ev.muted.has(f.pid) && !mgr) return err("muted");
        const r = this.rateOf(c);
        if (!mgr && t - r.msg < EV_LIMITS.msgEveryMs) return err("too-fast");
        r.msg = t;
        this.repOf(ev, f.pid).who = (f.who.trim() || "Anonyme").slice(0, 24);
        ev.who.set(c, f.pid);
        const m: EvMsg = { id: randomBytes(9).toString("base64url"), t, who: (f.who.trim() || "Anonyme").slice(0, 24), txt: f.txt.slice(0, EV_LIMITS.msgLen), pid: f.pid, admin: mgr };
        ev.full.chat.push(m);
        if (ev.full.chat.length > EV_LIMITS.chat) ev.full.chat.splice(0, ev.full.chat.length - EV_LIMITS.chat);
        return this.toEv(ev, { t: "evmsg", id: f.id, m });
      }
      case "evdel": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        ev.full.chat = ev.full.chat.filter((m) => m.id !== f.mid);
        return this.toEv(ev, { t: "evdelmsg", id: f.id, mid: f.mid });
      }
      case "evmute": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        if (f.on) ev.muted.add(f.pid);
        else ev.muted.delete(f.pid);
        return;
      }
      case "evsig": {
        if (!ev || !ev.members.has(c)) return err("unknown");
        if ((ev.muted.has(f.pid) || ev.banned.has(f.pid)) && !mgr) return err("muted");
        const r = this.rateOf(c);
        if (!mgr && t - r.sig < EV_LIMITS.sigEveryMs) return err("too-fast");
        if (ev.full.sigs.some((s) => s.id === f.sid)) return;
        r.sig = t;
        ev.who.set(c, f.pid);
        const rep = this.repOf(ev, f.pid);
        rep.sigs++;
        const s: EvSig = { id: f.sid, type: f.type, at: f.at, t, exp: t + SIG_LIFE, conf: 1, by: mgr ? "ORGA" : "PARTICIPANT", pid: f.pid, pending: !mgr && rep.muffled, gone: 0 };
        ev.full.sigs.push(s);
        if (ev.full.sigs.length > EV_LIMITS.sigs) this.dropSig(ev, ev.full.sigs[0]!.id);
        ev.confs.set(s.id, new Set([f.pid]));
        return this.toEv(ev, { t: "evsigs", id: f.id, sigs: ev.full.sigs });
      }
      case "evsigconf": {
        if (!ev || !ev.members.has(c)) return err("unknown");
        if ((ev.muted.has(f.pid) || ev.banned.has(f.pid)) && !mgr) return err("muted");
        // En sourdine : la confirmation ne compte pas.
        if (!mgr && ev.rep.get(f.pid)?.muffled) return;
        const s = ev.full.sigs.find((x) => x.id === f.sid);
        const set = ev.confs.get(f.sid);
        if (!s || !set || set.has(f.pid)) return;
        set.add(f.pid);
        ev.gones.get(f.sid)?.delete(f.pid);
        s.gone = ev.gones.get(f.sid)?.size ?? 0;
        s.conf = set.size;
        s.exp = Math.max(s.exp, t + SIG_LIFE);
        // Assez de confirmations d'autres participants : le signalement en attente devient visible.
        if (s.pending && [...set].filter((p) => p !== s.pid).length >= EV_LIMITS.goneMin) s.pending = false;
        // Ceux qui avaient voté « plus là » alors que 2 autres confirment ensuite : un point.
        const at = ev.goneAt.get(f.sid);
        if (at) for (const [voter, n] of at) if (set.size - n >= 2) {
          at.delete(voter);
          const rv = this.repOf(ev, voter);
          rv.badGone++;
          this.checkMuffle(ev, voter);
        }
        return this.toEv(ev, { t: "evsigs", id: f.id, sigs: ev.full.sigs });
      }
      case "evsiggone": {
        if (!ev || !ev.members.has(c)) return err("unknown");
        if ((ev.muted.has(f.pid) || ev.banned.has(f.pid)) && !mgr) return err("muted");
        const s = ev.full.sigs.find((x) => x.id === f.sid);
        if (!s) return;
        // Un admin, ou l'auteur qui retire le sien : tout de suite, sans pénalité.
        if (mgr || f.pid === s.pid) {
          this.dropSig(ev, s.id);
          return this.toEv(ev, { t: "evsigs", id: f.id, sigs: ev.full.sigs });
        }
        // En sourdine : le vote ne compte pas.
        if (ev.rep.get(f.pid)?.muffled) return;
        const set = ev.confs.get(s.id) ?? new Set<string>();
        let gones = ev.gones.get(s.id);
        if (!gones) ev.gones.set(s.id, (gones = new Set()));
        if (gones.has(f.pid)) return;
        gones.add(f.pid);
        set.delete(f.pid);
        s.conf = Math.max(1, set.size);
        this.repOf(ev, f.pid).gones++;
        let at = ev.goneAt.get(s.id);
        if (!at) ev.goneAt.set(s.id, (at = new Map()));
        at.set(f.pid, set.size);
        if (gones.size >= EV_LIMITS.goneMin && gones.size >= set.size) {
          // Démenti par la majorité : si personne d'autre ne l'avait confirmé et qu'il est récent, un point pour l'auteur.
          const others = [...set].filter((p) => p !== s.pid).length;
          if (s.pid && others === 0 && t - s.t < EV_LIMITS.falseSigMs) {
            this.repOf(ev, s.pid).falseSig++;
            this.checkMuffle(ev, s.pid);
          }
          this.dropSig(ev, s.id);
        } else s.gone = gones.size;
        return this.toEv(ev, { t: "evsigs", id: f.id, sigs: ev.full.sigs });
      }
      case "evwatch": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        return this.out(c, { t: "evwatch", id: f.id, list: this.watch(ev) });
      }
      case "evmuffle": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        const rep = this.repOf(ev, f.pid);
        rep.muffled = f.on;
        if (!f.on) {
          rep.falseSig = 0;
          rep.badGone = 0;
        }
        this.tellMuffled(ev, f.pid, f.on);
        return this.out(c, { t: "evwatch", id: f.id, list: this.watch(ev) });
      }
      case "evban": {
        if (!mgr) return err("forbidden");
        if (!ev) return err("unknown");
        ev.banned.add(f.pid);
        ev.muted.add(f.pid);
        // Ses signalements disparaissent, et il est sorti de l'événement.
        for (const s of [...ev.full.sigs]) if (s.pid === f.pid) this.dropSig(ev, s.id);
        for (const [conn, p] of ev.who) if (p === f.pid) {
          ev.members.delete(conn);
          ev.crowd.delete(conn);
          this.out(conn, { t: "evended", id: f.id });
        }
        this.toEv(ev, { t: "evsigs", id: f.id, sigs: ev.full.sigs });
        return this.out(c, { t: "evwatch", id: f.id, list: this.watch(ev) });
      }
      case "evcell": {
        if (!ev || !ev.members.has(c)) return;
        if (f.cell === null) ev.crowd.delete(c);
        else ev.crowd.set(c, { cell: f.cell, t });
        return;
      }
      default:
        return;
    }
  }

  private bySlug(slug: string): Ev | undefined {
    for (const e of this.evs.values()) if (e.full.slug === slug) return e;
    return undefined;
  }

  private repOf(ev: Ev, pid: string): Rep {
    let r = ev.rep.get(pid);
    if (!r) ev.rep.set(pid, (r = { who: "", sigs: 0, falseSig: 0, gones: 0, badGone: 0, muffled: false }));
    return r;
  }

  private checkMuffle(ev: Ev, pid: string): void {
    const r = this.repOf(ev, pid);
    if (!r.muffled && r.falseSig + r.badGone >= EV_LIMITS.muffleAt) {
      r.muffled = true;
      this.tellMuffled(ev, pid, true);
    }
  }

  private tellMuffled(ev: Ev, pid: string, on: boolean): void {
    for (const [conn, p] of ev.who) if (p === pid) this.out(conn, { t: "evmuffled", id: ev.full.id, on });
  }

  private dropSig(ev: Ev, sid: string): void {
    ev.full.sigs = ev.full.sigs.filter((x) => x.id !== sid);
    ev.confs.delete(sid);
    ev.gones.delete(sid);
    ev.goneAt.delete(sid);
  }

  watch(ev: Ev): EvWatch[] {
    return [...ev.rep]
      .map(([pid, r]) => ({ pid, who: r.who, sigs: r.sigs, falseSig: r.falseSig, gones: r.gones, badGone: r.badGone, score: r.falseSig + r.badGone, muffled: r.muffled, muted: ev.muted.has(pid), banned: ev.banned.has(pid) }))
      .filter((w) => w.score > 0 || w.muffled || w.muted || w.banned)
      .sort((a, b) => b.score - a.score);
  }

  private rateOf(c: EvConn): { msg: number; sig: number; go: number } {
    let r = this.rate.get(c);
    if (!r) this.rate.set(c, (r = { msg: 0, sig: 0, go: 0 }));
    return r;
  }

  /** Cases avec au moins 5 volontaires (les autres ne sortent jamais du serveur). */
  heat(e: Ev): [string, number][] {
    const n = new Map<string, number>();
    for (const { cell } of e.crowd.values()) n.set(cell, (n.get(cell) ?? 0) + 1);
    return [...n].filter(([, k]) => k >= EV_LIMITS.heatMin);
  }

  end(id: string): void {
    const e = this.evs.get(id);
    if (!e) return;
    this.toEv(e, { t: "evended", id });
    e.members.clear();
    e.crowd.clear();
    this.evs.delete(id);
    this.save();
    this.broadcastList();
  }

  /** Toutes les 30 s : fin des événements, signalements expirés, carte du cortège. */
  sweep(): void {
    const t = this.now();
    for (const [id, e] of [...this.evs]) {
      if (e.full.ends <= t) {
        this.end(id);
        continue;
      }
      const before = e.full.sigs.length;
      for (const s of [...e.full.sigs]) if (s.exp <= t) this.dropSig(e, s.id);
      if (e.full.sigs.length !== before) this.toEv(e, { t: "evsigs", id, sigs: e.full.sigs });
      for (const [c, v] of e.crowd) if (t - v.t > EV_LIMITS.heatForgetMs) e.crowd.delete(c);
      this.toEv(e, { t: "evheat", id, cells: this.heat(e) });
    }
  }

  /** Pour les tests : l'état interne d'un événement. */
  peek(id: string): Ev | undefined {
    return this.evs.get(id);
  }
}

export type { Frame };
