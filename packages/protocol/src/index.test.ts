import { describe, expect, it } from "vitest";
import { LIMITS, ORGA_ONLY, PROTOCOL_VERSION, medicCell, medicCells, parseClient } from "./index";

describe("protocole", () => {
  it("annonce la version 1", () => {
    expect(PROTOCOL_VERSION).toBe(1);
  });

  it("accepte une trame d'entrée dans un salon bien formée", () => {
    const f = parseClient(JSON.stringify({ t: "join", room: "abc_-1", token: "tok", ends: 1, since: 3 }));
    expect(f).toEqual({ t: "join", room: "abc_-1", token: "tok", ends: 1, since: 3, admin: undefined });
  });

  it("refuse le JSON cassé, les types inconnus et les champs manquants", () => {
    expect(parseClient("{")).toBeNull();
    expect(parseClient(JSON.stringify({ t: "rm-rf" }))).toBeNull();
    expect(parseClient(JSON.stringify({ t: "pub", room: "a" }))).toBeNull();
    expect(parseClient(JSON.stringify({ t: "pub", room: "a b", data: "x" }))).toBeNull();
  });

  it("refuse une position trop lourde", () => {
    const data = "A".repeat(LIMITS.posBytes + 1);
    expect(parseClient(JSON.stringify({ t: "pos", room: "r", slot: "s", data, until: 1 }))).toBeNull();
  });

  it("une alerte medic ne passe que sans champ inattendu dangereux et avec des coordonnées valides", () => {
    const ok = { id: "m1", at: [3.88, 43.61], t: 1, note: "Conscient", status: "open" };
    expect(parseClient(JSON.stringify({ t: "medpub", alert: ok, ctl: "c" }))).not.toBeNull();
    expect(parseClient(JSON.stringify({ t: "medpub", alert: { ...ok, at: [500, 1] }, ctl: "c" }))).toBeNull();
    expect(parseClient(JSON.stringify({ t: "medpub", alert: { ...ok, status: "boom" }, ctl: "c" }))).toBeNull();
  });
});

describe("cases MEDIC", () => {
  it("Montpellier tombe dans une case de la taille d'une ville", () => {
    expect(medicCell(3.8797, 43.6084)).toBe("436:38");
  });

  it("9 cases autour, dont la sienne", () => {
    const c = medicCells(3.8797, 43.6084);
    expect(c).toHaveLength(9);
    expect(c).toContain("436:38");
    expect(new Set(c).size).toBe(9);
  });
});

describe("droits", () => {
  it("modifier le trajet ou exclure est réservé aux orgas, écrire dans le fil non", () => {
    expect(ORGA_ONLY.has("route")).toBe(true);
    expect(ORGA_ONLY.has("kick")).toBe(true);
    expect(ORGA_ONLY.has("msg")).toBe(false);
    expect(ORGA_ONLY.has("sig")).toBe(false);
  });
});
