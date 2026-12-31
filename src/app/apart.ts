// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pages of extensions that the user wants in a window of their own, for another screen. Such a window is there for as long as
// its extension is on, and opens again with Agorable, where it was. Closing it puts the page back among the tabs.

import { BrowserWindow, screen } from "electron";
import type { BrowserWindowConstructorOptions, NativeImage } from "electron";
import { readJson, writeJson } from "../core/files.ts";
import type { ExtensionInfo, News } from "../shared/types.ts";
import { appears, bare, now, sized, steady, there } from "./windows.ts";
import type { Quiet, Was } from "./windows.ts";

interface Around {
    /** Where the pages of the windows are, and what each window has to have. */
    pages: { origin: string; preferences: () => BrowserWindowConstructorOptions["webPreferences"] };
    /** Where it's written down which one was where. */
    file: string;
    /** Agorable's own window: the first time, they open over it. */
    window(): BrowserWindow | null;
    icon(): NativeImage;
    /** The user has closed that one. */
    back(id: string): void;
    /** For tests: out of sight. */
    aside: boolean;
}

export class Apart {
    private o: Around;
    private all = new Map<string, BrowserWindow>();
    /** What they were like before Agorable was restarted. */
    private were: Record<string, Quiet | null> = {};
    /** Those that are closed from here: nobody has to be told. */
    private closing = new WeakSet<BrowserWindow>();
    private over = false;
    private begun = false;
    private last: ExtensionInfo[] = [];
    constructor(o: Around) { this.o = o; }

    /** Agorable's own window opens for the first time. (Started with the computer, nothing of it is on the screen before that.) */
    begin(were: Record<string, Quiet | null> = {}): void { this.begun = true; this.were = { ...were }; this.follow(this.last); }
    /** Those that are there, by the ids of their extensions. */
    get windows(): Record<string, BrowserWindow> { return Object.fromEntries(this.all); }
    has(w: BrowserWindow): boolean { return [...this.all.values()].includes(w); }
    hears(n: News): void {
        if (n.type === "extensions") this.follow(n.extensions);
        for (const w of this.all.values()) w.webContents.send("news", n);
    }
    follow(list: ExtensionInfo[]): void {
        this.last = list;
        if (!this.begun || this.over) return;
        // (one that has stopped working, or wants something more, says so in its window)
        const now = list.filter((x) => x.apart && (x.page || x.wrong) && (x.on || x.more.length));
        for (const [id, w] of this.all) if (!now.some((x) => x.id === id)) { this.closing.add(w); w.close(); }
        for (const x of now) { const w = this.all.get(x.id); if (w) w.setTitle(x.name); else this.open(x); }
    }
    /** Brings one to the front. */
    front(id: string): void {
        const w = this.all.get(id);
        if (!w || this.o.aside) return;
        if (w.isMinimized()) w.restore();
        w.show();
        w.focus();
    }
    /** All of them close, and are there again the next time. */
    close(): void { this.over = true; for (const w of this.all.values()) w.close(); }

    private open(x: ExtensionInfo): void {
        const { id, name: title } = x, was = readJson<Record<string, Was>>(this.o.file)?.[id], main = this.o.window()?.getNormalBounds(), area = (main ? screen.getDisplayMatching(main) : screen.getPrimaryDisplay()).workArea;
        const { width, height } = sized(was, 860, 600, area), from = main ?? area, within = (v: number, least: number, room: number): number => Math.round(Math.max(least, Math.min(v, least + room)));
        const at = there(was) ?? { x: within(from.x + 70, area.x, area.width - width), y: within(from.y + 54, area.y, area.height - height) };
        const w = new BrowserWindow({ ...bare(), width, height, ...(this.o.aside ? { x: -9000, y: 0, skipTaskbar: true, focusable: false } : at), minWidth: 420, minHeight: 300, show: false, title, icon: this.o.icon(), webPreferences: this.o.pages.preferences() });
        this.all.set(id, w);
        appears(w, was, this.were[id] ?? null, this.o.aside);
        delete this.were[id];
        w.on("page-title-updated", (e) => e.preventDefault());
        steady(w);
        w.on("close", () => { try { writeJson(this.o.file, { ...readJson<Record<string, Was>>(this.o.file), [id]: now(w) }); } catch { /* it opens somewhere else next time */ } });
        w.on("closed", () => { this.all.delete(id); if (!this.over && !this.closing.has(w)) this.o.back(id); });
        void w.loadURL(`${this.o.pages.origin}/apart.html?id=${id}`);
    }
}
