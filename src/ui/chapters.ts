// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The conversations that somebody has had: under the box on their page, and in the head of the one that's shown. One that's clicked is
// back as it was, to be gone on with.

import { button, fill, h, icon, menu, when } from "./dom.ts";
import type { Where } from "./dom.ts";
import { ask, failed, on, people, unread } from "./state.ts";
import { there } from "./there.ts";
import { chapterKey } from "../shared/types.ts";
import type { Chapter } from "../shared/types.ts";

/** How many there are in a menu, and on a page, before the user wants to see more. */
const IN_MENU = 10, ON_PAGE = 5;
/** Something was said in there, and the user hasn't read it. */
const isNew = (who: string, c: Chapter): boolean => unread.has(people.get(who)?.live.chapter === c.id ? who : chapterKey(who, c.id));
const dot = (): HTMLElement => h("i.is-new", { title: "Not read yet" });

/** Another one, or one of those there were. shown: which one is there now. opens: null for another one, where all of them are. */
export function chapters(who: string, where: Where, shown: string | null, opens: (chapter: string | null, all?: boolean) => void, most = IN_MENU): void {
    void ask.chaptersOf(who).then((all) => menu([
        { label: "New conversation", icon: "plus", act: () => opens(null) },
        all.length ? "-" : null,
        ...all.slice(0, most).map((c) => ({ label: c.title, note: when(c.at), check: c.id === shown, ...(isNew(who, c) ? { face: dot() } : {}), act: () => opens(c.id) })),
        all.length > most ? { label: `${all.length - most} more`, act: () => opens(null, true) } : null,
    ], where), failed);
}

/** All of them on a page, the last one first. more: what can be done with one of them, next to it. whole: the user wants to see all. */
export function earlier(who: string, more: (c: Chapter, rename: () => void) => (e: MouseEvent) => void, whole = false): { el: HTMLElement; refresh(): void; dispose(): void } {
    const el = h("section.lately.talked", { hidden: true });
    let all: Chapter[] = [];
    const row = (c: Chapter): HTMLElement => {
        const title = h("span", { dir: "auto" }, c.title), rename = (): void => {
            const input = h("input.title", { type: "text", value: c.title, maxlength: "60", "aria-label": "Title", spellcheck: "false" }) as HTMLInputElement;
            let over = false;
            const end = (save: boolean): void => { if (over) return; over = true; const is = input.value.trim(); input.remove(); if (save && is && is !== c.title) ask.renameChapter(chapterKey(who, c.id), c.title = is); draw(); };
            input.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === "Escape") { e.preventDefault(); e.stopPropagation(); end(e.key === "Enter"); } });
            input.addEventListener("blur", () => end(true));
            one.replaceChildren(input);
            input.focus();
            input.select();
        }, acts = more(c, rename), one = h("div.talked-row", { oncontextmenu: (e: MouseEvent) => { e.preventDefault(); acts(e); } },
            h("button", { type: "button", onclick: () => there.show(chapterKey(who, c.id)) }, isNew(who, c) ? dot() : null, title, h("time", when(c.at))), button("More", "dots", acts));
        return one;
    };
    const draw = (): void => {
        // (not while one of them is being called something else)
        if (el.querySelector("input")) return;
        el.hidden = !all.length;
        fill(el, h("h3", "Earlier"), all.slice(0, whole ? undefined : ON_PAGE).map(row), !whole && all.length > ON_PAGE ? h("button.more-of", { type: "button", onclick: () => { whole = true; draw(); } }, `${all.length - ON_PAGE} more`) : null);
    };
    const refresh = (): void => void ask.chaptersOf(who).then((now) => { all = now; draw(); }, failed);
    // (one that was put back where it came from is there again)
    window.addEventListener("focus", refresh);
    const off = on("chapters chapter unread", (x) => { if (x === who || x.startsWith(`${who}/`)) refresh(); });
    refresh();
    return { el, refresh: draw, dispose: () => { off(); window.removeEventListener("focus", refresh); } };
}
