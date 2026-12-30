// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What Agorable's own window has in common with those that extensions have for their pages.

import { screen } from "electron";
import type { BrowserWindow, BrowserWindowConstructorOptions } from "electron";

export const MAC = process.platform === "darwin";
/** How high the head of a window is. */
const BAR = 46;

/** Where a window was, for the next time. */
export interface Was { x?: number; y?: number; width: number; height: number; max?: boolean }
export const now = (w: BrowserWindow): Was => ({ ...w.getNormalBounds(), max: w.isMaximized() });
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
