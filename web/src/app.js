/*
 * ESSAIM — interface, reprise de prototype/essaim-demo.html.
 * Les parties simulées de la démo sont remplacées par de vrais échanges
 * chiffrés (voir group.ts). Le rendu et les comportements restent ceux de la démo.
 */
import maplibregl from "maplibre-gl";
import * as THREE from "three";
import qrcode from "qrcode-generator";
import * as C from "@essaim/crypto";
import { EV_RADIUS_KM, crowdCell, crowdCellBox } from "@essaim/protocol";
import { Groups } from "./group";
import { PUBLIC_ORIGIN } from "./config";
import { confirmedExpiry, expiryAt, isAlive, isFading } from "./signals";
import { askNotif, iosNeedsHomeScreen, notify, notifState, pushSubscription } from "./notify";
import { isNative, onAppResume, onNotifTap, watchPosition } from "./native";
import { forget as forgetSession, isRemembered } from "./remember";

export function boot(SESSION, INVITE, OPTS = {}) {
/* ============ Données de base ============ */
const CENTER = [3.8790, 43.6100];
const AMB = {
  clear:{n:"Dégagé",sky:"#0d0817",ground:"#09080c",water:"#150a28",green:"#0b1513",block:"#18131f",ext:"#1d1726",edge:"#ff2e93",road:"#211b2a",major:"#ff2e93",label:"#9c8fa8",fx:"#f3edf6"},
  rain:{n:"Pluie",sky:"#0a0d19",ground:"#07080e",water:"#0f0d27",green:"#09130f",block:"#14141e",ext:"#191a26",edge:"#e0479f",road:"#2c2e44",major:"#ff5aa8",label:"#9496b3",fx:"#7f8cff"},
  fog:{n:"Brouillard",sky:"#1b1821",ground:"#131117",water:"#19152b",green:"#131a17",block:"#1e1b23",ext:"#24212a",edge:"#8a3a66",road:"#24202b",major:"#c2427f",label:"#a69ab0",fx:"#3a3443"},
  storm:{n:"Orage",sky:"#090519",ground:"#050409",water:"#0d0622",green:"#070e0c",block:"#110d1b",ext:"#161124",edge:"#b04dff",road:"#1a1528",major:"#ff2e93",label:"#9a8eb6",fx:"#ece5ff"},
  snow:{n:"Neige",sky:"#16151d",ground:"#1b1a23",water:"#13112b",green:"#232a2d",block:"#1f1d27",ext:"#a9a2b8",edge:"#ff2e93",road:"#2d2a36",major:"#ff74b9",label:"#c6bdd2",fx:"#f2eff9"},
  heat:{n:"Canicule",sky:"#180a0d",ground:"#100807",water:"#1b0a20",green:"#16130a",block:"#1e1213",ext:"#261617",edge:"#ff4f6e",road:"#28181b",major:"#ff4f8e",label:"#b29a9c",fx:"#ff7a1f"}
};
const IC = {
  gaz:'<path d="M4 15c2-2 4 2 6 0s4 2 6 0 4 2 4 2"/><path d="M4 10c2-2 4 2 6 0s4 2 6 0 4 2 4 2"/><path d="M8 5h8"/>',
  stop:'<path d="M12 3l9 9-9 9-9-9z"/><path d="M9 9l6 6M15 9l-6 6"/>',
  police:'<path d="M12 3l8 3v6c0 5-4 8-8 9-4-1-8-4-8-9V6z"/><path d="M9 12h6"/>',
  helico:'<path d="M3 5h18M12 5v4"/><path d="M6 13a6 4 0 0 0 12 0 6 4 0 0 0-12 0z"/><path d="M18 13h3M9 19h6"/>',
  cortege:'<path d="M5 8v12M12 6v14M19 8v12"/><path d="M3 4h4M10 2h4M17 4h4"/>',
  accident:'<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  nasse:'<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M14 4h4v4"/><path d="M12 12h.5"/>',
  rally:'<path d="M12 2l10 10-10 10L2 12z"/><path d="M12 8l4 4-4 4-4-4z"/>',
  wifi:'<path d="M2 9a15 15 0 0 1 20 0M5 13a10 10 0 0 1 14 0M8.5 16.5a5 5 0 0 1 7 0"/><path d="M12 20h.5"/>',
  cam:'<path d="M3 7h13v10H3z"/><path d="M16 11l5-3v8l-5-3"/>',
  pin:'<path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><path d="M12 10h.5"/>',
  plane:'<path d="M12 2v20M4 12l8-3 8 3M8 20l4-2 4 2"/>',
  share:'<circle cx="12" cy="12" r="3"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  trash:'<path d="M4 7h16M9 7V4h6v3M6 7l1 14h10l1-14"/>',
  medic:'<path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/>'
};
const MEDSVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z"/></svg>';
let PROF = SESSION.data.prof;
const myName = () => PROF.name.trim() || "Toi";
const DAYB = { sky:"#cdd3e3", ground:"#d9d4de", water:"#9a8bc9", green:"#b3c8b9", ext:"#f1edf4", edge:"#ff2e93", road:"#fbfafc", major:"#ff2e93", label:"#3b3147", fx:"#5a6488" };
const DAYO = {
  rain:{ sky:"#aab1c3", ground:"#c4c1cf", road:"#e6e6f0", ext:"#dedbe6", fx:"#4a5680", label:"#2f2a3d" },
  fog:{ sky:"#e4e1e8", ground:"#dedae3", ext:"#ece9ef", fx:"#ffffff" },
  storm:{ sky:"#8d88a2", ground:"#b5b0c0", ext:"#d3cfdc", road:"#e2e0e8", fx:"#ffffff", edge:"#b04dff" },
  snow:{ ground:"#eeedf3", ext:"#ffffff", green:"#e2e9e5", road:"#ffffff", fx:"#ffffff", sky:"#e3e6ee" },
  heat:{ sky:"#f1dccd", ground:"#e6d2c6", ext:"#f6e8df", green:"#cfc79f", fx:"#ff7a1f", edge:"#ff4f6e" }
};
function bearing(a, b) { const r = Math.PI/180, y = Math.sin((b[0]-a[0])*r) * Math.cos(b[1]*r), x = Math.cos(a[1]*r)*Math.sin(b[1]*r) - Math.sin(a[1]*r)*Math.cos(b[1]*r)*Math.cos((b[0]-a[0])*r); return (Math.atan2(y, x) / r + 360) % 360; }
const CARD = d => ["N","NE","E","SE","S","SO","O","NO"][Math.round(d / 45) % 8];
const KINDS = { manif:"Manif", festival:"Festival", convention:"Convention", rando:"Rando", urbex:"Urbex", autre:"Autre" };
const GK = ["gid","gname","gkind","gStart","groupEnds","route","routeNotes","drafts","rallies","members","signals","feed","banned","reqs","myContact","opts","zones","plans","prog","buddy","buddyMax","share","myReac"];
const code = () => "ESM-" + Math.random().toString(36).slice(2, 6).toUpperCase() + "-" + Math.random().toString(36).slice(2, 4).toUpperCase();
const svg = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + IC[k] + '</svg>';
const SIG = {
  gaz:{w:"Gaz",c:"#d8ff3e"},stop:{w:"Ne pas passer",c:"#d8ff3e"},
  police:{w:"Police",c:"#6a95ff"},helico:{w:"Hélico",c:"#6a95ff"},
  cortege:{w:"Cortège",c:"#bb8cff"},accident:{w:"Accident",c:"#ff7a1f"},nasse:{w:"Nasse",c:"#ff7a1f"}
};
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const now = () => Date.now();
const hhmm = t => new Date(t).toLocaleTimeString("fr-FR",{hour:"2-digit",minute:"2-digit"});
const MIN = 60000;
const ago = t => { const m = Math.max(0, Math.round((now() - t) / MIN)); return m < 1 ? "À L'INSTANT" : m + " MIN"; };
const left = t => { const s = Math.max(0, Math.round((t - now()) / 1000)); const h = Math.floor(s/3600), m = Math.floor(s%3600/60), x = s%60; return h ? h + " h " + String(m).padStart(2,"0") : m + ":" + String(x).padStart(2,"0"); };
/* Préférences et carte perso : rangées dans le coffre chiffré du compte. */
const store = { get(k, d) { return SESSION.data[k] !== undefined ? SESSION.data[k] : d; }, set(k, v) { SESSION.data[k] = v; SESSION.save(); } };
function dist(a, b) { const R = 6371000, toR = Math.PI/180; const dLat = (b[1]-a[1])*toR, dLon = (b[0]-a[0])*toR; const x = Math.sin(dLat/2)**2 + Math.cos(a[1]*toR)*Math.cos(b[1]*toR)*Math.sin(dLon/2)**2; return 2*R*Math.asin(Math.sqrt(x)); }
function along(line, t) {
  const seg = []; let tot = 0;
  for (let i = 1; i < line.length; i++) { const d = dist(line[i-1], line[i]); seg.push(d); tot += d; }
  let target = Math.max(0, Math.min(1, t)) * tot;
  for (let i = 0; i < seg.length; i++) { if (target <= seg[i]) { const f = seg[i] ? target / seg[i] : 0; return [line[i][0] + (line[i+1][0]-line[i][0])*f, line[i][1] + (line[i+1][1]-line[i][1])*f]; } target -= seg[i]; }
  return line[line.length-1];
}
const jitter = (p, m) => [p[0] + (Math.random()-.5) * m / 80000, p[1] + (Math.random()-.5) * m / 111000];

/* ============ État ============ */
let S;
/* Valeurs d'un groupe vide (aucun groupe ouvert). */
function groupDefaults() {
  return { gname: "Groupe", gkind: "autre", gStart: now(), groupEnds: now() + 6 * 60 * MIN, route: [], routeNotes: "", drafts: [], rallies: [], members: [], signals: [], feed: [], banned: [], reqs: [], seenAt: now(), myContact: false, opts: { approve: false, membersSignal: true }, zones: [], plans: [], prog: [], buddy: null, buddyMax: 120, share: { on: false }, myReac: {}, roles: {}, muted: [] };
}
const EMPTY = Object.assign(groupDefaults(), { gid: null, empty: true, gname: "Aucun groupe", groupEnds: 0 });
/* Complète un groupe rangé avec les champs d'affichage manquants. */
function ensureG(g) { const d = groupDefaults(); for (const k in d) if (g[k] === undefined) g[k] = d[k]; return g; }
function freshState() {
  return {
    mode: "group", tab: "menu", base: "vector", view: "3d", pings: "markers", amb: "auto", ambR: "clear", wx: null, sky: true, light: "auto", isDay: false, sheet: "peek", sharePop: false, nav: null, avoid: true, checkin: null, walk: null, myStatus: null, discreet: false, eco: false, heat: false, poi: [], poiCat: { water: true, toilets: true, pharmacy: true, aed: true, tram: true }, floor: "Tous", cmpT: null, devHd: null, seenFil: 0, prevTab: null, showZones: true, selPoi: null, planEdit: null, rmDest: null, rmFriend: null, pollForm: false, progPlace: false, full: false, pal: AMB.clear, hd: 0, scr: null, selMem: null, pingNext: false, medForm: { tags: [] },
    medics: [], myResp: {},
    pick: null, edit: null, selSig: null, selAc: null, lastWipe: 0,
    me: (SESSION.data.last || CENTER).slice(), realPos: false,
    perso: store.get("perso", []),
    layers: Object.assign({ friends: true, wifi: true, cam: true, pin: true, poi: false, trafic: true }, store.get("layers", {})), traf: [], trafSrc: "…",
    ac: new Map(), acSrc: "…", acErr: 0, pinned: store.get("pinned", []), trails: {}, acFilter: "all", follow: false
  };
}
S = freshState();
S.G = EMPTY;
/* Les champs du groupe ouvert se lisent directement sur S (comme dans la démo). */
GK.forEach(k => Object.defineProperty(S, k, { get() { return S.G[k]; }, set(v) { S.G[k] = v; }, enumerable: true }));
Object.defineProperty(S, "groups", { get() { return GR.list; } });
Object.defineProperty(S, "orga", { get() { return !S.G.empty && !S.G.pending && GR.isOrga(S.G); } });

/* ============ Carte ============ */
const OFM = "https://tiles.openfreemap.org/planet";
const IGN = "https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}&FORMAT=image/jpeg";
const A = AMB.clear;
const minor = ["minor","service","track","path"], mid = ["secondary","tertiary"], major = ["motorway","trunk","primary"];
const style = {
  version: 8,
  glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
  sources: {
    omt: { type: "vector", url: OFM, attribution: '<a href="https://openfreemap.org">OpenFreeMap</a> © <a href="https://www.openmaptiles.org/">OpenMapTiles</a> © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' },
    ign: { type: "raster", tiles: [IGN], tileSize: 256, maxzoom: 19, attribution: "© IGN Géoplateforme" },
    dem: { type: "raster-dem", tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"], encoding: "terrarium", tileSize: 256, maxzoom: 14, attribution: "Relief : Mapzen/AWS Terrain Tiles" }
  },
  layers: [
    { id: "bg", type: "background", paint: { "background-color": A.ground } },
    { id: "sat", type: "raster", source: "ign", layout: { visibility: "none" }, paint: { "raster-saturation": -0.55, "raster-brightness-max": 0.62, "raster-contrast": 0.15 } },
    { id: "wood", type: "fill", source: "omt", "source-layer": "landcover", filter: ["in", ["get","class"], ["literal", ["wood","grass","farmland"]]], paint: { "fill-color": A.green, "fill-opacity": .8 } },
    { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": A.green } },
    { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": A.water } },
    { id: "waterway", type: "line", source: "omt", "source-layer": "waterway", paint: { "line-color": A.water, "line-width": 2 } },
    { id: "rd-minor", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get","class"], ["literal", minor]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": A.road, "line-width": ["interpolate",["linear"],["zoom"],13,.5,17,6] } },
    { id: "rd-mid", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get","class"], ["literal", mid]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": A.road, "line-width": ["interpolate",["linear"],["zoom"],11,1,17,10] } },
    { id: "rd-glow", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get","class"], ["literal", major]], paint: { "line-color": A.major, "line-width": ["interpolate",["linear"],["zoom"],10,3,17,16], "line-blur": 8, "line-opacity": .3 } },
    { id: "rd-major", type: "line", source: "omt", "source-layer": "transportation", filter: ["in", ["get","class"], ["literal", major]], layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": A.major, "line-width": ["interpolate",["linear"],["zoom"],10,.8,17,2.4] } },
    { id: "rail", type: "line", source: "omt", "source-layer": "transportation", filter: ["==", ["get","class"], "rail"], paint: { "line-color": "#4a3f58", "line-width": 1.2, "line-dasharray": [3, 2] } },
    { id: "bld-edge", type: "line", source: "omt", "source-layer": "building", minzoom: 14, paint: { "line-color": A.edge, "line-width": .7, "line-opacity": .5 } },
    { id: "bld", type: "fill-extrusion", source: "omt", "source-layer": "building", minzoom: 13, paint: { "fill-extrusion-color": A.ext, "fill-extrusion-height": ["coalesce", ["get","render_height"], 8], "fill-extrusion-base": ["coalesce", ["get","render_min_height"], 0], "fill-extrusion-opacity": .9, "fill-extrusion-vertical-gradient": true } },
    { id: "rd-label", type: "symbol", source: "omt", "source-layer": "transportation_name", minzoom: 14, layout: { "symbol-placement": "line", "text-field": ["upcase", ["coalesce", ["get","name:fr"], ["get","name"]]], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-letter-spacing": .12 }, paint: { "text-color": A.label, "text-halo-color": A.ground, "text-halo-width": 1.4 } },
    { id: "place-label", type: "symbol", source: "omt", "source-layer": "place", filter: ["in", ["get","class"], ["literal", ["city","town","suburb","quarter","neighbourhood"]]], layout: { "text-field": ["upcase", ["coalesce", ["get","name:fr"], ["get","name"]]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate",["linear"],["zoom"],11,11,16,14], "text-letter-spacing": .2 }, paint: { "text-color": "#f3edf6", "text-opacity": .75, "text-halo-color": A.ground, "text-halo-width": 2 } }
  ]
};
const map = new maplibregl.Map({ container: "map", style, center: S.me, zoom: 15.6, pitch: 58, bearing: -24, maxPitch: 80, attributionControl: { compact: true }, antialias: true });
map.addControl(new maplibregl.NavigationControl({ visualizePitch: true, showZoom: false }), "bottom-right");
let tileErr = 0;
map.on("error", e => { tileErr++; if (tileErr === 6) toast("Fonds de carte injoignables : vérifie ta connexion internet.", "#ff7a1f"); });

function img(name, draw, size = 48, sdf = true) {
  const c = document.createElement("canvas"); c.width = c.height = size; const x = c.getContext("2d"); draw(x, size);
  map.addImage(name, x.getImageData(0, 0, size, size), { sdf, pixelRatio: 2 });
}

/* ============ Ambiance ============ */
/* Jour ou nuit, d'après le lever et le coucher du soleil du lieu (Open-Meteo). */
function dayNow() {
  const W = S.wx; if (!W) return false;
  if (W.sun && W.sun.length) { const t = now(); return W.sun.some(([a, b]) => t >= a && t < b); }
  return !!W.day;
}
/* Nom affiché : tient compte du jour, de la nuit et des nuages. */
function ambName(id) {
  if (id !== "clear") return AMB[id].n;
  const W = S.amb === "auto" ? S.wx : null;
  if (W && W.cloud === 2) return "Couvert";
  if (W && W.cloud === 1) return S.isDay ? "Éclaircies" : "Nuit nuageuse";
  return S.isDay ? "Ciel dégagé" : "Nuit claire";
}
function applyAmb() {
  const id = S.amb === "auto" ? (S.wx ? S.wx.amb : "clear") : S.amb;
  S.isDay = S.light === "day" || (S.light === "auto" && dayNow());
  S.ambR = id; const a = Object.assign({}, S.isDay ? Object.assign({}, DAYB, DAYO[id] || {}) : AMB[id], { n: ambName(id) }); S.pal = a;
  document.body.classList.toggle("day", S.isDay);
  { const w = S.wx ? Math.round(S.wx.temp) + "° · " : ""; const el = document.getElementById("st-wx"); if (el) el.textContent = w + a.n.toUpperCase() + (S.wx && S.wx.rainIn > 0 && id !== "rain" ? " · PLUIE DANS " + S.wx.rainIn + " MIN" : ""); }
  if (!map.isStyleLoaded()) return;
  const sat = S.base === "sat";
  const P = (l, k, v) => { try { map.setPaintProperty(l, k, v); } catch (e) {} };
  P("bg","background-color",a.ground); P("wood","fill-color",a.green); P("park","fill-color",a.green);
  P("water","fill-color",a.water); P("waterway","line-color",a.water);
  P("rd-minor","line-color",a.road); P("rd-mid","line-color",a.road);
  P("rd-glow","line-color",a.major); P("rd-major","line-color",a.major);
  P("bld-edge","line-color",a.edge); P("bld","fill-extrusion-color",a.ext);
  P("rd-label","text-color",a.label); P("rd-label","text-halo-color",a.ground); P("place-label","text-halo-color",a.ground);
  P("bld","fill-extrusion-opacity", sat ? .55 : .9);
  P("rd-glow","line-opacity", S.isDay ? .15 : sat ? .5 : (id === "rain" ? .45 : .3));
  P("bld-edge","line-opacity", S.isDay ? .7 : .5);
  P("place-label","text-color", S.isDay ? "#2b2335" : "#f3edf6");
  P("sat","raster-hue-rotate", id === "heat" ? -12 : 0);
  P("sat","raster-saturation", S.isDay ? -0.05 : -0.55); P("sat","raster-brightness-max", S.isDay ? 1 : 0.62); P("sat","raster-contrast", S.isDay ? 0 : 0.15);
  try { map.setSky({ "sky-color": a.sky, "horizon-color": a.sky, "fog-color": id === "fog" ? (S.isDay ? "#efedf2" : "#2c2833") : a.ground, "fog-ground-blend": id === "fog" ? .2 : .7, "horizon-fog-blend": .6, "sky-horizon-blend": .7, "atmosphere-blend": 0 }); } catch (e) {}
  document.getElementById("fog").style.opacity = id === "fog" ? 1 : 0;
  const wx = S.wx ? Math.round(S.wx.temp) + "° · " : "";
  document.getElementById("st-wx").textContent = wx + a.n.toUpperCase() + (S.wx && S.wx.rainIn != null && S.wx.rainIn > 0 && id !== "rain" ? " · PLUIE DANS " + S.wx.rainIn + " MIN" : "");
}
async function loadWeather() {
  try {
    S.wxAt = S.me.slice();
    const r = await fetch("https://api.open-meteo.com/v1/forecast?latitude=" + S.me[1].toFixed(2) + "&longitude=" + S.me[0].toFixed(2) + "&current=temperature_2m,weather_code,is_day,cloud_cover&minutely_15=precipitation&forecast_minutely_15=8&daily=sunrise,sunset&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=2");
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(); const c = j.current.weather_code, t = j.current.temperature_2m;
    let amb = "clear";
    if (c >= 95) amb = "storm"; else if ((c >= 71 && c <= 77) || c === 85 || c === 86) amb = "snow";
    else if ((c >= 51 && c <= 67) || (c >= 80 && c <= 82)) amb = "rain"; else if (c === 45 || c === 48) amb = "fog"; else if (t >= 33) amb = "heat";
    /* Nuages (codes 2 et 3 = nuageux, couvert) : le ciel reste « dégagé » pour les couleurs, sans étoiles. */
    const cloud = c === 3 || j.current.cloud_cover >= 85 ? 2 : c === 2 || j.current.cloud_cover >= 50 ? 1 : 0;
    S.wx = { amb, temp: t, code: c, cloud, day: j.current.is_day === 1, rainChecked: true, at: now() };
    try { const mm = j.minutely_15.precipitation, i = mm.findIndex(v => v >= .1); if (i >= 0) S.wx.rainIn = i * 15; } catch (e) {}
    try { S.wx.sun = j.daily.sunrise.map((sr, i) => [sr * 1000, j.daily.sunset[i] * 1000]); const ns = S.wx.sun.map(x => x[1]).find(x => x > now()); S.wx.sunset = ns || S.wx.sun[S.wx.sun.length - 1][1]; } catch (e) {}
  } catch (e) { if (!S.wx || now() - (S.wx.at || 0) > 60 * MIN) S.wx = null; }
  applyAmb();
}

/* Effets météo (canvas) */
const fx = document.getElementById("fx"), fc = fx.getContext("2d");
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
let parts = [], lastFx = 0, flashT = 0;
function sizeFx() { const d = devicePixelRatio || 1; fx.width = innerWidth * d; fx.height = innerHeight * d; fc.setTransform(d,0,0,d,0,0); parts = []; }
addEventListener("resize", sizeFx); sizeFx();
function fxLoop(ts) {
  const dt = Math.min(50, ts - lastFx) / 16; lastFx = ts;
  const W = innerWidth, H = innerHeight, id = S.ambR, col = S.pal.fx;
  fc.shadowColor = "rgba(30,20,50,.55)"; fc.shadowBlur = S.isDay && id === "snow" ? 3 : 0;
  fc.clearRect(0, 0, W, H);
  if (S.eco || S.discreet) { requestAnimationFrame(fxLoop); return; }
  const want = { rain: 260, snow: 160, clear: 70, heat: 6, storm: 120 }[id] || 0;
  while (parts.length < want) parts.push({ x: Math.random()*W, y: Math.random()*H, s: Math.random(), p: Math.random()*6.28 });
  if (parts.length > want) parts.length = want;
  const horizon = H * Math.max(0, (map.getPitch() - 40) / 50) * .32;
  fc.strokeStyle = col; fc.fillStyle = col;
  for (const p of parts) {
    if (id === "rain" || id === "storm") { if (!reduce) { p.y += (14 + p.s*10) * dt; p.x -= 3 * dt; } if (p.y > H) { p.y = -20; p.x = Math.random()*W + 60; } fc.globalAlpha = .18 + p.s*.25; fc.lineWidth = 1; fc.beginPath(); fc.moveTo(p.x, p.y); fc.lineTo(p.x - 4, p.y + 14); fc.stroke(); }
    else if (id === "snow") { if (!reduce) { p.y += (.6 + p.s*1.2) * dt; p.x += Math.sin(ts/900 + p.p) * .5; } if (p.y > H) { p.y = -5; p.x = Math.random()*W; } fc.globalAlpha = .5 + p.s*.4; fc.beginPath(); fc.arc(p.x, p.y, 1 + p.s*1.8, 0, 6.28); fc.fill(); }
    else if (id === "clear") { if (horizon < 10 || S.isDay || (S.wx && S.wx.cloud === 2)) continue; const y = p.y % horizon; fc.globalAlpha = (.25 + .5*Math.abs(Math.sin(ts/1400 + p.p))) * (reduce ? .6 : 1); fc.fillRect(p.x, y, 1.4, 1.4); }
    else if (id === "heat") { fc.globalAlpha = .10; fc.lineWidth = 1.2; fc.beginPath(); const y = H - 40 - p.s*H*.35; for (let x = 0; x <= W; x += 12) fc.lineTo(x, y + Math.sin(x/40 + (reduce ? 0 : ts/500) + p.p) * 4); fc.stroke(); }
  }
  fc.globalAlpha = 1;
  if (id === "storm" && !reduce) {
    if (ts > flashT) { flashT = ts + 5000 + Math.random()*9000; const f = document.getElementById("flash"); f.style.transition = "none"; f.style.opacity = .22; setTimeout(() => { f.style.transition = "opacity .6s"; f.style.opacity = 0; }, 80); }
  }
  requestAnimationFrame(fxLoop);
}
requestAnimationFrame(fxLoop);

/* ============ Pings 3D (three.js) ============ */
let REF, SC;
const scene3 = new THREE.Scene();
const objs = new Map();
const M = (c, o = {}) => new THREE.MeshStandardMaterial(Object.assign({ color: c, emissive: c, emissiveIntensity: .35, roughness: .6, metalness: .1 }, o));
const T = (c, op) => M(c, { transparent: true, opacity: op, depthWrite: false, side: THREE.DoubleSide, emissiveIntensity: .6 });
function loc(lng, lat) { const m = maplibregl.MercatorCoordinate.fromLngLat([lng, lat], 0); return { x: (m.x - REF.x) / SC, z: (m.y - REF.y) / SC }; }
function build(kind) {
  const g = new THREE.Group(); g.userData.kind = kind;
  if (kind === "helico") {
    const h = new THREE.Group();
    const body = new THREE.Mesh(new THREE.SphereGeometry(5, 18, 12), M("#1b2a55", { emissive: "#6a95ff", emissiveIntensity: .45 })); body.scale.set(1, .8, 1.7); h.add(body);
    const tail = new THREE.Mesh(new THREE.CylinderGeometry(.9, .5, 14, 8), M("#1b2a55", { emissive: "#6a95ff" })); tail.rotation.x = Math.PI/2; tail.position.z = -12; h.add(tail);
    const fin = new THREE.Mesh(new THREE.BoxGeometry(.4, 4, 2.5), M("#6a95ff")); fin.position.set(0, 1.8, -18.5); h.add(fin);
    const rot = new THREE.Group(); rot.position.y = 4.6;
    for (let i = 0; i < 2; i++) { const b = new THREE.Mesh(new THREE.BoxGeometry(30, .25, 1.2), M("#c9d6ff", { emissive: "#6a95ff" })); b.rotation.y = i * Math.PI/2; rot.add(b); }
    h.add(rot); h.userData.rot = rot;
    const beam = new THREE.Mesh(new THREE.ConeGeometry(16, 1, 32, 1, true), T("#6a95ff", .13)); beam.position.y = -.5; h.add(beam); h.userData.beam = beam;
    const light = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), M("#ffffff", { emissive: "#ffffff", emissiveIntensity: 1 })); light.position.set(0, -3.5, 6); h.add(light); h.userData.blink = light;
    g.add(h); g.userData.h = h;
  } else if (kind === "gaz") {
    for (let i = 0; i < 18; i++) { const r = 7 + Math.random()*11; const s = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), T("#d8ff3e", .16 + Math.random()*.08)); s.position.set((Math.random()-.5)*60, r*.6 + Math.random()*14, (Math.random()-.5)*60); s.userData.base = s.position.clone(); s.userData.p = Math.random()*6.28; g.add(s); }
  } else if (kind === "police") {
    for (let i = 0; i < 8; i++) {
      const a = new THREE.Group();
      const b = new THREE.Mesh(new THREE.CapsuleGeometry(1.4, 5, 4, 10), M("#1b2a55", { emissive: "#6a95ff", emissiveIntensity: .55 })); b.position.y = 4; a.add(b);
      const hd = new THREE.Mesh(new THREE.SphereGeometry(1.3, 12, 10), M("#6a95ff", { emissiveIntensity: .7 })); hd.position.y = 8.6; a.add(hd);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(3.6, 5.5, .3), T("#a9c1ff", .5)); sh.position.set(0, 4.5, 2); a.add(sh);
      a.position.set(-28 + i*8, 0, Math.sin(i)*1.5); a.userData.p = i; g.add(a);
    }
  } else if (kind === "nasse") {
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(55, 55, 16, 64, 1, true), T("#ff3448", .26)); wall.position.y = 8; g.add(wall); g.userData.wall = wall;
    const floor = new THREE.Mesh(new THREE.CircleGeometry(55, 64), T("#ff3448", .14)); floor.rotation.x = -Math.PI/2; floor.position.y = .4; g.add(floor);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(55, .6, 6, 96), M("#ff3448", { emissiveIntensity: 1 })); ring.rotation.x = Math.PI/2; ring.position.y = 16; g.add(ring);
  } else if (kind === "cortege") {
    for (let i = 0; i < 46; i++) { const p = new THREE.Mesh(new THREE.CapsuleGeometry(1.1, 3, 3, 8), M("#bb8cff", { emissiveIntensity: .5 })); const a = Math.random()*6.28, r = Math.sqrt(Math.random()); p.position.set(Math.cos(a)*r*22, 2.6, Math.sin(a)*r*50); p.userData.p = Math.random()*6.28; g.add(p); }
  } else if (kind === "accident") {
    const c1 = new THREE.Mesh(new THREE.BoxGeometry(9, 3.5, 18), M("#3a1d10", { emissive: "#ff7a1f", emissiveIntensity: .25 })); c1.position.set(-4, 1.8, 0); c1.rotation.y = .5; g.add(c1);
    const c2 = new THREE.Mesh(new THREE.BoxGeometry(9, 3.5, 18), M("#3a1d10", { emissive: "#ff7a1f", emissiveIntensity: .25 })); c2.position.set(7, 1.8, 6); c2.rotation.y = -.9; c2.rotation.z = .15; g.add(c2);
    const bc = new THREE.Mesh(new THREE.SphereGeometry(2.2, 12, 10), M("#ff7a1f", { emissiveIntensity: 1 })); bc.position.y = 9; g.add(bc); g.userData.blink = bc;
  } else if (kind === "stop") {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(46, 10), T("#d8ff3e", .22)); wall.position.y = 5; g.add(wall);
    for (let i = 0; i < 6; i++) { const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 11, 1.2), M("#d8ff3e", { emissiveIntensity: .8 })); p.position.set(-22.5 + i*9, 5.5, 0); g.add(p); }
    for (let i = 0; i < 2; i++) { const x = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), M("#d8ff3e", { emissiveIntensity: 1 })); x.scale.set(52, .9, .6); x.position.y = 5; x.rotation.z = i ? .2 : -.2; g.add(x); }
  } else if (kind === "medic") {
    const col = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 70, 16, 1, true), T("#ff3448", .32)); col.position.y = 35; g.add(col);
    const cr = new THREE.Group(); cr.position.y = 46;
    const w = M("#ffffff", { emissive: "#ffffff", emissiveIntensity: .9 });
    const a1 = new THREE.Mesh(new THREE.BoxGeometry(14, 4.5, 4.5), w), a2 = new THREE.Mesh(new THREE.BoxGeometry(4.5, 14, 4.5), w); cr.add(a1); cr.add(a2);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(18, 18, 3), M("#ff3448", { emissiveIntensity: .8 })); bk.position.z = -1; cr.add(bk);
    g.add(cr); g.userData.spin = cr;
    const ring = new THREE.Mesh(new THREE.RingGeometry(20, 23, 48), T("#ff3448", .6)); ring.rotation.x = -Math.PI/2; ring.position.y = .6; g.add(ring); g.userData.ring = ring;
  } else if (kind === "rally") {
    const d = new THREE.Mesh(new THREE.OctahedronGeometry(8), M("#ff2e93", { emissiveIntensity: .9 })); d.position.y = 34; g.add(d); g.userData.spin = d;
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2, 2, 34, 12, 1, true), T("#ff2e93", .35)); beam.position.y = 17; g.add(beam);
    const ring = new THREE.Mesh(new THREE.RingGeometry(26, 28, 48), T("#ff2e93", .5)); ring.rotation.x = -Math.PI/2; ring.position.y = .5; g.add(ring); g.userData.ring = ring;
  }
  return g;
}
function sync3d() {
  if (!REF) return;
  const want = new Map();
  S.signals.forEach(s => want.set(s.id, s));
  S.rallies.forEach(r => want.set(r.id, { id: r.id, type: "rally", at: r.at }));
  S.medics.filter(m => m.status !== "ok").forEach(m => want.set(m.id, { id: m.id, type: "medic", at: m.at }));
  for (const [id, o] of objs) if (!want.has(id) || o.userData.kind !== want.get(id).type) { scene3.remove(o); objs.delete(id); }
  for (const [id, s] of want) {
    let o = objs.get(id);
    if (!o) { o = build(s.type); objs.set(id, o); scene3.add(o); }
    const p = loc(s.at[0], s.at[1]); o.userData.x = p.x; o.userData.z = p.z; o.userData.at = s.at;
    o.position.set(p.x, 0, p.z);
  }
  scene3.visible = S.pings === "3d";
}
const layer3d = {
  id: "pings3d", type: "custom", renderingMode: "3d",
  onAdd(m, gl) {
    REF = maplibregl.MercatorCoordinate.fromLngLat(S.me, 0); SC = REF.meterInMercatorCoordinateUnits();
    this.cam = new THREE.Camera();
    scene3.add(new THREE.HemisphereLight(0xcfc4ff, 0x1a1020, .9));
    const dl = new THREE.DirectionalLight(0xffffff, .7); dl.position.set(60, 120, 40); scene3.add(dl);
    this.r = new THREE.WebGLRenderer({ canvas: m.getCanvas(), context: gl, antialias: true }); this.r.autoClear = false;
    sync3d();
  },
  render(gl, matrix) {
    if (S.pings !== "3d") return;
    const t = performance.now() / 1000, terr = S.view === "relief";
    for (const o of objs.values()) {
      let y = 0; if (terr) { const e = map.queryTerrainElevation(o.userData.at); y = e || 0; }
      o.position.y = y;
      const k = o.userData.kind;
      if (k === "helico") { const a = t * .35, h = o.userData.h; h.position.set(Math.cos(a)*70, 110, Math.sin(a)*70); h.rotation.y = -a; h.userData.rot.rotation.y = t * 22; const b = h.userData.beam; b.scale.set(1, 110, 1); b.position.y = -55; h.userData.blink.visible = Math.floor(t*2) % 2 === 0; }
      else if (k === "gaz") o.children.forEach(s => { const p = s.userData.p; s.position.set(s.userData.base.x + Math.sin(t*.4+p)*4, s.userData.base.y + Math.sin(t*.6+p)*2, s.userData.base.z + Math.cos(t*.3+p)*4); const sc = 1 + Math.sin(t*.5+p)*.12; s.scale.set(sc, sc, sc); });
      else if (k === "police") o.children.forEach(a => { a.position.y = Math.abs(Math.sin(t*1.5 + a.userData.p)) * .4; });
      else if (k === "nasse") { o.userData.wall.material.opacity = .18 + (Math.sin(t*3)+1)*.08; }
      else if (k === "cortege") o.children.forEach(p => { p.position.y = 2.6 + Math.abs(Math.sin(t*4 + p.userData.p))*.6; });
      else if (k === "accident") o.userData.blink.visible = Math.floor(t*3) % 2 === 0;
      else if (k === "medic") { o.userData.spin.rotation.y = t * 1.4; const s = 1 + (t % 1.5) * .8; o.userData.ring.scale.set(s, s, s); o.userData.ring.material.opacity = .6 * (1 - (t % 1.5) / 1.5); }
      else if (k === "rally") { o.userData.spin.rotation.y = t; o.userData.spin.position.y = 34 + Math.sin(t*1.5)*2; const s = 1 + (t % 2) * .4; o.userData.ring.scale.set(s, s, s); o.userData.ring.material.opacity = .5 * (1 - (t % 2) / 2); }
    }
    const m = new THREE.Matrix4().fromArray(matrix);
    const l = new THREE.Matrix4().makeTranslation(REF.x, REF.y, REF.z).scale(new THREE.Vector3(SC, -SC, SC)).multiply(new THREE.Matrix4().makeRotationAxis(new THREE.Vector3(1, 0, 0), Math.PI / 2));
    this.cam.projectionMatrix = m.multiply(l);
    this.r.resetState(); this.r.render(scene3, this.cam);
    map.triggerRepaint();
  }
};

/* ============ Couches de l'app ============ */
const fc0 = () => ({ type: "FeatureCollection", features: [] });
function setData(id, d) { const s = map.getSource(id); if (s) s.setData(d); }
const lineF = (c, p = {}) => ({ type: "Feature", properties: p, geometry: { type: "LineString", coordinates: c } });
function drawRoutes() {
  setData("route", { type: "FeatureCollection", features: S.mode === "group" && S.route.length > 1 ? [lineF(S.route)] : [] });
  const d = []; if (S.mode === "group") { S.drafts.forEach(x => d.push(lineF(x.coords, { k: "draft" }))); if (S.edit) d.push(lineF(S.edit, { k: "edit" })); }
  setData("route-draft", { type: "FeatureCollection", features: d });
  drawTraffic();
  drawZones();
}
/* ---------- Trafic routier (Bison Futé, relu par le serveur ESSAIM) ----------
   Autoroutes et routes nationales seulement. En blanc et gris : l'orange et
   les autres couleurs de signalement restent réservées aux signalements du groupe. */
const TRAF_HOT = ["accident", "bouchon", "fermeture", "obstacle", "manif"];
let trafT = 0;
async function loadTraffic() {
  clearTimeout(trafT);
  if (S.layers.trafic) {
    try { const r = await getJ(PUBLIC_ORIGIN + "/trafic?la=" + S.me[1].toFixed(1) + "&lo=" + S.me[0].toFixed(1)); S.traf = r.ev || []; S.trafSrc = r.src; }
    catch (e) { S.trafSrc = "INJOIGNABLE"; }
  }
  drawTraffic(); if (S.tab === "calques") render();
  trafT = setTimeout(loadTraffic, S.eco ? 600000 : 120000);
}
function drawTraffic() {
  if (!map.getSource("traffic")) return;
  const f = [];
  if (S.layers.trafic) (S.traf || []).forEach(e => {
    const hot = TRAF_HOT.includes(e.kind);
    f.push({ type: "Feature", properties: { id: e.id, lab: e.label + (e.road ? " · " + e.road : ""), hot }, geometry: { type: "Point", coordinates: e.at } });
    if (e.to) f.push(lineF([e.at, e.to], { id: e.id, hot }));
  });
  setData("traffic", { type: "FeatureCollection", features: f });
}
map.on("load", () => {
  img("chev", (x, s) => { x.strokeStyle = "#fff"; x.lineWidth = 5; x.lineCap = "square"; x.beginPath(); x.moveTo(s*.3, s*.25); x.lineTo(s*.6, s*.5); x.lineTo(s*.3, s*.75); x.stroke(); }, 32);
  img("plane", (x, s) => { x.fillStyle = "#fff"; x.beginPath(); const c = s/2; x.moveTo(c, 2); x.lineTo(c+3, 16); x.lineTo(s-3, 26); x.lineTo(s-3, 30); x.lineTo(c+3, 25); x.lineTo(c+2, 38); x.lineTo(c+8, 43); x.lineTo(c+8, 46); x.lineTo(c, 43); x.lineTo(c-8, 46); x.lineTo(c-8, 43); x.lineTo(c-2, 38); x.lineTo(c-3, 25); x.lineTo(3, 30); x.lineTo(3, 26); x.lineTo(c-3, 16); x.closePath(); x.fill(); });
  img("heli", (x, s) => { x.fillStyle = "#fff"; x.strokeStyle = "#fff"; const c = s/2; x.beginPath(); x.ellipse(c, c+2, 7, 10, 0, 0, 6.28); x.fill(); x.fillRect(c-1.5, c+10, 3, 14); x.fillRect(c-5, s-6, 10, 3); x.lineWidth = 3; x.beginPath(); x.moveTo(5, 5); x.lineTo(s-5, s-5); x.moveTo(s-5, 5); x.lineTo(5, s-5); x.stroke(); });
  map.addSource("route", { type: "geojson", data: fc0() });
  map.addSource("route-draft", { type: "geojson", data: fc0() });
  map.addSource("traffic", { type: "geojson", data: fc0() });
  map.addSource("ac", { type: "geojson", data: fc0() });
  map.addSource("trail", { type: "geojson", data: fc0() });
  map.addLayer({ id: "traffic", type: "line", source: "traffic", filter: ["==", ["geometry-type"], "LineString"], layout: { "line-cap": "round" }, paint: { "line-color": ["case", ["get", "hot"], "#f3edf6", "#77688b"], "line-width": ["case", ["get", "hot"], 4, 3], "line-dasharray": [1.5, 1], "line-opacity": .9 } });
  map.addLayer({ id: "traffic-pt", type: "circle", source: "traffic", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["case", ["get", "hot"], 6, 4], "circle-color": ["case", ["get", "hot"], "#f3edf6", "#77688b"], "circle-stroke-color": "#060509", "circle-stroke-width": 2 } });
  map.addLayer({ id: "traffic-lab", type: "symbol", source: "traffic", filter: ["==", ["geometry-type"], "Point"], minzoom: 9, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": 10, "text-letter-spacing": .1, "text-offset": [0, 1.2], "text-anchor": "top", "text-optional": true }, paint: { "text-color": ["case", ["get", "hot"], "#f3edf6", "#ab9db7"], "text-halo-color": "#060509", "text-halo-width": 1.6 } });
  map.on("click", "traffic-pt", e => { const f = e.features[0]; if (f && !S.pick) { S.selTraf = f.properties.id; if (S.tab !== "calques") S.prevTab = S.tab; S.tab = "calques"; if (S.sheet === "peek") S.sheet = "half"; render(); e.preventDefault(); } });
  map.addLayer({ id: "route-draft", type: "line", source: "route-draft", paint: { "line-color": ["case", ["==", ["get","k"], "edit"], "#ff74b9", "#ab9db7"], "line-width": ["case", ["==", ["get","k"], "edit"], 4, 3], "line-dasharray": [2, 1.5], "line-opacity": ["case", ["==", ["get","k"], "edit"], 1, .6] } });
  map.addLayer({ id: "route-glow", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ff2e93", "line-width": 16, "line-blur": 10, "line-opacity": .45 } });
  map.addLayer({ id: "route", type: "line", source: "route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ff2e93", "line-width": 6 } });
  map.addLayer({ id: "route-chev", type: "symbol", source: "route", layout: { "symbol-placement": "line", "symbol-spacing": 42, "icon-image": "chev", "icon-size": .55, "icon-rotation-alignment": "map", "icon-allow-overlap": true }, paint: { "icon-color": "#0a0610" } });
  map.addLayer(layer3d);
  map.addLayer({ id: "trail", type: "line", source: "trail", paint: { "line-color": "#ff2e93", "line-width": 2, "line-opacity": .7, "line-dasharray": [1, 1] } });
  map.addLayer({ id: "ac", type: "symbol", source: "ac", layout: { "icon-image": ["case", ["get","heli"], "heli", "plane"], "icon-size": ["case", ["get","pin"], 1.25, .9], "icon-rotate": ["get","trk"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true }, paint: { "icon-color": ["case", ["get","pin"], "#ff2e93", ["get","mil"], "#ff7a1f", "#f3edf6"], "icon-halo-color": "#060509", "icon-halo-width": 1.5 } });
  map.addLayer({ id: "ac-lab", type: "symbol", source: "ac", layout: { "text-field": ["case", ["any", ["get","pin"], [">=", ["zoom"], 10]], ["get","lab"], ""], "text-font": ["Noto Sans Regular"], "text-size": 10, "text-offset": [0, 1.6], "text-anchor": "top", "text-optional": true }, paint: { "text-color": ["case", ["get","pin"], "#ff74b9", "#ab9db7"], "text-halo-color": "#060509", "text-halo-width": 1.4 } });
  map.on("click", "ac", e => { const f = e.features[0]; if (f && !S.pick) { S.selAc = f.properties.hex; setTab("ciel"); e.preventDefault(); } });
  map.on("mouseenter", "ac", () => map.getCanvas().style.cursor = "pointer");
  map.on("mouseleave", "ac", () => map.getCanvas().style.cursor = "");
  applyAmb(); applyBase(); applyView(); drawRoutes(); drawMarkers(); sync3d();
  loadWeather(); pollAc(); loadTraffic();
});

/* ============ Marqueurs HTML ============ */
const MK = new Map();
function mk(id, el, at, opts = {}) {
  const cls = el.className;
  let m = MK.get(id);
  if (!m) { m = new maplibregl.Marker(Object.assign({ element: el }, opts)).setLngLat(at).addTo(map); MK.set(id, m); m._keep = true; }
  else {
    m.setLngLat(at); const me = m.getElement();
    if (m._cls !== cls) { (m._cls || "").split(" ").filter(Boolean).forEach(c => me.classList.remove(c)); cls.split(" ").filter(Boolean).forEach(c => me.classList.add(c)); }
    if (me.innerHTML !== el.innerHTML) me.innerHTML = el.innerHTML;
    m._keep = true;
  }
  m._cls = cls;
  return m;
}
function E(cls, html, onclick) { const d = document.createElement("div"); d.className = cls; d.innerHTML = html; if (onclick) d.addEventListener("click", ev => { ev.stopPropagation(); onclick(); }); return d; }
function memberPos(m) { return m.pos || S.me; }
function drawMarkers() {
  if (map.getSource("sigpts")) setData("sigpts", { type: "FeatureCollection", features: S.mode === "group" ? S.signals.map(x => ({ type: "Feature", properties: { w: x.conf }, geometry: { type: "Point", coordinates: x.at } })) : [] });
  for (const m of MK.values()) m._keep = false;
  const three = S.pings === "3d";
  const dirW = c => '<svg viewBox="0 0 72 72"><defs><linearGradient id="dg' + c.slice(1) + '" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="' + c + '" stop-opacity=".9"/><stop offset="1" stop-color="' + c + '" stop-opacity="0"/></linearGradient></defs><path d="M36 36 L22 3 A34 34 0 0 1 50 3 Z" fill="url(#dg' + c.slice(1) + ')"/><path d="M30 14 L36 6 L42 14" fill="none" stroke="' + c + '" stroke-width="3"/></svg>';
  const dir = (id, at, h, c) => { const m = mk(id, E("mk-dir", dirW(c)), at, { rotationAlignment: "map", pitchAlignment: "map" }); m.setRotation(h); };
  if (S.mode === "group" && S.share.on) dir("me-dir", S.me, S.hd, "#ff2e93");
  if (S.mode === "group") S.members.forEach(m => { if (!m.paused && !m.stale && m.hd != null) dir("d-" + m.id, memberPos(m), m.hd, "#33e1ff"); });
  S.medics.forEach(a => {
    const st = a.status === "open" ? "EN ATTENTE D'UN MEDIC" : a.status === "enroute" ? "MEDIC EN ROUTE" : a.status === "onsite" ? "MEDIC SUR PLACE" : "PRIS EN CHARGE";
    mk("x-" + a.id, E("mk-med" + (a.status === "ok" ? " ok" : "") + (three ? " chip3d" : ""), '<div class="ring"></div><div class="hd">' + MEDSVG + '</div><div class="w">MEDIC</div><div class="s">' + st + (a.ext ? " · HORS GROUPE" : "") + '</div>', () => { S.selMed = a.id; setTab("medic"); }), a.at, { anchor: "top" });
    if (a.resp && a.resp.pos && a.status === "enroute") mk("xr-" + a.id, E("mk-resp", MEDSVG + '<div class="mk-tag"><span class="lbl" style="color:#ff8a96">' + esc(a.resp.name) + '</span><span class="coord">MEDIC</span></div>'), a.resp.pos);
  });
  if (S.mode === "group") {
    mk("me", E("mk-me" + (S.share.on ? "" : " off"), '<i></i><b></b><div class="mk-tag"><span class="lbl">Toi · ' + CARD(S.hd) + '</span><span class="coord" data-me="1"></span>' + (S.myStatus ? '<span class="stb ' + S.myStatus + '">' + STW[S.myStatus] + '</span>' : "") + '</div>', () => setTab("groupe")), S.me);
    S.members.forEach(m => {
      if (m.paused) return;
      const st = (m.stale ? "VU IL Y A " + ago(m.stale) : "EN DIRECT") + (m.st ? " · " + STW[m.st] : "") + (m.role && m.role !== "membre" ? " · " + ROLES[m.role].toUpperCase() : "") + (m.id === S.buddy ? " · BINÔME" : "");
      mk("m-" + m.id, E("mk-m" + (m.stale ? " stale" : "") + (m.orga ? " orga" : ""), '<i></i><b></b><div class="mk-tag"><span class="lbl">' + esc(m.name) + (m.orga ? " · orga" : "") + '</span><span class="coord">' + st + '</span></div>', () => setTab("groupe")), memberPos(m));
    });
    S.signals.forEach(s => {
      const d = SIG[s.type], old = isFading(s, now()) ? " old" : "";
      mk("s-" + s.id, E("mk-s" + old + (three ? " chip3d" : ""), '<div class="hd" style="background:' + d.c + '">' + svg(s.type) + '</div><div class="st" style="background:' + d.c + '"></div><div class="dm" style="background:' + d.c + '"></div><div class="w" style="color:' + (three ? d.c : "#f3edf6") + '">' + d.w + '</div>', () => { S.selSig = s.id; setTab("signaler"); }), s.at, { anchor: three ? "center" : "bottom" });
    });
    S.rallies.forEach(r => mk("r-" + r.id, E("mk-r" + (three ? " chip3d" : ""), '<b></b><div class="mk-tag"><span class="lbl" style="color:#ff74b9">' + esc(r.name) + '</span></div>', () => setTab("trajet")), r.at));
    if (S.edit) S.edit.forEach((p, i) => {
      const id = "v-" + i; let m = MK.get(id);
      if (!m) { const el = E("mk-v", "", () => {}); m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(p).addTo(map); m.on("drag", () => { const ll = m.getLngLat(); S.edit[m._i] = [ll.lng, ll.lat]; drawRoutes(); }); MK.set(id, m); }
      m._i = i; m.setLngLat(p); m._keep = true;
    });
  } else {
    if (S.layers.friends) S.members.filter(m => !m.paused && !m.stale).forEach(m => mk("f-" + m.id, E("mk-m", '<i></i><b></b><div class="mk-tag"><span class="lbl">' + esc(m.name) + '</span><span class="coord">PARTAGE AVEC TOI</span></div>'), memberPos(m)));
    mk("me", E("mk-me", '<i></i><b></b><div class="mk-tag"><span class="lbl">Toi</span></div>'), S.me);
    S.perso.forEach(p => {
      if (!p.show || !S.layers[p.kind]) return;
      const col = p.kind === "wifi" ? "#33e1ff" : p.kind === "cam" ? "#f3edf6" : "#ff74b9";
      mk("p-" + p.id, E("mk-i", '<span style="color:' + col + '">' + svg(p.kind) + '</span>', () => { S.selPerso = p.id; setTab("couches"); }), p.at);
    });
  }
  if (S.mode === "group") S.feed.filter(m => m.img && m.at).forEach(m => mk("ph-" + m.id, E("mk-i", '<span style="color:#f3edf6">' + svg("cam") + '</span>', () => ACT["ph-view"]({ dataset: { id: m.id } })), m.at));
  if (S.mode === "group" && S.planEdit) { const pl = S.plans.find(x => x.id === S.planEdit); if (pl) pl.c.forEach((c, i) => { const id = "pc-" + i; let m = MK.get(id); if (!m) { const el = E("mk-v", "", () => {}); el.style.background = "#33e1ff"; m = new maplibregl.Marker({ element: el, draggable: true }).setLngLat(c).addTo(map); m.on("drag", () => { const P = S.plans.find(x => x.id === S.planEdit); if (!P) return; const ll = m.getLngLat(); P.c[m._i] = [ll.lng, ll.lat]; const src = map.getSource("plan-" + P.id); if (src) src.setCoordinates(P.c); }); MK.set(id, m); } m._i = i; m.setLngLat(c); m._keep = true; }); }
  drawEvMarkers();
  for (const [id, m] of MK) if (!m._keep) { m.remove(); MK.delete(id); }
  if (REF) sync3d();
}

/* ============ Ciel : ADS-B ============ */
/* Les sources ADS-B (adsb.lol, adsb.fi, OpenSky) refusent les appels directs
   des navigateurs : on passe par notre serveur, qui ne reçoit qu'une zone
   arrondie (~50 km) et partage la réponse entre tous (voir server/src/ciel.ts). */
const SKY = PUBLIC_ORIGIN + "/ciel";
async function getJ(u) { const c = new AbortController(); const to = setTimeout(() => c.abort(), 7000); try { const r = await fetch(u, { signal: c.signal }); if (!r.ok) throw new Error(r.status); return await r.json(); } finally { clearTimeout(to); } }
async function pollAc() {
  if (S.sky) {
    let list = null;
    try { const r = await getJ(SKY + "?la=" + S.me[1].toFixed(1) + "&lo=" + S.me[0].toFixed(1)); list = r.ac || []; S.acSrc = r.src === "injoignable" ? "INJOIGNABLE" : r.src; } catch (e) {}
    if (!list) { list = []; S.acSrc = "INJOIGNABLE"; }
    const seen = new Set();
    list.filter(a => a.lat != null && a.lon != null).forEach(a => { S.ac.set(a.hex, Object.assign(a, { ts: now() })); seen.add(a.hex); });
    for (const h of S.pinned) if (!seen.has(h) && S.acSrc !== "INJOIGNABLE") {
      try { const r = (await getJ(SKY + "?hex=" + encodeURIComponent(h))).ac || []; if (r[0] && r[0].lat != null) S.ac.set(h, Object.assign(r[0], { ts: now() })); } catch (e) {}
    }
    for (const [h, a] of S.ac) if (now() - a.ts > 90000 && !S.pinned.includes(h)) S.ac.delete(h);
    S.pinned.forEach(h => { const a = S.ac.get(h); if (!a) return; const t = S.trails[h] || (S.trails[h] = []); const last = t[t.length-1]; if (!last || last[0] !== a.lon || last[1] !== a.lat) t.push([a.lon, a.lat]); if (t.length > 400) t.shift(); });
    if (S.follow && S.pinned[0] && S.ac.get(S.pinned[0])) { const a = S.ac.get(S.pinned[0]); map.easeTo({ center: [a.lon, a.lat], duration: 1500 }); }
  }
  drawAc(); if (S.tab === "ciel") render();
  setTimeout(pollAc, S.eco ? 30000 : 8000);
}
function acLabel(a) { return (a.cs || a.reg || a.hex.toUpperCase()) + "  " + (a.gnd ? "SOL" : a.alt + " m"); }
function drawAc() {
  if (!map.getSource("ac")) return;
  const f = [];
  if (S.sky) for (const a of S.ac.values()) {
    const pin = S.pinned.includes(a.hex);
    if (!pin && S.acFilter === "heli" && !a.heli) continue;
    if (!pin && S.acFilter === "mil" && !a.mil) continue;
    f.push({ type: "Feature", properties: { hex: a.hex, trk: a.trk, heli: !!a.heli, mil: !!a.mil, pin, lab: acLabel(a) }, geometry: { type: "Point", coordinates: [a.lon, a.lat] } });
  }
  setData("ac", { type: "FeatureCollection", features: f });
  setData("trail", { type: "FeatureCollection", features: S.sky ? S.pinned.filter(h => (S.trails[h] || []).length > 1).map(h => lineF(S.trails[h])) : [] });
}

/* ============ Panneau (feuille du bas) ============ */
const ICN = {
  groupe: '<path d="M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM16 11a3 3 0 1 0 0-6M2 20c0-3 3-5 6-5s6 2 6 5M15 15c3 0 6 2 6 5"/>',
  trajet: '<path d="M5 19c4 0 4-6 8-6s4-6 8-6"/><circle cx="5" cy="19" r="2"/><path d="M19 5l2 2-2 2"/>',
  signaler: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/>',
  fil: '<path d="M4 5h16v11H9l-5 4z"/>',
  outils: '<path d="M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z"/>',
  couches: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  ajouter: '<path d="M12 5v14M5 12h14"/>',
  ciel: '<path d="M12 2v20M4 12l8-3 8 3M8 20l4-2 4 2"/>'
};
/* ============ Menu latéral (à droite) ============
   Catégories : [clé, nom, pictogramme, vues ou actions]. Une seule entrée :
   on l'ouvre directement ; plusieurs : une page de sous-tuiles. */
const GROUP_ONLY = ["groupe","trajet","signaler","fil","binome","zones","plan","prog","rando"], PERSO_ONLY = ["couches","ajouter"];
const MENU0 = [
  ["groupe", "Groupe", "groupe", ["groupe"], "MEMBRES, INVITER, PARTAGE"],
  ["fil", "Fil", "fil", ["fil"], "MESSAGES, TALKIE, PHOTOS"],
  ["trajet", "Trajet", "trajet", ["trajet", "prog", "zones"], "TRAJET, RALLIEMENTS, PROGRAMME"],
  ["signaler", "Signaler", "signaler", ["signaler"], "GAZ, POLICE, NASSE…"],
  ["move", "Se déplacer", "route", ["route", "compass", "binome", "regroup", "ramene", "checkin"], "ITINÉRAIRE, BINÔME, BOUSSOLE"],
  ["carte", "Carte & ciel", "layers", ["calques", "ciel", "poi", "plan", "full"], "FOND, MÉTÉO, AVIONS, TRAFIC"],
  ["perso", "Ma carte", "pin", ["couches", "ajouter"], "WIFI, CAMÉRAS, ÉPINGLES"],
  ["rando", "Rando", "mount", ["rando"], "PROFIL, GPX, SOLEIL"],
  ["secu", "Sécurité", "medic", ["medic", "discreet", "eco", "pf-reset"], "MEDIC, DISCRET, TOUT EFFACER"],
  ["compte", "Groupes & profil", "user", ["groups", "profile", "admin"], "CHANGER DE GROUPE, PROFIL, ADMIN"]
];
/* Sous-entrées : [nom, pictogramme, est-une-action]. */
const SUB = {
  trajet: ["Trajet officiel", "trajet"], prog: ["Programme", "prog"], zones: ["Zones", "zone"],
  route: ["Itinéraire", "route"], compass: ["Boussole", "compass", 1], binome: ["Binôme", "pair"], regroup: ["On se regroupe", "regroup", 1], ramene: ["Ramène-moi", "home"], checkin: ["Check-in", "check"],
  calques: ["Fond, vue, météo, trafic", "layers"], ciel: ["Avions et hélicos", "plane"], poi: ["Points utiles", "poi"], plan: ["Plans & étages", "plan"], full: ["Carte plein écran", "expand", 1],
  couches: ["Mes éléments", "layers"], ajouter: ["Ajouter", "ajouter"],
  medic: ["Alerte MEDIC", "medic"], discreet: ["Mode discret", "eye", 1], eco: ["Éco batterie", "batt", 1], "pf-reset": ["Tout effacer", "trash", 1],
  groups: ["Mes groupes", "regroup", 1], profile: ["Mon profil", "user", 1]
};
/* Le menu : la catégorie « Événement » s'ajoute en tête quand on en a rejoint un. */
function menuList() {
  const subs = ["ev-list"].concat(S.EV ? ["ev-infos", "ev-chat", "ev-sig", "ev-crowd"].concat(isEvAdmin() ? ["ev-org", "ev-mod"] : []).concat(["ev-leave"]) : []);
  return [["evts", "Événements", "prog", subs, S.EV && S.EV.full ? "OUVERT : " + S.EV.full.title.toUpperCase() : "À VENIR, EN COURS, JE PARTICIPE"]].concat(MENU0);
}
const catOf = v => (menuList().find(m => m[3].includes(v)) || [null])[0];
const unread = () => S.tab === "fil" && S.sheet !== "peek" ? 0 : S.feed.filter(m => m.t > S.seenFil && !m.mine && !m.sys).length;
/* Boîte de messages : non-lus d'un groupe, du chat de l'événement, et total. */
const gUnread = g => (g.gid === S.gid ? unread() : (g.feed || []).filter(m => m.t > (g.seenAt || 0) && !m.mine && !m.sys).length);
const evUnread = () => !S.EV || !S.EV.full || (S.tab === "ev-chat" && S.sheet !== "peek") ? 0 : S.EV.full.chat.filter(m => m.t > (S.EV.seenChat || S.EV.joinedAt || 0) && m.pid !== evPid(S.EV.id)).length;
const inboxUnread = () => S.groups.filter(g => !g.pending).reduce((a, g) => a + gUnread(g), 0) + evUnread();
function menuCounts() {
  return { evts: S.evs.filter(e => !e.draft && evClose(e) && e.start <= now() && e.ends > now()).length + (S.EV && S.EV.full ? S.EV.full.sigs.filter(s => s.exp > now() && evSigVis(s) && dist(S.me, s.at) < 1500).length : 0), fil: unread(), groupe: S.reqs.length, signaler: S.signals.length, secu: S.medics.filter(m => m.status !== "ok" && (m.mine || dist(m.at, S.me) < 5000)).length, move: S.nav ? 1 : 0 };
}
function setTab(t) {
  if (GROUP_ONLY.includes(t) && S.mode !== "group") { S.mode = "group"; modeBtns(); drawRoutes(); drawMarkers(); syncPlans(); }
  if (PERSO_ONLY.includes(t) && S.mode !== "perso") { S.mode = "perso"; modeBtns(); drawRoutes(); drawMarkers(); syncPlans(); }
  S.tab = t; if (S.sheet === "peek") S.sheet = "half"; render();
}
const tileIcon = k => '<svg viewBox="0 0 24 24" aria-hidden="true">' + (ICN[k] || I3[k] || IC[k] || "") + '</svg>';
function menuHtml() {
  const c = menuCounts();
  return '<div class="tiles">' + menuList().map(([k, n, ic, , sub], i) => '<button class="tile' + (c[k] ? " hot" : "") + (k === "secu" ? " med" : "") + '" style="--i:' + i + '" data-act="cat" data-k="' + k + '">' + tileIcon(ic) + '<span><span class="tn">' + n + '</span><br><span class="ts">' + sub + '</span></span>' + (c[k] ? '<span class="n">' + c[k] + '</span>' : "") + '</button>').join("") + '</div>' +
    '<p class="coord" style="margin:4px 0 0">' + esc(myName()).toUpperCase() + ' · ' + (S.G.empty ? "AUCUN GROUPE" : esc(S.gname).toUpperCase()) + '</p>';
}
function catHtml(k) {
  const cat = menuList().find(m => m[0] === k); if (!cat) return menuHtml();
  return '<div class="tiles">' + cat[3].map((v, i) => { const [n, ic, act] = SUB[v] || [v, "layers"]; const on = (v === "discreet" && S.discreet) || (v === "eco" && S.eco); return '<button class="tile sm' + (on ? " on" : "") + '" style="--i:' + i + '" data-act="sub" data-k="' + v + '"' + (act ? ' data-direct="1"' : "") + '>' + tileIcon(ic) + '<span class="tn">' + n + (on ? " · actif" : "") + '</span></button>'; }).join("") + '</div>';
}
function render() {
  if (REC && S.tab === "fil") { renderDock(); return; }
  if (S.pick && S.sheet !== "peek") S.sheet = "peek";
  if (S.tab !== "ev-view" && S.evPv) { S.evPv = null; S.evPvId = null; drawEv(); drawMarkers(); }
  renderDock(); renderPick();
  const b = document.getElementById("body"), keep = {}; ["feed-in", "med-note", "pq", "po1", "po2", "po3", "po4", "pg-n"].forEach(id => { const x = b.querySelector("#" + id); if (x) keep[id] = x.value; });
  const st = b.scrollTop, t = S.tab || "menu";
  let h, title = "Menu", back = false;
  if (t === "menu") h = menuHtml();
  else if (t.startsWith("cat:")) { const cat = menuList().find(m => m[0] === t.slice(4)); title = cat ? cat[1] : "Menu"; back = true; h = catHtml(t.slice(4)); }
  else { const cat = menuList().find(m => m[0] === catOf(t)); title = SUB[t] ? SUB[t][0] : cat ? cat[1] : "Menu"; back = true; h = (VIEWS[t] || (() => ""))(); }
  document.getElementById("dr-t").textContent = title;
  document.getElementById("dr-back").hidden = !back;
  if (S.sheet !== "peek") { if (t === "fil") { S.seenFil = now(); if (!S.G.empty) S.G.seenAt = S.seenFil; } if (t === "ev-chat" && S.EV) S.EV.seenChat = now(); }
  b.innerHTML = h;
  Object.keys(keep).forEach(id => { const x = b.querySelector("#" + id); if (x) x.value = keep[id]; });
  if (b.dataset.t === t) b.scrollTop = st; else b.scrollTop = 0; b.dataset.t = t;
  setSheet(S.sheet); timers(); bindWipe(); bindPTT(); updTop(); renderBanner();
}
/* Un message arrive pendant que tu écris : on ne met à jour que la liste des
   messages (#chat-list), sans toucher à la zone de texte ni au clavier. */
function renderSoft() {
  const a = document.activeElement, L = document.getElementById("chat-list");
  if (!a || !a.matches("input,textarea") || !L || !VIEWS[S.tab]) return render();
  const tpl = document.createElement("template"); tpl.innerHTML = VIEWS[S.tab]();
  const n = tpl.content.querySelector("#chat-list"); if (n) L.innerHTML = n.innerHTML;
  updTop(); renderBanner();
}
/* « Touche la carte » : barre flottante, le menu se ferme pour libérer la carte. */
function renderPick() {
  const el = document.getElementById("pickbar"); if (!el) return;
  const P = S.pick; let txt = "", btns = '<button class="btn g sm" data-act="cancel-pick">Annuler</button>';
  if (P) {
    if (P.k === "sig") txt = "Touche la carte : " + SIG[P.t].w;
    else if (P.k === "evsig") txt = "Touche la carte : " + SIG[P.t].w + " (public)";
    else if (P.k === "evrally") txt = "Touche la carte pour poser le ralliement public";
    else if (P.k === "rally") txt = "Touche la carte pour poser le ralliement";
    else if (P.k === "medic") txt = "Touche la carte à l'endroit du blessé";
    else if (P.k === "navpt") txt = "Touche la carte pour choisir la destination";
    else if (P.k === "home") txt = "Touche la carte à l'endroit où tu rentres";
    else if (P.k === "prog") txt = "Touche la carte à l'endroit de « " + esc(P.it.title) + " »";
    else if (P.k === "perso") txt = "Touche la carte pour placer « " + esc(P.d.name) + " »";
    else if (P.k === "zone") { txt = "Touche la carte pour poser les coins (" + P.pts.length + ")"; btns = '<button class="btn p sm" data-act="zone-done">Terminer</button>' + btns; }
    else if (P.k === "route") { txt = "Touche la carte pour ajouter un point, fais glisser les carrés"; btns = '<button class="btn p sm" data-act="publish">Publier</button><button class="btn g sm" data-act="save-draft">Brouillon</button><button class="btn g sm" data-act="undo-pt">Retirer le dernier</button><button class="btn g sm" data-act="cancel-edit">Annuler</button>'; }
    else txt = "Touche la carte";
  }
  el.innerHTML = P ? '<div class="hint cut"><span class="lbl" style="font-size:11px">' + txt + '</span><span class="row">' + btns + '</span></div>' : "";
}
const hint = txt => '<div class="hint cut"><span class="lbl" style="font-size:11px">' + txt + '</span><button class="btn g sm" data-act="cancel-pick">Annuler</button></div>';
const VIEWS = {
  groupe() {
    if (S.G.empty) return '<div class="sec"><h2 class="t">Aucun groupe</h2><p class="mut" style="margin:0 0 12px">Crée un groupe pour ta manif, ton festival ou ta rando, ou rejoins-en un avec le QR ou le lien qu\'on t\'a donné.</p><div class="row"><button class="btn p" data-act="new-group">Créer un groupe</button><button class="btn g" data-act="groups">Rejoindre avec un lien</button></div></div><div class="sec"><button class="btn g sm" data-act="mode-perso">Ouvrir ma carte perso</button></div>';
    if (S.G.pending) return '<div class="sec"><h2 class="t">' + esc(S.gname) + '</h2><div class="row"><span class="badge">EN ATTENTE</span></div><p class="mut" style="margin:12px 0">Ta demande est envoyée. L\'orga doit te valider avant que tu voies le groupe. Garde l\'appli ouverte.</p><button class="btn g sm" data-act="del-g" data-id="' + S.G.gid + '">Annuler ma demande</button></div>';
    const sh = S.share;
    let h = !isNative && /Android/i.test(navigator.userAgent) ? '<div class="hint cut"><span class="lbl" style="font-size:11px">Appli Android : position et alertes même écran éteint</span><a class="btn p sm" href="/telecharger/">Télécharger</a></div>' : "";
    if (iosNeedsHomeScreen()) h += '<div class="hint cut"><span class="lbl" style="font-size:11px">iPhone : Partager → « Sur l\'écran d\'accueil » pour les notifications</span></div>';
    h += notifState() === "default" && !iosNeedsHomeScreen() ? '<div class="hint cut"><span class="lbl" style="font-size:11px">Sois prévenu des messages, signalements et alertes</span><button class="btn p sm" data-act="notif-ask">Activer les notifications</button></div>' : "";
    const sm = S.members.find(m => m.id === S.selMem);
    if (sm) {
      const p = memberPos(sm);
      h += '<div class="mcard cut"><div class="row" style="justify-content:space-between"><span class="nm" style="font-size:15px">' + esc(sm.name) + (sm.orga ? ' <span style="color:#ff74b9">· orga</span>' : "") + (sm.muted ? ' <span class="coord">· MUET</span>' : "") + '</span><button class="chip" data-act="close-mem">Fermer</button></div>' +
        '<dl class="kv"><dt>État</dt><dd>' + (sm.paused ? "PARTAGE COUPÉ" : sm.stale ? "VU IL Y A " + ago(sm.stale) : "EN DIRECT") + '</dd><dt>Distance</dt><dd>' + Math.round(dist(p, S.me)) + ' m</dd>' + (sm.hd != null && !sm.paused ? '<dt>Direction</dt><dd>' + Math.round(sm.hd) + '° ' + CARD(sm.hd) + '</dd>' : "") + '<dt>Coordonnées</dt><dd>' + (sm.contact ? esc(sm.contact) : "NON PARTAGÉES") + '</dd>' + (sm.st ? '<dt>Statut</dt><dd>' + STW[sm.st] + '</dd>' : "") + (sm.role && sm.role !== "membre" ? '<dt>Rôle</dt><dd>' + ROLES[sm.role].toUpperCase() + '</dd>' : "") + '</dl>' +
        '<div class="row"><button class="btn p sm" data-act="nav-to" data-k="member" data-id="' + sm.id + '">' + s3("route") + 'Itinéraire</button><button class="btn g sm" data-act="cmp-to" data-k="member" data-id="' + sm.id + '">' + s3("compass") + 'Boussole</button><button class="btn ' + (S.buddy === sm.id ? "on" : "g") + ' sm" data-act="set-buddy" data-id="' + sm.id + '">' + (S.buddy === sm.id ? "Binôme ✓" : "Binôme") + '</button><button class="btn g sm" data-act="fly" data-ll="' + p.join(",") + '">Centrer</button></div>' +
        (S.orga && !sm.orga ? '<div class="sec" style="margin:10px 0 0"><h3>Rôle</h3><div class="row">' + Object.entries(ROLES).map(([k, n]) => '<button class="btn ' + ((sm.role || "membre") === k ? "on" : "g") + ' sm" data-act="role" data-id="' + sm.id + '" data-r="' + k + '">' + n + '</button>').join("") + '</div></div>' +
          '<div class="sw" style="margin-top:10px"><span>De confiance<br><span class="coord">TU LE CONNAIS EN VRAI · SON « PLUS LÀ » RETIRE TOUT DE SUITE</span></span><button class="tg" role="switch" aria-checked="' + (S.G.trusted || []).includes(sm.id) + '" data-act="trust" data-id="' + sm.id + '"></button></div>' : "") +
        '<div class="row" style="margin-top:10px">' + (S.orga && !sm.orga ? '<button class="btn g sm" data-act="mute" data-id="' + sm.id + '">' + (sm.muted ? "Rendre la parole" : "Rendre muet") + '</button><button class="btn g sm" data-act="kick" data-id="' + sm.id + '">Exclure</button><button class="btn w sm" data-act="ban" data-id="' + sm.id + '">Bannir</button>' : "") + '</div>' +
        (S.orga && !sm.orga ? '<p class="coord" style="margin:10px 0 0">MUET : NE PEUT PLUS ÉCRIRE DANS LE FIL. EXCLURE : RETIRÉ, CLÉ DU GROUPE RENOUVELÉE. BANNIR : EXCLU ET NE PEUT PLUS REVENIR.</p>' : "") + '</div>';
    }
    const live = S.members.filter(m => !m.paused).length + (sh.on ? 1 : 0);
    h += '<div class="sec"><h2 class="t">' + esc(S.gname) + '</h2><div class="row"><span class="badge">' + (KINDS[S.gkind] || "Groupe").toUpperCase() + '</span><span class="badge ok">● CHIFFRÉ</span><span class="badge">' + (S.members.length + 1) + (S.members.length ? ' MEMBRES · ' : ' MEMBRE · ')+ live + ' EN DIRECT</span></div>' +
      '<div class="row" style="margin-top:10px"><button class="btn g sm" data-act="invite">Inviter</button><button class="btn g sm" data-act="groups">Changer de groupe</button></div></div>';
    if (S.reqs.length) h += '<div class="sec"><h3>Demandes pour rejoindre <span class="coord">' + S.reqs.length + '</span></h3><div class="list">' + S.reqs.map(q => '<div class="li"><span class="grow"><span class="nm">' + esc(q.name) + '</span><br><span class="coord">VIA LE LIEN D\'INVITATION</span></span>' + (S.orga ? '<button class="chip" data-act="acc" data-pk="' + esc(q.pk) + '">Accepter</button><button class="chip" data-act="ref" data-pk="' + esc(q.pk) + '">Refuser</button>' : "") + '</div>').join("") + '</div></div>';
    h += '<div class="sec"><h3>Ma position <span class="coord">' + (S.realPos ? "GPS ACTIF" : "GPS INACTIF") + ' · CAP ' + Math.round(S.hd) + '° ' + CARD(S.hd) + '</span></h3>' +
      (sh.on ? '<p style="margin:0 0 10px">Partagée encore <b class="data" style="color:#ff74b9" data-until="' + sh.until + '"></b>, puis coupée automatiquement.' + (S.realPos ? "" : ' <span style="color:#ff7a1f">Active le GPS pour que le groupe te voie.</span>') + '</p><p class="coord" style="margin:0 0 10px">GARDE ESSAIM OUVERT : L\'ÉCRAN RESTE ALLUMÉ PENDANT LE PARTAGE. SI TU QUITTES L\'APPLI OU ÉTEINS L\'ÉCRAN, TA POSITION N\'EST PLUS ENVOYÉE ET LES AUTRES TE VOIENT « VU IL Y A X MIN ».</p>' : '<p class="mut" style="margin:0 0 10px">Tu ne partages pas ta position. Les autres voient « partage coupé ».</p>') +
      '<div class="row"><button class="btn ' + (sh.on && sh.dur === 30 ? "on" : "g") + ' sm" data-act="share" data-d="30">30 min</button><button class="btn ' + (sh.on && sh.dur === 120 ? "on" : "g") + ' sm" data-act="share" data-d="120">2 h</button><button class="btn ' + (sh.on && sh.dur === "end" ? "on" : "g") + ' sm" data-act="share" data-d="end">Jusqu\'à la fin</button>' + (sh.on ? '<button class="btn p sm" data-act="share-off">Couper</button>' : "") + '</div>' +
      '<div class="row" style="margin-top:8px"><button class="btn g sm" data-act="gps">' + svg("share") + (S.realPos ? 'GPS actif' : 'Activer le GPS') + '</button></div></div>';
    h += '<div class="sec"><h3>Mes coordonnées</h3>' + (PROF.contact.trim() ? '<div class="sw"><span>' + esc(PROF.contact) + '<br><span class="coord">' + (S.myContact ? "VISIBLES PAR CE GROUPE" : "CACHÉES À CE GROUPE") + '</span></span><button class="tg" role="switch" aria-checked="' + S.myContact + '" data-act="my-contact"></button></div>' : '<p class="mut" style="margin:0 0 8px">Aucune. Tu peux en ajouter dans ton profil, si tu le souhaites.</p><button class="btn g sm" data-act="profile">Ouvrir mon profil</button>') + '</div>';
    const mem = S.members.map(m => {
      const st = (m.paused ? "PARTAGE COUPÉ" : m.stale ? "VU IL Y A " + ago(m.stale) : "EN DIRECT · " + fmtD(dist(memberPos(m), S.me)).toUpperCase() + (m.hd != null ? " · " + CARD(m.hd) : "")) + (m.st ? " · " + STW[m.st] : "") + (m.role && m.role !== "membre" ? " · " + ROLES[m.role].toUpperCase() : "") + (m.id === S.buddy ? " · BINÔME" : "");
      const col = m.paused ? "transparent;box-shadow:inset 0 0 0 2px #77688b" : m.stale ? "transparent;box-shadow:inset 0 0 0 2px #33e1ff" : "#33e1ff";
      return '<div class="li" data-act="sel-mem" data-id="' + m.id + '"><span class="pp" style="background:' + col + '"></span><span class="grow"><span class="nm">' + esc(m.name) + (m.orga ? ' <span style="color:#ff74b9">· orga</span>' : "") + (m.muted ? ' <span class="coord">· MUET</span>' : "") + '</span><br><span class="coord">' + st + (m.contact ? " · COORD." : "") + '</span></span></div>';
    }).join("");
    {
      const known = S.members.length + 1, dev = S.G.devices || 0, extra = dev > known;
      h += '<div class="card"' + (extra ? ' style="box-shadow:inset 3px 0 0 var(--red)"' : "") + '><p class="lbl mut" style="margin:0 0 6px">Qui écoute ce groupe</p><p style="margin:0;font-size:14px"><span class="data" style="color:' + (extra ? "#ff8a96" : "#33e1ff") + '">' + dev + '</span> appareil' + (dev > 1 ? "s" : "") + ' branché' + (dev > 1 ? "s" : "") + ' en ce moment · ' + known + ' membre' + (known > 1 ? "s" : "") + ' connu' + (known > 1 ? "s" : "") + '.</p>' +
        (extra ? '<p style="margin:8px 0 0;font-size:14px;color:#ff8a96">Plus d\'appareils que de membres : quelqu\'un lit peut-être le groupe sans s\'être présenté (lien d\'invitation récupéré, ou membre sur plusieurs appareils).' + (S.orga ? " Renouvelle la clé pour le couper." : " Préviens l'orga.") + '</p>' : '<p class="coord" style="margin:6px 0 0">UN MÊME MEMBRE PEUT AVOIR PLUSIEURS APPAREILS. PLUS D\'APPAREILS QUE DE MEMBRES = ÉCOUTE POSSIBLE.</p>') +
        (S.orga ? '<button class="btn ' + (extra ? "w" : "g") + ' sm" style="margin-top:8px" data-act="g-renew">Renouveler la clé du groupe</button>' : "") + '</div>';
    }
    h += '<div class="sec"><h3>Membres</h3><div class="list"><div class="li" data-act="fly" data-ll="' + S.me.join(",") + '"><span class="pp" style="background:#ff2e93"></span><span class="grow"><span class="nm">' + esc(myName()) + (S.orga ? ' <span style="color:#ff74b9">· orga</span>' : "") + ' <span class="coord">(toi)</span></span></span></div>' + (mem || "") + '</div>' + (!S.members.length ? '<p class="mut">Personne n\'a encore rejoint. Montre le QR d\'invitation.</p>' : "") + '</div>';
    if (S.banned.length) h += '<div class="sec"><h3>Bannis <span class="coord">' + S.banned.length + '</span></h3><div class="list">' + S.banned.map(b => '<div class="li"><span class="grow"><span class="nm" style="color:#6c6077">' + esc(b.name) + '</span></span>' + (S.orga ? '<button class="chip" data-act="unban" data-pk="' + esc(b.pk) + '">Débannir</button>' : "") + '</div>').join("") + '</div></div>';
    h += '<div class="sec"><h3>Urgence</h3><button class="btn w" id="wipe"><i></i>Tout effacer (appui long)</button><p class="coord" style="margin:6px 0 0">EFFACE CE GROUPE DE CE TÉLÉPHONE, SANS RETOUR POSSIBLE. LES AUTRES MEMBRES GARDENT LE LEUR.</p></div>';
    return h;
  },
  trajet() {
    const ed = S.edit;
    let h = '';
    if (S.pick && S.pick.k === "rally") h += hint("Touche la carte pour poser le ralliement");
    if (ed) h += '<div class="hint cut"><span class="lbl" style="font-size:11px">Édition : touche la carte pour ajouter un point, fais glisser les carrés</span></div>';
    h += '<div class="sec"><h2 class="t">Trajet officiel</h2><span class="coord">' + (S.route.length) + ' POINTS · ' + (routeLen(S.route) / 1000).toFixed(2) + ' KM · DÉPART 14:00</span></div>';
    if (S.orga) {
      h += ed
        ? '<div class="sec row"><button class="btn p sm" data-act="publish">Publier la modif</button><button class="btn g sm" data-act="save-draft">Garder en brouillon</button><button class="btn g sm" data-act="undo-pt">Retirer le dernier point</button><button class="btn g sm" data-act="cancel-edit">Annuler</button></div>'
        : '<div class="sec row"><button class="btn p sm" data-act="edit">Modifier en direct</button><button class="btn g sm" data-act="new-route">Nouveau trajet</button><button class="btn g sm" data-act="rally">Poser un ralliement</button></div>';
    } else h += '<p class="mut">Seul l\'organisateur peut modifier le trajet. Tu reçois chaque changement en direct.</p>';
    h += '<div class="sec"><h3>Ralliements</h3><div class="list">' + (S.rallies.map(r => '<div class="li" data-act="fly" data-ll="' + r.at.join(",") + '"><span style="width:12px;height:12px;background:#ff2e93;transform:rotate(45deg);flex:none"></span><span class="grow"><span class="nm">' + esc(r.name) + '</span><br><span class="coord">POSÉ PAR ' + esc(r.by).toUpperCase() + '</span></span>' + '<button class="chip" data-act="nav-to" data-k="rally" data-id="' + r.id + '">Y aller</button>' + (S.orga ? '<button class="chip" data-act="del-rally" data-id="' + r.id + '">Retirer</button>' : "") + '</div>').join("") || '<div class="empty">Aucun ralliement.</div>') + '</div></div>';
    h += '<div class="sec"><h3>Brouillons <span class="coord">VISIBLES PAR TOI SEUL</span></h3><div class="list">' + (S.drafts.map(d => '<div class="li"><span class="grow"><span class="nm">' + esc(d.name) + '</span><br><span class="coord">' + (routeLen(d.coords)/1000).toFixed(2) + ' KM · ' + hhmm(d.t) + '</span></span><button class="chip" data-act="pub-draft" data-id="' + d.id + '">Publier</button><button class="chip" data-act="del-draft" data-id="' + d.id + '">Suppr.</button></div>').join("") || '<div class="empty">Pas de brouillon. Modifie le trajet puis « Garder en brouillon ».</div>') + '</div></div>';
    h += '<div class="sec row"><button class="btn g sm" data-act="view" data-v="rando">' + s3("mount") + 'Profil, durée & GPX</button><button class="btn g sm" data-act="view" data-v="prog">' + s3("prog") + 'Programme</button>' + (S.orga ? '<button class="btn g sm" data-act="regroup">' + s3("regroup") + 'On se regroupe</button>' : "") + '</div>';
    h += '<div class="sec"><h3>Notes de trajet</h3>' + (S.orga ? '<textarea class="inp" id="notes">' + esc(S.routeNotes) + '</textarea>' : '<p>' + esc(S.routeNotes) + '</p>') + '</div>';
    return h;
  },
  signaler() {
    let h = "";
    if (S.pick && S.pick.k === "sig") h += hint("Touche la carte : " + SIG[S.pick.t].w);
    const sel = S.signals.find(s => s.id === S.selSig);
    if (sel) {
      const d = SIG[sel.type];
      h += '<div class="sec" style="background:#211b29;padding:12px"><div class="row" style="justify-content:space-between"><span class="lbl" style="color:' + d.c + '">' + d.w + '</span><button class="chip" data-act="close-sig">Fermer</button></div><dl class="kv"><dt>Posé par</dt><dd>' + esc(sel.by) + (sel.orga ? " · ORGA" : "") + ((S.G.trusted || []).includes(sel.from) ? " · DE CONFIANCE" : "") + (sel.gones && sel.gones.length ? '</dd><dt>« Plus là »</dt><dd>' + sel.gones.length + " vote" + (sel.gones.length > 1 ? "s" : "") : "") + '</dd><dt>Âge</dt><dd>' + ago(sel.t) + '</dd><dt>Expire dans</dt><dd data-until="' + sel.exp + '"></dd><dt>Toujours là</dt><dd>' + sel.conf + '</dd></dl><div class="row"><button class="btn p sm" data-act="conf" data-id="' + sel.id + '">Toujours là</button><button class="btn g sm" data-act="gone" data-id="' + sel.id + '">Plus là</button><button class="btn g sm" data-act="fly" data-ll="' + sel.at.join(",") + '">Voir</button></div></div>';
    }
    h = '<div class="sec"><button class="medbtn" data-act="go-medic">' + MEDSVG + '<span>Alerte medic<small>Un blessé ? Alerte les medics, même hors du groupe.</small></span></button></div>' + h;
    if (!S.orga && !S.opts.membersSignal) return h + '<p class="mut">L\'organisateur a réservé les signalements aux orgas.</p>';
    h += '<div class="sec"><h3>Signaler <span class="coord">PUIS TOUCHE LA CARTE</span></h3><div class="sigs">' + Object.entries(SIG).map(([k, d]) => '<button class="sigb" data-act="pick-sig" data-t="' + k + '" aria-pressed="' + (S.pick && S.pick.t === k) + '"><span class="ic" style="background:' + d.c + '">' + svg(k) + '</span><span class="lbl">' + d.w + '</span></button>').join("") + '</div></div>';
    h += '<div class="sec"><h3>En cours <span class="coord">' + S.signals.length + '</span></h3><div class="list">' + (S.signals.slice().sort((a, b) => b.t - a.t).map(s => { const d = SIG[s.type]; return '<div class="li" data-act="sel-sig" data-id="' + s.id + '"><span class="ic cut" style="width:28px;height:28px;display:grid;place-items:center;background:' + d.c + ';color:#0a0610;flex:none">' + svg(s.type).replace('<svg', '<svg style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2"') + '</span><span class="grow"><span class="nm">' + d.w + '</span><br><span class="coord">' + ago(s.t) + ' · EXPIRE DANS ' + Math.max(1, Math.ceil((s.exp - now()) / MIN)) + ' MIN · ' + s.conf + ' CONF. · ' + esc(s.by).toUpperCase() + ((S.G.trusted || []).includes(s.from) ? " · DE CONFIANCE" : "") + '</span></span></div>'; }).join("") || '<div class="empty">Rien à signaler pour l\'instant.</div>') + '</div></div>';
    return h;
  },
  fil() {
    S.seenFil = now(); if (!S.G.empty) S.G.seenAt = S.seenFil;
    const R = ["VU", "EN ROUTE", "+1", "AIDE"];
    const one = m => {
      let body = '<p>' + esc(m.txt) + '</p>';
      if (m.img) body = '<img class="fimg" src="' + m.img + '" alt="Photo partagée par ' + esc(m.who) + '" data-act="ph-view" data-id="' + m.id + '">';
      if (m.voice) body = '<button class="chip vo" data-act="play-voice" data-id="' + m.id + '">▶ Message vocal · ' + Math.max(1, Math.round(m.voice.dur)) + ' s</button>';
      if (m.at && !m.img) body += '<button class="chip" data-act="fly" data-ll="' + m.at.join(",") + '">Voir sur la carte</button>';
      if (m.poll) { const tot = m.poll.o.reduce((a, o) => a + o.v, 0) || 1; body = '<p class="nm" style="margin:2px 0 8px">' + esc(m.poll.q) + '</p>' + m.poll.o.map((o, i) => '<button class="pollo' + (m.poll.my === i ? " on" : "") + '" data-act="vote" data-id="' + m.id + '" data-i="' + i + '"><span class="pb" style="width:' + Math.round(o.v / tot * 100) + '%"></span><span class="pt2">' + esc(o.t) + '</span><span class="data">' + o.v + '</span></button>').join(""); }
      return '<div class="msg' + (m.sys ? " sys" : m.orga ? " orga" : "") + '"><div class="who"><span class="nm" style="' + (m.orga ? "color:#ff74b9" : "") + '">' + esc(m.who) + (m.orga && !m.sys ? " · orga" : "") + '</span><span class="coord">' + hhmm(m.t) + '</span>' + (m.ping ? '<span class="ping">Ping</span>' : "") + (m.st ? '<span class="stb ' + m.st + '">Statut</span>' : "") + '</div>' + body + (m.sys ? "" : '<div class="reac">' + R.map(r => '<button class="chip' + (S.myReac[m.id + r] ? " on" : "") + '" data-act="reac" data-id="' + m.id + '" data-r="' + r + '">' + r + (m.r[r] ? " " + m.r[r] : "") + '</button>').join("") + (S.orga ? '<button class="chip" data-act="pin" data-id="' + m.id + '">' + (m.pin ? "Désépingler" : "Épingler") + '</button>' : "") + '</div>') + '</div>';
    };
    const pins = S.feed.filter(m => m.pin).sort((a, b) => b.t - a.t);
    const msgs = S.feed.slice().sort((a, b) => b.t - a.t).map(one).join("");
    if (S.G.muted && S.G.muted.includes(GR.me.signPk)) return '<div class="sec"><p class="mut">L\'orga t\'a rendu muet : tu lis le fil mais tu ne peux plus y écrire.</p></div><div class="sec">' + (S.feed.slice().sort((a, b) => b.t - a.t).map(one).join("") || '<div class="empty">Aucun message.</div>') + '</div>';
    return '<div class="sec"><form id="feed-f" class="row" style="flex-wrap:nowrap"><input class="inp" id="feed-in" placeholder="' + (S.orga ? "Annonce au groupe…" : "Message au groupe…") + '" maxlength="280" autocomplete="off"><button class="btn p">Envoyer</button></form>' +
      '<div class="row" style="margin-top:8px">' + (S.orga ? '<button type="button" class="btn ' + (S.pingNext ? "on" : "g") + ' sm" data-act="ping-tog" aria-pressed="' + S.pingNext + '" title="Notifier tout le groupe">Ping</button>' : "") + '<button type="button" class="btn g sm" id="ptt" aria-label="Maintenir pour parler">' + s3("mic") + 'Maintenir pour parler</button><button type="button" class="btn g sm" data-act="photo">' + s3("cam") + 'Photo</button><button type="button" class="btn ' + (S.pollForm ? "on" : "g") + ' sm" data-act="poll-tog">' + s3("poll") + 'Sondage</button></div>' +
      (S.pollForm ? '<form id="poll-f" class="mcard cut" style="margin-top:10px"><div class="field"><label for="pq">Question</label><input class="inp" id="pq" maxlength="100" placeholder="Ex. On va où après ?"></div>' + [1, 2, 3, 4].map(i => '<input class="inp" id="po' + i + '" maxlength="40" placeholder="Réponse ' + i + (i > 2 ? " (facultatif)" : "") + '" style="margin-bottom:6px">').join("") + '<button class="btn p sm">Publier le sondage</button></form>' : "") +
      (S.orga ? '<p class="coord" style="margin:6px 0 0">PING : FAIT SONNER LE TÉLÉPHONE DE TOUT LE GROUPE.</p>' : "") + '</div>' +
      (pins.length ? '<div class="pinbox"><h3 class="lbl" style="margin:0 0 4px;color:#ff74b9">Épinglé</h3>' + pins.map(m => '<p style="margin:6px 0 0"><b class="nm" style="font-size:11px">' + esc(m.who) + '</b> · ' + esc(m.poll ? m.poll.q : m.txt) + '</p>').join("") + '</div>' : "") +
      '<div class="sec" id="chat-list">' + (msgs || '<div class="empty">Aucun message.</div>') + '</div>';
  },
  medic() {
    let h = "";
    if (S.pick && S.pick.k === "medic") h += hint("Touche la carte à l'endroit du blessé");
    const sel = S.medics.find(m => m.id === S.selMed);
    if (sel) h += '<div class="mcard cut" style="box-shadow:inset 3px 0 0 #ff3448"><div class="row" style="justify-content:space-between"><span class="lbl" style="color:#ff8a96">Alerte medic' + (sel.ext ? " · hors groupe" : "") + '</span><button class="chip" data-act="close-med">Fermer</button></div><p style="margin:8px 0">' + esc(sel.note || "Pas de précision.") + '</p><dl class="kv"><dt>Il y a</dt><dd>' + ago(sel.t) + '</dd><dt>Distance</dt><dd>' + Math.round(dist(sel.at, S.me)) + ' m</dd><dt>État</dt><dd>' + ({ open: "EN ATTENTE", enroute: "MEDIC EN ROUTE", onsite: "SUR PLACE", ok: "PRIS EN CHARGE" })[sel.status] + '</dd>' + (sel.resp ? '<dt>Medic</dt><dd>' + (sel.resp.me ? "TOI" : "EN ROUTE") + '</dd>' : "") + '</dl><div class="row"><button class="btn g sm" data-act="fly" data-ll="' + sel.at.join(",") + '">Voir</button>' + (PROF.medic && sel.status === "open" && !sel.mine ? '<button class="btn p sm" data-act="med-go" data-id="' + sel.id + '">J\'y vais</button>' : "") + (sel.resp && sel.resp.me && sel.status === "enroute" ? '<button class="btn g sm" data-act="med-onsite" data-id="' + sel.id + '">Sur place</button>' : "") + (sel.resp && sel.resp.me && sel.status !== "ok" ? '<button class="btn p sm" data-act="med-ok" data-id="' + sel.id + '">Pris en charge</button>' : "") + (sel.mine && sel.status !== "ok" ? '<button class="btn g sm" data-act="med-cancel" data-id="' + sel.id + '">Annuler l\'alerte</button>' : "") + '</div></div>';
    const T = ["Conscient", "Inconscient", "Saigne", "Gaz / yeux", "Ne peut pas marcher", "Malaise"];
    h += '<div class="sec"><div class="medbtn" style="cursor:default">' + MEDSVG + '<span>Alerte medic<small>Visible par tous les medics et utilisateurs à proximité, même hors de ton groupe. Ne donne pas de nom.</small></span></div></div>' +
      '<div class="sec"><h3>État du blessé <span class="coord">FACULTATIF</span></h3><div class="row">' + T.map(t => '<button class="chip' + (S.medForm.tags.includes(t) ? " on" : "") + '" data-act="med-tag" data-t="' + t + '">' + t + '</button>').join("") + '</div>' +
      '<div class="field" style="margin-top:10px"><label for="med-note">Précision</label><textarea class="inp" id="med-note" maxlength="200" placeholder="Ex. au pied de l\'escalier, t-shirt rouge">' + esc(S.medForm.note || "") + '</textarea></div>' +
      '<div class="row"><button class="btn sm" style="background:#ff3448;color:#fff" data-act="med-here">Envoyer à ma position</button><button class="btn g sm" data-act="med-pick">Choisir sur la carte</button></div></div>';
    h += '<div class="sec"><h3>Alertes à proximité <span class="coord">' + (PROF.medic ? "MODE MEDIC ACTIF" : "") + '</span></h3><div class="list">' + (S.medics.filter(m => m.mine || dist(m.at, S.me) < 5000).sort((a, b) => b.t - a.t).map(m => '<div class="li" data-act="sel-med" data-id="' + m.id + '"><span class="cut" style="width:28px;height:28px;display:grid;place-items:center;background:' + (m.status === "ok" ? "#5b4a63" : "#ff3448") + ';color:#fff;flex:none">' + MEDSVG.replace("<svg", '<svg style="width:16px;height:16px"') + '</span><span class="grow"><span class="nm">' + ({ open: "En attente", enroute: "Medic en route", onsite: "Medic sur place", ok: "Pris en charge" })[m.status] + '</span><br><span class="coord">' + ago(m.t) + ' · ' + Math.round(dist(m.at, S.me)) + ' M' + (m.mine ? " · TON ALERTE" : m.ext ? " · HORS GROUPE" : "") + '</span></span></div>').join("") || '<div class="empty">Aucune alerte medic.</div>') + '</div>' +
      (PROF.medic ? "" : '<p class="coord">TU ES MEDIC ? ACTIVE LE MODE MEDIC DANS TON PROFIL POUR RÉPONDRE AUX ALERTES.</p>') + '</div>';
    return h;
  },
  ciel() {
    const sel = S.selAc && S.ac.get(S.selAc);
    let h = '<div class="sec"><h3>Source <span class="coord">' + esc(S.acSrc).toUpperCase() + '</span></h3><p class="mut" style="margin:0 0 10px;font-size:13px">Données ADS-B brutes, non filtrées (adsb.lol, puis adsb.fi, puis OpenSky), relayées par le serveur ESSAIM, qui ne reçoit que ta zone à 50 km près. Rayon d\'environ 450 km, mise à jour toutes les 8 s.</p><div class="row">' + [["all","Tous"],["heli","Hélicos"],["mil","Militaires"]].map(([k, n]) => '<button class="btn ' + (S.acFilter === k ? "on" : "g") + ' sm" data-act="acf" data-f="' + k + '">' + n + '</button>').join("") + '</div></div>';
    if (sel) {
      const pin = S.pinned.includes(sel.hex);
      h += '<div class="sec" style="background:#211b29;padding:12px"><div class="row" style="justify-content:space-between"><span class="nm" style="color:#ff74b9">' + esc(sel.cs || sel.reg || sel.hex.toUpperCase()) + '</span><button class="chip" data-act="close-ac">Fermer</button></div><dl class="kv"><dt>Code ICAO</dt><dd>' + esc(sel.hex.toUpperCase()) + '</dd><dt>Immat.</dt><dd>' + esc(sel.reg || "—") + '</dd><dt>Type</dt><dd>' + esc(sel.type || "—") + (sel.heli ? " · HÉLICO" : "") + (sel.mil ? " · MIL" : "") + '</dd><dt>Altitude</dt><dd>' + (sel.gnd ? "AU SOL" : sel.alt + " m") + '</dd><dt>Vitesse</dt><dd>' + sel.spd + ' km/h</dd><dt>Cap</dt><dd>' + Math.round(sel.trk) + '°</dd><dt>Distance</dt><dd>' + (dist([sel.lon, sel.lat], S.me)/1000).toFixed(1) + ' km</dd><dt>Squawk</dt><dd>' + esc(sel.sq || "—") + '</dd></dl><div class="row"><button class="btn ' + (pin ? "on" : "p") + ' sm" data-act="pin-ac" data-h="' + esc(sel.hex) + '">' + (pin ? "Ne plus suivre" : "Suivre en direct") + '</button><button class="btn g sm" data-act="fly" data-ll="' + sel.lon + "," + sel.lat + '">Centrer</button></div></div>';
    }
    if (S.pinned.length) h += '<div class="sec"><h3>Suivis <span class="coord">GARDÉS À L\'ÉCRAN</span></h3><div class="sw"><span>La caméra suit le premier</span><button class="tg" role="switch" aria-checked="' + S.follow + '" data-act="follow"></button></div><div class="list">' + S.pinned.map(hx => { const a = S.ac.get(hx); return '<div class="li" data-act="sel-ac" data-h="' + esc(hx) + '"><span class="pp" style="background:#ff2e93;border-radius:0;transform:rotate(45deg)"></span><span class="grow"><span class="nm">' + esc(a ? (a.cs || a.reg || hx.toUpperCase()) : hx.toUpperCase()) + '</span><br><span class="coord">' + (a ? (a.gnd ? "AU SOL" : a.alt + " M") + " · " + a.spd + " KM/H" + (now() - a.ts > 30000 ? " · SIGNAL PERDU" : "") : "EN ATTENTE DE SIGNAL") + '</span></span></div>'; }).join("") + '</div></div>';
    const list = [...S.ac.values()].filter(a => S.acFilter === "all" || (S.acFilter === "heli" ? a.heli : a.mil)).map(a => Object.assign({ d: dist([a.lon, a.lat], S.me) }, a)).sort((a, b) => a.d - b.d).slice(0, 40);
    h += '<div class="sec"><h3>Autour <span class="coord">' + list.length + '</span></h3><div class="list">' + (list.map(a => '<div class="li" data-act="sel-ac" data-h="' + esc(a.hex) + '"><span class="grow"><span class="nm">' + esc(a.cs || a.reg || a.hex.toUpperCase()) + (a.heli ? ' <span style="color:#33e1ff">· hélico</span>' : "") + (a.mil ? ' <span style="color:#ff7a1f">· mil</span>' : "") + '</span><br><span class="coord">' + esc(a.type || "?") + ' · ' + (a.gnd ? "SOL" : a.alt + " M") + ' · ' + (a.d/1000).toFixed(1) + ' KM</span></span></div>').join("") || '<div class="empty">Aucun appareil pour ce filtre.</div>') + '</div></div>';
    return h;
  },
  couches() {
    const sel = S.perso.find(p => p.id === S.selPerso);
    let h = "";
    if (sel) {
      h += '<div class="sec" style="background:#211b29;padding:12px"><div class="row" style="justify-content:space-between"><span class="nm">' + esc(sel.name) + '</span><button class="chip" data-act="close-perso">Fermer</button></div>' +
        (sel.kind === "wifi" ? '<dl class="kv"><dt>Code</dt><dd>' + esc(sel.code || "réseau ouvert") + '</dd></dl><div class="row"><button class="btn p sm" data-act="copy" data-v="' + esc(sel.code || "") + '">Copier le code</button></div>' : "") +
        (sel.kind === "cam" ? '<p class="coord" style="overflow-wrap:anywhere">' + esc(sel.link) + '</p><a class="btn p sm" href="' + esc(/^https?:\/\//.test(sel.link) ? sel.link : "#") + '" target="_blank" rel="noopener">Ouvrir le flux</a>' : "") +
        (sel.kind === "pin" ? '<p>' + esc(sel.note) + '</p>' : "") +
        '<div class="sw"><span>Visible sur ma carte</span><button class="tg" role="switch" aria-checked="' + sel.show + '" data-act="p-show" data-id="' + sel.id + '"></button></div><button class="btn g sm" data-act="p-del" data-id="' + sel.id + '">' + svg("trash") + 'Supprimer</button></div>';
    }
    const L = [["friends","Membres de mon groupe qui partagent","#33e1ff"],["wifi","Wifi communautaire","#33e1ff"],["cam","Caméras publiques","#f3edf6"],["pin","Épingles (apparts, adresses)","#ff74b9"]];
    h += '<div class="sec"><h3>Couches</h3>' + L.map(([k, n, c]) => '<div class="sw"><span><span class="pp" style="display:inline-block;background:' + c + ';margin-right:8px;vertical-align:-1px"></span>' + n + '</span><button class="tg" role="switch" aria-checked="' + !!S.layers[k] + '" data-act="layer" data-k="' + k + '"></button></div>').join("") + '</div>';
    h += '<div class="sec"><h3>Mes éléments <span class="coord">' + S.perso.length + '</span></h3><div class="list">' + (S.perso.map(p => '<div class="li" data-act="sel-perso" data-id="' + p.id + '"><span style="color:' + (p.kind === "pin" ? "#ff74b9" : "#33e1ff") + '">' + svg(p.kind).replace("<svg", '<svg style="width:18px;height:18px;fill:none;stroke:currentColor;stroke-width:2"') + '</span><span class="grow"><span class="nm">' + esc(p.name) + '</span><br><span class="coord">' + "SUR CE TÉLÉPHONE" + (p.show ? "" : " · MASQUÉ") + '</span></span></div>').join("") || '<div class="empty">Rien pour l\'instant : onglet Ajouter.</div>') + '</div></div>';
    return h;
  },
  ajouter() {
    const k = S.addKind || "wifi";
    let h = '<div class="sec"><h3>Ajouter</h3><div class="row">' + [["wifi","Wifi"],["cam","Caméra"],["pin","Épingle"]].map(([x, n]) => '<button class="btn ' + (k === x ? "on" : "g") + ' sm" data-act="add-kind" data-k="' + x + '">' + svg(x) + n + '</button>').join("") + '</div></div>';
    h += '<form id="add-f" class="sec"><div class="field"><label for="a-name">Nom</label><input class="inp" id="a-name" required maxlength="60" placeholder="' + (k === "wifi" ? "Ex. Bibliothèque du quartier" : k === "cam" ? "Ex. Webcam de la plage" : "Ex. Appart T2 rue …") + '"></div>' +
      (k === "wifi" ? '<div class="field"><label for="a-x">Code (vide si réseau ouvert)</label><input class="inp" id="a-x" maxlength="64"></div><p class="coord" style="margin:-4px 0 10px">Uniquement des réseaux publics ou des codes donnés aux clients.</p>' : "") +
      (k === "cam" ? '<div class="field"><label for="a-x">Lien public du flux</label><input class="inp" id="a-x" type="url" placeholder="https://"></div>' : "") +
      (k === "pin" ? '<div class="field"><label for="a-x">Note</label><textarea class="inp" id="a-x"></textarea></div>' : "") +
      '<button class="btn p">Placer sur la carte</button></form>';
    if (S.pick && S.pick.k === "perso") h = hint("Touche la carte pour placer « " + esc(S.pick.d.name) + " »") + h;
    return h;
  }
};
function renderScr() {
  const el = document.getElementById("scr");
  el.classList.toggle("on", !!S.scr);
  if (!S.scr) { el.innerHTML = ""; return; }
  const top = (t, back) => '<div class="scr-top"><h1>' + t + '</h1><button class="btn g sm" data-act="' + (back || "close-scr") + '">' + (back ? "Retour" : "Fermer") + '</button></div>';
  let h = '<div class="scr-in">';
  if (S.scr === "groups") {
    saveG();
    if (S.joinOpen === undefined) S.joinOpen = !S.groups.length;
    h += top("Mes groupes");
    h += '<div class="gacts"><button class="gact p" data-act="new-group"><b>Créer</b><span>Un nouveau groupe, dont tu es l\'orga</span></button><button class="gact' + (S.joinOpen ? " on" : "") + '" data-act="join-open" aria-expanded="' + !!S.joinOpen + '"><b>Rejoindre</b><span>Avec un QR code ou un lien</span></button></div>';
    if (S.joinOpen) h += '<form id="join-f" class="card"><p class="lbl mut" style="margin:0 0 10px">Rejoindre un groupe</p>' +
      '<p style="margin:0 0 10px;font-size:14px"><span class="nm">QR code</span> : scanne-le avec l\'appareil photo de ton téléphone. Le groupe s\'ouvre tout seul.</p>' +
      '<p style="margin:0 0 8px;font-size:14px"><span class="nm">Lien</span> : colle-le ici, en entier.</p><div class="row" style="flex-wrap:nowrap"><input class="inp" id="join-in" placeholder="https://essaim-app.fr/#…" autocomplete="off"><button class="btn p">Rejoindre</button></div></form>';
    const gLine = g => {
      ensureG(g); const soon = g.gStart > now(), mine = GR.isOrga(g), msgs = g.feed.filter(m => !m.sys), last = msgs[msgs.length - 1], u = gUnread(g);
      return '<div class="row" style="gap:6px;margin-top:6px"><span class="badge">' + (KINDS[g.gkind] || "Groupe").toUpperCase() + '</span><span class="badge">' + (g.members.length + 1) + ' MEMBRES</span>' + (mine ? '<span class="badge">ORGA</span>' : "") + (g.pending ? '<span class="badge">EN ATTENTE DE VALIDATION</span>' : "") + (u ? '<span class="badge" style="background:var(--mag);color:var(--onmag)">' + u + ' NON LU' + (u > 1 ? "S" : "") + '</span>' : "") + '</div>' +
        (last ? '<div class="gl">' + esc(last.mine ? "Toi" : last.who) + " : " + esc(last.txt || "Pièce jointe") + '</div>' : "") +
        '<p class="coord" style="margin:6px 0 0">' + (soon ? "COMMENCE " + evWhen(g.gStart).toUpperCase() + " · " : "") + 'S\'EFFACE DANS <span data-until="' + g.groupEnds + '"></span></p>';
    };
    const tools = g => '<div class="row" style="margin-top:12px">' + (g.pending ? "" : '<button class="btn g sm" data-act="invite-g" data-id="' + g.gid + '">Inviter</button>') + '<button class="btn g sm" data-act="del-g" data-id="' + g.gid + '">' + svg("trash") + (g.pending ? "Annuler" : g.orgaPk === GR.me.signPk ? "Terminer pour tous" : "Quitter") + '</button></div>';
    const cur = S.groups.find(g => g.gid === S.gid), others = S.groups.filter(g => g.gid !== S.gid);
    if (!S.groups.length) h += '<div class="empty">Aucun groupe sur ce téléphone. Crée-en un, ou rejoins celui de tes potes avec leur QR code.</div>';
    if (cur) h += '<div class="sec"><h3>Affiché sur la carte</h3><div class="gk act"><div class="gn">' + esc(cur.gname) + '</div>' + gLine(cur) + '<div class="row" style="margin-top:12px"><button class="btn p sm" data-act="close-scr">Voir sur la carte</button>' + (cur.pending ? "" : '<button class="btn g sm" data-act="invite-g" data-id="' + cur.gid + '">Inviter</button>') + '<button class="btn g sm" data-act="del-g" data-id="' + cur.gid + '">' + svg("trash") + (cur.pending ? "Annuler" : cur.orgaPk === GR.me.signPk ? "Terminer pour tous" : "Quitter") + '</button></div></div></div>';
    if (others.length) h += '<div class="sec"><h3>' + (cur ? "Mes autres groupes" : "Mes groupes") + ' <span class="coord">TOUCHE POUR L\'AFFICHER</span></h3>' + others.map(g => '<div class="gk" role="button" tabindex="0" data-act="open-g" data-id="' + g.gid + '"><div class="gn">' + esc(g.gname) + '</div>' + gLine(g) + '<div class="go">Afficher sur la carte →</div>' + tools(g) + '</div>').join("") + '</div>';
    h += '<p class="coord">CHAQUE GROUPE ET TOUT SON CONTENU S\'EFFACENT AUTOMATIQUEMENT À SA FIN.</p>';
  } else if (S.scr === "create") {
    const f = S.cf;
    const chips = (k, list) => '<div class="row">' + list.map(([v, n]) => '<button type="button" class="btn ' + (f[k] === v ? "on" : "g") + ' sm" data-act="cf" data-k="' + k + '" data-v="' + v + '">' + n + '</button>').join("") + '</div>';
    const start = f.when === "now" ? now() : (() => { const [hh, mm] = (f.time || "14:00").split(":").map(Number); const d = new Date(); d.setHours(hh, mm, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return +d; })();
    const end = start + f.dur * 60 * MIN;
    h += top("Créer un groupe", "groups") + '<form id="create-f">' +
      '<div class="card"><div class="field"><label for="cf-name">Nom du groupe</label><input class="inp" id="cf-name" required maxlength="50" placeholder="Ex. Manif du 5 — départ Comédie" value="' + esc(f.name) + '"></div>' +
      '<div class="field"><label>Type</label>' + chips("kind", Object.entries(KINDS)) + '</div></div>' +
      '<div class="card"><div class="field"><label>Début</label><div class="row"><button type="button" class="btn ' + (f.when === "now" ? "on" : "g") + ' sm" data-act="cf" data-k="when" data-v="now">Maintenant</button><button type="button" class="btn ' + (f.when === "at" ? "on" : "g") + ' sm" data-act="cf" data-k="when" data-v="at">À une heure</button>' + (f.when === "at" ? '<input class="inp" type="time" id="cf-time" value="' + esc(f.time || "14:00") + '" style="width:130px">' : "") + '</div></div>' +
      '<div class="field"><label>Durée de l\'action</label>' + chips("dur", [[2, "2 h"], [4, "4 h"], [6, "6 h"], [12, "12 h"], [24, "24 h"], [72, "3 jours"]]) + '</div>' +
      '<p class="coord" style="margin:6px 0 0">LE GROUPE S\'EFFACERA LE ' + new Date(end).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).toUpperCase() + '</p></div>' +
      '<div class="card"><div class="sw"><span>Valider chaque nouveau membre<br><span class="coord">SINON, LE CODE SUFFIT POUR ENTRER</span></span><button type="button" class="tg" role="switch" aria-checked="' + f.approve + '" data-act="cf" data-k="approve"></button></div>' +
      '<div class="sw"><span>Les membres peuvent poser des signalements</span><button type="button" class="tg" role="switch" aria-checked="' + f.membersSignal + '" data-act="cf" data-k="membersSignal"></button></div>' +
      '<div class="sw"><span>Partager mes coordonnées avec ce groupe<br><span class="coord">' + (PROF.contact.trim() ? esc(PROF.contact) : "AUCUNE DANS TON PROFIL") + '</span></span><button type="button" class="tg" role="switch" aria-checked="' + f.contact + '" data-act="cf" data-k="contact"></button></div>' +
      '<div class="sw"><span>Effacement automatique à la fin<br><span class="coord">TOUJOURS ACTIVÉ</span></span><button type="button" class="tg" role="switch" aria-checked="true" disabled></button></div></div>' +
      '<button class="btn p">Créer le groupe</button></form>';
  } else if (S.scr === "invite") {
    const g = S.groups.find(x => x.gid === S.invG) || S.G;
    const link = g.empty ? "" : GR.inviteLink(g);
    let qr = "";
    try { const q = qrcode(0, "M"); q.addData(link); q.make(); qr = '<div class="qr">' + q.createSvgTag(3, 2) + '</div>'; } catch (e) { qr = ""; }
    h += top("Inviter dans « " + esc(g.gname) + " »", "groups") + '<div class="card"><div class="row" style="align-items:flex-start;gap:20px">' + qr + '<div style="flex:1;min-width:220px"><p class="lbl mut" style="margin:0 0 6px">Lien</p><p class="coord" style="margin:0 0 12px;overflow-wrap:anywhere">' + esc(link.slice(0, 64)) + '…</p><div class="row"><button class="btn p sm" data-act="copy" data-v="' + esc(link) + '">Copier le lien</button>' + (navigator.share ? '<button class="btn g sm" data-act="share-link" data-v="' + esc(link) + '">Envoyer</button>' : "") + (GR.isOrga(g) ? '<button class="btn g sm" data-act="regen" data-id="' + g.gid + '">Nouveau lien</button>' : "") + '</div><p class="mut" style="font-size:14px;margin:14px 0 0">La clé du groupe est dans le QR et le lien, jamais sur le serveur. Sur place, montre le QR plutôt que d\'envoyer le lien.' + (g.opts.approve ? " Chaque personne qui rejoint attend ta validation." : " Toute personne qui a ce lien peut entrer : ne le publie pas.") + ' Après une exclusion, l\'ancien lien ne marche plus.</p></div></div></div>' +
      '<button class="btn p" data-act="open-g" data-id="' + g.gid + '">Ouvrir le groupe</button>';
  } else if (S.scr === "profile") {
    h += top("Mon profil") + '<form id="prof-f"><div class="card"><div class="field"><label for="pf-name">Pseudo</label><input class="inp" id="pf-name" maxlength="24" placeholder="Ex. Nox" value="' + esc(PROF.name) + '"></div>' +
      '<div class="field"><label for="pf-contact">Coordonnées (facultatif)</label><input class="inp" id="pf-contact" maxlength="80" placeholder="Ex. Signal : pseudo.42" value="' + esc(PROF.contact) + '"></div>' +
      '<div class="sw"><span>Proposer mes coordonnées dans les nouveaux groupes<br><span class="coord">TU CHOISIS ENSUITE GROUPE PAR GROUPE</span></span><button type="button" class="tg" role="switch" aria-checked="' + PROF.contactDefault + '" data-act="pf" data-k="contactDefault"></button></div></div>' +
      '<div class="card"><div class="sw"><span><span class="nm" style="color:#ff8a96">Je suis medic</span><br><span class="coord">TU REÇOIS LES ALERTES MEDIC À MOINS D\'1 KM, MÊME HORS DE TES GROUPES</span></span><button type="button" class="tg" role="switch" aria-checked="' + PROF.medic + '" data-act="pf" data-k="medic"></button></div></div>' +
      '<div class="card"><p class="lbl mut" style="margin:0 0 6px">Notifications</p>' + (iosNeedsHomeScreen() ? '<p style="margin:0;font-size:14px">Sur iPhone, Apple n\'autorise les notifications qu\'une fois ESSAIM ajouté à l\'écran d\'accueil : dans Safari, bouton Partager → « Sur l\'écran d\'accueil », puis ouvre ESSAIM depuis l\'icône et reviens ici.</p>' : notifState() === "unsupported" ? '<p class="mut" style="margin:0;font-size:14px">Ce navigateur ne gère pas les notifications. Essaie Chrome, Firefox, ou installe l\'appli Android.</p>' : notifState() === "denied" ? '<p class="mut" style="margin:0;font-size:14px">Les notifications sont bloquées pour ESSAIM. Autorise-les dans les réglages du navigateur (cadenas à gauche de l\'adresse).</p>' : notifState() === "default" ? '<p style="margin:0 0 10px;font-size:14px">Messages, signalements, MEDIC, binôme qui s\'éloigne : sois prévenu quand ESSAIM n\'est pas à l\'écran.</p><button type="button" class="btn p sm" data-act="notif-ask">Activer les notifications</button>' : '<div class="sw"><span>Me prévenir quand ESSAIM n\'est pas à l\'écran<br><span class="coord">MESSAGES, SIGNALEMENTS, MEDIC, BINÔME, TRAJET, ZONES</span></span><button type="button" class="tg" role="switch" aria-checked="' + !PROF.notifOff + '" data-act="notif-tog"></button></div>') + '<p class="coord" style="margin:8px 0 0">' + (isNative ? "L\'APPLI TE PRÉVIENT MÊME TÉLÉPHONE EN POCHE." : "APPLI FERMÉE : UNE NOTIFICATION GÉNÉRIQUE (« NOUVELLE ACTIVITÉ ») PASSE PAR APPLE OU GOOGLE, CHIFFRÉE, SANS AUCUN CONTENU. ") + '</p></div>' +
      '<div class="card"><p class="lbl mut" style="margin:0 0 6px">Sécurité</p>' +
        '<div class="sw"><span>Rester connecté sur ce téléphone<br><span class="coord">' + (S.kept ? "ACTIF · LE CODE N'EST PAS DEMANDÉ À L'OUVERTURE" : "INACTIF · LE CODE EST DEMANDÉ À CHAQUE OUVERTURE") + '</span></span><button type="button" class="tg" role="switch" aria-checked="' + !!S.kept + '" data-act="keep-tog"></button></div>' +
        '<div class="field" style="margin-top:10px"><label for="pf-panic">Code de panique ' + (SESSION.hasPanic() ? "· DÉFINI" : "· AUCUN") + '</label><p class="mut" style="margin:0 0 6px;font-size:13px">Tapé à la place de ton code, il efface ton compte et tes groupes de ce téléphone, sans rien afficher de spécial. Choisis-en un différent de ton code.</p><div class="row" style="flex-wrap:nowrap"><input class="inp pin" id="pf-panic" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off"><button type="button" class="btn g sm" data-act="panic-save">' + (SESSION.hasPanic() ? "Changer" : "Définir") + '</button>' + (SESSION.hasPanic() ? '<button type="button" class="btn g sm" data-act="panic-del">Retirer</button>' : "") + '</div></div>' +
        '<button type="button" class="btn w" id="panic-now" style="margin-top:6px"><i></i>Tout effacer maintenant (appui long)</button><p class="coord" style="margin:6px 0 0">EFFACE TON COMPTE, TES GROUPES ET TA CARTE DE CE TÉLÉPHONE. SANS RETOUR POSSIBLE.</p></div>' +
      '<div class="card"><p class="lbl mut" style="margin:0 0 6px">Compte</p><p style="margin:0 0 12px;font-size:14px">Pas d\'email, pas de numéro. Ton identité est une clé gardée sur ce téléphone, dans un coffre chiffré par ton code à 4 chiffres. Le pseudo ci-dessus sert aussi à te reconnecter.</p><div class="row"><button type="button" class="btn g sm" data-act="lock">Verrouiller</button><button type="button" class="btn g sm" data-act="pin-new">Changer mon code</button><button type="button" class="btn w sm" data-act="pf-reset">Effacer mon compte de ce téléphone</button></div>' + (S.pinForm ? '<div class="field" style="margin-top:12px"><label for="pf-pin">Nouveau code à 4 chiffres</label><div class="row" style="flex-wrap:nowrap"><input class="inp pin" id="pf-pin" type="password" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off"><button type="button" class="btn p sm" data-act="pin-save">Valider</button></div></div>' : "") + '</div>' +
      '<button class="btn p">Enregistrer</button></form>' + userCard() +
      '<div class="card" style="margin-top:20px"><p class="lbl mut" style="margin:0 0 6px">Propriété intellectuelle</p><p style="margin:0;font-size:14px">ESSAIM est un projet bénévole. ESSAIM est et sera toujours gratuit. Aucune donnée personnelle n\'est stockée sur nos serveurs : le relais transmet des messages chiffrés qu\'il ne peut pas lire. Seules exceptions : la liste des admins et celle des comptes organisateurs facultatifs (pseudo et clé publique, jamais de mot de passe ni de code). Les événements publics sont lisibles par tous et effacés à leur fin. Nous soutenons pleinement la liberté d\'expression et la communication libre. Nous sommes contre la censure et contre la collecte de données. <a href="/privacy/" target="_blank" rel="noopener" style="color:#ff74b9">Lire toute notre politique de confidentialité</a>.</p></div>';
  }
  el.innerHTML = h + "</div>"; timers(); bindPanic();
}
function openScr(k) { S.scr = k; renderScr(); document.getElementById("scr").scrollTop = 0; }
function saveG() { SESSION.save(); }
function switchG(id) {
  const g = id ? S.groups.find(x => x.gid === id) : null;
  S.G = g ? ensureG(g) : EMPTY;
  SESSION.data.activeGid = g ? g.gid : null; SESSION.save();
  S.edit = null; S.pick = null; S.selSig = null; S.selMem = null; S.mode = "group"; S.tab = "groupe"; document.body.classList.remove("picking"); S.nav = null; S.planEdit = null; S.walk = null; S.budFar = false; S.budStale = false; S.elev = null; S.seenFil = g ? g.seenAt || 0 : 0;
  for (const [id2, m] of MK) { m.remove(); MK.delete(id2); }
  S.scr = null; renderScr(); modeBtns(); drawRoutes(); drawMarkers(); syncPlans(); drawNav(); render();
  if (g && S.route.length > 1) map.flyTo({ center: S.route[0], zoom: 15.4, duration: 1200 });
}
/* Après la disparition d'un groupe : ouvre le suivant, ou l'état vide. */
function afterGone(g) { if (S.G === g || S.G.gid === g.gid) switchG(S.groups[0] ? S.groups[0].gid : null); else if (S.scr) renderScr(); }
function updProfBtn() { /* Le profil est dans le menu (Groupes & profil). */ }
function sendMedic(at) {
  const note = [S.medForm.tags.join(", "), (document.getElementById("med-note") || {}).value || S.medForm.note || ""].filter(Boolean).join(". ").slice(0, 280);
  const id = GR.medicSend(at, note);
  if (!S.medics.find(x => x.id === id)) S.medics.push({ id, at, t: now(), mine: true, note, status: "open" });
  S.medForm = { tags: [] }; S.selMed = id; S.pick = null; document.body.classList.remove("picking");
  drawMarkers(); render(); toast("ALERTE MEDIC envoyée : visible par les medics à proximité, même hors groupe.", "#ff3448");
}
const routeLen = r => r.slice(1).reduce((s, p, i) => s + dist(r[i], p), 0);

function timers() {
  document.querySelectorAll("[data-until]").forEach(el => el.textContent = left(+el.dataset.until));
  document.querySelectorAll("[data-me]").forEach(el => el.textContent = S.share.on ? "ENCORE " + left(S.share.until) : "PARTAGE COUPÉ");
}
setInterval(timers, 1000);

/* ============ Toasts ============ */
function toast(t, col = "#ff2e93") {
  if (S.discreet) { vib(70); return; }
  const box = document.getElementById("toasts");
  if ([...box.children].some(c => c.dataset.t === t)) return;
  while (box.children.length >= 2) box.firstElementChild.remove();
  const d = document.createElement("div"); d.className = "toast cut glitch"; d.dataset.t = t;
  d.innerHTML = '<span class="sw2" style="background:' + col + '"></span><span>' + esc(t) + '</span>';
  document.getElementById("toasts").appendChild(d); setTimeout(() => d.remove(), 4200);
}

/* ============ Actions ============ */
function share(d) { if (needGroup()) return; S.sharePop = false; const t = now(); S.share = { on: true, dur: d, until: d === "end" ? S.groupEnds : Math.min(S.groupEnds, t + d * MIN) }; S.G.lastPos = null; if (!S.realPos) ACT.gps(); pushPos(); SESSION.save(); drawMarkers(); render(); toast("Position partagée " + (d === "end" ? "jusqu'à la fin de l'événement" : "pendant " + (d >= 60 ? d/60 + " h" : d + " min")) + "."); }
/* Écrit dans le fil du groupe ouvert : l'événement part chiffré à tout le groupe. */
function post(who, txt, orga, x = {}) {
  if (needGroup()) return;
  const m = { id: rid(), t: now(), txt: String(txt).slice(0, 500) };
  ["ping", "st", "img", "at", "voice"].forEach(k => { if (x[k] != null && x[k] !== false) m[k] = x[k]; });
  if (x.poll) m.poll = { q: x.poll.q, o: x.poll.o.map(o => o.t) };
  GR.emit(S.G, { k: "msg", m });
}
/* Message système : affiché seulement sur ce téléphone. */
const sys = (txt, g = S.G) => { if (!g || g.empty) return; g.feed.push({ id: "sys" + now() + Math.random().toString(36).slice(2, 6), who: "ESSAIM", sys: true, t: now(), txt, r: {} }); if (g === S.G) { if (!REC) render(); else renderQuick(); } };
const rid = () => now().toString(36) + Math.random().toString(36).slice(2, 8);
function needGroup() { if (S.G.empty) { toast("Crée ou rejoins d'abord un groupe.", "#ff7a1f"); openScr("groups"); return true; } if (S.G.pending) { toast("En attente de validation par l'orga.", "#ff7a1f"); return true; } return false; }
function fly(ll) { map.flyTo({ center: ll, zoom: Math.max(map.getZoom(), 16), duration: 900 }); }
const ACT = {
  "cancel-pick"() { S.pick = null; document.body.classList.remove("picking"); render(); },
  share(el) { share(el.dataset.d === "end" ? "end" : +el.dataset.d); },
  "share-off"() { S.sharePop = false; S.share = { on: false }; GR.shareOff(S.G); SESSION.save(); drawMarkers(); render(); toast("Partage coupé. Ta dernière position a été effacée du serveur.", "#33e1ff"); },
  gps() {
    if (isNative) return nativeGps();
    if (!navigator.geolocation) return toast("Géolocalisation indisponible ici.", "#ff7a1f");
    if (S.watch != null) return fly(S.me);
    let first = true;
    S.watch = navigator.geolocation.watchPosition(p => {
      const nw = [p.coords.longitude, p.coords.latitude];
      if (typeof p.coords.heading === "number" && !isNaN(p.coords.heading)) S.hd = p.coords.heading; else if (dist(S.me, nw) > 2) S.hd = bearing(S.me, nw);
      S.me = nw; S.realPos = true; onMoved(); drawMarkers(); if (first) { fly(S.me); render(); first = false; }
    }, () => { S.watch = null; S.realPos = false; toast("Position refusée ou indisponible. Autorise la localisation pour partager ta position.", "#ff7a1f"); render(); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 });
  },
  fly(el) { fly(el.dataset.ll.split(",").map(Number)); },
  edit() { S.edit = S.route.map(p => p.slice()); S.pick = { k: "route" }; document.body.classList.add("picking"); drawRoutes(); drawMarkers(); render(); },
  "new-route"() { S.edit = [S.me.slice()]; S.pick = { k: "route" }; document.body.classList.add("picking"); drawRoutes(); drawMarkers(); render(); },
  "undo-pt"() { if (S.edit && S.edit.length > 1) S.edit.pop(); drawRoutes(); drawMarkers(); render(); },
  "cancel-edit"() { S.editEv = false; S.edit = null; S.pick = null; document.body.classList.remove("picking"); drawRoutes(); drawMarkers(); render(); },
  publish() { if (S.edit.length < 2) return toast("Il faut au moins deux points.", "#ff7a1f");
    if (S.editEv) { if (S.EV) evSend({ t: "evset", id: S.EV.id, patch: { route: S.edit.slice(0, 500) } }); S.editEv = false; S.edit = null; S.pick = null; document.body.classList.remove("picking"); drawRoutes(); drawMarkers(); S.tab = "ev-org"; S.orgTab = "map"; S.sheet = "half"; render(); return toast("Tracé publié à tout l'événement.", "#ff2e93"); } GR.emit(S.G, { k: "route", coords: S.edit }); S.edit = null; S.pick = null; document.body.classList.remove("picking"); post(myName(), "Trajet modifié à " + hhmm(now()) + ". Suivez la nouvelle ligne magenta.", true, { ping: true }); drawRoutes(); drawMarkers(); toast("Trajet publié : tout le groupe l'a reçu."); },
  "save-draft"() { S.drafts.push({ id: "d" + now(), name: "Brouillon " + (S.drafts.length + 1), coords: S.edit, t: now() }); S.edit = null; S.pick = null; document.body.classList.remove("picking"); drawRoutes(); drawMarkers(); render(); toast("Brouillon gardé. Personne d'autre ne le voit.", "#33e1ff"); },
  "pub-draft"(el) { const d = S.drafts.find(x => x.id === el.dataset.id); if (!d) return; S.drafts = S.drafts.filter(x => x !== d); GR.emit(S.G, { k: "route", coords: d.coords }); post(myName(), "Nouveau trajet publié (" + d.name + ").", true, { ping: true }); drawRoutes(); drawMarkers(); toast("Brouillon publié au groupe."); },
  "del-draft"(el) { S.drafts = S.drafts.filter(x => x.id !== el.dataset.id); drawRoutes(); render(); },
  rally() { S.pick = { k: "rally" }; document.body.classList.add("picking"); render(); },
  "del-rally"(el) { GR.emit(S.G, { k: "rallydel", id: el.dataset.id }); drawMarkers(); render(); },
  "pick-sig"(el) { if (needGroup()) return; S.pick = { k: "sig", t: el.dataset.t }; document.body.classList.add("picking"); render(); },
  "sel-sig"(el) { S.selSig = el.dataset.id; render(); const s = S.signals.find(x => x.id === el.dataset.id); if (s) fly(s.at); },
  "close-sig"() { S.selSig = null; render(); },
  conf(el) { const s = S.signals.find(x => x.id === el.dataset.id); if (!s) return; if ((s.confs || []).includes(GR.me.signPk)) return toast("Tu l'as déjà confirmé.", "#33e1ff"); GR.emit(S.G, { k: "sigconf", id: s.id, t: now() }); toast(SIG[s.type].w + " toujours là : prolongé de 15 min."); drawMarkers(); render(); },
  gone(el) {
    GR.emit(S.G, { k: "siggone", id: el.dataset.id });
    const s = S.signals.find(x => x.id === el.dataset.id);
    if (s) toast("Vote « plus là » compté (" + (s.gones || []).length + "). Il faut 2 votes, l'auteur, l'orga ou un membre de confiance pour le retirer.", "#33e1ff");
    else { S.selSig = null; toast("Signalement retiré pour tout le groupe.", "#33e1ff"); }
    drawMarkers(); render();
  },
  "g-renew"() {
    if (!S.orga || !confirm("Renouveler la clé du groupe ? Les membres connus reçoivent la nouvelle clé ; tout appareil qui écoutait sans s'être présenté est coupé, et l'ancien lien d'invitation ne marche plus.")) return;
    GR.rekey(S.G, "", false, "", S.members.map(x => ({ pk: x.id, boxPk: x.boxPk })));
    toast("Clé renouvelée et envoyée aux membres connus. Partage le nouveau lien si besoin.", "#33e1ff");
  },
  trust(el) { const on = !(S.G.trusted || []).includes(el.dataset.id); GR.emit(S.G, { k: "trust", pk: el.dataset.id, on }); toast(on ? "Membre marqué de confiance : son « plus là » compte tout de suite." : "Membre plus marqué de confiance.", "#33e1ff"); render(); },
  reac(el) { const m = S.feed.find(x => x.id === el.dataset.id); if (!m || m.sys) return; GR.emit(S.G, { k: "react", id: m.id, r: el.dataset.r, on: !S.myReac[m.id + el.dataset.r] }); render(); },
  acf(el) { S.acFilter = el.dataset.f; drawAc(); render(); },
  "sel-ac"(el) { S.selAc = el.dataset.h; const a = S.ac.get(S.selAc); if (a) map.flyTo({ center: [a.lon, a.lat], zoom: Math.min(map.getZoom(), 11), duration: 900 }); render(); },
  "close-ac"() { S.selAc = null; render(); },
  "pin-ac"(el) { const h = el.dataset.h; if (S.pinned.includes(h)) { S.pinned = S.pinned.filter(x => x !== h); delete S.trails[h]; } else { S.pinned.unshift(h); toast("Appareil suivi : il reste affiché même hors de la zone.", "#ff2e93"); } store.set("pinned", S.pinned); drawAc(); render(); },
  follow() { S.follow = !S.follow; render(); },
  layer(el) { S.layers[el.dataset.k] = !S.layers[el.dataset.k]; store.set("layers", S.layers); drawRoutes(); drawMarkers(); render(); },
  "sel-perso"(el) { S.selPerso = el.dataset.id; const p = S.perso.find(x => x.id === el.dataset.id); if (p) fly(p.at); render(); },
  "close-perso"() { S.selPerso = null; render(); },
  "p-show"(el) { const p = S.perso.find(x => x.id === el.dataset.id); p.show = !p.show; savePerso(); },
  "p-del"(el) { S.perso = S.perso.filter(x => x.id !== el.dataset.id); S.selPerso = null; savePerso(); },
  copy(el) { const v = el.dataset.v; (navigator.clipboard ? navigator.clipboard.writeText(v) : Promise.reject()).then(() => toast("Copié.", "#33e1ff"), () => toast(v, "#33e1ff")); },
  "share-link"(el) { navigator.share({ title: "ESSAIM", text: "Rejoins le groupe sur ESSAIM", url: el.dataset.v }).catch(() => {}); },
  "add-kind"(el) { S.addKind = el.dataset.k; render(); },
  "sel-mem"(el) { S.selMem = el.dataset.id; render(); document.getElementById("body").scrollTop = 0; },
  "close-mem"() { S.selMem = null; render(); },
  mute(el) { const m = S.members.find(x => x.id === el.dataset.id); if (!m) return; GR.emit(S.G, { k: "mute", pk: m.id, on: !m.muted }); render(); },
  kick(el) { kickMember(el.dataset.id, false); },
  ban(el) { kickMember(el.dataset.id, true); },
  unban(el) { GR.emit(S.G, { k: "unban", pk: el.dataset.pk }); render(); },
  acc(el) { const q = S.reqs.find(x => x.pk === el.dataset.pk); if (!q) return; GR.admit(S.G, q.pk, q.boxPk); S.reqs = S.reqs.filter(x => x !== q); SESSION.save(); render(); toast(q.name + " accepté : la clé du groupe lui est envoyée.", "#33e1ff"); },
  ref(el) { const q = S.reqs.find(x => x.pk === el.dataset.pk); if (!q) return; GR.deny(S.G, q.pk); S.reqs = S.reqs.filter(x => x !== q); SESSION.save(); render(); },
  "my-contact"() { S.myContact = !S.myContact; hello(S.G); render(); toast(S.myContact ? "Tes coordonnées sont visibles par ce groupe." : "Tes coordonnées sont cachées à ce groupe.", "#33e1ff"); },
  invite() { S.invG = S.gid; openScr("invite"); },
  groups() { openScr("groups"); },
  profile() { openScr("profile"); },
  "close-scr"() { S.scr = null; renderScr(); },
  "new-group"() { S.cf = { name: "", kind: "manif", when: "now", time: "14:00", dur: 6, approve: false, membersSignal: true, contact: PROF.contactDefault && !!PROF.contact.trim() }; openScr("create"); },
  cf(el) { const f = S.cf, k = el.dataset.k; const n = document.getElementById("cf-name"); if (n) f.name = n.value; const tm = document.getElementById("cf-time"); if (tm) f.time = tm.value; if (["approve","membersSignal","contact"].includes(k)) f[k] = !f[k]; else f[k] = k === "dur" ? +el.dataset.v : el.dataset.v; renderScr(); },
  "open-g"(el) { switchG(el.dataset.id); },
  "invite-g"(el) { S.invG = el.dataset.id; openScr("invite"); },
  regen(el) {
    const g = S.groups.find(x => x.gid === el.dataset.id); if (!g || !GR.isOrga(g)) return;
    if (g.waitKey) GR.newWaitKey(g); else GR.rekey(g, "", false, "", g.members.map(m => ({ pk: m.id, boxPk: m.boxPk })));
    renderScr(); toast("Nouveau lien : l'ancien ne fonctionne plus.", "#33e1ff");
  },
  "del-g"(el) {
    const g = S.groups.find(x => x.gid === el.dataset.id); if (!g) return;
    if (!g.pending && g.orgaPk === GR.me.signPk) { if (!confirm("Terminer « " + g.gname + " » pour tout le monde ? Le groupe sera effacé de tous les téléphones et du serveur.")) return; GR.end(g); toast("Groupe terminé et effacé pour tout le monde.", "#33e1ff"); }
    else { if (!g.pending && !confirm("Quitter « " + g.gname + " » ? Il sera effacé de ce téléphone.")) return; GR.leave(g); toast(g.pending ? "Demande annulée." : "Tu as quitté le groupe.", "#33e1ff"); }
    afterGone(g); if (S.scr === "groups") renderScr();
  },
  pf(el) { const k = el.dataset.k; PROF[k] = !PROF[k]; const a = document.getElementById("pf-name"), b = document.getElementById("pf-contact"); if (a) PROF.name = a.value; if (b) PROF.contact = b.value; renderScr(); },
  "pf-reset"() { if (!confirm("Effacer ton compte, tes groupes et ta carte perso de ce téléphone ? Impossible de revenir en arrière.")) return; panicWipe(); },
  lock() { forgetSession().then(() => SESSION.saveNow()).then(() => location.replace("/")); },
  "notif-ask"() { if (iosNeedsHomeScreen()) return toast("Sur iPhone : Partager → « Sur l'écran d'accueil », puis ouvre ESSAIM depuis l'icône pour activer les notifications.", "#33e1ff"); askNotif().then(st => { if (st === "granted") { S.pushSig = null; registerPush(); } renderScr(); render(); toast(st === "granted" ? "Notifications activées." : "Notifications refusées. Tu peux les autoriser dans les réglages du navigateur.", st === "granted" ? "#33e1ff" : "#ff7a1f"); }); },
  "notif-tog"() {
    PROF.notifOff = !PROF.notifOff; SESSION.save(); renderScr(); S.pushSig = null;
    // Coupé : on dit au serveur de ne plus rien envoyer à ce navigateur.
    if (PROF.notifOff && S.vapid && !isNative) pushSubscription(S.vapid).then(sub => { if (sub) GR.net.frame({ t: "pushsub", sub, rooms: [], cells: [] }); });
    else registerPush();
  },
  "keep-tog"() { (S.kept ? forgetSession() : import("./remember").then(m => m.remember(SESSION.k, SESSION.vaultKey()))).then(() => { S.kept = !S.kept; renderScr(); toast(S.kept ? "Tu resteras connecté sur ce téléphone." : "Ton code sera demandé à chaque ouverture.", "#33e1ff"); }); },
  "panic-save"() { const v = (document.getElementById("pf-panic") || {}).value || ""; if (!/^\d{4}$/.test(v)) return toast("Le code de panique fait 4 chiffres.", "#ff7a1f"); SESSION.setPanic(v).then(() => { renderScr(); toast("Code de panique enregistré.", "#33e1ff"); }, () => toast("Choisis un code de panique différent de ton code d'accès.", "#ff7a1f")); },
  "panic-del"() { SESSION.setPanic(null).then(() => { renderScr(); toast("Code de panique retiré.", "#33e1ff"); }); },
  "pin-new"() { S.pinForm = !S.pinForm; renderScr(); },
  "pin-save"() { const v = (document.getElementById("pf-pin") || {}).value || ""; if (!/^\d{4}$/.test(v)) return toast("Le code fait 4 chiffres.", "#ff7a1f"); SESSION.changePin(v).then(() => { S.pinForm = false; renderScr(); toast("Code changé.", "#33e1ff"); }); },
  "ping-tog"() { S.pingNext = !S.pingNext; render(); },
  pin(el) { const m = S.feed.find(x => x.id === el.dataset.id); if (!m) return; GR.emit(S.G, { k: "pin", id: m.id, on: !m.pin }); render(); if (m.pin) toast("Message épinglé en haut du fil.", "#ff2e93"); },
  "go-medic"() { setTab("medic"); },
  "med-tag"(el) { const t = el.dataset.t, n = document.getElementById("med-note"); if (n) S.medForm.note = n.value; const i = S.medForm.tags.indexOf(t); if (i < 0) S.medForm.tags.push(t); else S.medForm.tags.splice(i, 1); render(); },
  "med-here"() { sendMedic(S.me.slice()); fly(S.me); },
  "med-pick"() { const n = document.getElementById("med-note"); if (n) S.medForm.note = n.value; S.pick = { k: "medic" }; document.body.classList.add("picking"); render(); },
  "sel-med"(el) { S.selMed = el.dataset.id; const m = S.medics.find(x => x.id === el.dataset.id); if (m) fly(m.at); render(); },
  "close-med"() { S.selMed = null; render(); },
  "med-go"(el) { const m = S.medics.find(x => x.id === el.dataset.id); if (!m) return; S.myResp[m.id] = true; m.status = "enroute"; m.resp = { name: "Toi", me: true }; GR.medicUpdate(m.id, "enroute"); drawMarkers(); render(); toast("Tu es indiqué comme medic en route.", "#ff3448"); },
  "med-onsite"(el) { const m = S.medics.find(x => x.id === el.dataset.id); if (!m) return; m.status = "onsite"; GR.medicUpdate(m.id, "onsite"); drawMarkers(); render(); },
  "med-ok"(el) { const m = S.medics.find(x => x.id === el.dataset.id); if (!m) return; m.status = "ok"; m.okT = now(); GR.medicUpdate(m.id, "ok"); drawMarkers(); render(); },
  "med-cancel"(el) { GR.medicCancel(el.dataset.id); S.medics = S.medics.filter(x => x.id !== el.dataset.id); S.selMed = null; drawMarkers(); render(); toast("Alerte medic annulée.", "#33e1ff"); }
};
function savePerso() { store.set("perso", S.perso); drawMarkers(); render(); }
document.addEventListener("click", e => {
  const t = e.target.closest("[data-tab]"); if (t) { const v = t.dataset.tab; if (S.tab === v && S.sheet !== "peek") setSheet("peek"); else { S.tab = v; if (S.sheet === "peek") S.sheet = "half"; render(); } return; }
  const a = e.target.closest("[data-act]"); if (a && ACT[a.dataset.act]) { e.stopPropagation(); ACT[a.dataset.act](a); }
  if (e.target.id === "a-sh") e.target.setAttribute("aria-checked", e.target.getAttribute("aria-checked") !== "true");
});
document.addEventListener("submit", e => {
  e.preventDefault();
  if (e.target.id === "feed-f") { const i = document.getElementById("feed-in"); const v = i.value.trim(); if (!v) return; i.value = ""; const pg = S.orga && S.pingNext; S.pingNext = false; post(myName(), v, S.orga, { ping: pg }); if (pg) toast("PING envoyé : tout le groupe a été notifié.", "#ff2e93"); render(); }
  if (e.target.id === "create-f") {
    const f = S.cf; f.name = document.getElementById("cf-name").value.trim(); const tm = document.getElementById("cf-time"); if (tm) f.time = tm.value;
    let start = now(); if (f.when === "at") { const [hh, mm] = (f.time || "14:00").split(":").map(Number); const d = new Date(); d.setHours(hh, mm, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); start = +d; }
    const g = GR.create(Object.assign(groupDefaults(), { gname: f.name || "Nouveau groupe", gkind: f.kind, gStart: start, groupEnds: start + f.dur * 60 * MIN,
      feed: [{ id: "sys" + now(), who: "ESSAIM", sys: true, t: now(), txt: "Groupe créé. Montre le QR ou partage le lien pour inviter. Tout sera effacé à la fin.", r: {} }],
      myContact: f.contact, opts: { approve: f.approve, membersSignal: f.membersSignal }, approve: f.approve }));
    hello(g); GR.emit(g, { k: "state", s: snapState(g) });
    S.invG = g.gid; switchG(g.gid); openScr("invite"); toast("Groupe « " + g.gname + " » créé.", "#ff2e93");
  }
  if (e.target.id === "join-f") { const inv = Groups.parseInvite(document.getElementById("join-in").value.trim()); if (!inv) return toast("Lien d'invitation illisible. Copie-le en entier, avec la partie après #.", "#ff7a1f"); joinInvite(inv); }
  if (e.target.id === "prof-f") { const nm = document.getElementById("pf-name").value.trim(); if (!nm) return toast("Garde un pseudo : il sert à te reconnecter.", "#ff7a1f"); PROF.name = nm; PROF.contact = document.getElementById("pf-contact").value.trim(); SESSION.save(); for (const g of S.groups) if (!g.pending) hello(g); updProfBtn(); S.scr = null; renderScr(); render(); toast("Profil enregistré." + (PROF.medic ? " Mode medic actif : tu reçois les alertes à moins d'1 km." : ""), PROF.medic ? "#ff3448" : "#33e1ff"); }
  if (e.target.id === "add-f") { const k = S.addKind || "wifi"; const name = document.getElementById("a-name").value.trim(); const x = document.getElementById("a-x"); const d = { kind: k, name, shared: false }; if (k === "wifi") d.code = x.value.trim(); if (k === "cam") d.link = x.value.trim(); if (k === "pin") d.note = x.value.trim(); S.pick = { k: "perso", d }; document.body.classList.add("picking"); render(); }
});
let notesT = 0;
document.addEventListener("input", e => { if (e.target.id === "notes") { const g = S.G, v = e.target.value; clearTimeout(notesT); notesT = setTimeout(() => { if (!g.empty && GR.isOrga(g)) GR.emit(g, { k: "notes", txt: v.slice(0, 2000) }); }, 1200); } });

map.on("click", e => {
  const ll = [e.lngLat.lng, e.lngLat.lat], P = S.pick;
  if (!P) return;
  if (P.k === "medic") return sendMedic(ll);
  if (P.k === "sig") { const id = rid(); GR.emit(S.G, { k: "sig", id, type: P.t, at: ll, t: now() }); S.pick = null; S.selSig = id; document.body.classList.remove("picking"); drawMarkers(); render(); toast(SIG[P.t].w + " signalé au groupe.", SIG[P.t].c); }
  else if (P.k === "rally") { const n = "Ralliement " + (S.rallies.length + 1); GR.emit(S.G, { k: "rally", id: rid(), name: n, at: ll }); S.pick = null; document.body.classList.remove("picking"); post(myName(), n + " posé. Rejoignez-le si vous êtes séparés.", true, { ping: true }); drawMarkers(); toast(n + " envoyé au groupe."); }
  else if (P.k === "route") { S.edit.push(ll); drawRoutes(); drawMarkers(); render(); }
  else if (P.k === "perso") { S.perso.push(Object.assign({ id: "p" + now(), at: ll, show: true }, P.d)); S.pick = null; document.body.classList.remove("picking"); S.layers[P.d.kind] = true; S.tab = "couches"; savePerso(); toast("Ajouté à ta carte.", "#33e1ff"); }
});

/* Tout effacer : appui long */
function bindWipe() {
  const b = document.getElementById("wipe"); if (!b) return; const bar = b.querySelector("i"); let t0 = 0, raf = 0;
  const step = () => { const p = Math.min(1, (now() - t0) / 1200); bar.style.transform = "scaleX(" + p + ")"; if (p >= 1) return wipe(); raf = requestAnimationFrame(step); };
  const start = e => { e.preventDefault(); t0 = now(); raf = requestAnimationFrame(step); };
  const stop = () => { cancelAnimationFrame(raf); bar.style.transform = "scaleX(0)"; if (now() - t0 < 1200) toast("Maintiens le bouton appuyé pour tout effacer.", "#ff7a1f"); };
  b.addEventListener("pointerdown", start); b.addEventListener("pointerup", stop); b.addEventListener("pointerleave", () => { cancelAnimationFrame(raf); bar.style.transform = "scaleX(0)"; });
  b.addEventListener("keydown", e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); if (!t0 || now() - t0 > 1500) { t0 = now(); raf = requestAnimationFrame(step); } } });
  b.addEventListener("keyup", e => { if (e.key === "Enter" || e.key === " ") stop(); });
}
function wipe() {
  const g = S.G; if (g.empty) return;
  GR.forget(g); S.edit = null; S.nav = null; S.walk = null; S.checkin = null;
  showWiped("Positions, messages, trajets et signalements ont été supprimés de ce téléphone.<br>Le serveur n'en avait jamais gardé de copie lisible.");
  afterGone(g); sync3d();
}
/* Tout effacer de ce téléphone : compte, groupes, carte perso, session gardée. */
function panicWipe() {
  for (const g of [...S.groups]) { try { GR.leave(g); } catch (e) {} }
  forgetSession().then(() => SESSION.destroy()).then(() => location.replace("/"), () => location.replace("/"));
}
function bindPanic() {
  const b = document.getElementById("panic-now"); if (!b || b.dataset.bound) return; b.dataset.bound = "1";
  const bar = b.querySelector("i"); let t0 = 0, raf = 0;
  const step = () => { const p = Math.min(1, (now() - t0) / 1500); bar.style.transform = "scaleX(" + p + ")"; if (p >= 1) return panicWipe(); raf = requestAnimationFrame(step); };
  b.addEventListener("pointerdown", e => { e.preventDefault(); t0 = now(); raf = requestAnimationFrame(step); });
  const stop = () => { cancelAnimationFrame(raf); bar.style.transform = "scaleX(0)"; };
  b.addEventListener("pointerup", stop); b.addEventListener("pointerleave", stop);
}
isRemembered(SESSION.k).then(v => { S.kept = v; });
function showWiped(html) { document.getElementById("wiped-t").innerHTML = html; const w = document.getElementById("wiped"); w.style.display = "grid"; w.firstElementChild.classList.add("glitch"); }
document.getElementById("reload").addEventListener("click", () => { document.getElementById("wiped").style.display = "none"; render(); });

/* ============ Contrôles ============ */
function segSet() {}
function applyBase() {
  const sat = S.base === "sat"; const V = (l, v) => { try { map.setLayoutProperty(l, "visibility", v ? "visible" : "none"); } catch (e) {} };
  V("sat", sat); ["wood","park","water","waterway","rd-minor","rd-mid","bld-edge"].forEach(l => V(l, !sat));
  applyAmb();
}
function applyView() {
  const v = S.view;
  try { map.setTerrain(v === "relief" ? { source: "dem", exaggeration: 1.4 } : null); } catch (e) {}
  if (v === "2d") map.easeTo({ pitch: 0, bearing: 0, duration: 800 }); else map.easeTo({ pitch: v === "relief" ? 68 : 58, duration: 800 });
  try { map.setPaintProperty("bld", "fill-extrusion-height", v === "2d" ? 0 : ["coalesce", ["get","render_height"], 8]); } catch (e) {}
  updTop();
}
function updTop() {
  const n = document.getElementById("gp-n"); if (!n) return;
  n.textContent = S.mode === "group" ? S.gname : "Ma carte";
  const live = S.members.filter(m => !m.paused && !m.stale).length + (S.share.on ? 1 : 0);
  document.getElementById("gp-s").textContent = S.mode === "group" ? live + " EN DIRECT" : S.perso.length + " ÉLÉMENTS";
  /* Pastille du menu : ce qui attend d'être lu ou traité. */
  const c = menuCounts(), tot = c.fil + c.groupe + c.secu, b = document.getElementById("menu-n");
  if (b) { b.hidden = !tot; b.textContent = tot > 9 ? "9+" : String(tot); }
  const mn = document.getElementById("fab-msg-n");
  if (mn) { const u = inboxUnread(); mn.hidden = !u; mn.textContent = u > 9 ? "9+" : String(u); }
  const en = document.getElementById("fab-ev-n"), fe = document.getElementById("fab-ev");
  if (en) { const live = S.evs.filter(e => !e.draft && evClose(e) && e.start <= now() && e.ends > now()).length; en.hidden = !live || !!S.EV; en.textContent = String(live); fe.classList.toggle("live", !!S.EV); fe.setAttribute("aria-label", S.EV ? "Mon événement" : "Événements"); }
}
function modeBtns() { updTop(); }
addEventListener("keydown", e => { if (e.key !== "Escape") return; if (document.getElementById("ovl").classList.contains("on")) closeOvl(); else if (document.getElementById("cmp").classList.contains("on")) closeCmp(); else if (S.scr) { S.scr = null; renderScr(); } else if (S.pick) ACT["cancel-pick"](); else if (S.sheet !== "peek") setSheet("peek"); else if (S.full) ACT.full(); });
/* ============ v3 : outils ============ */
const ROLES = { membre: "Membre", coorga: "Co-orga", eclaireur: "Éclaireur", medic: "Medic", referent: "Référent" };
const STW = { ok: "VA BIEN", lost: "A PERDU LE GROUPE", home: "RENTRE", help: "BESOIN D'AIDE" };
const AVOID = { gaz: 130, nasse: 100, stop: 50, police: 60, accident: 35 };
const WALK = 1.35;
const I3 = {
  compass: '<circle cx="12" cy="12" r="9"/><path d="M15.5 8.5l-2 5-5 2 2-5z"/>',
  route: '<circle cx="6" cy="18" r="2"/><circle cx="18" cy="6" r="2"/><path d="M8 18h6a3 3 0 0 0 0-6h-4a3 3 0 0 1 0-6h6"/>',
  pair: '<circle cx="8" cy="8" r="3"/><circle cx="16" cy="16" r="3"/><path d="M10.5 10.5l3 3"/>',
  regroup: '<path d="M4 4l5 5M20 4l-5 5M4 20l5-5M20 20l-5-5"/><circle cx="12" cy="12" r="2"/>',
  zone: '<path d="M4 6l7-3 9 4-2 11-10 3-5-7z" stroke-dasharray="3 2"/>',
  check: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M9 2h6"/>',
  home: '<path d="M3 11l9-7 9 7v9H3z"/><path d="M10 20v-6h4v6"/>',
  poi: '<path d="M12 22s7-7 7-12a7 7 0 0 0-14 0c0 5 7 12 7 12z"/><path d="M9 10h6M12 7v6"/>',
  plan: '<path d="M3 6l6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15M15 6v15"/>',
  prog: '<path d="M4 5h16v15H4zM4 10h16M9 3v4M15 3v4"/>',
  mount: '<path d="M2 20l7-12 4 6 3-4 6 10z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><path d="M4 20L20 4"/>',
  batt: '<path d="M3 8h16v8H3zM21 11v2"/><path d="M6 11h5"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c0-4 4-6 8-6s8 2 8 6"/>',
  mic: '<path d="M9 3h6v10H9z"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
  poll: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>',
  layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
  cross: '<circle cx="12" cy="12" r="8"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>',
  expand: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'
};
const ARROW = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2l7 18-7-4-7 4z" fill="currentColor" stroke="none"/></svg>';
const s3 = (k, st) => '<svg viewBox="0 0 24 24" aria-hidden="true"' + (st ? ' style="' + st + '"' : "") + '>' + (I3[k] || IC[k]) + '</svg>';
const fmtD = m => m >= 1000 ? (m / 1000).toFixed(1).replace(".", ",") + " km" : Math.max(10, Math.round(m / 10) * 10) + " m";
const fmtT = s => { const m = Math.max(1, Math.round(s / 60)); return m >= 60 ? Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") : m + " min"; };
function vib(p) { try { if (navigator.vibrate && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) navigator.vibrate(p); } catch (e) {} }
function circle(c, r, n = 16) { const out = []; for (let i = 0; i <= n; i++) { const a = i / n * 2 * Math.PI; out.push([c[0] + Math.cos(a) * r / (111320 * Math.cos(c[1] * Math.PI / 180)), c[1] + Math.sin(a) * r / 110540]); } return out; }
function decode6(str) { let i = 0, lat = 0, lon = 0; const out = []; while (i < str.length) { for (let k = 0; k < 2; k++) { let b, sh = 0, res = 0; do { b = str.charCodeAt(i++) - 63; res |= (b & 31) << sh; sh += 5; } while (b >= 32); const d = res & 1 ? ~(res >> 1) : res >> 1; if (k === 0) lat += d; else lon += d; } out.push([lon / 1e6, lat / 1e6]); } return out; }
function inPoly(p, poly) { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) c = !c; } return c; }
function lineLen(c) { let s = 0; for (let i = 1; i < c.length; i++) s += dist(c[i - 1], c[i]); return s; }
function atDist(c, d) { for (let i = 1; i < c.length; i++) { const s = dist(c[i - 1], c[i]); if (d <= s) { const f = s ? d / s : 0; return [c[i - 1][0] + (c[i][0] - c[i - 1][0]) * f, c[i - 1][1] + (c[i][1] - c[i - 1][1]) * f]; } d -= s; } return c[c.length - 1]; }
function saveProf() { SESSION.save(); }
const closeOvl = () => { const o = document.getElementById("ovl"); o.className = ""; o.innerHTML = ""; };

/* ---------- Itinéraires piétons : Valhalla (évite les zones) → OSRM → vol d'oiseau ---------- */
let rtChain = Promise.resolve(), rtLast = 0;
function routeReq(a, b, avoid) {
  const p = rtChain.then(async () => { const w = 1100 - (now() - rtLast); if (w > 0) await new Promise(r => setTimeout(r, w)); rtLast = now(); return routeDo(a, b, avoid); });
  rtChain = p.catch(() => {}); return p;
}
const OSRM_T = { turn: "Tourne", "new name": "Continue", depart: "Pars", arrive: "Tu arrives", merge: "Rejoins la voie", fork: "Prends", "end of road": "Au bout, tourne", continue: "Continue", roundabout: "Au rond-point, prends", rotary: "Au rond-point, prends" };
const OSRM_M = { left: "à gauche", right: "à droite", "slight left": "légèrement à gauche", "slight right": "légèrement à droite", "sharp left": "franchement à gauche", "sharp right": "franchement à droite", straight: "tout droit", uturn: "demi-tour" };
async function routeDo(a, b, avoid) {
  const polys = avoid ? S.signals.filter(s => AVOID[s.type] && dist(s.at, b) > AVOID[s.type] && dist(s.at, a) > AVOID[s.type]).map(s => circle(s.at, AVOID[s.type])) : [];
  try {
    const q = { locations: [{ lat: a[1], lon: a[0] }, { lat: b[1], lon: b[0] }], costing: "pedestrian", directions_options: { language: "fr-FR", units: "kilometers" }, exclude_polygons: polys };
    const j = await getJ("https://valhalla1.openstreetmap.de/route?json=" + encodeURIComponent(JSON.stringify(q)));
    const leg = j.trip.legs[0];
    return { coords: decode6(leg.shape), dist: j.trip.summary.length * 1000, time: j.trip.summary.time, steps: (leg.maneuvers || []).map(m => ({ txt: m.instruction, d: m.length * 1000 })), src: "Valhalla · OpenStreetMap", avoided: polys.length };
  } catch (e) {}
  try {
    const j = await getJ("https://routing.openstreetmap.de/routed-foot/route/v1/driving/" + a[0] + "," + a[1] + ";" + b[0] + "," + b[1] + "?overview=full&geometries=geojson&steps=true");
    const r = j.routes[0];
    return { coords: r.geometry.coordinates, dist: r.distance, time: r.duration, steps: r.legs[0].steps.map(s => ({ txt: ((OSRM_T[s.maneuver.type] || "Continue") + " " + (OSRM_M[s.maneuver.modifier] || "") + (s.name ? " sur " + s.name : "")).replace(/\s+/g, " ").trim(), d: s.distance })), src: "OSRM · OpenStreetMap (sans évitement)", avoided: 0 };
  } catch (e) {}
  const d = dist(a, b);
  return { coords: [a, b], dist: d * 1.3, time: d * 1.3 / WALK, steps: [{ txt: "Direction " + CARD(bearing(a, b)) + ", " + fmtD(d) + " à vol d'oiseau", d }], src: "Estimation à vol d'oiseau (routage injoignable)", avoided: 0, fallback: true };
}
function tgtResolve(t) {
  if (!t) return null;
  if (t.k === "member") { const m = S.members.find(x => x.id === t.id); return m ? { name: m.name, at: memberPos(m), person: !m.stale && !m.paused } : null; }
  if (t.k === "rally") { const r = S.rallies.find(x => x.id === t.id); return r ? { name: r.name, at: r.at } : null; }
  if (t.k === "medic") { const r = S.medics.find(x => x.id === t.id); return r ? { name: "Alerte medic", at: r.at } : null; }
  if (t.k === "poi") { const p = t.poi || S.poi.find(x => x.id === t.id); return p ? { name: p.name, at: p.at } : null; }
  if (t.k === "point") return { name: t.name || "Point choisi", at: t.at };
  return null;
}
async function startNav(t, quiet) {
  const r = tgtResolve(t); if (!r) return toast("Cible introuvable.", "#ff7a1f");
  const N = S.nav = { t, name: r.name, res: null, busy: true, from: S.me.slice(), to: r.at.slice(), ts: now() };
  renderBanner();
  const res = await routeReq(S.me.slice(), r.at.slice(), S.avoid);
  if (S.nav !== N) return;
  N.res = res; N.busy = false; N.ts = now();
  if (S.walk && t.k === "point" && !S.walk.path) S.walk.path = res.coords;
  drawNav(); renderBanner(); if (S.tab === "route" || S.tab === "ramene") render();
  if (res.fallback && !quiet) toast("Itinéraire injoignable : estimation à vol d'oiseau.", "#ff7a1f");
  if (!quiet) { const b = new maplibregl.LngLatBounds(); res.coords.forEach(c => b.extend(c)); try { map.fitBounds(b, { padding: { top: 150, bottom: 60, left: 50, right: 70 }, maxZoom: 17, duration: 900 }); } catch (e) {} }
}
function stopNav() { S.nav = null; drawNav(); renderBanner(); }
function drawNav() {
  const f = [], mt = [];
  if (S.nav && S.nav.res) { f.push(lineF(S.nav.res.coords)); const r = tgtResolve(S.nav.t); if (r && r.person && S.nav.res.coords.length > 1) mt.push({ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: atDist(S.nav.res.coords, lineLen(S.nav.res.coords) / 2) } }); }
  setData("nav", { type: "FeatureCollection", features: f });
  setData("meet", { type: "FeatureCollection", features: mt });
}
function navTick() {
  const N = S.nav; if (!N) return;
  const r = tgtResolve(N.t); if (!r) { toast(N.name + " n'est plus disponible : itinéraire arrêté.", "#ff7a1f"); return stopNav(); }
  if (dist(S.me, r.at) < 20 && !S.walk) { toast("Tu as rejoint " + N.name + ".", "#33e1ff"); vib([60, 40, 60]); return stopNav(); }
  if (!N.busy && (dist(N.from, S.me) > 25 || dist(N.to, r.at) > 25 || now() - N.ts > 60000)) {
    N.busy = true; N.from = S.me.slice(); N.to = r.at.slice();
    routeReq(S.me.slice(), r.at.slice(), S.avoid).then(res => { if (S.nav !== N) return; N.res = res; N.busy = false; N.ts = now(); drawNav(); renderBanner(); });
  }
}
function renderBanner() {
  const el = document.getElementById("banner"); if (!el) return;
  let h = ""; const N = S.nav, mb = map.getBearing();
  if (N) {
    const r = tgtResolve(N.t), R = N.res;
    const next = R ? (R.steps[1] || R.steps[0] || {}).txt || "" : "";
    h += '<div class="bn nav cutm"><span class="arr" style="transform:rotate(' + Math.round(r ? bearing(S.me, r.at) - mb : 0) + 'deg)">' + ARROW + '</span><div class="grow"><span class="lbl" style="color:#33e1ff">Vers ' + esc(N.name) + '</span><div class="big">' + (R ? fmtD(R.dist) + " · " + fmtT(R.time) + " à pied" : "Calcul de l'itinéraire…") + '</div>' + (R ? '<span class="coord">' + esc(next).toUpperCase().slice(0, 70) + (r && r.person ? " · VOUS VOUS CROISEZ EN ~" + fmtT(R.time / 2).toUpperCase() : "") + '</span>' : "") + '</div><button class="chip" data-act="nav-view">Étapes</button><button class="chip" data-act="nav-stop" aria-label="Arrêter l\'itinéraire">✕</button></div>';
  }
  const B = S.mode === "group" && S.members.find(m => m.id === S.buddy);
  if (B && !(N && N.t.k === "member" && N.t.id === B.id)) {
    const p = memberPos(B), d = dist(S.me, p), far = d > S.buddyMax || B.stale || B.paused;
    h += '<button class="bn bud cutm' + (far ? " far" : "") + '" data-act="nav-buddy"><span class="arr" style="transform:rotate(' + Math.round(bearing(S.me, p) - mb) + 'deg);color:' + (far ? "#ff7a1f" : "#33e1ff") + '">' + ARROW + '</span><span class="grow"><span class="lbl" style="color:' + (far ? "#ff7a1f" : "#33e1ff") + '">Binôme · ' + esc(B.name) + (B.stale ? " · vu il y a " + ago(B.stale).toLowerCase() : "") + '</span><span class="big">' + fmtD(d) + " · ~" + fmtT(d * 1.3 / WALK) + '</span></span><span class="chip">Rejoindre</span></button>';
  }
  /* Dernier signalement : le plus proche encore actif. */
  if (S.mode === "group" && S.signals.length) {
    const t = now(), L = S.signals.filter(s => isAlive(s, t)).map(s => [s, dist(S.me, s.at)]).sort((a, b) => a[1] - b[1]), top = L[0];
    if (top) { const [s, dd] = top, D = SIG[s.type]; h += '<button class="bn sg cutm" data-act="sel-sig-map" data-id="' + s.id + '"><span class="sq cut" style="background:' + D.c + '">' + svg(s.type) + '</span><span class="grow"><span class="lbl" style="color:' + D.c + '">' + D.w + '</span><span class="coord">À ' + fmtD(dd).toUpperCase() + ' · ' + ago(s.t) + ' · ' + s.conf + ' CONF.' + (L.length > 1 ? ' · +' + (L.length - 1) + ' AUTRE' + (L.length > 2 ? "S" : "") : "") + '</span></span></button>'; }
  }
  if (el.innerHTML !== h) el.innerHTML = h;
}

/* ---------- Binôme, zones, check-in, ramène-moi ---------- */
function buddyTick() {
  const B = S.mode === "group" && S.members.find(m => m.id === S.buddy); if (!B) return;
  const d = dist(S.me, memberPos(B)), far = d > S.buddyMax;
  if (far && !S.budFar) { vib([200, 100, 200]); toast("Ton binôme " + B.name + " est à " + fmtD(d) + " : touche le bandeau pour le rejoindre.", "#ff7a1f"); alertOut(S.G, "BINÔME PERDU · " + B.name, B.name + " est à " + fmtD(d) + ". Touche pour le rejoindre.", "buddy", true); }
  S.budFar = far;
  if (B.stale && !S.budStale) { vib(300); toast(B.name + " ne donne plus de nouvelles depuis " + ago(B.stale).toLowerCase() + ".", "#ff7a1f"); alertOut(S.G, "BINÔME SILENCIEUX · " + B.name, B.name + " ne donne plus de nouvelles depuis " + ago(B.stale).toLowerCase() + ".", "buddy", true); }
  S.budStale = !!B.stale;
}
function drawZones() {
  if (!map.getSource("zones")) return;
  setData("zones", { type: "FeatureCollection", features: S.mode === "group" ? S.zones.map(z => ({ type: "Feature", properties: { name: z.name }, geometry: { type: "Polygon", coordinates: [z.poly.concat([z.poly[0]])] } })) : [] });
  const P = S.pick && S.pick.k === "zone" ? S.pick.pts : [];
  setData("zone-draft", { type: "FeatureCollection", features: P.length > 1 ? [lineF(P.length > 2 ? P.concat([P[0]]) : P)] : [] });
}
function zoneTick() {
  if (!S.zones.length || S.mode !== "group") return;
  const who = [{ id: "me", name: "Tu", at: S.me }].concat(S.members.filter(m => !m.paused).map(m => ({ id: m.id, name: m.name, at: memberPos(m) })));
  S.zones.forEach(z => { z.in = z.in || {}; who.forEach(w => { const i = inPoly(w.at, z.poly); if (z.in[w.id] === true && !i) { if (w.id === "me") { vib(200); toast("Tu sors de la zone « " + z.name + " ».", "#ff7a1f"); alertOut(S.G, gTitle(S.G), "Tu sors de la zone « " + z.name + " ».", "zoneout", true); } else if (S.orga) { toast(w.name + " est sorti de la zone « " + z.name + " ».", "#ff7a1f"); alertOut(S.G, gTitle(S.G), w.name + " est sorti de la zone « " + z.name + " ».", "zoneout:" + w.id); } } z.in[w.id] = i; }); });
}
function checkinTick() {
  const C = S.checkin; if (!C) return;
  const l = C.until - now();
  if (l < 60000 && !C.warned) { C.warned = true; vib([300, 150, 300]); toast("Check-in dans 1 min : confirme que tout va bien.", "#ff7a1f"); alertOut(null, "ESSAIM · Check-in", "Dans 1 min : ouvre l'appli et confirme que tout va bien.", "checkin", true); }
  if (l <= 0) { S.checkin = null; if (!S.G.empty && !S.G.pending) { post(myName(), myName() + " n'a pas confirmé son check-in. Dernière position connue jointe.", S.orga, { at: S.me.slice(), st: "help", ping: true }); toast("Check-in manqué : ta dernière position a été envoyée au groupe.", "#ff3448"); } else toast("Check-in manqué. Tu n'es dans aucun groupe : personne n'a été prévenu.", "#ff3448"); vib([500, 200, 500]); drawMarkers(); render(); }
}
function walkTick() {
  const W = S.walk; if (!W) return;
  if (dist(S.me, W.dest) < 30) { S.walk = null; stopNav(); vib([60, 40, 60]); if (W.friend) post(myName(), myName() + " est bien arrivé (Ramène-moi).", S.orga, {}); if (W.autoShare && S.share.on) ACT["share-off"](); toast("Bien arrivé. Partage terminé" + (W.friend ? " : " + W.friend + " a été prévenu." : "."), "#33e1ff"); render(); }
}

/* ---------- Points utiles (Overpass) ---------- */
const POIC = { water: ["Eau potable", "#33e1ff"], toilets: ["Toilettes", "#ab9db7"], pharmacy: ["Pharmacie", "#7ee0a6"], aed: ["Défibrillateur", "#ff3448"], tram: ["Arrêt de tram", "#f3edf6"] };
let poiT = 0;
/* Points utiles : relus par le serveur ESSAIM (Overpass est souvent saturé),
   par cases d'environ 2 km gardées en mémoire. */
const poiCache = new Map();
async function loadPoi() {
  if (!S.layers.poi || map.getZoom() < 13) { drawPoi(); return; }
  const c = map.getCenter(), key = (Math.round(c.lat / 0.02) * 0.02).toFixed(2) + ":" + (Math.round(c.lng / 0.02) * 0.02).toFixed(2);
  if (poiCache.has(key) || S.poiLoading === key) return drawPoi();
  S.poiLoading = key; if (S.tab === "poi") render();
  try {
    const ctl = new AbortController(), to = setTimeout(() => ctl.abort(), 45000);
    const r = await (await fetch(PUBLIC_ORIGIN + "/poi?la=" + (Math.round(c.lat / 0.02) * 0.02).toFixed(2) + "&lo=" + (Math.round(c.lng / 0.02) * 0.02).toFixed(2), { signal: ctl.signal })).json(); clearTimeout(to);
    S.poiSrc = r.src;
    if (r.src !== "injoignable") poiCache.set(key, r.poi || []); else toast("Points utiles injoignables pour l'instant. Réessaie dans un moment.", "#ff7a1f");
  } catch (e) { toast("Points utiles injoignables pour l'instant. Réessaie dans un moment.", "#ff7a1f"); }
  if (S.poiLoading === key) S.poiLoading = null;
  const seen = new Set(); S.poi = []; for (const L of poiCache.values()) for (const p of L) if (!seen.has(p.id)) { seen.add(p.id); S.poi.push(p); }
  drawPoi(); if (S.tab === "poi") render();
}
function drawPoi() { setData("poi", { type: "FeatureCollection", features: S.layers.poi ? S.poi.filter(p => S.poiCat[p.k]).map(p => ({ type: "Feature", properties: { id: p.id, k: p.k, col: POIC[p.k][1] }, geometry: { type: "Point", coordinates: p.at } })) : [] }); }
map.on("moveend", () => { clearTimeout(poiT); poiT = setTimeout(loadPoi, 900); renderBanner(); });
map.on("rotate", () => renderBanner());

/* ---------- Plans importés (image ou PDF) ---------- */
const fileUrl = f => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
async function pdfToImg(f) {
  const pdfjsLib = await import("pdfjs-dist");
  pdfjsLib.GlobalWorkerOptions.workerSrc = (await import("pdfjs-dist/build/pdf.worker.min.mjs?url")).default;
  const pdf = await pdfjsLib.getDocument({ data: await f.arrayBuffer() }).promise, pg = await pdf.getPage(1), vp = pg.getViewport({ scale: 2 });
  const c = document.createElement("canvas"); c.width = vp.width; c.height = vp.height;
  await pg.render({ canvas: c, canvasContext: c.getContext("2d"), viewport: vp }).promise; return c.toDataURL("image/png");
}
/* Réduit une image (plan, photo) pour qu'elle passe chiffrée dans le groupe. */
function shrink(url, max = 1600, q = .8) { return new Promise(res => { const im = new Image(); im.onload = () => { const k = Math.min(1, max / Math.max(im.width, im.height)), c = document.createElement("canvas"); c.width = Math.round(im.width * k); c.height = Math.round(im.height * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); res(c.toDataURL("image/jpeg", q)); }; im.onerror = () => res(url); im.src = url; }); }
function syncPlans() {
  if (!S.mapReady) return;
  const st = map.getStyle();
  st.layers.filter(l => l.id.indexOf("plan-") === 0).forEach(l => map.removeLayer(l.id));
  Object.keys(st.sources).filter(k => k.indexOf("plan-") === 0).forEach(k => map.removeSource(k));
  if (S.mode !== "group") return;
  S.plans.forEach(p => { if (S.floor !== "Tous" && p.floor !== S.floor) return; map.addSource("plan-" + p.id, { type: "image", url: p.url, coordinates: p.c }); map.addLayer({ id: "plan-" + p.id, type: "raster", source: "plan-" + p.id, paint: { "raster-opacity": p.op, "raster-fade-duration": 0 } }, "zones-fill"); });
}
document.getElementById("f-plan").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  let url; try { url = await shrink(f.type === "application/pdf" || /\.pdf$/i.test(f.name) ? await pdfToImg(f) : await fileUrl(f)); } catch (er) { return toast("Impossible de lire ce fichier. Essaie une image (JPG, PNG).", "#ff7a1f"); }
  const im = new Image();
  im.onload = () => { const c = map.getCenter(), w = 360, h = w * im.height / im.width, dx = w / 2 / (111320 * Math.cos(c.lat * Math.PI / 180)), dy = h / 2 / 110540; const p = { id: rid(), local: true, name: f.name.replace(/\.[^.]+$/, "").slice(0, 40), floor: "RDC", url, op: .8, c: [[c.lng - dx, c.lat + dy], [c.lng + dx, c.lat + dy], [c.lng + dx, c.lat - dy], [c.lng - dx, c.lat - dy]] }; S.plans.push(p); S.planEdit = p.id; S.floor = "Tous"; syncPlans(); drawMarkers(); render(); toast("Plan ajouté : fais glisser les 4 coins bleus pour le caler, puis « Terminer le calage »" + (S.orga ? " pour l'envoyer au groupe." : ". Il reste sur ton téléphone."), "#ff2e93"); };
  im.src = url;
});

/* ---------- Rando : GPX, profil, soleil ---------- */
async function loadElev() {
  const r = S.route; if (r.length < 2) return;
  const key = r.map(p => p.join()).join("|"); if (S.elev && S.elev.key === key) return;
  const L = lineLen(r), n = Math.min(80, Math.max(10, Math.round(L / 50))), pts = [];
  for (let i = 0; i <= n; i++) pts.push(atDist(r, L * i / n));
  S.elev = { key, loading: true };
  try {
    const j = await getJ("https://api.open-meteo.com/v1/elevation?latitude=" + pts.map(p => p[1].toFixed(5)).join(",") + "&longitude=" + pts.map(p => p[0].toFixed(5)).join(","));
    const e = j.elevation; let up = 0, dn = 0; for (let i = 1; i < e.length; i++) { const d = e[i] - e[i - 1]; if (d > 0) up += d; else dn -= d; }
    S.elev = { key, e, L, up, dn };
  } catch (er) { S.elev = { key, err: true }; }
  if (S.tab === "rando") render();
}
function gpxExport() {
  if (S.route.length < 2) return toast("Aucun trajet à exporter.", "#ff7a1f");
  const x = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="ESSAIM" xmlns="http://www.topografix.com/GPX/1/1"><trk><name>' + esc(S.gname) + '</name><trkseg>' + S.route.map(p => '<trkpt lat="' + p[1].toFixed(6) + '" lon="' + p[0].toFixed(6) + '"></trkpt>').join("") + '</trkseg></trk></gpx>';
  const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([x], { type: "application/gpx+xml" })); a.download = (S.gname.replace(/[^\w\- ]+/g, "").trim() || "trajet") + ".gpx";
  document.body.appendChild(a); a.click(); a.remove(); toast("Trajet exporté en GPX.", "#33e1ff");
}
document.getElementById("f-gpx").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  try {
    const x = new DOMParser().parseFromString(await f.text(), "application/xml");
    let pts = [...x.getElementsByTagName("trkpt"), ...x.getElementsByTagName("rtept")].map(n => [+n.getAttribute("lon"), +n.getAttribute("lat")]).filter(p => !isNaN(p[0]) && !isNaN(p[1]));
    if (pts.length < 2) throw 0;
    if (pts.length > 300) { const k = Math.ceil(pts.length / 300); pts = pts.filter((p, i) => i % k === 0 || i === pts.length - 1); }
    if (S.orga) { S.edit = pts; S.pick = { k: "route" }; document.body.classList.add("picking"); S.tab = "trajet"; toast("Trace importée (" + fmtD(lineLen(pts)) + ") : vérifie puis publie.", "#ff2e93"); }
    else { S.drafts.push({ id: "d" + now(), name: f.name.replace(/\.[^.]+$/, ""), coords: pts, t: now() }); S.tab = "trajet"; toast("Trace gardée en brouillon.", "#33e1ff"); }
    drawRoutes(); drawMarkers(); render(); const b = new maplibregl.LngLatBounds(); pts.forEach(p => b.extend(p)); map.fitBounds(b, { padding: 80, duration: 900 });
  } catch (er) { toast("Fichier GPX illisible.", "#ff7a1f"); }
});

/* ---------- Photos floutées ---------- */
let PH = null;
document.getElementById("f-photo").addEventListener("change", async e => {
  const f = e.target.files[0]; e.target.value = ""; if (!f) return;
  const im = new Image();
  im.onload = async () => {
    PH = { im, blurs: [], all: false, auto: null };
    if ("FaceDetector" in window) { try { const fs = await new FaceDetector({ fastMode: true }).detect(im); fs.forEach(x => PH.blurs.push({ x: x.boundingBox.x + x.boundingBox.width / 2, y: x.boundingBox.y + x.boundingBox.height / 2, r: Math.max(x.boundingBox.width, x.boundingBox.height) * .7 })); PH.auto = fs.length; } catch (er) {} }
    openPhoto();
  };
  im.src = await fileUrl(f);
});
function openPhoto() {
  const o = document.getElementById("ovl"); o.className = "on";
  o.innerHTML = '<div class="ovl-in"><div class="row" style="justify-content:space-between"><span class="lbl">Photo pour le groupe</span><button class="chip" data-act="ovl-close">Fermer</button></div><p class="coord" style="margin:6px 0 10px">' + (PH.auto != null ? PH.auto + " VISAGE(S) FLOUTÉ(S) AUTOMATIQUEMENT. " : "") + "TOUCHE UN VISAGE POUR LE FLOUTER. LES MÉTADONNÉES ET LA POSITION GPS DE LA PHOTO SONT SUPPRIMÉES.</p><canvas id=\"ph-c\" aria-label=\"Photo à flouter\"></canvas><div class=\"row\" style=\"margin-top:10px\"><button class=\"btn g sm\" data-act=\"ph-all\">" + (PH.all ? "Annuler le flou total" : "Tout flouter") + '</button><button class="btn g sm" data-act="ph-undo">Retirer le dernier flou</button><button class="btn p sm" data-act="ph-send">Envoyer au groupe</button></div></div>';
  const c = document.getElementById("ph-c");
  c.addEventListener("click", ev => { const r = c.getBoundingClientRect(), sc = c.width / PH.im.width; PH.blurs.push({ x: (ev.clientX - r.left) * c.width / r.width / sc, y: (ev.clientY - r.top) * c.height / r.height / sc, r: PH.im.width * .07 }); drawPhoto(); });
  drawPhoto();
}
function drawPhoto() {
  const c = document.getElementById("ph-c"); if (!c || !PH) return;
  const im = PH.im, sc = Math.min(1, 1280 / Math.max(im.width, im.height));
  c.width = Math.round(im.width * sc); c.height = Math.round(im.height * sc);
  const x = c.getContext("2d"); x.drawImage(im, 0, 0, c.width, c.height);
  const mosaic = (cx, cy, r, full) => { const w = full ? c.width : 2 * r, h = full ? c.height : 2 * r, k = full ? 28 : Math.max(6, r / 5), t = document.createElement("canvas"); t.width = Math.max(1, Math.round(w / k)); t.height = Math.max(1, Math.round(h / k)); t.getContext("2d").drawImage(c, full ? 0 : cx - r, full ? 0 : cy - r, w, h, 0, 0, t.width, t.height); x.save(); if (!full) { x.beginPath(); x.arc(cx, cy, r, 0, 6.283); x.clip(); } x.imageSmoothingEnabled = false; x.drawImage(t, 0, 0, t.width, t.height, full ? 0 : cx - r, full ? 0 : cy - r, w, h); x.restore(); };
  if (PH.all) mosaic(0, 0, 0, true); else PH.blurs.forEach(b => mosaic(b.x * sc, b.y * sc, b.r * sc));
}

/* ---------- Talkie-walkie ---------- */
let REC = null;
function bindPTT() {
  const b = document.getElementById("ptt"); if (!b) return;
  const start = async e => {
    e.preventDefault(); if (REC) return; REC = { pressed: true, t0: now() }; b.classList.add("rec"); vib(40);
    try {
      const st = await navigator.mediaDevices.getUserMedia({ audio: true }); const mr = new MediaRecorder(st), ch = [];
      Object.assign(REC, { mr, st, ch, t0: now() });
      mr.ondataavailable = ev => ch.push(ev.data);
      mr.onstop = () => { st.getTracks().forEach(t => t.stop()); const dur = (now() - REC.t0) / 1000, blob = new Blob(ch, { type: mr.mimeType || "audio/webm" }); REC = null; if (dur < .6) { render(); return toast("Maintiens le bouton pour parler.", "#ff7a1f"); } fileUrl(blob).then(url => { post(myName(), "Message vocal", S.orga, { voice: { url, dur } }); render(); }); };
      mr.start(); if (!REC.pressed) mr.stop(); else setTimeout(() => { if (REC && REC.mr === mr && mr.state === "recording") mr.stop(); }, 30000);
    } catch (er) { REC = null; b.classList.remove("rec"); toast("Micro indisponible : autorise le micro, ou essaie un autre navigateur.", "#ff7a1f"); }
  };
  const stop = () => { b.classList.remove("rec"); if (!REC) return; REC.pressed = false; if (REC.mr && REC.mr.state === "recording") REC.mr.stop(); };
  b.addEventListener("pointerdown", start); b.addEventListener("pointerup", stop); b.addEventListener("pointerleave", stop); b.addEventListener("contextmenu", e => e.preventDefault());
}

/* ---------- Boussole ---------- */
let cmpTimer = 0;
function startOrient() {
  if (S.orientOn) return; S.orientOn = true;
  const h = e => { let hd = null; if (typeof e.webkitCompassHeading === "number") hd = e.webkitCompassHeading; else if (e.absolute && e.alpha != null) hd = (360 - e.alpha) % 360; if (hd != null) S.devHd = hd; };
  try {
    if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === "function") DeviceOrientationEvent.requestPermission().then(r => { if (r === "granted") addEventListener("deviceorientation", h); }).catch(() => {});
    else { addEventListener("deviceorientationabsolute", h); addEventListener("deviceorientation", h); }
  } catch (e) {}
}
function defaultCmpT() {
  if (S.mode === "group" && S.buddy && S.members.find(m => m.id === S.buddy)) return { k: "member", id: S.buddy };
  if (S.nav) return S.nav.t;
  const r = S.rallies.slice().sort((a, b) => dist(a.at, S.me) - dist(b.at, S.me))[0];
  return r ? { k: "rally", id: r.id } : null;
}
function openCmp(t) { startOrient(); S.cmpT = t || defaultCmpT(); document.getElementById("cmp").classList.add("on"); renderCmp(); clearInterval(cmpTimer); cmpTimer = setInterval(renderCmpLive, 250); }
function closeCmp() { document.getElementById("cmp").classList.remove("on"); clearInterval(cmpTimer); }
function renderCmp() {
  const el = document.getElementById("cmp"), t = tgtResolve(S.cmpT), opts = [];
  if (S.mode === "group") { S.members.filter(m => !m.paused).forEach(m => opts.push([{ k: "member", id: m.id }, m.name + (m.id === S.buddy ? " · binôme" : "")])); S.rallies.forEach(r => opts.push([{ k: "rally", id: r.id }, r.name])); }
  S.medics.filter(a => a.status !== "ok").forEach(a => opts.push([{ k: "medic", id: a.id }, "Alerte medic"]));
  const same = o => S.cmpT && o.k === S.cmpT.k && o.id === S.cmpT.id;
  let ticks = ""; for (let i = 0; i < 72; i++) ticks += '<line x1="100" y1="' + (i % 9 === 0 ? 10 : 14) + '" x2="100" y2="20" transform="rotate(' + i * 5 + ' 100 100)" stroke="' + (i === 0 ? "#ff2e93" : "#77688b") + '" stroke-width="' + (i % 9 === 0 ? 2 : 1) + '"/>';
  el.innerHTML = '<div class="cmp-top"><span class="lbl mut">Boussole</span><button class="btn g sm" data-act="cmp-close">Fermer</button></div>' +
    '<div class="cmp-name">' + (t ? esc(t.name) : "Choisis une cible") + '</div>' +
    '<div class="dial"><svg viewBox="0 0 200 200" id="ring" aria-hidden="true"><circle cx="100" cy="100" r="92" fill="#15121b" stroke="#342c40" stroke-width="2"/>' + ticks + '<text x="100" y="40" text-anchor="middle" class="cn">N</text><text x="164" y="105" text-anchor="middle" class="ce">E</text><text x="100" y="170" text-anchor="middle" class="ce">S</text><text x="36" y="105" text-anchor="middle" class="ce">O</text></svg><div class="needle" id="needle">' + ARROW + '</div></div>' +
    '<div class="cmp-d" id="cmp-d"></div><div class="coord" id="cmp-s" style="text-align:center"></div>' +
    (t ? '<button class="btn p" data-act="cmp-route">' + s3("route") + 'Itinéraire à pied</button>' : "") +
    '<div class="cmp-opts">' + opts.map(([o, n]) => '<button class="chip' + (same(o) ? " on" : "") + '" data-act="cmp-set" data-k="' + o.k + '" data-id="' + esc(o.id) + '">' + esc(n) + '</button>').join("") + '</div>';
  renderCmpLive();
}
function renderCmpLive() {
  const ring = document.getElementById("ring"), nd = document.getElementById("needle"); if (!ring) return;
  const t = tgtResolve(S.cmpT), hd = S.devHd != null ? S.devHd : 0;
  ring.style.transform = "rotate(" + (-hd) + "deg)";
  if (!t) { nd.style.opacity = .15; return; }
  nd.style.opacity = 1; nd.style.transform = "rotate(" + (bearing(S.me, t.at) - hd) + "deg)";
  const d = dist(S.me, t.at), N = S.nav && S.cmpT && S.nav.t.k === S.cmpT.k && S.nav.t.id === S.cmpT.id && S.nav.res;
  document.getElementById("cmp-d").textContent = fmtD(N ? N.dist : d);
  document.getElementById("cmp-s").textContent = ((N ? fmtT(N.time) + " à pied par les rues" : "~" + fmtT(d * 1.3 / WALK) + " à pied · " + fmtD(d) + " à vol d'oiseau") + (S.devHd == null ? " · nord en haut (pas de boussole sur cet appareil)" : "")).toUpperCase();
}

/* ---------- Feuille du bas ---------- */
let lastPad = "";
/* Tiroir : S.sheet « peek » = fermé, sinon ouvert. */
function setSheet(st) {
  S.sheet = st; const open = st !== "peek" && !S.full;
  document.body.classList.toggle("menu-on", open);
  document.getElementById("sheet").dataset.state = open ? "open" : "peek";
  const mb = document.getElementById("menu-b"); if (mb) mb.setAttribute("aria-expanded", String(open));
  const dock = document.getElementById("dock"), dh = dock ? dock.offsetHeight : 0;
  document.documentElement.style.setProperty("--dock", dh + "px");
  const desk = innerWidth >= 760, bottom = S.full ? 0 : dh + 16, right = open && desk ? 430 : 0, key = bottom + ":" + right;
  if (key !== lastPad) { lastPad = key; try { map.setPadding({ top: 56, bottom, left: 0, right }); } catch (e) {} }
}
/* Barre du bas : statuts rapides, puis partage · signaler · MEDIC. */
function renderDock() {
  const d = document.getElementById("dock"); if (!d) return;
  const G = S.mode === "group" && !S.G.empty && !S.G.pending;
  let h = "";
  if (S.sharePop && G) h += '<div class="sharepop cut"><span class="lbl" style="font-size:11px;width:100%">' + (S.share.on ? "Partage jusqu'à " + hhmm(S.share.until) : "Partager ma position") + '</span><button class="btn ' + (S.share.on && S.share.dur === 30 ? "on" : "g") + ' sm" data-act="share" data-d="30">30 min</button><button class="btn ' + (S.share.on && S.share.dur === 120 ? "on" : "g") + ' sm" data-act="share" data-d="120">2 h</button><button class="btn ' + (S.share.on && S.share.dur === "end" ? "on" : "g") + ' sm" data-act="share" data-d="end">Jusqu\'à la fin</button>' + (S.share.on ? '<button class="btn p sm" data-act="share-off">Couper</button>' : "") + '</div>';
  const extra = (S.checkin ? '<button class="qc on" data-act="ci-ok">Check-in <b data-until="' + S.checkin.until + '"></b> · OK</button>' : "") + (S.walk ? '<button class="qc on" data-act="view" data-v="ramene">Ramène-moi en cours</button>' : "");
  if (G || extra) h += '<div class="st-row">' + extra + (G ? [["ok", "Je vais bien"], ["lost", "Perdu"], ["home", "Je rentre"], ["help", "Aide"]].map(([k, n]) => '<button class="qc ' + k + (S.myStatus === k ? " on" : "") + '" data-act="st" data-s="' + k + '">' + n + '</button>').join("") : "") + '</div>';
  const pill = G ? '<button class="dk share' + (S.share.on ? " on" : "") + '" data-act="share-pop" aria-expanded="' + !!S.sharePop + '"><span class="dt"></span><span class="grow"><span class="lbl">' + (S.share.on ? "Partage" : "Partage coupé") + '</span><b class="data" ' + (S.share.on ? 'data-until="' + S.share.until + '"' : "") + '>' + (S.share.on ? "" : "TOUCHE POUR PARTAGER") + '</b></span></button>'
    : S.mode === "perso" ? '<button class="dk share" data-act="mode-group"><span class="grow"><span class="lbl">← Mode groupe</span></span></button>'
    : '<button class="dk share" data-act="groups"><span class="grow"><span class="lbl">' + (S.G.pending ? "En attente de l'orga" : "Aucun groupe") + '</span><b class="data">' + (S.G.pending ? "VALIDATION EN COURS" : "CRÉER OU REJOINDRE") + '</b></span></button>';
  h += '<div class="act-row">' + pill + '<button class="dk sig" data-act="dock-sig" aria-label="Signaler"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.5"/></svg><span>Signaler</span></button><button class="dk med" data-act="go-medic" aria-label="Alerte MEDIC">' + MEDSVG + '</button></div>';
  d.innerHTML = h; timers();
  document.documentElement.style.setProperty("--dock", d.offsetHeight + "px");
}
const renderQuick = renderDock;
/* Fermer le tiroir en le glissant vers la droite. */
(function () {
  const sh = document.getElementById("sheet"); let x0 = null, y0 = 0;
  sh.addEventListener("pointerdown", e => { if (e.target.closest("input,textarea,button[type=range]")) return; x0 = e.clientX; y0 = e.clientY; });
  sh.addEventListener("pointermove", e => { if (x0 == null) return; const dx = e.clientX - x0; if (dx > 70 && Math.abs(e.clientY - y0) < 50) { x0 = null; setSheet("peek"); } });
  const end = () => { x0 = null; }; sh.addEventListener("pointerup", end); sh.addEventListener("pointercancel", end);
  addEventListener("resize", () => setSheet(S.sheet));
})();

/* ---------- Couches de carte v3 ---------- */
map.on("load", () => {
  img("poi-water", (x, s) => { x.fillStyle = "#fff"; x.beginPath(); x.moveTo(s / 2, 5); x.bezierCurveTo(s * .9, s * .55, s * .78, s - 5, s / 2, s - 5); x.bezierCurveTo(s * .22, s - 5, s * .1, s * .55, s / 2, 5); x.fill(); }, 40);
  img("poi-toilets", (x, s) => { x.fillStyle = "#fff"; x.font = "bold 19px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("WC", s / 2, s / 2 + 1); }, 40);
  img("poi-pharmacy", (x, s) => { x.fillStyle = "#fff"; x.fillRect(s * .38, 5, s * .24, s - 10); x.fillRect(5, s * .38, s - 10, s * .24); }, 40);
  img("poi-aed", (x, s) => { x.fillStyle = "#fff"; x.beginPath(); x.moveTo(s / 2, s - 6); x.bezierCurveTo(2, s * .55, 6, 4, s / 2, s * .3); x.bezierCurveTo(s - 6, 4, s - 2, s * .55, s / 2, s - 6); x.fill(); x.globalCompositeOperation = "destination-out"; x.beginPath(); x.moveTo(s * .55, s * .25); x.lineTo(s * .38, s * .55); x.lineTo(s * .52, s * .55); x.lineTo(s * .45, s * .8); x.lineTo(s * .64, s * .48); x.lineTo(s * .5, s * .48); x.closePath(); x.fill(); }, 40);
  img("poi-tram", (x, s) => { x.fillStyle = "#fff"; x.font = "bold 24px sans-serif"; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText("T", s / 2, s / 2 + 1); }, 40);
  ["zones", "zone-draft", "sigpts", "nav", "meet", "poi"].forEach(id => map.addSource(id, { type: "geojson", data: fc0() }));
  map.addLayer({ id: "zones-fill", type: "fill", source: "zones", paint: { "fill-color": "#ff2e93", "fill-opacity": .07 } }, "route-glow");
  map.addLayer({ id: "zones-line", type: "line", source: "zones", paint: { "line-color": "#ff2e93", "line-width": 2, "line-dasharray": [2, 1.5], "line-opacity": .85 } }, "route-glow");
  map.addLayer({ id: "heat", type: "heatmap", source: "sigpts", layout: { visibility: "none" }, paint: { "heatmap-weight": ["interpolate", ["linear"], ["get", "w"], 1, .4, 10, 1], "heatmap-radius": ["interpolate", ["linear"], ["zoom"], 12, 20, 17, 70], "heatmap-intensity": 1.2, "heatmap-opacity": .75, "heatmap-color": ["interpolate", ["linear"], ["heatmap-density"], 0, "rgba(0,0,0,0)", .2, "rgba(122,15,70,.6)", .5, "#ff2e93", .8, "#ff7a1f", 1, "#d8ff3e"] } }, "route-glow");
  map.addLayer({ id: "zone-draft", type: "line", source: "zone-draft", paint: { "line-color": "#ff74b9", "line-width": 3, "line-dasharray": [1, 1] } });
  map.addLayer({ id: "nav-case", type: "line", source: "nav", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#060509", "line-width": 10, "line-opacity": .85 } });
  map.addLayer({ id: "nav", type: "line", source: "nav", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#33e1ff", "line-width": 5 } });
  map.addLayer({ id: "meet", type: "circle", source: "meet", paint: { "circle-radius": 7, "circle-color": "#f3edf6", "circle-stroke-color": "#33e1ff", "circle-stroke-width": 3 } });
  map.addLayer({ id: "poi", type: "symbol", source: "poi", layout: { "icon-image": ["concat", "poi-", ["get", "k"]], "icon-size": 1, "icon-allow-overlap": true }, paint: { "icon-color": ["get", "col"], "icon-halo-color": "#060509", "icon-halo-width": 2 } });
  map.on("click", "poi", e => { S.selPoi = e.features[0].properties.id; setTab("poi"); });
  map.on("mouseenter", "poi", () => map.getCanvas().style.cursor = "pointer");
  map.on("mouseleave", "poi", () => map.getCanvas().style.cursor = "");
  S.mapReady = true; drawZones(); syncPlans(); drawMarkers(); loadPoi();
});
map.on("click", e => {
  const ll = [e.lngLat.lng, e.lngLat.lat], P = S.pick;
  if (!P) {
    if (S.sharePop) { S.sharePop = false; renderDock(); }
    if (S.sheet !== "peek") { const L = ["ac", "poi"].filter(l => map.getLayer(l)); if (!map.queryRenderedFeatures(e.point, { layers: L }).length) setSheet("peek"); }
    return;
  }
  const done = () => { S.pick = null; document.body.classList.remove("picking"); };
  if (P.k === "navpt") { done(); startNav({ k: "point", at: ll, name: "Point choisi" }); S.tab = "route"; render(); }
  else if (P.k === "zone") { P.pts.push(ll); drawZones(); render(); }
  else if (P.k === "home") { done(); S.rmDest = ll; S.tab = "ramene"; setSheet("half"); render(); }
  else if (P.k === "prog") { const it = P.it; it.at = ll; GR.emit(S.G, Object.assign({ k: "prog" }, it)); done(); S.tab = "prog"; setSheet("half"); render(); toast("Ajouté au programme.", "#33e1ff"); }
});

/* ---------- Contrôles réguliers ---------- */
function v3Tick() {
  walkTick(); navTick(); buddyTick(); zoneTick(); checkinTick();
  if (S.realPos && S.devHd != null) S.hd = S.devHd;
  if (S.mapReady && simN % 2 === 0) drawNav();
  renderBanner(); updTop();
  if (S.tab === "fil" && simN % 6 === 0 && !document.activeElement.matches("input,textarea") && !REC) render();
  if (["binome", "route", "checkin", "ramene"].includes(S.tab) && simN % 3 === 0 && !document.activeElement.matches("input,textarea")) render();
}

/* Section Trafic de la vue Calques : détail de l'événement touché, puis les plus proches. */
function trafficSec() {
  if (!S.layers.trafic) return "";
  const L = (S.traf || []).map(e => Object.assign({ d: dist(S.me, e.at) }, e)).sort((a, b) => a.d - b.d);
  const sel = L.find(e => e.id === S.selTraf);
  const line = e => '<div class="li" data-act="traf-sel" data-id="' + esc(e.id) + '"><span class="pp" style="background:' + (TRAF_HOT.includes(e.kind) ? "#f3edf6" : "#77688b") + '"></span><span class="grow"><span class="nm">' + esc(e.label) + (e.road ? " · " + esc(e.road) : "") + '</span><br><span class="coord">' + fmtD(e.d).toUpperCase() + (e.end ? " · JUSQU'À " + hhmm(e.end) : "") + '</span></span></div>';
  let h = '<div class="sec"><h3>Trafic <span class="coord">' + esc(S.trafSrc || "…").toUpperCase() + " · " + L.length + '</span></h3>';
  if (sel) h += '<div class="mcard cut"><div class="row" style="justify-content:space-between"><span class="lbl">' + esc(sel.label) + (sel.road ? " · " + esc(sel.road) : "") + '</span><button class="chip" data-act="traf-close">Fermer</button></div>' + (sel.txt ? '<p style="margin:8px 0">' + esc(sel.txt) + '</p>' : "") + '<p class="coord" style="margin:0">' + fmtD(sel.d).toUpperCase() + (sel.end ? " · FIN PRÉVUE " + new Date(sel.end).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).toUpperCase() : " · FIN NON PRÉCISÉE") + '</p><div class="row" style="margin-top:8px"><button class="btn g sm" data-act="fly" data-ll="' + sel.at.join(",") + '">Voir</button></div></div>';
  return h + '<div class="list">' + (L.slice(0, 12).map(line).join("") || '<div class="empty">Rien de signalé par Bison Futé autour de toi.</div>') + '</div></div>';
}

/* ---------- Vues v3 ---------- */
const segBtns = (act, k, cur, list) => '<div class="row">' + list.map(([v, n]) => '<button class="btn ' + (cur === v ? "on" : "g") + ' sm" data-act="' + act + '" data-k="' + k + '" data-v="' + v + '">' + n + '</button>').join("") + '</div>';
const tgl = (act, k, on, n, sub) => '<div class="sw"><span>' + n + (sub ? '<br><span class="coord">' + sub + '</span>' : "") + '</span><button class="tg" role="switch" aria-checked="' + !!on + '" data-act="' + act + '" data-k="' + k + '"></button></div>';
function targetList() {
  let h = "";
  const li = (k, id, col, name, sub) => '<div class="li" data-act="nav-to" data-k="' + k + '" data-id="' + esc(id) + '"><span class="pp" style="background:' + col + '"></span><span class="grow"><span class="nm">' + esc(name) + '</span><br><span class="coord">' + sub + '</span></span><span class="chip">Y aller</span></div>';
  if (S.mode === "group") {
    const B = S.members.find(m => m.id === S.buddy); if (B) h += li("member", B.id, "#33e1ff", B.name + " · binôme", fmtD(dist(S.me, memberPos(B))));
    S.members.filter(m => !m.paused && m.id !== S.buddy).forEach(m => h += li("member", m.id, "#33e1ff", m.name, fmtD(dist(S.me, memberPos(m))) + (m.stale ? " · VU IL Y A " + ago(m.stale) : "")));
    S.rallies.forEach(r => h += li("rally", r.id, "#ff2e93", r.name, fmtD(dist(S.me, r.at)) + " · RALLIEMENT"));
  }
  S.medics.filter(a => a.status !== "ok").forEach(a => h += li("medic", a.id, "#ff3448", "Alerte medic", fmtD(dist(S.me, a.at))));
  return h + '<div class="li" data-act="nav-pt"><span class="pp" style="background:#f3edf6"></span><span class="grow"><span class="nm">Un point sur la carte</span></span><span class="chip">Choisir</span></div>';
}
Object.assign(VIEWS, {
  calques() {
    return '<h2 class="t">Calques</h2>' +
      '<div class="sec"><h3>Fond</h3>' + segBtns("set", "base", S.base, [["vector", "Carte"], ["sat", "Satellite"]]) + '</div>' +
      '<div class="sec"><h3>Vue</h3>' + segBtns("set", "view", S.view, [["2d", "2D"], ["3d", "3D"], ["relief", "Relief"]]) + '</div>' +
      '<div class="sec"><h3>Signalements</h3>' + segBtns("set", "pings", S.pings, [["markers", "Marqueurs"], ["3d", "Pings 3D"]]) + '</div>' +
      '<div class="sec"><h3>Lumière</h3>' + segBtns("set", "light", S.light, [["night", "Nuit"], ["day", "Jour"], ["auto", "Auto"]]) + '</div>' +
      '<div class="sec"><h3>Météo</h3>' + segBtns("set", "amb", S.amb, [["auto", "Auto"]].concat(Object.keys(AMB).map(k => [k, AMB[k].n]))) + '</div>' +
      '<div class="sec"><h3>Couches</h3>' + tgl("tog", "sky", S.sky, "Avions et hélicos", "ADS-B EN DIRECT") + tgl("tog", "heat", S.heat, "Carte de chaleur des signalements") + tgl("tog", "poi", S.layers.poi, "Points utiles", "EAU, TOILETTES, PHARMACIES, DÉFIBRILLATEURS, TRAM") + tgl("tog", "zonesv", S.showZones, "Zones du groupe") + tgl("tog", "trafic", S.layers.trafic, "Trafic routier", "BISON FUTÉ · AUTOROUTES ET ROUTES NATIONALES, PAS LES RUES") + '</div>' + trafficSec() +
      '<button class="btn g" data-act="full">' + s3("expand") + 'Masquer l\'interface</button>';
  },
  route() {
    const N = S.nav; let h = '<h2 class="t">Itinéraire à pied</h2>' + tgl("avoid", "", S.avoid, "Éviter les zones signalées", "GAZ, NASSE, POLICE, ACCIDENT, NE PAS PASSER");
    if (S.pick && S.pick.k === "navpt") h = hint("Touche la carte pour choisir la destination") + h;
    if (N) {
      const R = N.res, r = tgtResolve(N.t);
      h += '<div class="mcard cut" style="box-shadow:inset 3px 0 0 #33e1ff"><span class="lbl" style="color:#33e1ff">Vers ' + esc(N.name) + '</span><div class="data" style="font-size:24px;line-height:30px;margin:6px 0">' + (R ? fmtD(R.dist) + " · " + fmtT(R.time) : "Calcul…") + '</div>' + (R ? '<p class="coord" style="margin:0">' + esc(R.src).toUpperCase() + (R.avoided ? " · " + R.avoided + " ZONE(S) ÉVITÉE(S)" : "") + (r && r.person ? " · VOUS VOUS CROISEZ EN ~" + fmtT(R.time / 2).toUpperCase() + " AU POINT BLANC" : "") + '</p>' : "") + '<div class="row" style="margin-top:10px"><button class="btn g sm" data-act="nav-stop">Arrêter</button>' + (N.t.k !== "point" ? '<button class="btn g sm" data-act="cmp-to" data-k="' + N.t.k + '" data-id="' + esc(N.t.id || "") + '">' + s3("compass") + 'Boussole</button>' : "") + '</div></div>';
      if (R) h += '<div class="sec"><h3>Étapes</h3><ol class="steps">' + R.steps.map(s => '<li><span>' + esc(s.txt) + '</span><span class="coord">' + (s.d > 1 ? fmtD(s.d) : "") + '</span></li>').join("") + '</ol></div>';
    }
    return h + '<div class="sec"><h3>Aller vers</h3><div class="list">' + targetList() + '</div></div>';
  },
  binome() {
    const B = S.members.find(m => m.id === S.buddy);
    let h = '<h2 class="t">Binôme</h2><p class="mut" style="margin:0 0 12px">Ton binôme reste affiché en haut de l\'écran. Ton téléphone vibre s\'il s\'éloigne ou ne donne plus de nouvelles.</p>';
    if (B) { const d = dist(S.me, memberPos(B)); h += '<div class="mcard cut"><span class="lbl" style="color:#33e1ff">' + esc(B.name) + '</span><div class="data" style="font-size:24px;line-height:30px;margin:6px 0">' + fmtD(d) + ' · ~' + fmtT(d * 1.3 / WALK) + '</div><p class="coord" style="margin:0">' + (B.stale ? "VU IL Y A " + ago(B.stale) : B.paused ? "PARTAGE COUPÉ" : "EN DIRECT · " + CARD(bearing(S.me, memberPos(B)))) + '</p><div class="row" style="margin-top:10px"><button class="btn p sm" data-act="nav-to" data-k="member" data-id="' + B.id + '">' + s3("route") + 'Itinéraire</button><button class="btn g sm" data-act="cmp-to" data-k="member" data-id="' + B.id + '">' + s3("compass") + 'Boussole</button></div></div>'; }
    h += '<div class="sec"><h3>Choisir mon binôme</h3><div class="row">' + S.members.filter(m => !m.paused).map(m => '<button class="btn ' + (m.id === S.buddy ? "on" : "g") + ' sm" data-act="set-buddy" data-id="' + m.id + '">' + esc(m.name) + '</button>').join("") + (S.members.length ? "" : '<span class="mut">Personne dans le groupe pour l\'instant.</span>') + '</div></div>';
    h += '<div class="sec"><h3>Alerte si plus loin que</h3>' + segBtns("bud-max", "", String(S.buddyMax), [["50", "50 m"], ["100", "100 m"], ["200", "200 m"], ["300", "300 m"]]) + '</div>';
    return h;
  },
  zones() {
    let h = '<h2 class="t">Zones</h2><p class="mut" style="margin:0 0 12px">L\'orga dessine un périmètre. Il est prévenu quand quelqu\'un en sort, et chacun est prévenu quand il en sort.</p>';
    if (S.pick && S.pick.k === "zone") h = '<div class="hint cut"><span class="lbl" style="font-size:11px">Touche la carte pour poser les coins (' + S.pick.pts.length + ')</span><span class="row"><button class="btn p sm" data-act="zone-done">Terminer</button><button class="btn g sm" data-act="cancel-pick">Annuler</button></span></div>' + h;
    else if (S.orga) h += '<button class="btn p sm" data-act="zone-draw">' + s3("zone") + 'Dessiner une zone</button>';
    return h + '<div class="sec" style="margin-top:14px"><h3>Zones du groupe</h3><div class="list">' + (S.zones.map(z => '<div class="li"><span class="grow"><span class="nm">' + esc(z.name) + '</span><br><span class="coord">' + z.poly.length + ' COINS · ' + (z.in && z.in.me === false ? "TU ES DEHORS" : "TU ES DEDANS") + '</span></span>' + (S.orga ? '<button class="chip" data-act="zone-del" data-id="' + z.id + '">Supprimer</button>' : "") + '</div>').join("") || '<div class="empty">Aucune zone.</div>') + '</div></div>';
  },
  checkin() {
    const C = S.checkin;
    let h = '<h2 class="t">Check-in de sécurité</h2><p class="mut" style="margin:0 0 12px">Pour l\'urbex ou la rando : si tu ne confirmes pas à temps, le groupe reçoit ta dernière position.</p>';
    if (C) h += '<div class="mcard cut"><span class="lbl">Prochain check-in dans</span><div class="data" style="font-size:30px;line-height:36px;margin:6px 0;color:#ff74b9" data-until="' + C.until + '"></div><div class="row"><button class="btn p" data-act="ci-ok">Je vais bien</button><button class="btn g sm" data-act="ci-stop">Arrêter</button></div></div>';
    return h + '<div class="sec"><h3>' + (C ? "Changer l\'intervalle" : "Me demander toutes les") + '</h3>' + segBtns("ci-set", "", C ? String(C.dur) : "", [["15", "15 min"], ["30", "30 min"], ["60", "1 h"], ["120", "2 h"]]) + '</div>';
  },
  ramene() {
    const W = S.walk;
    let h = '<h2 class="t">Ramène-moi</h2><p class="mut" style="margin:0 0 12px">Un ami suit ton trajet jusqu\'à ton arrivée. Le partage s\'arrête tout seul quand tu es arrivé.</p>';
    if (W) return h + '<div class="mcard cut"><span class="lbl" style="color:#33e1ff">En route' + (W.friend ? " · " + esc(W.friend) + " te suit" : "") + '</span><div class="data" style="font-size:22px;line-height:28px;margin:6px 0">' + fmtD(dist(S.me, W.dest)) + ' restants</div><button class="btn g sm" data-act="nav-stop">Arrêter</button></div>';
    h += '<div class="sec"><h3>Destination</h3><div class="row"><button class="btn g sm" data-act="rm-dest">Toucher la carte</button>' + (PROF.home ? '<button class="btn ' + (S.rmDest && PROF.home && S.rmDest.join() === PROF.home.join() ? "on" : "g") + ' sm" data-act="rm-home">Chez moi</button>' : "") + '</div>' + (S.rmDest ? '<p class="coord">DESTINATION CHOISIE · ' + fmtD(dist(S.me, S.rmDest)) + (PROF.home && S.rmDest.join() === PROF.home.join() ? "" : ' · <button class="chip" data-act="rm-save">Enregistrer comme « Chez moi »</button>') + '</p>' : "") + '</div>';
    h += '<div class="sec"><h3>Qui me suit</h3><div class="row">' + (S.members.filter(m => !m.paused).map(m => '<button class="btn ' + (S.rmFriend === m.name ? "on" : "g") + ' sm" data-act="rm-friend" data-n="' + esc(m.name) + '">' + esc(m.name) + '</button>').join("") || '<span class="mut">Personne de disponible.</span>') + '</div></div>';
    return h + '<button class="btn p" data-act="rm-go">' + s3("home") + 'Démarrer</button><p class="coord" style="margin-top:10px">« CHEZ MOI » RESTE UNIQUEMENT SUR CE TÉLÉPHONE.</p>';
  },
  poi() {
    let h = '<h2 class="t">Points utiles</h2>' + tgl("tog", "poi", S.layers.poi, "Afficher sur la carte", "DONNÉES OPENSTREETMAP (OVERPASS)");
    h += '<div class="sec"><div class="row">' + Object.entries(POIC).map(([k, v]) => '<button class="btn ' + (S.poiCat[k] ? "on" : "g") + ' sm" data-act="poi-cat" data-k="' + k + '"><span class="pp" style="background:' + v[1] + ';width:8px;height:8px"></span>' + v[0] + '</button>').join("") + '</div></div>';
    const sel = S.poi.find(p => p.id === S.selPoi);
    if (sel) h += '<div class="mcard cut"><span class="lbl" style="color:' + POIC[sel.k][1] + '">' + POIC[sel.k][0] + '</span><p class="nm" style="margin:4px 0">' + esc(sel.name) + '</p>' + (sel.hours ? '<p class="coord" style="margin:0 0 8px">HORAIRES · ' + esc(sel.hours) + '</p>' : "") + '<div class="row"><button class="btn p sm" data-act="nav-to" data-k="poi" data-id="' + esc(sel.id) + '">' + s3("route") + 'Y aller · ' + fmtD(dist(S.me, sel.at)) + '</button></div></div>';
    if (!S.layers.poi) return h + '<p class="mut">Active la couche pour charger les points autour de la carte.</p>';
    if (map.getZoom() < 13) return h + '<p class="mut">Zoome sur la carte pour charger les points utiles.</p>';
    if (S.poiLoading && !S.poi.length) return h + '<p class="mut">Chargement des points utiles autour de la carte… (la première fois peut prendre une dizaine de secondes)</p>';
    const L = S.poi.filter(p => S.poiCat[p.k]).map(p => Object.assign({ d: dist(S.me, p.at) }, p)).sort((a, b) => a.d - b.d).slice(0, 30);
    return h + '<div class="sec"><h3>Au plus près <span class="coord">' + L.length + '</span></h3><div class="list">' + (L.map(p => '<div class="li" data-act="poi-sel" data-id="' + esc(p.id) + '"><span class="pp" style="background:' + POIC[p.k][1] + '"></span><span class="grow"><span class="nm">' + esc(p.name) + '</span><br><span class="coord">' + POIC[p.k][0].toUpperCase() + ' · ' + fmtD(p.d) + '</span></span></div>').join("") || '<div class="empty">Rien dans cette zone.</div>') + '</div></div>';
  },
  plan() {
    const floors = ["Tous"].concat([...new Set(S.plans.map(p => p.floor))]);
    let h = '<h2 class="t">Plan & étages</h2><p class="mut" style="margin:0 0 12px">Importe le plan officiel d\'un festival ou d\'une convention (image ou PDF) et cale-le sur la carte.</p><button class="btn p sm" data-act="plan-add">' + s3("plan") + 'Importer un plan</button>';
    if (S.plans.length > 1 || floors.length > 2) h += '<div class="sec" style="margin-top:14px"><h3>Étage affiché</h3><div class="row">' + floors.map(f => '<button class="btn ' + (S.floor === f ? "on" : "g") + ' sm" data-act="floor" data-f="' + esc(f) + '">' + esc(f) + '</button>').join("") + '</div></div>';
    return h + '<div class="sec" style="margin-top:14px"><h3>Plans</h3>' + (S.plans.map(p => '<div class="mcard cut"><div class="row" style="justify-content:space-between"><span class="nm">' + esc(p.name) + '</span><button class="chip" data-act="plan-del" data-id="' + p.id + '">Supprimer</button></div><div class="row" style="margin-top:8px"><label class="coord" for="pf-' + p.id + '">ÉTAGE</label><input class="inp" id="pf-' + p.id + '" data-planfloor="' + p.id + '" value="' + esc(p.floor) + '" style="width:110px;height:34px"><label class="coord" for="po-' + p.id + '">OPACITÉ</label><input type="range" id="po-' + p.id + '" min="20" max="100" value="' + Math.round(p.op * 100) + '" data-planop="' + p.id + '" style="flex:1;min-width:100px;accent-color:#ff2e93"></div><button class="btn ' + (S.planEdit === p.id ? "on" : "g") + ' sm" style="margin-top:8px" data-act="plan-edit" data-id="' + p.id + '">' + (S.planEdit === p.id ? "Terminer le calage" : "Caler sur la carte") + '</button></div>').join("") || '<div class="empty">Aucun plan importé.</div>') + '</div>';
  },
  prog() {
    const L = S.prog.slice().sort((a, b) => a.t.localeCompare(b.t));
    let h = '<h2 class="t">Programme</h2>';
    if (S.orga) h += '<form id="prog-f" class="mcard cut"><div class="row" style="flex-wrap:nowrap"><input class="inp" type="time" id="pg-t" value="' + new Date(now() + 60 * MIN).toTimeString().slice(0, 5) + '" style="width:110px"><input class="inp" id="pg-n" maxlength="60" placeholder="Ex. Concert scène B" required></div><div class="sw"><span>Placer sur la carte</span><button type="button" class="tg" role="switch" aria-checked="' + !!S.progPlace + '" data-act="prog-place"></button></div><button class="btn p sm">Ajouter</button></form>';
    return h + '<div class="list">' + (L.map(it => '<div class="li" style="align-items:flex-start"><span class="data" style="font-size:18px;line-height:22px;color:#ff74b9;width:64px;flex:none">' + esc(it.t) + '</span><span class="grow"><span class="nm">' + esc(it.title) + '</span><br><span class="row" style="margin-top:6px"><button class="chip" data-act="prog-ping" data-id="' + it.id + '">Rejoins-moi</button>' + (it.at ? '<button class="chip" data-act="prog-go" data-id="' + it.id + '">Y aller</button>' : "") + (S.orga ? '<button class="chip" data-act="prog-del" data-id="' + it.id + '">Suppr.</button>' : "") + '</span></span></div>').join("") || '<div class="empty">Programme vide.</div>') + '</div>';
  },
  rando() {
    const r = S.route, gp = '<div class="row" style="margin-top:12px"><button class="btn g sm" data-act="gpx-in">Importer un GPX</button>' + (r.length > 1 ? '<button class="btn g sm" data-act="gpx-out">Exporter en GPX</button>' : "") + '</div>';
    if (r.length < 2) return '<h2 class="t">Rando</h2><p class="mut">Pas encore de trajet dans ce groupe. Dessine-le dans l\'onglet Trajet ou importe une trace GPX.</p>' + gp;
    loadElev(); const E = S.elev || {}, L = lineLen(r), tH = L / 5000 + (E.up || 0) / 600;
    let prof = E.err ? '<p class="mut">Profil d\'altitude indisponible.</p>' : '<p class="mut">Chargement du profil d\'altitude…</p>';
    if (E.e) { const W = 340, H = 110, mn = Math.min(...E.e), mx = Math.max(...E.e), sp = Math.max(10, mx - mn), pts = E.e.map((v, i) => [i / (E.e.length - 1) * W, H - 6 - (v - mn) / sp * (H - 26)]), line = pts.map(p => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L"); prof = '<svg viewBox="0 0 ' + W + ' ' + H + '" class="prof" role="img" aria-label="Profil d\'altitude de ' + Math.round(mn) + ' à ' + Math.round(mx) + ' mètres"><path d="M0 ' + H + ' L' + line + ' L' + W + ' ' + H + ' Z" fill="#ff2e9330"/><path d="M' + line + '" fill="none" stroke="#ff2e93" stroke-width="2"/><text x="4" y="12" class="pt">' + Math.round(mx) + ' m</text><text x="4" y="' + (H - 4) + '" class="pt">' + Math.round(mn) + ' m</text></svg>'; }
    let sun = "";
    if (S.wx && S.wx.sunset) { const ss = S.wx.sunset, latest = ss - tH * 3600000; sun = ss < now() ? '<p style="margin:0">Le soleil est déjà couché : frontale obligatoire.</p>' : '<p style="margin:0">Coucher du soleil à <b class="data">' + hhmm(ss) + '</b>. Pour finir avant la nuit, pars avant <b class="data" style="color:' + (latest < now() ? "#ff7a1f" : "#ff74b9") + '">' + hhmm(latest) + '</b>.</p>'; }
    const rain = S.wx && S.wx.rainIn != null ? '<p class="coord" style="margin:6px 0 0;color:#7f8cff">PLUIE PRÉVUE DANS ' + S.wx.rainIn + ' MIN</p>' : S.wx && S.wx.rainChecked ? '<p class="coord" style="margin:6px 0 0">PAS DE PLUIE PRÉVUE DANS LES 2 H</p>' : "";
    return '<h2 class="t">Rando</h2><dl class="kv"><dt>Distance</dt><dd>' + fmtD(L) + '</dd><dt>Dénivelé +</dt><dd>' + (E.e ? Math.round(E.up) + " m" : "…") + '</dd><dt>Dénivelé −</dt><dd>' + (E.e ? Math.round(E.dn) + " m" : "…") + '</dd><dt>Temps estimé</dt><dd>' + fmtT(tH * 3600) + '</dd></dl>' + prof + '<div class="mcard cut" style="margin-top:12px">' + (sun || '<p class="mut" style="margin:0">Heure du coucher du soleil indisponible.</p>') + rain + '</div>' + gp;
  }
});

/* ---------- Actions v3 ---------- */
const oldCancel = ACT["cancel-pick"], oldMedGo = ACT["med-go"];
Object.assign(ACT, {
  "cancel-pick"() { oldCancel(); drawZones(); },
  "med-go"(el) { oldMedGo(el); startNav({ k: "medic", id: el.dataset.id }); },
  back() { const t = S.tab || "menu"; if (t.startsWith("cat:")) S.tab = "menu"; else { const c = catOf(t), cat = menuList().find(m => m[0] === c); S.tab = cat && cat[3].length > 1 ? "cat:" + c : "menu"; } render(); },
  "menu-open"() { S.tab = "menu"; S.sharePop = false; setSheet("half"); render(); },
  "menu-close"() { setSheet("peek"); render(); },
  cat(el) { const c = menuList().find(m => m[0] === el.dataset.k); if (!c) return; if (c[3].length === 1) { const v = c[3][0]; return SUB[v] && SUB[v][2] ? ACT[v](el) : setTab(v); } S.tab = "cat:" + c[0]; render(); },
  sub(el) { const v = el.dataset.k; if (el.dataset.direct) { if (ACT[v]) ACT[v](el); if (v === "discreet" || v === "eco") render(); return; } setTab(v); },
  "dock-sig"() { const G = !S.G.empty && !S.G.pending; if (S.EV && G) return setTab("sig-choose"); if (S.EV) return setTab("ev-sig"); if (needGroup()) return; setTab("signaler"); },
  "share-pop"() { S.sharePop = !S.sharePop; renderDock(); setSheet(S.sheet); },
  "sel-sig-map"(el) { const s = S.signals.find(x => x.id === el.dataset.id); if (!s) return; S.selSig = s.id; fly(s.at); },
  view(el) { S.tab = el.dataset.v; if (S.sheet === "peek") S.sheet = "half"; render(); document.getElementById("body").scrollTop = 0; },
  "open-calques"() { if (S.tab !== "calques") S.prevTab = S.tab; S.tab = "calques"; if (S.sheet === "peek") S.sheet = "half"; render(); },
  "go-medic"() { if (S.tab !== "medic") S.prevTab = S.tab; S.tab = "medic"; if (S.sheet === "peek") S.sheet = "half"; render(); },
  set(el) {
    const k = el.dataset.k, v = el.dataset.v;
    if (k === "base") { S.base = v; applyBase(); }
    else if (k === "view") { S.view = v; applyView(); }
    else if (k === "pings") { if (S.eco && v === "3d") return toast("Coupe l'économie de batterie pour les pings 3D.", "#ff7a1f"); S.pings = v; for (const [id, m] of MK) if (/^[srx]-/.test(id)) { m.remove(); MK.delete(id); } drawMarkers(); sync3d(); map.triggerRepaint(); if (v === "3d" && S.view === "2d") { S.view = "3d"; applyView(); } }
    else if (k === "light") { S.light = v; applyAmb(); }
    else if (k === "amb") { S.amb = v; applyAmb(); }
    updTop(); render();
  },
  tog(el) {
    const k = el.dataset.k;
    if (k === "sky") { S.sky = !S.sky; drawAc(); }
    else if (k === "heat") { S.heat = !S.heat; try { map.setLayoutProperty("heat", "visibility", S.heat ? "visible" : "none"); } catch (e) {} }
    else if (k === "poi") { S.layers.poi = !S.layers.poi; store.set("layers", S.layers); loadPoi(); if (S.layers.poi && map.getZoom() < 13) toast("Zoome sur la carte pour voir les points utiles.", "#33e1ff"); }
    else if (k === "trafic") { S.layers.trafic = !S.layers.trafic; store.set("layers", S.layers); loadTraffic(); if (S.layers.trafic) toast("Trafic Bison Futé : autoroutes et routes nationales, mis à jour toutes les 2 min.", "#33e1ff"); }
    else if (k === "zonesv") { S.showZones = !S.showZones; try { ["zones-fill", "zones-line"].forEach(l => map.setLayoutProperty(l, "visibility", S.showZones ? "visible" : "none")); } catch (e) {} }
    render();
  },
  "toggle-3d"() { S.view = S.view === "2d" ? "3d" : "2d"; applyView(); updTop(); if (S.tab === "calques") render(); },
  recenter() { map.flyTo({ center: S.me, zoom: Math.max(map.getZoom(), 16), duration: 800 }); },
  full() { S.full = !S.full; document.body.classList.toggle("full", S.full); setSheet(S.sheet); },
  compass() { openCmp(); },
  "cmp-close"() { closeCmp(); },
  "cmp-set"(el) { S.cmpT = { k: el.dataset.k, id: el.dataset.id }; renderCmp(); },
  "cmp-route"() { const t = S.cmpT; closeCmp(); S.tab = "route"; if (S.sheet === "peek") S.sheet = "half"; render(); startNav(t); },
  "cmp-to"(el) { openCmp({ k: el.dataset.k, id: el.dataset.id }); },
  "nav-to"(el) { const k = el.dataset.k, id = el.dataset.id; startNav({ k, id }); S.tab = "route"; if (S.sheet === "full" && innerWidth < 760) S.sheet = "half"; render(); },
  "nav-stop"() { if (S.walk) S.walk = null; stopNav(); render(); },
  "nav-view"() { if (S.walk) S.tab = "ramene"; else S.tab = "route"; if (S.sheet === "peek") S.sheet = "half"; render(); },
  "nav-buddy"() { if (S.buddy) { startNav({ k: "member", id: S.buddy }); S.tab = "route"; render(); } },
  "nav-pt"() { S.pick = { k: "navpt" }; document.body.classList.add("picking"); if (innerWidth < 760) S.sheet = "peek"; render(); toast("Touche la carte pour choisir la destination.", "#33e1ff"); },
  avoid() { S.avoid = !S.avoid; if (S.nav) startNav(S.nav.t, true); render(); },
  "set-buddy"(el) { S.buddy = S.buddy === el.dataset.id ? null : el.dataset.id; S.budFar = false; S.budStale = false; renderBanner(); render(); const B = S.members.find(m => m.id === S.buddy); if (B) toast("Binôme : " + B.name + ". Alerte au-delà de " + S.buddyMax + " m.", "#33e1ff"); },
  "bud-max"(el) { S.buddyMax = +el.dataset.v; S.budFar = false; render(); },
  regroup() {
    if (S.mode !== "group") return;
    const live = S.members.filter(m => !m.paused && !m.stale), pts = live.map(memberPos).concat([S.me]);
    const c = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
    if (needGroup()) return;
    if (!S.orga) { post(myName(), "Je propose qu'on se regroupe.", false, {}); return toast("Proposition envoyée à l'orga.", "#33e1ff"); }
    S.rallies.filter(r => r.name === "Point de regroupement").forEach(r => GR.emit(S.G, { k: "rallydel", id: r.id })); const id = rid();
    GR.emit(S.G, { k: "rally", id, name: "Point de regroupement", at: c });
    post(myName(), "On se regroupe. Point de regroupement posé au milieu du groupe : suivez votre itinéraire.", true, { ping: true });
    drawMarkers(); S.tab = "route"; if (S.sheet === "peek") S.sheet = "half"; render(); startNav({ k: "rally", id });
    toast("Point de regroupement envoyé : chacun reçoit son itinéraire.", "#ff2e93");
  },
  st(el) {
    if (needGroup()) return;
    const s = el.dataset.s; S.myStatus = S.myStatus === s ? null : s; GR.emit(S.G, { k: "status", st: S.myStatus }); drawMarkers(); render(); if (!S.myStatus) return;
    if (s === "lost") { post(myName(), "J'ai perdu le groupe.", S.orga, { st: s }); openCmp(defaultCmpT()); }
    else if (s === "help") { post(myName(), "J'ai besoin d'aide.", S.orga, { st: s, ping: true }); ACT["go-medic"](); toast("Le groupe est prévenu. Blessé ? Envoie une alerte medic.", "#ff3448"); }
    else post(myName(), s === "ok" ? "Je vais bien." : "Je rentre.", S.orga, { st: s });
  },
  "share-quick"() { share(120); },
  "tab-groupe"() { setTab("groupe"); },
  "tab-ajouter"() { setTab("ajouter"); },
  "zone-draw"() { S.pick = { k: "zone", pts: [] }; document.body.classList.add("picking"); render(); toast("Touche la carte pour poser les coins de la zone.", "#ff2e93"); },
  "zone-done"() { const P = S.pick && S.pick.pts; if (!P || P.length < 3) return toast("Il faut au moins 3 coins.", "#ff7a1f"); const n = "Zone " + (S.zones.length + 1); GR.emit(S.G, { k: "zone", id: rid(), name: n, poly: P.slice() }); S.pick = null; document.body.classList.remove("picking"); drawZones(); post(myName(), n + " définie : restez à l'intérieur.", true, { ping: true }); },
  "zone-del"(el) { GR.emit(S.G, { k: "zonedel", id: el.dataset.id }); drawZones(); render(); },
  "ci-set"(el) { const m = +el.dataset.v; S.checkin = { dur: m, until: now() + m * MIN, warned: false }; render(); toast("Check-in actif : confirme toutes les " + fmtT(m * 60) + ".", "#33e1ff"); },
  "ci-ok"() { if (!S.checkin) return; S.checkin.until = now() + S.checkin.dur * MIN; S.checkin.warned = false; render(); toast("Bien reçu. Prochain check-in dans " + fmtT(S.checkin.dur * 60) + ".", "#33e1ff"); },
  "ci-stop"() { S.checkin = null; render(); },
  "rm-dest"() { S.pick = { k: "home" }; document.body.classList.add("picking"); if (innerWidth < 760) S.sheet = "peek"; render(); toast("Touche la carte à l'endroit où tu rentres.", "#33e1ff"); },
  "rm-home"() { S.rmDest = PROF.home.slice(); render(); },
  "rm-save"() { PROF.home = S.rmDest.slice(); saveProf(); render(); toast("Enregistré comme « Chez moi », uniquement sur ce téléphone.", "#33e1ff"); },
  "rm-friend"(el) { S.rmFriend = S.rmFriend === el.dataset.n ? null : el.dataset.n; render(); },
  "rm-go"() { if (!S.rmDest) return toast("Choisis d'abord une destination.", "#ff7a1f"); const auto = !S.G.empty && !S.G.pending && !S.share.on; if (auto) share(120); S.walk = { dest: S.rmDest.slice(), friend: S.rmFriend, d: 0, path: null, autoShare: auto }; startNav({ k: "point", at: S.rmDest.slice(), name: "Arrivée" }); if (S.rmFriend) post(myName(), "Ramène-moi : " + S.rmFriend + " suit mon trajet jusqu'à mon arrivée.", false, {}); render(); },
  "traf-sel"(el) { S.selTraf = el.dataset.id; const e = (S.traf || []).find(x => x.id === el.dataset.id); if (e) fly(e.at); render(); },
  "traf-close"() { S.selTraf = null; render(); },
  "poi-cat"(el) { S.poiCat[el.dataset.k] = !S.poiCat[el.dataset.k]; drawPoi(); render(); },
  "poi-sel"(el) { S.selPoi = el.dataset.id; const p = S.poi.find(x => x.id === el.dataset.id); if (p) fly(p.at); render(); },
  "plan-add"() { document.getElementById("f-plan").click(); },
  "plan-edit"(el) { const was = S.planEdit; S.planEdit = S.planEdit === el.dataset.id ? null : el.dataset.id; if (was && was !== S.planEdit) sendPlan(was); drawMarkers(); render(); },
  "plan-del"(el) { const p = S.plans.find(x => x.id === el.dataset.id); if (p && !p.local && S.orga) GR.emit(S.G, { k: "plandel", id: p.id }); else S.plans = S.plans.filter(x => x.id !== el.dataset.id); if (S.planEdit === el.dataset.id) S.planEdit = null; SESSION.save(); syncPlans(); drawMarkers(); render(); },
  floor(el) { S.floor = el.dataset.f; syncPlans(); render(); },
  "prog-place"() { S.progPlace = !S.progPlace; const t = document.getElementById("pg-t"), n = document.getElementById("pg-n"); const keep = [t && t.value, n && n.value]; render(); if (keep[0]) document.getElementById("pg-t").value = keep[0]; if (keep[1]) document.getElementById("pg-n").value = keep[1]; },
  "prog-ping"(el) { const it = S.prog.find(x => x.id === el.dataset.id); if (!it) return; post(myName(), "Rejoins-moi : " + it.title + " à " + it.t + ".", S.orga, { ping: true, at: it.at || undefined }); if (it.at && S.orga) { S.rallies.filter(r => r.name === it.title).forEach(r => GR.emit(S.G, { k: "rallydel", id: r.id })); GR.emit(S.G, { k: "rally", id: rid(), name: it.title, at: it.at }); drawMarkers(); } toast("Envoyé au groupe avec un ping.", "#ff2e93"); },
  "prog-go"(el) { const it = S.prog.find(x => x.id === el.dataset.id); startNav({ k: "point", at: it.at, name: it.title }); S.tab = "route"; render(); },
  "prog-del"(el) { GR.emit(S.G, { k: "progdel", id: el.dataset.id }); render(); },
  "gpx-in"() { document.getElementById("f-gpx").click(); },
  "gpx-out"() { gpxExport(); },
  photo() { document.getElementById("f-photo").click(); },
  "ph-all"() { PH.all = !PH.all; openPhoto(); },
  "ph-undo"() { PH.blurs.pop(); drawPhoto(); },
  "ph-send"() { if (needGroup()) return; const c = document.getElementById("ph-c"); const url = c.toDataURL("image/jpeg", .82); closeOvl(); PH = null; post(myName(), "Photo", S.orga, { img: url, at: S.realPos ? S.me.slice() : undefined }); S.tab = "fil"; render(); drawMarkers(); toast("Photo envoyée, chiffrée, floutée et sans métadonnées.", "#33e1ff"); },
  "ph-view"(el) { const m = S.feed.find(x => x.id === el.dataset.id); if (!m) return; const o = document.getElementById("ovl"); o.className = "on"; o.innerHTML = '<div class="ovl-in"><div class="row" style="justify-content:space-between"><span class="lbl">' + esc(m.who) + ' · ' + hhmm(m.t) + '</span><button class="chip" data-act="ovl-close">Fermer</button></div><img class="big" src="' + m.img + '" alt="Photo partagée par ' + esc(m.who) + '"></div>'; },
  "ovl-close"() { closeOvl(); },
  "play-voice"(el) { const m = S.feed.find(x => x.id === el.dataset.id); if (!m || !m.voice) return; if (m.voice.url) { try { new Audio(m.voice.url).play().catch(() => toast("Lecture impossible sur ce navigateur.", "#ff7a1f")); } catch (e) {} } else if (m.voice.tts && window.speechSynthesis) { const u = new SpeechSynthesisUtterance(m.voice.tts); u.lang = "fr-FR"; speechSynthesis.cancel(); speechSynthesis.speak(u); } else toast("« " + m.voice.tts + " »", "#33e1ff"); },
  "poll-tog"() { S.pollForm = !S.pollForm; render(); },
  vote(el) { const m = S.feed.find(x => x.id === el.dataset.id), i = +el.dataset.i; if (!m || !m.poll || m.poll.my === i) return; GR.emit(S.G, { k: "vote", id: m.id, i }); render(); },
  role(el) { const m = S.members.find(x => x.id === el.dataset.id); if (!m) return; GR.emit(S.G, { k: "role", pk: m.id, role: el.dataset.r }); drawMarkers(); },
  discreet() { S.discreet = !S.discreet; document.body.classList.toggle("discreet", S.discreet); render(); vib(80); },
  eco() { S.eco = !S.eco; document.body.classList.toggle("eco", S.eco); if (S.eco && S.pings === "3d") ACT.set({ dataset: { k: "pings", v: "markers" } }); render(); toast(S.eco ? "Économie de batterie : effets, 3D et animations coupés, mises à jour espacées." : "Économie de batterie désactivée.", "#33e1ff"); },
  "mode-perso"() { S.mode = "perso"; S.tab = "couches"; S.pick = null; S.edit = null; modeBtns(); drawRoutes(); drawMarkers(); syncPlans(); drawZones(); render(); },
  "mode-group"() { S.mode = "group"; S.tab = "groupe"; S.pick = null; modeBtns(); drawRoutes(); drawMarkers(); syncPlans(); drawZones(); render(); }
});
document.addEventListener("submit", e => {
  if (e.target.id === "prog-f") { const it = { id: rid(), t: document.getElementById("pg-t").value || "12:00", title: document.getElementById("pg-n").value.trim() || "Événement", at: null }; if (S.progPlace) { S.pick = { k: "prog", it }; document.body.classList.add("picking"); if (innerWidth < 760) setSheet("peek"); toast("Touche la carte à l'endroit de « " + it.title + " ».", "#33e1ff"); } else { GR.emit(S.G, Object.assign({ k: "prog" }, it)); render(); } }
  if (e.target.id === "poll-f") { const q = document.getElementById("pq").value.trim(), o = [1, 2, 3, 4].map(i => document.getElementById("po" + i).value.trim()).filter(Boolean); if (!q || o.length < 2) return toast("Une question et au moins deux réponses.", "#ff7a1f"); S.pollForm = false; post(myName(), q, S.orga, { poll: { q, o: o.map(t => ({ t, v: 0 })), my: -1 }, ping: S.orga }); }
});
document.addEventListener("input", e => {
  const id = e.target.dataset && e.target.dataset.planop; if (id) { const p = S.plans.find(x => x.id === id); p.op = +e.target.value / 100; try { map.setPaintProperty("plan-" + id, "raster-opacity", p.op); } catch (er) {} }
});
document.addEventListener("change", e => {
  const id = e.target.dataset && e.target.dataset.planfloor; if (id) { const p = S.plans.find(x => x.id === id); p.floor = e.target.value.trim().slice(0, 20) || "RDC"; if (!p.local && S.orga) sendPlan(id); SESSION.save(); syncPlans(); render(); }
});

/* ============ Notifications ============ */
/* Juste après une (re)connexion, le serveur renvoie les messages manqués :
   on ne notifie pas ce rattrapage, sauf ce qui porte une heure récente. */
let quietUntil = now() + 6000;
const fresh = t => t ? now() - t < 5 * MIN : now() > quietUntil;
function alertOut(g, title, body, tag, urgent) {
  if (PROF.notifOff) return;
  void notify(title, body, (g && g.gid ? g.gid + ":" : "") + tag, urgent);
}
const gTitle = g => "ESSAIM · " + (g && g.gname ? g.gname : "Groupe");
const msgText = m => m.img ? "Photo" : m.voice ? "Message vocal" : m.poll ? "Sondage : " + m.poll.q : m.txt;

/* ============ Nouveaux messages : bandeau en haut, touchable pour répondre ============ */
const mpTimers = {};
function msgPop(key, title, txt, orga, open) {
  if (S.discreet) { vib(60); return; }
  const box = document.getElementById("msgpop"); if (!box) return;
  let el = box.querySelector('[data-k="' + key + '"]');
  if (!el) { el = document.createElement("div"); el.dataset.k = key; box.prepend(el); while (box.children.length > 2) box.lastElementChild.remove(); }
  el.className = "mp cut" + (orga ? " orga" : ""); el.setAttribute("role", "button"); el.tabIndex = 0;
  el.innerHTML = '<span class="grow"><span class="who">' + esc(title) + '</span><span class="txt">' + esc(txt) + '</span></span><span class="rep">Répondre</span><span class="x" aria-label="Fermer">✕</span>';
  el.onclick = e => { el.remove(); clearTimeout(mpTimers[key]); if (!e.target.closest(".x")) open(); };
  el.onkeydown = e => { if (e.key === "Enter") el.click(); };
  clearTimeout(mpTimers[key]); mpTimers[key] = setTimeout(() => el.remove(), 8000);
  vib(40);
}
/* Ping et appel à l'aide : alarme sonore, forte vibration, grand écran. */
let actx = null;
// Les navigateurs n'autorisent le son qu'après un premier toucher : on prépare l'audio à ce moment-là.
addEventListener("pointerdown", () => { try { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); if (actx.state === "suspended") actx.resume(); } catch (e) {} }, { passive: true });
function beep() {
  if (!actx || S.discreet) return;
  const t0 = actx.currentTime;
  for (let i = 0; i < 3; i++) {
    const o = actx.createOscillator(), g = actx.createGain(), t = t0 + i * 0.32;
    o.type = "square"; o.frequency.value = i % 2 ? 660 : 880;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.25, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
    o.connect(g).connect(actx.destination); o.start(t); o.stop(t + 0.28);
  }
}
function ringPing(g, who, txt, help) {
  vib([400, 120, 400, 120, 400]); beep();
  if (S.discreet) return;
  const el = document.getElementById("pingflash"); if (!el) return;
  el.className = "on" + (help ? " help" : "");
  el.innerHTML = '<div class="pf-in cut glitch"><span class="lbl">' + (help ? "Besoin d'aide" : "Ping") + ' · ' + esc(g.gname) + '</span><div class="pf-who">' + esc(who) + '</div><p>' + esc(txt) + '</p><span class="btn p">Répondre</span></div>';
  el.onclick = () => { el.className = ""; clearTimeout(S.pfT); openFil(g.gid); };
  clearTimeout(S.pfT); S.pfT = setTimeout(() => { el.className = ""; }, 8000);
}
/* Ouvrir le fil d'un groupe (ou le chat d'un événement), clavier prêt. */
function openFil(gid) {
  if (gid && S.G.gid !== gid && S.groups.find(g => g.gid === gid)) switchG(gid);
  setTab("fil"); setTimeout(() => { const i = document.getElementById("feed-in"); if (i) i.focus(); }, 250);
}
function openEvChat() { if (!S.EV) return; S.tab = "ev-chat"; setSheet("half"); render(); setTimeout(() => { const i = document.getElementById("evchat-in"); if (i) i.focus(); }, 250); }
/* Toucher une notification système : on ouvre la bonne conversation. */
function openFromNotif(tag) {
  tag = String(tag || "");
  if (/^ev:[^:]+:(chat|orga)$/.test(tag)) return openEvChat();
  if (/^ev:/.test(tag)) { S.tab = S.EV ? "ev-infos" : "ev-list"; setSheet("half"); return render(); }
  if (/^medic|essaim-medic/.test(tag)) return ACT["go-medic"]();
  if (tag === "essaim-groupe") return openFil(S.G.gid);
  const [gid, what] = tag.split(":");
  if (what === "msg" || what === "ping") return openFil(gid);
  if (what === "sig") { if (S.groups.find(g => g.gid === gid) && S.G.gid !== gid) switchG(gid); return setTab("signaler"); }
  if (S.groups.find(g => g.gid === gid) && S.G.gid !== gid) switchG(gid);
}

/* ============ Groupe en vrai : réception des événements chiffrés ============ */
const nameOf = (g, pk) => pk === GR.me.signPk ? myName() : ((g.members.find(m => m.id === pk) || {}).name || "Membre");
const isOrgaPk = (g, pk) => GR.isOrga(g, pk);
function decorate(g) {
  const t = now();
  for (const m of g.members) {
    m.orga = m.id === g.orgaPk;
    m.role = g.roles[m.id] || "membre";
    m.muted = (g.muted || []).includes(m.id);
    m.paused = !m.pos || !(m.until > t);
    m.stale = !m.paused && t - (m.posT || 0) > 3 * MIN ? m.posT : false;
  }
}
function member(g, pk) {
  let m = g.members.find(x => x.id === pk);
  if (!m) { m = { id: pk, name: "Membre", hd: null }; g.members.push(m); }
  return m;
}
/* Ce que l'orga envoie aux nouveaux : l'état partagé du groupe. */
function snapState(g) {
  return {
    meta: { name: g.gname, kind: g.gkind, start: g.gStart, ends: g.groupEnds, approve: !!g.opts.approve, membersSignal: !!g.opts.membersSignal },
    route: g.route, notes: g.routeNotes, rallies: g.rallies.map(r => ({ id: r.id, name: r.name, at: r.at, by: r.by })),
    zones: g.zones.map(z => ({ id: z.id, name: z.name, poly: z.poly })), prog: g.prog, plans: [],
    roles: g.roles, muted: g.muted || [], banned: g.banned, trusted: g.trusted || []
  };
}
function hello(g) { if (g.empty || g.pending) return; GR.emit(g, Object.assign({ k: "hello", name: myName(), boxPk: GR.me.boxPk }, g.myContact && PROF.contact.trim() ? { contact: PROF.contact.trim() } : {})); }
function kickMember(pk, ban) {
  const m = S.members.find(x => x.id === pk); if (!m) return;
  if (!confirm((ban ? "Bannir " : "Exclure ") + m.name + " ? Une nouvelle clé sera envoyée aux autres membres." + (ban ? " Il ne pourra plus revenir." : ""))) return;
  GR.rekey(S.G, pk, ban, m.name, S.members.map(x => ({ pk: x.id, boxPk: x.boxPk })));
  S.selMem = null; render();
  toast(m.name + (ban ? " banni." : " exclu.") + " Nouvelle clé distribuée aux membres.", "#33e1ff");
}
function sendPlan(id) {
  const p = S.plans.find(x => x.id === id); if (!p || !S.orga) return;
  GR.emit(S.G, { k: "plan", id: p.id, name: p.name, floor: p.floor, url: p.url, op: p.op, c: p.c });
  toast("Plan envoyé au groupe.", "#33e1ff");
}
let stateT = 0;
/* Applique un événement (déjà déchiffré et vérifié) à un groupe. */
function applyEv(g, ev, from, mine) {
  ensureG(g);
  const who = nameOf(g, from), orga = isOrgaPk(g, from), live = g === S.G;
  switch (ev.k) {
    case "hello": {
      if (mine) break;
      if ((g.banned || []).some(b => b.pk === from)) break;
      const isNew = !g.members.find(m => m.id === from);
      const m = member(g, from);
      m.name = String(ev.name || "Membre").slice(0, 24); m.boxPk = ev.boxPk; m.contact = ev.contact ? String(ev.contact).slice(0, 80) : "";
      if (isNew) {
        sys(m.name + " a rejoint le groupe.", g); if (live) toast(m.name + " a rejoint le groupe.", "#33e1ff");
        if (GR.isOrga(g)) { clearTimeout(stateT); stateT = setTimeout(() => GR.emit(g, { k: "state", s: snapState(g) }), 800); }
      }
      break;
    }
    case "bye": {
      const m = g.members.find(x => x.id === from);
      if (m) {
        g.members = g.members.filter(x => x !== m); sys(m.name + " a quitté le groupe.", g);
        // Un membre parti ne doit plus rien lire : l'orga renouvelle la clé.
        if (!mine && g.orgaPk === GR.me.signPk) setTimeout(() => GR.rekey(g, "", false, "", g.members.map(x => ({ pk: x.id, boxPk: x.boxPk }))), 500);
      }
      break;
    }
    case "status": { if (mine) { S.myStatus = ev.st; break; } member(g, from).st = ev.st || null; break; }
    case "msg": {
      if (!mine && (g.muted || []).includes(from) && !orga) break;
      if (g.feed.find(x => x.id === ev.m.id)) break;
      const x = ev.m, m = { id: String(x.id), who, from, mine, orga, t: +x.t || now(), txt: String(x.txt || "").slice(0, 500), r: {}, rp: {} };
      if (x.ping) m.ping = true; if (x.st) m.st = x.st; if (Array.isArray(x.at)) m.at = x.at;
      if (typeof x.img === "string" && x.img.startsWith("data:image/")) m.img = x.img;
      if (x.voice && typeof x.voice.url === "string" && x.voice.url.startsWith("data:audio/")) m.voice = { url: x.voice.url, dur: +x.voice.dur || 1 };
      if (x.poll && Array.isArray(x.poll.o)) m.poll = { q: String(x.poll.q).slice(0, 100), o: x.poll.o.slice(0, 4).map(t => ({ t: String(t).slice(0, 40), v: 0 })), votes: {}, my: -1 };
      g.feed.push(m); if (g.feed.length > 500) g.feed.splice(0, g.feed.length - 500);
      const urgent = !mine && Date.now() - m.t < 5 * MIN && (m.ping || m.st === "help");
      if (urgent) ringPing(g, who, m.st === "help" ? who + " a besoin d'aide." : msgText(m), m.st === "help");
      if (!urgent && !mine && fresh(m.t) && !(g === S.G && S.tab === "fil" && S.sheet !== "peek" && document.visibilityState === "visible")) msgPop("g:" + g.gid, who + (S.groups.length > 1 || g !== S.G ? " · " + g.gname : ""), (m.ping ? "PING · " : m.st === "help" ? "AIDE · " : "") + msgText(m), m.orga, () => openFil(g.gid));
      if (!mine && fresh(m.t)) alertOut(g, gTitle(g), (m.ping ? "PING · " : m.st === "help" ? "AIDE · " : "") + who + " : " + msgText(m), m.ping || m.st === "help" ? "ping" : "msg", m.ping || m.st === "help");
      break;
    }
    case "react": {
      const m = g.feed.find(x => x.id === ev.id); if (!m || m.sys) break;
      m.rp = m.rp || {}; const L = m.rp[ev.r] = (m.rp[ev.r] || []).filter(p => p !== from); if (ev.on) L.push(from);
      m.r[ev.r] = L.length; if (mine) g.myReac[m.id + ev.r] = !!ev.on;
      break;
    }
    case "vote": {
      const m = g.feed.find(x => x.id === ev.id); if (!m || !m.poll || !m.poll.o[ev.i]) break;
      m.poll.votes[from] = ev.i; m.poll.o.forEach(o => o.v = 0); Object.values(m.poll.votes).forEach(i => { if (m.poll.o[i]) m.poll.o[i].v++; });
      m.poll.my = m.poll.votes[GR.me.signPk] ?? -1;
      break;
    }
    case "sig": {
      if (!SIG[ev.type] || g.signals.find(s => s.id === ev.id)) break;
      if (!orga && !g.opts.membersSignal) break;
      { const t0 = Math.min(+ev.t || now(), now()); g.signals.push({ id: ev.id, type: ev.type, at: ev.at, t: t0, exp: expiryAt(t0, now()), conf: 1, confs: [from], by: who, orga, from }); }
      if (!mine && live) toast(who + " a signalé : " + SIG[ev.type].w, SIG[ev.type].c);
      if (!mine && fresh(ev.t)) alertOut(g, gTitle(g), SIG[ev.type].w.toUpperCase() + " signalé par " + who + " · à " + fmtD(dist(ev.at, S.me)), "sig", ev.type === "gaz" || ev.type === "nasse");
      break;
    }
    case "sigconf": { const s = g.signals.find(x => x.id === ev.id); if (!s || s.confs.includes(from)) break; if (s.gones) s.gones = s.gones.filter(p => p !== from); s.confs.push(from); s.conf = s.confs.length; s.exp = confirmedExpiry(s.exp || expiryAt(s.t, now()), +ev.t || now(), now()); break; }
    case "siggone": {
      /* « Plus là » est un vote. Retiré tout de suite par l'auteur, l'orga ou un membre de confiance ;
         sinon il faut 2 votes, au moins aussi nombreux que les confirmations. */
      const s = g.signals.find(x => x.id === ev.id); if (!s) break;
      const drop = () => { g.signals = g.signals.filter(x => x.id !== ev.id); if (S.selSig === ev.id) S.selSig = null; };
      if (orga || from === s.from || (g.trusted || []).includes(from)) { drop(); break; }
      s.gones = s.gones || []; if (s.gones.includes(from)) break;
      s.gones.push(from); s.confs = (s.confs || []).filter(p => p !== from); s.conf = Math.max(1, s.confs.length);
      if (s.gones.length >= 2 && s.gones.length >= s.confs.length) drop();
      break;
    }
    case "trust": {
      g.trusted = (g.trusted || []).filter(p => p !== ev.pk); if (ev.on) g.trusted.push(ev.pk);
      sys(nameOf(g, ev.pk) + (ev.on ? " est maintenant de confiance." : " n'est plus marqué de confiance."), g);
      break;
    }
    case "state": {
      const s = ev.s; if (!s || !s.meta) break;
      Object.assign(g, { gname: s.meta.name, gkind: s.meta.kind, gStart: s.meta.start, groupEnds: s.meta.ends, opts: { approve: !!s.meta.approve, membersSignal: !!s.meta.membersSignal } });
      g.route = s.route || []; g.routeNotes = s.notes || ""; g.rallies = s.rallies || []; g.zones = (s.zones || []).map(z => Object.assign({ in: {} }, z)); g.prog = s.prog || [];
      g.roles = s.roles || {}; g.muted = s.muted || []; g.banned = s.banned || []; g.trusted = s.trusted || [];
      break;
    }
    case "pin": { const m = g.feed.find(x => x.id === ev.id); if (m) m.pin = !!ev.on; break; }
    case "route": { g.route = ev.coords; g.elev = null; if (!mine && fresh()) alertOut(g, gTitle(g), "Trajet modifié par " + who + ". Suis la nouvelle ligne.", "route"); break; }
    case "notes": { g.routeNotes = ev.txt; break; }
    case "rally": {
      g.rallies = g.rallies.filter(r => r.id !== ev.id); g.rallies.push({ id: ev.id, name: String(ev.name).slice(0, 60), at: ev.at, by: who });
      if (!mine && fresh()) alertOut(g, gTitle(g), ev.name === "Point de regroupement" ? "On se regroupe : touche pour voir le point de regroupement." : "Nouveau ralliement : " + String(ev.name).slice(0, 60), "rally", ev.name === "Point de regroupement");
      if (!mine && live && ev.name === "Point de regroupement") { toast("On se regroupe : itinéraire vers le point de regroupement.", "#ff2e93"); setTimeout(() => startNav({ k: "rally", id: ev.id }), 300); }
      break;
    }
    case "rallydel": { g.rallies = g.rallies.filter(r => r.id !== ev.id); break; }
    case "zone": { g.zones = g.zones.filter(z => z.id !== ev.id); g.zones.push({ id: ev.id, name: String(ev.name).slice(0, 60), poly: ev.poly, in: {} }); if (!mine && fresh()) alertOut(g, gTitle(g), "Nouvelle zone : " + String(ev.name).slice(0, 60) + ". Restez à l'intérieur.", "zone"); break; }
    case "zonedel": { g.zones = g.zones.filter(z => z.id !== ev.id); break; }
    case "prog": { g.prog = g.prog.filter(p => p.id !== ev.id); g.prog.push({ id: ev.id, t: String(ev.t).slice(0, 5), title: String(ev.title).slice(0, 60), at: ev.at || null }); if (!mine && fresh()) alertOut(g, gTitle(g), "Programme : " + String(ev.t).slice(0, 5) + " " + String(ev.title).slice(0, 60), "prog"); break; }
    case "progdel": { g.prog = g.prog.filter(p => p.id !== ev.id); break; }
    case "plan": {
      if (typeof ev.url !== "string" || !ev.url.startsWith("data:image/")) break;
      const old = g.plans.find(p => p.id === ev.id); const p = { id: ev.id, name: String(ev.name).slice(0, 40), floor: String(ev.floor).slice(0, 20), url: ev.url, op: old ? old.op : (+ev.op || .8), c: ev.c };
      g.plans = g.plans.filter(x => x.id !== ev.id); g.plans.push(p);
      if (live) syncPlans();
      break;
    }
    case "plandel": { g.plans = g.plans.filter(p => p.id !== ev.id); if (live) syncPlans(); break; }
    case "role": {
      if (!ROLES[ev.role]) break; g.roles[ev.pk] = ev.role;
      sys(nameOf(g, ev.pk) + " est maintenant " + ROLES[ev.role].toLowerCase() + ".", g);
      if (ev.pk === GR.me.signPk && live) toast("Tu es maintenant " + ROLES[ev.role].toLowerCase() + ".", "#ff2e93");
      break;
    }
    case "mute": {
      g.muted = (g.muted || []).filter(p => p !== ev.pk); if (ev.on) g.muted.push(ev.pk);
      sys(nameOf(g, ev.pk) + (ev.on ? " a été rendu muet par l'orga." : " peut de nouveau écrire."), g);
      break;
    }
    case "kick": {
      if (!ev.pk) { sys("Clé du groupe renouvelée par l'orga : l'ancien lien d'invitation ne marche plus.", g); break; }
      const nm = ev.name || nameOf(g, ev.pk);
      g.members = g.members.filter(m => m.id !== ev.pk);
      if (ev.ban && !g.banned.some(b => b.pk === ev.pk)) g.banned.push({ pk: ev.pk, name: nm });
      if (g.buddy === ev.pk) g.buddy = null;
      for (const k of ["m-" + ev.pk, "d-" + ev.pk]) { const mm = MK.get(k); if (mm) { mm.remove(); MK.delete(k); } }
      sys(nm + (ev.ban ? " a été banni : il ne pourra plus revenir." : " a été exclu.") + " Clé du groupe renouvelée : il ne peut plus rien lire.", g);
      break;
    }
    case "unban": { g.banned = g.banned.filter(b => b.pk !== ev.pk); break; }
    case "meta": { const s = ev.meta; Object.assign(g, { gname: s.name, gkind: s.kind, gStart: s.start, groupEnds: s.ends }); break; }
    case "ask": {
      if (!GR.isOrga(g) || mine) break;
      if (g.banned.some(b => b.pk === from)) { GR.deny(g, from); break; }
      if (g.members.find(m => m.id === from)) { GR.admit(g, from, ev.boxPk); break; }
      if (!g.reqs.find(q => q.pk === from)) { g.reqs.push({ pk: from, name: String(ev.name).slice(0, 24), boxPk: ev.boxPk }); if (live) { vib(120); toast(String(ev.name).slice(0, 24) + " demande à rejoindre le groupe.", "#33e1ff"); } alertOut(g, gTitle(g), String(ev.name).slice(0, 24) + " demande à rejoindre le groupe.", "ask"); }
      break;
    }
    case "admit": case "deny": { g.reqs = g.reqs.filter(q => q.pk !== ev.pk); break; }
    case "end": break;
  }
  decorate(g);
  if (live) { drawRoutes(); drawMarkers(); const busy = document.activeElement.matches("input,textarea");
    if (REC) renderQuick();
    else if (!busy || ["msg", "react", "vote"].includes(ev.k) && S.tab === "fil" && mine) render();
    else if (["msg", "react", "vote", "pin"].includes(ev.k) && (S.tab === "fil" || S.tab === "inbox")) renderSoft();
    else updTop(); }
}

const UI = {
  apply: applyEv,
  count(g, n) { g.devices = n; if (g === S.G && S.tab === "groupe" && S.sheet !== "peek" && !document.activeElement.matches("input,textarea")) render(); },
  pos(g, from, ev) {
    ensureG(g); if ((g.banned || []).some(b => b.pk === from)) return;
    const m = member(g, from);
    if (Array.isArray(ev.at) && ev.at.length === 2) { m.pos = ev.at; m.hd = typeof ev.hd === "number" ? ev.hd : null; m.posT = Math.min(+ev.t || now(), now()); m.until = +ev.until || 0; }
    decorate(g); if (g === S.G) { drawMarkers(); updTop(); }
  },
  posoff(g, from) { const m = g.members.find(x => x.id === from); if (m) { m.until = 0; decorate(g); if (g === S.G) drawMarkers(); } },
  gone(g, why) {
    const live = S.G === g || S.G.gid === g.gid;
    const txt = why === "kicked" ? "L'orga t'a retiré de « " + esc(g.gname) + " ». Le groupe a été effacé de ce téléphone."
      : why === "denied" ? "L'orga n'a pas accepté ta demande pour « " + esc(g.gname) + " »."
      : "« " + esc(g.gname) + " » est terminé. Positions, messages, trajets et signalements ont été effacés de ce téléphone.<br>Le serveur n'en avait jamais gardé de copie lisible.";
    if (live) showWiped(txt); else toast(txt.replace(/<br>/g, " ").replace(/&[a-z#0-9]+;/g, ""), "#33e1ff");
    alertOut(null, gTitle(g), why === "kicked" ? "L'orga t'a retiré du groupe." : why === "denied" ? "L'orga n'a pas accepté ta demande." : "Le groupe est terminé et a été effacé de ce téléphone.", "gone:" + g.gid);
    afterGone(g); sync3d();
  },
  admitted(g) { ensureG(g); sys("L'orga t'a accepté. Bienvenue.", g); alertOut(g, gTitle(g), "L'orga t'a accepté. Tu es dans le groupe.", "admit"); if (g === S.G) { toast("Tu es dans le groupe « " + g.gname + " ».", "#ff2e93"); render(); } },
  medic(a) {
    const mine = !!SESSION.data.myMedics[a.id];
    let x = S.medics.find(m => m.id === a.id);
    const isNew = !x;
    if (!x) { x = { id: a.id }; S.medics.push(x); }
    Object.assign(x, { at: a.at, t: a.t, note: a.note, status: a.status, mine, ext: !mine });
    if (a.status !== "open") x.resp = S.myResp[a.id] ? { name: "Toi", me: true } : { name: "Medic" }; else x.resp = null;
    if (a.status === "ok" && !x.okT) x.okT = now();
    if (isNew && !mine && a.status === "open") {
      const d = dist(a.at, S.me);
      if (PROF.medic && d < 1000) { vib([300, 120, 300]); toast("ALERTE MEDIC à " + fmtD(d) + " (hors groupe) : touche le bouton rouge.", "#ff3448"); alertOut(null, "ALERTE MEDIC · " + fmtD(d), (a.note || "Blessé signalé.") + " Touche pour y aller.", "medic:" + a.id, true); }
    }
    if (mine && x.lastSt !== a.status && a.status !== "open") alertOut(null, "ESSAIM · Ton alerte MEDIC", a.status === "enroute" ? "Un medic est en route." : a.status === "onsite" ? "Le medic est sur place." : "Le blessé est pris en charge.", "medic:" + a.id, true);
    x.lastSt = a.status;
    drawMarkers(); if (S.tab === "medic") render();
  },
  medicRm(id) { S.medics = S.medics.filter(m => m.id !== id); if (S.selMed === id) S.selMed = null; drawMarkers(); if (S.tab === "medic") render(); },
  online(on) { document.getElementById("net").classList.toggle("on", !on); if (on) quietUntil = now() + 6000; },
  other(f) { evOther(f); }
};
/* OPTS.groups : couche réseau de remplacement (démo hors ligne). */
const GR = OPTS.groups ? OPTS.groups(SESSION, UI) : new Groups(SESSION, UI);

/* Rejoindre avec une invitation (lien ou QR). */
function joinInvite(inv) {
  if (inv.e <= now()) return toast("Ce groupe est déjà terminé.", "#ff7a1f");
  const had = GR.findByInvite(inv); if (had) { switchG(had.gid); return toast("Tu es déjà dans ce groupe.", "#33e1ff"); }
  const g = ensureG(GR.join(inv, Object.assign(groupDefaults(), { gname: inv.n || "Groupe", gStart: now(), myContact: PROF.contactDefault && !!PROF.contact.trim(),
    feed: [{ id: "sys" + now(), who: "ESSAIM", sys: true, t: now(), txt: inv.w ? "Demande envoyée à l'orga. Tu verras le groupe dès qu'il t'aura accepté." : "Tu as rejoint le groupe. Tout sera effacé à la fin.", r: {} }] })));
  if (!g.pending) hello(g);
  switchG(g.gid);
  toast(inv.w ? "Demande envoyée à l'orga de « " + g.gname + " »." : "Tu as rejoint « " + g.gname + " ».", "#ff2e93");
}

/* Position : envoi chiffré à chaque groupe où le partage est actif. */
let lastSave = 0;
function onMoved() {
  if (!S.wxAt || dist(S.wxAt, S.me) > 5000 || !S.wxGps) { S.wxGps = true; weatherT = now(); loadWeather(); }
  SESSION.data.last = S.me.slice(); if (now() - lastSave > 60000) { lastSave = now(); SESSION.save(); }
  GR.medicWatch(S.me); pushPos();
}
function pushPos() {
  const t = now();
  for (const g of S.groups) {
    const sh = g.share; if (!sh || !sh.on || g.pending) continue;
    if (sh.until <= t) { g.share = { on: false }; GR.shareOff(g); if (g === S.G) { toast("Ton partage de position a expiré.", "#33e1ff"); render(); } alertOut(g, gTitle(g), "Ton partage de position a expiré.", "share"); continue; }
    if (!S.realPos) continue;
    const L = g.lastPos;
    if (L && dist(L.at, S.me) < 8 && t - L.t < 20000) continue;
    g.lastPos = { at: S.me.slice(), t };
    GR.sharePos(g, S.me.slice(), S.realPos ? Math.round(S.hd) : null, sh.until);
  }
}
let weatherT = now();

/* Appli native : GPS par l'observateur du téléphone. Il passe en arrière-plan
   (notification permanente sur Android) dès qu'un partage est actif. */
let nativeFirst = true;
function nativeGps() {
  const bg = S.groups.some(g => g.share && g.share.on && !g.pending);
  S.watch = 1;
  watchPosition(bg, f => {
    const nw = [f.lng, f.lat];
    if (f.heading != null) S.hd = f.heading; else if (dist(S.me, nw) > 2) S.hd = bearing(S.me, nw);
    S.me = nw; S.realPos = true; onMoved(); drawMarkers();
    if (nativeFirst) { nativeFirst = false; fly(S.me); render(); }
  }, () => { S.realPos = false; S.watch = null; toast("Position refusée. Autorise la localisation d'ESSAIM dans les réglages du téléphone.", "#ff7a1f"); render(); }).catch(() => {});
}

/* Écran gardé allumé tant qu'on partage sa position (sauf en éco batterie).
   Une appli web s'arrête quand l'écran s'éteint ou qu'on la quitte : c'est le
   seul moyen, sans appli native, de continuer à envoyer sa position. */
let wakeLock = null, wakeAsk = false;
async function keepAwake() {
  if (isNative) { if (S.watch != null) nativeGps(); return; }
  const want = !S.eco && document.visibilityState === "visible" && S.groups.some(g => g.share && g.share.on && !g.pending);
  if (wakeAsk) return;
  wakeAsk = true;
  try {
    if (want && !wakeLock && navigator.wakeLock) { wakeLock = await navigator.wakeLock.request("screen"); wakeLock.addEventListener("release", () => { wakeLock = null; }); }
    else if (!want && wakeLock) { const w = wakeLock; wakeLock = null; await w.release(); }
  } catch (e) { wakeLock = null; }
  wakeAsk = false;
}
/* Retour sur l'appli : on vérifie la connexion, on rattrape les messages
   (le serveur renvoie ceux qu'on a manqués) et on renvoie sa position. */
function onResume() {
  GR.net.wake();
  for (const g of S.groups) g.lastPos = null;
  if (S.realPos && !isNative && navigator.geolocation) navigator.geolocation.getCurrentPosition(p => { S.me = [p.coords.longitude, p.coords.latitude]; onMoved(); drawMarkers(); }, () => {}, { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 });
  pushPos(); keepAwake(); render();
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") onResume(); });
onAppResume(onResume);
addEventListener("pageshow", () => GR.net.wake());

/* ============ Boucle : expirations et rafraîchissements ============ */
let simN = 0;
setInterval(() => {
  simN++;
  v3Tick();
  const t = now();
  for (const g of [...S.groups]) {
    if (g.groupEnds <= t) { GR.forget(g); UI.gone(g, "closed"); continue; }
    ensureG(g);
    const before = g.signals.length; g.signals.forEach(s => { if (!s.exp) s.exp = expiryAt(s.t, t); }); g.signals = g.signals.filter(s => isAlive(s, t));
    if (g === S.G && g.signals.length !== before && S.tab === "signaler") render();
    decorate(g);
  }
  pushPos(); keepAwake(); crowdTick(); if (simN % 20 === 0) { renderEvBanner(); evReminders(); registerPush(); }
  const mb = S.medics.length; S.medics = S.medics.filter(a => !(a.status === "ok" && t - (a.okT || 0) > 180000) && t - a.t < 90 * MIN); if (mb !== S.medics.length && S.tab === "medic") render();
  if (t - weatherT > 15 * MIN) { weatherT = t; loadWeather(); }
  else if (S.light === "auto" && S.wx && dayNow() !== S.isDay) applyAmb();
  drawMarkers();
  if (S.tab === "groupe" && simN % 4 === 0 && !document.activeElement.matches("input,textarea")) render();
}, 1500);

/* ============ Événement public (manif globale) et administration ============
   Un événement public n'est PAS chiffré : tout ce qui y est publié se lit par
   tous les participants, police comprise. Le serveur le garde en mémoire
   jusqu'à sa fin, puis l'efface. */
S.evs = []; S.EV = null; S.adminOk = null; S.nonce = null; S.adminList = null; S.newAdminPw = null;
S.userOk = null; S.userBusy = false; S.userPending = null; S.userForm = null; S.userList = null; S.pendingSlug = OPTS.slug || null;
const evPid = id => C.eventParticipantId(SESSION.data.id, id);
/* Signalement d'un participant en sourdine : seulement dans la liste « à confirmer »,
   pas sur la carte ni en alerte, tant que 2 autres ne l'ont pas confirmé. */
const evSigVis = s => !s.pending || isEvAdmin() || (S.EV && s.pid === evPid(S.EV.id));
const evSend = f => GR.net.frame(f);
const isEvAdmin = () => !!S.adminOk || !!(S.EV && S.EV.full && S.EV.full.mine);

function evOther(f) {
  switch (f.t) {
    case "hi": {
      S.nonce = f.nonce; if (f.vapid) S.vapid = f.vapid; S.pushSig = null; setTimeout(registerPush, 500);
      const A = SESSION.data.admin;
      if (A && A.sk) evSend({ t: "admin", id: A.id, sig: C.signText(A.sk, C.adminChallenge(f.nonce)) });
      if (S.EV) evSend({ t: "evjoin", id: S.EV.id, pid: evPid(S.EV.id) });
      const U = SESSION.data.user;
      if (U && U.sk) evSend({ t: "userlogin", id: U.id, sig: C.signText(U.sk, C.userChallenge(f.nonce)) });
      const known = Object.keys(SESSION.data.going || {}).concat(S.EV ? [S.EV.id] : []).slice(0, 50);
      if (known.length) evSend({ t: "evknow", ids: known });
      if (S.pendingSlug) evSend({ t: "evfind", slug: S.pendingSlug });
      return;
    }
    case "userok": {
      const P = S.userPending, was = S.userOk;
      if (P && P.id === f.id) { SESSION.data.user = { id: P.id, pk: P.pk, sk: P.sk }; SESSION.save(); toast(P.mode === "reg" ? "Pseudo « " + f.id + " » réservé. Tu peux créer des événements publics." : P.mode === "pw" ? "Code changé." : "Connecté au compte « " + f.id + " ».", "#ff2e93"); }
      S.userOk = { id: f.id }; S.userBusy = false; S.userPending = null; S.userForm = null;
      if (!was || P) { render(); if (S.scr) renderScr(); }
      return;
    }
    case "userout": {
      S.userOk = null; S.userBusy = false;
      if (f.why !== "logout") { delete SESSION.data.user; SESSION.save(); toast(f.why === "banned" ? "Ton compte organisateur a été suspendu par l'équipe ESSAIM." : "Compte organisateur supprimé.", "#ff7a1f"); }
      render(); if (S.scr) renderScr();
      return;
    }
    case "users": { S.userList = f.list; render(); return; }
    case "evfound": {
      S.pendingSlug = null;
      setTimeout(() => ACT["ev-view"]({ dataset: { id: f.id } }), 200);
      return;
    }
    case "evlisted": {
      const e = S.evs.find(x => x.id === f.id);
      alertOut(null, "ESSAIM", "Ton événement « " + (e ? e.title : "") + " » est maintenant public : 15 personnes l'ont rejoint.", "ev:" + f.id + ":listed", true);
      toast("Ton événement est maintenant public.", "#ff2e93");
      return;
    }
    case "adminok": { const was = S.adminOk; S.adminOk = { id: f.id, root: f.root }; if (S.adminOk.root) evSend({ t: "adminlist" }); if (!was) toast("Connecté en admin : " + f.id + (f.root ? " (racine)" : "") + ".", "#ff2e93"); render(); return; }
    case "admins": { S.adminList = f.list; render(); return; }
    case "evs": {
      S.evs = f.list;
      if (S.evOpenAfter && f.list.find(e => e.id === S.evOpenAfter)) { const id = S.evOpenAfter; S.evOpenAfter = null; evJoin(id, true); S.tab = "ev-org"; render(); }
      if (S.EV && !f.list.find(e => e.id === S.EV.id)) evGone(S.EV.id);
      renderEvBanner(); updTop(); if ((S.tab || "").startsWith("ev-") || S.tab === "admin") render();
      return;
    }
    case "evstate": case "evmeta": {
      if (!S.EV || S.EV.id !== f.ev.id) return;
      const first = !S.EV.full; S.EV.full = f.ev; drawEv(); drawMarkers();
      if (first && f.ev.route.length > 1) { const b = new maplibregl.LngLatBounds(); f.ev.route.forEach(p => b.extend(p)); try { map.fitBounds(b, { padding: 80, maxZoom: 16, duration: 900 }); } catch (e) {} }
      if (!first && f.t === "evmeta") alertOut(null, "ESSAIM · " + f.ev.title, "L'événement a été mis à jour par l'orga.", "ev:" + f.ev.id + ":meta");
      if ((S.tab || "").startsWith("ev-")) render();
      return;
    }
    case "evmsg": {
      if (!S.EV || !S.EV.full || S.EV.id !== f.id) return;
      S.EV.full.chat.push(f.m); if (S.EV.full.chat.length > 300) S.EV.full.chat.shift();
      if (f.m.pid !== evPid(f.id)) {
        if (!(S.tab === "ev-chat" && S.sheet !== "peek")) msgPop("ev:" + f.id, f.m.who + (f.m.admin ? " · orga" : "") + " · " + S.EV.full.title, f.m.txt, f.m.admin, openEvChat);
        if (f.m.admin) { alertOut(null, "ESSAIM · " + S.EV.full.title, "ORGA : " + f.m.txt, "ev:" + f.id + ":orga", true); }
        else alertOut(null, "ESSAIM · " + S.EV.full.title, f.m.who + " : " + f.m.txt, "ev:" + f.id + ":chat");
      }
      if (S.tab === "ev-chat" || S.tab === "inbox") renderSoft(); else updTop();
      return;
    }
    case "evdelmsg": { if (S.EV && S.EV.full && S.EV.id === f.id) { S.EV.full.chat = S.EV.full.chat.filter(m => m.id !== f.mid); if (S.tab === "ev-chat" || S.tab === "ev-mod") render(); } return; }
    case "evsigs": {
      if (!S.EV || !S.EV.full || S.EV.id !== f.id) return;
      const old = new Set(S.EV.full.sigs.map(s => s.id)); S.EV.full.sigs = f.sigs; drawMarkers();
      f.sigs.filter(s => !old.has(s.id) && evSigVis(s)).forEach(s => { const d = dist(S.me, s.at); if (d < 1500) { toast("PUBLIC · " + SIG[s.type].w + " à " + fmtD(d), SIG[s.type].c); alertOut(null, "ESSAIM · " + S.EV.full.title, SIG[s.type].w.toUpperCase() + " signalé (public) à " + fmtD(d), "ev:" + f.id + ":sig", s.type === "gaz" || s.type === "nasse"); } });
      if (S.tab === "ev-sig" || S.tab === "ev-mod") render();
      return;
    }
    case "evmuffled": {
      if (!S.EV || S.EV.id !== f.id) return;
      S.EV.muffled = f.on;
      toast(f.on ? "Plusieurs de tes signalements ont été démentis : tes signalements attendront 2 confirmations, et tes « plus là » ne comptent plus." : "Tes signalements comptent de nouveau normalement.", f.on ? "#ff8a96" : "#33e1ff");
      if (S.tab === "ev-sig") render();
      return;
    }
    case "evwatch": { if (S.EV && S.EV.id === f.id) { S.EV.watch = f.list; if (S.tab === "ev-mod") render(); } return; }
    case "evheat": { if (S.EV && S.EV.id === f.id) { S.EV.heat = f.cells; drawEv(); if (S.tab === "ev-crowd") render(); } return; }
    case "evcreated": { S.evOpenAfter = f.id; return; }
    case "evpreview": { if (S.evPvId !== f.ev.id) return; const first = !S.evPv; S.evPv = f.ev; drawEv(); drawMarkers(); if (first) evFit(f.ev.route); if (S.tab === "ev-view") render(); return; }
    case "evended": { if (S.EV && S.EV.id === f.id) { toast("L'événement « " + (S.EV.full ? S.EV.full.title : "") + " » est terminé. Tout a été effacé.", "#33e1ff"); evGone(f.id); } return; }
    case "err": {
      if (S.userBusy) {
        S.userBusy = false; S.userTyped = S.userPending ? S.userPending.id : S.userTyped; S.userPending = null;
        S.userErr = f.code === "taken" ? "Ce pseudo est déjà pris, ou réservé. Choisis-en un autre." : f.code === "locked" ? "Trop d'essais : ce compte est bloqué pour l'instant. Réessaie dans 15 min." : f.code === "banned" ? "Ce compte a été suspendu par l'équipe ESSAIM." : f.code === "limit" ? "Trop de pseudos réservés depuis ce téléphone. Réessaie plus tard." : "Pseudo ou code incorrect.";
        toast(S.userErr, "#ff7a1f");
        if (f.code === "banned" || f.code === "forbidden") { delete SESSION.data.user; SESSION.save(); }
        if (S.scr) renderScr(); return;
      }
      if (S.pendingSlug && f.code === "unknown") { S.pendingSlug = null; toast("Événement introuvable : il est terminé, supprimé, ou pas encore publié.", "#ff7a1f"); return; }
      if (now() - (S.createTry || 0) < 4000 && ["too-fast", "limit", "taken", "forbidden"].includes(f.code)) {
        S.createTry = 0;
        toast(f.code === "too-fast" ? "Une création toutes les 10 min : réessaie un peu plus tard." : f.code === "limit" ? "Limite atteinte : 3 événements à venir par compte." : f.code === "taken" ? "Cette adresse de lien est déjà prise. Choisis-en une autre." : "Il faut un compte organisateur pour créer un événement.", "#ff7a1f");
        return;
      }
      if (f.code === "taken") { toast("Cette adresse de lien est déjà prise. Choisis-en une autre.", "#ff7a1f"); return; }
      if (f.code === "too-fast") toast("Doucement : attends quelques secondes avant de republier.", "#ff7a1f");
      else if (f.code === "muted") toast("L'orga t'a rendu muet dans cet événement.", "#ff7a1f");
      else if (f.code === "forbidden" && (S.adminBusy || S.tab === "admin")) { S.adminBusy = false; toast("Refusé : identifiant ou mot de passe admin incorrect, ou droit insuffisant.", "#ff7a1f"); }
      return;
    }
  }
}
/* Rappel 30 min avant un événement où l'on a dit « je participe ». */
const goNotified = {};
function evReminders() {
  const t = now();
  for (const e of S.evs) {
    if (e.draft || !iGo(e.id) || goNotified[e.id]) continue;
    if (e.start - t <= 30 * MIN && e.start - t > -10 * MIN) { goNotified[e.id] = true; toast("« " + e.title + " » commence à " + hhmm(e.start) + ".", "#ff2e93"); alertOut(null, "ESSAIM · " + e.title, "Ça commence à " + hhmm(e.start) + ". Touche pour voir la fiche et le tracé.", "ev:" + e.id + ":start", true); }
  }
  // Les événements terminés sortent de la liste « je participe ».
  const g = SESSION.data.going || {}; let ch = false; for (const id in g) if (!S.evs.find(e => e.id === id) && S.evs.length) { delete g[id]; ch = true; } if (ch) SESSION.save();
}
/* Notifications « appli fermée » (version web) : on donne au serveur l'adresse de
   notification de ce navigateur et les salons à surveiller (identifiants opaques). */
async function registerPush() {
  if (isNative || !S.vapid || PROF.notifOff) return;
  const rooms = GR.roomIds(), cells = PROF.medic ? GR.net.medicCells : [], sig = rooms.join(",") + "|" + cells.join(",");
  if (sig === S.pushSig) return;
  const sub = await pushSubscription(S.vapid); if (!sub) return;
  if (GR.net.frame({ t: "pushsub", sub, rooms, cells })) S.pushSig = sig;
}
function evGone(id) {
  if (!S.EV || S.EV.id !== id) return;
  S.EV = null; drawEv(); drawMarkers(); renderEvBanner();
  if ((S.tab || "").startsWith("ev-") && S.tab !== "ev-list") { S.tab = S.adminOk && ["ev-org", "ev-mod"].includes(S.tab) ? "admin" : "ev-list"; } render();
}
function evJoin(id, quiet) {
  const e = S.evs.find(x => x.id === id); if (!e) return;
  if (!quiet && !(e.draft && isEvAdmin()) && !confirm("« " + e.title + " » est un événement PUBLIC.\n\nTout ce que tu y publies (messages, signalements) est lisible par tous les participants, police comprise. Ton groupe, lui, reste chiffré et privé.\n\nRejoindre ?")) return;
  if (S.EV && S.EV.id !== id) evSend({ t: "evleave", id: S.EV.id });
  S.EV = { id, full: null, heat: [], helping: false, lastCell: null, cellT: 0, joinedAt: now() };
  evSend({ t: "evjoin", id, pid: evPid(id) }); renderEvBanner();
  S.tab = "ev-infos"; setSheet("half"); render();
}
function evLeave() {
  if (!S.EV) return; const id = S.EV.id;
  evSend({ t: "evcell", id, cell: null }); evSend({ t: "evleave", id });
  S.EV = null; drawEv(); drawMarkers(); S.tab = "menu"; renderEvBanner(); render();
}
/* Bandeau « ÉVÉNEMENT EN COURS », tant qu'on ne l'a pas rejoint. */
function renderEvBanner() {
  const el = document.getElementById("evbar"); if (!el) return;
  const t = now(), L = S.evs.filter(e => !e.draft && evClose(e) && e.ends > t && e.start - t < 7 * 24 * 3600_000 && (!S.EV || S.EV.id !== e.id)).sort((a, b) => a.start - b.start);
  el.innerHTML = L.slice(0, 2).map(e => '<button class="evb cut" data-act="ev-view" data-id="' + esc(e.id) + '"><span class="evd"></span><span class="grow"><span class="lbl">' + (e.start <= t ? "Événement en cours" : "À venir · " + evWhen(e.start)) + '</span><span class="nm">' + esc(e.title) + '</span><span class="coord">' + evCount(e) + ' · PUBLIC</span></span><span class="chip">Voir</span></button>').join("");
}
/* Un événement public ne s'affiche qu'à moins de 20 km de son lieu central.
   Le filtre se fait ici, sur le téléphone : ta position ne part pas au serveur. */
const evClose = e => !e.at || dist(S.me, e.at) <= EV_RADIUS_KM * 1000;
const evShownTo = e => evClose(e) || isEvAdmin() || (S.EV && S.EV.id === e.id) || iGo(e.id);
const evWhere = e => (e.city ? esc(e.city.toUpperCase()) : "") + (e.at ? (e.city ? " · " : "") + "À " + fmtD(dist(S.me, e.at)).toUpperCase() : "");
/* « aujourd'hui 14:00 », « demain 14:00 », « sam. 30 nov. 14:00 » */
function evWhen(t) {
  const d = new Date(t), a = new Date(); a.setHours(0, 0, 0, 0); const j = Math.round((new Date(d).setHours(0, 0, 0, 0) - a) / 86400000);
  return (j === 0 ? "aujourd'hui " : j === 1 ? "demain " : d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " ") + hhmm(t);
}
const dateVal = t => { const d = new Date(t); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
const timeVal = t => new Date(t).toTimeString().slice(0, 5);
function readWhen(dId, tId) { const [y, m, dd] = ((document.getElementById(dId) || {}).value || dateVal(now())).split("-").map(Number), [hh, mm] = ((document.getElementById(tId) || {}).value || "14:00").split(":").map(Number); return +new Date(y, m - 1, dd, hh, mm); }

/* ---------- Carte : trajet, ralliements, signalements publics, cortège ---------- */
function addEvLayers() {
  if (map.getSource("ev-route")) return;
  map.addSource("ev-route", { type: "geojson", data: fc0() });
  map.addSource("ev-heat", { type: "geojson", data: fc0() });
  map.addLayer({ id: "ev-heat", type: "fill", source: "ev-heat", paint: { "fill-color": "#bb8cff", "fill-opacity": ["interpolate", ["linear"], ["get", "n"], 5, .14, 30, .32, 100, .5] } }, "route-glow");
  map.addLayer({ id: "ev-heat-line", type: "line", source: "ev-heat", paint: { "line-color": "#bb8cff", "line-width": 1, "line-opacity": .6 } }, "route-glow");
  map.addLayer({ id: "ev-route-glow", type: "line", source: "ev-route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ff2e93", "line-width": 14, "line-blur": 9, "line-opacity": .3 } }, "route-glow");
  map.addLayer({ id: "ev-route", type: "line", source: "ev-route", layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": "#ff74b9", "line-width": 5, "line-dasharray": [2, 1.2] } }, "route-glow");
  drawEv();
}
if (map.loaded()) addEvLayers(); else map.on("load", addEvLayers);
/* Fiche consultée sans rejoindre : on montre son tracé tant qu'elle est ouverte. */
function evShown() { if (S.tab === "ev-view" && S.evPv && (!S.EV || S.EV.id !== S.evPv.id)) return S.evPv; return S.EV && S.EV.full; }
function evFit(route) { if (!route || route.length < 2) return; const b = new maplibregl.LngLatBounds(); route.forEach(p => b.extend(p)); try { map.fitBounds(b, { padding: { top: 120, bottom: 160, left: 40, right: innerWidth >= 760 && S.sheet !== "peek" ? 470 : 40 }, maxZoom: 16, duration: 900 }); } catch (e) {} }
function drawEv() {
  if (!map.getSource("ev-route")) return;
  const F = evShown();
  setData("ev-route", { type: "FeatureCollection", features: F && F.route.length > 1 ? [lineF(F.route)] : [] });
  const cells = S.EV ? (S.EV.heat || []).map(([c, n]) => { const b = crowdCellBox(c); return b ? { type: "Feature", properties: { n }, geometry: { type: "Polygon", coordinates: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]]] } } : null; }).filter(Boolean) : [];
  setData("ev-heat", { type: "FeatureCollection", features: cells });
}
function drawEvMarkers() {
  const F = evShown(); if (!F) return;
  const three = S.pings === "3d", t = now();
  F.rallies.forEach(r => mk("er-" + r.id, E("mk-r" + (three ? " chip3d" : ""), '<b></b><div class="mk-tag"><span class="lbl" style="color:#ff74b9">' + esc(r.name) + '</span><span class="coord">PUBLIC</span></div>', () => { S.tab = "ev-infos"; setSheet("half"); render(); }), r.at));
  F.sigs.filter(s => s.exp > t && evSigVis(s)).forEach(s => {
    const d = SIG[s.type], old = s.exp - t < 4 * MIN ? " old" : "";
    mk("es-" + s.id, E("mk-s" + old + (three ? " chip3d" : ""), '<div class="hd" style="background:' + d.c + '">' + svg(s.type) + '</div><div class="st" style="background:' + d.c + '"></div><div class="dm" style="background:' + d.c + '"></div><div class="w" style="color:' + (three ? d.c : "#f3edf6") + '">' + d.w + ' · PUBLIC</div>', () => { S.tab = "ev-sig"; S.selEvSig = s.id; setSheet("half"); render(); }), s.at, { anchor: three ? "center" : "bottom" });
  });
}
/* Carte du cortège : seulement sa case de ~150 m, toutes les 30 s, si on l'a choisi. */
function crowdTick() {
  const E2 = S.EV; if (!E2 || !E2.helping || !S.realPos) return;
  const cell = crowdCell(S.me[0], S.me[1]), t = now();
  if (cell !== E2.lastCell || t - E2.cellT > 60000) { E2.lastCell = cell; E2.cellT = t; evSend({ t: "evcell", id: E2.id, cell }); }
}
/* ---------- Vues ---------- */
const evWarn = '<p class="coord" style="margin:0 0 12px;color:#ff8a96">PUBLIC · LISIBLE PAR TOUS LES PARTICIPANTS, POLICE COMPRISE. NE DONNE NI NOM NI DÉTAIL QUI T\'IDENTIFIE.</p>';
function evNeed() { return !S.EV ? '<p class="mut">Tu n\'as rejoint aucun événement.</p>' : !S.EV.full ? '<p class="mut">Chargement de l\'événement…</p>' : ""; }
const evCount = e => (e.going || 0) + " PARTICIPE" + ((e.going || 0) > 1 ? "NT" : "") + (e.n ? " · " + e.n + " CONNECTÉ" + (e.n > 1 ? "S" : "") : "");
const iGo = id => !!(SESSION.data.going || {})[id];
function evGoBtn(e, sm) { return '<button class="btn ' + (iGo(e.id) ? "on" : "p") + (sm ? " sm" : "") + '" data-act="ev-go" data-id="' + esc(e.id) + '">' + (iGo(e.id) ? "Je participe ✓" : "Je participe") + '</button>'; }
Object.assign(VIEWS, {
  "ev-list"() {
    const t = now(), L = S.evs.filter(e => e.ends > t && !e.draft && evShownTo(e)).sort((a, b) => a.start - b.start);
    const on = L.filter(e => e.start <= t), next = L.filter(e => e.start > t), go = L.filter(e => iGo(e.id) || (S.EV && S.EV.id === e.id));
    const mine = S.userOk ? S.evs.filter(e => e.ends > t && e.owner === S.userOk.id).sort((a, b) => a.start - b.start) : [];
    const seg = S.evSeg || (on.length ? "on" : "next"), list = seg === "on" ? on : seg === "next" ? next : go;
    const tabs = [["on", "En cours", on.length], ["next", "À venir", next.length], ["go", "Je participe", go.length], ["mine", "Les miens", mine.length]];
    let h = '<div class="segs sub" role="tablist">' + tabs.map(([k, n, c]) => '<button role="tab" aria-selected="' + (seg === k) + '" class="' + (seg === k ? "on" : "") + '" data-act="ev-seg" data-k="' + k + '">' + n + '<span class="k">' + c + '</span></button>').join("") + '</div>';
    const card = e => {
      const live = e.start <= t, joined = S.EV && S.EV.id === e.id, d = new Date(e.start);
      const dt = live ? '<span class="d2">EN<br>COURS</span><span class="d3">→ ' + hhmm(e.ends) + '</span>'
        : '<span class="d1">' + d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "") + '</span><span class="d2">' + d.getDate() + '</span><span class="d1">' + d.toLocaleDateString("fr-FR", { month: "short" }).replace(".", "") + '</span><span class="d3">' + hhmm(e.start) + '</span>';
      return '<div class="evk' + (live ? " on" : "") + (joined ? " act" : "") + '"><div class="dt">' + dt + '</div><div class="bd"><h3>' + esc(e.title) + '</h3>' +
        '<p class="coord" style="margin:0">' + (evWhere(e) || "LIEU NON PRÉCISÉ") + (joined ? ' · <span style="color:#33e1ff">● REJOINT</span>' : "") + (!evClose(e) ? " · HORS ZONE" : "") + (e.draft ? " · BROUILLON" : "") + '</p>' +
        (e.desc ? '<p style="margin:6px 0 0;font-size:14px;color:var(--mut)">' + esc(e.desc.slice(0, 110)) + (e.desc.length > 110 ? "…" : "") + '</p>' : "") +
        '<p class="data" style="margin:6px 0 0;color:#ff74b9;font-size:13px">' + evCount(e) + '</p>' +
        '<div class="row">' + (joined ? '<button class="btn p sm" data-act="sub" data-k="ev-infos">Ouvrir</button>' : '<button class="btn g sm" data-act="ev-view" data-id="' + esc(e.id) + '">Voir</button>') + evGoBtn(e, true) + '</div></div></div>';
    };
    if (seg === "mine") {
      if (!S.userOk) return h + '<div class="card"><p class="nm" style="margin:0 0 6px">Organise ton propre événement</p><p style="margin:0 0 12px;font-size:14px">Crée ta manif, ta marche ou ton rassemblement, avec trajet, horaires et infos, puis partage-le par lien ou QR code. Il faut un compte organisateur : un pseudo et un code à 6 chiffres, sans email ni numéro.</p><button class="btn p sm" data-act="u-start">Réserver un pseudo</button><button class="btn g sm" style="margin-left:6px" data-act="u-start">J\'ai déjà un compte</button></div>';
      h += '<button class="btn p" style="width:100%;margin-bottom:12px" data-act="sub" data-k="ev-new">+ Créer un événement</button>';
      h += mine.map(e => {
        const st = e.draft ? '<span class="badge">BROUILLON</span>' : e.listed ? '<span class="badge ok">● PUBLIC</span>' : '<span class="badge" style="color:#ff74b9">NON LISTÉ</span>';
        const gauge = !e.draft && !e.listed ? '<p class="coord" style="margin:6px 0 0">PUBLIC À 15 : ' + (e.regGoing || 0) + ' COMPTE' + ((e.regGoing || 0) > 1 ? "S" : "") + ' « JE PARTICIPE » · ' + e.n + ' CONNECTÉ' + (e.n > 1 ? "S" : "") + '</p><div style="height:4px;background:var(--s3);margin-top:6px"><div style="height:4px;width:' + Math.min(100, Math.round(Math.max(e.regGoing || 0, e.n) / 15 * 100)) + '%;background:var(--mag)"></div></div>' : "";
        return '<div class="card" style="margin-bottom:8px"><div class="row" style="justify-content:space-between;flex-wrap:nowrap;align-items:flex-start"><div style="min-width:0"><span class="nm" style="font-size:16px">' + esc(e.title) + '</span><p class="coord" style="margin:4px 0 0">' + (e.start <= t ? "EN COURS" : evWhen(e.start).toUpperCase()) + (e.city ? " · " + esc(e.city).toUpperCase() : "") + ' · ' + e.going + ' PARTICIPENT</p></div>' + st + '</div>' + gauge +
          '<div class="row" style="margin-top:10px"><button class="btn p sm" data-act="adm-org" data-id="' + esc(e.id) + '">Organiser</button><button class="btn g sm" data-act="ev-share" data-id="' + esc(e.id) + '">Partager</button></div></div>';
      }).join("") || '<div class="empty">Tu n\'as pas encore créé d\'événement.</div>';
      return h + '<p class="coord" style="margin:12px 0 0">3 ÉVÉNEMENTS À VENIR AU PLUS PAR COMPTE. NON LISTÉ : SEULS CEUX QUI ONT LE LIEN OU LE QR CODE LE VOIENT, JUSQU\'À 15 PERSONNES.</p>';
    }
    const empty = { on: "Aucun événement en cours près de toi.", next: "Aucun événement annoncé près de toi.", go: "Touche « Je participe » sur un événement pour le retrouver ici." }[seg];
    h += list.map(card).join("") || '<div class="empty">' + empty + '</div>';
    h += '<p class="coord" style="margin:14px 0 0">ÉVÉNEMENTS OFFICIELS À MOINS DE ' + EV_RADIUS_KM + ' KM DE TOI. PUBLICS. « JE PARTICIPE » EST ANONYME : SEUL LE NOMBRE EST AFFICHÉ.</p>';
    return h;
  },

  "ev-view"() {
    const id = S.evPvId, e = S.evs.find(x => x.id === id), mine = S.EV && S.EV.id === id, F = mine && S.EV.full ? S.EV.full : S.evPv && S.evPv.id === id ? S.evPv : null, t = now();
    if (!e) return '<p class="mut">Cet événement n\'existe plus.</p><button class="btn g sm" data-act="sub" data-k="ev-list">Tous les événements</button>';
    if (!F) return '<p class="mut">Chargement de la fiche…</p>';
    let h = (F.draft ? '<div class="hint cut"><span class="lbl" style="font-size:11px">Brouillon : seuls les admins le voient</span></div>' : "") + '<div class="sec"><h2 class="t">' + esc(F.title) + '</h2><div class="row"><span class="badge">' + (F.draft ? "BROUILLON" : "PUBLIC") + '</span><span class="badge">' + (F.start > t ? evWhen(F.start).toUpperCase() : "EN COURS") + '</span></div><p class="coord" style="margin:8px 0 0">' + new Date(F.start).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }).toUpperCase() + ' → ' + hhmm(F.ends) + (evWhere(F) ? ' · ' + evWhere(F) : "") + '</p><p class="data" style="margin:8px 0 0;color:#ff74b9">' + evCount(e) + '</p></div>';
    h += '<div class="sec row">' + evGoBtn(e) + (mine ? '<button class="btn g" data-act="sub" data-k="ev-infos">Ouvert · voir les infos en direct</button>' : '<button class="btn g" data-act="ev-join" data-id="' + esc(id) + '">' + (F.start > t ? "Ouvrir l'événement" : "Rejoindre") + '</button>') + '</div>';
    if (F.desc) h += '<div class="sec"><p style="margin:0">' + esc(F.desc) + '</p></div>';
    h += evBy(F);
    if (F.infos) h += '<div class="sec"><h3>Infos de l\'orga</h3><p style="margin:0;white-space:pre-wrap">' + esc(F.infos) + '</p></div>';
    h += '<div class="sec"><h3>Tracé</h3>' + (F.route.length > 1 ? '<p style="margin:0 0 8px">' + (routeLen(F.route) / 1000).toFixed(1).replace(".", ",") + ' km · départ et arrivée sur la carte</p><div class="row"><button class="btn g sm" data-act="ev-fit-pv">Voir le tracé sur la carte</button><button class="btn g sm" data-act="ev-go-start" data-ll="' + F.route[0].join(",") + '">Itinéraire vers le départ</button></div>' : '<p class="mut" style="margin:0">Pas encore de tracé.</p>') + '</div>';
    h += '<div class="sec"><h3>Horaires</h3><div class="list">' + (F.prog.slice().sort((a, b) => a.t.localeCompare(b.t)).map(p => '<div class="li"><span class="data" style="font-size:16px;color:#ff74b9;width:56px;flex:none">' + esc(p.t) + '</span><span class="grow"><span class="nm">' + esc(p.title) + '</span></span>' + (p.at ? '<button class="chip" data-act="ev-go" data-ll="' + p.at.join(",") + '" data-n="' + esc(p.title) + '">Y aller</button>' : "") + '</div>').join("") || '<div class="empty">Pas encore d\'horaires.</div>') + '</div></div>';
    h += '<div class="sec"><h3>Ralliements</h3><div class="list">' + (F.rallies.map(r => '<div class="li"><span style="width:12px;height:12px;background:#ff2e93;transform:rotate(45deg);flex:none"></span><span class="grow"><span class="nm">' + esc(r.name) + '</span><br><span class="coord">' + fmtD(dist(S.me, r.at)).toUpperCase() + '</span></span><button class="chip" data-act="ev-go" data-ll="' + r.at.join(",") + '" data-n="' + esc(r.name) + '">Y aller</button></div>').join("") || '<div class="empty">Aucun ralliement.</div>') + '</div></div>';
    if (S.adminOk || (S.evs.find(x => x.id === id) || {}).mine) h += '<div class="sec row"><button class="btn g sm" data-act="adm-org" data-id="' + esc(id) + '">Organiser</button></div>';
    return h;
  },
  "ev-infos"() {
    const n = evNeed(); if (n) return n; const F = S.EV.full, t = now();
    let h = (F.draft ? '<div class="hint cut"><span class="lbl" style="font-size:11px">Brouillon : seuls les admins le voient</span>' + (isEvAdmin() ? '<button class="btn p sm" data-act="ev-publish">Publier</button>' : "") + '</div>' : "") + '<div class="sec"><h2 class="t">' + esc(F.title) + '</h2><div class="row"><span class="badge">' + (F.draft ? "BROUILLON" : "PUBLIC") + '</span><span class="badge">' + F.n + ' PARTICIPANT' + (F.n > 1 ? "S" : "") + '</span><span class="badge">' + (F.start > t ? evWhen(F.start).toUpperCase() : "EN COURS") + '</span></div><p class="coord" style="margin:8px 0 0">' + new Date(F.start).toLocaleString("fr-FR", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).toUpperCase() + ' → ' + hhmm(F.ends) + ' · S\'EFFACE DANS <span data-until="' + F.ends + '"></span></p></div>';
    if (F.desc) h += '<div class="sec"><p style="margin:0">' + esc(F.desc) + '</p></div>';
    h += evBy(F);
    if (F.infos) h += '<div class="sec"><h3>Infos de l\'orga</h3><p style="margin:0;white-space:pre-wrap">' + esc(F.infos) + '</p></div>';
    h += '<div class="sec"><h3>Horaires</h3><div class="list">' + (F.prog.slice().sort((a, b) => a.t.localeCompare(b.t)).map(p => '<div class="li"><span class="data" style="font-size:16px;color:#ff74b9;width:56px;flex:none">' + esc(p.t) + '</span><span class="grow"><span class="nm">' + esc(p.title) + '</span></span>' + (p.at ? '<button class="chip" data-act="ev-go" data-ll="' + p.at.join(",") + '" data-n="' + esc(p.title) + '">Y aller</button>' : "") + '</div>').join("") || '<div class="empty">Pas encore d\'horaires.</div>') + '</div></div>';
    h += '<div class="sec"><h3>Ralliements</h3><div class="list">' + (F.rallies.map(r => '<div class="li"><span style="width:12px;height:12px;background:#ff2e93;transform:rotate(45deg);flex:none"></span><span class="grow"><span class="nm">' + esc(r.name) + '</span><br><span class="coord">' + fmtD(dist(S.me, r.at)).toUpperCase() + '</span></span><button class="chip" data-act="ev-go" data-ll="' + r.at.join(",") + '" data-n="' + esc(r.name) + '">Y aller</button></div>').join("") || '<div class="empty">Aucun ralliement.</div>') + '</div></div>';
    if (F.route.length > 1) h += '<div class="sec row"><button class="btn g sm" data-act="ev-fit">Voir le trajet (' + (routeLen(F.route) / 1000).toFixed(1).replace(".", ",") + ' km)</button></div>';
    return h;
  },
  "ev-chat"() {
    const n = evNeed(); if (n) return n; const F = S.EV.full, me = evPid(S.EV.id);
    const msgs = F.chat.slice().reverse().map(m => '<div class="msg' + (m.admin ? " orga" : "") + '"><div class="who"><span class="nm" style="' + (m.admin ? "color:#ff74b9" : "") + '">' + esc(m.who) + (m.admin ? " · orga" : "") + '</span><span class="coord">' + hhmm(m.t) + '</span></div><p>' + esc(m.txt) + '</p>' + (isEvAdmin() && m.pid !== me ? '<div class="reac"><button class="chip" data-act="ev-del" data-id="' + esc(m.id) + '">Supprimer</button><button class="chip" data-act="ev-mute" data-pid="' + esc(m.pid) + '">Rendre muet</button></div>' : "") + '</div>').join("");
    return evWarn + '<div class="sec"><form id="evchat-f" class="row" style="flex-wrap:nowrap"><input class="inp" id="evchat-in" placeholder="Message public…" maxlength="280" autocomplete="off"><button class="btn p">Envoyer</button></form><p class="coord" style="margin:6px 0 0">TEXTE SEUL · UN MESSAGE TOUTES LES 10 S · SIGNE « ' + esc(myName()).toUpperCase() + ' »</p></div><div class="sec" id="chat-list">' + (msgs || '<div class="empty">Aucun message pour l\'instant.</div>') + '</div>';
  },
  "ev-sig"() {
    const n = evNeed(); if (n) return n; const F = S.EV.full, t = now();
    let h = evWarn + (S.EV.muffled ? '<div class="card" style="border-color:#ff8a96"><p style="margin:0;font-size:14px">Plusieurs de tes signalements ont été démentis par les autres participants. Pour l\'instant, tes signalements n\'apparaissent sur la carte qu\'après 2 confirmations, et tes « plus là » ne comptent pas. Tu vois toujours toutes les informations.</p></div>' : "") + '<p class="coord" style="margin:0 0 12px">« PLUS LÀ » EST UN VOTE : IL FAUT AU MOINS 2 PERSONNES, ET PLUS QUE DE CONFIRMATIONS, POUR RETIRER UN SIGNALEMENT.</p><div class="sec"><h3>Signaler à tout l\'événement <span class="coord">PUIS TOUCHE LA CARTE</span></h3><div class="sigs">' + Object.entries(SIG).map(([k, d]) => '<button class="sigb" data-act="ev-pick-sig" data-t="' + k + '"><span class="ic" style="background:' + d.c + '">' + svg(k) + '</span><span class="lbl">' + d.w + '</span></button>').join("") + '</div></div>';
    const L = F.sigs.filter(s => s.exp > t).map(s => Object.assign({ d: dist(S.me, s.at) }, s)).sort((a, b) => a.d - b.d);
    h += '<div class="sec"><h3>En cours <span class="coord">' + L.length + '</span></h3><div class="list">' + (L.map(s => { const d = SIG[s.type]; return '<div class="li' + (S.selEvSig === s.id ? " on" : "") + '"><span class="ic cut" style="width:28px;height:28px;display:grid;place-items:center;background:' + d.c + ';color:#0a0610;flex:none">' + svg(s.type).replace('<svg', '<svg style="width:14px;height:14px;fill:none;stroke:currentColor;stroke-width:2"') + '</span><span class="grow"><span class="nm">' + d.w + '</span><br><span class="coord">' + fmtD(s.d).toUpperCase() + ' · ' + ago(s.t) + ' · EXPIRE DANS ' + Math.max(1, Math.ceil((s.exp - t) / MIN)) + ' MIN · ' + s.conf + ' CONF. · ' + (s.gone ? s.gone + ' « PLUS LÀ » · ' : "") + s.by + (s.pending ? ' · À CONFIRMER, PAS ENCORE SUR LA CARTE' : "") + '</span></span><button class="chip" data-act="ev-sigconf" data-id="' + esc(s.id) + '">Toujours là</button><button class="chip" data-act="ev-siggone" data-id="' + esc(s.id) + '">Plus là</button></div>'; }).join("") || '<div class="empty">Rien de signalé.</div>') + '</div></div>';
    return h;
  },
  "ev-crowd"() {
    const n = evNeed(); if (n) return n; const cells = (S.EV.heat || []), tot = cells.reduce((a, c) => a + c[1], 0);
    return '<h2 class="t">Carte du cortège</h2><p class="mut" style="margin:0 0 12px">Les zones violettes montrent où se trouve la foule, d\'après les participants qui aident à la repérer.</p>' +
      '<div class="sw"><span>Aider à repérer le cortège<br><span class="coord">' + (S.EV.helping ? (S.realPos ? "ACTIF · TA CASE DE ~150 M EST ENVOYÉE, SANS PSEUDO" : "ACTIF · ACTIVE LE GPS") : "DÉSACTIVÉ") + '</span></span><button class="tg" role="switch" aria-checked="' + !!S.EV.helping + '" data-act="ev-help"></button></div>' +
      '<p class="coord" style="margin:10px 0 0">CE QUE REÇOIT LE SERVEUR : UNE CASE D\'ENVIRON 150 M, SANS PSEUDO NI IDENTIFIANT. IL N\'AFFICHE QUE LES CASES OÙ SE TROUVENT AU MOINS 5 PERSONNES ET OUBLIE TOUT AU BOUT DE 2 MIN.</p>' +
      '<div class="sec" style="margin-top:12px"><h3>En ce moment</h3><p style="margin:0">' + (cells.length ? cells.length + " zone" + (cells.length > 1 ? "s" : "") + " · environ " + tot + " personnes repérées" : "Pas assez de volontaires pour afficher une zone (5 personnes minimum par zone).") + '</p></div>';
  },
  "ev-org"() {
    const n = evNeed(); if (n) return n; if (!isEvAdmin()) return '<p class="mut">Réservé aux admins.</p>'; const F = S.EV.full;
    const durH = Math.round((F.ends - F.start) / 3600000), ot = S.orgTab || "gen";
    const rLen = F.route.length > 1 ? F.route.reduce((a, p, i) => i ? a + dist(F.route[i - 1], p) : 0, 0) : 0;
    let h = '<div class="row" style="justify-content:space-between;margin-bottom:10px;flex-wrap:nowrap"><div style="min-width:0"><h2 class="t" style="margin:0;font-size:20px">' + esc(F.title) + '</h2><p class="coord" style="margin:4px 0 0">' + (F.draft ? "BROUILLON · VISIBLE DE TOI ET DES ADMINS" : F.listed === false ? "PUBLIÉ · NON LISTÉ, ACCESSIBLE PAR LIEN" : "PUBLIÉ · VISIBLE PAR TOUS À MOINS DE " + EV_RADIUS_KM + " KM") + '</p></div><button class="btn g sm" data-act="sub" data-k="admin">Tous</button></div>';
    h += '<div class="row" style="margin-bottom:12px">' + (F.draft ? '<button class="btn p sm" data-act="ev-publish">Publier</button>' : '<button class="btn g sm" data-act="ev-unpublish">Repasser en brouillon</button>') + '<button class="btn g sm" data-act="sub" data-k="ev-infos">Aperçu</button><button class="btn g sm" data-act="sub" data-k="ev-mod">Modération</button></div>';
    if (!F.draft && F.listed === false) h += '<div class="card" style="box-shadow:inset 3px 0 0 var(--mag)"><p class="lbl" style="margin:0 0 6px;color:#ff74b9">Non listé · accessible par lien</p><p style="margin:0;font-size:14px">Il devient public (à moins de ' + EV_RADIUS_KM + ' km) dès que 15 comptes disent « je participe », ou que 15 personnes y sont connectées. Il le reste ensuite jusqu\'à la fin.</p><p class="data" style="margin:8px 0 0;color:#ff74b9">' + (F.regGoing || 0) + ' / 15 COMPTES · ' + F.n + ' / 15 CONNECTÉS</p>' + (S.adminOk ? '<button class="btn g sm" style="margin-top:8px" data-act="ev-listed" data-on="1">Rendre public maintenant</button>' : "") + '</div>';
    else if (!F.draft && S.adminOk && F.owner) h += '<div class="row" style="margin-bottom:12px"><button class="btn g sm" data-act="ev-listed" data-on="0">Retirer de la liste publique</button></div>';
    h += '<div class="segs sub" role="tablist">' + [["gen", "Infos"], ["map", "Trajet"], ["prog", "Horaires"], ["share", "Partager"], ["end", "Suppr."]].map(([k, nm]) => '<button role="tab" aria-selected="' + (ot === k) + '" class="' + (ot === k ? "on" : "") + '" data-act="org-tab" data-k="' + k + '">' + nm + '</button>').join("") + '</div>';
    if (ot === "gen") h +=
      '<form id="evorg-f"><div class="card"><div class="field"><label for="eo-t">Titre</label><input class="inp" id="eo-t" maxlength="80" value="' + esc(F.title) + '"></div><div class="field"><label for="eo-d">Description</label><textarea class="inp" id="eo-d" maxlength="500">' + esc(F.desc) + '</textarea></div><div class="field"><label for="eo-i">Infos pratiques (sérum phy, consignes, contacts juridiques…)</label><textarea class="inp" id="eo-i" maxlength="2000" style="min-height:110px">' + esc(F.infos) + '</textarea></div><button class="btn p sm">Enregistrer les infos</button></div></form>' +
      (F.owner ? '<div class="card"><div class="sw"><span>Afficher « Organisé par ' + esc(F.owner) + ' »<br><span class="coord">' + (F.showOwner ? "AFFICHÉ SUR LA FICHE PUBLIQUE" : "CACHÉ · SEULS TOI ET L'ÉQUIPE ESSAIM LE VOYEZ") + '</span></span><button type="button" class="tg" role="switch" aria-checked="' + !!F.showOwner + '" data-act="ev-owner"></button></div></div>' : "") +
      '<form id="evwhen-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Date et durée</p><div class="row" style="flex-wrap:nowrap"><input class="inp" type="date" id="ew-d" min="' + dateVal(now()) + '" value="' + dateVal(F.start) + '" style="width:160px"><input class="inp" type="time" id="ew-t" value="' + timeVal(F.start) + '" style="width:110px"><select class="inp" id="ew-h" style="width:110px">' + [2, 4, 6, 8, 12, 24, 48, 72].map(x => '<option value="' + x + '"' + (x === durH ? " selected" : "") + '>' + (x < 24 ? x + " h" : x / 24 + " j") + '</option>').join("") + '</select></div><button class="btn g sm" style="margin-top:8px">Changer la date</button></form>';
    if (ot === "map") h +=
      '<div class="card"><p class="lbl mut" style="margin:0 0 8px">Lieu central (rayon de ' + EV_RADIUS_KM + ' km)</p><p style="margin:0 0 8px;font-size:14px">' + (F.city ? esc(F.city) + " · " : "") + (F.at ? "à " + fmtD(dist(S.me, F.at)) + " de toi" : "pas encore de lieu : visible partout") + '</p><div class="row" style="flex-wrap:nowrap"><input class="inp" id="eo-city" maxlength="60" placeholder="Ville" value="' + esc(F.city || "") + '"><button class="btn g sm" data-act="ev-place">Lieu = centre de la carte</button></div>' + (F.at ? '<button class="btn g sm" style="margin-top:8px" data-act="fly" data-ll="' + F.at.join(",") + '">Voir le lieu</button>' : "") + '</div>' +
      '<div class="card"><p class="lbl mut" style="margin:0 0 8px">Tracé</p><p style="margin:0 0 8px;font-size:14px">' + (rLen ? F.route.length + " points · " + fmtD(rLen) : "Pas encore de tracé.") + '</p><div class="row"><button class="btn p sm" data-act="ev-edit-route">' + (rLen ? "Modifier le tracé" : "Dessiner le tracé") + '</button>' + (rLen ? '<button class="btn g sm" data-act="ev-route-fit">Voir le tracé</button><button class="btn w sm" data-act="ev-route-del">' + svg("trash") + 'Effacer le tracé</button>' : "") + '</div></div>' +
      '<div class="card"><p class="lbl mut" style="margin:0 0 8px">Ralliements <span class="coord">' + F.rallies.length + '</span></p><div class="list">' + (F.rallies.map(r => '<div class="li"><span class="grow"><span class="nm">' + esc(r.name) + '</span></span><button class="chip" data-act="fly" data-ll="' + r.at.join(",") + '">Voir</button><button class="chip" data-act="ev-rally-del" data-id="' + esc(r.id) + '">Retirer</button></div>').join("") || '<div class="empty">Aucun ralliement.</div>') + '</div><button class="btn g sm" style="margin-top:8px" data-act="ev-rally">+ Poser un ralliement</button></div>';
    if (ot === "prog") h +=
      '<form id="evprog-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Horaires</p><div class="row" style="flex-wrap:nowrap"><input class="inp" type="time" id="ep-t" style="width:110px" value="' + new Date(now() + 60 * MIN).toTimeString().slice(0, 5) + '"><input class="inp" id="ep-n" maxlength="60" placeholder="Ex. Départ cortège" required><button class="btn p sm">Ajouter</button></div><div class="list" style="margin-top:8px">' + (F.prog.slice().sort((a, b) => a.t.localeCompare(b.t)).map(p => '<div class="li"><span class="data" style="width:56px">' + esc(p.t) + '</span><span class="grow">' + esc(p.title) + '</span><button type="button" class="chip" data-act="ev-prog-del" data-id="' + esc(p.id) + '">Retirer</button></div>').join("") || '<div class="empty">Aucun horaire.</div>') + '</div></form>';
    if (ot === "share") {
      if (!F.slug) h += '<div class="card"><p style="margin:0 0 8px;font-size:14px">Cet événement n\'a pas encore d\'adresse de lien.</p></div>';
      else {
        const link = evLink(F);
        let qr = ""; try { const q = qrcode(0, "M"); q.addData(link); q.make(); qr = '<div class="qr" style="background:#fff;padding:12px;display:inline-block">' + q.createSvgTag(5, 2) + '</div>'; } catch (e) { qr = ""; }
        h += (F.draft ? '<div class="hint cut" style="margin-bottom:12px"><span class="lbl" style="font-size:11px">Brouillon : le lien ne marchera qu\'une fois l\'événement publié</span><button class="btn p sm" data-act="ev-publish">Publier</button></div>' : "") +
          '<div class="card" style="text-align:center">' + qr + '<p class="data" style="margin:12px 0 0;color:#ff74b9;overflow-wrap:anywhere">' + esc(link.replace(/^https?:\/\//, "")) + '</p><div class="row" style="justify-content:center;margin-top:12px"><button class="btn p sm" data-act="copy" data-v="' + esc(link) + '">Copier le lien</button>' + (navigator.share ? '<button class="btn g sm" data-act="share-ev">Envoyer</button>' : "") + '<button class="btn g sm" data-act="ev-poster">Affiche à imprimer</button></div><p class="coord" style="margin:10px 0 0">L\'AFFICHE : QR CODE, TITRE, DATE ET ADRESSE, EN IMAGE PNG POUR TRACTS ET AFFICHES.</p></div>';
      }
      h += '<form id="evslug-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Adresse du lien</p><div class="row" style="flex-wrap:nowrap;align-items:center;gap:4px"><span class="coord" style="flex:none">/E/</span><input class="inp" id="es-slug" maxlength="40" autocomplete="off" value="' + esc(F.slug || "") + '"><button class="btn g sm">Changer</button></div><p class="coord" style="margin:6px 0 0">CHANGER L\'ADRESSE DÉSACTIVE L\'ANCIEN LIEN ET L\'ANCIEN QR CODE.</p></form>';
    }
    if (ot === "end") h +=
      '<div class="card"><p class="lbl mut" style="margin:0 0 8px">Fin prévue</p><p style="margin:0;font-size:14px">' + new Date(F.ends).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + '. L\'événement s\'effacera tout seul.</p></div>' +
      '<div class="card" style="box-shadow:inset 3px 0 0 var(--red)"><p class="lbl" style="margin:0 0 8px;color:#ff8a96">Supprimer l\'événement</p><p style="margin:0 0 10px;font-size:14px">Efface tout pour tout le monde, tout de suite : infos, tracé, ralliements, horaires, chat et signalements. Impossible à annuler.</p><button class="btn w" data-act="ev-del">' + svg("trash") + 'Supprimer « ' + esc(F.title) + ' »</button></div>';
    return h;
  },

  "ev-mod"() {
    const n = evNeed(); if (n) return n; if (!isEvAdmin()) return '<p class="mut">Réservé aux admins.</p>'; const F = S.EV.full, t = now();
    if (!S.EV.watchT || t - S.EV.watchT > 10000) { S.EV.watchT = t; evSend({ t: "evwatch", id: S.EV.id }); }
    const W = S.EV.watch || [];
    const watch = '<div class="sec"><h3>À surveiller <span class="coord">' + W.length + '</span></h3><p class="coord" style="margin:0 0 8px">1 POINT PAR SIGNALEMENT DÉMENTI PAR LA MAJORITÉ SANS CONFIRMATION, OU PAR « PLUS LÀ » CONTREDIT PAR 2 PERSONNES. SOURDINE AUTOMATIQUE À 3 POINTS. PERSONNE NE REÇOIT DE FAUSSES INFOS.</p><div class="list">' +
      (W.map(w => '<div class="li"><span class="grow"><span class="nm">' + esc(w.who || "Sans pseudo") + '</span> <span class="badge">' + w.score + ' PT' + (w.score > 1 ? "S" : "") + '</span>' + (w.banned ? ' <span class="badge">BANNI</span>' : w.muffled ? ' <span class="badge">SOURDINE</span>' : "") + (w.muted ? ' <span class="badge">MUET</span>' : "") + '<br><span class="coord">' + w.sigs + ' SIGNAL. · ' + w.falseSig + ' DÉMENTI' + (w.falseSig > 1 ? "S" : "") + ' · ' + w.gones + ' « PLUS LÀ » · ' + w.badGone + ' CONTREDIT' + (w.badGone > 1 ? "S" : "") + '</span></span>' +
        (w.banned ? "" : (w.muffled ? '<button class="chip" data-act="ev-muffle" data-pid="' + esc(w.pid) + '" data-on="0">Réhabiliter</button>' : '<button class="chip" data-act="ev-muffle" data-pid="' + esc(w.pid) + '" data-on="1">Sourdine</button>') + (w.muted ? "" : '<button class="chip" data-act="ev-mute" data-pid="' + esc(w.pid) + '">Muet</button>') + '<button class="chip" data-act="ev-ban" data-pid="' + esc(w.pid) + '">Bannir</button>') + '</div>').join("") || '<div class="empty">Personne pour l\'instant.</div>') + '</div><button class="btn g sm" data-act="ev-watch" style="margin-top:8px">Actualiser</button></div>';
    return '<h2 class="t">Modération</h2>' + watch + '<div class="sec"><h3>Signalements</h3><div class="list">' + (F.sigs.filter(s => s.exp > t).map(s => '<div class="li"><span class="grow"><span class="nm">' + SIG[s.type].w + '</span><br><span class="coord">' + ago(s.t) + ' · ' + s.conf + ' CONF. · ' + (s.gone ? s.gone + ' « PLUS LÀ » · ' : "") + s.by + (s.pending ? " · EN SOURDINE" : "") + '</span></span><button class="chip" data-act="ev-siggone" data-id="' + esc(s.id) + '">Retirer</button></div>').join("") || '<div class="empty">Aucun.</div>') + '</div></div>' +
      '<div class="sec"><h3>Derniers messages</h3><div class="list">' + (F.chat.slice(-30).reverse().map(m => '<div class="li"><span class="grow"><span class="nm">' + esc(m.who) + '</span> <span class="coord">' + hhmm(m.t) + '</span><br>' + esc(m.txt) + '</span><button class="chip" data-act="ev-del" data-id="' + esc(m.id) + '">Suppr.</button>' + (m.admin ? "" : '<button class="chip" data-act="ev-mute" data-pid="' + esc(m.pid) + '">Muet</button>') + '</div>').join("") || '<div class="empty">Aucun message.</div>') + '</div></div>';
  },
  admin() {
    const A = SESSION.data.admin;
    if (!S.adminOk) return '<h2 class="t">Administration</h2><p class="mut" style="margin:0 0 12px">Réservé aux personnes validées par l\'admin racine. ' + (A ? "Connexion en cours…" : "Identifiant et mot de passe donnés par l'admin racine.") + '</p><form id="adm-f" class="card"><div class="field"><label for="adm-id">Identifiant</label><input class="inp" id="adm-id" autocomplete="username" value="' + esc(A ? A.id : "") + '"></div><div class="field"><label for="adm-pw">Mot de passe</label><input class="inp" id="adm-pw" type="password" autocomplete="current-password"></div><button class="btn p"' + (S.adminBusy ? " disabled" : "") + '>' + (S.adminBusy ? "Calcul de la clé…" : "Me connecter en admin") + '</button>' + (A ? '<button type="button" class="btn g sm" data-act="adm-out" style="margin-left:8px">Oublier</button>' : "") + '</form>';
    let h = '<div class="row" style="margin-bottom:12px;justify-content:space-between"><span class="badge ok">● ' + esc(S.adminOk.id).toUpperCase() + (S.adminOk.root ? " · RACINE" : "") + '</span><button class="btn g sm" data-act="adm-out">Me déconnecter</button></div>';
    const at = S.admTab || "evs";
    h += '<div class="segs" role="tablist">' + [["evs", "Événements"]].concat(S.adminOk.root ? [["users", "Comptes"]] : []).concat([["acc", S.adminOk.root ? "Admins" : "Mon compte"]]).map(([k, n]) => '<button role="tab" aria-selected="' + (at === k) + '" class="' + (at === k ? "on" : "") + '" data-act="adm-tab" data-k="' + k + '">' + n + '</button>').join("") + '</div>';
    if (at === "evs") {
      h += '<button class="btn ' + (S.admNew ? "g" : "p") + '" style="width:100%;margin-bottom:12px" data-act="adm-new">' + (S.admNew ? "Annuler la création" : "+ Créer un événement") + '</button>';
      if (S.admNew) {
        h += evNewForm();
      }
      const t = now(), all = S.evs.slice().sort((a, b) => a.start - b.start);
      const groups = [["Brouillons", all.filter(e => e.draft), "Visibles des seuls admins. Publie-les quand ils sont prêts."], ["En cours", all.filter(e => !e.draft && e.start <= t), ""], ["À venir", all.filter(e => !e.draft && e.start > t), ""]];
      const row = e => {
        const live = !e.draft && e.start <= t, joined = S.EV && S.EV.id === e.id;
        return '<div class="card" style="margin-bottom:8px' + (joined ? ";box-shadow:inset 3px 0 0 var(--mag)" : "") + '"><div class="row" style="justify-content:space-between;align-items:flex-start;flex-wrap:nowrap"><div style="min-width:0"><span class="nm" style="font-size:16px">' + esc(e.title) + '</span><p class="coord" style="margin:4px 0 0">' + (live ? "EN COURS · JUSQU'À " + hhmm(e.ends) : evWhen(e.start).toUpperCase()) + (e.city ? " · " + esc(e.city).toUpperCase() : e.at ? "" : " · <span style='color:#ff8a96'>SANS LIEU</span>") + '</p><p class="coord" style="margin:2px 0 0">' + e.n + ' CONNECTÉ' + (e.n > 1 ? "S" : "") + ' · ' + (e.going || 0) + ' PARTICIPENT' + (e.owner ? ' · PAR <span style="color:#ff74b9">' + esc(e.owner).toUpperCase() + '</span>' : " · ÉQUIPE ESSAIM") + (!e.draft && !e.listed ? " · NON LISTÉ (" + (e.regGoing || 0) + "/15)" : "") + '</p></div>' + (e.draft ? '<span class="badge">BROUILLON</span>' : live ? '<span class="badge ok">● EN COURS</span>' : '<span class="badge">PUBLIÉ</span>') + '</div>' +
          '<div class="row" style="margin-top:10px"><button class="btn p sm" data-act="adm-org" data-id="' + esc(e.id) + '">Organiser</button><button class="btn g sm" data-act="ev-view" data-id="' + esc(e.id) + '">Aperçu</button>' + (e.draft ? '<button class="btn g sm" data-act="ev-publish" data-id="' + esc(e.id) + '">Publier</button>' : '<button class="btn g sm" data-act="ev-unpublish" data-id="' + esc(e.id) + '">Dépublier</button>') + '' + (!e.draft && e.owner ? (e.listed ? '<button class="btn g sm" data-act="ev-listed" data-id="' + esc(e.id) + '" data-on="0">Retirer de la liste</button>' : '<button class="btn g sm" data-act="ev-listed" data-id="' + esc(e.id) + '" data-on="1">Rendre public</button>') : "") + (e.owner && S.adminOk.root ? '<button class="btn g sm" data-act="u-ban" data-id="' + esc(e.owner) + '" data-on="1">Suspendre ' + esc(e.owner) + '</button>' : "") + '<button class="btn w sm" data-act="ev-del" data-id="' + esc(e.id) + '">' + svg("trash") + 'Supprimer</button></div></div>';
      };
      for (const [n, L, hint] of groups) h += '<div class="sec"><h3>' + n + ' <span class="coord">' + L.length + '</span></h3>' + (hint && L.length ? '<p class="coord" style="margin:0 0 8px">' + hint.toUpperCase() + '</p>' : "") + (L.map(row).join("") || '<div class="empty">Aucun.</div>') + '</div>';
      h += '<p class="coord" style="margin:8px 0 0">SUPPRIMER EFFACE L\'ÉVÉNEMENT POUR TOUT LE MONDE : INFOS, TRACÉ, CHAT ET SIGNALEMENTS. UN ÉVÉNEMENT S\'EFFACE AUSSI TOUT SEUL À SA FIN.</p>';
    } else if (at === "users" && S.adminOk.root) {
      const L = S.userList || [];
      h += '<form id="ulist-f" class="row" style="flex-wrap:nowrap;margin-bottom:12px"><input class="inp" id="ul-q" maxlength="24" placeholder="Chercher un pseudo" autocomplete="off"><button class="btn g sm">Chercher</button></form>';
      h += '<p class="coord" style="margin:0 0 8px">COMPTES ORGANISATEURS · PSEUDO ET DATE SEULEMENT, JAMAIS DE CODE.</p><div class="list">' + (L.map(u => '<div class="li"><span class="grow"><span class="nm">' + esc(u.id) + '</span>' + (u.banned ? ' <span class="badge">SUSPENDU</span>' : "") + '<br><span class="coord">CRÉÉ LE ' + new Date(u.t).toLocaleDateString("fr-FR").toUpperCase() + ' · ' + u.events + ' ÉVÉNEMENT' + (u.events > 1 ? "S" : "") + ' EN COURS OU À VENIR</span></span>' + (u.banned ? '<button class="chip" data-act="u-ban" data-id="' + esc(u.id) + '" data-on="0">Réactiver</button>' : '<button class="chip" data-act="u-ban" data-id="' + esc(u.id) + '" data-on="1">Suspendre</button>') + '</div>').join("") || '<div class="empty">Aucun compte.</div>') + '</div>';
    } else if (S.adminOk.root) {
        h += '<form id="admadd-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Admins</p><div class="list">' + (S.adminList || []).map(a => '<div class="li"><span class="grow"><span class="nm">' + esc(a.id) + '</span>' + (a.root ? ' <span class="coord">RACINE</span>' : "") + '</span>' + (a.root ? "" : '<button type="button" class="chip" data-act="adm-del" data-id="' + esc(a.id) + '">Retirer</button>') + '</div>').join("") + '</div><div class="row" style="flex-wrap:nowrap;margin-top:8px"><input class="inp" id="adm-new" maxlength="32" placeholder="identifiant (ex. nox)" autocomplete="off"><button class="btn p sm">Ajouter</button></div>' + (S.newAdminPw ? '<div class="mcard cut" style="margin-top:10px"><p class="lbl" style="margin:0 0 6px;color:#ff74b9">À donner en main propre, affiché une seule fois</p><p class="data" style="margin:0">IDENTIFIANT : ' + esc(S.newAdminPw.id) + '<br>MOT DE PASSE : ' + esc(S.newAdminPw.pw) + '</p></div>' : "") + '</form>';
    } else {
        h += '<form id="admpw-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Changer mon mot de passe</p><input class="inp" id="admpw-n" type="password" minlength="12" placeholder="Nouveau (12 caractères minimum)" autocomplete="new-password"><button class="btn g sm" style="margin-top:8px">Changer</button></form>';
    }
    return h;
  },
  "sig-choose"() {
    return '<h2 class="t">Signaler à qui ?</h2><div class="tiles"><button class="tile" data-act="sub" data-k="signaler">' + tileIcon("groupe") + '<span><span class="tn">Mon groupe</span><br><span class="ts">CHIFFRÉ, PRIVÉ</span></span></button><button class="tile" data-act="sub" data-k="ev-sig">' + tileIcon("signaler") + '<span><span class="tn">Tout l\'événement</span><br><span class="ts">PUBLIC</span></span></button></div>';
  }
});
/* Formulaire de création d'un événement (admins et comptes organisateurs). */
function evNewForm() {
  return '<form id="evnew-f" class="card"><p class="lbl mut" style="margin:0 0 8px">Créer un événement public</p><div class="field"><label for="en-t">Titre</label><input class="inp" id="en-t" maxlength="80" required placeholder="Ex. Manif du 5 — Comédie"></div><div class="field"><label for="en-d">Description</label><textarea class="inp" id="en-d" maxlength="500"></textarea></div><div class="field"><label for="en-city">Ville</label><input class="inp" id="en-city" maxlength="60" placeholder="Ex. Montpellier"></div><p class="coord" style="margin:-4px 0 10px">LIEU CENTRAL : LE CENTRE DE LA CARTE ACTUELLE. L\'ÉVÉNEMENT N\'EST AFFICHÉ QU\'AUX PERSONNES À MOINS DE ' + EV_RADIUS_KM + ' KM.</p>' +
    '<div class="field"><label for="en-slug">Adresse du lien</label><div class="row" style="flex-wrap:nowrap;align-items:center;gap:4px"><span class="coord" style="flex:none">ESSAIM-APP.FR/E/</span><input class="inp" id="en-slug" maxlength="40" autocomplete="off" placeholder="manif-du-5-comedie"></div><p class="coord" style="margin:4px 0 0">FACULTATIF · LETTRES MINUSCULES, CHIFFRES ET TIRETS. SINON, PROPOSÉE À PARTIR DU TITRE.</p></div>' +
    (S.userOk ? '<div class="sw"><span>Afficher mon pseudo comme organisateur<br><span class="coord">SINON CACHÉ · UN ÉVÉNEMENT EST LISIBLE PAR TOUS, POLICE COMPRISE</span></span><button type="button" class="tg" role="switch" aria-checked="' + !!S.newShowOwner + '" data-act="en-owner"></button></div>' +
      '<p class="coord" style="margin:8px 0">AU DÉBUT, SEULS CEUX QUI ONT LE LIEN OU LE QR CODE LE VOIENT. IL DEVIENT PUBLIC (À MOINS DE ' + EV_RADIUS_KM + ' KM) DÈS QUE 15 PERSONNES AVEC UN COMPTE DISENT « JE PARTICIPE », OU QUE 15 PERSONNES Y SONT CONNECTÉES.</p>' : "") + '<div class="field"><label>Jour et heure de début</label><div class="row" style="flex-wrap:nowrap"><input class="inp" id="en-day" type="date" min="' + dateVal(now()) + '" value="' + dateVal(now()) + '" style="width:160px"><input class="inp" id="en-s" type="time" value="14:00" style="width:110px"></div></div><div class="field"><label for="en-h">Durée</label><select class="inp" id="en-h" style="width:140px"><option value="2">2 h</option><option value="4" selected>4 h</option><option value="6">6 h</option><option value="8">8 h</option><option value="12">12 h</option><option value="24">24 h</option><option value="48">2 jours</option><option value="72">3 jours</option></select></div><div class="sw"><span>Brouillon<br><span class="coord">VISIBLE DE TOI ET DES ADMINS ; TU LE PRÉPARES PUIS TU LE PUBLIES</span></span><button type="button" class="tg" role="switch" aria-checked="' + (S.newDraft !== false) + '" data-act="ev-newdraft"></button></div><p class="coord">' + (S.adminOk ? "PUBLIÉ, IL APPARAÎT CHEZ TOUS LES UTILISATEURS (« À VENIR », PUIS « ÉVÉNEMENT EN COURS »)." : "PUBLIÉ, SON LIEN ET SON QR CODE MARCHENT ; IL DEVIENT PUBLIC À 15 PERSONNES.") + ' PUBLIC, NON CHIFFRÉ.</p><button class="btn p sm">Créer</button></form>';
}
/* ---------- Compte organisateur ---------- */
function userCard() {
  const U = S.userOk, F = S.userForm, busy = S.userBusy;
  const codeIn = (id, lbl) => '<div class="field"><label for="' + id + '">' + lbl + '</label><input class="inp pin" id="' + id + '" type="password" inputmode="numeric" maxlength="6" pattern="[0-9]{6}" autocomplete="off" style="letter-spacing:.4em;max-width:200px"></div>';
  let h = '<div class="card"><p class="lbl mut" style="margin:0 0 6px">Compte organisateur</p>';
  if (U) {
    h += '<p style="margin:0 0 12px;font-size:14px">Connecté : <span class="nm" style="color:#ff74b9">' + esc(U.id) + '</span>. Tu peux créer des événements publics et les partager par lien ou QR code (bouton Événements → onglet « Les miens »).</p><div class="row"><button type="button" class="btn g sm" data-act="u-form" data-k="pw">Changer mon code</button><button type="button" class="btn g sm" data-act="u-out">Me déconnecter</button><button type="button" class="btn w sm" data-act="u-del">Supprimer mon compte</button></div>';
    if (F === "pw") h += '<form id="userpw-f" style="margin-top:12px">' + codeIn("u-code", "Nouveau code à 6 chiffres") + codeIn("u-code2", "Encore une fois") + '<button class="btn p sm"' + (busy ? " disabled" : "") + '>' + (busy ? "Calcul de la clé…" : "Changer mon code") + '</button>' + (S.userErr ? '<p class="ferr" role="alert">' + esc(S.userErr) + '</p>' : "") + '</form>';
    return h + '</div>';
  }
  h += '<p style="margin:0 0 12px;font-size:14px">Facultatif. Un pseudo unique et un code à 6 chiffres, sans email ni numéro, pour créer des événements publics et les partager par lien ou QR code. Il marche sur n\'importe quel téléphone. Le serveur garde ton pseudo et une clé publique, jamais ton code.</p>';
  h += '<div class="row"><button type="button" class="btn ' + (F === "reg" ? "on" : "p") + ' sm" data-act="u-form" data-k="reg">Réserver un pseudo</button><button type="button" class="btn ' + (F === "login" ? "on" : "g") + ' sm" data-act="u-form" data-k="login">J\'ai déjà un compte</button></div>';
  if (F === "reg" || F === "login") {
    const sug = S.userTyped ? S.userTyped : F === "reg" ? (PROF.name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9._-]/g, "").slice(0, 24) : "";
    h += '<form id="user-f" style="margin-top:12px"><div class="field"><label for="u-id">Pseudo</label><input class="inp" id="u-id" maxlength="24" autocomplete="username" autocapitalize="none" value="' + esc(sug) + '" placeholder="ex. collectif.climat"></div>' + codeIn("u-code", F === "reg" ? "Choisis un code à 6 chiffres" : "Ton code à 6 chiffres") + (F === "reg" ? codeIn("u-code2", "Encore une fois") + '<p class="coord" style="margin:0 0 10px">NOTE-LE BIEN : SANS EMAIL, PERSONNE NE PEUT TE LE RENVOYER. 5 ERREURS BLOQUENT LE COMPTE 15 MIN.</p>' : "") + '<button class="btn p sm"' + (busy ? " disabled" : "") + '>' + (busy ? "Calcul de la clé…" : F === "reg" ? "Réserver ce pseudo" : "Me connecter") + '</button>' + (S.userErr ? '<p class="ferr" role="alert">' + esc(S.userErr) + '</p>' : "") + '</form>';
  }
  return h + '</div>';
}
function userSend(mode, id, code) {
  if (!S.nonce) return toast("Pas de connexion au serveur pour l'instant. Réessaie dans un moment.", "#ff7a1f");
  S.userBusy = true; S.userErr = null; renderScr();
  setTimeout(() => {
    const k = C.userKeys(id, code), sig = C.signText(k.sk, C.userChallenge(S.nonce));
    S.userPending = { id, pk: k.pk, sk: k.sk, mode };
    evSend(mode === "reg" ? { t: "userreg", id, pk: k.pk, sig } : mode === "login" ? { t: "userlogin", id, sig } : { t: "userpw", pk: k.pk, sig });
  }, 60);
}
/* Affiche à imprimer : QR code + titre + adresse, en PNG. */
function evPoster(F, link) {
  const q = qrcode(0, "M"); q.addData(link); q.make();
  const n = q.getModuleCount(), W = 1080, H = 1400, cv = document.createElement("canvas"); cv.width = W; cv.height = H;
  const x = cv.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, W, H);
  x.fillStyle = "#0a0610"; x.textAlign = "center";
  x.font = "700 64px 'Chakra Petch', sans-serif"; x.fillText("ESSAIM", W / 2, 110);
  const size = 760, cell = Math.floor(size / n), qs = cell * n, ox = (W - qs) / 2, oy = 170;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) x.fillRect(ox + c * cell, oy + r * cell, cell, cell);
  x.font = "700 52px 'Chakra Petch', sans-serif";
  const words = F.title.split(/\s+/), lines = []; let cur = "";
  for (const w of words) { const t = cur ? cur + " " + w : w; if (x.measureText(t).width > W - 120 && cur) { lines.push(cur); cur = w; } else cur = t; }
  if (cur) lines.push(cur);
  let y = oy + qs + 90; for (const l of lines.slice(0, 3)) { x.fillText(l, W / 2, y); y += 62; }
  x.font = "500 30px 'IBM Plex Sans', sans-serif"; x.fillStyle = "#333";
  x.fillText(new Date(F.start).toLocaleString("fr-FR", { weekday: "long", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" }) + (F.city ? " · " + F.city : ""), W / 2, y + 10);
  x.font = "500 30px 'JetBrains Mono', monospace"; x.fillStyle = "#c4006a"; x.fillText(link.replace(/^https?:\/\//, ""), W / 2, y + 70);
  x.font = "500 26px 'IBM Plex Sans', sans-serif"; x.fillStyle = "#555"; x.fillText("Scanne le code pour voir le trajet, les horaires et les infos.", W / 2, H - 60);
  cv.toBlob(b => {
    if (!b) return;
    const name = "essaim-" + (F.slug || "evenement") + ".png", file = new File([b], name, { type: "image/png" });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: F.title }).catch(() => {}); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    toast("Affiche enregistrée : " + name, "#33e1ff");
  }, "image/png");
}
const evLink = F => PUBLIC_ORIGIN + "/e/" + F.slug;
/* Ligne « non listé / organisé par » sur la fiche. */
function evBy(F) {
  const a = [];
  if (F.listed === false) a.push("NON LISTÉ · ACCESSIBLE PAR LIEN");
  if (F.showOwner && F.owner) a.push("ORGANISÉ PAR " + esc(F.owner).toUpperCase());
  return a.length ? '<p class="coord" style="margin:-4px 0 12px;color:#ff74b9">' + a.join(" · ") + '</p>' : "";
}
/* Onglets en haut des vues de l'événement rejoint. */
function evTabs(k) {
  if (!S.EV || !S.EV.full) return "";
  const u = evUnread();
  return '<div class="segs">' + [["ev-infos", "Infos"], ["ev-chat", "Chat" + (u ? '<span class="k">' + u + '</span>' : "")], ["ev-sig", "Signaler"], ["ev-crowd", "Cortège"], ["ev-list", "Tous"]].map(([v, n]) => '<button class="' + (k === v ? "on" : "") + '" data-act="sub" data-k="' + v + '">' + n + '</button>').join("") + '</div>';
}
for (const k of ["ev-infos", "ev-chat", "ev-sig", "ev-crowd", "ev-list"]) {
  const f = VIEWS[k];
  VIEWS[k] = function () { if (k === "ev-chat" && S.EV && S.sheet !== "peek") S.EV.seenChat = now(); return evTabs(k) + f.apply(this, arguments); };
}
VIEWS["ev-new"] = function () {
  if (!S.userOk && !S.adminOk) return '<p class="mut">Il faut un compte organisateur pour créer un événement.</p><button class="btn p sm" data-act="u-start">Réserver un pseudo</button>';
  return '<p class="coord" style="margin:0 0 12px">UN ÉVÉNEMENT EST PUBLIC ET NON CHIFFRÉ : TOUT CE QUI Y EST PUBLIÉ EST LISIBLE PAR TOUS, POLICE COMPRISE.</p>' + evNewForm();
};
VIEWS.inbox = function () {
  const rows = [], me = GR.me.signPk;
  if (S.EV && S.EV.full) {
    const F = S.EV.full, last = F.chat[F.chat.length - 1], u = evUnread();
    rows.push({ t: last ? last.t : F.start, h: '<button class="conv pub' + (u ? " new" : "") + '" data-act="conv" data-ev="1"><span class="av"><span>' + esc(F.title.slice(0, 1).toUpperCase()) + '</span></span><span class="cb"><span class="ct"><span class="cn">' + esc(F.title) + '</span><span class="coord">' + (last ? hhmm(last.t) : "") + '</span></span><span class="cl"><span class="coord" style="color:#ff74b9">PUBLIC · </span>' + (last ? esc(last.who) + " : " + esc(last.txt) : "Chat public de l'événement.") + '</span></span>' + (u ? '<span class="un">' + (u > 99 ? "99+" : u) + '</span>' : "") + '</button>' });
  }
  S.groups.filter(g => !g.pending).forEach(g => {
    ensureG(g);
    const msgs = g.feed.filter(m => !m.sys), last = msgs[msgs.length - 1], u = gUnread(g), act = g.gid === S.gid;
    const who = last ? (last.mine || last.from === me ? "Toi" : last.who) : "";
    const txt = last ? (last.txt || "Pièce jointe") : "Aucun message pour l'instant.";
    rows.push({ t: last ? last.t : g.gStart, h: '<button class="conv' + (u ? " new" : "") + '" data-act="conv" data-g="' + g.gid + '"><span class="av">' + esc(g.gname.slice(0, 1).toUpperCase()) + '</span><span class="cb"><span class="ct"><span class="cn">' + esc(g.gname) + '</span><span class="coord">' + (last ? hhmm(last.t) : "") + '</span></span><span class="cl">' + (act ? '<span class="coord" style="color:#33e1ff">SUR LA CARTE · </span>' : "") + (who ? esc(who) + " : " : "") + esc(txt) + '</span></span>' + (u ? '<span class="un">' + (u > 99 ? "99+" : u) + '</span>' : "") + '</button>' });
  });
  rows.sort((a, b) => b.t - a.t);
  if (!rows.length) return '<div class="empty">Aucune conversation. Crée ou rejoins un groupe pour discuter.</div><button class="btn p sm" style="margin-top:10px" data-act="groups">Mes groupes</button>';
  return rows.map(r => r.h).join("") + '<p class="coord" style="margin:12px 0 0">LES GROUPES SONT CHIFFRÉS DE BOUT EN BOUT. LE CHAT D\'UN ÉVÉNEMENT EST PUBLIC.</p>';
};
Object.assign(SUB, {
  inbox: ["Messages", "fil"], "ev-new": ["Créer un événement", "prog"],
  "ev-infos": ["Infos & horaires", "prog"], "ev-chat": ["Chat public", "fil"], "ev-sig": ["Signaler (public)", "signaler"], "ev-crowd": ["Carte du cortège", "regroup"], "ev-leave": ["Quitter l'événement", "trash", 1],
  "ev-list": ["Tous les événements", "prog"], "ev-view": ["Fiche de l'événement", "prog"],
  "ev-org": ["Organiser", "trajet"], "ev-mod": ["Modération", "eye"], admin: ["Administration", "user"], "sig-choose": ["Signaler", "signaler"]
});
Object.assign(ACT, {
  "ev-join"(el) { evJoin(el.dataset.id); },
  "ev-view"(el) {
    const id = el.dataset.id; S.evPvId = id; if (!S.EV || S.EV.id !== id) { S.evPv = null; evSend({ t: "evpeek", id }); } else evFit(S.EV.full && S.EV.full.route);
    S.tab = "ev-view"; setSheet("half"); render();
  },
  "ev-go"(el) {
    if (el.dataset.ll) { startNav({ k: "point", at: el.dataset.ll.split(",").map(Number), name: el.dataset.n }); S.tab = "route"; return render(); }
    const id = el.dataset.id, g = SESSION.data.going || (SESSION.data.going = {}), on = !g[id];
    if (on) g[id] = true; else delete g[id]; SESSION.save();
    evSend({ t: "evgo", id, pid: evPid(id), on });
    toast(on ? "Noté : tu participes. Tu seras prévenu 30 min avant." : "Tu ne participes plus.", "#33e1ff"); render();
  },
  "ev-fit-pv"() { const F = evShown(); if (F) { if (innerWidth < 760) setSheet("peek"); evFit(F.route); } },
  "ev-go-start"(el) { startNav({ k: "point", at: el.dataset.ll.split(",").map(Number), name: "Départ du cortège" }); S.tab = "route"; render(); },
  "ev-open"(el) { evJoin(el.dataset.id, true); },
  "ev-place"() { if (!S.EV) return; const cc = map.getCenter(); evSend({ t: "evset", id: S.EV.id, patch: { at: [+cc.lng.toFixed(5), +cc.lat.toFixed(5)], city: ((document.getElementById("eo-city") || {}).value || "").trim().slice(0, 60) } }); toast("Lieu de l'événement placé au centre de la carte.", "#33e1ff"); },
  "ev-newdraft"() { S.newDraft = S.newDraft === false; render(); },
  "ev-publish"(el) { const id = (el.dataset && el.dataset.id) || (S.EV && S.EV.id); if (!id) return; if (!confirm("Publier l'événement ? Il apparaîtra chez tous les utilisateurs.")) return; evSend({ t: "evset", id, patch: { draft: false } }); toast("Événement publié.", "#ff2e93"); },
  "ev-unpublish"(el) { const id = (el && el.dataset && el.dataset.id) || (S.EV && S.EV.id); if (!id || !confirm("Repasser en brouillon ? L'événement disparaît pour les participants.")) return; evSend({ t: "evset", id, patch: { draft: true } }); },
  "ev-leave"() { if (confirm("Quitter l'événement ?")) evLeave(); },
  "ev-fit"() { const F = S.EV && S.EV.full; if (!F || F.route.length < 2) return; const b = new maplibregl.LngLatBounds(); F.route.forEach(p => b.extend(p)); setSheet("peek"); try { map.fitBounds(b, { padding: 80, maxZoom: 16, duration: 900 }); } catch (e) {} },
  "ev-pick-sig"(el) { S.pick = { k: "evsig", t: el.dataset.t }; document.body.classList.add("picking"); render(); },
  "ev-sigconf"(el) { evSend({ t: "evsigconf", id: S.EV.id, pid: evPid(S.EV.id), sid: el.dataset.id }); toast("Merci : signalement prolongé de 15 min.", "#33e1ff"); },
  "ev-siggone"(el) {
    const s = S.EV && S.EV.full && S.EV.full.sigs.find(x => x.id === el.dataset.id);
    evSend({ t: "evsiggone", id: S.EV.id, pid: evPid(S.EV.id), sid: el.dataset.id });
    if (!s || isEvAdmin() || s.pid === evPid(S.EV.id)) return;
    toast(S.EV.muffled ? "Ton vote ne compte pas pour l'instant." : "Vote « plus là » compté. Il faut au moins 2 votes, et plus que de confirmations, pour le retirer.", "#33e1ff");
  },
  "fab-msg"() { setTab("inbox"); },
  "fab-ev"() { setTab(S.EV ? "ev-infos" : "ev-list"); },
  conv(el) { if (el.dataset.ev) return openEvChat(); const id = el.dataset.g; if (id !== S.gid) switchG(id); setTab("fil"); },
  "ev-seg"(el) { S.evSeg = el.dataset.k; render(); },
  "join-open"() { S.joinOpen = !S.joinOpen; renderScr(); if (S.joinOpen) setTimeout(() => { const i = document.getElementById("join-in"); if (i) i.focus(); }, 50); },
  "ev-watch"() { if (S.EV) evSend({ t: "evwatch", id: S.EV.id }); },
  "ev-muffle"(el) { const on = el.dataset.on === "1"; evSend({ t: "evmuffle", id: S.EV.id, pid: el.dataset.pid, on }); toast(on ? "Participant en sourdine." : "Participant réhabilité : compteurs remis à zéro.", "#33e1ff"); },
  "ev-ban"(el) { if (confirm("Bannir ce participant de l'événement ? Ses signalements disparaissent et il ne pourra plus revenir.")) { evSend({ t: "evban", id: S.EV.id, pid: el.dataset.pid }); toast("Participant banni de l'événement.", "#33e1ff"); } },
  "ev-del"(el) { evSend({ t: "evdel", id: S.EV.id, mid: el.dataset.id }); },
  "ev-mute"(el) { if (confirm("Rendre muet ce participant dans l'événement ?")) { evSend({ t: "evmute", id: S.EV.id, pid: el.dataset.pid, on: true }); toast("Participant rendu muet.", "#33e1ff"); } },
  "ev-help"() { const E2 = S.EV; if (!E2) return; E2.helping = !E2.helping; if (E2.helping) { if (!S.realPos) ACT.gps(); E2.lastCell = null; crowdTick(); } else evSend({ t: "evcell", id: E2.id, cell: null }); render(); },
  "ev-edit-route"() { S.edit = (S.EV.full.route.length > 1 ? S.EV.full.route : [S.me]).map(p => p.slice()); S.editEv = true; S.pick = { k: "route" }; document.body.classList.add("picking"); drawRoutes(); drawMarkers(); render(); },
  "ev-rally"() { S.pick = { k: "evrally" }; document.body.classList.add("picking"); render(); },
  "ev-rally-del"(el) { evSend({ t: "evset", id: S.EV.id, patch: { rallies: S.EV.full.rallies.filter(r => r.id !== el.dataset.id) } }); },
  "ev-prog-del"(el) { evSend({ t: "evset", id: S.EV.id, patch: { prog: S.EV.full.prog.filter(p => p.id !== el.dataset.id) } }); },
  "ev-end"() { ACT["ev-del"]({ dataset: {} }); },
  "ev-del"(el) {
    const id = (el.dataset && el.dataset.id) || (S.EV && S.EV.id); if (!id) return;
    const e = S.evs.find(x => x.id === id) || (S.EV && S.EV.full && S.EV.id === id ? S.EV.full : null);
    if (!confirm("Supprimer « " + (e ? e.title : "cet événement") + " » pour tout le monde ? Infos, tracé, chat et signalements seront effacés. Impossible à annuler.")) return;
    evSend({ t: "evend", id }); toast("Événement supprimé.", "#33e1ff");
  },
  "ev-route-del"() { if (!S.EV || !confirm("Effacer le tracé de l'événement pour tout le monde ?")) return; evSend({ t: "evset", id: S.EV.id, patch: { route: [] } }); toast("Tracé effacé.", "#33e1ff"); },
  "ev-route-fit"() { const r = S.EV && S.EV.full && S.EV.full.route; if (!r || r.length < 2) return; const b = new maplibregl.LngLatBounds(); r.forEach(p => b.extend(p)); try { map.fitBounds(b, { padding: 80, maxZoom: 16, duration: 900 }); } catch (e) {} setSheet("peek"); },
  "adm-tab"(el) { S.admTab = el.dataset.k; if (S.admTab === "users") evSend({ t: "userlist", q: "" }); render(); },
  "u-form"(el) { S.userForm = S.userForm === el.dataset.k ? null : el.dataset.k; S.userErr = null; renderScr(); },
  "u-start"() { S.userForm = "reg"; openScr("profile"); },
  "u-out"() { evSend({ t: "userout" }); delete SESSION.data.user; SESSION.save(); S.userOk = null; toast("Déconnecté du compte organisateur.", "#33e1ff"); renderScr(); render(); },
  "u-del"() { if (!S.userOk || !confirm("Supprimer ton compte organisateur « " + S.userOk.id + " » ? Le pseudo sera libéré. Tes événements restent jusqu'à leur fin, gérés par l'équipe ESSAIM.")) return; evSend({ t: "userdel" }); },
  "u-ban"(el) { const on = el.dataset.on === "1"; if (on && !confirm("Suspendre le compte « " + el.dataset.id + " » ? Il est déconnecté partout et ne peut plus créer d'événement.")) return; evSend({ t: "userban", id: el.dataset.id, on }); },
  "en-owner"() { S.newShowOwner = !S.newShowOwner; render(); },
  "ev-owner"() { if (!S.EV || !S.EV.full) return; evSend({ t: "evset", id: S.EV.id, patch: { showOwner: !S.EV.full.showOwner } }); },
  "ev-listed"(el) { const id = el.dataset.id || (S.EV && S.EV.id), on = el.dataset.on === "1"; if (!id) return; if (!confirm(on ? "Rendre cet événement public maintenant ? Il apparaîtra chez tout le monde à moins de " + EV_RADIUS_KM + " km." : "Retirer cet événement de la liste publique ? Seuls ceux qui ont le lien le verront.")) return; evSend({ t: "evset", id, patch: { listed: on } }); },
  "ev-share"(el) { ACT["adm-org"]({ dataset: { id: el.dataset.id, tab: "share" } }); },
  "ev-poster"() { if (S.EV && S.EV.full && S.EV.full.slug) evPoster(S.EV.full, evLink(S.EV.full)); },
  "share-ev"() { const F = S.EV && S.EV.full; if (!F || !F.slug) return; navigator.share({ title: F.title, text: F.title + " · sur ESSAIM", url: evLink(F) }).catch(() => {}); },
  "adm-new"() { S.admNew = !S.admNew; render(); },
  "adm-org"(el) { const id = el.dataset.id; S.orgTab = el.dataset.tab || "gen"; if (!S.EV || S.EV.id !== id) evJoin(id, true); S.tab = "ev-org"; setSheet("half"); render(); },
  "org-tab"(el) { S.orgTab = el.dataset.k; render(); },
  "adm-out"() { delete SESSION.data.admin; SESSION.save(); S.adminOk = null; S.adminList = null; GR.net.wake(); toast("Déconnecté de l'administration.", "#33e1ff"); render(); },
  "adm-del"(el) { if (confirm("Retirer l'admin « " + el.dataset.id + " » ?")) evSend({ t: "admindel", id: el.dataset.id }); }
});
/* Formulaires */
document.addEventListener("submit", e => {
  const id = e.target.id; const v = x => (document.getElementById(x) || {}).value || "";
  if (id === "evchat-f") { const txt = v("evchat-in").trim(); if (!txt || !S.EV) return; evSend({ t: "evmsg", id: S.EV.id, pid: evPid(S.EV.id), who: myName(), txt: txt.slice(0, 280) }); document.getElementById("evchat-in").value = ""; }
  if (id === "adm-f") {
    const aid = v("adm-id").trim().toLowerCase(), pw = v("adm-pw");
    if (!C.adminIdOk(aid)) return toast("Identifiant invalide.", "#ff7a1f");
    if (pw.length < C.ADMIN_PW_MIN) return toast("Mot de passe trop court.", "#ff7a1f");
    S.adminBusy = true; render();
    setTimeout(() => { const k = C.adminKeys(aid, pw); SESSION.data.admin = { id: aid, sk: k.sk }; SESSION.save(); if (S.nonce) evSend({ t: "admin", id: aid, sig: C.signText(k.sk, C.adminChallenge(S.nonce)) }); setTimeout(() => { if (!S.adminOk) { S.adminBusy = false; render(); } }, 4000); }, 30);
  }
  if (id === "user-f") {
    const uid = C.normUserId(v("u-id")), code = v("u-code");
    if (!C.userIdOk(uid)) return toast("Pseudo : 3 à 24 caractères, lettres minuscules, chiffres, point, tiret ou souligné.", "#ff7a1f");
    if (!C.userCodeOk(code)) return toast("Le code fait exactement 6 chiffres.", "#ff7a1f");
    if (S.userForm === "reg") {
      if (code !== v("u-code2")) return toast("Les deux codes ne sont pas identiques.", "#ff7a1f");
      if (/^(\d)\1{5}$/.test(code) || "0123456789".includes(code) || "9876543210".includes(code)) return toast("Code trop simple : évite 111111, 123456…", "#ff7a1f");
    }
    return userSend(S.userForm === "reg" ? "reg" : "login", uid, code);
  }
  if (id === "userpw-f" && S.userOk) {
    const code = v("u-code");
    if (!C.userCodeOk(code)) return toast("Le code fait exactement 6 chiffres.", "#ff7a1f");
    if (code !== v("u-code2")) return toast("Les deux codes ne sont pas identiques.", "#ff7a1f");
    return userSend("pw", S.userOk.id, code);
  }
  if (id === "evslug-f" && S.EV) {
    const sl = v("es-slug").trim().toLowerCase();
    if (!/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(sl)) return toast("Adresse : 3 à 40 caractères, lettres minuscules, chiffres et tirets.", "#ff7a1f");
    evSend({ t: "evset", id: S.EV.id, patch: { slug: sl } }); toast("Adresse changée : l'ancien lien et l'ancien QR code ne marchent plus.", "#33e1ff");
    return;
  }
  if (id === "ulist-f") { evSend({ t: "userlist", q: v("ul-q").trim().toLowerCase().slice(0, 24) }); return; }
  if (id === "evnew-f") {
    const start = readWhen("en-day", "en-s"), ends = start + Number(v("en-h") || 4) * 60 * MIN, draft = S.newDraft !== false;
    if (ends <= now()) return toast("Cette date est déjà passée.", "#ff7a1f");
    const cc = map.getCenter();
    const sl = (v("en-slug") || "").trim().toLowerCase();
    if (sl && !/^[a-z0-9][a-z0-9-]{1,38}[a-z0-9]$/.test(sl)) return toast("Adresse : 3 à 40 caractères, lettres minuscules, chiffres et tirets.", "#ff7a1f");
    S.createTry = now();
    evSend({ t: "evcreate", ev: { title: v("en-t").trim().slice(0, 80), desc: v("en-d").trim().slice(0, 500), start, ends, draft, at: [+cc.lng.toFixed(5), +cc.lat.toFixed(5)], city: v("en-city").trim().slice(0, 60) || undefined, slug: sl || undefined, showOwner: !!(S.userOk && S.newShowOwner) } });
    toast(draft ? "Brouillon créé : prépare-le, puis publie-le." : S.adminOk ? "Événement publié : il apparaît chez tout le monde." : "Événement publié : partage son lien ou son QR code (onglet Partager).", "#ff2e93");
    S.admNew = false; S.orgTab = "map";
  }
  if (id === "evwhen-f" && S.EV) { const start = readWhen("ew-d", "ew-t"), ends = start + Number(v("ew-h") || 4) * 60 * MIN; if (ends <= now()) return toast("Cette date est déjà passée.", "#ff7a1f"); evSend({ t: "evset", id: S.EV.id, patch: { start, ends } }); toast("Date changée : " + evWhen(start) + ".", "#33e1ff"); }
  if (id === "evorg-f" && S.EV) { evSend({ t: "evset", id: S.EV.id, patch: { title: v("eo-t").trim().slice(0, 80) || S.EV.full.title, desc: v("eo-d").slice(0, 500), infos: v("eo-i").slice(0, 2000) } }); toast("Infos publiées.", "#33e1ff"); }
  if (id === "evprog-f" && S.EV) { const it = { id: rid(), t: v("ep-t") || "12:00", title: v("ep-n").trim().slice(0, 60) || "Rendez-vous", at: null }; evSend({ t: "evset", id: S.EV.id, patch: { prog: S.EV.full.prog.concat([it]) } }); }
  if (id === "admadd-f") { const nid = v("adm-new").trim().toLowerCase(); if (!C.adminIdOk(nid)) return toast("Identifiant : 3 à 32 caractères (lettres, chiffres, . _ -).", "#ff7a1f"); const pw = C.newAdminPassword(); const k = C.adminKeys(nid, pw); evSend({ t: "adminadd", id: nid, pk: k.pk }); S.newAdminPw = { id: nid, pw }; render(); }
  if (id === "admpw-f") { const pw = v("admpw-n"); if (pw.length < C.ADMIN_PW_MIN) return toast("12 caractères minimum.", "#ff7a1f"); const k = C.adminKeys(S.adminOk.id, pw); evSend({ t: "adminpw", pk: k.pk }); SESSION.data.admin = { id: S.adminOk.id, sk: k.sk }; SESSION.save(); toast("Mot de passe admin changé.", "#33e1ff"); }
});
/* Touche la carte : signalement public, ralliement public */
map.on("click", e => {
  const P = S.pick; if (!P || !S.EV) return; const ll = [e.lngLat.lng, e.lngLat.lat];
  if (P.k === "evsig") { evSend({ t: "evsig", id: S.EV.id, pid: evPid(S.EV.id), sid: rid(), type: P.t, at: ll }); S.pick = null; document.body.classList.remove("picking"); render(); toast(SIG[P.t].w + " signalé à tout l'événement (public).", SIG[P.t].c); }
  else if (P.k === "evrally") { const n = prompt("Nom du ralliement", "Ralliement " + (S.EV.full.rallies.length + 1)); S.pick = null; document.body.classList.remove("picking"); if (n) evSend({ t: "evset", id: S.EV.id, patch: { rallies: S.EV.full.rallies.concat([{ id: rid(), name: n.slice(0, 60), at: ll }]) } }); render(); }
});

/* Ouverture depuis une notification (web : message du service worker ; Android : toucher la notification). */
if (!isNative && "serviceWorker" in navigator) navigator.serviceWorker.addEventListener("message", e => { if (e.data && e.data.essaimOpen !== undefined) setTimeout(() => openFromNotif(e.data.essaimOpen), 200); });
onNotifTap(tag => setTimeout(() => openFromNotif(tag), 300));

/* ============ Démarrage ============ */
GR.resume();
for (const g of S.groups) { ensureG(g); decorate(g); if (!g.pending) hello(g); }
switchG(SESSION.data.activeGid && S.groups.find(g => g.gid === SESSION.data.activeGid) ? SESSION.data.activeGid : (S.groups[0] ? S.groups[0].gid : null));
if (!S.groups.length) S.sheet = "half";
GR.medicWatch(S.me);
if (isNative) nativeGps();
else if (navigator.permissions && navigator.geolocation) navigator.permissions.query({ name: "geolocation" }).then(p => { if (p.state === "granted") ACT.gps(); }).catch(() => {});
if (INVITE) setTimeout(() => joinInvite(INVITE), 300);
{ const o = sessionStorage.getItem("essaim-ouvrir"); if (o !== null) { sessionStorage.removeItem("essaim-ouvrir"); setTimeout(() => openFromNotif(o), 1500); } }
document.body.classList.toggle("eco", false); modeBtns(); render(); updProfBtn(); setTimeout(() => setSheet(S.sheet), 50);
/* Poignées internes, utilisées par la démo. */
return { S, UI, GR, ACT, render, drawMarkers, drawRoutes, setTab, setSheet, switchG, ensureG, decorate, fly };
}
