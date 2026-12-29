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
import { folder, until } from "../help.ts";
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
        async close(keep = false) { if (is.exitCode === null) await app.close(); if (!keep) fs.rmSync(home, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }); },
    };
}
