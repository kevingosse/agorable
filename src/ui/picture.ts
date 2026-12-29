// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Only one place of one extension, for the pictures that whoever makes it asks for (app/main.ts, picture).

import "./css/base.css";
import "./css/extensions.css";
import { h } from "./dom.ts";
import { Frame } from "./frames.ts";
import type { Place } from "./frames.ts";
import { bridge, only } from "./state.ts";
import type { Snapshot } from "../shared/types.ts";

const at = new URLSearchParams(location.search), id = at.get("id")!, place = at.get("place") as Place;
document.documentElement.dataset.look = at.get("look") ?? "light";
document.documentElement.dataset.os = bridge.platform === "darwin" ? "mac" : "windows";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
(window as unknown as { shows(data: unknown): Promise<void> }).shows = async (data) => {
    only(((await bridge.call("snapshot")) as Snapshot).extensions);
    const f = new Frame(id, place, at.get("file") ?? undefined, data);
    // (in a conversation it's as high as what's in it)
    if (place === "answer") f.onfit = (_, high) => { f.el.style.flex = "none"; f.el.style.height = `${high}px`; };
    document.body.append(h("div.picture-of", { data: { place } }, f.el));
    // (what it asks for first has to come back, and be drawn)
    await Promise.race([f.ready, wait(8000)]);
    await wait(900);
};
