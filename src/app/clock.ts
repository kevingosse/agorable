// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What extensions have next to the clock: an icon that says something, there when Agorable's window is closed too, and a page
// over it once it's clicked. The page is there all the time, out of sight, so that it can keep its icon up to date: ui/clock.ts
// draws that, as the system only takes pictures.

import { BrowserWindow, Menu, nativeImage, nativeTheme, screen, Tray } from "electron";
import type { BrowserWindowConstructorOptions, Rectangle, WebContents } from "electron";
import type { ExtensionInfo, News } from "../shared/types.ts";
import { over } from "./room.ts";

interface Around {
    /** Where the pages of the windows are, and what each window has to have. */
    pages: { origin: string; preferences: () => BrowserWindowConstructorOptions["webPreferences"] };
    /** Shows Agorable's own window. */
    front(): void;
    off(id: string): void;
    /** For tests: nothing next to the clock, and out of sight. */
    aside: boolean;
}
interface One { win: BrowserWindow; tray: Tray | null; name: string; tip: string; icon: string; high: number; hid: number }

const WIDE = 320, HIGH = 600;
export class Clocks {
    private o: Around;
    private all = new Map<string, One>();
    private over = false;
    constructor(o: Around) {
        this.o = o;
        nativeTheme.on("updated", () => this.dress());
        screen.on("display-metrics-changed", () => this.dress());
    }
    hears(n: News): void {
        if (n.type === "extensions") this.follow(n.extensions);
        for (const x of this.all.values()) x.win.webContents.send("news", n);
    }
    follow(list: ExtensionInfo[]): void {
        if (this.over) return;
        const now = list.filter((x) => x.on && x.clock && !x.wrong);
        for (const [id, x] of this.all) if (!now.some((n) => n.id === id)) { x.tray?.destroy(); x.win.destroy(); this.all.delete(id); }
        for (const { id, name } of now) { const x = this.all.get(id); if (x) x.name = name; else this.open(id, name); }
    }
    close(): void { this.over = true; for (const x of this.all.values()) { x.tray?.destroy(); x.win.destroy(); } this.all.clear(); }

    /** How large an icon is there, in pixels, and whether what's behind it is dark. */
    private look(): { size: number; dark: boolean } { return { size: Math.round((process.platform === "darwin" ? 18 : 16) * screen.getPrimaryDisplay().scaleFactor), dark: nativeTheme.shouldUseDarkColorsForSystemIntegratedUI }; }
    private dress(): void { for (const x of this.all.values()) x.win.webContents.send("desk", "look", this.look()); }
    private open(id: string, name: string): void {
        // (one that nobody sees would only be told the time once a minute)
        const win = new BrowserWindow({ width: WIDE, height: 200, ...(this.o.aside ? { x: -9000, y: 0, focusable: false } : {}), show: false, frame: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, title: name, backgroundColor: "#2B2433", webPreferences: { ...this.o.pages.preferences(), backgroundThrottling: false } });
        const x: One = { win, tray: null, name, tip: name, icon: "", high: 200, hid: 0 };
        this.all.set(id, x);
        win.setAlwaysOnTop(true, "pop-up-menu");
        win.on("page-title-updated", (e) => e.preventDefault());
        win.on("blur", () => this.hide(x));
        win.on("close", (e) => { if (!this.over) { e.preventDefault(); this.hide(x); } });
        win.webContents.on("render-process-gone", () => { if (this.all.get(id) !== x) return; x.tray?.destroy(); if (!win.isDestroyed()) win.destroy(); this.all.delete(id); });
        void win.loadURL(`${this.o.pages.origin}/clock.html?id=${id}`);
    }
    private hide(x: One): void { if (x.win.isDestroyed() || !x.win.isVisible()) return; x.hid = Date.now(); x.win.hide(); }
    /** The icon was clicked. (With its page open, that click has just closed it.) */
    click(id: string, at?: Rectangle): void {
        const x = this.all.get(id);
        if (!x) return;
        if (x.win.isVisible() || Date.now() - x.hid < 300) return this.hide(x);
        x.win.webContents.send("desk", "look", this.look());
        this.place(x, at);
        if (this.o.aside) return x.win.showInactive();
        x.win.show();
        x.win.focus();
    }
    private place(x: One, at = x.tray?.getBounds()): void {
        const c = screen.getCursorScreenPoint(), icon = at?.width ? at : { ...c, width: 1, height: 1 }, area = screen.getDisplayMatching(icon).workArea, b = over(area, icon, { width: WIDE, height: Math.min(x.high, HIGH, area.height - 16) });
        x.win.setBounds(this.o.aside ? { ...b, x: -9000, y: 0 } : b);
    }

    has(c: WebContents): boolean { return [...this.all.values()].some((x) => x.win.webContents === c); }
    /** What its page says. */
    said(c: WebContents, what: string, d: { png?: string; tip?: string; high?: number } = {}): void {
        const [id, x] = [...this.all].find(([, o]) => o.win.webContents === c) ?? [];
        if (!id || !x) return;
        if (what === "ready") c.send("desk", "look", this.look());
        else if (what === "shut") this.hide(x);
        else if (what === "high") { x.high = Math.max(40, Math.round(Number(d.high) || 0)); if (x.win.isVisible()) this.place(x); }
        else if (what === "icon") {
            Object.assign(x, { icon: String(d.png), tip: String(d.tip).slice(0, 120) || x.name });
            if (this.o.aside) return;
            const image = nativeImage.createFromBuffer(Buffer.from(x.icon.split(",")[1] ?? "", "base64"), process.platform === "darwin" ? { scaleFactor: screen.getPrimaryDisplay().scaleFactor } : {});
            if (x.tray) x.tray.setImage(image); else x.tray = this.stand(id, x, new Tray(image));
            x.tray.setToolTip(x.tip);
        }
    }
    private stand(id: string, x: One, tray: Tray): Tray {
        tray.on("click", (_, at) => this.click(id, at));
        tray.on("right-click", () => tray.popUpContextMenu(Menu.buildFromTemplate([{ label: x.name, enabled: false }, { type: "separator" }, { label: "Open Agorable", click: () => this.o.front() }, { label: "Turn it off", click: () => this.o.off(id) }])));
        return tray;
    }
    /** For tests: what's there. */
    get icons(): { id: string; tip: string; icon: string; shown: boolean; high: number }[] { return [...this.all].map(([id, x]) => ({ id, tip: x.tip, icon: x.icon, shown: x.win.isVisible(), high: x.win.getBounds().height })); }
}
