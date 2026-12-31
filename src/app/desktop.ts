// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Out of the window: those who stand on the desktop, each in a small window of its own; and one more, for the line that asks
// something from any program and for the conversation next to somebody.
//
// All of them are see-through, and let the mouse through wherever there's nothing of theirs. A single window over the whole
// screen would be simpler. But it costs hundreds of megabytes on a large one, and it would take every click there if anything
// went wrong with it.

import { BrowserWindow, globalShortcut, powerMonitor, screen } from "electron";
import type { BrowserWindowConstructorOptions, MenuItemConstructorOptions, WebContents } from "electron";
import type { Agora } from "../core/agora.ts";
import { readJson, writeJson } from "../core/files.ts";
import { chatKey } from "../shared/types.ts";
import type { Line, News, Point } from "../shared/types.ts";
import { beside, holds, nearest, onScreen, roomFor } from "./room.ts";
import type { Area } from "./room.ts";

const MAC = process.platform === "darwin", WINDOWS = process.platform === "win32";
/** The window of one of them has room for what it says, over its head and on both sides. And that's where its feet are in there. */
const OWN = { width: 800, height: 620 }, FEET = { x: 400, y: 594 };
const ASK = { width: 680, height: 470 };
/** The small conversation, as long as the user hasn't made it bigger or smaller; and how small and how wide it can be. (What's said in it
 *  doesn't get any wider than that.) */
const TALK = { width: 412, height: 462 }, LEAST = { width: 340, height: 230 }, WIDEST = 780;
/** Around it, there's room for its shadow. */
const SHADOW = { top: 14, rest: 24 };
/** That many can come out by themselves at the same time. With more, it's a crowd, and not news. */
const VISITS = 3;
// Over the other windows, but under the taskbar, the menus and the Dock. (On Windows, being right under the taskbar should also take
// them behind whatever fills the main screen, a film or a presentation: that's where the taskbar goes then.)
const LEVEL = "floating";
const CLEAR = "#00000000";
const isChat = (who: string): boolean => who.startsWith("chat:");
const ease = (k: number): number => k * k * (3 - 2 * k);

/** What the app has to do with it. */
export interface Shell {
    /** Agorable's own window, if there's one. */
    window(): BrowserWindow | null;
    /** Brings that to the front, on a conversation. */
    front(where?: string): void;
    /** Tells its page something, once it's there. */
    tell(what: string, data?: unknown): void;
    /** Where its icon is next to the clock, if that can be seen. */
    icon(): Area | null;
    /** What every page of Agorable is opened with. */
    pages: { origin: string; preferences: BrowserWindowConstructorOptions["webPreferences"] };
    /** Where it's written down how big the user wants the small conversation to be. */
    file: string;
    /** For tests: nothing is seen, no key is taken, and the mouse is wherever a page says. */
    aside: boolean;
}

/** How big the small conversation is, once the user has pulled at it. height: only if that was changed too. Until then it's only as tall as
 *  what's in it. */
interface Big { width: number; height?: number }

/** One of those windows, and the page in it. */
class Soft {
    readonly win: BrowserWindow;
    /** Where there's something to click, in the window. */
    hot: Area[] = [];
    /** It gets what the mouse does, now. */
    takes = false;
    /** A button of the mouse went down in there, and isn't up yet. */
    held = false;
    near = false;
    private ready = false;
    private waits: (() => void)[] = [];
    private asked = new Map<number, () => void>();
    private last = 0;

