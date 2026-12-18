/*
 * Écran d'entrée : un pseudo et un code à 4 chiffres. Pas d'email, pas de numéro.
 */
import { isNative } from "./native";
import { REMEMBER_DAYS, forget, remember } from "./remember";
import { MAX_FAILS, createAccount, getAccount, keyOf, listAccounts, unlock, type Session } from "./vault";

const esc = (s: string): string =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

/* Symbole « Cap » officiel : design/logo/essaim-symbole-sur-sombre.svg */
const LOGO =
  '<svg viewBox="0 0 120 120" aria-hidden="true" class="lg-sym"><path d="M92 16 104 28 92 40 80 28Z" fill="#ff2e93"/><g fill="#f3edf6"><circle cx="82.7" cy="52.3" r="6.5"/><circle cx="67.7" cy="37.3" r="6.5"/><circle cx="74.1" cy="74.7" r="5.5"/><circle cx="45.3" cy="45.9" r="5.5"/><circle cx="65.5" cy="97.1" r="4.5"/><circle cx="22.9" cy="54.5" r="4.5"/><circle cx="48.2" cy="71.8" r="4.5"/></g></svg>';

export function login(invited: string | null, moved = false): Promise<Session> {
  return new Promise((done) => {
    const el = document.getElementById("login") as HTMLElement;
    el.classList.add("on");
    let step: "id" | "new" = "id";
    let pseudo = "";
    let pin = "";
    let msg = "";
    let busy = false;
    let keep = true;
    const keepSw = () =>
      `<div class="sw"><span>Rester connecté sur ce téléphone<br><span class="coord">${REMEMBER_DAYS} JOURS · LE CODE N'EST PLUS DEMANDÉ À L'OUVERTURE</span></span><button type="button" class="tg" role="switch" aria-checked="${keep}" data-keep="1"></button></div>`;
    let known: { k: string; pseudo: string }[] = [];

    const pinField = (id: string, label: string) =>
      `<div class="field"><label for="${id}">${label}</label><input class="inp pin" id="${id}" type="password" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" required placeholder="····"></div>`;

    const draw = () => {
      let h = `<div class="lg-in"><div class="lg-head">${LOGO}<h1 class="lg-name">ESSAIM</h1><p class="lbl mut lg-slogan">Personne ne reste derrière.</p></div>`;
      if (moved) h += `<div class="card lg-inv"><p class="lbl" style="margin:0 0 4px;color:#ff74b9">Compte ouvert ailleurs</p><p style="margin:0;font-size:14px">Ton compte vient d'être ouvert dans un autre onglet, alors celui-ci s'est verrouillé. Pour tester à plusieurs sur un même ordinateur, crée un pseudo différent par onglet.</p></div>`;
      if (invited) h += `<div class="card lg-inv"><p class="lbl" style="margin:0 0 4px;color:#ff74b9">Invitation</p><p style="margin:0">Entre ou crée ton compte, puis tu rejoindras « ${esc(invited)} ».</p></div>`;
      if (step === "id") {
        h += `<form id="lg-f" class="card" autocomplete="off">
          ${known.length ? `<div class="field"><label>Comptes sur ce téléphone</label><div class="row">${known.map((a) => `<button type="button" class="btn ${keyOf(pseudo) === a.k ? "on" : "g"} sm" data-acc="${esc(a.pseudo)}">${esc(a.pseudo)}</button>`).join("")}</div></div>` : ""}
          <div class="field"><label for="lg-p">Pseudo</label><input class="inp" id="lg-p" maxlength="24" required autocomplete="username" placeholder="Ex. Nox" value="${esc(pseudo)}"></div>
          ${pinField("lg-c", "Code à 4 chiffres")}
          ${keepSw()}
          <button class="btn p" ${busy ? "disabled" : ""}>${busy ? "Ouverture…" : "Entrer"}</button>
          ${msg ? `<p class="lg-msg" role="alert">${msg}</p>` : ""}
        </form>`;
      } else {
        h += `<form id="lg-n" class="card" autocomplete="off">
          <p class="lbl" style="margin:0 0 6px">Nouveau compte · ${esc(pseudo)}</p>
          <p class="mut" style="margin:0 0 12px;font-size:14px">Ce pseudo n'existe pas encore sur ce téléphone. Retape ton code pour le confirmer.</p>
          ${pinField("lg-c2", "Confirme ton code")}
          ${keepSw()}
          <div class="row"><button class="btn p" ${busy ? "disabled" : ""}>${busy ? "Création…" : "Créer mon compte"}</button><button type="button" class="btn g" data-back="1">Retour</button></div>
          ${msg ? `<p class="lg-msg" role="alert">${msg}</p>` : ""}
        </form>`;
      }
      h += `<div class="lg-note"><p class="coord" style="margin:0 0 6px">PAS D'EMAIL, PAS DE NUMÉRO.</p>
        <p class="mut" style="margin:0;font-size:13px">Ton compte reste sur ce téléphone, chiffré par ton code. Ferme la page quand tu veux : tu retrouves tout avec ton pseudo et ton code. Si tu oublies ton code, changes de téléphone ou effaces les données du navigateur, il faudra recréer un compte. Après ${MAX_FAILS} codes faux, le compte est effacé de ce téléphone. <a href="/privacy/" style="color:#ff74b9">Confidentialité</a>.</p>${isNative ? "" : `<p style="margin:14px 0 0"><a class="btn g sm" href="/telecharger/">Télécharger l'appli</a></p>`}</div></div>`;
      el.innerHTML = h;
      const f = el.querySelector<HTMLInputElement>(step === "id" ? (pseudo ? "#lg-c" : "#lg-p") : "#lg-c2");
      f?.focus();
    };

    const finish = async (s: Session) => {
      if (keep) await remember(s.k, s.vaultKey()).catch(() => undefined);
      else await forget();
      el.classList.remove("on");
      el.innerHTML = "";
      done(s);
    };

    el.addEventListener("click", (e) => {
      const t = e.target as HTMLElement;
      const acc = t.closest<HTMLElement>("[data-acc]");
      if (acc) {
        pseudo = acc.dataset.acc ?? "";
        msg = "";
        draw();
      }
      const sw = t.closest<HTMLElement>("[data-keep]");
      if (sw) {
        keep = !keep;
        sw.setAttribute("aria-checked", String(keep));
      }
      if (t.closest("[data-back]")) {
        step = "id";
        msg = "";
        draw();
      }
    });

    el.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (busy) return;
      const form = e.target as HTMLFormElement;
      if (form.id === "lg-f") {
        pseudo = (el.querySelector<HTMLInputElement>("#lg-p")?.value ?? "").trim();
        pin = el.querySelector<HTMLInputElement>("#lg-c")?.value ?? "";
        if (!pseudo) return;
        if (!/^\d{4}$/.test(pin)) {
          msg = "Le code fait 4 chiffres.";
          return draw();
        }
        busy = true;
        draw();
        const exists = await getAccount(keyOf(pseudo));
        if (!exists) {
          await forget();
          busy = false;
          step = "new";
          msg = "";
          return draw();
        }
        // Laisse l'écran se redessiner avant le calcul (qui prend ~1 s).
        await new Promise((r) => setTimeout(r, 30));
        const r = await unlock(pseudo, pin);
        busy = false;
        if (r.ok) return finish(r.session);
        if (r.missing) {
          // Compte absent (ou effacé par le code de panique) : on propose d'en créer un, sans rien dire d'autre.
          await forget();
          step = "new";
          msg = "";
          return draw();
        }
        if (r.erased) {
          msg = `Trop de codes faux : le compte « ${esc(pseudo)} » a été effacé de ce téléphone.`;
          pseudo = "";
          known = await listAccounts();
        } else msg = `Code incorrect. Encore ${r.left} essai${r.left > 1 ? "s" : ""} avant l'effacement du compte.`;
        return draw();
      }
      if (form.id === "lg-n") {
        const pin2 = el.querySelector<HTMLInputElement>("#lg-c2")?.value ?? "";
        if (pin2 !== pin) {
          msg = "Les deux codes ne sont pas pareils.";
          return draw();
        }
        busy = true;
        draw();
        await new Promise((r) => setTimeout(r, 30));
        try {
          const s = await createAccount(pseudo, pin);
          busy = false;
          return finish(s);
        } catch {
          busy = false;
          msg = "Impossible de créer le compte sur ce navigateur (stockage bloqué ou navigation privée).";
          return draw();
        }
      }
    });

    void listAccounts()
      .then((l) => {
        known = l;
        if (l.length === 1 && l[0]) pseudo = l[0].pseudo;
      })
      .catch(() => {
        msg = "Ce navigateur bloque le stockage local : impossible de garder ton compte. Sors de la navigation privée.";
      })
      .finally(draw);
  });
}
