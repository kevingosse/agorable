// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Only one place of one extension, for the pictures that whoever makes it asks for (app/main.ts, picture).

import "./css/base.css";
import "./css/extensions.css";
import { h } from "./dom.ts";
import { Frame } from "./frames.ts";
import type { Place } from "./frames.ts";
import { model, sight } from "./model.ts";
import { bridge, only } from "./state.ts";
import type { Snapshot } from "../shared/types.ts";

const at = new URLSearchParams(location.search), id = at.get("id")!, place = at.get("place") as Place | "mascot" | "scene";
document.documentElement.dataset.look = at.get("look") ?? "light";
document.documentElement.dataset.os = bridge.platform === "darwin" ? "mac" : "windows";

// (when all of it is drawn smaller, what the graphics card has drawn on a canvas is missing half of the time)
const draws = HTMLCanvasElement.prototype.getContext as (this: HTMLCanvasElement, kind: string, o?: object) => unknown;
HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, o?: object) { return draws.call(this, kind, kind === "2d" ? { ...o, willReadFrequently: true } : o); } as typeof HTMLCanvasElement.prototype.getContext;

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** What's there by now is on the screen as well: on a busy computer that takes longer than any wait. */
const painted = async (): Promise<void> => { for (let i = 0; i < 3; i++) await Promise.race([new Promise((r) => requestAnimationFrame(r)), wait(2000)]); };
(window as unknown as { shows(data: unknown): Promise<void> }).shows = async (data) => {
    only((await bridge.call("snapshot")) as Snapshot);
    if (place === "mascot" || place === "scene") { await (place === "mascot" ? model(id, at.get("file")!) : sight(id, at.get("file")!)); return painted(); }
    const f = new Frame(id, place, { ...(at.has("file") ? { file: at.get("file")! } : {}), data });
    // (most are as high as what's in them)
    if (["answer", "line", "card", "attach", "clock"].includes(place)) f.onfit = (_, high) => { f.el.style.height = `${high}px`; };
    document.body.append(h("div.picture-of", { data: { place } }, f.el));
    // (what it asks for first has to come back, and be drawn)
    await Promise.race([f.ready, wait(8000)]);
    await wait(900);
    await painted();
};