    /** anywhere: also over a program that fills the screen. */
    constructor(win: BrowserWindow, anywhere: boolean) {
        this.win = win;
        win.setIgnoreMouseEvents(true);
        win.setAlwaysOnTop(true, LEVEL);
        if (MAC) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: anywhere, skipTransformProcessType: true });
        // (a page that hangs, or is gone, lets everything through)
        win.on("unresponsive", () => { this.held = false; this.take(false); });
        win.webContents.on("render-process-gone", () => { if (!win.isDestroyed()) win.destroy(); });
        win.webContents.on("did-fail-load", () => { if (!win.isDestroyed()) win.destroy(); });
    }
    get gone(): boolean { return this.win.isDestroyed(); }
    tell(what: string, data?: unknown): void {
        const go = (): void => { if (!this.gone) this.win.webContents.send("desk", what, data); };
        if (this.ready) go(); else this.waits.push(go);
    }
    /** The same, and waits until that's done: what's drawn can be shown then. */
    async asks(what: string, data?: object, ms = this.ready ? 400 : 4000): Promise<void> {
        const n = ++this.last;
        this.tell(what, { ...data, n });
        await new Promise<void>((done) => { this.asked.set(n, done); setTimeout(done, ms); });
        this.asked.delete(n);
    }
    done(n: number): void { this.asked.get(n)?.(); }
    begins(): void { this.ready = true; for (const go of this.waits.splice(0)) go(); }
    // (from the start: what happens while its page reads how everything is comes after that)
    hears(n: News): void { if (!this.gone) this.win.webContents.send("news", n); }
    take(is: boolean): void { if (this.takes === is || this.gone) return; this.takes = is; this.win.setIgnoreMouseEvents(!is); }
}

/** Somebody who's out, or on the way. */
class Own extends Soft {
    readonly who: string;
    at: Point = { x: 0, y: 0 };
    half: number;
    tall: number;
    /** What it's saying, where that is on the screen, and since when. */
    bubble: Area | null = null;
    since = 0;
    flight: NodeJS.Timeout | null = null;
    leaves = false;
    /** It only came to say something: that. (Null: a question, and its page knows about those) */
    visit = false;
    brings: Line | null = null;
    constructor(who: string, win: BrowserWindow, size: number) { super(win, false); this.who = who; this.half = 14 * size; this.tall = 30 * size; }
}

/** Where its picture is in the window, or somewhere else that it comes from: its feet, and how big each of its pixels is there. */
interface From extends Point { k: number }

