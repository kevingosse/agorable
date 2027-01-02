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
import { app, BrowserWindow, dialog, ipcMain, Menu, nativeImage, net, Notification, powerMonitor, protocol, session, shell, Tray } from "electron";
import type { IpcMainEvent, IpcMainInvokeEvent } from "electron";
import { Agora } from "../core/agora.ts";
import { alone } from "../core/alone.ts";
import type { Picture, Restart } from "../core/agora.ts";
import { readJson, writeJson } from "../core/files.ts";
import { harnesses } from "../core/harnesses.ts";
import { closeKeeper, keeper, started } from "../core/keeper.ts";
import { NODE } from "../core/running.ts";
import { Terminals } from "../core/terminals.ts";
import type { Port } from "../core/terminals.ts";
import { PICTURE } from "../shared/pictures.ts";
import { SPOTS, toRead } from "../shared/types.ts";
import type { ExtensionInfo, Spot } from "../shared/types.ts";
import { Apart } from "./apart.ts";
import { badge, SIZE } from "./badge.ts";
import { beside, inThere, runs } from "./beside.ts";
import type { Beside } from "./beside.ts";
import { Clocks } from "./clock.ts";
import { Desktop } from "./desktop.ts";
import { owl } from "./icon.ts";
import { notices } from "./notices.ts";
import type { Notice } from "./notices.ts";
import { another, FIRST, idOf, isFirst, noShortcuts, openOther, others, shortcut } from "./others.ts";
import { within, writeCommand } from "./reach.ts";
import { appears, bare, MAC, now, quiet, sized, steady, there, tint } from "./windows.ts";
import type { Quiet, Was } from "./windows.ts";
import { written } from "../shared/keys.ts";
import { afterwards } from "../shared/md.ts";
import { WINDOW } from "../shared/window.ts";
import { locked } from "./keys.ts";

const ORIGIN = "app://agorable";

// Another folder is another Agorable: it can run next to the first one, and neither knows about the other.
const named = process.argv.find((a) => a.startsWith("--home="))?.slice(7) || process.env.AGORABLE_HOME, asked = named && !isFirst(named);
const home = path.resolve(asked ? named : FIRST);
// (what's started without a folder of its own starts in the user's, as in a terminal: not in that of Windows, where this one is when
// it has started with the computer, nor in Agorable's own, that couldn't be replaced by a newer one while something is in it)
try { process.chdir(os.homedir()); } catch { /* then it stays where it is */ }
// (an assistant may have started this one from its terminal, or the installer that did. That doesn't make it theirs)
for (const k of ["AGORABLE_URL", "AGORABLE_KEY", "AGORABLE_NODE"]) delete process.env[k];
if (asked) app.setPath("userData", path.join(home, ".window"));
if (process.platform === "win32" && app.isPackaged) app.setAppUserModelId(idOf(asked ? home : null));

/** What comes with the app. (Programs that aren't Agorable read those files too, so they aren't in its archive.) */
const UNPACKED = app.getAppPath().replace(/app\.asar$/, "app.asar.unpacked"), RESOURCES = path.join(UNPACKED, "resources");

// For tests: the window is there, but out of sight, and it never takes the keyboard from whoever is working.
const ASIDE = process.env.AGORABLE_ASIDE === "1";
/** Where the other Agorables are, next to the first one. */
const NEAR = ASIDE ? home : os.homedir();
/** Started with the computer: it stays next to the clock until it's asked for. */
const HIDDEN = process.argv.includes("--hidden");
/** What the windows of the last one were like, when this one takes over from it: those of extensions by their ids, and Agorable's own under
 *  "", unless it was closed. That's for the first time that they're shown. */
let like: Record<string, Quiet | null> | null = null;
/** For how long everybody goes on without Agorable, until the next one is there, in milliseconds. (Shorter in some tests. An AppImage
 *  is only there for as long as Agorable runs: nobody can go on in there) */
const STAYS = process.env.APPIMAGE ? 0 : Number(process.env.AGORABLE_STAYS) || 5 * 60_000;
/** Where what goes on without Agorable has files of its own, if it can't use these (see beside.ts). */
const BESIDE = process.platform === "win32" && app.isPackaged ? path.join(ASIDE ? home : process.env.LOCALAPPDATA ?? path.join(os.homedir(), "AppData", "Local"), "agorable-keeper") : null;

// ---------- what nobody expected ----------

const noted = new Set<string>();
/** It's written down, once, for whoever wants to find out. */
function writeDown(what: string): boolean {
    if (noted.has(what)) return false;
    noted.add(what);
    console.error(what);
    const file = path.join(home, "problems.txt"), text = `${new Date().toISOString()}, Agorable ${app.getVersion()}\n${what}\n\n`;
    try { if (fs.existsSync(file) && fs.statSync(file).size < 500_000) fs.appendFileSync(file, text); else { fs.mkdirSync(home, { recursive: true }); fs.writeFileSync(file, text); } } catch { /* that may be what's wrong */ }
    return true;
}
// (Electron would open a box and wait for somebody to close it, and so would everybody who's awake: their programs ask in here)
process.on("uncaughtException", (err: unknown) => {
    const is = err instanceof Error ? err.stack ?? err.message : String(err), first = writeDown(`Something went wrong in Agorable: ${is}`);
    if (!app.isReady()) { dialog.showErrorBox("Agorable couldn't start", is); return app.exit(1); }
    if (first && !leaving) win?.webContents.send("problem", "Something went wrong. The details are in problems.txt.");
});
process.on("unhandledRejection", (err: unknown) => { writeDown(`Something went wrong in Agorable, and nobody waited for it: ${err instanceof Error ? err.stack ?? err.message : String(err)}`); });

