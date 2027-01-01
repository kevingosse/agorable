// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The box to type in, or to drop files on.

import { button, fill, h, icon, menu, near } from "./dom.ts";
import { Tray } from "./files.ts";
import { pasted, remember } from "./pasted.ts";
import { bridge } from "./state.ts";
import { there } from "./there.ts";
import { later, pictures } from "../shared/pictures.ts";

export interface Box {
    el: HTMLElement; text: HTMLTextAreaElement; tray: Tray;
    focus(): void;
    /** Something to send, or to change first: after what's there already. */
    add(text: string): void;
    /** Whom it's for, in a room: that's a part of what was begun. */
    aim(to: string | null): void;
    /** Whom it was for, when it was begun before. */
    readonly to: string | null;
}

// ---------- what was begun and not sent ----------
// It's kept on this computer, by the conversation it's for: the window may be closed, or that conversation may go on in the other
// one, next to its mascot.

interface Begun { text: string; files: string[]; to?: string | null; /** Who has put something in there, when it wasn't the user. */ by?: string | null; pasted?: string[] }
const KEY = "draft:", long = new Map<string, Begun>();
function begun(id: string): Begun | null {
    try { const s = localStorage.getItem(KEY + id); if (s) return JSON.parse(s) as Begun; } catch { /* then it's none */ }
    return long.get(id) ?? null;
}
function keep(id: string, b: Begun | null): void {
    long.delete(id);
    if (b) b = { ...b, pasted: pasted(b.text) };
    // (there's no room for the longest ones: they're here for as long as the window is)
    try { if (b) localStorage.setItem(KEY + id, JSON.stringify(b)); else localStorage.removeItem(KEY + id); } catch { localStorage.removeItem(KEY + id); if (b) long.set(id, b); }
}
/** What was begun for one goes on in the other, if there's nothing in there yet. */
export function moves(from: string, to: string): void { const b = begun(from); if (b && !begun(to)) { keep(to, b); keep(from, null); } }
/** Whoever they were for may be gone. */
export function tidy(isThere: (id: string) => boolean): void {
    for (const key of Object.keys(localStorage)) if (key.startsWith(KEY) && key !== `${KEY}new` && !isThere(key.slice(KEY.length))) localStorage.removeItem(key);
}
/** Puts something in a box, after what was begun there, for the user to send or not. by: who does that, when it isn't the user. */
export function draft(id: string, text: string, files: string[], by: string | null = null): void {
    const was = begun(id);
    keep(id, { ...was, text: [was?.text, later(text, pictures(was?.files ?? []).length, files)].filter(Boolean).join("\n"), files: [...new Set([...(was?.files ?? []), ...files])], by: by ?? was?.by ?? null });
}
/** The boxes there are in this window: the same one may be typed in in the other one. */
const boxes = new Set<{ id: string; el: HTMLElement; shows(b: Begun | null): void }>();
window.addEventListener("storage", (e) => { if (e.key?.startsWith(KEY)) for (const b of boxes) if (!b.el.isConnected) boxes.delete(b); else if (e.key === KEY + b.id) b.shows(begun(b.id)); });

