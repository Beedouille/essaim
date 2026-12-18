/*
 * Durée de vie des signalements.
 * Un signalement vit 15 min. Chaque « toujours là » repousse la fin à
 * 15 min après la confirmation. « Plus là » le retire pour tout le groupe.
 */

export const SIG_LIFE = 15 * 60_000;
/** Dans ses 4 dernières minutes, le signalement s'estompe sur la carte. */
export const SIG_FADE = 4 * 60_000;

export interface SigLife {
  /** Heure de création (ms). */
  t: number;
  /** Heure de fin (ms). */
  exp: number;
}

/** Fin d'un signalement créé à `t` (une heure venue du futur est ramenée à maintenant). */
export function expiryAt(t: number, now: number): number {
  return Math.min(t, now) + SIG_LIFE;
}

/** Nouvelle fin après une confirmation faite à `at`. Ne raccourcit jamais. */
export function confirmedExpiry(exp: number, at: number, now: number): number {
  return Math.max(exp, Math.min(at, now) + SIG_LIFE);
}

export const isAlive = (s: SigLife, now: number): boolean => s.exp > now;
export const isFading = (s: SigLife, now: number): boolean => s.exp - now < SIG_FADE;
