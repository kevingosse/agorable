// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The app itself: one window, and what it's allowed to ask for. Everything that matters is in core/, which knows nothing
// about Electron.

import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pathToFileURL } from "node:url";
import { app, BrowserWindow, dialog, ipcMain, Menu, net, protocol, screen, session, shell, utilityProcess } from "electron";
import type { IpcMainInvokeEvent } from "electron";
import { Agora } from "../core/agora.ts";
import { claude } from "../core/claude.ts";
import { readJson, writeJson } from "../core/files.ts";
import { Terminals } from "../core/terminals.ts";
import type { FromHost, Port } from "../core/terminals.ts";

const ORIGIN = "app://agorable", MAC = process.platform === "darwin", BAR = 46;

// Another folder is another Agorable: it can run next to the first one, and neither knows about the other.
const asked = process.argv.find((a) => a.startsWith("--home="))?.slice(7) || process.env.AGORABLE_HOME;
const home = path.resolve(asked || path.join(os.homedir(), "agorable"));
if (asked) app.setPath("userData", path.join(home, ".window"));

// For tests: the window is there, but out of sight, and it never takes the keyboard from whoever is working.
const ASIDE = process.env.AGORABLE_ASIDE === "1";

let win: BrowserWindow | null = null, agora: Agora | null = null, closed = false;

function port(): Port {
    const child = utilityProcess.fork(path.join(import.meta.dirname, "../host/pty.cjs"), [], { serviceName: "Agorable terminals" });
    return { post: (m) => child.postMessage(m), listen: (fn) => { child.on("message", (m: FromHost) => fn(m)); }, lost: (fn) => { child.on("exit", fn); }, close: () => { child.kill(); } };
}

