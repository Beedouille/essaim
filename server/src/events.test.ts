import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import * as C from "@essaim/crypto";
import type { ServerFrame } from "@essaim/protocol";
import { Admins } from "./admins";
import { Relay, type Conn } from "./relay";

class Fake implements Conn {
  got: ServerFrame[] = [];
  send(t: string) {
    this.got.push(JSON.parse(t));
  }
  close() {}
  of<T extends ServerFrame["t"]>(t: T) {
    return this.got.filter((f): f is Extract<ServerFrame, { t: T }> => f.t === t);
  }
  get nonce() {
    return this.of("hi")[0]!.nonce;
  }
}

let root: { pk: string; sk: string };
let other: { pk: string; sk: string };

beforeAll(async () => {
  await C.ready();
  root = C.adminKeys("fondateur", "un mot de passe très long");
  other = C.adminKeys("nox", "un autre mot de passe long");
});

function setup(file: string | null = null, eventsFile: string | null = null) {
  let t = 1_000_000;
  const clock = { now: () => t, add: (ms: number) => (t += ms) };
  const relay = new Relay(clock.now, { admins: new Admins(file, { id: "fondateur", pk: root.pk }), eventsFile });
  const phone = () => {
    const f = new Fake();
    relay.open(f);
    return f;
  };
  const send = (c: Fake, f: object) => relay.handle(c, JSON.stringify(f));
  const login = (c: Fake, id: string, k: { sk: string }) => send(c, { t: "admin", id, sig: C.signText(k.sk, C.adminChallenge(c.nonce)) });
  return { relay, clock, phone, send, login };
}

describe("administrateurs", () => {
  it("se connecte en signant le défi avec sa clé", () => {
    const { phone, login } = setup();
    const a = phone();
    login(a, "fondateur", root);
    expect(a.of("adminok")[0]).toEqual({ t: "adminok", id: "fondateur", root: true });
  });

  it("refuse une signature faite avec une autre clé, ou sur le défi d'une autre connexion", () => {
    const { phone, send, login } = setup();
    const a = phone();
    login(a, "fondateur", other);
    expect(a.of("adminok")).toHaveLength(0);
    expect(a.of("err")[0]?.code).toBe("forbidden");
    const b = phone();
    send(b, { t: "admin", id: "fondateur", sig: C.signText(root.sk, C.adminChallenge(a.nonce)) });
    expect(b.of("adminok")).toHaveLength(0);
  });

  it("seule la racine ajoute un admin, qui peut ensuite se connecter ; le fichier ne contient aucun mot de passe", () => {
    const file = join(mkdtempSync(join(tmpdir(), "essaim-")), "admins.json");
    const { phone, send, login } = setup(file);
    const intrus = phone();
    send(intrus, { t: "adminadd", id: "nox", pk: other.pk });
    expect(intrus.of("err")[0]?.code).toBe("forbidden");

    const r = phone();
    login(r, "fondateur", root);
    send(r, { t: "adminadd", id: "nox", pk: other.pk });
    expect(r.of("admins")[0]?.list.map((a) => a.id)).toEqual(["fondateur", "nox"]);
    const saved = readFileSync(file, "utf8");
    expect(JSON.parse(saved)).toEqual([{ id: "nox", pk: other.pk }]);

    const n = phone();
    login(n, "nox", other);
    expect(n.of("adminok")[0]?.root).toBe(false);

    // Relu au redémarrage.
    const again = new Admins(file, { id: "fondateur", pk: root.pk });
    expect(again.all().map((a) => a.id)).toEqual(["fondateur", "nox"]);
  });
});

