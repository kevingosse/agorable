// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What Agorable's own window has in common with those that extensions have for their pages.

import { desktopCapturer, screen } from "electron";
import type { BrowserWindow, BrowserWindowConstructorOptions } from "electron";

export const MAC = process.platform === "darwin";
/** How high the head of a window is. */
const BAR = 46;

/** Where a window was, for the next time. */
export interface Was { x?: number; y?: number; width: number; height: number; max?: boolean }
export const now = (w: BrowserWindow): Was => ({ ...w.getNormalBounds(), max: w.isMaximized() || w.isMinimized() && big.has(w) });
/** Those that are as big as the screen, also while they're only in the taskbar. */
const big = new WeakSet<BrowserWindow>();
/** As big as it was, or as what it's on lets it be: it may have been on a bigger screen. */
export function sized(was: Was | null | undefined, width: number, height: number, or = screen.getPrimaryDisplay().workArea): { width: number; height: number } {
    const at = there(was), a = at && was ? screen.getDisplayMatching({ ...at, width: was.width, height: was.height }).workArea : or;
    return { width: Math.min(was?.width ?? width, a.width), height: Math.min(was?.height ?? height, a.height) };
}
/** There again: unless the screen it was on is gone. */
export function there(was: Was | null | undefined): { x: number; y: number } | null {
    if (was?.x === undefined || was.y === undefined) return null;
    const { x, y, width } = was;
    return screen.getAllDisplays().some(({ workArea: a }) => x + width > a.x + 80 && x < a.x + a.width - 80 && y >= a.y - 10 && y < a.y + a.height - 80) ? { x, y } : null;
}

/** What a window was like when Agorable made way for the next one while the user was at something else: it isn't to come back in front of
 *  that. small: it was only in the taskbar. over: what it was in front of, the nearest first. */
export interface Quiet { small: boolean; over: string[] }
/** That of each, by its name. Null: that one was in use. (Only on Windows does anybody say which window is in front of which: a Mac would
 *  ask the user whether it may) */
export async function quiet(all: Record<string, BrowserWindow>): Promise<Record<string, Quiet | null>> {
    const handle = (id: string): string | undefined => id.split(":")[1], were = Object.entries(all).map(([name, w]) => ({ name, id: handle(w.getMediaSourceId()), small: w.isMinimized(), used: w.isFocused() }));
    const list = process.platform !== "win32" ? [] : await Promise.race([desktopCapturer.getSources({ types: ["window"], thumbnailSize: { width: 0, height: 0 } }).then((l) => l.map((s) => s.id)), new Promise<string[]>((r) => setTimeout(() => r([]), 3000))]).catch(() => []);
    return Object.fromEntries(were.map(({ name, id, small, used }) => { const i = list.findIndex((x) => handle(x) === id); return [name, used ? null : { small, over: i < 0 ? [] : list.slice(i + 1) }]; }));
}
/** Shows one for the first time, once there's something in it to see. aside: for tests, out of sight. */
export function appears(w: BrowserWindow, was: Was | null | undefined, how: Quiet | null, aside: boolean): void {
    w.on("maximize", () => big.add(w)).on("unmaximize", () => big.delete(w));
    // (one that isn't to be in front of everything would be, for as long as there's nothing in it)
    if (was?.max && !how) w.maximize();
    w.once("ready-to-show", () => {
        if (was?.max && how) w.maximize();
        if (how?.small) return w.minimize();
        if (how || aside) w.showInactive(); else w.show();
        for (const id of how?.over ?? []) try { return w.moveAbove(id); } catch { /* that one is gone */ }
    });
}

/** Its page draws all of it, also the head: the system only puts its buttons there. */
export const bare = (): BrowserWindowConstructorOptions => ({ titleBarStyle: MAC ? "hiddenInset" : "hidden", ...(MAC ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: { color: "#00000000", symbolColor: "#808080", height: BAR - 2 } }), backgroundColor: "#211B28" });
/** Light or dark, as the page is. */
export function tint(w: BrowserWindow, dark: boolean): void {
    w.setBackgroundColor(dark ? "#211B28" : "#FFFFFF");
    if (!MAC) w.setTitleBarOverlay({ color: "#00000000", symbolColor: dark ? "#C0B4CB" : "#5E5369", height: BAR - 2 });
}
/** A page that has crashed is loaded again, but not over and over. */
export function steady(w: BrowserWindow): void {
    let fell = 0;
    w.webContents.on("render-process-gone", (_, { reason }) => { if (reason === "clean-exit" || Date.now() - fell < 5000) return; fell = Date.now(); setTimeout(() => { if (!w.isDestroyed()) w.webContents.reload(); }, 200); });
}
