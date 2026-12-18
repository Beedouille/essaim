// Rassemble la démo compilée en un seul fichier HTML (scripts et styles intégrés).
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

const dir = resolve(process.argv[2] ?? "web/dist-demo-fichier");
const out = resolve(process.argv[3] ?? "essaim-demo.html");
const page = join(dir, "demo/index.html");
let html = readFileSync(page, "utf8");
const read = (src) => readFileSync(join(dirname(page), src), "utf8");
html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, (_, src) => "<script type=\"module\">\n" + read(src).replace(/<\/script/gi, "<\\/script") + "\n</script>");
html = html.replace(/<link rel="stylesheet"[^>]*href="([^"]+)"[^>]*>/g, (_, href) => "<style>\n" + read(href) + "\n</style>");
// Liens vers des fichiers du site (icône, manifeste) : inutiles hors ligne.
html = html.replace(/<link rel="(manifest|apple-touch-icon|icon)"[^>]*>\n?/g, "");
// Liens vers les pages du site : vers le vrai site.
html = html.replace(/href="\/(telecharger|privacy)\//g, 'href="https://essaim-app.fr/$1/');
writeFileSync(out, html);
const left = html.match(/(src|href)="(\.\/|\/)[^"]*"/g);
console.log("Démo écrite :", out, "·", Math.round(html.length / 1024), "Ko", left ? "· liens restants : " + left.join(" ") : "· aucun fichier externe");
