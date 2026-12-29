// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the drawings (engine/) find when they load: they're plain scripts, older than the rest, that share two objects.

import { dark, h } from "./dom.ts";

export interface Species { id: string; label: string; coats: { id: string; accent: string }[] }
interface Kit {
    h: typeof h;
    dark: boolean;
    tailor(species: string, coat: string): { mascot: { draw(frame: Frame, x: number, y: number, pose: object, t: number): void }; eyes: [number, number][] };
    choices(harness: string): Species[];
    accentOf(species: string, coat: string): string;
    scenes: { all: Record<string, { name: string; about?: string }>; stamp(id: string, color: string, size?: number): HTMLElement; build(id: string, o: { w: number; h: number; foot: number; color: string; scale?: number }): { el: HTMLElement } };
}
interface Frame { data: Uint32Array; clear(): void; bbox(): { x: number; y: number; w: number; h: number } }
interface Engine { Frame: new (w: number, h: number) => Frame; useMascot(m: unknown): void }

const w = window as unknown as { Kit: Kit; Clawd: Engine };
w.Kit = Object.defineProperty({ h } as Kit, "dark", { get: dark });
export const kit = w.Kit;
export const engine = (): Engine => w.Clawd;
