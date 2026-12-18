/*
 * DÉMO — scénario simulé à Montpellier, pour présenter ESSAIM et tourner la
 * vidéo. Rien de réel : membres, messages, signalements, événement public et
 * cortège sont inventés. Météo, avions, trafic et points utiles, eux, sont
 * les vraies données du moment.
 */
import { crowdCell } from "@essaim/protocol";
import type { AppHandles } from "../app.js";
import type { FakeGroups } from "./fake";

type LL = [number, number];
type Any = Record<string, any>;

const MIN = 60_000;
const rid = (): string => Math.random().toString(36).slice(2, 11);

/** Trajet Comédie → Esplanade → Corum → Peyrou. */
const ROUTE: LL[] = [[3.8797, 43.6084], [3.8812, 43.6101], [3.8818, 43.6125], [3.8821, 43.614], [3.879, 43.6149], [3.876, 43.6151], [3.8736, 43.6147], [3.8718, 43.6129], [3.8712, 43.6112]];

function dist(a: LL, b: LL): number {
  const R = 6371000, r = Math.PI / 180;
  const x = Math.sin(((b[1] - a[1]) * r) / 2) ** 2 + Math.cos(a[1] * r) * Math.cos(b[1] * r) * Math.sin(((b[0] - a[0]) * r) / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
function along(line: LL[], t: number): LL {
  const seg: number[] = [];
  let tot = 0;
  for (let i = 1; i < line.length; i++) {
    const d = dist(line[i - 1]!, line[i]!);
    seg.push(d);
    tot += d;
  }
  let target = Math.max(0, Math.min(1, t)) * tot;
  for (let i = 0; i < seg.length; i++) {
    if (target <= seg[i]!) {
      const f = seg[i] ? target / seg[i]! : 0, a = line[i]!, b = line[i + 1]!;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    target -= seg[i]!;
  }
  return line[line.length - 1]!;
}
function bearing(a: LL, b: LL): number {
  const r = Math.PI / 180, y = Math.sin((b[0] - a[0]) * r) * Math.cos(b[1] * r), x = Math.cos(a[1] * r) * Math.sin(b[1] * r) - Math.sin(a[1] * r) * Math.cos(b[1] * r) * Math.cos((b[0] - a[0]) * r);
  return (Math.atan2(y, x) / r + 360) % 360;
}
const jitter = (p: LL, m: number): LL => [p[0] + ((Math.random() - 0.5) * m) / 80000, p[1] + ((Math.random() - 0.5) * m) / 111000];

interface Mem {
  pk: string;
  name: string;
  t: number;
  v: number;
  off?: number;
  stale?: boolean;
  paused?: boolean;
  contact?: string;
}

export function runDemo(H: AppHandles, GR: FakeGroups): void {
  const { S, UI } = H;
  const now = Date.now();
  const me = GR.me.signPk as string;

  /* ---------- Membres ---------- */
  const M: Mem[] = [
    { pk: "nox", name: "Nox", t: 0.36, v: 0.0009, contact: "Signal : nox.42" },
    { pk: "vega", name: "Vega", t: 0.2, v: 0.001 },
    { pk: "remi", name: "Rémi", t: 0.5, v: 0.0011 },
    { pk: "lynx", name: "Lynx", t: 0.28, v: 0.0009 },
    { pk: "orca", name: "Orca", t: 0.1, v: 0.0008 },
    { pk: "pixel", name: "Pixel", t: 0.44, v: 0.001 },
    { pk: "sacha", name: "Sacha", t: 0.04, v: 0, stale: true },
    { pk: "ziggy", name: "Ziggy", t: 0.02, v: 0, paused: true },
  ];

  /* ---------- Un autre groupe, pour la boîte de messages ---------- */
  GR.create(
    H.ensureG({
      gname: "Potes — après la manif",
      gkind: "autre",
      gStart: now - 2 * 60 * MIN,
      groupEnds: now + 10 * 60 * MIN,
      opts: { approve: false, membersSignal: true },
      members: [{ id: "mila", name: "Mila", boxPk: "", contact: "" }, { id: "jo", name: "Jo", boxPk: "", contact: "" }],
      feed: [
        { id: "a1", who: "Mila", from: "mila", t: now - 50 * MIN, txt: "On se retrouve où après ?", r: {}, rp: {} },
        { id: "a2", who: "Jo", from: "jo", t: now - 18 * MIN, txt: "Terrasse place Jean-Jaurès, je garde une table.", r: {}, rp: {} },
      ],
      seenAt: now - 60 * MIN,
    }),
  );

  /* ---------- Le groupe ---------- */
  const g = GR.create(
    H.ensureG({
      gname: "Manif — Comédie → Peyrou",
      gkind: "manif",
      gStart: now - 35 * MIN,
      groupEnds: now + 5 * 60 * MIN,
      approve: false,
      opts: { approve: false, membersSignal: true },
      route: ROUTE,
      routeNotes: "Restez par groupes de 3. Sérum phy et masque dans le sac. Point de repli : Peyrou.",
      rallies: [
        { id: "r1", name: "Marches du Corum", at: [3.8823, 43.6137], by: "Nova" },
        { id: "r2", name: "Repli — Peyrou", at: [3.8712, 43.611], by: "Nova" },
      ],
      zones: [{ id: "z1", name: "Zone du cortège", poly: [[3.8775, 43.6075], [3.8845, 43.6095], [3.8845, 43.616], [3.8695, 43.6165], [3.869, 43.6100]], in: {} }],
      prog: [
        { id: "p1", t: "14:00", title: "Départ place de la Comédie", at: [3.8797, 43.6084] },
        { id: "p2", t: "15:30", title: "Prises de parole au Peyrou", at: [3.8712, 43.611] },
        { id: "p3", t: "17:00", title: "Fin et dispersion", at: null },
      ],
      roles: { nox: "coorga", vega: "medic", remi: "eclaireur" },
      buddy: "vega",
      buddyMax: 150,
      myContact: false,
      share: { on: true, dur: 120, until: now + 2 * 60 * MIN },
      members: M.map((m) => ({ id: m.pk, name: m.name, boxPk: "", contact: m.contact ?? "" })),
      feed: [
        { id: "f0", who: "ESSAIM", sys: true, t: now - 35 * MIN, txt: "Groupe créé. Tout sera effacé à la fin.", r: {} },
        { id: "f1", who: "Nova", from: me, mine: true, orga: true, t: now - 26 * MIN, txt: "Départ 14:00 place de la Comédie. On remonte l'Esplanade jusqu'au Corum puis le Peyrou.", r: { VU: 7, "+1": 3 }, rp: {} },
        { id: "f2", who: "Rémi", from: "remi", t: now - 9 * MIN, txt: "Je passe devant pour repérer, je vous dis si ça bloque.", r: { VU: 5 }, rp: {} },
        { id: "f3", who: "Nox", from: "nox", orga: true, t: now - 4 * MIN, txt: "On évite la rue de la Loge, passage par l'Esplanade. Ralliement aux marches du Corum si on se perd.", r: { VU: 6, "EN ROUTE": 4 }, rp: {} },
      ],
      signals: [
        { id: "s1", type: "police", at: [3.8766, 43.6116], t: now - 6 * MIN, exp: now + 9 * MIN, conf: 3, confs: ["remi", "lynx", "orca"], by: "Rémi", from: "remi" },
        { id: "s2", type: "cortege", at: [3.8814, 43.611], t: now - 3 * MIN, exp: now + 12 * MIN, conf: 2, confs: ["nox", "vega"], by: "Nox", orga: true, from: "nox" },
      ],
    }),
  );
  H.switchG(g.gid);

  /* ---------- Toi : tu marches derrière la tête du cortège ---------- */
  let myT = 0.16;
  S.realPos = true;
  S.me = along(ROUTE, myT);

  const place = () => {
    const t = Date.now();
    for (const m of M) {
      if (m.paused) continue;
      if (!m.stale) m.t = (m.t + m.v) % 1;
      const p = jitter(along(ROUTE, m.t), 14);
      const hd = bearing(along(ROUTE, Math.max(0, m.t - 0.01)), along(ROUTE, m.t));
      UI.pos(g, m.pk, { k: "pos", at: p, hd, until: t + 2 * 3600_000, t: m.stale ? t - 12 * MIN : t });
    }
    const prev = S.me as LL;
    myT = Math.min(0.97, myT + 0.0009);
    S.me = along(ROUTE, myT);
    if (dist(prev, S.me) > 0.5) S.hd = bearing(prev, S.me);
    H.drawMarkers();
  };
  place();
  setInterval(place, 2000);
  setTimeout(() => H.fly(S.me as LL), 1500);

  /* ---------- Événement public : Marche pour le climat ---------- */
  const EVR: LL[] = [[3.8797, 43.6084], [3.8812, 43.6101], [3.8818, 43.6125], [3.8821, 43.614], [3.879, 43.6149], [3.876, 43.6151], [3.8736, 43.6147], [3.8718, 43.6129], [3.8712, 43.6112]];
  const net = GR.net;
  net.ev = {
    id: "ev-demo",
    title: "Marche pour le climat",
    at: [3.8797, 43.6084],
    city: "Montpellier",
    desc: "Grande marche de la Comédie au Peyrou. Familles bienvenues, cortège festif en tête.",
    start: now - 40 * MIN,
    ends: now + 4 * 60 * MIN,
    n: 1243,
    going: 3870,
    route: EVR,
    rallies: [{ id: "er1", name: "Point familles — Esplanade", at: [3.8822, 43.6108] }],
    prog: [
      { id: "ep1", t: "14:00", title: "Rassemblement place de la Comédie", at: [3.8797, 43.6084] },
      { id: "ep2", t: "14:30", title: "Départ du cortège", at: null },
      { id: "ep3", t: "16:00", title: "Concert au Peyrou", at: [3.8712, 43.6112] },
    ],
    infos: "Sérum phy et eau conseillés. Poste de secours au Corum. Contact juridique sur place : chasubles orange.",
    sigs: [],
    chat: [
      { id: "ec1", t: now - 30 * MIN, who: "Orga", txt: "Bienvenue sur la marche. Restez sur le tracé, on avance doucement.", pid: "orga", admin: true },
      { id: "ec2", t: now - 12 * MIN, who: "Léa", txt: "Le cortège de tête arrive à l'Esplanade.", pid: "lea", admin: false },
    ],
  };
  let head = 0.32;
  const heat = () => {
    head = Math.min(0.9, head + 0.002);
    const cells = new Map<string, number>();
    for (let k = 0; k < 140; k++) {
      const t = head - Math.random() * 0.28;
      if (t < 0) continue;
      const p = jitter(along(EVR, t), 90);
      const c = crowdCell(p[0], p[1]);
      cells.set(c, (cells.get(c) ?? 0) + 1 + Math.floor(Math.random() * 6));
    }
    UI.other({ t: "evheat", id: "ev-demo", cells: [...cells].filter(([, n]) => n >= 5) });
  };
  setTimeout(() => net.pushList(), 1200);
  // Au bout de 20 s, on rejoint la marche : fiche, tracé public et cortège en violet.
  setTimeout(() => H.ACT["ev-open"]!({ dataset: { id: "ev-demo" } }), 20_000);
  setTimeout(() => { if (S.tab === "ev-infos") H.setSheet("peek"); }, 29_000);
  setInterval(heat, 4000);

  /* ---------- Ce qui se passe pendant la démo ---------- */
  const say = (pk: string, txt: string, x: Any = {}) => UI.apply(g, { e: rid(), k: "msg", m: { id: rid(), t: Date.now(), txt, ...x } }, pk, false);
  const sig = (pk: string, type: string, at: LL) => UI.apply(g, { e: rid(), k: "sig", id: rid(), type, at, t: Date.now() }, pk, false);
  const conf = (pk: string) => {
    const s = (g.signals as Any[]).slice(-1)[0];
    if (s) UI.apply(g, { e: rid(), k: "sigconf", id: s.id, t: Date.now() }, pk, false);
  };
  const evSay = (who: string, txt: string, admin = false) => {
    const m = { id: rid(), t: Date.now(), who, txt, pid: who, admin };
    net.ev!.chat.push(m);
    UI.other({ t: "evmsg", id: "ev-demo", m });
  };

  const script: [number, () => void][] = [
    [8, () => say("vega", "Gaz vers l'Observatoire, ça pique. Évitez le bas de la place.")],
    [14, () => sig("vega", "gaz", [3.8772, 43.6071])],
    [20, () => conf("lynx")],
    [27, () => say("remi", "Ça avance bien côté Esplanade, on est à mi-chemin.")],
    [36, () => say("nox", "On passe par l'Esplanade. Ralliement aux marches du Corum si on se perd.", { ping: true })],
    [48, () => sig("remi", "helico", [3.8806, 43.6112])],
    [56, () => evSay("Orga", "Pause de 10 min à l'Esplanade, point d'eau à côté du kiosque.", true)],
    [64, () => UI.medic({ id: "md1", at: [3.8803, 43.6098], t: Date.now(), note: "Personne au sol, consciente. Gaz aux yeux.", status: "open" })],
    [70, () => UI.medic({ id: "md1", at: [3.8803, 43.6098], t: Date.now(), note: "Personne au sol, consciente. Gaz aux yeux.", status: "enroute" })],
    [76, () => say("lynx", "Photo du cortège depuis le kiosque, c'est énorme.")],
    [84, () => {
      // Ton binôme prend de l'avance : l'alerte « binôme » se déclenche.
      const v = M.find((m) => m.pk === "vega")!;
      v.t = Math.min(0.95, v.t + 0.12);
    }],
    [92, () => sig("orca", "nasse", [3.8748, 43.6092])],
    [100, () => say("orca", "Attention, ça se resserre vers la rue Foch, passez par le haut.")],
  ];
  for (const [sec, fn] of script) setTimeout(fn, sec * 1000);

  // Ensuite, la vie continue : quelques messages au hasard.
  const lines = [
    ["remi", "Tout va bien derrière le cortège, on avance."],
    ["nox", "On vous attend au prochain ralliement."],
    ["lynx", "Il reste de l'eau au point familles."],
    ["pixel", "Je suis avec Orca, on suit."],
  ];
  setInterval(() => {
    const [pk, txt] = lines[Math.floor(Math.random() * lines.length)]!;
    say(pk!, txt!);
  }, 45_000);
  setTimeout(() => setInterval(() => conf(["remi", "lynx", "orca", "pixel"][Math.floor(Math.random() * 4)]!), 20_000), 110_000);
}