export class Desktop {
    private a: Agora;
    private o: Shell;
    private own = new Map<string, Own>();
    private small: Soft | null = null;
    private big: Big | null;
    /** What that one shows; and with whom, when it's a conversation. */
    private mode: "ask" | "talk" | null = null;
    private where: string | null = null;
    private turn = 0;
    private shownAt = 0;
    /** The user is choosing a file, or something in a menu: that isn't going elsewhere. */
    private away = 0;
    private hand: { who: string; grip: Point; at: Point; t: number; over: boolean } | null = null;
    /** Where those who come out come from, and how those who go leave, when that isn't as usual. */
    private from = new Map<string, From>();
    private how = new Map<string, "here" | "puff">();
    private pictures = new Map<string, (at: From | null) => void>();
    /** Where a chat was last put by hand: the next one goes there too. */
    private nest: Point | null = null;
    private mouse: NodeJS.Timeout | null = null;
    private top: NodeJS.Timeout | null = null;
    private began = false;
    /** For tests: where the mouse is, and for how long nobody has touched anything. */
    private pretend: Point = { x: 0, y: 0 };
    idle = 0;
    /** The mouse goes there, in the window of that page. */
    points(page: string, x: number, y: number): void { const b = BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes(page))!.getBounds(); this.pretend = { x: b.x + x, y: b.y + y }; }
    /** Whether the keys that ask are its own. taken: another program has them. */
    keys: "none" | "ours" | "taken" = "none";
    private bound = "";

    constructor(a: Agora, o: Shell) {
        this.a = a;
        this.o = o;
        this.big = readJson<Big>(o.file);
    }

    begin(): void {
        this.follow();
        this.began = true;
        this.bind();
        let soon: NodeJS.Timeout | undefined;
        const moved = (): void => { clearTimeout(soon); soon = setTimeout(() => this.follow(), 300); };
        if (!this.o.aside) for (const e of ["display-added", "display-removed", "display-metrics-changed"] as const) screen.on(e as "display-added", moved);
        // (there by the time it's asked for: what's typed next would go to another program)
        if (this.keys === "ours" && !this.o.aside) setTimeout(() => { if (this.began) this.little(); }, 2500);
    }
    close(): void {
        this.began = false;
        if (this.bound) globalShortcut.unregister(this.bound);
        if (this.mouse) clearTimeout(this.mouse);
        if (this.top) clearInterval(this.top);
        for (const s of this.softs()) { if (s instanceof Own && s.flight) clearInterval(s.flight); s.win.destroy(); }
        this.own.clear();
        this.small = null;
    }

    private softs(): Soft[] { return [...this.own.values(), ...(this.small ? [this.small] : [])].filter((s) => !s.gone); }
    /** Whether it says by itself what was said there. */
    speaksFor(where: string): boolean { return this.own.get(where)?.leaves === false || (this.mode === "talk" && this.where === where); }
    /** Every screen, without what the system keeps for itself. */
    private get areas(): Area[] { return this.o.aside ? [{ x: -9000, y: 0, width: 1500, height: 900 }] : screen.getAllDisplays().map((d) => d.workArea); }
    private cursor(): Point { return this.o.aside ? this.pretend : screen.getCursorScreenPoint(); }
    /** Agorable's window, if it can be seen. */
    private get window(): Area | null { const w = this.o.window(); return w?.isVisible() && !w.isMinimized() ? w.getBounds() : null; }

    // ---------- the keys ----------

    private bind(): void {
        const { askKeys } = this.a.settings;
        if (askKeys === this.bound && this.keys !== "taken") return;
        if (this.bound && !this.o.aside) globalShortcut.unregister(this.bound);
        this.bound = askKeys;
        try { this.keys = !askKeys ? "none" : this.o.aside || globalShortcut.register(askKeys, () => this.ask()) ? "ours" : "taken"; } catch { this.keys = "taken"; }
    }
    /** While others are being chosen, they do nothing. */
    suspend(is: boolean): void { if (!this.o.aside) globalShortcut.setSuspended(is); }

    // ---------- who's out ----------

    hears(n: News): void {
        if (n.type === "out") this.follow();
        if (n.type === "settings") { if (this.began) this.bind(); }
        const who = n.type === "assistant" ? n.assistant.id : n.type === "chat" ? chatKey(n.chat.id) : "where" in n && n.type !== "notify" && n.type !== "open" ? n.where : null;
        // (each of them only wants to know about itself, and not every word as it's written)
        for (const s of this.softs()) if (!(s instanceof Own) || ["settings", "out", "looks"].includes(n.type) || (who === s.who && n.type !== "saying")) s.hears(n);
    }

    /** Whoever is out has a window, and the others don't. */
    private follow(): void {
        const { out } = this.a, lost = Object.keys(out).find((who) => !out[who]);
        // (and that's told here again)
        if (lost) return this.a.takeOut(lost, this.room(lost));
        for (const [who, at] of Object.entries(out)) {
            if (this.hand?.who === who) continue;
            const s = this.own.get(who), to = (o: { half: number; tall: number }): Point => onScreen(this.areas, at!, o);
            if (s) s.visit = !!at!.visit;
            if (!s || s.leaves || s.gone) this.comes(who, to(this.guess), this.began); else if (s.flight) void this.fly(s, to(s), 200); else if (to(s).x !== s.at.x || to(s).y !== s.at.y) void this.fly(s, to(s), 140, 0);
        }
        for (const s of this.own.values()) if (!(s.who in out) && this.hand?.who !== s.who) void this.goes(s);
        this.places();
    }
    private get guess(): { half: number; tall: number } { return { half: 14 * this.a.settings.size, tall: 30 * this.a.settings.size }; }
    /** Where there's room for one more, on the screen where that is. */
    private room(who: string, near?: Point): Point {
        const w = this.window, area = nearest(this.areas, near ?? (w ? { x: w.x + w.width / 2, y: w.y + w.height / 2 } : this.cursor()));
        return roomFor(area, this.guess, Object.entries(this.a.out).flatMap(([x, at]) => (at && x !== who ? [{ ...this.guess, ...at }] : [])), w, isChat(who) ? this.nest : null);
    }

    /** Somebody has something to tell the user: it comes out, says it, and goes back in. False: it has to be told in another way. */
    visit(who: string, line: Line | null): boolean {
        const { out, settings } = this.a;
        if (!this.began || !settings.visits || !who || who.startsWith("room:") || who in out || Object.values(out).filter((at) => at?.visit).length >= VISITS) return false;
        const at = this.room(who, this.cursor());
        this.from.set(who, this.door(at));
        this.a.takeOut(who, at, true);
        const s = this.own.get(who);
        if (s) s.brings = line;
        return !!s;
    }
    /** Where those come from, and go: its icon next to the clock, or what's under their feet when that's on another screen. */
    private door(at: Point): From {
        const i = this.o.icon(), a = nearest(this.areas, at), icon = i?.width ? { x: i.x + i.width / 2, y: i.y + i.height } : null;
        return icon && nearest(this.areas, icon) === a ? { ...icon, k: 1 } : { x: at.x, y: a.y + a.height + 60, k: 1 };
    }

    private make(page: string, { width, height }: { width: number; height: number }, more: BrowserWindowConstructorOptions = {}): BrowserWindow {
        const { origin, preferences } = this.o.pages;
        const w = new BrowserWindow({
            width, height, ...(this.o.aside ? { x: -9000, y: 0, focusable: false } : {}), show: false, frame: false, transparent: true, backgroundColor: CLEAR, hasShadow: false, roundedCorners: false, resizable: false, maximizable: false, fullscreenable: false, skipTaskbar: true, alwaysOnTop: true, title: "Agorable",
            ...(WINDOWS ? { thickFrame: false } : {}), ...(MAC ? { type: "panel", acceptFirstMouse: true, hiddenInMissionControl: true, enableLargerThanScreen: true } : {}), ...more, webPreferences: preferences,
        });
        // (its page goes into a process that's there already, and what's behind the window isn't seen there any more until that's said again)
        w.webContents.on("did-navigate", () => w.setBackgroundColor(CLEAR));
        void w.loadURL(`${origin}/${page}`).catch(() => {});
        w.on("show", () => { if (!this.mouse) this.look(); });
        // Windows can put such a window under others though it's still marked as being on top, and only asking again raises it.
        // (And that's how they follow the taskbar.)
        if (WINDOWS && !this.o.aside) this.top ??= setInterval(() => { if (!this.away) for (const s of this.softs()) if (s.win.isVisible()) s.win.setAlwaysOnTop(true, LEVEL); }, 3000);
        return w;
    }

    /** Somebody comes out, to that point: from its picture in the window when it's new there. */
    private comes(who: string, to: Point, anew: boolean): Own {
        const s = this.appears(who);
        s.at = to;
        s.visit = !!this.a.out[who]?.visit;
        void (async () => {
            const from = this.from.get(who) ?? (anew ? await this.picture(who) : null);
            this.from.delete(who);
            await s.asks("dress");
            if (s.gone || this.own.get(who) !== s || this.hand?.who === who) return;
            // (now that it says how big it is)
            const at = onScreen(this.areas, this.a.out[who] ?? to, s);
            if (from) { this.put(s, from); s.tell("scale", { from: from.k, ms: 460 }); s.win.showInactive(); await this.fly(s, at, 460, 90); if (!s.gone) s.tell("lands"); }
            else { this.put(s, at); if (anew) s.tell("pop"); s.win.showInactive(); }
            this.places();
            s.tell("arrives", s.brings);
        })();
        return s;
    }
    private appears(who: string): Own {
        const was = this.own.get(who);
        if (was && !was.gone) { if (was.flight) clearInterval(was.flight); was.win.destroy(); }
        const s = new Own(who, this.make(`out.html?who=${encodeURIComponent(who)}`, OWN, { focusable: false }), this.a.settings.size);
        this.own.set(who, s);
        s.win.on("closed", () => {
            if (this.own.get(who) !== s) return;
            this.own.delete(who);
            // (nobody closes those: something went wrong with it, and it's still out)
            if (this.began && !s.leaves) setTimeout(() => { if (this.began) this.follow(); }, 1000);
        });
        return s;
    }
    /** It leaves: back to its picture in the window, or in a puff. */
    private async goes(s: Own): Promise<void> {
        if (s.leaves) return;
        s.leaves = true;
        s.take(false);
        if (this.where === s.who) void this.shut();
        const how = this.how.get(s.who), to = how ? null : s.visit ? this.door(s.at) : await this.picture(s.who);
        this.how.delete(s.who);
        if (s.gone) return;
        if (s.win.isVisible()) {
            if (to) { s.tell("scale", { to: to.k, ms: 360 }); await this.fly(s, to, 360, 60); }
            else await s.asks("leave", { how: how ?? "puff" }, 2500);
        }
        if (this.own.get(s.who) === s) this.own.delete(s.who);
        if (!s.gone) s.win.destroy();
    }
    /** Where its picture is in Agorable's window; or its icon, when there's no window. */
    private async picture(who: string): Promise<From | null> {
        const w = this.o.window(), b = this.window;
        if (w && b) {
            const at = await new Promise<From | null>((done) => { this.pictures.get(who)?.(null); this.pictures.set(who, done); w.webContents.send("desk", "picture", who); setTimeout(done, 150, null); });
            this.pictures.delete(who);
            return at;
        }
        const icon = this.o.icon();
        return icon?.width ? { x: icon.x + icon.width / 2, y: icon.y + icon.height, k: 1 } : null;
    }

    // ---------- where they are ----------

    private put(s: Own, at: Point): void {
        s.at = at;
        if (!s.gone) s.win.setBounds({ x: Math.round(at.x - FEET.x), y: Math.round(at.y - FEET.y), ...OWN });
    }
    private fly(s: Own, to: Point, ms: number, up = 0): Promise<void> {
        if (s.flight) clearInterval(s.flight);
        const from = s.at, t0 = performance.now();
        return new Promise((done) => {
            s.flight = setInterval(() => {
                const k = Math.min(1, (performance.now() - t0) / ms), e = ease(k);
                if (!s.gone) this.put(s, { x: from.x + (to.x - from.x) * e, y: from.y + (to.y - from.y) * e - up * 4 * k * (1 - k) });
                if (k < 1 && !s.gone) return;
                clearInterval(s.flight!);
                s.flight = null;
                if (!s.gone) { this.put(s, to); this.places(); }
                done();
            }, 8);
        });
    }
    /** Each of them is told where it is on its screen, and who's around: what it says goes where nobody is hidden by it. (Whoever
     *  spoke first stays where they are, and the others find room.) */
    private places(): void {
        const all = [...this.own.values()].filter((s) => !s.gone && !s.leaves), areas = this.areas;
        for (const s of all) {
            if (s.flight || this.hand?.who === s.who) continue;
            const x = Math.round(s.at.x - FEET.x), y = Math.round(s.at.y - FEET.y), here = (a: Area): Area => ({ ...a, x: a.x - x, y: a.y - y }), others = all.filter((o) => o !== s);
            s.tell("stand", { feet: FEET, area: here(nearest(areas, s.at)), others: others.map((o) => here({ x: o.at.x - o.half, y: o.at.y - o.tall, width: 2 * o.half, height: o.tall })), taken: others.flatMap((o) => (o.bubble && (!s.bubble || o.since < s.since) ? [here(o.bubble)] : [])) });
        }
    }

    // ---------- the mouse ----------

    /** Whether it's on something of theirs. (They can't tell by themselves: the mouse goes through them. Having the system tell them
     *  every time it moves would make it slower for everybody.) */
    private look(): void {
        const at = this.cursor(), seen = this.softs().filter((s) => s.win.isVisible());
        let soon = !!this.hand;
        for (const s of seen) {
            const b = s.win.getBounds(), p = { x: at.x - b.x, y: at.y - b.y }, near = s.hot.some((r) => holds(r, p, 160));
            soon ||= s.hot.some((r) => holds(r, p, 420));
            // (whatever its page thinks: it takes nothing where it has nothing)
            if (!s.held && s.takes && !s.hot.some((r) => holds(r, p, 2))) s.take(false);
            if (near || s.near) s.tell("mouse", near ? { ...p, takes: s.takes } : null);
            s.near = near;
        }
        if (this.hand) this.moves(at);
        // (often when it's near, less when it's far, and not at all when there's nobody to see)
        this.mouse = seen.length ? setTimeout(() => this.look(), soon ? 25 : 70) : null;
    }

    // ---------- in the hand ----------

    /** Its window, whether it's out already or about to be. (One that's leaving goes on with that: another one takes its place) */
    private ready(who: string): Own { const s = this.own.get(who); return s && !s.leaves && !s.gone ? s : this.appears(who); }
    private lift(who: string, from: "window" | "desktop", at: Point): void {
        const s = this.ready(who);
        if (s.flight) { clearInterval(s.flight); s.flight = null; }
        if (this.where === who) void this.shut();
        this.hand = { who, at, t: performance.now(), over: false, grip: from === "desktop" ? { x: at.x - s.at.x, y: at.y - s.at.y } : { x: 0, y: -Math.round(s.tall * 0.55) } };
        s.tell("hand", { up: true, pops: from === "window" });
        this.put(s, { x: at.x - this.hand.grip.x, y: at.y - this.hand.grip.y });
        // (it may have been put down already by the time it's dressed)
        if (!s.win.isVisible()) void s.asks("dress").then(() => { if (!s.gone && !s.leaves && (this.hand?.who === who || who in this.a.out)) s.win.showInactive(); });
    }
    private moves(at: Point): void {
        const h = this.hand, s = h && this.own.get(h.who), t = performance.now();
        if (!h || !s || (at.x === h.at.x && at.y === h.at.y)) return;
        this.put(s, { x: at.x - h.grip.x, y: at.y - h.grip.y });
        s.tell("hand", { up: true, vx: ((at.x - h.at.x) * 1000) / Math.max(4, t - h.t), vy: ((at.y - h.at.y) * 1000) / Math.max(4, t - h.t) });
        // (over the window, that one says what it would mean to drop it there)
        const w = this.window, over = !!w && holds(w, at);
        if (!over && h.over) s.tell("says", "");
        if (over || h.over) this.o.window()?.webContents.send("desk", "over", over ? { who: h.who, x: at.x - w!.x, y: at.y - w!.y } : null);
        Object.assign(h, { at, t, over });
    }
    private drops(at: Point, really: boolean): void {
        if (really) this.moves(at);
        const h = this.hand, s = h && this.own.get(h.who);
        this.hand = null;
        if (!h || !s) return;
        s.held = false;
        s.tell("hand", { up: false });
        s.tell("says", "");
        if (h.over) this.o.window()?.webContents.send("desk", really ? "dropped" : "over", really ? { who: h.who } : null);
        // Back into the window, or back to where it was.
        if (h.over || !really) {
            if (really) this.how.set(h.who, "here");
            if (really && h.who in this.a.out) this.a.callBack(h.who); else this.follow();
            return;
        }
        const to = onScreen(this.areas, s.at, s);
        if (isChat(h.who)) this.nest = to;
        if (this.a.out[h.who]?.x === Math.round(to.x) && this.a.out[h.who]?.y === Math.round(to.y)) this.follow(); else this.a.takeOut(h.who, to);
    }

    // ---------- the line, and the small conversation ----------

    private little(): Soft {
        if (this.small && !this.small.gone) return this.small;
        const s = this.small = new Soft(this.make("small.html", ASK), true);
        // (what comes right after it's shown can be a part of that)
        const left = (): void => { if (!this.away && !this.o.aside && !s.gone && !s.win.isFocused()) void this.shut(); };
        s.win.on("blur", () => { if (Date.now() - this.shownAt > 200) left(); else setTimeout(left, 250); });
        // (closed with the keyboard, as any window can be: it's shut like with Escape, and there for the next time)
        s.win.on("close", (e) => { if (this.began) { e.preventDefault(); void this.shut(); } });
        s.win.on("closed", () => { if (this.small !== s) return; if (this.where) this.own.get(this.where)?.tell("talks", false); this.small = this.mode = this.where = null; });
        return s;
    }
    private async opens(mode: "ask" | "talk", bounds: Area, data: object): Promise<void> {
        const s = this.little(), turn = ++this.turn;
        this.mode = mode;
        this.shownAt = Date.now();
        // (there's nothing in it now, and it already gets what's typed)
        if (s.win.isMinimized()) s.win.restore();
        // (or what was there would be seen for an instant in the new place)
        else if (s.win.isVisible()) await s.asks("clear");
        if (turn !== this.turn || s.gone) return;
        s.win.setBounds({ x: Math.round(bounds.x), y: Math.round(bounds.y), width: bounds.width, height: bounds.height });
        await s.asks(mode, data);
        if (turn !== this.turn || s.gone) return;
        this.shownAt = Date.now();
        if (this.o.aside) return s.win.showInactive();
        s.win.show();
        s.win.focus();
    }
    async shut(): Promise<void> {
        const s = this.small, turn = ++this.turn;
        if (!s || !this.mode) return;
        if (this.where) this.own.get(this.where)?.tell("talks", false);
        this.mode = this.where = null;
        await s.asks("clear");
        if (turn !== this.turn || s.gone) return;
        // (Windows gives the keyboard back to whoever had it before when a window is minimized, but not when it's hidden)
        if (WINDOWS && s.win.isFocused()) s.win.minimize();
        s.win.hide();
    }
    /** The line that asks something. With Agorable in front, that's what its own box is for. */
    ask(): void {
        if (this.mode === "ask") return void this.shut();
        // (with nothing to run on, that's where it says so)
        if (this.o.window()?.isFocused() || !this.a.harnesses.some((h) => h.version !== null)) return this.o.front("new");
        const a = nearest(this.areas, this.cursor());
        if (this.where) this.own.get(this.where)?.tell("talks", false);
        this.where = null;
        void this.opens("ask", { x: a.x + (a.width - ASK.width) / 2, y: a.y + a.height * 0.2, ...ASK }, {});
    }
    /** The small conversation next to somebody who's out. */
    talk(who: string, files: string[] = []): void {
        const s = this.own.get(who);
        if (!s) return this.o.front(who);
        if (this.where === who && !files.length) return void this.shut();
        if (this.where) this.own.get(this.where)?.tell("talks", false);
        this.where = who;
        s.tell("talks", true);
        // Its window reaches as far as the user could pull it, and lets everything through where it isn't. If the window itself changed size
        // with every move of the mouse, what's in it would shake: Windows moves the window at once, and its page is drawn a moment later.
        const at = this.a.out[who] ?? s.at, a = nearest(this.areas, at), { x, y, width, height, grows, free, room } = beside({ x: a.x + 8, y: a.y + 6, width: a.width - 16, height: a.height - 14 }, { ...at, half: s.half + 6, tall: s.tall + 6 }, { ...TALK, ...this.big });
        const left = Math.max(room.x, x + width - WIDEST), right = Math.min(room.x + room.width, x + WIDEST);
        void this.opens("talk", { x: left - SHADOW.rest, y: room.y - SHADOW.top, width: right - left + 2 * SHADOW.rest, height: room.height + SHADOW.top + SHADOW.rest }, { where: who, grows, files, free, size: { left: x - left + SHADOW.rest, width, height, fixed: !!this.big?.height }, least: LEAST, most: { width: WIDEST, height: room.height, left: SHADOW.rest, right: right - left + SHADOW.rest } });
    }
    /** Something was asked in the line, and that's who answers. It comes out from there. */
    private sent(who: string, from: Point): void {
        const b = this.small!.win.getBounds();
        if (who.startsWith("room:")) { void this.shut(); return this.o.front(who); }
        if (!(who in this.a.out)) { this.from.set(who, { x: b.x + from.x, y: b.y + from.y, k: 3 }); this.a.takeOut(who); }
        this.where = null;
        this.talk(who);
    }

    // ---------- home ----------

    /** Done with a chat, or somebody goes home. */
    done(who: string): void { if (isChat(who)) this.how.set(who, "puff"); this.a.callBack(who); }
    private shows(who: string): void { void this.shut(); this.o.front(who); }
    /** For the menu next to the clock. */
    items(): MenuItemConstructorOptions[] {
        const out = Object.keys(this.a.out);
        return out.length ? [{ label: "On the desktop", enabled: false }, ...out.map((who) => ({ label: this.a.name(who).slice(0, 60), click: () => { if (this.where !== who) this.talk(who); } })), { label: "Everybody back", click: () => { for (const who of out) this.done(who); } }] : [];
    }
    /** While a file is chosen, the small conversation stays. */
    async waits<T>(what: () => Promise<T>): Promise<T> { this.away++; try { return await what(); } finally { this.away--; this.shownAt = Date.now(); } }

    // ---------- what the pages say ----------

    said(c: WebContents, what: string, d: Record<string, any> = {}): void {
        const main = this.o.window(), s = this.softs().find((x) => x.win.webContents === c) ?? null, own = s instanceof Own ? s : null;
        const at = (): Point => { if (!this.o.aside) return screen.getCursorScreenPoint(); const b = (s?.win ?? main!).getBounds(); return (this.pretend = { x: b.x + Number(d.x), y: b.y + Number(d.y) }); };
        if (main?.webContents === c) {
            const who = String(d.who);
            switch (what) {
                // Somebody is picked up there: by the time it's at the edge, its window has to be ready.
                case "lift": this.ready(who); return;
                case "carry": return this.lift(who, "window", at());
                case "moved": return this.moves(at());
                case "spot": if (this.hand?.over) this.own.get(this.hand.who)?.tell("says", String(d.says)); return;
                case "drop": return this.drops(at(), true);
                // (it never got out, or the user thought better of it)
                case "cancel": return this.hand ? this.drops(at(), false) : this.follow();
                case "picture": { const b = main.getBounds(); return this.pictures.get(who)?.(d.at ? { x: b.x + Number(d.at.x), y: b.y + Number(d.at.y), k: Number(d.at.k) } : null); }
                default: return;
            }
        }
        if (!s) return;
        switch (what) {
            case "ready": return s.begins();
            case "done": return s.done(Number(d.n));
            case "hot": s.hot = d.areas as Area[]; return;
            case "takes": s.take(!!d.is); return;
            // (while something is selected with the mouse, that can go past what's there)
            case "held": s.held = !!d.is; return;
            case "show": return this.shows(String(d.where));
            case "shut": return void this.shut();
            case "sent": return this.sent(String(d.where), { x: Number(d.x), y: Number(d.y) });
            case "home": return this.done(String(d.where));
            // (it has said what it came for)
            case "leaves": return this.a.callBack(String(d.where));
            case "sized": {
                const who = this.where;
                if (!d.width && !this.big) return;
                this.big = d.width ? { width: Math.round(Number(d.width)), ...(d.height ? { height: Math.round(Number(d.height)) } : {}) } : null;
                try { writeJson(this.o.file, this.big); } catch { /* then it's for as long as Agorable runs */ }
                // (as it was at first: that may be somewhere else)
                if (!this.big && who) { this.where = null; this.talk(who); }
                return;
            }
            case "settings": void this.shut(); this.o.front(); return this.o.tell("settings");
        }
        if (!own) return;
        switch (what) {
            case "size": Object.assign(own, { half: Number(d.half), tall: Number(d.tall) }); return this.places();
            case "carry": s.held = true; return this.lift(own.who, "desktop", at());
            case "moved": return this.moves(at());
            case "drop": return this.drops(at(), true);
            case "cancel": return this.drops(at(), false);
            case "talk": return this.talk(own.who, (d.files as string[] | undefined) ?? []);
            case "says": {
                const b = own.win.getBounds(), was = JSON.stringify(own.bubble);
                if (!own.bubble && d.area) own.since = performance.now();
                own.bubble = d.area ? { ...d.area as Area, x: b.x + d.area.x, y: b.y + d.area.y } : null;
                if (JSON.stringify(own.bubble) !== was) this.places();
                return;
            }
            // What it said went away by itself. The user has seen it, if they were there in the meantime.
            case "unread": if ((this.o.aside ? this.idle : powerMonitor.getSystemIdleTime()) < Number(d.seconds)) this.a.read(own.who); return;
        }
    }
}
