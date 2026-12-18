/*
 * ESSAIM — points utiles (eau potable, toilettes, pharmacies, défibrillateurs,
 * tram), d'après OpenStreetMap via Overpass.
 *
 * Le serveur principal d'Overpass est souvent saturé et refuse certains
 * appels : on essaie plusieurs miroirs publics, et on garde chaque zone une
 * 12 heures (ces lieux ne bougent pas). Le serveur ne reçoit qu'une case de
 * ~2 km, jamais une position précise. Aucun journal.
 * Chaque zone est gardée 12 h ; si tous les miroirs échouent, on rend la
 * dernière réponse connue plutôt qu'une liste vide.
 */

export type PoiKind = "water" | "toilets" | "pharmacy" | "aed" | "tram";

export interface Poi {
  id: string;
  k: PoiKind;
  name: string;
  at: [number, number];
  hours: string;
}

const MIRRORS = [
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

/** Case de 0,02° (~2 km) ; on cherche dans un carré de ~3,5 km autour. */
const STEP = 0.02;
const PAD = 0.016;
export const poiCell = (x: number): number => Math.round(x / STEP) * STEP;

const NAMES: Record<PoiKind, string> = { water: "Eau potable", toilets: "Toilettes", pharmacy: "Pharmacie", aed: "Défibrillateur", tram: "Arrêt de tram" };

type El = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> };

export function kindOf(t: Record<string, string>): PoiKind | null {
  if (t.amenity === "drinking_water" || (t.drinking_water === "yes" && (t.amenity === "water_point" || t.man_made === "water_tap" || t.amenity === "fountain"))) return "water";
  if (t.amenity === "toilets") return "toilets";
  if (t.amenity === "pharmacy" || t.healthcare === "pharmacy") return "pharmacy";
  if (t.emergency === "defibrillator") return "aed";
  if (t.railway === "tram_stop") return "tram";
  return null;
}

export function parseOverpass(j: { elements?: El[] }): Poi[] {
  const out: Poi[] = [];
  for (const e of j.elements ?? []) {
    const t = e.tags ?? {};
    const k = kindOf(t);
    const lat = e.lat ?? e.center?.lat;
    const lon = e.lon ?? e.center?.lon;
    if (!k || lat == null || lon == null) continue;
    out.push({ id: e.type + e.id, k, name: (t.name ?? NAMES[k]).slice(0, 80), at: [lon, lat], hours: (t.opening_hours ?? "").slice(0, 80) });
  }
  return out;
}

function query(la: number, lo: number): string {
  const b = `(${(la - PAD).toFixed(4)},${(lo - PAD).toFixed(4)},${(la + PAD).toFixed(4)},${(lo + PAD).toFixed(4)})`;
  return (
    `[out:json][timeout:25];(` +
    `node[amenity=drinking_water]${b};node[drinking_water=yes][amenity=water_point]${b};node[drinking_water=yes][man_made=water_tap]${b};node[drinking_water=yes][amenity=fountain]${b};` +
    `nwr[amenity=toilets]${b};nwr[amenity=pharmacy]${b};nwr[healthcare=pharmacy]${b};node[emergency=defibrillator]${b};node[railway=tram_stop]${b};` +
    `);out center 600;`
  );
}

async function ask(url: string, q: string): Promise<Poi[]> {
  const r = await fetch(url, {
    method: "POST",
    body: "data=" + encodeURIComponent(q),
    headers: { "content-type": "application/x-www-form-urlencoded", "user-agent": "essaim-relais/1.0 (+https://essaim-app.fr)" },
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(String(r.status));
  return parseOverpass((await r.json()) as { elements?: El[] });
}

/* 12 h : ces lieux ne bougent pas, et les miroirs Overpass sont fragiles. */
const TTL = 12 * 3600_000;
const cache = new Map<string, { t: number; v: Promise<{ src: string; poi: Poi[] }>; ok?: { src: string; poi: Poi[] } }>();

export function poiNear(la: number, lo: number): Promise<{ src: string; poi: Poi[] }> {
  const a = poiCell(la);
  const o = poiCell(lo);
  const key = a.toFixed(2) + ":" + o.toFixed(2);
  const now = Date.now();
  if (cache.size > 2000) cache.clear();
  const c = cache.get(key);
  if (c && now - c.t < TTL) return c.v;
  const q = query(a, o);
  const v = (async () => {
    for (const m of MIRRORS) {
      try {
        const poi = await ask(m, q);
        const res = { src: new URL(m).hostname, poi };
        const e = cache.get(key);
        if (e) e.ok = res;
        return res;
      } catch {
        /* miroir suivant */
      }
    }
    // Tous injoignables : on rend la dernière réponse connue, et on la garde
    // pour la suite (la prochaine demande réessaiera les miroirs).
    const old = c?.ok;
    if (old) cache.set(key, { t: 0, v: Promise.resolve(old), ok: old });
    else cache.delete(key);
    return old ?? { src: "injoignable", poi: [] };
  })();
  cache.set(key, { t: now, v, ok: c?.ok });
  return v;
}
