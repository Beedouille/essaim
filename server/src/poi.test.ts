import { describe, expect, it } from "vitest";
import { kindOf, parseOverpass, poiCell } from "./poi";

describe("points utiles", () => {
  it("reconnaît eau potable, toilettes, pharmacies, défibrillateurs, tram", () => {
    expect(kindOf({ amenity: "drinking_water" })).toBe("water");
    expect(kindOf({ man_made: "water_tap", drinking_water: "yes" })).toBe("water");
    expect(kindOf({ man_made: "water_tap", drinking_water: "no" })).toBeNull();
    expect(kindOf({ amenity: "toilets" })).toBe("toilets");
    expect(kindOf({ healthcare: "pharmacy" })).toBe("pharmacy");
    expect(kindOf({ emergency: "defibrillator" })).toBe("aed");
    expect(kindOf({ railway: "tram_stop" })).toBe("tram");
  });

  it("lit la réponse d'Overpass, y compris les bâtiments (centre)", () => {
    const p = parseOverpass({ elements: [
      { type: "node", id: 1, lat: 43.61, lon: 3.88, tags: { amenity: "toilets" } },
      { type: "way", id: 2, center: { lat: 43.62, lon: 3.87 }, tags: { amenity: "pharmacy", name: "Pharmacie de la Comédie", opening_hours: "Mo-Sa 09:00-19:00" } },
      { type: "node", id: 3, lat: 43.6, lon: 3.8, tags: { shop: "bakery" } },
    ] });
    expect(p).toHaveLength(2);
    expect(p[0]).toMatchObject({ k: "toilets", name: "Toilettes", at: [3.88, 43.61] });
    expect(p[1]).toMatchObject({ k: "pharmacy", name: "Pharmacie de la Comédie", hours: "Mo-Sa 09:00-19:00" });
  });

  it("le serveur ne reçoit qu'une case d'environ 2 km", () => {
    expect(poiCell(43.6084)).toBeCloseTo(43.6, 5);
    expect(poiCell(3.8797)).toBeCloseTo(3.88, 5);
  });
});
