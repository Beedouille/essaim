import type { Invite } from "@essaim/crypto";
import type { Session } from "./vault";

/** Poignées internes renvoyées par boot (utilisées par la démo). */
export interface AppHandles {
  S: Record<string, any>;
  UI: {
    apply(g: any, ev: any, from: string, mine: boolean): void;
    pos(g: any, from: string, ev: any, slot?: string): void;
    posoff(g: any, from: string): void;
    gone(g: any, why: string): void;
    admitted(g: any): void;
    medic(a: any): void;
    medicRm(id: string): void;
    online(on: boolean): void;
    other(f: any): void;
  };
  GR: any;
  ACT: Record<string, (el?: any) => void>;
  render(): void;
  drawMarkers(): void;
  drawRoutes(): void;
  setTab(t: string): void;
  setSheet(st: string): void;
  switchG(gid: string | null): void;
  ensureG(g: Record<string, any>): Record<string, any>;
  decorate(g: Record<string, any>): void;
  fly(ll: [number, number]): void;
}

export function boot(session: Session, invite: Invite | null, opts?: { groups?: (s: Session, ui: any) => any; slug?: string }): AppHandles;
