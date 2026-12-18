/*
 * Test de charge des groupes privés (à lancer depuis server/) :
 *   node scripts/charge-groupes.mjs <url ws> <téléphones> <taille des groupes> <durée s> <montée s> <1 = adresses simulées>
 * Ex. en local : node scripts/charge-groupes.mjs ws://127.0.0.1:8899/ws 3000 10 60 30 1
 * En production, rester sous la limite par adresse et prévenir avant.
 */
/* Test de charge ESSAIM : N téléphones, groupes de G, position toutes les 5 s, message toutes les 60 s. */
import WebSocket from "ws";
import { randomBytes } from "node:crypto";
const [url, N = "500", G = "10", DUR = "60", RAMP = "20", SPOOF = "1"] = process.argv.slice(2);
const n = +N, g = +G, dur = +DUR * 1000, ramp = +RAMP * 1000;
const b64 = (k) => randomBytes(k).toString("base64url");
const rooms = Array.from({ length: Math.ceil(n / g) }, () => ({ room: b64(16), token: b64(32) }));
let open = 0, failed = 0, sent = 0, recv = 0, errs = {}, lat = [], closed = 0;
const clients = [];
const t0 = Date.now();
function client(i) {
  const r = rooms[Math.floor(i / g)];
  const headers = SPOOF === "1" ? { "x-forwarded-for": `10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}` } : {};
  const ws = new WebSocket(url, { headers });
  const slot = b64(12);
  const c = { ws, timers: [] };
  ws.on("open", () => {
    open++;
    ws.send(JSON.stringify({ t: "join", room: r.room, token: r.token, ends: Date.now() + 3600_000 })); sent++;
    c.timers.push(setTimeout(() => {
      c.timers.push(setInterval(() => { if (ws.readyState === 1) { ws.send(JSON.stringify({ t: "pos", room: r.room, slot, data: b64(300), until: Date.now() + 120_000 })); sent++; } }, 5000));
      c.timers.push(setInterval(() => { if (ws.readyState === 1) { ws.send(JSON.stringify({ t: "pub", room: r.room, data: "T" + Date.now().toString(36) + "x" + b64(500) })); sent++; } }, 60000));
      if (i % g === 0) c.timers.push(setInterval(() => { if (ws.readyState === 1) { ws.send(JSON.stringify({ t: "pub", room: r.room, data: "T" + Date.now().toString(36) + "x" + b64(200) })); sent++; } }, 7000));
    }, Math.random() * 5000));
  });
  ws.on("message", (d) => {
    recv++;
    const s = d.toString();
    if (s.startsWith('{"t":"err"')) { const k = JSON.parse(s).code; errs[k] = (errs[k] || 0) + 1; return; }
    const m = s.match(/"data":"T([0-9a-z]+)x/);
    if (m && s.startsWith('{"t":"msg"')) lat.push(Date.now() - parseInt(m[1], 36));
  });
  ws.on("error", () => { failed++; });
  ws.on("close", () => { closed++; });
  clients.push(c);
}
for (let i = 0; i < n; i++) setTimeout(() => client(i), (i / n) * ramp);
const pct = (a, p) => { if (!a.length) return "-"; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(s.length * p))] + " ms"; };
const tick = setInterval(() => {
  const s = ((Date.now() - t0) / 1000).toFixed(0);
  console.log(`[${s}s] connectés ${open - closed}/${n} · échecs ${failed} · envoyés ${sent} · reçus ${recv} · délai médian ${pct(lat, 0.5)} · p95 ${pct(lat, 0.95)} · p99 ${pct(lat, 0.99)} · erreurs ${JSON.stringify(errs)}`);
  lat = lat.slice(-20000);
}, 10000);
setTimeout(() => {
  clearInterval(tick);
  console.log(`FIN · connectés ${open - closed}/${n} · échecs ${failed} · envoyés ${sent} · reçus ${recv} · délai médian ${pct(lat, 0.5)} · p95 ${pct(lat, 0.95)} · p99 ${pct(lat, 0.99)} · erreurs ${JSON.stringify(errs)}`);
  for (const c of clients) { c.timers.forEach(clearInterval); try { c.ws.terminate(); } catch {} }
  setTimeout(() => process.exit(0), 500);
}, ramp + dur);
