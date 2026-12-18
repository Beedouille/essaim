/*
 * ESSAIM — trafic routier, d'après Bison Futé (données publiques de l'État,
 * Licence Ouverte). Couverture : routes nationales et autoroutes de France,
 * pas les rues de ville.
 *
 * Le serveur relit le flux national toutes les 5 min, n'en garde que les
 * événements en cours, et renvoie à chaque téléphone ceux d'une zone
 * arrondie (case de 0,5°, rayon ~100 km). Aucun journal.
 */
import { XMLParser } from "fast-xml-parser";
import { cell } from "./ciel.js";

export const BISON_FUTE = "https://tipi.bison-fute.gouv.fr/bison-fute-ouvert/publicationsDIR/Evenementiel-DIR/grt/RRN/content.xml";

export type TrafficKind = "accident" | "bouchon" | "fermeture" | "travaux" | "obstacle" | "chaussee" | "deviation" | "manif";

export interface TrafficEvent {
  id: string;
  kind: TrafficKind;
  /** Mot affiché sur la carte, en capitales. */
  label: string;
  at: [number, number];
  /** Fin du tronçon touché, s'il y en a un. */
  to?: [number, number];
  road: string;
  txt: string;
  /** Fin prévue (ms), si connue. */
  end: number | null;
}

type Node = Record<string, unknown>;

/** Parcourt l'arbre et renvoie toutes les valeurs de la clé `k`. */
function all(o: unknown, k: string, out: unknown[] = []): unknown[] {
  if (Array.isArray(o)) for (const x of o) all(x, k, out);
  else if (o && typeof o === "object") {
    for (const [kk, v] of Object.entries(o as Node)) {
      if (kk === k) {
        if (Array.isArray(v)) out.push(...v);
        else out.push(v);
      } else all(v, k, out);
    }
  }
  return out;
}
const first = (o: unknown, k: string): unknown => all(o, k)[0];
const text = (v: unknown): string => {
  if (v == null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v);
  if (typeof v === "object" && "#text" in (v as Node)) return String((v as Node)["#text"]);
  return "";
};
const time = (v: unknown): number | null => {
  const t = Date.parse(text(v));
  return Number.isFinite(t) ? t : null;
};

const KIND: Record<string, [TrafficKind, string]> = {
  Accident: ["accident", "ACCIDENT"],
  AbnormalTraffic: ["bouchon", "BOUCHON"],
  VehicleObstruction: ["obstacle", "VÉHICULE ARRÊTÉ"],
  GeneralObstruction: ["obstacle", "OBSTACLE"],
  EnvironmentalObstruction: ["obstacle", "OBSTACLE"],
  InfrastructureDamageObstruction: ["obstacle", "CHAUSSÉE ABÎMÉE"],
  AnimalPresenceObstruction: ["obstacle", "ANIMAUX"],
  RoadOrCarriagewayOrLaneManagement: ["fermeture", "VOIE FERMÉE"],
  MaintenanceWorks: ["travaux", "TRAVAUX"],
  ConstructionWorks: ["travaux", "TRAVAUX"],
  WeatherRelatedRoadConditions: ["chaussee", "CHAUSSÉE"],
  NonWeatherRelatedRoadConditions: ["chaussee", "CHAUSSÉE"],
  ReroutingManagement: ["deviation", "DÉVIATION"],
  PublicEvent: ["manif", "ÉVÉNEMENT"],
  DisturbanceActivity: ["manif", "MANIFESTATION"],
};

/** Événements sans date de fin et commencés il y a plus de 3 jours : souvent des arrêtés permanents. */
const STALE = 3 * 24 * 3600_000;

export function parseBisonFute(xml: string, now = Date.now()): TrafficEvent[] {
  const p = new XMLParser({ removeNSPrefix: true, ignoreAttributes: false, attributeNamePrefix: "@_" });
  const doc = p.parse(xml) as Node;
  const out: TrafficEvent[] = [];
  for (const r of all(doc, "situationRecord") as Node[]) {
    const type = String(r["@_type"] ?? "").replace(/^.*:/, "");
    const k = KIND[type];
    if (!k) continue;
    const spec = first(r, "validityTimeSpecification");
    const start = time(first(spec, "overallStartTime"));
    const end = time(first(spec, "overallEndTime"));
    if (start !== null && start > now + 3600_000) continue;
    if (end !== null && end < now) continue;
    if (end === null && start !== null && now - start > STALE) continue;

    const pts = (all(first(r, "groupOfLocations"), "pointCoordinates") as Node[])
      .map((c) => [Number(text(c.longitude)), Number(text(c.latitude))] as [number, number])
      .filter(([lo, la]) => Number.isFinite(lo) && Number.isFinite(la) && Math.abs(la) <= 90 && Math.abs(lo) <= 180);
    if (!pts.length) continue;

    let [kind, label] = k;
    const mgmt = text(first(r, "roadOrCarriagewayOrLaneManagementType"));
    if (kind === "fermeture") {
      if (mgmt === "roadClosed" || mgmt === "closedPermanentlyForTheWinter") label = "ROUTE FERMÉE";
      else if (mgmt === "weightRestrictionInOperation") continue;
    }
    if (kind === "bouchon") {
      const a = text(first(r, "abnormalTrafficType"));
      label = a === "slowTraffic" ? "RALENTISSEMENT" : "BOUCHON";
    }

    const comments = (all(r, "generalPublicComment") as Node[])
      .filter((c) => text(c.commentType) === "description")
      .map((c) => text(first(c, "value")))
      .filter((t) => t && !/^Arrêté\b/i.test(t));
    const road = text(first(r, "roadNumber")).replace(/^([AN])0*(\d)/, "$1$2");

    out.push({
      id: String(r["@_id"] ?? out.length),
      kind,
      label,
      at: pts[0] as [number, number],
      ...(pts[1] ? { to: pts[1] } : {}),
      road,
      txt: comments.join(" · ").slice(0, 240),
      end,
    });
  }
  return out;
}

/* ---------- Cache national, relu toutes les 5 min ---------- */

const TTL = 5 * 60_000;
let last: { t: number; v: Promise<TrafficEvent[]> } | null = null;

function national(): Promise<TrafficEvent[]> {
  const t = Date.now();
  if (last && t - last.t < TTL) return last.v;
  const prev = last;
  const v = fetch(BISON_FUTE, { signal: AbortSignal.timeout(30_000), headers: { "user-agent": "essaim-relais (open source, non commercial)" } })
    .then((r) => {
      if (!r.ok) throw new Error(String(r.status));
      return r.text();
    })
    .then((x) => parseBisonFute(x))
    // En cas d'échec, on garde la dernière version connue.
    .catch(() => (prev ? prev.v : []));
  last = { t, v };
  return v;
}

const km = (a: [number, number], b: [number, number]): number => {
  const r = Math.PI / 180;
  const x = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
};

/** Événements à ~100 km d'une case de 0,5°. */
export async function trafficNear(la: number, lo: number): Promise<{ src: string; ev: TrafficEvent[] }> {
  const c: [number, number] = [cell(lo), cell(la)];
  const ev = (await national()).filter((e) => km(c, e.at) < 100);
  return { src: "Bison Futé", ev };
}
