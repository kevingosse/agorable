// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The box to type in.

import { h, icon } from "./dom.ts";

export interface Box { el: HTMLElement; text: HTMLTextAreaElement; focus(): void }

export function composer({ placeholder, chips = [], send }: { placeholder: string; chips?: HTMLElement[]; send: (text: string) => void }): Box {
    const text = h("textarea", { rows: "1", placeholder, "aria-label": placeholder }) as HTMLTextAreaElement, go = h("button.send", { title: "Send", "aria-label": "Send", type: "submit" }, icon("up")) as HTMLButtonElement;
    const grow = (): void => { text.style.height = "auto"; text.style.height = `${Math.min(text.scrollHeight, 160)}px`; go.disabled = !text.value.trim(); };
    const submit = (): void => { const words = text.value.trim(); if (!words) return; text.value = ""; grow(); send(words); };
    text.addEventListener("input", grow);
    text.addEventListener("keydown", (e) => { if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); submit(); } });
    go.disabled = true;
    const el = h("form.composer", { onsubmit: (e: Event) => { e.preventDefault(); submit(); } }, text, h("div.composer-row", chips, h("span.grow"), go));
    el.addEventListener("click", (e) => { if (e.target === el || (e.target as Element).classList.contains("composer-row")) text.focus(); });
    return { el, text, focus: () => text.focus({ preventScroll: true }) };
}
