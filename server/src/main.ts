import { start } from "./server.js";

const port = Number(process.env.PORT ?? 8787);
start(port);
process.stdout.write(`ESSAIM relais démarré sur le port ${port}\n`);
process.on("uncaughtException", () => process.stderr.write("erreur interne\n"));
