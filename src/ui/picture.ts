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

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
(window as unknown as { shows(data: unknown): Promise<void> }).shows = async (data) => {
    only((await bridge.call("snapshot")) as Snapshot);
    if (place === "mascot" || place === "scene") return void (await (place === "mascot" ? model(id, at.get("file")!) : sight(id, at.get("file")!)));
    const f = new Frame(id, place, { ...(at.has("file") ? { file: at.get("file")! } : {}), data });
    // (most are as high as what's in them)
    if (["answer", "line", "card", "attach", "clock"].includes(place)) f.onfit = (_, high) => { f.el.style.height = `${high}px`; };
    document.body.append(h("div.picture-of", { data: { place } }, f.el));
    // (what it asks for first has to come back, and be drawn)
    await Promise.race([f.ready, wait(8000)]);
    await wait(900);
};
