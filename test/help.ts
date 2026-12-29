// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the tests share: Agorable without its window, in a folder of its own, with a stand-in for Claude Code.

import { fork } from "node:child_process";
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Agora } from "../src/core/agora.ts";
import { claude } from "../src/core/claude.ts";
import { Terminals } from "../src/core/terminals.ts";
import type { FromHost, Port } from "../src/core/terminals.ts";
import type { Harness } from "../src/core/harness.ts";
import type { News } from "../src/shared/types.ts";

const ROOT = path.join(import.meta.dirname, "..");

export function port(): Port {
    const child = fork(path.join(ROOT, "src/host/pty.ts"), { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    return { post: (m) => { if (child.connected) child.send(m, () => { /* it may have ended just before */ }); }, listen: (fn) => { child.on("message", (m) => fn(m as FromHost)); }, lost: (fn) => { child.on("exit", fn); }, close: () => { child.kill(); } };
}

export const folder = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "agorable-test-"));
/** Windows keeps a folder for a moment after the last program that was in there has ended. */
export async function remove(dir: string): Promise<void> {
    for (const end = Date.now() + 8000; ;) {
        try { return fs.rmSync(dir, { recursive: true, force: true }); } catch (e) { if (Date.now() > end) throw e; }
        await new Promise((r) => setTimeout(r, 100));
    }
}

/** The examples of the guide, as an assistant would copy them. */
export function fromGuide(home: string, id: string): void {
    const guide = fs.readFileSync(path.join(ROOT, "resources/extension/GUIDE.md"), "utf8"), all = [...guide.matchAll(/^`([a-z-]+)\/([\w.]+)`:\n\n```\w+\n([\s\S]*?)\n```$/gm)].filter((m) => m[1] === id);
    if (!all.length) throw new Error(`The guide has no example called ${id}`);
    extension(home, id, Object.fromEntries(all.map((m) => [m[2]!, m[3]!])));
}
/** Files of an extension, saved one after the other as an editor does. */
export function extension(home: string, id: string, files: Record<string, unknown>): void {
    const dir = path.join(home, "extensions", id);
    fs.mkdirSync(dir, { recursive: true });
    for (const [name, what] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), typeof what === "string" ? what : JSON.stringify(what));
}

type Truthy<T> = Exclude<T, false | null | undefined | 0 | "">;
export async function until<T>(what: () => T, ms = 12_000): Promise<Truthy<T>> {
    for (const end = Date.now() + ms; Date.now() < end;) { const r = what(); if (r) return r as Truthy<T>; await new Promise((r) => setTimeout(r, 25)); }
    throw new Error(`That never happened: ${what.toString()}`);
}

export interface Entry { who: string; got?: string; tool?: string; text?: string; failed?: boolean; ran?: string; by?: string; behavior?: string; updatedPermissions?: unknown; trust?: string; lost?: string; unchecked?: string; typedInDialog?: string; chose?: string; sh?: string; code?: number; out?: string; err?: string; args?: string[]; alwaysLoad?: boolean; cwd?: string; instructions?: string; config?: string | null; signed?: boolean; env?: Record<string, string> }

export async function agora(o: { trust?: "known" | "asks"; home?: string; env?: Record<string, string>; on?: Harness[] } = {}) {
    const home = o.home ?? folder(), journal = path.join(home, "journal.jsonl");
    process.env.AGORABLE_CLAUDE = path.join(ROOT, "test/pretend-claude.mjs");
    const a = new Agora({ home, harnesses: o.on ?? [claude], terminals: new Terminals(port()), resources: path.join(ROOT, "resources"), env: { PRETEND_JOURNAL: journal, PRETEND_TRUST: o.trust ?? "known", ...o.env } }), news: News[] = [];
    a.on((n) => news.push(n));
    await a.start();
    const entries = (who?: string): Entry[] => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Entry).filter((e) => !who || e.who === who) : []);
    return {
        a, home, news, entries,
        lines: (where: string) => a.snapshot().lines[where] ?? [],
        idle: (id: string) => until(() => a.live(id).status === "idle" && !a.live(id).waiting.length),
        /** Closed as when the app quits, and opened again in the same folder. */
        async again(more: { env?: Record<string, string> } = {}) { await a.close(); return agora({ ...o, ...more, home }); },
        async [Symbol.asyncDispose]() { await a.close(); await remove(home); },
    };
}
