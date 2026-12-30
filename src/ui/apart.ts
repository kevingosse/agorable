// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The page of an extension in a window of its own, with nothing else in it than a head (app/apart.ts has the other side of it).
// Whatever leads to a conversation leads to Agorable's own window, that comes to the front for it.

import "./css/base.css";
import "./css/app.css";
import "./css/extensions.css";
import { button, fill, h, menu, near } from "./dom.ts";
import { around } from "./frames.ts";
import { get, itsMenu, looks, mark, Slot } from "./slot.ts";
import { begin, bridge, isThere, on } from "./state.ts";

const id = new URLSearchParams(location.search).get("id")!;
const there = (where: string): string => { if (!isThere(where)) throw new Error(`There's no conversation called "${where}".`); return where; };
around.go = (where) => bridge.front({ where: there(where) });
around.draft = (to, text, by) => bridge.front({ where: to === "new" ? to : there(to), text, by });
await begin();

const head = h("header.topbar", { data: { drag: "" } }), slot = new Slot(id, "page");
function dress(): void {
    const x = get(id);
    // (gone: this window is about to be, too)
    if (!x) return;
    fill(head, mark(x), h("b", x.name), h("span.grow"), button("More", "dots", (e) => menu(itsMenu(x), near(e, { right: true }))));
    slot.refresh();
    looks();
}
on("extensions", dress);
dress();
document.body.append(h("div.window", head, h("div.x-pages", slot.el)));
