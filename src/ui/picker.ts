// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The menu that a model is picked from: at the left, all that the user has set up, and at the right, what one of those has. What's
// typed is looked for in all of them. (What there is, and what's found, comes from shelves.ts)

import { closeMenus, fill, h, icon, popup, roomFor } from "./dom.ts";
import type { Where } from "./dom.ts";
import { emblem } from "./runs.ts";
import type { Run } from "./runs.ts";
import { found, grouped, recent, shelves } from "./shelves.ts";
import type { Choice, Group, Now, Shelf, Want } from "./shelves.ts";
import { ask, on } from "./state.ts";
import { there } from "./there.ts";
import { pieces, query } from "../shared/find.ts";

/** How big it gets, and how high its rows are: see .picker in app.css. */
const WIDE = 560, HIGH = 430, LEAST = 236, ROW = 28, TITLE = 28, FIND = 41, FOOT = 39, EDGE = 10;
const RECENT = "recent";

export function picker(at: Where, now: Now, change: (x: Pick<Run, "harness" | "model" | "effort">) => void): void {
    let all: Shelf[] = [], again: (Choice & { on: Shelf })[] = [], shown = "", drawn = "", hot = 0;
    /** Where the arrow keys go: among the models, among the providers, or to what's under those. And whether what Enter would take is
     *  shown: not before somebody has done something in here. */
    let lane: "right" | "left" | "foot" = "right", led = false;
    /** What's at the right, from the top: what a click on it does. */
    let rows: { id: string; el: HTMLElement; act: () => void }[] = [];
    const find = h("input", { type: "text", placeholder: "Find a model", "aria-label": "Find a model", role: "combobox", "aria-expanded": "true", "aria-controls": "picker-models", spellcheck: "false", autocomplete: "off", oninput: () => { lane = "right"; led = true; draw(true); right.scrollTop = 0; } }) as HTMLInputElement;
    const left = h("div.pick-body.scrolls", { role: "tablist", "aria-orientation": "vertical", "aria-label": "Providers" }), right = h("div.pick-body.scrolls", { role: "listbox", id: "picker-models", "aria-label": "Models" });
    const more = h("button.menu-item", { type: "button", tabIndex: -1, onclick: () => { closeMenus(); there.providers(); } }, h("span.menu-mark", icon("gear", 15)), h("span.menu-label", "Providers…"));
    // (the box keeps the keyboard, whatever is clicked)
    const keeps = (e: Event): void => { if ((e.target as Element).closest(".menu-item, .menu-title")) e.preventDefault(); };
    const box = h("div.menu.picker", { role: "dialog", "aria-label": "Model" }, h("label.pick-find", icon("search", 15), find), h("div.pick-panes", { onmousedown: keeps }, h("div.pick-side", left, h("div.pick-foot", more)), right));

    const tabs = (): string[] => [...(again.length > 1 ? [RECENT] : []), ...all.map((s) => s.id)];
    /** The one that has what's picked now. */
    const its = (): string => all.find((s) => s.choices.some((c) => c.is))?.id ?? all.find((s) => s.wants && s.id === (now.d.model.includes("@") ? `@${now.d.model.split("@").at(-1)}` : now.d.harness))?.id ?? all[0]?.id ?? "";
    const turn = (id: string): void => { find.value = ""; shown = id; draw(true); };

    function tab(id: string): HTMLElement {
        const s = all.find((x) => x.id === id), is = id === shown && !find.value.trim();
        return h("button.menu-item", { type: "button", role: "tab", tabIndex: -1, "aria-selected": String(is), class: is ? "at" : "", data: { id }, onclick: () => { lane = "right"; turn(id); } },
            h("span.menu-mark", s ? emblem(s.face, 15) : icon("again", 15)), h("span.menu-label", s?.name ?? "Recent"), h("small", s ? (s.wants ? s.wants.brief : String(s.choices.filter((c) => c.run.model !== "default").length || "")) : ""));
    }
    function option(id: string, mark: Node | null, label: (Node | string)[], note: string, act: () => void, is = false): HTMLElement {
        const i = rows.length, el = h("button.menu-item", { type: "button", role: "option", id: `pick-${i}`, tabIndex: -1, "aria-selected": String(is), class: is ? "on" : "", data: { id }, onclick: act, onpointermove: () => { if (!led || hot !== i || lane !== "right") { lane = "right"; led = true; point(i, false); } } }, h("span.menu-mark", mark), h("span.menu-label", label), note ? h("small", note) : null);
        rows.push({ id, el, act });
        return el;
    }
    const pick = (c: Choice): void => { closeMenus(); change(c.run); };
    function does({ why, does, icon: pic, busy, leaves, act }: Want): (HTMLElement | null)[] {
        return [h("p.pick-why", why), option("does", icon(pic, 15), [does], "", () => { if (busy) return; if (leaves) { closeMenus(); act(); } else { void Promise.resolve(act()).finally(() => draw()); draw(); } })];
    }
    /** anew: something else is shown than before, and not only more of the same. */
    function draw(anew = false): void {
        if (!box.isConnected && drawn) return;
        all = shelves(now);
        again = recent(all);
        if (!tabs().includes(shown)) { shown = its(); anew = true; }
        const words = find.value.trim(), q = query(words), s = all.find((x) => x.id === shown);
        const groups: Group[] = words ? found(all, words) : s ? grouped(s) : [{ title: "", choices: again }], several = groups.length > 1;
        // (somebody may be looking for something in there: it's only drawn again when there's something else to see)
        const is = JSON.stringify([shown, words, groups, all.map((x) => [x.id, x.name, x.choices.length, x.wants]), again.length]);
        if (is === drawn) return;
        const was = anew ? null : rows[hot]?.id, top = right.scrollTop;
        drawn = is;
        rows = [];
        fill(left, tabs().map(tab));
        const label = (c: Choice): (Node | string)[] => (words ? (q ? pieces(q, c.name).map((p) => (p.found ? h("mark", p.text) : p.text)) : [c.name]) : [s && !several ? c.whole : c.name]);
        const note = (c: Choice): string => (words ? [c.by, c.note].filter(Boolean).join(", ") : s ? c.note : again.find((x) => x.id === c.id)!.on.name);
        const mark = (c: Choice): Node | null => (c.is ? icon("check", 14) : !words && !s ? emblem(again.find((x) => x.id === c.id)!.on.face, 15) : null);
        fill(right, !words && s?.wants ? does(s.wants) : groups.map((g) => [g.title && several || words ? h("div.menu-title", g.title) : null, g.choices.map((c) => option(c.id, mark(c), label(c), note(c), () => pick(c), c.is))]), words && !rows.length ? h("p.pick-why", "Not found") : null);
        const at = rows.findIndex((r) => r.id === was), chosen = rows.findIndex((r) => r.el.classList.contains("on"));
        if (!anew) right.scrollTop = top;
        point(at >= 0 ? at : words ? 0 : Math.max(0, chosen), false);
        if (anew && !words && chosen > 0) rows[chosen]!.el.scrollIntoView({ block: "center" });
    }
    /** What Enter would take. sees: that's brought into view. */
    function point(i: number, sees = true): void {
        hot = Math.max(0, Math.min(i, rows.length - 1));
        const el = lane === "right" ? rows[hot]?.el : lane === "foot" ? more : left.querySelector(".at");
        for (const x of [...rows.map((r) => r.el), ...left.children, more]) x.classList.toggle("hot", led && x === el);
        if (sees) el?.scrollIntoView({ block: "nearest" });
        find.setAttribute("aria-activedescendant", el?.id ?? "");
    }
    function keys(e: KeyboardEvent): boolean {
        if (e.isComposing || e.ctrlKey || e.metaKey || e.altKey) return false;
        const by = ({ ArrowDown: 1, ArrowUp: -1, PageDown: 9, PageUp: -9 } as Record<string, number>)[e.key], was = led;
        led = true;
        if (by && lane !== "right") {
            const ids = tabs(), many = ids.length + 1, next = ids[((lane === "foot" ? ids.length : ids.indexOf(shown)) + Math.sign(by) + many) % many];
            lane = next ? "left" : "foot";
            if (next) turn(next);
            point(hot);
        } else if (by) { if (rows.length) point(Math.abs(by) > 1 ? hot + by : (hot + by + rows.length) % rows.length); }
        else if (e.key === "Tab" || (lane === "right" ? e.key === "ArrowLeft" && !find.value : e.key === "ArrowRight")) { lane = lane === "right" ? "left" : "right"; if (find.value) turn(shown); point(hot); }
        else if (e.key === "Enter") { if (lane === "right") rows[hot]?.act(); else if (lane === "foot") more.click(); else { lane = "right"; point(hot); } }
        else { led = was; return false; }
        return true;
    }

    draw(true);
    // (as big as the biggest of them needs, so that it stays the same whatever is looked at)
    const high = (s: Shelf): number => grouped(s).reduce((n, g) => n + g.choices.length * ROW + (g.title ? TITLE : 0), EDGE), space = roomFor(), over = at.up ? at.y - space.top : space.bottom - at.y;
    const wants = FIND + Math.max(tabs().length * ROW + EDGE + FOOT, ...all.map(high)), most = Math.min(HIGH, Math.max(over - 6, LEAST), space.bottom - space.top - 12);
    box.style.width = `${Math.min(WIDE, space.right - space.left - 12)}px`;
    box.style.height = `${Math.max(Math.min(LEAST, most), Math.min(wants, most))}px`;
    popup(box, at, keys);
    find.focus({ preventScroll: true });
    // (now that it has a size)
    rows[hot]?.el.scrollIntoView({ block: "center" });
    const off = on("cast", (what) => { if (!box.isConnected) off(); else if (!what) draw(); });
    // (whether Ollama runs may have changed since)
    void ask.lookAround().catch(() => {});
}
