/*
 * ESSAIM — comptes organisateurs.
 *
 * Un compte = un pseudo unique + une clé publique Ed25519, tirée côté
 * téléphone du pseudo et d'un code à 6 chiffres (Argon2id). Le serveur
 * n'a jamais le code, même haché. Fichier /data/users.json : pseudo, clé
 * publique, date de création, banni ou non. Aucune adresse IP.
 *
 * Contre les essais de code au hasard : après 5 échecs, le pseudo est
 * bloqué 15 min, puis 1 h aux échecs suivants (en mémoire vive seulement).
 */
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { verifyEd25519 } from "./admins.js";

export interface User {
  id: string;
  pk: string;
  t: number;
  banned: boolean;
}

export const userChallenge = (nonce: string): string => "essaim-user-v1|" + nonce;

/** Pseudos qu'on ne peut pas réserver (confusion avec l'équipe ou l'appli). */
const RESERVED = new Set(["admin", "admins", "administrateur", "essaim", "orga", "organisateur", "moderation", "modo", "root", "racine", "support", "system", "systeme", "police"]);

const FAILS_BEFORE_LOCK = 5;
const LOCK_FIRST = 15 * 60_000;
const LOCK_NEXT = 60 * 60_000;

export type LoginResult = { ok: true; user: User } | { ok: false; code: "forbidden" | "locked" | "unknown" };

export class Users {
  private map = new Map<string, User>();
  private fails = new Map<string, { n: number; until: number }>();

  constructor(
    private readonly file: string | null,
    private readonly now: () => number = Date.now,
  ) {
    if (!file) return;
    try {
      const x = JSON.parse(readFileSync(file, "utf8")) as User[];
      if (Array.isArray(x))
        for (const u of x) if (u && typeof u.id === "string" && typeof u.pk === "string") this.map.set(u.id, { id: u.id, pk: u.pk, t: Number(u.t) || 0, banned: !!u.banned });
    } catch {
      /* pas encore de fichier */
    }
  }

  get(id: string): User | undefined {
    return this.map.get(id);
  }

  /** Réserver un pseudo : la signature prouve qu'on tient la clé. */
  register(id: string, pk: string, nonce: string, sig: string): "ok" | "taken" | "reserved" | "forbidden" {
    if (RESERVED.has(id)) return "reserved";
    if (this.map.has(id)) return "taken";
    if (!verifyEd25519(pk, userChallenge(nonce), sig)) return "forbidden";
    this.map.set(id, { id, pk, t: this.now(), banned: false });
    this.save();
    return "ok";
  }

  login(id: string, nonce: string, sig: string): LoginResult {
    const t = this.now();
    const f = this.fails.get(id);
    if (f && f.until > t) return { ok: false, code: "locked" };
    const u = this.map.get(id);
    if (u && verifyEd25519(u.pk, userChallenge(nonce), sig)) {
      this.fails.delete(id);
      return { ok: true, user: u };
    }
    // Échec : compté même pour un pseudo inconnu (on ne dit pas s'il existe).
    const n = (f?.n ?? 0) + 1;
    const until = n >= FAILS_BEFORE_LOCK && n % FAILS_BEFORE_LOCK === 0 ? t + (n === FAILS_BEFORE_LOCK ? LOCK_FIRST : LOCK_NEXT) : 0;
    this.fails.set(id, { n, until });
    if (this.fails.size > 50_000) this.fails.clear();
    return { ok: false, code: "forbidden" };
  }

  /** Nouveau code = nouvelle clé publique (la signature prouve qu'on tient la nouvelle clé). */
  setPk(id: string, pk: string, nonce: string, sig: string): boolean {
    const u = this.map.get(id);
    if (!u || !verifyEd25519(pk, userChallenge(nonce), sig)) return false;
    u.pk = pk;
    this.save();
    return true;
  }

  remove(id: string): boolean {
    if (!this.map.delete(id)) return false;
    this.save();
    return true;
  }

  ban(id: string, on: boolean): boolean {
    const u = this.map.get(id);
    if (!u) return false;
    u.banned = on;
    this.save();
    return true;
  }

  search(q: string, limit = 50): User[] {
    return [...this.map.values()]
      .filter((u) => !q || u.id.includes(q))
      .sort((a, b) => b.t - a.t)
      .slice(0, limit);
  }

  size(): number {
    return this.map.size;
  }

  private save(): void {
    if (!this.file) return;
    try {
      mkdirSync(dirname(this.file), { recursive: true });
      const tmp = this.file + ".tmp";
      writeFileSync(tmp, JSON.stringify([...this.map.values()]));
      renameSync(tmp, this.file);
    } catch {
      /* disque indisponible : le compte reste en mémoire */
    }
  }
}
