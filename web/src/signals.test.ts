import { describe, expect, it } from "vitest";
import { SIG_LIFE, confirmedExpiry, expiryAt, isAlive, isFading } from "./signals";

const MIN = 60_000;

describe("durée de vie des signalements", () => {
  it("vit 15 min après sa création", () => {
    const exp = expiryAt(0, 0);
    expect(exp).toBe(15 * MIN);
    expect(isAlive({ t: 0, exp }, 14 * MIN)).toBe(true);
    expect(isAlive({ t: 0, exp }, 15 * MIN)).toBe(false);
  });

  it("« toujours là » repousse la fin à 15 min après la confirmation", () => {
    const exp = confirmedExpiry(expiryAt(0, 0), 10 * MIN, 10 * MIN);
    expect(exp).toBe(25 * MIN);
  });

  it("une vieille confirmation reçue en retard ne raccourcit rien", () => {
    const exp = confirmedExpiry(20 * MIN, 1 * MIN, 12 * MIN);
    expect(exp).toBe(20 * MIN);
  });

  it("une heure dans le futur (téléphone mal réglé) est ramenée à maintenant", () => {
    expect(expiryAt(60 * MIN, 5 * MIN)).toBe(5 * MIN + SIG_LIFE);
  });

  it("s'estompe dans ses 4 dernières minutes", () => {
    expect(isFading({ t: 0, exp: 15 * MIN }, 10 * MIN)).toBe(false);
    expect(isFading({ t: 0, exp: 15 * MIN }, 12 * MIN)).toBe(true);
  });
});
