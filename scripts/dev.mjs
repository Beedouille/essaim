// Lance le relais (port 8787) et l'appli (port 5173) ensemble. Ctrl+C arrête les deux.
import { spawn } from "node:child_process";

const run = (ws) => spawn("npm", ["run", "dev", "-w", ws], { stdio: "inherit" });
const kids = [run("@essaim/server"), run("@essaim/web")];
const stop = () => { for (const k of kids) k.kill("SIGINT"); process.exit(0); };
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const k of kids) k.on("exit", stop);