describe("événement public", () => {
  function withEvent() {
    const s = setup();
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    s.send(orga, { t: "evcreate", ev: { title: "Manif du 5", desc: "Départ Comédie", start: s.clock.now(), ends: s.clock.now() + 4 * 3600_000, draft: false } });
    const id = orga.of("evs").at(-1)!.list[0]!.id;
    return { ...s, orga, id };
  }

  it("un simple participant ne peut pas créer d'événement", () => {
    const { phone, send, clock } = setup();
    const p = phone();
    send(p, { t: "evcreate", ev: { title: "x", desc: "", start: clock.now(), ends: clock.now() + 3600_000 } });
    expect(p.of("err")[0]?.code).toBe("forbidden");
  });

  it("créé par un admin, il apparaît chez tout le monde", () => {
    const { phone, send, orga, id } = withEvent();
    const p = phone();
    expect(p.of("evs")[0]?.list[0]?.title).toBe("Manif du 5");
    send(p, { t: "evjoin", id });
    expect(p.of("evstate")[0]?.ev.desc).toBe("Départ Comédie");
    send(orga, { t: "evset", id, patch: { infos: "Sérum phy conseillé", route: [[3.88, 43.61], [3.87, 43.611]] } });
    expect(p.of("evmeta").at(-1)?.ev.infos).toBe("Sérum phy conseillé");
  });

  it("chat public : limite d'un message toutes les 10 s, modération par les admins", () => {
    const { phone, send, orga, id, clock } = withEvent();
    const p = phone();
    send(p, { t: "evjoin", id });
    send(orga, { t: "evjoin", id });
    send(p, { t: "evmsg", id, pid: "pid1", who: "Vega", txt: "Salut" });
    send(p, { t: "evmsg", id, pid: "pid1", who: "Vega", txt: "Encore" });
    expect(p.of("evmsg")).toHaveLength(1);
    expect(p.of("err").at(-1)?.code).toBe("too-fast");
    const mid = p.of("evmsg")[0]!.m.id;
    send(orga, { t: "evdel", id, mid });
    expect(p.of("evdelmsg")[0]?.mid).toBe(mid);
    send(orga, { t: "evmute", id, pid: "pid1", on: true });
    clock.add(11_000);
    send(p, { t: "evmsg", id, pid: "pid1", who: "Vega", txt: "Je suis muet ?" });
    expect(p.of("err").at(-1)?.code).toBe("muted");
  });

  it("signalements publics : 15 min, prolongés par « toujours là », retirés par « plus là »", () => {
    const { phone, send, id, clock, relay } = withEvent();
    const a = phone();
    const b = phone();
    for (const p of [a, b]) send(p, { t: "evjoin", id });
    send(a, { t: "evsig", id, pid: "pa", sid: "s1", type: "gaz", at: [3.88, 43.61] });
    expect(b.of("evsigs").at(-1)?.sigs[0]?.type).toBe("gaz");
    clock.add(10 * 60_000);
    send(b, { t: "evsigconf", id, pid: "pb", sid: "s1" });
    clock.add(10 * 60_000);
    relay.sweep();
    expect(relay.events.peek(id)!.full.sigs).toHaveLength(1);
    // Un seul « plus là » ne suffit plus.
    send(b, { t: "evsiggone", id, pid: "pb", sid: "s1" });
    expect(relay.events.peek(id)!.full.sigs).toHaveLength(1);
    const c = phone();
    send(c, { t: "evjoin", id });
    send(c, { t: "evsiggone", id, pid: "pc", sid: "s1" });
    expect(a.of("evsigs").at(-1)?.sigs).toHaveLength(0);
  });

  it("anti-abus : l'auteur retire le sien, la majorité tranche, le troll passe en sourdine", () => {
    const { phone, send, id, relay, clock, orga } = withEvent();
    const ps = Array.from({ length: 4 }, () => phone());
    ps.forEach((p, i) => send(p, { t: "evjoin", id, pid: "p" + i }));
    const [troll, a, b, c] = ps as [ReturnType<typeof phone>, ReturnType<typeof phone>, ReturnType<typeof phone>, ReturnType<typeof phone>];
    const E = () => relay.events.peek(id)!;
    // L'auteur retire le sien tout de suite.
    send(a, { t: "evsig", id, pid: "p1", sid: "own", type: "gaz", at: [3.88, 43.61] });
    send(a, { t: "evsiggone", id, pid: "p1", sid: "own" });
    expect(E().full.sigs).toHaveLength(0);
    // Signalement confirmé par 2 autres : 2 votes « plus là » ne suffisent pas face à 3 confirmations.
    clock.add(31_000);
    send(a, { t: "evsig", id, pid: "p1", sid: "vrai", type: "police", at: [3.88, 43.61] });
    send(b, { t: "evsigconf", id, pid: "p2", sid: "vrai" });
    send(c, { t: "evsigconf", id, pid: "p3", sid: "vrai" });
    send(troll, { t: "evsiggone", id, pid: "p0", sid: "vrai" });
    expect(E().full.sigs).toHaveLength(1);
    // Trois faux signalements démentis par la majorité, sans confirmation : sourdine.
    for (let k = 0; k < 3; k++) {
      clock.add(31_000);
      send(troll, { t: "evsig", id, pid: "p0", sid: "f" + k, type: "nasse", at: [3.88, 43.61] });
      send(b, { t: "evsiggone", id, pid: "p2", sid: "f" + k });
      send(c, { t: "evsiggone", id, pid: "p3", sid: "f" + k });
    }
    expect(troll.of("evmuffled").at(-1)?.on).toBe(true);
    // En sourdine : son vote ne compte plus, et son nouveau signalement attend 2 confirmations.
    send(troll, { t: "evsiggone", id, pid: "p0", sid: "vrai" });
    expect(E().full.sigs.find((s) => s.id === "vrai")).toBeTruthy();
    clock.add(31_000);
    send(troll, { t: "evsig", id, pid: "p0", sid: "attente", type: "gaz", at: [3.88, 43.61] });
    expect(E().full.sigs.find((s) => s.id === "attente")?.pending).toBe(true);
    send(b, { t: "evsigconf", id, pid: "p2", sid: "attente" });
    send(c, { t: "evsigconf", id, pid: "p3", sid: "attente" });
    expect(E().full.sigs.find((s) => s.id === "attente")?.pending).toBe(false);
    const admin = orga;
    send(admin, { t: "evwatch", id });
    const w = admin.of("evwatch").at(-1)!.list;
    expect(w[0]).toMatchObject({ pid: "p0", muffled: true });
    expect(w[0]!.falseSig).toBe(3);
    // Bannir : sorti de l'événement, ne peut plus revenir.
    send(admin, { t: "evban", id, pid: "p0" });
    expect(troll.of("evended").at(-1)?.id).toBe(id);
    send(troll, { t: "evjoin", id, pid: "p0" });
    expect(troll.of("err").at(-1)?.code).toBe("forbidden");
  });

  it("s'efface tout seul à la fin", () => {
    const { phone, send, id, clock, relay } = withEvent();
    const p = phone();
    send(p, { t: "evjoin", id });
    clock.add(4 * 3600_000 + 1);
    relay.sweep();
    expect(p.of("evended")[0]?.id).toBe(id);
    expect(relay.events.list()).toHaveLength(0);
  });
});

