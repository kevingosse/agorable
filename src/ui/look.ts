// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pictures: of the assistants, of the rooms, and the owl.

import { kit, engine } from "./kit.ts";
import "./engine/core.js";
import "./engine/glyphs.js";
import "./engine/rig.js";
import "./engine/body.js";
import "./engine/pack.js";
import "./engine/acting.js";
import "./engine/mascots.js";
import "./engine/wardrobe.js";
import "./engine/scenes.js";
import "./engine/draw.js";
import { h } from "./dom.ts";
import { emit, looks, on, people, rooms, settings } from "./state.ts";
import { BODIES, freshBody } from "../shared/looks.ts";
import { OWL, owlInk } from "../shared/owl.ts";
import { isDrawn } from "../shared/scene.ts";
import type { Drawing } from "../shared/scene.ts";

export const choices = kit.choices, accentOf = kit.accentOf, scenes = kit.scenes.all;
/** One that nobody has yet, if there's one left. */
export const anyBody = (harness: string): { species: string; coat: string } => freshBody(harness, [...people.values()], { ...BODIES, ...Object.fromEntries(looks.flatMap((l) => (l.on ? l.mascots.map((m) => [m.id, { name: m.name, coats: Object.keys(m.coats) }]) : []))) });
/** The places that extensions bring. */
export const brought = (): Drawing[] => looks.flatMap((l) => (l.on ? l.places.map((p) => p.drawing) : []));
// Whoever wears something that has just come, changed or gone is drawn again, wherever they are.
on("looks", () => {
    kit.bring(looks.flatMap((l) => l.mascots.map((m) => ({ ...m, off: !l.on }))));
    stills.clear();
    emit("cast", "");
    emit("look", "");
    for (const id of people.keys()) emit("person", id);
});
/** One that was drawn: it's in no list, and it's known by the room that has it. */
const known = new Set<string>();
export function know(d: Drawing): string { if (!known.has(d.id)) { known.add(d.id); kit.scenes.know(d); } return d.id; }
const place = (scene: string): string => { if (isDrawn(scene) && !known.has(scene)) for (const r of rooms.values()) for (const d of r.drawn) if (d.id === scene) know(d); return scene; };
export const stamp = (scene: string, color: string, size = 26): HTMLElement => kit.scenes.stamp(place(scene), color, size);
export const scenery: typeof kit.scenes.build = (scene, room) => kit.scenes.build(place(scene), room);
/** A place that's as large as that element, and as high as it is in a room. */
export const within = (el: HTMLElement, scene: string, color: string): ReturnType<typeof kit.scenes.build> => { const w = el.clientWidth, hh = el.clientHeight; return scenery(scene, { w, h: hh, foot: Math.round(hh * 0.91), color, scale: Math.max(1, hh / 190) }); };
/** What was drawn for a room, to be looked at before it's behind it. */
export function sight(d: Drawing, color: string): HTMLElement {
    const el = h("div.sight", { role: "img", "aria-label": d.name });
    new ResizeObserver(() => { if (el.clientWidth) el.replaceChildren(within(el, know(d), color).el); }).observe(el);
    return el;
}
/** A small picture of a place. */
export const view = (scene: string, color: string): HTMLElement => h("span.view", scenery(scene, { w: 300, h: 190, foot: 172, color, scale: 1 }).el);