/** beside: what's next to its button. */
export function composer({ id, placeholder, chips = [], beside, send }: { id: string; placeholder: string; chips?: HTMLElement[]; beside?: HTMLElement | undefined; send: (text: string, files: string[]) => void }): Box {
    const had = begun(id), text = h("textarea", { rows: "1", placeholder, "aria-label": placeholder, dir: "auto" }) as HTMLTextAreaElement, go = h("button.send", { title: "Send", "aria-label": "Send", type: "submit" }, icon("up")) as HTMLButtonElement;
    const grow = (): void => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight, 160)}px`; };
    // What somebody else has put there is theirs until the user has seen it: whoever was typing somewhere else when it came would
    // send it with their next Enter. So it takes a click, in the box or on the button.
    let to = had?.to ?? null, by: string | null = null, seen = true, soon = false, still = false;
    const from = h("p.from-others", { hidden: true, role: "status" });
    const dress = (): boolean => {
        const nothing = !text.value.trim() && !tray.files.length;
        if (nothing) { by = null; seen = true; }
        go.disabled = nothing || soon;
        from.hidden = !by;
        if (by) fill(from, icon("puzzle", 13), h("span", "From ", h("b", by)));
        return !nothing;
    };
    const changed = (): void => { if (!still) keep(id, dress() ? { text: text.value, files: [...tray.files], to, by } : null); };
    const tray = new Tray(changed, text);
    const submit = (): void => { const words = text.value.trim(); if (soon || (!words && !tray.files.length)) return; text.value = ""; const files = tray.take(); grow(); changed(); send(words, files); };
    // (it's theirs as soon as they've changed it)
    text.addEventListener("input", () => { grow(); if (seen) by = null; changed(); });
    text.addEventListener("pointerdown", () => { if (seen) return; seen = true; soon = false; changed(); });
    text.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" || e.shiftKey || e.isComposing) return;
        e.preventDefault();
        if (seen) submit(); else from.animate([{ transform: "translateX(0)" }, { transform: "translateX(5px)" }, { transform: "translateX(-4px)" }, { transform: "none" }], 220);
    });
    const pick = (): void => void bridge.pickFiles().then((f) => { tray.add(f); text.focus(); });
    const adds = button("Add files", "clip", (e) => { const more = there.brings?.(adds, box) ?? []; if (more.length) menu([{ label: "Files…", icon: "clip", act: pick }, ...more], near(e, { up: true })); else pick(); }, "add-file");
    const row = h("div.composer-row", adds, chips, h("span.grow"), beside, go), el = h("form.composer", { onsubmit: (e: Event) => { e.preventDefault(); submit(); } }, from, tray.el, text, row);
    // (as much of it as there's room for: that depends on how long the names are)
    const fits = (): void => { row.classList.remove("less", "least"); for (const x of ["less", "least"]) if ([...row.querySelectorAll(".chip > span")].some((s) => s.scrollWidth > s.clientWidth)) row.classList.add(x); };
    new ResizeObserver(fits).observe(row);
    new MutationObserver(fits).observe(row, { childList: true, characterData: true, subtree: true });
    el.querySelector(".add-file")!.setAttribute("type", "button");
    el.addEventListener("click", (e) => { if (e.target === el || (e.target as Element).classList.contains("composer-row")) text.focus(); });
    const shows = (b: Begun | null): void => {
        still = true;
        text.value = b?.text ?? "";
        remember(b?.pasted ?? []);
        tray.take();
        tray.add(b?.files ?? []);
        to = b?.to ?? to;
        if (b?.by && b.by !== by) { seen = false; soon = true; setTimeout(() => { soon = false; dress(); }, 700); }
        by = b?.by ?? null;
        still = false;
        requestAnimationFrame(grow);
        dress();
    };
    shows(had);
    // (what's shown isn't written again: it may be older by then than what's typed in the other window)
    boxes.add({ id, el, shows });
    const box: Box = {
        el, text, tray, focus: () => text.focus({ preventScroll: true }),
        add: (more) => { text.value = [text.value.trimEnd(), more].filter(Boolean).join("\n"); grow(); changed(); box.focus(); text.setSelectionRange(text.value.length, text.value.length); },
        aim: (who) => { to = who; changed(); },
        get to() { return to; },
    };
    return box;
}

/** Files can be dropped anywhere on a conversation, and nowhere else in the window. */
export function drops(el: HTMLElement, tray: Tray): void {
    let deep = 0;
    const files = (e: DragEvent): boolean => !!e.dataTransfer?.types.includes("Files"), over = (on: boolean): void => { el.classList.toggle("takes-files", on); };
    el.addEventListener("dragenter", (e) => { if (files(e)) { deep++; over(true); } });
    el.addEventListener("dragleave", (e) => { if (files(e) && !--deep) over(false); });
    el.addEventListener("dragover", (e) => { if (files(e)) { e.preventDefault(); e.stopPropagation(); e.dataTransfer!.dropEffect = "copy"; } });
    el.addEventListener("drop", (e) => { if (files(e)) { e.preventDefault(); e.stopPropagation(); deep = 0; over(false); void tray.from(e.dataTransfer); } });
}
window.addEventListener("dragover", (e) => { e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = "none"; });
window.addEventListener("drop", (e) => e.preventDefault());