let win: BrowserWindow | null = null, agora: Agora | null = null, desktop: Desktop | null = null, apart: Apart | null = null, clocks: Clocks | null = null, closed = false;
/** What every page of Agorable is opened with. */
const preferences = () => ({ preload: path.join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false, additionalArguments: [`--region=${app.getSystemLocale()}`] });

function goesOn(): Beside {
    const from = { keeper: path.join(import.meta.dirname, "../host/keeper.cjs"), bin: path.join(RESOURCES, "bin"), pty: path.join(UNPACKED, "node_modules", "node-pty") };
    try { return beside(from, BESIDE); } catch (err) { writeDown(`Whoever is awake won't go on when Agorable is updated: ${err instanceof Error ? err.message : String(err)}`); return beside(from, null); }
}
/** The way to the process that holds the terminals, whether it was there before or not. */
const port = ({ node, keeper: script, made, needed }: Beside): Port => keeper({ file: path.join(home, "keeper.json"), made, start: (file) => started(node, [script, file, String(STAYS)], os.homedir()), here: (pid) => needed(pid, path.join(home, "keeper.json")), trouble: writeDown });

/** An app that isn't started from a terminal has a short PATH on a Mac, without the user's own programs. Their shell knows. */
function findPath(): Promise<void> {
    if (process.platform === "win32") return Promise.resolve();
    return new Promise((done) => execFile(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "<<%s>>" "$PATH"'], { timeout: 4000 }, (_, out) => { const is = /<<(.+)>>/.exec(out ?? "")?.[1]; if (is) process.env.PATH = is; done(); }));
}

// ---------- the window's files ----------

// (the small windows on the desktop are pages of Agorable too: one process is enough for all of them)
app.commandLine.appendSwitch("process-per-site");
// (a page may have a name looked up before it's needed, whatever its policy says: and that name may have something in it)
app.commandLine.appendSwitch("blink-settings", "dnsPrefetchingEnabled=false");
protocol.registerSchemesAsPrivileged([{ scheme: "app", privileges: { standard: true, secure: true } }, { scheme: "extension", privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-src extension:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
function serve(): void {
    const root = path.join(import.meta.dirname, "../ui");
    protocol.handle("app", async (req) => {
        const url = new URL(req.url);
        // (a picture that goes with a message, wherever it is on this computer)
        if (url.host === "agorable" && url.pathname === "/picture") {
            const at = url.searchParams.get("path") ?? "";
            return here(at) && PICTURE.test(at) && fs.existsSync(at) ? net.fetch(pathToFileURL(at).toString()) : new Response("Not found", { status: 404 });
        }
        // (how an extension changes the look of the window. From here it can only ever be a style)
        if (url.host === "agorable" && url.pathname === "/extension-style") {
            const x = agora?.extensions.list().find((e) => e.id === url.searchParams.get("id") && e.on && e.style), css = x && inside(agora!.extensions.folder(x.id)!.dir, x.style!);
            return css ? new Response(fs.readFileSync(css), { headers: { "Content-Type": "text/css; charset=utf-8", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store" } }) : new Response("Not found", { status: 404 });
        }
        const file = path.join(root, decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname));
        if (url.host !== "agorable" || !file.startsWith(root + path.sep) || !fs.existsSync(file)) return new Response("Not found", { status: 404 });
        const r = await net.fetch(pathToFileURL(file).toString()), headers = new Headers(r.headers);
        headers.set("Content-Security-Policy", CSP);
        return new Response(r.body, { status: r.status, headers });
    });
}

/** A file in a folder, and really in there. */
function inside(dir: string, name: string): string | null {
    try { const file = fs.realpathSync(path.join(dir, name)); return file.startsWith(fs.realpathSync(dir) + path.sep) && fs.statSync(file).isFile() ? file : null; } catch { return null; }
}
/** Where pages of extensions may go is said by their policy, below. But that says nothing about WebRTC, which goes anywhere by way
 *  of a relay: so everything but the sites that were agreed to is a dead end. Nothing else in Agorable goes out from here. */
let agreed: string | null = null, opened: Promise<void> = Promise.resolve();
function lets(a: Agora): Promise<void> {
    const hosts = [...new Set(a.extensions.list().flatMap((x) => a.extensions.folder(x.id)?.sites ?? []).map((s) => s.replace(/^\w+:\/\//, "")))].sort(), now = hosts.join(";");
    if (now !== agreed) { agreed = now; opened = opens(hosts); }
    return opened;
}
async function opens(hosts: string[]): Promise<void> {
    // (where there's a proxy on the way out, as in many companies, that's the only way to those)
    const usual = hosts.length ? await session.fromPartition("usual").resolveProxy(`https://${hosts[0]!.replaceAll("*", "www")}`) : "DIRECT";
    await session.defaultSession.setProxy(/^DIRECT/i.test(usual) ? { proxyRules: "http://127.0.0.1:1", proxyBypassRules: ["<-loopback>", ...hosts].join(";") } : { mode: "system" });
}
/** The files of extensions. Each has an address of its own, so its pages are apart from the window, and from each other's:
 *  they run in another process, and can't reach anything but what's said here. */
function serveExtensions(): void {
    protocol.handle("extension", async (req) => {
        if (agora) await lets(agora);
        const url = new URL(req.url), is = agora?.extensions.folder(url.host), name = decodeURIComponent(url.pathname).slice(1);
        const file = is && (["agorable.js", "agorable.css"].includes(name) ? path.join(RESOURCES, "extension", name) : inside(is.dir, name));
        if (!file) return new Response("Not found", { status: 404 });
        const r = await net.fetch(pathToFileURL(file).toString()), headers = new Headers(r.headers), sites = is.sites.join(" ");
        headers.set("Content-Security-Policy", `default-src 'none'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline' ${sites}; img-src 'self' data: blob: ${sites}; media-src 'self' data: blob: ${sites}; font-src 'self' data: ${sites}; connect-src 'self' ${sites}; worker-src 'self' blob:; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors ${ORIGIN}`);
        headers.set("Cache-Control", "no-store");
        headers.set("X-DNS-Prefetch-Control", "off");
        return new Response(r.body, { status: r.status, headers });
    });
}
// Whatever window it is, what's in it stays there. Links go to the user's browser.
app.on("web-contents-created", (_, c) => {
    c.on("context-menu", (_e, p) => {
        const can: Electron.MenuItemConstructorOptions[] = p.isEditable ? [{ role: "cut" }, { role: "copy" }, { role: "paste" }, { type: "separator" }, { role: "selectAll" }] : p.selectionText.trim() ? [{ role: "copy" }] : [];
        if (can.length) void desktop?.waits(() => new Promise<void>((done) => { Menu.buildFromTemplate(can).popup({ callback: done }); }));
    });
    c.setWindowOpenHandler(({ url }) => { outside(url); return { action: "deny" }; });
    c.on("will-navigate", (e) => { e.preventDefault(); });
    c.on("will-frame-navigate", (e) => {
        if (e.isMainFrame) return;
        const from = e.frame?.url ?? "", to = new URL(e.url);
        if (to.protocol !== "extension:" || (from.startsWith("extension://") && new URL(from).host !== to.host)) e.preventDefault();
    });
    c.setWebRTCIPHandlingPolicy("disable_non_proxied_udp");
});

/** A picture of an extension, for whoever made it: in a window that nobody sees. */
async function picture(a: Agora, { id, place, dark, width, height, file, data }: Picture): Promise<string> {
    const x = a.extensions.list().find((e) => e.id === id)!, usual: Record<string, [number, number]> = { page: [1180, 760], view: [620, 640], glance: [420, 46], panel: [300, 640], line: [700, 180], card: [304, 400], attach: [340, 420], clock: [320, 420], answer: [700, 640], mascot: [1000, 840], scene: [640, 400] }, size = usual[place], sized = (n: number, or: number, least: number): number => Math.max(least, Math.min(3000, n || or));
    if (x.wrong) throw new Error(x.wrong);
    if (!size) throw new Error(`There's no place called "${place}". There are: ${SPOTS.join(", ")}.`);
    if (place !== "mascot" && place !== "scene") if (place === "answer" ? !file || !inside(a.extensions.folder(id)!.dir, file) : !x[place as Spot]) throw new Error(place === "answer" ? `It has no file "${file ?? ""}".` : `It has no ${place}.`);
    posing.push(id);
    const wide = sized(width, size[0], 120), high = sized(height, size[1], 30);
    const v = new BrowserWindow({ show: false, frame: false, useContentSize: true, width: wide, height: high, webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs"), contextIsolation: true, sandbox: true, nodeIntegration: false, offscreen: true } });
    try {
        await v.loadURL(`${ORIGIN}/picture.html?${new URLSearchParams({ id, place, look: dark ? "dark" : "light", ...(file ? { file } : {}) })}`);
        // (no window is larger than the screen. What doesn't fit is all there and drawn smaller, instead of cut. One that only misses
        // a pixel does because of how the screen is scaled)
        const [w = wide, h = high] = v.getContentSize(), scale = Math.min(w / wide, h / high), view = { width: wide, height: high };
        if (scale < 0.98) { v.webContents.enableDeviceEmulation({ screenPosition: "desktop", screenSize: view, viewPosition: { x: 0, y: 0 }, deviceScaleFactor: 0, viewSize: view, scale }); v.setContentSize(Math.round(wide * scale), Math.round(high * scale)); }
        await v.webContents.executeJavaScript(`window.shows(${JSON.stringify(data ?? null)})`);
        return a.home.keep(`${id}-${place === "mascot" || place === "scene" ? path.basename(file!, ".json") : place}${dark ? "-dark" : ""}.png`, (await v.webContents.capturePage()).toPNG());
    } finally { posing.splice(posing.indexOf(id), 1); v.destroy(); }   // (and nothing more: the same process may run its pages in the window that the user has)
}
// ---------- what runs the pages of extensions ----------

/** Those that are being ended, and what the windows know of each: its version, and whether it's on. */
const ending = new Map<string, Promise<void>>(), known = new Map<string, string>(), posing: string[] = [];
/** (what has died already only throws) */
const framesOf = (id: string): Electron.WebFrameMain[] => BrowserWindow.getAllWindows().flatMap((w) => { try { return w.webContents.mainFrame.framesInSubtree.filter((f) => { try { return f.url.startsWith(`extension://${id}/`); } catch { return false; } }); } catch { return []; } });
/** Ends what runs an extension's pages, once no window shows them any more: that's one process for all of them. It may be in the
 *  middle of something that never ends, and whatever is shown next would be put into the same one: so that waits for this. */
function endPages(id: string): Promise<void> {
    const now = ending.get(id);
    if (now) return now;
    const pids = framesOf(id).filter((f) => f.osProcessId && f.osProcessId !== f.top?.osProcessId).map((f) => f.osProcessId);
    if (!pids.length) return Promise.resolve();
    const soon = async (is: () => boolean): Promise<void> => { for (const end = Date.now() + 1500; !is() && Date.now() < end;) await new Promise((r) => setTimeout(r, 5)); };
    // (only while it's known to be one of ours: its number can be somebody else's right after it has ended)
    const ours = (): number[] => app.getAppMetrics().map((m) => m.pid).filter((pid) => pids.includes(pid));
    const over = (async () => {
        await soon(() => !framesOf(id).length);
        for (const pid of ours()) try { process.kill(pid, "SIGKILL"); } catch { /* it ended meanwhile */ }
        await soon(() => !ours().length);
    })().finally(() => ending.delete(id));
    ending.set(id, over);
    return over;
}
/** What's new in an extension begins anew. (Not while a picture is taken of it: that would be one of nothing) */
function renewed(list: ExtensionInfo[]): void {
    const now = new Map(list.map((x) => [x.id, `${x.version} ${x.on}`]));
    for (const [id, is] of known) if (now.get(id) !== is && !posing.includes(id)) void endPages(id);
    known.clear();
    for (const [id, is] of now) known.set(id, is);
}

/** A full path on this computer: only looking at one that's on another would tell that one who's here. */
const here = (file: unknown): file is string => typeof file === "string" && path.isAbsolute(file) && !/^[\\/]{2}/.test(file);
// Opening a file can run it, and an assistant may have written it, or only its name. So only what's read is opened.
const READS = /\.(png|jpe?g|gif|webp|bmp|avif|svg|pdf|txt|md|log|csv|tsv|json|jsonl|ya?ml|toml|xml|docx|xlsx|pptx|odt|ods|odp|mp3|wav|ogg|flac|mp4|mov|mkv|webm)$/i;
function openPath(file: string): void {
    if (!here(file)) return;
    const at = path.normalize(file);
    if (!fs.existsSync(at)) throw new Error(`${at} isn't there any more.`);
    if (fs.statSync(at).isDirectory() || READS.test(at)) void shell.openPath(at); else shell.showItemInFolder(at);
}

const outside = (url: string): void => { if (/^https?:\/\//i.test(url)) void shell.openExternal(url); };

/** What it's called, also in the taskbar. */
const called = (): string => (agora?.settings.title ? `${agora.settings.title}: Agorable` : "Agorable");
function show(): void {
    const file = path.join(app.getPath("userData"), "window.json"), was = readJson<Was>(file);
    const w = win = new BrowserWindow({
        ...bare(), ...sized(was, 1180, 800), ...(ASIDE ? { x: -9000, y: 0, skipTaskbar: true, focusable: false } : there(was)), minWidth: 700, minHeight: 460, show: false, title: called(), icon: owl(64, false, agora?.settings.owl), webPreferences: preferences(),
    });
    const were = like ?? {};
    like = null;
    appears(w, was, were[""] ?? null, ASIDE);
    w.once("ready-to-show", () => apart?.begin(were));
    w.on("page-title-updated", (e) => e.preventDefault());
    w.on("focus", () => { w.flashFrame(false); for (const n of shown.values()) n.close(); });
    counted = -1;
    if (agora) count(agora);
    // (nothing else says so on Windows, and there are only a few seconds)
    if (process.platform === "win32") w.on("session-end", () => { down = true; void agora?.close(); });
    steady(w);
    w.on("close", (e) => {
        try { writeJson(file, now(w)); } catch { /* it opens where it wants next time */ }
        // (that's leaving, if the user wants it to be. If somebody's at work and they'd rather stay after all, it's still there)
        if (agora && !agora.settings.stays && !leaving) { e.preventDefault(); app.quit(); }
    });
    w.on("closed", () => { if (win !== w) return; win = null; agora?.watch(null); if (agora && !leaving) { if (agora.settings.stays) stillThere(agora); else app.quit(); } });
    if (!app.isPackaged) w.webContents.on("before-input-event", (_, k) => { if (k.type === "keyDown" && k.key === "F12") w.webContents.toggleDevTools(); });
    void w.loadURL(`${ORIGIN}/`);
}

/** Brings the window to the front, on a conversation if there's one to show, and with something in its box. */
function front(where?: string, draft?: { text: string; files: string[]; by: string | null }): void {
    if (!win || win.isDestroyed()) show(); else { if (win.isMinimized()) win.restore(); ASIDE ? win.showInactive() : win.show(); if (!ASIDE) win.focus(); }
    const w = win!, go = (): void => { if (where || draft) w.webContents.send("go", where ?? null, draft); };
    if (w.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go();
}

// ---------- next to the clock ----------

let tray: Tray | null = null, leaving = false;
function besideClock(a: Agora): void {
    tray = ASIDE ? unseen() : new Tray(owl(32, false, a.settings.owl));
    tray.on("click", () => front());
    dressTray(a);
}
/** For tests: one that isn't shown, and that's as strict as a real one. */
function unseen(): Tray {
    let gone = false;
    const there = (): void => { if (gone) throw new Error("Tray is destroyed"); };
    return Object.assign((globalThis as unknown as { tray: object }).tray = { menu: [] as string[] }, { on: there, setImage: there, setToolTip: there, getBounds: () => null, setContextMenu(this: { menu: string[] }, m: Menu) { there(); this.menu = m.items.map((i) => i.label); }, destroy() { gone = true; } }) as unknown as Tray;
}
let trayWas = "";
function dressTray(a: Agora): void {
    if (!tray) return;
    const s = a.people().filter((p) => p.live.status !== "asleep"), asks = a.chats.list().filter((c) => c.live.ask), unread = !!toRead(Object.entries(a.unread())) || !!asks.length || s.some((p) => p.live.ask), looks = a.extensions.list().filter((x) => x.on && x.style), away = desktop?.items() ?? [], now = JSON.stringify([away.map((x) => x.label), desktop?.keys, a.settings.askKeys, s.map((p) => [p.id, p.name, p.live.line]), asks.map((c) => [c.id, c.title]), unread, looks.map((x) => x.name), a.settings.title, a.settings.owl]);
    if (now === trayWas) return;
    trayWas = now;
    tray.setImage(owl(32, unread, a.settings.owl));
    tray.setToolTip(`${a.settings.title || "Agorable"}: ${s.length ? `${s.length} awake` : "everybody's asleep"}`);
    const menu = Menu.buildFromTemplate([
        { label: `Open ${a.settings.title || "Agorable"}`, click: () => front() }, { type: "separator" },
        // (one that makes the window unreadable has to be turned off from somewhere else)
        ...looks.map((x) => ({ label: `Turn off ${x.name}`, click: () => a.turnExtension(x.id, false) })), ...(looks.length ? [{ type: "separator" as const }] : []),
        { label: "New chat", click: () => front("new") }, ...(desktop?.keys === "ours" ? [{ label: `Quick question (${written(a.settings.askKeys, MAC)})`, click: () => desktop?.ask() }] : []), ...asks.map((c) => ({ label: `“${c.title}” needs your OK`, click: () => front(`chat:${c.id}`) })), { type: "separator" },
        ...s.slice(0, 20).map((p) => ({ label: `${p.name}: ${afterwards(p.live.line)}`.slice(0, 70), click: () => front(p.id) })), ...(s.length ? [{ type: "separator" as const }] : []),
        ...away, ...(away.length ? [{ type: "separator" as const }] : []),
        { label: "Restart", click: () => { if (sure("Restart", a.cut())) void makesWay(); } }, { label: "Quit", click: () => app.quit() },
    ]);
    // (it may have been told to quit while that was made)
    tray?.setContextMenu(menu);
}
/** The first time, it isn't obvious that closing the window left everybody at work. */
function stillThere(a: Agora): void {
    const file = path.join(app.getPath("userData"), "told.json");
    if (ASIDE || MAC || !a.settings.stays || fs.existsSync(file)) return;
    try { writeJson(file, { stays: true }); } catch { /* it's said again next time */ }
    new Notification({ title: "Agorable is still running", body: "It's next to the clock." }).show();
}

/** What starts with the computer is this program, with this folder. (Under the name that Windows knows it by: whether it does is only
 *  looked up under that one.) */
const startup = (dir = home) => ({ path: process.execPath, args: [...(app.isPackaged ? [] : [app.getAppPath()]), "--hidden", ...(isFirst(dir) ? [] : [`--home=${dir}`])], name: idOf(isFirst(dir) ? null : dir) });
function starts(on?: boolean): boolean {
    if (process.platform === "linux") {
        const file = path.join(app.getPath("appData"), "autostart", asked ? `agorable-${path.basename(home)}.desktop` : "agorable.desktop"), { path: exe, args } = startup();
        if (on) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, `[Desktop Entry]\nType=Application\nName=Agorable\nExec=${[exe, ...args].map((x) => `"${x.replace(/(["\\$`])/g, "\\$1")}"`).join(" ")}\n`); } else if (on === false) fs.rmSync(file, { force: true });
        return fs.existsSync(file);
    }
    if (on !== undefined && !ASIDE) app.setLoginItemSettings({ openAtLogin: on, ...(MAC ? {} : startup()) });
    return app.getLoginItemSettings(MAC ? undefined : startup()).openAtLogin;
}

/** It's taken off this computer (installer.nsh), and so is what it has put elsewhere than in its own folders: that it starts with the
 *  computer, its command, the way to other Agorables. What's in them stays, it's the user's. */
async function takenAway(): Promise<void> {
    const all = [FIRST, ...others(os.homedir(), FIRST).map((o) => o.home)];
    for (const dir of all) app.setLoginItemSettings({ openAtLogin: false, ...startup(dir) });
    noShortcuts();
    await within(all.map((dir) => path.join(dir, "bin")).join(";"), false);
    if (!BESIDE) return;
    // (the installer has ended Agorable, and whoever was awake would still go on for a while)
    await Promise.all(inThere(BESIDE).map((file) => closeKeeper(file)));
    fs.rmSync(BESIDE, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

/** A newer version is about to replace these files (installer.nsh): each Agorable that's open makes way for the next one, and whoever is
 *  awake in there goes on. Nobody else would open the others again after that. seen: the user looks on, and it isn't an assistant or a
 *  script that does it meanwhile. */
async function makeWay(seen: boolean): Promise<void> {
    if (!BESIDE) return;
    const homes = [...new Set([FIRST, ...others(os.homedir(), FIRST).map((o) => o.home), ...inThere(BESIDE).map((file) => path.dirname(file))])], went: string[] = [];
    await Promise.all(homes.map(async (dir) => {
        const door = readJson<{ url: string; key: string }>(path.join(dir, "door.json"));
        if (!door) return;
        try {
            const r = await fetch(`${door.url}/do/restart`, { method: "POST", headers: { Authorization: `Bearer ${door.key}`, "Content-Type": "application/json" }, body: JSON.stringify({ away: true, seen }), signal: AbortSignal.timeout(5000) }), { data } = await r.json() as { data: { pid: number } };
            went.push(dir);
            for (const end = Date.now() + 20_000; runs(data.pid) && Date.now() < end;) await new Promise((r) => setTimeout(r, 100));
        } catch { /* it isn't open */ }
    }));
    const file = path.join(BESIDE, "again.json");
    writeJson(file, [...new Set([...readJson<string[]>(file) ?? [], ...went])]);
}
function openAgain(): void {
    if (!BESIDE) return;
    const file = path.join(BESIDE, "again.json"), all = readJson<string[]>(file) ?? [];
    fs.rmSync(file, { force: true });
    for (const dir of all) if (path.relative(dir, home) !== "") openOther(dir);
}

// ---------- what the user is told ----------

const shown = new Map<string, Notification>();
/** For tests: what would have been shown. */
const said: Notice[] = [];
if (ASIDE) (globalThis as unknown as { said: Notice[] }).said = said;

function tell(a: Agora, n: Notice, anyway = false): void {
    // (whoever is out on the desktop says it there)
    if ((win?.isFocused() || desktop?.speaksFor(n.where)) && !anyway) return;
    if (n.mine && !anyway && desktop?.visit(n.where, n.line ?? null)) { if (a.settings.sound && !ASIDE) shell.beep(); return; }
    if (ASIDE) { said.push(n); return; }
    if (n.mine) win?.flashFrame(true);
    // (one for each conversation: the last thing said there takes the place of the one before)
    shown.get(n.where)?.close();
    const is = new Notification({ title: n.title, body: n.body, silent: !a.settings.sound });
    shown.set(n.where, is);
    is.on("click", () => front(n.where || undefined));
    is.on("close", () => { if (shown.get(n.where) === is) shown.delete(n.where); });
    is.show();
}

let counted = -1;
function count(a: Agora): void {
    const n = toRead(Object.entries(a.unread()));
    if (n === counted) return;
    counted = n;
    if (process.platform === "win32") win?.setOverlayIcon(n ? nativeImage.createFromBitmap(badge(n), { width: SIZE, height: SIZE }) : null, n ? `${n} not read` : "");
    else app.setBadgeCount(n);
}

// ---------- what the window may ask for ----------

function listen(a: Agora): void {
    const mine = (e: IpcMainInvokeEvent | IpcMainEvent): void => { if (!e.senderFrame?.url.startsWith(`${ORIGIN}/`)) throw new Error("Not from the window."); };
    ipcMain.on("call", (e, n: number, method: string, args: unknown[]) => {
        mine(e);
        const way = Object.hasOwn(WINDOW, method) ? WINDOW[method] : null, answer = (r: { value?: unknown; error?: string }): void => { if (!e.sender.isDestroyed()) e.sender.send("answer", n, r); };
        if (!way) return answer({ error: `The window can't ask for "${method}".` });
        void (async () => (a as unknown as Record<string, (...x: unknown[]) => unknown>)[method]!(...args))()
            .then((r) => answer({ value: way.tells ? r : undefined })).catch((err: unknown) => answer({ error: err instanceof Error ? err.message : String(err) }));
    });
    ipcMain.handle("watch", (e, id: string, on: boolean) => { mine(e); a.watch(id, on ? (data, whole) => win?.webContents.send("terminal", id, data, whole) : null); });
    ipcMain.handle("pick-folder", async (e, what?: string) => { mine(e); const r = await dialog.showOpenDialog(win!, what ? { title: what === "notes" ? "The folder with the notes" : "The folder with its settings", properties: ["openDirectory", "showHiddenFiles"] } : { title: "What it works on", properties: ["openDirectory", "createDirectory"] }); return r.canceled ? null : r.filePaths[0] ?? null; });
    ipcMain.handle("pick-files", async (e) => { mine(e); const r = await desktop!.waits(() => dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender)!, { title: "To send", properties: ["openFile", "multiSelections"] })); return r.canceled ? [] : r.filePaths; });
    ipcMain.handle("open-path", (e, file: string) => { mine(e); try { openPath(file); } catch (err) { e.sender.send("problem", err instanceof Error ? err.message : String(err)); } });
    ipcMain.on("desk", (e, what: string, data?: Record<string, unknown>) => { mine(e); if (clocks?.has(e.sender)) clocks.said(e.sender, what, data); else desktop?.said(e.sender, what, data ?? undefined); });
    ipcMain.handle("keys", (e, suspend?: boolean) => { mine(e); if (suspend !== undefined) desktop?.suspend(suspend); return desktop?.keys ?? "none"; });
    ipcMain.handle("open-folder", async (e, which: "home" | "assistant" | "memory" | "extension" | "settings", id?: string) => { mine(e); await shell.openPath(which === "home" ? a.home.root : which === "settings" ? a.settingsOf(id!) : which === "extension" ? a.extensions.folder(id!)?.dir ?? a.extensions.dir : which === "memory" ? a.home.memoryOf(a.get(id!).id) : a.home.folderOf(a.get(id!).id)); });
    ipcMain.handle("within", (e, on?: boolean) => { mine(e); return ASIDE ? false : within(path.join(a.home.root, "bin"), on); });
    ipcMain.handle("end-pages", (e, id: string) => { mine(e); if (!ending.has(id)) for (const w of BrowserWindow.getAllWindows()) if (w.webContents !== e.sender) w.webContents.send("ended", id); void endPages(id); });
    ipcMain.handle("may-begin", (e, id: string) => { mine(e); return ending.get(id); });
    ipcMain.handle("others", (e) => { mine(e); return others(NEAR, home); });
    ipcMain.handle("another", (e, title: string, coat: string) => {
        mine(e);
        try {
            const dir = another(NEAR, String(title), String(coat));
            if (app.isPackaged && !ASIDE) shortcut({ home: dir, title: String(title).trim(), owl: String(coat) });
            if (!ASIDE) openOther(dir);
            return null;
        } catch (err) { return err instanceof Error ? err.message : String(err); }
    });
    ipcMain.handle("open-other", (e, dir: string) => { mine(e); if (others(NEAR, home).some((o) => o.home === dir)) openOther(dir); });
    ipcMain.handle("starts", (e, on?: boolean) => { mine(e); return starts(on); });
    ipcMain.handle("frame", (e, dark: boolean) => { mine(e); const w = BrowserWindow.fromWebContents(e.sender); if (w && (w === win || apart?.has(w))) tint(w, dark); });
    ipcMain.handle("front", (e, { page, where, text, by = null }: { page?: string; where?: string; text?: string; by?: string | null }) => { mine(e); if (page) apart?.front(page); else front(where, text ? { text, files: [], by } : undefined); });
    const worth = notices(() => ({ settings: a.settings, assistant: (id) => a.has(id) ? { ...a.get(id), live: a.live(id) } : null, room: (id) => a.snapshotRoom(id), chat: (id) => (a.chats.has(id) ? a.chats.get(id) : null), busy: (who) => ["thinking", "working", "asking"].includes(a.live(who).status) }));
    a.on((n) => {
        if (n.type === "extensions") renewed(n.extensions);
        win?.webContents.send("news", n);
        desktop?.hears(n);
        apart?.hears(n);
        clocks?.hears(n);
        for (const notice of worth(n)) tell(a, notice);
        // (another program asked for those: the window may be right there)
        if (n.type === "notify" && a.settings.tell !== "nothing") tell(a, { where: n.where ?? "", title: n.title, body: n.body, mine: true }, true);
        if (n.type === "open") front(n.where ?? undefined, { text: n.text, files: n.files, by: n.by });
        if (["line", "read", "cleared", "assistant-gone", "room-gone", "chat-gone"].includes(n.type)) count(a);
        if (n.type === "settings" && win) { win.setTitle(called()); if (!MAC) win.setIcon(owl(64, false, a.settings.owl)); }
        if (n.type !== "line" && n.type !== "saying") dressTray(a);
    });
}

// ---------- from beginning to end ----------

/** That stops those, and they're named first. */
function sure(what: "Quit" | "Restart", names: string[]): boolean {
    if (!names.length || down) return true;
    if (ASIDE) return (globalThis as unknown as { mayLeave?: (names: string[]) => boolean }).mayLeave?.(names) ?? true;
    const who = names.length < 2 ? names[0]! : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`, o = {
        type: "question" as const, title: `${what} Agorable?`, message: `${who.charAt(0).toUpperCase()}${who.slice(1)} ${names.length > 1 ? "are" : "is"} still working.`,
        buttons: [what, "Cancel"], defaultId: 1, cancelId: 1, noLink: true,
    };
    return (win ? dialog.showMessageBoxSync(win, o) : dialog.showMessageBoxSync(o)) === 0;
}
/** From here on there's nothing to see any more, and it ends. (Those who are awake get a moment for that, and they're still heard of) */
function ends(over: Promise<void>, then = (): void => {}): void {
    leaving = true;
    win?.hide();
    tray?.destroy();
    tray = null;
    desktop?.close();
    apart?.close();
    clocks?.close();
    void over.catch((err: unknown) => writeDown(`Something went wrong while Agorable ended: ${err instanceof Error ? err.stack ?? err.message : String(err)}`)).finally(() => { then(); closed = true; app.quit(); });
}
/** The next one takes over, and whoever is awake goes on meanwhile. It looks the same as this one does, and it's started from here. */
async function makesWay({ by = null, away = false, seen = false }: Restart = {}): Promise<void> {
    const was = { ...await quiet({ ...(win ? { "": win } : {}), ...apart?.windows }), ...(seen ? { "": null } : {}) };
    if (!agora || leaving) return;
    ends(STAYS ? agora.handOver(by, was) : agora.close(), () => { if (!away) app.relaunch({ ...(process.env.APPIMAGE ? { execPath: process.env.APPIMAGE } : {}), args: [...(app.isPackaged ? [] : [app.getAppPath()]), ...(asked ? [`--home=${home}`] : []), ...("" in was ? [] : ["--hidden"])] }); });
}
/** The computer is shutting down: no time for questions. */
let down = false;

if (process.argv.includes("--taken-away")) void app.whenReady().then(takenAway).catch(() => {}).finally(() => app.exit());
else if (process.argv.includes("--make-way")) void makeWay(!process.argv.includes("--quietly")).catch(() => {}).finally(() => app.exit());
else if (!app.requestSingleInstanceLock()) app.quit();
else {
    app.on("second-instance", () => { front(); });
    // Closing the window isn't leaving, unless the user wants it to be (see show): the assistants stay at work.
    app.on("window-all-closed", () => { if (!agora) app.quit(); });
    app.on("activate", () => { if (!win && agora) show(); });
    app.on("before-quit", (e) => {
        if (closed || !agora) return;
        e.preventDefault();
        // (that stops everybody)
        if (!leaving && sure("Quit", agora.busy())) ends(agora.close());
    });
    void app.whenReady().then(async () => {
        // (another one may be in the same folder, started some other way: then that one is what the user wants to see)
        if (!await alone(home, () => front())) return app.exit();
        if (!MAC) Menu.setApplicationMenu(null);
        session.defaultSession.setPermissionRequestHandler((_, what, done, { requestingUrl }) => done(what === "clipboard-sanitized-write" && requestingUrl.startsWith(`${ORIGIN}/`)));
        serve();
        serveExtensions();
        await findPath();
        const its = goesOn();
        NODE.file = its.node;
        const a: Agora = new Agora({ home, harnesses, terminals: new Terminals(() => port(its)), resources: RESOURCES, bin: its.bin, restart: makesWay, system: { starts, command: (on) => (ASIDE ? false : within(path.join(home, "bin"), on)) }, keys: locked(path.join(home, "keys.json")), opens: outside, ...(ASIDE ? {} : { discard: (dir: string) => shell.trashItem(dir) }), picture: (o) => picture(a, o) });
        listen(a);
        desktop = new Desktop(a, { window: () => win, front, tell: (what, data) => { const w = win, go = (): void => w?.webContents.send("desk", what, data); if (w?.webContents.isLoading()) w.webContents.once("did-finish-load", go); else go(); }, icon: () => tray?.getBounds() ?? null, pages: { origin: ORIGIN, preferences: preferences() }, file: path.join(app.getPath("userData"), "small.json"), aside: ASIDE });
        apart = new Apart({ pages: { origin: ORIGIN, preferences }, file: path.join(app.getPath("userData"), "apart.json"), window: () => win, icon: () => owl(64, false, a.settings.owl), back: (id) => { if (!down) a.apartExtension(id, false); }, aside: ASIDE });
        clocks = new Clocks({ pages: { origin: ORIGIN, preferences }, front: () => front(), off: (id) => a.turnExtension(id, false), aside: ASIDE });
        await a.start();
        renewed(a.extensions.list());
        for (const x of [apart, clocks]) x.follow(a.extensions.list());
        agora = a;
        if (ASIDE) Object.assign(globalThis, { picture: (o: Picture) => picture(a, o), desktop, clocks });
        try { writeCommand(a.home.root, process.execPath, path.join(RESOURCES, "bin")); } catch (err) { console.error(err); }
        besideClock(a);
        powerMonitor.on("shutdown", () => { down = true; });
        like = a.like as typeof like;
        if (!HIDDEN && (!like || "" in like)) show(); else if (like && Object.keys(like).length) apart.begin(like);
        desktop.begin();
        dressTray(a);
        openAgain();
    }).catch((err: unknown) => { dialog.showErrorBox("Agorable couldn't start", err instanceof Error ? err.message : String(err)); app.exit(1); });
}