const W = 80, H = 64, GX = 40, GY = 57;   // the stage they're drawn on, and where they stand
// What a face says of what somebody is up to. If it's none of those: the mood that something was said in.
const FACES: Record<string, object> = {
    working: { lookY: 0.8 }, asleep: { eyes: "closed" }, starting: { eyes: "closed" }, thinking: { mouth: "flat", lookX: 0.7, lookY: -0.7 },
    asking: { eyes: "wide", mouth: "o" }, failed: { eyes: "sad", mouth: "wobble" },
    // (for whoever draws one)
    side: { view: "side" }, back: { view: "back" },
};
function faceOf(mood: string): object {
    const known = FACES[mood];
    if (known || !(mood in engine().EXPR)) return known ?? {};
    // (its arms and its feet stay where they are: it's the same size in all of them)
    const { eyes, mouth, blush, tint, tintK, lookX, lookY } = engine().feel(mood, 0);
    return { eyes, mouth, blush, tint, tintK, lookX, lookY };
}
/** x, y: where its feet are in there. All of it in art pixels. */
interface Still { url: string; w: number; h: number; x: number; y: number }
const stills = new Map<string, Still>();
let frame: InstanceType<ReturnType<typeof engine>["Frame"]> | null = null;

/** Its picture, whole. */
export function still(species: string, coat: string, mood = "idle"): Still {
    const key = [species, coat, mood].join(), had = stills.get(key);
    if (had) return had;
    frame ??= new (engine().Frame)(W, H);
    const { mascot } = kit.tailor(species, coat);
    engine().useMascot(mascot);
    frame.clear();
    mascot.draw(frame, GX, GY, { eyes: "normal", aL: 0.15, aR: 0.15, noShadow: true, ...faceOf(mood) }, 0);
    const r = frame.bbox()!;
    const small = h("canvas", { width: r.w, height: r.h }) as HTMLCanvasElement, ctx = small.getContext("2d")!, img = ctx.createImageData(r.w, r.h), px = new Uint32Array(img.data.buffer);
    for (let y = 0; y < r.h; y++) for (let x = 0; x < r.w; x++) { const sx = r.x + x, sy = r.y + y; px[y * r.w + x] = sx < 0 || sy < 0 || sx >= W || sy >= H ? 0 : frame.data[sy * W + sx]!; }
    ctx.putImageData(img, 0, 0);
    // (four times as big, so that it's shrunk evenly to whatever size is asked)
    const big = h("canvas", { width: r.w * 4, height: r.h * 4 }) as HTMLCanvasElement, on = big.getContext("2d")!;
    on.imageSmoothingEnabled = false;
    on.drawImage(small, 0, 0, big.width, big.height);
    const pic = { url: big.toDataURL(), w: r.w, h: r.h, x: GX - r.x, y: GY - r.y };
    stills.set(key, pic);
    return pic;
}
interface Body { species: string; coat: string }
/** In a square of that size. */
export const face = (b: Body, size = 22, mood = "idle"): HTMLElement => h("img.face", { src: still(b.species, b.coat, mood).url, alt: "", width: String(size), height: String(size), draggable: "false" });
/** The same, in a place that's as large for everybody. */
export const tile = (b: Body, size = 32, mood = "idle"): HTMLElement => h("span.tile", { style: { width: `${size}px`, height: `${size}px` } }, face(b, size, mood));
/** For one that moves, in the place of its picture in such a square: where its feet are, and how large each of its own pixels is. */
export function footing(b: Body, size: number): { x: number; y: number; k: number } {
    const { w, h, x, y } = still(b.species, b.coat), k = size / Math.max(w, h);
    return { x: size / 2 + (x - w / 2) * k, y: size / 2 + (y - h / 2) * k, k };
}
export function standing(b: Body, mood: string, scale: number): HTMLElement {
    const pic = still(b.species, b.coat, mood), k = pic.h * scale > 100 ? (scale * 100) / (pic.h * scale) : scale;
    return h("img.standing", { src: pic.url, alt: "", width: String(Math.round(pic.w * k)), height: String(Math.round(pic.h * k)), draggable: "false" });
}
export const owl = (coat = settings.owl, ink = owlInk(coat)): HTMLElement => h("span.owl", { html: `<svg viewBox="0 0 16 16" shape-rendering="crispEdges" aria-hidden="true">${OWL.flatMap((row, y) => [...row].map((c, x) => (ink[c] ? `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${ink[c]}"/>` : ""))).join("")}</svg>` });