describe("carte du cortège", () => {
  it("n'affiche que les cases d'au moins 5 personnes et oublie après 2 min", () => {
    const s = setup();
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    s.send(orga, { t: "evcreate", ev: { title: "M", desc: "", start: s.clock.now(), ends: s.clock.now() + 3600_000, draft: false } });
    const id = orga.of("evs").at(-1)!.list[0]!.id;
    const ps = Array.from({ length: 6 }, () => s.phone());
    for (const p of ps) s.send(p, { t: "evjoin", id });
    for (const p of ps.slice(0, 4)) s.send(p, { t: "evcell", id, cell: "32303:2041" });
    s.send(ps[4]!, { t: "evcell", id, cell: "32303:2042" });
    s.relay.sweep();
    expect(ps[0]!.of("evheat").at(-1)?.cells).toEqual([]);
    s.send(ps[5]!, { t: "evcell", id, cell: "32303:2041" });
    s.relay.sweep();
    expect(ps[0]!.of("evheat").at(-1)?.cells).toEqual([["32303:2041", 5]]);
    s.clock.add(2 * 60_000 + 1);
    s.relay.sweep();
    expect(ps[0]!.of("evheat").at(-1)?.cells).toEqual([]);
  });

  it("la trame ne porte ni pseudo ni identifiant", () => {
    const s = setup();
    const p = s.phone();
    s.relay.handle(p, JSON.stringify({ t: "evcell", id: "x", cell: "1:2", pid: "secret", who: "Nox" }));
    // Les champs en trop sont ignorés par la validation : rien n'est gardé à part la case.
    expect(JSON.stringify(s.relay.events.list())).not.toContain("Nox");
  });
});

