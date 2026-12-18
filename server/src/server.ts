/*
 * ESSAIM — serveur relais.
 * Démarré par main.ts.
 * Variables : PORT (8787 par défaut).
 *
 * Aucun journal d'accès : ce fichier n'écrit que « démarré » et les erreurs
 * internes, sans IP, sans salon, sans contenu.
 */
import { createServer } from "node:http";
import { WebSocketServer, type WebSocket } from "ws";
import { LIMITS } from "@essaim/protocol";
import { skyHex, skyNear } from "./ciel.js";
import { Admins } from "./admins.js";
import { poiNear } from "./poi.js";
import { Push } from "./push.js";
import { Users } from "./users.js";
import { Relay } from "./relay.js";
import { trafficNear } from "./trafic.js";

const PORT = Number(process.env.PORT ?? 8787);

export function start(port = PORT): { close: () => Promise<void>; port: () => number; relay: Relay } {
  // Liste des admins : seul fichier écrit par le serveur (identifiants + clés publiques).
  const admins = new Admins(process.env.ADMIN_FILE ?? (process.env.NODE_ENV === "production" ? "/data/admins.json" : null), {
    id: process.env.ADMIN_ROOT_ID,
    pk: process.env.ADMIN_ROOT_PK,
  });
  const pushFile = process.env.PUSH_FILE ?? (process.env.NODE_ENV === "production" ? "/data/vapid.json" : null);
  const users = new Users(process.env.USERS_FILE ?? (process.env.NODE_ENV === "production" ? "/data/users.json" : null));
  const relay = new Relay(Date.now, { admins, users, push: new Push(pushFile), eventsFile: process.env.EVENTS_FILE ?? (process.env.NODE_ENV === "production" ? "/data/events.json" : null) });

  const http = createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "content-type": "text/plain" });
      res.end("ok");
      return;
    }
    // Points utiles autour d'une zone (OpenStreetMap via Overpass, voir poi.ts).
    if (req.url?.startsWith("/poi") && req.method === "GET") {
      const q = new URL(req.url, "http://x").searchParams;
      const la = Number(q.get("la"));
      const lo = Number(q.get("lo"));
      const head = { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" };
      if (!(Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180)) {
        res.writeHead(400, head);
        res.end("{}");
        return;
      }
      void poiNear(la, lo).then(
        (v) => {
          res.writeHead(200, head);
          res.end(JSON.stringify(v));
        },
        () => {
          res.writeHead(502, head);
          res.end('{"src":"injoignable","poi":[]}');
        },
      );
      return;
    }
    // Trafic routier autour d'une zone (Bison Futé, voir trafic.ts).
    if (req.url?.startsWith("/trafic") && req.method === "GET") {
      const q = new URL(req.url, "http://x").searchParams;
      const la = Number(q.get("la"));
      const lo = Number(q.get("lo"));
      const head = { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" };
      if (!(Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180)) {
        res.writeHead(400, head);
        res.end("{}");
        return;
      }
      void trafficNear(la, lo).then(
        (v) => {
          res.writeHead(200, head);
          res.end(JSON.stringify(v));
        },
        () => {
          res.writeHead(502, head);
          res.end('{"src":"injoignable","ev":[]}');
        },
      );
      return;
    }
    // Avions et hélicos autour d'une zone (données publiques, voir ciel.ts).
    if (req.url?.startsWith("/ciel") && req.method === "GET") {
      const q = new URL(req.url, "http://x").searchParams;
      const hex = q.get("hex");
      const la = Number(q.get("la"));
      const lo = Number(q.get("lo"));
      const ask = hex && /^[0-9a-f]{6}$/i.test(hex) ? skyHex(hex.toLowerCase()) : Number.isFinite(la) && Number.isFinite(lo) && Math.abs(la) <= 90 && Math.abs(lo) <= 180 ? skyNear(la, lo) : null;
      const head = { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" };
      if (!ask) {
        res.writeHead(400, head);
        res.end("{}");
        return;
      }
      void ask.then(
        (v) => {
          res.writeHead(200, head);
          res.end(JSON.stringify(v));
        },
        () => {
          res.writeHead(502, head);
          res.end('{"src":"injoignable","ac":[]}');
        },
      );
      return;
    }
    res.writeHead(404);
    res.end();
  });

  const wss = new WebSocketServer({ server: http, path: "/ws", maxPayload: LIMITS.frameBytes + 2000, perMessageDeflate: false });
  const alive = new WeakMap<WebSocket, boolean>();

  wss.on("connection", (ws, req) => {
    // Adresse du téléphone (Caddy la transmet) : seulement pour les limites anti-saturation, en mémoire vive.
    const fwd = String(req.headers["x-forwarded-for"] ?? "").split(",")[0]?.trim();
    const ip = fwd || req.socket.remoteAddress || undefined;
    const conn = {
      ip,
      send: (t: string) => {
        // Client trop lent : on coupe plutôt que d'accumuler en mémoire.
        if (ws.bufferedAmount > LIMITS.maxBuffered) return ws.terminate();
        ws.send(t);
      },
      close: () => ws.close(),
    };
    relay.open(conn);
    alive.set(ws, true);
    ws.on("pong", () => alive.set(ws, true));
    ws.on("message", (data, isBinary) => {
      if (isBinary) return;
      relay.handle(conn, data.toString());
    });
    ws.on("close", () => relay.gone(conn));
    ws.on("error", () => relay.gone(conn));
  });

  const sweep = setInterval(() => relay.sweep(), 30_000);
  const beat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!alive.get(ws)) {
        ws.terminate();
        continue;
      }
      alive.set(ws, false);
      ws.ping();
    }
  }, 30_000);

  http.listen(port);

  return {
    relay,
    port: () => {
      const a = http.address();
      return typeof a === "object" && a ? a.port : port;
    },
    close: () =>
      new Promise<void>((res) => {
        clearInterval(sweep);
        clearInterval(beat);
        for (const ws of wss.clients) ws.terminate();
        wss.close(() => http.close(() => res()));
      }),
  };
}
