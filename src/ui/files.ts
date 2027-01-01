// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pictures and files that go with a message: as they're shown, and as they get into the box.

import { button, h, icon } from "./dom.ts";
import { ask, bridge, emit } from "./state.ts";
import { there } from "./there.ts";
import { counted, mark, PICTURE, pictures, without } from "../shared/pictures.ts";

const base = (file: string): string => file.split(/[\\/]/).pop() || file;
const picture = (file: string, props: Record<string, unknown> = {}): HTMLElement => h("img", { src: `/picture?path=${encodeURIComponent(file)}`, alt: base(file), draggable: "false", ...props });

/** A picture is shown in the window, where there's room for that, and the others in that message come after it. Anything else opens in the program that's for it. */
function opens(el: HTMLElement): void {
    const file = el.dataset.path!, all = [...new Set([...(el.closest(".msg, .peek-msg, .tray") ?? el).querySelectorAll<HTMLElement>(".picture")].map((x) => x.dataset.path!))];
    if (there.large && PICTURE.test(file)) there.large(file, all.includes(file) ? all : [file]); else bridge.openPath(file);
}
document.addEventListener("click", (e) => { const a = (e.target as Element).closest?.<HTMLElement>("a.path, .picture"); if (a) opens(a); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.target as Element).matches?.("a.path")) opens(e.target as HTMLElement); });
// (a drawing made of lines may not say how large it is: then there would be nothing to see)
document.addEventListener("load", (e) => { const i = e.target; if (i instanceof HTMLImageElement && !i.offsetWidth) i.closest(".picture")?.classList.add("any-size"); }, true);

const chip = (file: string): HTMLElement => h("button.chip.file", { type: "button", title: file, onclick: () => bridge.openPath(file) }, icon("file", 14), h("span", base(file)));

/** What goes with something that was said. loaded: a picture has its size now. text: it may say where they were pasted. */
export function attached(files: string[], loaded: () => void, text = ""): HTMLElement {
    const all = counted(text, files) > 1 ? pictures(files) : [];
    return h("div.files", files.map((f) => {
        if (!PICTURE.test(f)) return chip(f);
        const el = h("button.picture", { type: "button", title: f, data: { path: f } }, all.length ? h("b.nth", String(all.indexOf(f) + 1)) : null, picture(f, { onload: loaded, onerror: () => { el.replaceWith(chip(f)); loaded(); } }));
        return el;
    }));
}

/** Those that wait in the box to be sent. */
export class Tray {
    readonly el = h("div.tray");
    files: string[] = [];
    /** What's written there, where they may have been pasted. */
    private text: HTMLTextAreaElement | null;
    private changed: () => void;
    private looks: boolean;
    /** looks: a picture in there can be looked at. */
    constructor(changed: () => void, text: HTMLTextAreaElement | null = null, looks = true) {
        this.changed = changed;
        this.text = text;
        this.looks = looks;
        text?.addEventListener("input", () => this.names());
        text?.addEventListener("paste", (e) => { if (e.clipboardData?.files.length && !e.clipboardData.getData("text/plain")) { e.preventDefault(); void this.pasted(e.clipboardData); } });
        // (a mark goes in one piece)
        text?.addEventListener("keydown", (e) => {
            const at = text.selectionStart, is = e.key === "Backspace" && !e.ctrlKey && !e.altKey && !e.metaKey && at === text.selectionEnd && /\[Image \d{1,3}\]$/.exec(text.value.slice(0, at));
            if (!is) return;
            e.preventDefault();
            text.setSelectionRange(at - is[0].length, at);
            document.execCommand("delete");
        });
    }

    add(files: string[]): void { for (const f of files) if (f && !this.files.includes(f)) this.files.push(f); this.draw(); }
    take(): string[] { const all = this.files; this.files = []; this.draw(); return all; }
    /** What was pasted or dropped. What has no place of its own on the disk gets one. */
    async from(data: DataTransfer | null): Promise<string[]> {
        const got: string[] = [];
        for (const f of [...(data?.files ?? [])]) {
            try { const at = bridge.pathOf(f) || await ask.keepFile(f.name || "pasted.png", new Uint8Array(await f.arrayBuffer())); this.add([at]); got.push(at); } catch (err) { emit("error", `${f.name} couldn't be added: ${err instanceof Error ? err.message : String(err)}`); }
        }
        return got;
    }
    /** Each picture leaves a mark where it was pasted, that can be written about. (As if it was typed, so that it can be undone) */
    private async pasted(data: DataTransfer): Promise<void> {
        const { text } = this, got = pictures(await this.from(data));
        if (!text || !got.length) return;
        const all = pictures(this.files), before = text.value.slice(0, text.selectionStart), after = text.value.slice(text.selectionEnd);
        text.focus();
        document.execCommand("insertText", false, `${/\S$/.test(before) ? " " : ""}${got.map((f) => mark(all.indexOf(f) + 1)).join(" ")}${/^\s/.test(after) ? "" : " "}`);
    }
    private takeOut(f: string): void {
        const all = pictures(this.files), n = all.indexOf(f) + 1;
        this.files = this.files.filter((x) => x !== f);
        this.draw();
        if (this.text && n) { this.text.value = without(this.text.value, n, all.length); this.text.dispatchEvent(new Event("input")); }
    }
    /** What they're called there: by their mark, if they have one. */
    private names(): void {
        const all = counted(this.text?.value ?? "", this.files) ? pictures(this.files) : [];
        this.files.forEach((f, i) => { const el = this.el.children[i]?.querySelector(".its-name"), name = all.includes(f) ? `Image ${all.indexOf(f) + 1}` : base(f); if (el && el.textContent !== name) el.textContent = name; });
    }
    private draw(): void {
        this.el.replaceChildren(...this.files.map((f) => h("span.waiting-file", { title: f }, !PICTURE.test(f) ? icon("file", 16) : this.looks ? h("button.picture", { type: "button", title: f, data: { path: f } }, picture(f)) : picture(f), h("span.its-name", base(f)), button(`Take ${base(f)} out`, "close", () => this.takeOut(f)))));
        this.names();
        this.changed();
    }
}