describe("planification et brouillon", () => {
  it("un brouillon n'est visible et rejoignable que par les admins, jusqu'à sa publication", () => {
    const s = setup();
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    const p = s.phone();
    const dans3j = s.clock.now() + 3 * 24 * 3600_000;
    s.send(orga, { t: "evcreate", ev: { title: "Manif de samedi", desc: "", start: dans3j, ends: dans3j + 4 * 3600_000 } });
    const id = orga.of("evcreated")[0]!.id;
    expect(orga.of("evs").at(-1)?.list[0]?.draft).toBe(true);
    expect(p.of("evs").at(-1)?.list).toHaveLength(0);
    s.send(p, { t: "evjoin", id });
    expect(p.of("err").at(-1)?.code).toBe("unknown");
    s.send(orga, { t: "evjoin", id });
    expect(orga.of("evstate")[0]?.ev.title).toBe("Manif de samedi");
    s.send(orga, { t: "evset", id, patch: { draft: false } });
    expect(p.of("evs").at(-1)?.list[0]?.title).toBe("Manif de samedi");
  });

  it("les événements à venir survivent à un redémarrage, sans chat ni signalements", () => {
    const dir = mkdtempSync(join(tmpdir(), "essaim-ev-"));
    const file = join(dir, "events.json");
    const s = setup(null, file);
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    s.send(orga, { t: "evcreate", ev: { title: "Demain", desc: "d", start: s.clock.now() + 86_400_000, ends: s.clock.now() + 90_000_000, draft: false } });
    const id = orga.of("evcreated")[0]!.id;
    s.send(orga, { t: "evset", id, patch: { infos: "Sérum phy" } });
    s.send(orga, { t: "evjoin", id });
    s.send(orga, { t: "evmsg", id, pid: "p", who: "Orga", txt: "secret du chat" });
    expect(readFileSync(file, "utf8")).not.toContain("secret du chat");
    const s2 = setup(null, file);
    const p = s2.phone();
    expect(p.of("evs")[0]?.list[0]?.title).toBe("Demain");
    s2.send(p, { t: "evjoin", id });
    expect(p.of("evstate")[0]?.ev.infos).toBe("Sérum phy");
    expect(p.of("evstate")[0]?.ev.chat).toHaveLength(0);
  });
});

describe("onglet Événements : fiche et « je participe »", () => {
  it("on voit la fiche et le trajet sans rejoindre, et « je participe » est compté une fois", () => {
    const s = setup();
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    const t0 = s.clock.now() + 2 * 86_400_000;
    s.send(orga, { t: "evcreate", ev: { title: "Marche", desc: "d", start: t0, ends: t0 + 3600_000, draft: false } });
    const id = orga.of("evcreated")[0]!.id;
    s.send(orga, { t: "evset", id, patch: { route: [[3.88, 43.61], [3.87, 43.62]], infos: "Infos" } });
    const a = s.phone();
    const b = s.phone();
    s.send(a, { t: "evpeek", id });
    const pv = a.of("evpreview")[0]!.ev;
    expect(pv.route).toHaveLength(2);
    expect(pv.infos).toBe("Infos");
    expect(pv.chat).toEqual([]);
    expect(s.relay.events.list()[0]!.n).toBe(0);
    s.send(a, { t: "evgo", id, pid: "pa", on: true });
    s.clock.add(3000);
    s.send(a, { t: "evgo", id, pid: "pa", on: true });
    s.send(b, { t: "evgo", id, pid: "pb", on: true });
    // Les compteurs partent regroupés (au plus toutes les 10 s) : on lit la liste du serveur.
    expect(s.relay.events.list(null)[0]?.going).toBe(2);
    s.clock.add(3000);
    s.send(a, { t: "evgo", id, pid: "pa", on: false });
    expect(s.relay.events.list(null)[0]?.going).toBe(1);
  });

  it("un brouillon n'a pas de fiche visible pour un participant", () => {
    const s = setup();
    const orga = s.phone();
    s.login(orga, "fondateur", root);
    s.send(orga, { t: "evcreate", ev: { title: "Secret", desc: "", start: s.clock.now(), ends: s.clock.now() + 3600_000 } });
    const id = orga.of("evcreated")[0]!.id;
    const p = s.phone();
    s.send(p, { t: "evpeek", id });
    expect(p.of("evpreview")).toHaveLength(0);
    expect(p.of("err").at(-1)?.code).toBe("unknown");
  });
});

/* ---------- Comptes organisateurs et événements d'utilisateurs ---------- */