/** An app that isn't started from a terminal has a short PATH on a Mac, without the user's own programs. Their shell knows. */
function findPath(): Promise<void> {
    if (process.platform === "win32") return Promise.resolve();
    return new Promise((done) => execFile(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "<<%s>>" "$PATH"'], { timeout: 4000 }, (_, out) => { const is = /<<(.+)>>/.exec(out ?? "")?.[1]; if (is) process.env.PATH = is; done(); }));
}

// ---------- the window's files ----------

protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true } }]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function serve(): void {
    const root = path.join(import.meta.dirname, "../ui");
    protocol.handle("app", async (req) => {
        const url = new URL(req.url), file = path.join(root, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
        if (url.host !== "agorable" || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
        const r = await net.fetch(pathToFileURL(file).toString()), headers = new Headers(r.headers);
        headers.set("Content-Security-Policy", CSP);
        return new Response(r.body, { status: r.status, headers });
    });
}

const outside = (url: string): void => { if (/^https?:\/\//i.test(url)) void shell.openExternal(url); };

function show(): void {
    const file = path.join(app.getPath("userData"), "window.json"), was = readJson<{ width: number; height: number; x?: number; y?: number; max?: boolean }>(file);
    // (the screen it was on may be gone)
    const seen = was?.x !== undefined && was.y !== undefined && screen.getAllDisplays().some(({ workArea: a }) => was.x! + was.width > a.x + 80 && was.x! < a.x + a.width - 80 && was.y! >= a.y - 10 && was.y! < a.y + a.height - 80);
    const w = win = new BrowserWindow({
        width: was?.width ?? 1180, height: was?.height ?? 800, ...(ASIDE ? { x: -9000, y: 0, skipTaskbar: true } : seen ? { x: was!.x, y: was!.y } : {}), minWidth: 700, minHeight: 460, show: false, title: "Agorable", backgroundColor: "#211B28",
        titleBarStyle: MAC ? "hiddenInset" : "hidden", ...(MAC ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: { color: "#00000000", symbolColor: "#808080", height: BAR - 2 } }),
        webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false },
    });
    if (was?.max) w.maximize();
    w.once("ready-to-show", () => (ASIDE ? w.showInactive() : w.show()));
    w.on("close", () => { try { writeJson(file, { ...w.getNormalBounds(), max: w.isMaximized() }); } catch { /* it opens where it wants next time */ } });
    w.on("closed", () => { win = null; agora?.watch(null); });
    // Nothing else is ever shown in this window. Links go to the user's browser.
    w.webContents.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
    w.webContents.on("will-navigate", (e) => { e.preventDefault(); });
    w.webContents.on("context-menu", (_, p) => {
        if (p.isEditable) Menu.buildFromTemplate([{ role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" }, { role: "selectAll" }]).popup();
        else if (p.selectionText.trim()) Menu.buildFromTemplate([{ role: "copy" }]).popup();
    });
    if (!app.isPackaged) w.webContents.on("before-input-event", (_, k) => { if (k.type === "keyDown" && k.key === "F12") w.webContents.toggleDevTools(); });
    void w.loadURL(`${ORIGIN}/`);
}

// ---------- what the window may ask for ----------

const DOES = ["set", "change", "letGo", "changeRoom", "closeRoom", "join", "leave", "write", "speak", "callIn", "wake", "rest", "stop", "interrupt", "again", "answer", "size", "input"] as const;
const TELLS = ["snapshot", "look", "hatch", "open", "earlier", "memory"] as const;

function listen(a: Agora): void {
    const mine = (e: IpcMainInvokeEvent): void => { if (!e.senderFrame?.url.startsWith(`${ORIGIN}/`)) throw new Error("Not from the window."); };
    ipcMain.handle("call", async (e, method: string, ...args: unknown[]) => {
        mine(e);
        const does = (DOES as readonly string[]).includes(method);
        if (!does && !(TELLS as readonly string[]).includes(method)) return { error: `The window can't ask for "${method}".` };
        try { const r = await (a as unknown as Record<string, (...x: unknown[]) => unknown>)[method]!(...args); return { value: does ? undefined : r }; } catch (err) { return { error: err instanceof Error ? err.message : String(err) }; }
    });
    ipcMain.handle("watch", (e, id: string | null) => { mine(e); a.watch(id, (data, whole) => win?.webContents.send("terminal", id, data, whole)); });
    ipcMain.handle("pick-folder", async (e) => { mine(e); const r = await dialog.showOpenDialog(win!, { title: "What it works on", properties: ["openDirectory", "createDirectory"] }); return r.canceled ? null : r.filePaths[0] ?? null; });
    ipcMain.handle("open-folder", async (e, which: "home" | "assistant" | "memory", id?: string) => { mine(e); await shell.openPath(which === "home" ? a.home.root : which === "memory" ? a.home.memoryOf(a.get(id!).id) : a.home.folderOf(a.get(id!).id)); });
    ipcMain.handle("frame", (e, dark: boolean) => { mine(e); win?.setBackgroundColor(dark ? "#211B28" : "#FFFFFF"); if (!MAC) win?.setTitleBarOverlay({ color: "#00000000", symbolColor: dark ? "#C0B4CB" : "#5E5369", height: BAR - 2 }); });
    a.on((n) => win?.webContents.send("news", n));
}

// ---------- from beginning to end ----------

if (!app.requestSingleInstanceLock()) app.quit();
else {
    app.on("second-instance", () => { if (!win) return show(); if (win.isMinimized()) win.restore(); win.focus(); });
    // On a Mac an app stays there without a window, and so do the assistants. Elsewhere, closing the window is leaving.
    app.on("window-all-closed", () => { if (!MAC) app.quit(); });
    app.on("activate", () => { if (!win && agora) show(); });
    app.on("before-quit", (e) => {
        if (closed || !agora) return;
        e.preventDefault();
        void agora.close().finally(() => { closed = true; app.quit(); });
    });
    void app.whenReady().then(async () => {
        if (!MAC) Menu.setApplicationMenu(null);
        session.defaultSession.setPermissionRequestHandler((_, what, done) => done(what === "clipboard-sanitized-write"));
        serve();
        await findPath();
        const a = new Agora({ home, harnesses: [claude], terminals: new Terminals(port()), resources: path.join(app.getAppPath(), "resources"), discard: (dir) => shell.trashItem(dir) });
        listen(a);
        await a.start();
        agora = a;
        show();
    }).catch((err: unknown) => { dialog.showErrorBox("Agorable couldn't start", err instanceof Error ? err.message : String(err)); app.exit(1); });
}
