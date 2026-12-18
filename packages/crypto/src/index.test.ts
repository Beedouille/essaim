import { beforeAll, describe, expect, it } from "vitest";
import * as C from "./index";

beforeAll(async () => {
  await C.ready();
});

describe("messages de groupe", () => {
  it("un membre lit ce qu'un autre membre a écrit, et sait qui l'a écrit", () => {
    const k = C.newGroupKey();
    const { room } = C.roomCreds(k);
    const alice = C.newIdentity();
    const data = C.seal(k, room, alice, "Gaz place de la Comédie");
    const o = C.open(k, room, data);
    expect(o).toEqual({ from: alice.signPk, body: "Gaz place de la Comédie" });
  });

  it("sans la clé du groupe, on ne lit rien", () => {
    const k = C.newGroupKey();
    const { room } = C.roomCreds(k);
    const data = C.seal(k, room, C.newIdentity(), "secret");
    expect(C.open(C.newGroupKey(), room, data)).toBeNull();
  });

  it("le paquet chiffré ne contient pas le texte en clair", () => {
    const k = C.newGroupKey();
    const { room } = C.roomCreds(k);
    const data = C.seal(k, room, C.newIdentity(), "rendez-vous au Peyrou");
    expect(C.fromUtf8(C.fromB64(data))).not.toContain("Peyrou");
  });

  it("un paquet modifié en route est refusé", () => {
    const k = C.newGroupKey();
    const { room } = C.roomCreds(k);
    const raw = C.fromB64(C.seal(k, room, C.newIdentity(), "salut"));
    raw[raw.length - 3]! ^= 1;
    expect(C.open(k, room, C.toB64(raw))).toBeNull();
  });

  it("un paquet rejoué dans un autre salon est refusé", () => {
    const k = C.newGroupKey();
    const data = C.seal(k, "salon-a", C.newIdentity(), "salut");
    expect(C.open(k, "salon-b", data)).toBeNull();
  });
});

describe("ce que voit le serveur", () => {
  it("salon et jeton sont stables pour une même clé, différents pour une autre", () => {
    const k = C.newGroupKey();
    expect(C.roomCreds(k)).toEqual(C.roomCreds(k));
    expect(C.roomCreds(k).room).not.toBe(C.roomCreds(C.newGroupKey()).room);
  });

  it("ni le salon ni le jeton ne révèlent la clé", () => {
    const k = C.newGroupKey();
    const { room, token } = C.roomCreds(k);
    expect(room).not.toContain(k);
    expect(token).not.toBe(k);
  });
});

describe("nouvelle clé à l'exclusion d'un membre", () => {
  it("seul le destinataire ouvre la clé scellée pour lui", () => {
    const bob = C.newIdentity();
    const eve = C.newIdentity();
    const k2 = C.newGroupKey();
    const sealed = C.sealFor(bob.boxPk, k2);
    expect(C.openSealed(bob, sealed)).toBe(k2);
    expect(C.openSealed(eve, sealed)).toBeNull();
  });

  it("un membre exclu ne lit pas les messages chiffrés avec la nouvelle clé", () => {
    const old = C.newGroupKey();
    const k2 = C.newGroupKey();
    const r2 = C.roomCreds(k2).room;
    const msg = C.seal(k2, r2, C.newIdentity(), "après l'exclusion");
    expect(C.open(old, r2, msg)).toBeNull();
  });
});

describe("lien d'invitation", () => {
  it("se décode à l'identique", () => {
    const inv: C.Invite = { v: 1, k: C.newGroupKey(), w: false, o: C.newIdentity().signPk, n: "Rando", e: 1_900_000_000_000 };
    expect(C.decodeInvite(C.encodeInvite(inv))).toEqual(inv);
    expect(C.decodeInvite("#" + C.encodeInvite(inv))).toEqual(inv);
  });

  it("refuse un lien abîmé", () => {
    expect(C.decodeInvite("n-importe-quoi")).toBeNull();
    expect(C.decodeInvite(C.toB64(C.utf8('{"v":1,"k":"AAAA","o":"x","e":1}')))).toBeNull();
  });
});

