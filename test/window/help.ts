// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The whole app, driven from outside, in a folder of its own, with a stand-in for Claude Code. AGORABLE_APP is the program of
// a packaged one, to try that instead: "release/win-unpacked/Agorable.exe". None of the programs of this computer is ever found.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { _electron } from "playwright-core";
import type { Locator, Page } from "playwright-core";
import { harnesses, saysWhere } from "../../src/core/harnesses.ts";
import { folder, remove, runs, setUp, until } from "../help.ts";
import type { Entry } from "../help.ts";

const ROOT = path.join(import.meta.dirname, "../..");

/** A program that runs the stand-in for one of them with Node: in here process.execPath would be Electron. */
export function pretend(home: string, id = "claude"): string {
    const script = path.join(ROOT, `test/pretend-${id}.mjs`), at = file(home, id);
    fs.writeFileSync(at, process.platform === "win32" ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
    return at;
}

/** Where the programs would be that aren't there: a test can put one there later. */
export const nowhere = (home: string): string => { const dir = path.join(home, "nowhere"); fs.mkdirSync(dir, { recursive: true }); return dir; };
const file = (dir: string, id: string): string => path.join(dir, process.platform === "win32" ? `${id}.cmd` : id);

/** on: which programs there are, Claude Code if that isn't said. providers: what's set up, all of those if that isn't said. null: Agorable
 *  finds that out by itself, as from an older version. */
export async function start(o: { home?: string; on?: string[]; trust?: "known" | "asks"; env?: Record<string, string>; providers?: string[] | null } = {}) {
    const home = o.home ?? folder(), journal = path.join(home, "journal.jsonl"), errors: string[] = [];
    if (o.providers !== null) setUp(home, o.providers ?? [...(o.on ?? ["claude"]), "ollama", "lmstudio"]);
    // (a stand-in that writes down what it's told does that in a home of its own, not in that of whoever runs this. That one's a
    // folder of the tests already: see ../help.ts)
    const env = { ...process.env, AGORABLE_HOME: home, COPILOT_HOME: path.join(home, "copilot"), GROK_HOME: path.join(home, "grok"), ...Object.fromEntries(harnesses.map(({ info: { id } }) => [saysWhere(id), (o.on ?? ["claude"]).includes(id) ? pretend(home, id) : file(nowhere(home), id)])), PRETEND_JOURNAL: journal, PRETEND_TRUST: o.trust ?? "known", AGORABLE_ASIDE: "1", AGORABLE_STAYS: "30000", ...o.env } as Record<string, string>;
    delete env.ELECTRON_RUN_AS_NODE;
    // (as when it's started from the desktop, and not from the terminal that the tests run in)
    for (const k of Object.keys(env)) if (/^(TERM|COLORTERM|TERM_PROGRAM|WT_SESSION|WAVETERM|VSCODE_)/i.test(k)) delete env[k];
    const packaged = process.env.AGORABLE_APP, app = await _electron.launch({ executablePath: packaged ? path.resolve(ROOT, packaged) : createRequire(import.meta.url)("electron") as unknown as string, args: ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", ...(packaged ? [] : ["."])], cwd: ROOT, env });
    const page: Page = await app.firstWindow();
    // (what was started here may only be what starts it)
    const is = app.process(), pid = await app.evaluate(() => process.pid);
    let cries = "";
    is.stderr!.on("data", (d) => {
        cries += d;
        // (it's done by then, and only waits for Playwright to let go of it, which it doesn't always do)
        if (/Waiting for the debugger to disconnect/.test(cries)) setTimeout(() => { if (is.exitCode === null && !is.signalCode && runs(pid)) process.kill(pid); }, 1000);
    });
    let over = false;
    is.on("exit", (code, signal) => { if (!over) console.error(`The app ended by itself: ${signal ?? code}\n${cries.slice(-2000)}`); });
    page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.waitForSelector(".pane .head", { state: "attached" });
    page.setDefaultTimeout(25_000);
    const call = <T = any>(method: string, ...args: unknown[]): Promise<T> => page.evaluate(([m, a]) => (window as any).agorable.call(m, ...a), [method, args] as const) as Promise<T>;
    return {
        call,
        /** Until that's true of all that the window knows. (page.waitForFunction doesn't wait for a promise to be true, only to be there.) */
        async has(what: (all: any) => unknown): Promise<void> {
            for (const end = Date.now() + 15_000; Date.now() < end;) { if (what(await call("snapshot"))) return; await page.waitForTimeout(40); }
            throw new Error(`That never happened: ${what.toString()}`);
        },
        /** The user has seen what that extension wants, and turns it on. */
        async turnOn(id: string): Promise<void> { await call("turnExtension", id, true, (await call("snapshot")).extensions.find((x: { id: string }) => x.id === id)?.wants); },
        /** Until it has nothing left to do, and has got everything. */
        async idle(id: string): Promise<void> {
            for (const end = Date.now() + 15_000; Date.now() < end;) { const { live } = (await call("snapshot")).assistants.find((x: { id: string }) => x.id === id); if (live.status === "idle" && !live.waiting.length) return; await page.waitForTimeout(40); }
            throw new Error(`${id} is never idle`);
        },
        async write(text: string): Promise<void> { await page.fill(".composer textarea", text); await page.press(".composer textarea", "Enter"); },
        app, page, home, errors, is,
        entries: (who?: string): Entry[] => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Entry).filter((e) => !who || e.who === who) : []),
        until,
        /** It's about to end, and that's meant. */
        ends(): void { over = true; },
        /** wrong: something went wrong on purpose. */
        async close(keep = false, wrong = false) {
            over = true;
            if (is.exitCode === null && !is.signalCode) await app.close();
            if (!keep) await remove(home);
            // (that's when it's most likely to happen, and nobody would see it)
            const lost = /The process that holds the terminals ended by itself.*/.exec(cries) ?? (wrong ? null : /Something went wrong in Agorable.*(\r?\n +at .*)*/.exec(cries));
            if (lost) throw new Error(lost[0]);
        },
    };
}

/** Until that's what's shown: its model, how hard that one thinks if that can be chosen, and how much it asks. */
export async function chips(page: Page, model: string, effort: string | null, permissions: string, inside = ".composer"): Promise<void> {
    const want = [model, effort, permissions].filter((x) => x !== null);
    let is: string[] = [];
    for (const end = Date.now() + 25_000; Date.now() < end; await page.waitForTimeout(40)) { is = await page.locator(`${inside} :is(.runs-with, .chip.effort, .chip.permissions)`).allInnerTexts(); if (is.join("|") === want.join("|")) return; }
    assert.deepEqual(is, want);
}
/** What can be picked in the menu that's open. */
export const labels = (page: Page): Promise<string[]> => page.locator(".menu-item .menu-label").allInnerTexts();
/** In the one that a model is picked from: all that's set up, and what the one has that's looked at. */
export const shelves = (page: Page): Promise<string[]> => page.locator('.picker [role="tab"] .menu-label').allInnerTexts();
export const choices = (page: Page): Promise<string[]> => page.locator('.picker [role="option"] .menu-label').allInnerTexts();
/** Another model is picked. from: of that one. */
export async function pick(page: Page, model: string, from = "", inside = ".composer"): Promise<void> {
    await page.click(`${inside} .chip.runs-with`);
    if (from) await page.click(`.picker [role="tab"]:has(.menu-label:text-is("${from}"))`);
    await page.click(`.picker [role="option"]:has(.menu-label:text-is("${model}"))`);
}
/** The user comes back to the window, after something was done elsewhere. */
export const SETTINGS = ".settings";
/** The settings, at one of their tabs; and back to what was there before. */
export async function toSettings(page: Page, tab = "general"): Promise<Locator> { await page.click(".side-foot :is(.side-link, .icon-btn)"); await page.click(`.tab[data-id="${tab}"]`); return page.locator(SETTINGS); }
export const leave = async (page: Page): Promise<void> => { await page.click('.head .btn:text-is("Done")'); await page.waitForSelector(SETTINGS, { state: "detached" }); };
/** One of a few that are shown as pictures. */
export const pictured = (part: string, is: string | number | boolean): string => `[data-part="${part}"] .pic[data-is="${is}"]`;
export const comesBack = (page: Page): Promise<unknown> => page.evaluate(() => window.dispatchEvent(new Event("focus")));

/** For page.evaluate: what of those who move can't be seen, because it's past the edge of what it's drawn on, of something around it, or of the window. */
export const cut = (): string[] => [...document.querySelectorAll<HTMLCanvasElement>(".body canvas")].flatMap((c) => {
    const { width: w, height: h } = c, px = c.getContext("2d")!.getImageData(0, 0, w, h).data, r = c.getBoundingClientRect(), k = r.width / w, xs: number[] = [], ys: number[] = [], out: string[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (px[(y * w + x) * 4 + 3]! > 100) { xs.push(x); ys.push(y); }
    const [x0, x1, y0, y1] = [xs, ys].flatMap((all) => [all.reduce((a, b) => Math.min(a, b), 999), all.reduce((a, b) => Math.max(a, b), -1) + 1]) as [number, number, number, number];
    if (!xs.length) return r.width ? ["there's nothing there"] : [];
    if (!x0 || !y0 || x1 === w || y1 === h) out.push("what it's drawn on");
    for (let p = c.parentElement; p; p = p.parentElement) {
        const b = p === document.documentElement ? { left: 0, top: 0, right: innerWidth, bottom: innerHeight } : p.getBoundingClientRect();
        if ((p === document.documentElement || getComputedStyle(p).overflowX !== "visible") && (r.left + x0 * k < b.left - 1 || r.top + y0 * k < b.top - 1 || r.left + x1 * k > b.right + 1 || r.top + y1 * k > b.bottom + 1)) out.push(`${p.tagName}.${p.className}`);
    }
    return out;
});
