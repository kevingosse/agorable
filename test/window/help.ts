// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The whole app, driven from outside, in a folder of its own, with a stand-in for Claude Code. AGORABLE_APP is the program of
// a packaged one, to try that instead: "release/win-unpacked/Agorable.exe".

import * as fs from "node:fs";
import { createRequire } from "node:module";
import * as path from "node:path";
import { _electron } from "playwright-core";
import type { Page } from "playwright-core";
import { folder, remove, until } from "../help.ts";
import type { Entry } from "../help.ts";

const ROOT = path.join(import.meta.dirname, "../..");

/** A program that runs the stand-in with Node: in here process.execPath would be Electron. */
function pretend(home: string): string {
    const script = path.join(ROOT, "test/pretend-claude.mjs"), windows = process.platform === "win32", file = path.join(home, windows ? "claude.cmd" : "claude");
    fs.writeFileSync(file, windows ? `@"${process.execPath}" "${script}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${script}" "$@"\n`, { mode: 0o755 });
    return file;
}

export async function start(o: { home?: string; claude?: string; trust?: "known" | "asks"; env?: Record<string, string> } = {}) {
    const home = o.home ?? folder(), journal = path.join(home, "journal.jsonl"), errors: string[] = [];
    const env = { ...process.env, AGORABLE_HOME: home, AGORABLE_CLAUDE: o.claude ?? pretend(home), PRETEND_JOURNAL: journal, PRETEND_TRUST: o.trust ?? "known", AGORABLE_ASIDE: "1", ...o.env } as Record<string, string>;
    delete env.ELECTRON_RUN_AS_NODE;
    const packaged = process.env.AGORABLE_APP, app = await _electron.launch({ executablePath: packaged ? path.resolve(ROOT, packaged) : createRequire(import.meta.url)("electron") as unknown as string, args: ["--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", ...(packaged ? [] : ["."])], cwd: ROOT, env });
    const page: Page = await app.firstWindow();
    const is = app.process();
    let cries = "";
    is.stderr!.on("data", (d) => { cries += d; });
    page.on("pageerror", (e) => errors.push(e.stack ?? e.message));
    page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
    await page.waitForSelector(".pane .head", { state: "attached" });
    page.setDefaultTimeout(12_000);
    const call = <T = any>(method: string, ...args: unknown[]): Promise<T> => page.evaluate(([m, a]) => (window as any).agorable.call(m, ...a), [method, args] as const) as Promise<T>;
    return {
        call,
        /** Until it has nothing left to do, and has got everything. */
        async idle(id: string): Promise<void> {
            for (const end = Date.now() + 15_000; Date.now() < end;) { const { live } = (await call("snapshot")).assistants.find((x: { id: string }) => x.id === id); if (live.status === "idle" && !live.waiting.length) return; await page.waitForTimeout(40); }
            throw new Error(`${id} is never idle`);
        },
        async write(text: string): Promise<void> { await page.fill(".composer textarea", text); await page.press(".composer textarea", "Enter"); },
        app, page, home, errors, is,
        entries: (who?: string): Entry[] => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Entry).filter((e) => !who || e.who === who) : []),
        until,
        async close(keep = false) {
            if (is.exitCode === null) await app.close();
            if (!keep) await remove(home);
            // (that's when it's most likely to happen, and nobody would see it)
            const lost = /The process that holds the terminals ended by itself.*/.exec(cries);
            if (lost) throw new Error(lost[0]);
        },
    };
}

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