let ukey: { pk: string; sk: string };
let ubad: { pk: string; sk: string };
beforeAll(() => {
  ukey = C.userKeys("nova", "123456");
  ubad = C.userKeys("nova", "654321");
});

function setupU(eventsFile: string | null = null) {
  const s = setup(null, eventsFile);
  const reg = (c: Fake, id: string, k = ukey) => s.send(c, { t: "userreg", id, pk: k.pk, sig: C.signText(k.sk, C.userChallenge(c.nonce)) });
  const ulogin = (c: Fake, id: string, k = ukey) => s.send(c, { t: "userlogin", id, sig: C.signText(k.sk, C.userChallenge(c.nonce)) });
  const create = (c: Fake, extra: object = {}) => {
    s.send(c, { t: "evcreate", ev: { title: "Marche du 5", desc: "", start: s.clock.now() + 3600_000, ends: s.clock.now() + 5 * 3600_000, draft: false, ...extra } });
    return c.of("evcreated").at(-1)?.id;
  };
  const ids = (c: Fake) => (c.of("evs").at(-1)?.list ?? []).map((e) => e.id);
  return { ...s, reg, ulogin, create, ids };
}

describe("comptes organisateurs", () => {
  it("réserver un pseudo, refuser un doublon ou un pseudo réservé, se reconnecter ailleurs", () => {
    const { phone, reg, ulogin } = setupU();
    const a = phone();
    reg(a, "nova");
    expect(a.of("userok")[0]?.id).toBe("nova");
    const b = phone();
    reg(b, "nova");
    expect(b.of("err").at(-1)?.code).toBe("taken");
    reg(b, "admin");
    expect(b.of("err").at(-1)?.code).toBe("taken");
    // Autre téléphone, même pseudo + même code : même clé.
    ulogin(b, "nova");
    expect(b.of("userok").at(-1)?.id).toBe("nova");
  });

  it("bloque le pseudo 15 min après 5 mauvais codes", () => {
    const { phone, reg, ulogin, clock } = setupU();
    reg(phone(), "nova");
    const x = phone();
    for (let i = 0; i < 5; i++) ulogin(x, "nova", ubad);
    expect(x.of("err").at(-1)?.code).toBe("forbidden");
    ulogin(x, "nova");
    expect(x.of("err").at(-1)?.code).toBe("locked");
    clock.add(15 * 60_000 + 1);
    ulogin(x, "nova");
    expect(x.of("userok").at(-1)?.id).toBe("nova");
  });

  it("l'admin racine bannit un compte : déconnecté, ne peut plus se connecter ni créer", () => {
    const { phone, reg, ulogin, login, send, create } = setupU();
    const u = phone();
    reg(u, "nova");
    const adm = phone();
    login(adm, "fondateur", root);
    send(adm, { t: "userban", id: "nova", on: true });
    expect(u.of("userout").at(-1)?.why).toBe("banned");
    expect(create(u)).toBeUndefined();
    ulogin(u, "nova");
    expect(u.of("err").at(-1)?.code).toBe("banned");
    expect(adm.of("users").at(-1)?.list[0]).toMatchObject({ id: "nova", banned: true });
  });
});

