// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an extension brings for the eyes, as whoever draws it needs to see it: a body large and from every side, doing what
// assistants do all day, and in each of its coats; or a place, with somebody in it. It's for pictures (app/main.ts, picture).

import "./css/model.css";
import { Body, now } from "./bodies.ts";
import type { Doing } from "./bodies.ts";
import { h } from "./dom.ts";
import { know, still, within } from "./look.ts";
import { looks } from "./state.ts";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const brought = (id: string): (typeof looks)[number] => looks.find((l) => l.of === id)!;
/** In its own pixels, as large as goes into that height. */
const large = (species: string, coat: string, mood: string, high: number): HTMLElement => { const p = still(species, coat, mood), k = Math.max(1, Math.floor(high / p.h)); return h("img", { src: p.url, alt: "", width: String(p.w * k), height: String(p.h * k) }); };
const cell = (said: string, ...what: HTMLElement[]): HTMLElement => h("figure", h("div", what), h("figcaption", said));

const DOES: [string, (b: Body) => void][] = [
    ["Awake", (b) => b.is("attentive")], ["Thinking", (b) => b.is("thinking")], ["At work", (b) => b.is("working")], ["Waits for an answer", (b) => b.is("asking")], ["It's done", (b) => b.is("done")], ["It failed", (b) => b.is("failed")], ["Asleep", (b) => b.is("asleep")],
    ["Happy", (b) => b.mood("happy")], ["Loves it", (b) => b.mood("love")], ["Surprised", (b) => b.mood("surprised", { hold: true })], ["Waves", (b) => b.play("wave")], ["Cheers", (b) => b.play("cheer")], ["Off to the right", (b) => b.acting.face(1, now())], ["Carried", (b) => b.acting.dragStart(now())],
];
export async function model(id: string, file: string): Promise<void> {
    const m = brought(id).mascots.find((x) => x.file === file)!, species = `?${m.id}`, coats = Object.keys(m.coats), coat = coats[0]!, all = DOES.map(([said, does]) => ({ said, does, body: new Body({ species, coat }), at: h("div.model-floor") }));
    document.body.append(h("div.model", h("h1", m.name, h("small", m.id)),
        h("div.model-row", cell("From the front", large(species, coat, "idle", 240)), cell("From the side", large(species, coat, "side", 240)), cell("From behind", large(species, coat, "back", 240))),
        h("div.model-does", all.map((x) => cell(x.said, x.at))),
        h("div.model-row", coats.map((c) => cell(c, large(species, c, "idle", 84))))));
    // (what's said about how it feels is at its right, and has to be in the picture)
    for (const x of all) { x.body.is("idle"); x.body.stand(x.at, "38%", "calc(100% - 10px)", x.body.fits(138, 3)); }
    await wait(500);
    // (what's over in an instant is caught in the middle of it)
    for (const x of all) x.does(x.body);
    await wait(420);
}
export async function sight(id: string, file: string): Promise<void> {
    const { drawing } = brought(id).places.find((x) => x.file === file)!, el = h("div.model-place");
    document.body.append(el);
    const s = within(el, know(drawing), "#4E73D2");
    el.append(s.el);
    ([["mochi", "ginger", 0.36, "working"], ["obol", "taupe", 0.58, "attentive"]] as [string, string, number, Doing][]).forEach(([species, coat, x, doing], i) => { const b = new Body({ species, coat }); b.is(doing); b.stand(s.el, Math.round(s.W * x) * s.k, Math.round(s.floor + (s.foot - s.floor) * (0.75 - i * 0.35)) * s.k, s.k); b.el.style.zIndex = String(9 - i); });
    await wait(700);
}
