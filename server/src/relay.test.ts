import { afterAll, beforeAll, describe, expect, it } from "vitest";
import WebSocket from "ws";
import * as C from "@essaim/crypto";
import type { ServerFrame } from "@essaim/protocol";
import { Relay, type Conn } from "./relay";
import { start } from "./server";

/* ---------- Faux téléphone branché directement sur le relais ---------- */

class Fake implements Conn {
  got: ServerFrame[] = [];
  closed = false;
  ip?: string;
  send(t: string) {
    this.got.push(JSON.parse(t));
  }
  close() {
    this.closed = true;
  }
  of<T extends ServerFrame["t"]>(t: T) {
    return this.got.filter((f): f is Extract<ServerFrame, { t: T }> => f.t === t);
  }
}

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, add: (ms: number) => (t += ms) };
  const relay = new Relay(clock.now);
  const phone = () => {
    const f = new Fake();
    relay.open(f);
    return f;
  };
  const send = (c: Fake, f: object) => relay.handle(c, JSON.stringify(f));
  return { relay, clock, phone, send };
}

beforeAll(async () => {
  await C.ready();
});

describe("salons", () => {
  it("3 téléphones rejoignent, échangent, et le serveur ne garde que du chiffré", () => {
    const { relay, phone, send, clock } = setup();
    const key = C.newGroupKey();
    const { room, token } = C.roomCreds(key);
    const ids = [C.newIdentity(), C.newIdentity(), C.newIdentity()];
    const [a, b, c] = [phone(), phone(), phone()];
    for (const p of [a, b, c]) send(p, { t: "join", room, token, ends: clock.now() + 3600_000 });
    expect(a.of("joined")).toHaveLength(1);

    const data = C.seal(key, room, ids[0]!, JSON.stringify({ e: "1", k: "msg", m: { id: "m", t: 1, txt: "On se retrouve au Peyrou" } }));
    send(a, { t: "pub", room, data });
    for (const p of [a, b, c]) expect(p.of("msg").map((m) => m.data)).toContain(data);
    const opened = C.open(key, room, b.of("msg")[0]!.data);
    expect(opened?.from).toBe(ids[0]!.signPk);
    expect(opened?.body).toContain("Peyrou");

    const dump = JSON.stringify([...relay.rooms.values()].map((r) => r.mail));
    expect(dump).not.toContain("Peyrou");
  });

  it("refuse un mauvais jeton", () => {
    const { phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    const intrus = phone();
    send(a, { t: "join", room, token, ends: clock.now() + 1000 });
    send(intrus, { t: "join", room, token: C.roomCreds(C.newGroupKey()).token, ends: clock.now() + 1000 });
    expect(intrus.of("err")[0]?.code).toBe("bad-token");
  });

  it("refuse de publier sans être entré", () => {
    const { phone, send } = setup();
    const p = phone();
    send(p, { t: "pub", room: "abc", data: "xyz" });
    expect(p.of("err")[0]?.code).toBe("not-joined");
  });

  it("un téléphone qui revient récupère les messages manqués, pas les anciens", () => {
    const { phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    send(a, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(a, { t: "pub", room, data: "AAA" });
    send(a, { t: "pub", room, data: "BBB" });
    const b = phone();
    send(b, { t: "join", room, token, ends: 0, since: 1 });
    expect(b.of("msg").map((m) => m.data)).toEqual(["BBB"]);
  });
});

describe("positions", () => {
  it("une seule dernière position par membre, effacée quand on coupe", () => {
    const { relay, phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    const b = phone();
    for (const p of [a, b]) send(p, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(a, { t: "pos", room, slot: "s1", data: "P1", until: clock.now() + 60_000 });
    send(a, { t: "pos", room, slot: "s1", data: "P2", until: clock.now() + 60_000 });
    const r = relay.rooms.get(room)!;
    expect([...r.pos.values()].map((p) => p.data)).toEqual(["P2"]);
    send(a, { t: "posoff", room, slot: "s1" });
    expect(r.pos.size).toBe(0);
    expect(b.of("posoff")).toHaveLength(1);
  });

  it("une position expirée est effacée toute seule", () => {
    const { relay, phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    send(a, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(a, { t: "pos", room, slot: "s1", data: "P", until: clock.now() + 60_000 });
    clock.add(61_000);
    relay.sweep();
    expect(relay.rooms.get(room)!.pos.size).toBe(0);
  });
});

describe("effacement du groupe", () => {
  it("à la fin de l'événement, le salon et tout son contenu disparaissent", () => {
    const { relay, phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    send(a, { t: "join", room, token, ends: clock.now() + 2 * 3600_000 });
    send(a, { t: "pub", room, data: "AAA" });
    send(a, { t: "pos", room, slot: "s", data: "P", until: clock.now() + 9e9 });
    clock.add(2 * 3600_000 + 1);
    relay.sweep();
    expect(relay.rooms.size).toBe(0);
    expect(a.of("closed")).toHaveLength(1);
  });

  it("une date de fin trop lointaine est ramenée à 4 jours", () => {
    const { relay, phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    send(phone(), { t: "join", room, token, ends: clock.now() + 365 * 24 * 3600_000 });
    expect(relay.rooms.get(room)!.ends).toBe(clock.now() + 4 * 24 * 3600_000);
  });

  it("seul l'orga (jeton admin) peut fermer le salon", () => {
    const { relay, phone, send, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const orga = phone();
    const membre = phone();
    send(orga, { t: "join", room, token, ends: clock.now() + 3600_000, admin: "secretAdmin" });
    send(membre, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(membre, { t: "close", room, admin: "autreChose" });
    expect(relay.rooms.has(room)).toBe(true);
    send(orga, { t: "close", room, admin: "secretAdmin" });
    expect(relay.rooms.has(room)).toBe(false);
  });
});

describe("exclusion et nouvelle clé", () => {
  it("l'exclu ne peut plus rien lire dans le nouveau salon", () => {
    const { phone, send, clock } = setup();
    const k1 = C.newGroupKey();
    const r1 = C.roomCreds(k1);
    const [orga, bob, eve] = [C.newIdentity(), C.newIdentity(), C.newIdentity()];
    const [po, pb, pe] = [phone(), phone(), phone()];
    for (const p of [po, pb, pe]) send(p, { t: "join", ...r1, ends: clock.now() + 3600_000 });

    // L'orga exclut Eve : nouvelle clé, scellée pour Bob seulement.
    const k2 = C.newGroupKey();
    const ev = { e: "x", k: "kick", pk: eve.signPk, ban: false, name: "Eve", keys: { [bob.signPk]: C.sealFor(bob.boxPk, k2) } };
    send(po, { t: "pub", room: r1.room, data: C.seal(k1, r1.room, orga, JSON.stringify(ev)) });

    const recu = (p: Fake) => JSON.parse(C.open(k1, r1.room, p.of("msg").at(-1)!.data)!.body);
    const pourBob = C.openSealed(bob, recu(pb).keys[bob.signPk]);
    expect(pourBob).toBe(k2);
    expect(recu(pe).keys[eve.signPk]).toBeUndefined();
    for (const sealed of Object.values(recu(pe).keys as Record<string, string>)) expect(C.openSealed(eve, sealed)).toBeNull();

    // Le groupe continue dans le salon de k2. Eve n'en a pas le jeton.
    const r2 = C.roomCreds(k2);
    send(po, { t: "join", ...r2, ends: clock.now() + 3600_000 });
    send(pe, { t: "join", room: r2.room, token: r1.token, ends: clock.now() + 3600_000 });
    expect(pe.of("err").at(-1)?.code).toBe("bad-token");
  });
});

describe("MEDIC", () => {
  const alert = (id: string) => ({ id, at: [3.8797, 43.6084], t: 0, note: "Conscient, gaz aux yeux", status: "open" });

  it("visible dans la zone, pas ailleurs, et sans nom", () => {
    const { phone, send } = setup();
    const ici = phone();
    const loin = phone();
    send(ici, { t: "medsub", cells: ["436:38"] });
    send(loin, { t: "medsub", cells: ["488:23"] });
    send(phone(), { t: "medpub", alert: { ...alert("m1"), name: "Nox" }, ctl: "ctl1" });
    expect(ici.of("med")).toHaveLength(1);
    expect(loin.of("med")).toHaveLength(0);
    expect(JSON.stringify(ici.of("med")[0])).not.toContain("Nox");
  });

  it("l'état n'avance que dans l'ordre, et seul l'auteur annule", () => {
    const { relay, phone, send } = setup();
    const a = phone();
    send(a, { t: "medsub", cells: ["436:38"] });
    send(a, { t: "medpub", alert: alert("m2"), ctl: "ctl2" });
    send(a, { t: "medupd", id: "m2", status: "onsite" });
    send(a, { t: "medupd", id: "m2", status: "enroute" });
    expect(relay.alerts.get("m2")!.alert.status).toBe("onsite");
    send(a, { t: "medcancel", id: "m2", ctl: "mauvais" });
    expect(relay.alerts.has("m2")).toBe(true);
    send(a, { t: "medcancel", id: "m2", ctl: "ctl2" });
    expect(relay.alerts.has("m2")).toBe(false);
  });

  it("disparaît 3 min après la prise en charge", () => {
    const { relay, phone, send, clock } = setup();
    const a = phone();
    send(a, { t: "medpub", alert: alert("m3"), ctl: "c" });
    send(a, { t: "medupd", id: "m3", status: "ok" });
    clock.add(3 * 60_000 + 1);
    relay.sweep();
    expect(relay.alerts.has("m3")).toBe(false);
  });
});

describe("protection", () => {
  it("refuse les trames mal formées et le flood", () => {
    const { relay, phone } = setup();
    const p = phone();
    relay.handle(p, "pas du json");
    expect(p.of("err")[0]?.code).toBe("bad-frame");
    for (let i = 0; i < 100; i++) relay.handle(p, JSON.stringify({ t: "ping" }));
    expect(p.of("err").some((e) => e.code === "too-fast")).toBe(true);
  });
});

/* ---------- De bout en bout, par une vraie connexion WebSocket ---------- */

describe("serveur réel", () => {
  let srv: ReturnType<typeof start>;
  beforeAll(() => {
    srv = start(0);
  });
  afterAll(async () => {
    await srv.close();
  });

  it("répond sur /health et relaie entre deux connexions", async () => {
    const url = `http://127.0.0.1:${srv.port()}`;
    expect(await (await fetch(url + "/health")).text()).toBe("ok");

    const { room, token } = C.roomCreds(C.newGroupKey());
    const connect = () =>
      new Promise<{ ws: WebSocket; got: ServerFrame[] }>((res) => {
        const ws = new WebSocket(url.replace("http", "ws") + "/ws");
        const got: ServerFrame[] = [];
        ws.on("message", (d) => got.push(JSON.parse(d.toString())));
        ws.on("open", () => res({ ws, got }));
      });
    const a = await connect();
    const b = await connect();
    for (const x of [a, b]) x.ws.send(JSON.stringify({ t: "join", room, token, ends: Date.now() + 60_000 }));
    await new Promise((r) => setTimeout(r, 100));
    a.ws.send(JSON.stringify({ t: "pub", room, data: "Q2hpZmZyw6k" }));
    await new Promise((r) => setTimeout(r, 100));
    expect(b.got.some((f) => f.t === "msg" && f.data === "Q2hpZmZyw6k")).toBe(true);
    a.ws.close();
    b.ws.close();
  });
});

describe("protection contre la saturation", () => {
  const rid = (i: number) => "r" + String(i).padStart(10, "0");
  const tok = "t".repeat(43);

  it("plafonne les connexions et les créations de salons par adresse", () => {
    const { relay, send, clock } = setup();
    const at = (ip: string) => {
      const f = new Fake();
      f.ip = ip;
      relay.open(f);
      return f;
    };
    const many = Array.from({ length: 2000 }, () => at("1.2.3.4"));
    const extra = at("1.2.3.4");
    expect(extra.closed).toBe(true);
    expect(at("5.6.7.8").closed).toBe(false);
    // 80 nouveaux salons en 10 min au plus depuis la même adresse.
    for (let i = 0; i < 300; i++) send(many[i]!, { t: "join", room: rid(i), token: tok, ends: clock.now() + 3600_000 });
    send(many[1500]!, { t: "join", room: rid(9999), token: tok, ends: clock.now() + 3600_000 });
    expect(many[1500]!.of("err").at(-1)?.code).toBe("too-fast");
    clock.add(10 * 60_000 + 1);
    send(many[1501]!, { t: "join", room: rid(10000), token: tok, ends: clock.now() + 3600_000 });
    expect(many[1501]!.of("joined").length).toBe(1);
  });

  it("ne crée pas de salon au-delà de 20 par connexion", () => {
    const { relay, phone, send, clock } = setup();
    const p = phone();
    for (let i = 0; i < 21; i++) send(p, { t: "join", room: rid(i), token: tok, ends: clock.now() + 3600_000 });
    expect(p.of("err").at(-1)?.code).toBe("too-many-rooms");
    expect(relay.rooms.size).toBe(20);
  });

  it("limite le débit en octets et la mémoire totale des boîtes aux lettres", () => {
    const { relay, phone, send, clock } = setup();
    const p = phone();
    send(p, { t: "join", room: rid(1), token: tok, ends: clock.now() + 3600_000 });
    const big = "A".repeat(2_900_000);
    send(p, { t: "pub", room: rid(1), data: big });
    send(p, { t: "pub", room: rid(1), data: big });
    send(p, { t: "pub", room: rid(1), data: big });
    expect(p.of("err").at(-1)?.code).toBe("too-fast");
    expect(relay.mailBytes()).toBe(2 * 2_900_000);
    // Un salon ne garde pas plus de 20 Mo.
    for (let i = 0; i < 30; i++) {
      clock.add(10_000);
      send(p, { t: "pub", room: rid(1), data: big });
    }
    expect(relay.mailBytes()).toBeLessThanOrEqual(20_000_000);
  });

  it("garde au plus 300 positions par salon", () => {
    const { phone, send, clock } = setup();
    const p = phone();
    send(p, { t: "join", room: rid(1), token: tok, ends: clock.now() + 3600_000 });
    for (let i = 0; i < 301; i++) {
      if (i % 50 === 0) clock.add(2000);
      send(p, { t: "pos", room: rid(1), slot: "s" + String(i).padStart(8, "0"), data: "x".repeat(40), until: clock.now() + 600_000 });
    }
    expect(p.of("err").at(-1)?.code).toBe("too-many-rooms");
  });
});
