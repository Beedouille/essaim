/*
 * ESSAIM — avions et hélicos (ADS-B), relayés par le serveur.
 *
 * Les sources ouvertes (adsb.lol, adsb.fi, OpenSky) n'autorisent pas les
 * navigateurs à les interroger directement, et limitent le nombre d'appels.
 * Le serveur les interroge donc à la place des téléphones :
 *  - il ne reçoit qu'une case de 0,5° (~50 km), jamais une position précise ;
 *  - il garde chaque réponse 8 s : tous les téléphones d'une même zone
 *    partagent le même appel ;
 *  - il ne journalise rien.
 * Aucune clé, aucun compte : ces sources sont gratuites.
 */

export interface Aircraft {
  hex: string;
  cs: string;
  reg: string;
  type: string;
  lat: number;
  lon: number;
  /** Altitude en mètres. */
  alt: number;
  /** Vitesse en km/h. */
  spd: number;
  trk: number;
  mil: boolean;
  sq: string;
  heli: boolean;
  gnd: boolean;
}

export interface SkyAnswer {
  src: string;
  ac: Aircraft[];
}

const HELI = /^(EC|H1|H6|AS3|AS5|AS6|A10|A11|A12|A13|A14|A16|A169|A189|AW|B06|B04|B2|B4|R22|R44|R66|S76|S92|NH9|EH10|MI|KA|BK17|EN28|G2CA|HUCO|LYNX|PUMA|ALO)/;

type Raw = Record<string, unknown>;
const num = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);
const str = (x: unknown): string => (typeof x === "string" ? x.trim() : "");

/** Format « readsb » (adsb.lol, adsb.fi). */
function fromReadsb(a: Raw): Aircraft | null {
  const lat = num(a.lat);
  const lon = num(a.lon);
  const hex = str(a.hex);
  if (lat === null || lon === null || !hex) return null;
  const gnd = a.alt_baro === "ground";
  const altFt = gnd ? 0 : num(a.alt_baro) ?? num(a.alt_geom) ?? 0;
  const type = str(a.t);
  return {
    hex,
    cs: str(a.flight),
    reg: str(a.r),
    type,
    lat,
    lon,
    alt: Math.round(altFt * 0.3048),
    spd: Math.round((num(a.gs) ?? 0) * 1.852),
    trk: num(a.track) ?? num(a.true_heading) ?? 0,
    mil: ((num(a.dbFlags) ?? 0) & 1) === 1,
    sq: str(a.squawk),
    heli: a.category === "A7" || HELI.test(type),
    gnd,
  };
}

/** Format OpenSky (tableaux). */
function fromOpenSky(s: unknown[]): Aircraft | null {
  const lat = num(s[6]);
  const lon = num(s[5]);
  const hex = str(s[0]);
  if (lat === null || lon === null || !hex) return null;
  return {
    hex,
    cs: str(s[1]),
    reg: "",
    type: "",
    lat,
    lon,
    alt: Math.round(num(s[7]) ?? num(s[13]) ?? 0),
    spd: Math.round((num(s[9]) ?? 0) * 3.6),
    trk: num(s[10]) ?? 0,
    mil: false,
    sq: str(s[14]),
    heli: s[17] === 8,
    gnd: s[8] === true,
  };
}

async function getJson(url: string): Promise<unknown> {
  const r = await fetch(url, { signal: AbortSignal.timeout(7000), headers: { "user-agent": "essaim-relais (open source, non commercial)" } });
  if (!r.ok) throw new Error(String(r.status));
  return r.json();
}

const list = <T>(x: unknown, k: string): T[] => {
  const v = (x as Record<string, unknown> | null)?.[k];
  return Array.isArray(v) ? (v as T[]) : [];
};

/** Sources, dans l'ordre. Rayon 250 milles nautiques (~460 km). */
const SOURCES: { n: string; near: (la: number, lo: number) => Promise<Aircraft[]>; hex: (h: string) => Promise<Aircraft[]> }[] = [
  {
    n: "adsb.lol",
    near: async (la, lo) => list<Raw>(await getJson(`https://api.adsb.lol/v2/point/${la}/${lo}/250`), "ac").map(fromReadsb).filter((a): a is Aircraft => !!a),
    hex: async (h) => list<Raw>(await getJson(`https://api.adsb.lol/v2/hex/${h}`), "ac").map(fromReadsb).filter((a): a is Aircraft => !!a),
  },
  {
    n: "adsb.fi",
    near: async (la, lo) => list<Raw>(await getJson(`https://opendata.adsb.fi/api/v2/lat/${la}/lon/${lo}/dist/250`), "aircraft").map(fromReadsb).filter((a): a is Aircraft => !!a),
    hex: async (h) => list<Raw>(await getJson(`https://opendata.adsb.fi/api/v2/hex/${h}`), "aircraft").map(fromReadsb).filter((a): a is Aircraft => !!a),
  },
  {
    n: "OpenSky",
    near: async (la, lo) =>
      list<unknown[]>(await getJson(`https://opensky-network.org/api/states/all?lamin=${la - 3}&lomin=${lo - 4}&lamax=${la + 3}&lomax=${lo + 4}&extended=1`), "states")
        .map(fromOpenSky)
        .filter((a): a is Aircraft => !!a),
    hex: async (h) =>
      list<unknown[]>(await getJson(`https://opensky-network.org/api/states/all?icao24=${h}&extended=1`), "states")
        .map(fromOpenSky)
        .filter((a): a is Aircraft => !!a),
  },
];

const TTL = 8000;
const cache = new Map<string, { t: number; v: Promise<SkyAnswer> }>();

function cached(key: string, make: () => Promise<SkyAnswer>): Promise<SkyAnswer> {
  const now = Date.now();
  for (const [k, c] of cache) if (now - c.t > TTL * 4) cache.delete(k);
  const c = cache.get(key);
  if (c && now - c.t < TTL) return c.v;
  const v = make();
  cache.set(key, { t: now, v });
  return v;
}

async function firstWorking(fn: (s: (typeof SOURCES)[number]) => Promise<Aircraft[]>): Promise<SkyAnswer> {
  for (const s of SOURCES) {
    try {
      return { src: s.n, ac: await fn(s) };
    } catch {
      /* source suivante */
    }
  }
  return { src: "injoignable", ac: [] };
}

/** Arrondit à une case de 0,5° : le serveur ne connaît que la zone. */
export const cell = (x: number): number => Math.round(x * 2) / 2;

export function skyNear(la: number, lo: number): Promise<SkyAnswer> {
  const a = cell(la);
  const o = cell(lo);
  return cached(`p:${a}:${o}`, () => firstWorking((s) => s.near(a, o)));
}

export function skyHex(hex: string): Promise<SkyAnswer> {
  return cached(`h:${hex}`, () => firstWorking((s) => s.hex(hex)));
}
