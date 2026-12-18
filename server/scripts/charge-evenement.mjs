/*
 * Test de charge d'un événement public (à lancer depuis server/, sur un relais LOCAL) :
 *   node scripts/charge-evenement.mjs <url ws> <participants> <durée s> <montée s>
 * Crée un compte organisateur et un événement de test.
 */
/* Charge sur un événement public : N participants rejoignent, « je participe », chat, carte du cortège. */
import WebSocket from "ws";
import * as C from "@essaim/crypto";
import { randomBytes } from "node:crypto";
await C.ready();
const [url, N = "2000", DUR = "60", RAMP = "30"] = process.argv.slice(2);
const n = +N, dur = +DUR * 1000, ramp = +RAMP * 1000;
const b64 = (k) => randomBytes(k).toString("base64url");
// 1. Un organisateur crée l'événement.
const id = await new Promise((res) => {
  const ws = new WebSocket(url, { headers: { "x-forwarded-for": "9.9.9.9" } });
  const k = C.userKeys("charge-" + b64(3).toLowerCase().replace(/[^a-z0-9]/g, "a"), "583920");
  let pseudo = null;
  ws.on("message", (d) => {
    const f = JSON.parse(d.toString());
    if (f.t === "hi") { pseudo = "charge" + Math.floor(Math.random() * 1e6); const kk = C.userKeys(pseudo, "583920"); ws._k = kk; ws.send(JSON.stringify({ t: "userreg", id: pseudo, pk: kk.pk, sig: C.signText(kk.sk, C.userChallenge(f.nonce)) })); }
    if (f.t === "userok") ws.send(JSON.stringify({ t: "evcreate", ev: { title: "Test de charge", desc: "", start: Date.now() - 60000, ends: Date.now() + 3600_000, draft: false, at: [3.88, 43.61] } }));
    if (f.t === "evcreated") res(f.id);
    if (f.t === "err") console.log("orga err", f.code);
  });
});
console.log("événement", id);
let open = 0, closed = 0, sent = 0, recv = 0, lists = 0, lat = [], errs = {};
const clients = [];
const t0 = Date.now();
function client(i) {
  const ws = new WebSocket(url, { headers: { "x-forwarded-for": `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` } });
  const pid = b64(16), c = { ws, timers: [] };
  const S = (f) => { if (ws.readyState === 1) { ws.send(JSON.stringify(f)); sent++; } };
  ws.on("open", () => {
    open++;
    S({ t: "evjoin", id, pid });
    c.timers.push(setTimeout(() => S({ t: "evgo", id, pid, on: true }), Math.random() * 5000));
    const lng = 3.875 + Math.random() * 0.01, lat0 = 43.605 + Math.random() * 0.01;
    c.timers.push(setInterval(() => S({ t: "evcell", id, cell: Math.round(lng / 0.0019) + ":" + Math.round(lat0 / 0.00135) }), 30000));
    if (i % 20 === 0) c.timers.push(setInterval(() => S({ t: "evmsg", id, pid, who: "P" + i, txt: "T" + Date.now().toString(36) + " message" }), 15000));
  });
  ws.on("message", (d) => {
    recv++;
    const s = d.toString();
    if (s.startsWith('{"t":"evs"')) lists++;
    else if (s.startsWith('{"t":"err"')) { const k = JSON.parse(s).code; errs[k] = (errs[k] || 0) + 1; }
    else if (s.startsWith('{"t":"evmsg"')) { const m = s.match(/"txt":"T([0-9a-z]+) /); if (m) lat.push(Date.now() - parseInt(m[1], 36)); }
  });
  ws.on("error", () => {});
  ws.on("close", () => closed++);
  clients.push(c);
}
for (let i = 0; i < n; i++) setTimeout(() => client(i), (i / n) * ramp);
const pct = (a, p) => { if (!a.length) return "-"; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] + " ms"; };
const show = (w) => console.log(`${w} connectés ${open - closed}/${n} · envoyés ${sent} · reçus ${recv} (dont listes ${lists}) · chat médian ${pct(lat, 0.5)} · p95 ${pct(lat, 0.95)} · p99 ${pct(lat, 0.99)} · erreurs ${JSON.stringify(errs)}`);
const tick = setInterval(() => { show(`[${((Date.now() - t0) / 1000).toFixed(0)}s]`); lat = lat.slice(-50000); }, 15000);
setTimeout(() => { clearInterval(tick); show("FIN"); for (const c of clients) { c.timers.forEach(clearInterval); try { c.ws.terminate(); } catch {} } setTimeout(() => process.exit(0), 500); }, ramp + dur);
