/*
 * Fabrique la clé publique d'un compte administrateur ESSAIM.
 * Tu tapes ton identifiant et ton mot de passe ici, sur ton ordinateur :
 * ils ne sont ni affichés, ni enregistrés, ni envoyés nulle part.
 * Seule la clé publique s'affiche, à copier dans deploy/.env du serveur.
 */
import { createInterface } from "node:readline";
import * as C from "@essaim/crypto";

function ask(q: string, hidden = false): Promise<string> {
  return new Promise((res) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    if (hidden) {
      const w = (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput.bind(rl);
      (rl as unknown as { _writeToOutput: (s: string) => void })._writeToOutput = (s: string) => w(s.startsWith(q) ? s : "*".repeat(s.length ? 1 : 0));
    }
    rl.question(q, (a) => {
      rl.close();
      if (hidden) process.stdout.write("\n");
      res(a);
    });
  });
}

if (!process.stdin.isTTY) {
  console.error("Ce script doit être lancé dans un vrai terminal (appli Terminal du Mac), pour que tu puisses taper ton mot de passe sans qu'il s'affiche.");
  process.exit(1);
}
await C.ready();
const id = (await ask("Identifiant admin (3 à 32 caractères : lettres, chiffres, . _ -) : ")).trim().toLowerCase();
if (!C.adminIdOk(id)) {
  console.error("Identifiant refusé.");
  process.exit(1);
}
const pw = await ask(`Mot de passe (${C.ADMIN_PW_MIN} caractères minimum) : `, true);
if (pw.length < C.ADMIN_PW_MIN) {
  console.error(`Mot de passe trop court (${C.ADMIN_PW_MIN} caractères minimum).`);
  process.exit(1);
}
const pw2 = await ask("Retape le mot de passe : ", true);
if (pw !== pw2) {
  console.error("Les deux mots de passe ne sont pas pareils.");
  process.exit(1);
}
console.log("Calcul de la clé (quelques secondes)…");
const { pk } = C.adminKeys(id, pw);
console.log("\nÀ mettre dans deploy/.env sur le serveur :\n");
console.log(`ADMIN_ROOT_ID=${id}`);
console.log(`ADMIN_ROOT_PK=${pk}\n`);
console.log("Garde ton identifiant et ton mot de passe en lieu sûr : sans eux, impossible de se reconnecter en admin.");
