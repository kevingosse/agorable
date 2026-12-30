// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Several Agorables on one computer: one for work and one for home, or one to try things in. Each has a folder of its own,
// next to the first one's, and a name and an owl of its own to tell them apart. They know nothing about each other.

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { app, shell } from "electron";
import { slug } from "../core/files.ts";
import { Home } from "../core/home.ts";
import { owl } from "./icon.ts";

export interface Other { home: string; title: string; owl: string }

const WINDOWS = process.platform === "win32";
export const APP_ID = "app.agorable.desktop";
/** How Windows tells the windows of one from those of another. */
export const idOf = (home: string | null): string => (home ? `${APP_ID}.${slug(path.basename(home))}` : APP_ID);

/** Those that are there besides this one. near: the folder that the first one is in. */
export function others(near: string, mine: string): Other[] {
    let all: string[] = [];
    try { all = fs.readdirSync(near).filter((f) => f === "agorable" || f.startsWith("agorable-")).map((f) => path.join(near, f)); } catch { /* none */ }
    return all.filter((dir) => path.resolve(dir) !== path.resolve(mine) && fs.existsSync(path.join(dir, "agorable.json"))).map((dir) => { const s = new Home(dir).settings(); return { home: dir, title: s.title, owl: s.owl }; });
}

/** Makes one, with nobody in it yet, and says where it is. */
export function another(near: string, title: string, coat: string): string {
    const name = title.trim(), dir = path.join(near, `agorable-${slug(name)}`);
    if (!name) throw new Error("It needs a name.");
    if (fs.existsSync(dir)) throw new Error(`There's a folder for that name already: ${dir}`);
    const home = new Home(dir);
    home.saveSettings({ ...home.settings(), title: name, owl: coat });
    return dir;
}

/** The folder of the first one, that's opened when nobody says which. */
export const FIRST = path.join(os.homedir(), "agorable");
/** (That one is the first one however it's opened: it has its window, its place and its name from there) */
export const isFirst = (dir: string): boolean => path.relative(FIRST, path.resolve(dir)) === "";
const start = (dir: string): string[] => [...(app.isPackaged ? [] : [app.getAppPath()]), ...(isFirst(dir) ? [] : [`--home=${dir}`])];
export function openOther(dir: string): void {
    const { AGORABLE_HOME: _, ...env } = process.env;
    spawn(process.execPath, start(dir), { detached: true, stdio: "ignore", env }).unref();
}

const links = (): string => path.join(app.getPath("appData"), "Microsoft/Windows/Start Menu/Programs");
/** Takes away all of those below, on Windows. */
export function noShortcuts(): void {
    const ours = (file: string): boolean => { try { return shell.readShortcutLink(file).target.toLowerCase() === process.execPath.toLowerCase(); } catch { return false; } };
    for (const f of fs.readdirSync(links())) if (/^Agorable .+\.lnk$/.test(f) && ours(path.join(links(), f))) fs.rmSync(path.join(links(), f));
}

/** Where the system looks for programs, so that it can be found again without going through the first one. (On a Mac there's
 *  no such thing as a shortcut with options: there, it's opened from the settings.) */
export function shortcut({ home, title, owl: coat }: Other): void {
    if (WINDOWS) {
        const icon = path.join(home, "owl.ico"), png = owl(256, false, coat).toPNG();
        fs.writeFileSync(icon, Buffer.concat([Buffer.from([0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 1, 0, 32, 0]), (() => { const b = Buffer.alloc(8); b.writeUInt32LE(png.length, 0); b.writeUInt32LE(22, 4); return b; })(), png]));
        shell.writeShortcutLink(path.join(links(), `Agorable ${title.replace(/[<>:"/\\|?*]/g, " ").trim()}.lnk`), { target: process.execPath, args: start(home).map((a) => `"${a}"`).join(" "), icon, iconIndex: 0, appUserModelId: idOf(home), description: `Agorable: ${title}` });
    } else if (process.platform === "linux") {
        const icon = path.join(home, "owl.png"), file = path.join(app.getPath("home"), ".local/share/applications", `${path.basename(home)}.desktop`);
        fs.writeFileSync(icon, owl(256, false, coat).toPNG());
        fs.mkdirSync(path.dirname(file), { recursive: true });
        fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Agorable: ${title.replace(/[\r\n]/g, " ")}\nExec=${[process.execPath, ...start(home)].map((x) => `"${x.replace(/(["\\$`])/g, "\\$1")}"`).join(" ")}\nIcon=${icon}\nCategories=Utility;\n`);
    }
}
