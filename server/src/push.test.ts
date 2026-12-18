import { beforeAll, describe, expect, it } from "vitest";
import * as C from "@essaim/crypto";
import { Push, type PushSub } from "./push";
import { Relay, type Conn } from "./relay";

class Fake implements Conn {
  send() {}
  close() {}
}

beforeAll(async () => {
  await C.ready();
});

const sub = (n: string): PushSub => ({ endpoint: "https://push.example.org/" + n + "-0123456789", keys: { p256dh: "BA" + n, auth: "au" + n } });

function setup() {
  let t = 1_000_000;
  const clock = { now: () => t, add: (ms: number) => (t += ms) };
  const sent: { endpoint: string; payload: string; urgent: boolean }[] = [];
  const push = new Push(null, { now: clock.now, send: async (s, payload, urgent) => sent.push({ endpoint: s.endpoint, payload, urgent }) });
  const relay = new Relay(clock.now, { push });
  const send = (c: Conn, f: object) => relay.handle(c, JSON.stringify(f));
  const phone = () => {
    const f = new Fake();
    relay.open(f);
    return f;
  };
  return { relay, push, sent, clock, send, phone };
}

describe("notifications appli fermée (version web)", () => {
  it("prévient le téléphone fermé, pas celui qui est connecté, et ne dit rien du contenu", () => {
    const { push, sent, send, phone, relay, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    const b = phone();
    for (const p of [a, b]) send(p, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(b, { t: "pushsub", sub: sub("b"), rooms: [room], cells: [] });
    send(a, { t: "pub", room, data: "Q2hpZmZyw6k" });
    expect(sent).toHaveLength(0);
    relay.gone(b);
    send(a, { t: "pub", room, data: "Q2hpZmZyw6k" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.payload).not.toContain("Q2hpZmZyw6k");
    expect(JSON.parse(sent[0]!.payload).b).toBe("Nouvelle activité dans un de tes groupes.");
    send(a, { t: "pub", room, data: "QUFB" });
    expect(sent).toHaveLength(1);
    clock.add(61_000);
    send(a, { t: "pub", room, data: "QkJC" });
    expect(sent).toHaveLength(2);
    expect(push.size()).toBe(1);
  });

  it("alerte MEDIC : les medics de la zone sont prévenus tout de suite", () => {
    const { sent, send, phone, relay } = setup();
    const medic = phone();
    send(medic, { t: "pushsub", sub: sub("m"), rooms: [], cells: ["436:38"] });
    relay.gone(medic);
    send(phone(), { t: "medpub", alert: { id: "m1", at: [3.8797, 43.6084], t: 0, note: "Conscient", status: "open" }, ctl: "c" });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.urgent).toBe(true);
    expect(sent[0]!.payload).not.toContain("Conscient");
  });

  it("l'adresse de notification est oubliée à la fin du salon", () => {
    const { push, send, phone, relay, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    send(a, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(a, { t: "pushsub", sub: sub("a"), rooms: [room], cells: [] });
    expect(push.size()).toBe(1);
    clock.add(3600_001);
    relay.sweep();
    expect(push.size()).toBe(0);
  });

  it("refuse une adresse de notification qui n'est pas en https", () => {
    const { push, send, phone } = setup();
    send(phone(), { t: "pushsub", sub: { endpoint: "http://evil.example/x-0123456789", keys: { p256dh: "a", auth: "b" } }, rooms: [], cells: [] });
    expect(push.size()).toBe(0);
  });
});

describe("ping", () => {
  it("un message marqué urgent part tout de suite en notification prioritaire, sans contenu", () => {
    const { sent, send, phone, relay, clock } = setup();
    const { room, token } = C.roomCreds(C.newGroupKey());
    const a = phone();
    const b = phone();
    for (const p of [a, b]) send(p, { t: "join", room, token, ends: clock.now() + 3600_000 });
    send(b, { t: "pushsub", sub: sub("b"), rooms: [room], cells: [] });
    relay.gone(b);
    send(a, { t: "pub", room, data: "QUFB" });
    send(a, { t: "pub", room, data: "QkJC", alert: true });
    expect(sent).toHaveLength(2);
    expect(sent[1]!.urgent).toBe(true);
    expect(JSON.parse(sent[1]!.payload).tag).toBe("ping");
    expect(sent[1]!.payload).not.toContain("QkJC");
  });
});
