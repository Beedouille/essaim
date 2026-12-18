import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseBisonFute } from "./trafic";

// Extrait réel du flux Bison Futé (Licence Ouverte), capturé le 25/11/2026.
const xml = readFileSync(new URL("./fixtures/bison-fute-extrait.xml", import.meta.url), "utf8");
const NOW = Date.parse("2026-11-25T17:30:00+01:00");

describe("trafic Bison Futé", () => {
  const ev = parseBisonFute(xml, NOW);

  it("lit des événements avec une position en France", () => {
    expect(ev.length).toBeGreaterThan(0);
    for (const e of ev) {
      expect(e.at[1]).toBeGreaterThan(41);
      expect(e.at[1]).toBeLessThan(52);
      expect(e.label).toMatch(/^[A-ZÉÈÊÂÎÔÛÇ ]+$/);
    }
  });

  it("écarte les événements terminés et les vieux arrêtés sans fin", () => {
    for (const e of ev) if (e.end !== null) expect(e.end).toBeGreaterThan(NOW);
    expect(ev.some((e) => /^Arrêté/.test(e.txt))).toBe(false);
  });

  it("reconnaît plusieurs sortes d'événements", () => {
    expect(new Set(ev.map((e) => e.kind)).size).toBeGreaterThan(1);
  });
});