describe("événements créés par les organisateurs", () => {
  it("sans compte : refusé ; avec compte : non listé, trouvable par son adresse", () => {
    const { phone, reg, create, send, ids } = setupU();
    const anon = phone();
    expect(create(anon)).toBeUndefined();
    expect(anon.of("err").at(-1)?.code).toBe("forbidden");
    const o = phone();
    reg(o, "nova");
    const id = create(o, { slug: "marche-du-5" })!;
    expect(id).toBeTruthy();
    expect(ids(o)).toContain(id);
    expect(o.of("evs").at(-1)!.list.find((e) => e.id === id)).toMatchObject({ listed: false, mine: true, owner: "nova", slug: "marche-du-5" });
    const p = phone();
    expect(ids(p)).not.toContain(id);
    send(p, { t: "evfind", slug: "marche-du-5" });
    expect(p.of("evfound")[0]?.id).toBe(id);
    expect(ids(p)).toContain(id);
    // Le pseudo du créateur reste caché.
    expect(p.of("evs").at(-1)!.list.find((e) => e.id === id)?.owner).toBeUndefined();
    // Adresse déjà prise.
    const o2 = phone();
    reg(o2, "nox");
    create(o2, { slug: "marche-du-5" });
    expect(o2.of("err").at(-1)?.code).toBe("taken");
  });

  it("le créateur gère son événement, pas celui des autres ; l'admin gère tout", () => {
    const { phone, reg, create, send, login, relay } = setupU();
    const o = phone();
    reg(o, "nova");
    const id = create(o)!;
    send(o, { t: "evset", id, patch: { title: "Marche du 6" } });
    expect(relay.events.peek(id)!.full.title).toBe("Marche du 6");
    send(o, { t: "evset", id, patch: { listed: true } });
    expect(o.of("err").at(-1)?.code).toBe("forbidden");
    const x = phone();
    reg(x, "nox");
    send(x, { t: "evset", id, patch: { title: "Piratée" } });
    expect(x.of("err").at(-1)?.code).toBe("forbidden");
    send(x, { t: "evend", id });
    expect(relay.events.peek(id)).toBeTruthy();
    const adm = phone();
    login(adm, "fondateur", root);
    expect(adm.of("evs").at(-1)!.list.find((e) => e.id === id)?.owner).toBe("nova");
    send(adm, { t: "evend", id });
    expect(relay.events.peek(id)).toBeUndefined();
  });

  it("devient public à 15 comptes « je participe » et le reste après leur départ", () => {
    const { phone, reg, create, send, ids } = setupU();
    const o = phone();
    reg(o, "nova");
    const id = create(o)!;
    const outsider = phone();
    const ps = Array.from({ length: 15 }, (_, i) => {
      const p = phone();
      reg(p, "membre" + i);
      send(p, { t: "evfind", slug: o.of("evs").at(-1)!.list.find((e) => e.id === id)!.slug });
      return p;
    });
    // Des « je participe » sans compte ne comptent pas pour le seuil.
    const anon = phone();
    send(anon, { t: "evgo", id, pid: "anon1", on: true });
    ps.slice(0, 14).forEach((p, i) => send(p, { t: "evgo", id, pid: "pid" + i, on: true }));
    expect(ids(outsider)).not.toContain(id);
    send(ps[14]!, { t: "evgo", id, pid: "pid14", on: true });
    expect(o.of("evlisted")[0]?.id).toBe(id);
    expect(ids(outsider)).toContain(id);
    ps.forEach((p, i) => send(p, { t: "evgo", id, pid: "pid" + i, on: false }));
    expect(ids(outsider)).toContain(id);
  });

  it("devient public à 15 connectés en même temps", () => {
    const { phone, reg, create, send, ids } = setupU();
    const o = phone();
    reg(o, "nova");
    const id = create(o)!;
    const outsider = phone();
    for (let i = 0; i < 14; i++) send(phone(), { t: "evjoin", id });
    expect(ids(outsider)).not.toContain(id);
    send(phone(), { t: "evjoin", id });
    expect(ids(outsider)).toContain(id);
  });

  it("limites : 1 création toutes les 10 min, 3 événements par compte", () => {
    const { phone, reg, create, clock } = setupU();
    const o = phone();
    reg(o, "nova");
    expect(create(o)).toBeTruthy();
    const before = o.of("evcreated").length;
    create(o);
    expect(o.of("err").at(-1)?.code).toBe("too-fast");
    clock.add(10 * 60_000);
    create(o);
    clock.add(10 * 60_000);
    create(o);
    expect(o.of("evcreated").length).toBe(before + 2);
    clock.add(10 * 60_000);
    create(o);
    expect(o.of("err").at(-1)?.code).toBe("limit");
  });

  it("garde l'adresse, le créateur et le passage en public après un redémarrage", () => {
    const dir = mkdtempSync(join(tmpdir(), "essaim-u-"));
    const file = join(dir, "events.json");
    const a = setupU(file);
    const o = a.phone();
    a.reg(o, "nova");
    const id = a.create(o, { slug: "marche-du-5" })!;
    for (let i = 0; i < 15; i++) a.send(a.phone(), { t: "evjoin", id });
    const b = new Relay(a.clock.now, { eventsFile: file });
    expect(b.events.peek(id)!.full).toMatchObject({ slug: "marche-du-5", owner: "nova", listed: true });
    expect(readFileSync(file, "utf8")).not.toContain("123456");
  });
});
