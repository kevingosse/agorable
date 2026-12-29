// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Pictures and files that go with a message: as they're shown, and as they get into the box.

import { button, h, icon } from "./dom.ts";
import { ask, bridge, emit } from "./state.ts";

const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
const base = (file: string): string => file.split(/[\\/]/).pop() || file;
const picture = (file: string, props: Record<string, unknown> = {}): HTMLElement => h("img", { src: `/picture?path=${encodeURIComponent(file)}`, alt: base(file), draggable: "false", ...props });

document.addEventListener("click", (e) => { const a = (e.target as Element).closest?.<HTMLElement>("a.path"); if (a) bridge.openPath(a.dataset.path!); });
document.addEventListener("keydown", (e) => { if (e.key === "Enter" && (e.target as Element).matches?.("a.path")) bridge.openPath((e.target as HTMLElement).dataset.path!); });

const chip = (file: string): HTMLElement => h("button.chip.file", { type: "button", title: file, onclick: () => bridge.openPath(file) }, icon("file", 14), h("span", base(file)));

/** What goes with something that was said. loaded: a picture has its size now. */
export function attached(files: string[], loaded: () => void): HTMLElement {
    return h("div.files", files.map((f) => {
        if (!PICTURE.test(f)) return chip(f);
        const el = h("button.picture", { type: "button", title: f, onclick: () => bridge.openPath(f) }, picture(f, { onload: loaded, onerror: () => { el.replaceWith(chip(f)); loaded(); } }));
        return el;
    }));
}

/** Those that wait in the box to be sent. */
export class Tray {
    readonly el = h("div.tray");
    files: string[] = [];
    private changed: () => void;
    constructor(changed: () => void) { this.changed = changed; }

    add(files: string[]): void { for (const f of files) if (f && !this.files.includes(f)) this.files.push(f); this.draw(); }
    take(): string[] { const all = this.files; this.files = []; this.draw(); return all; }
    /** What was pasted or dropped. What has no place of its own on the disk gets one. */
    async from(data: DataTransfer | null): Promise<void> {
        for (const f of [...(data?.files ?? [])]) {
            try { this.add([bridge.pathOf(f) || await ask.keepFile(f.name || "pasted.png", new Uint8Array(await f.arrayBuffer()))]); } catch (err) { emit("error", `${f.name} couldn't be added: ${err instanceof Error ? err.message : String(err)}`); }
        }
    }
    private draw(): void {
        this.el.replaceChildren(...this.files.map((f) => h("span.waiting-file", { title: f }, PICTURE.test(f) ? picture(f) : icon("file", 16), h("span", base(f)), button(`Take ${base(f)} out`, "close", () => { this.files = this.files.filter((x) => x !== f); this.draw(); }))));
        this.changed();
    }
}
