// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the drawings (engine/) find when they load: they're plain scripts, older than the rest, that share two objects.

import type { Drawing } from "../shared/scene.ts";
import type { Mascot as Brought } from "../shared/types.ts";
import { dark, h } from "./dom.ts";

export interface Species { id: string; label: string; coats: { id: string; accent: string }[] }
/** top, eyeY and halfWidth are from its feet, in its own pixels. float: how far above the ground it stays. */
export interface Mascot { draw(frame: Frame, x: number, y: number, pose: Pose, t: number): Drawn; top: number; eyeY: number; halfWidth: number; float?: number }
interface Kit {
    h: typeof h;
    dark: boolean;
    /** S.desk: how far from its feet its laptop goes. */
    tailor(species: string, coat: string): { mascot: Mascot; eyes: [number, number][]; S: { desk: [number, number] } };
    choices(harness: string): Species[];
    accentOf(species: string, coat: string): string;
    /** What extensions bring, all of it each time. off: only to be looked at. brought: how many times that was. */
    bring(all: (Brought & { off: boolean })[]): void;
    brought: number;
    SPECIES: Record<string, { coats: Record<string, { accent: string; colors?: Record<string, string> }> }>;
    scenes: { all: Record<string, { name: string; about?: string }>; stamp(id: string, color: string, size?: number): HTMLElement; build(id: string, o: { w: number; h: number; foot: number; color: string; scale?: number }): Scene; flat(s: Scene): HTMLCanvasElement;
        /** From then on, that one can be built too, by its id. */
        know(d: Drawing): void; things: string[]; fars: string[]; walls: string[]; places: string[] };
}
/** A place that's drawn for some width and height, in its own pixels but for k: how big those are on the page. One can stand from
 *  `floor`, the farthest, to `foot`. stands: what's on the floor there, so that nobody ends up behind it. dark: it's night there. */
export interface Scene { el: HTMLElement; k: number; W: number; H: number; floor: number; foot: number; dark: boolean; stands: { x0: number; x1: number; y: number }[] }
export interface Frame { data: Uint32Array; w: number; h: number; clear(): void; bbox(): { x: number; y: number; w: number; h: number } | null; part(draw: (layer: Layer) => void, outline?: string | null): void }
export interface Layer { px(x: number, y: number, color: string, alpha?: number): void }
/** Rows of pixels, one letter for each colour. */
export interface Glyph { rows: string[]; w: number; h: number; colors?: Record<string, string> }
/** How it stands at an instant (engine/body.js has the whole list). */
export interface Pose { dx?: number; dy?: number; sq?: number; lean?: number; aL?: number; aR?: number; lookX?: number; lookY?: number; view?: string; hidden?: boolean; [more: string]: unknown }
/** Where things are on what was just drawn, in the pixels of the frame. */
export interface Drawn { head: { x: number; y: number }; corner: { x: number; y: number }; xf: { ox: number; oy: number } }
/** What turns what happens to somebody into how it stands. t is always the time that Body.now gives. */
export interface Director {
    setExpression(name: string, t: number, o?: { fresh?: boolean; hold?: boolean }): void;
    expressionAt(t: number): string;
    play(gesture: string, t: number): void;
    talk(t: number, seconds: number): void;
    boop(t: number): void;
    lookAt(x: number, y: number, t: number): void;
    lookClear(): void;
    dragStart(t: number): void;
    dragMove(t: number, vx: number, vy: number): void;
    dragEnd(t: number): void;
    dragAt(t: number): object | null;
    squeeze(edge: { x: number; y: number; edge: number } | null, t: number): void;
    popOut(t: number): void;
    pose(t: number): Pose;
    render(frame: Frame, x: number, y: number, t: number): Drawn | null;
}
interface Engine {
    Frame: new (w: number, h: number) => Frame;
    Director: new () => Director;
    useMascot(m: Mascot): void;
    EXPR: Record<string, object>;
    feel(expression: string, t: number): Pose & { emote: string | null };
    spinView(turn: number): Pose;
    drawGlyph(layer: Layer, g: Glyph, x: number, y: number, mirror?: boolean): void;
    glyphAt(frame: Frame, xf: Drawn["xf"], g: Glyph, x: number, y: number, mirror: boolean): void;
    ticker(fps: number, fn: (t: number) => void, o?: { hidden?: boolean }): { stop(): void };
    TAU: number;
    seg(t: number, from: number, to: number): number;
    ease(k: number): number;
    backOut(k: number): number;
    lerp(a: number, b: number, k: number): number;
}

const w = window as unknown as { Kit: Kit; Clawd: Engine };
w.Kit = Object.defineProperty({ h } as Kit, "dark", { get: dark });
export const kit = w.Kit;
export const engine = (): Engine => w.Clawd;