describe("coffre protégé par le PIN", () => {
  it("le bon PIN rouvre le coffre, un mauvais non", () => {
    const box = C.vaultLock("4821", '{"pseudo":"Nox"}');
    expect(C.vaultUnlock("4821", box)).toBe('{"pseudo":"Nox"}');
    expect(C.vaultUnlock("4822", box)).toBeNull();
  });

  it("réenregistrer avec la clé de session reste lisible avec le PIN", () => {
    const box = C.vaultLock("0007", "v1");
    const key = C.vaultKey("0007", box.salt);
    const box2 = C.vaultLockWithKey(key, box.salt, "v2");
    expect(C.vaultUnlock("0007", box2)).toBe("v2");
  });
});

describe("comptes administrateur", () => {
  it("même identifiant + mot de passe = même clé, sur n'importe quel appareil", () => {
    const a = C.adminKeys("Fondateur", "correct horse battery");
    const b = C.adminKeys("fondateur", "correct horse battery");
    expect(a.pk).toBe(b.pk);
    expect(C.adminKeys("fondateur", "autre mot de passe").pk).not.toBe(a.pk);
    expect(C.adminKeys("autre", "correct horse battery").pk).not.toBe(a.pk);
  });

  it("la signature du défi se vérifie avec la clé publique, et seulement elle", () => {
    const k = C.adminKeys("fondateur", "correct horse battery");
    const sig = C.signText(k.sk, C.adminChallenge("n1"));
    expect(C.verifyText(k.pk, C.adminChallenge("n1"), sig)).toBe(true);
    expect(C.verifyText(k.pk, C.adminChallenge("n2"), sig)).toBe(false);
    expect(C.verifyText(C.adminKeys("x-y", "correct horse battery").pk, C.adminChallenge("n1"), sig)).toBe(false);
  });

  it("le mot de passe généré est long et lisible", () => {
    const p = C.newAdminPassword();
    expect(p.replace(/-/g, "")).toHaveLength(16);
    expect(p).toMatch(/^[A-Za-z2-9]{4}(-[A-Za-z2-9]{4}){3}$/);
  });

  it("l'identifiant de participant change d'un événement à l'autre", () => {
    const id = C.newIdentity();
    expect(C.eventParticipantId(id, "ev1")).toBe(C.eventParticipantId(id, "ev1"));
    expect(C.eventParticipantId(id, "ev1")).not.toBe(C.eventParticipantId(id, "ev2"));
  });
});

describe("comptes organisateurs", () => {
  it("même pseudo (majuscules ignorées) + même code = même clé ; autre code = autre clé", async () => {
    await C.ready();
    const a = C.userKeys("Nova", "123456");
    expect(C.userKeys("nova ", "123456").pk).toBe(a.pk);
    expect(C.userKeys("nova", "123457").pk).not.toBe(a.pk);
    expect(C.userKeys("nova2", "123456").pk).not.toBe(a.pk);
    // Clé différente de celle d'un admin avec les mêmes valeurs.
    expect(C.adminKeys("nova", "123456").pk).not.toBe(a.pk);
    const sig = C.signText(a.sk, C.userChallenge("n1"));
    expect(C.verifyText(a.pk, C.userChallenge("n1"), sig)).toBe(true);
    expect(C.verifyText(a.pk, C.adminChallenge("n1"), sig)).toBe(false);
  });
  it("valide pseudo et code", () => {
    expect(C.userIdOk("nova.42")).toBe(true);
    expect(C.userIdOk("no")).toBe(false);
    expect(C.userIdOk("Nova")).toBe(false);
    expect(C.userCodeOk("012345")).toBe(true);
    expect(C.userCodeOk("1234")).toBe(false);
    expect(C.userCodeOk("12345a")).toBe(false);
  });
});
