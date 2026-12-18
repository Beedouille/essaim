/*
 * ESSAIM — liste des administrateurs.
 *
 * C'est la SEULE chose que le serveur écrit sur disque : pour chaque admin,
 * un identifiant et une clé publique Ed25519. Aucun mot de passe, même haché.
 * L'admin racine vient de la configuration (ADMIN_ROOT_ID / ADMIN_ROOT_PK).
 */
import { createPublicKey, randomBytes, verify } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";

export interface Admin {
  id: string;
  pk: string;
  root: boolean;
}

const SPKI_ED25519 = Buffer.from("302a300506032b6570032100", "hex");
const b64u = (s: string): Buffer => Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64");

/** Vérifie une signature Ed25519 (clé et signature en base64url). */
export function verifyEd25519(pk: string, text: string, sig: string): boolean {
  try {
    const raw = b64u(pk);
    if (raw.length !== 32) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_ED25519, raw]), format: "der", type: "spki" });
    return verify(null, Buffer.from(text, "utf8"), key, b64u(sig));
  } catch {
    return false;
  }
}

export const challenge = (nonce: string): string => "essaim-admin-v1|" + nonce;
export const newNonce = (): string => randomBytes(18).toString("base64url");

export class Admins {
  private list: Admin[] = [];

  constructor(
    private readonly file: string | null,
    root: { id?: string; pk?: string } = {},
  ) {
    if (file) {
      try {
        const x = JSON.parse(readFileSync(file, "utf8")) as Admin[];
        if (Array.isArray(x)) this.list = x.filter((a) => a && typeof a.id === "string" && typeof a.pk === "string").map((a) => ({ id: a.id, pk: a.pk, root: false }));
      } catch {
        /* pas encore de fichier */
      }
    }
    if (root.id && root.pk) {
      this.list = this.list.filter((a) => a.id !== root.id);
      this.list.unshift({ id: root.id.toLowerCase(), pk: root.pk, root: true });
    }
  }

  get(id: string): Admin | undefined {
    return this.list.find((a) => a.id === id);
  }

  all(): { id: string; root: boolean }[] {
    return this.list.map((a) => ({ id: a.id, root: a.root }));
  }

  /** Vérifie qu'une connexion a bien signé son défi avec la clé de cet admin. */
  check(id: string, nonce: string, sig: string): Admin | null {
    const a = this.get(id);
    return a && verifyEd25519(a.pk, challenge(nonce), sig) ? a : null;
  }

  add(id: string, pk: string): boolean {
    if (this.get(id)?.root) return false;
    this.list = this.list.filter((a) => a.id !== id);
    this.list.push({ id, pk, root: false });
    this.save();
    return true;
  }

  remove(id: string): boolean {
    const a = this.get(id);
    if (!a || a.root) return false;
    this.list = this.list.filter((x) => x.id !== id);
    this.save();
    return true;
  }

  /** Changement de mot de passe = nouvelle clé publique (pas pour la racine, fixée par la configuration). */
  setPk(id: string, pk: string): boolean {
    const a = this.get(id);
    if (!a || a.root) return false;
    a.pk = pk;
    this.save();
    return true;
  }

  private save(): void {
    if (!this.file) return;
    mkdirSync(dirname(this.file), { recursive: true });
    const tmp = this.file + ".tmp";
    // La racine n'est pas écrite : elle vient toujours de la configuration.
    writeFileSync(tmp, JSON.stringify(this.list.filter((a) => !a.root).map(({ id, pk }) => ({ id, pk }))));
    renameSync(tmp, this.file);
  }
}
