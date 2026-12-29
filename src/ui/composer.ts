// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The box to type in, or to drop files on.

import { button, h, icon, menu, near } from "./dom.ts";
import { Tray } from "./files.ts";
import { bridge } from "./state.ts";
import { there } from "./there.ts";

export interface Box { el: HTMLElement; text: HTMLTextAreaElement; tray: Tray; focus(): void }

/** What was begun and not sent, by the conversation it's for. */
const drafts = new Map<string, { text: string; files: string[] }>();

/** Puts something in a box, after what was begun there, for the user to send or not. */
export function draft(id: string, text: string, files: string[]): void {
    const was = drafts.get(id);
    drafts.set(id, { text: [was?.text, text].filter(Boolean).join("\n"), files: [...new Set([...(was?.files ?? []), ...files])] });
}

export function composer({ id, placeholder, chips = [], send }: { id: string; placeholder: string; chips?: HTMLElement[]; send: (text: string, files: string[]) => void }): Box {
    const text = h("textarea", { rows: "1", placeholder, "aria-label": placeholder }) as HTMLTextAreaElement, go = h("button.send", { title: "Send", "aria-label": "Send", type: "submit" }, icon("up")) as HTMLButtonElement;
    const grow = (): void => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight, 160)}px`; };
    const changed = (): void => {
        const nothing = !text.value.trim() && !tray.files.length;
        go.disabled = nothing;
        if (nothing) drafts.delete(id); else drafts.set(id, { text: text.value, files: [...tray.files] });
    };
    const tray = new Tray(changed);
    const submit = (): void => { const words = text.value.trim(); if (!words && !tray.files.length) return; text.value = ""; const files = tray.take(); grow(); changed(); send(words, files); };
    text.addEventListener("input", () => { grow(); changed(); });
    text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    text.addEventListener("paste", (e) => { if (e.clipboardData?.files.length && !e.clipboardData.getData("text/plain")) { e.preventDefault(); void tray.from(e.clipboardData); } });
    const pick = (): void => void bridge.pickFiles().then((f) => { tray.add(f); text.focus(); });
    const adds = button("Add a picture or a file", "clip", (e) => { const more = there.brings?.(adds, box) ?? []; if (more.length) menu([{ label: "A picture or a file…", icon: "clip", act: pick }, ...more], near(e, { up: true })); else pick(); }, "add-file");
    const el = h("form.composer", { onsubmit: (e: Event) => { e.preventDefault(); submit(); } }, tray.el, text, h("div.composer-row", adds, chips, h("span.grow"), go));
    el.querySelector(".add-file")!.setAttribute("type", "button");
    el.addEventListener("click", (e) => { if (e.target === el || (e.target as Element).classList.contains("composer-row")) text.focus(); });
    const had = drafts.get(id);
    if (had) { text.value = had.text; tray.add(had.files); requestAnimationFrame(grow); }
    changed();
    const box: Box = { el, text, tray, focus: () => text.focus({ preventScroll: true }) };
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
