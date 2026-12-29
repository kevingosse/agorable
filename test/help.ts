// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the tests share: Agorable without its window, in a folder of its own, with a stand-in for Claude Code.

import { fork } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Agora } from "../src/core/agora.ts";
import { claude } from "../src/core/claude.ts";
import { Terminals } from "../src/core/terminals.ts";
import type { FromHost, Port } from "../src/core/terminals.ts";
import type { News } from "../src/shared/types.ts";

const ROOT = path.join(import.meta.dirname, "..");

export function port(): Port {
    const child = fork(path.join(ROOT, "src/host/pty.ts"), { stdio: ["ignore", "ignore", "inherit", "ipc"] });
    return { post: (m) => { if (child.connected) child.send(m); }, listen: (fn) => { child.on("message", (m) => fn(m as FromHost)); }, lost: (fn) => { child.on("exit", fn); }, close: () => { child.kill(); } };
}

export const folder = (): string => fs.mkdtempSync(path.join(os.tmpdir(), "agorable-test-"));

type Truthy<T> = Exclude<T, false | null | undefined | 0 | "">;
export async function until<T>(what: () => T, ms = 12_000): Promise<Truthy<T>> {
    for (const end = Date.now() + ms; Date.now() < end;) { const r = what(); if (r) return r as Truthy<T>; await new Promise((r) => setTimeout(r, 25)); }
    throw new Error(`That never happened: ${what.toString()}`);
}

export interface Entry { who: string; got?: string; tool?: string; text?: string; failed?: boolean; ran?: string; by?: string; behavior?: string; updatedPermissions?: unknown; trust?: string; lost?: string; unchecked?: string; typedInDialog?: string; chose?: string; sh?: string; code?: number; out?: string; err?: string; args?: string[]; cwd?: string; instructions?: string; account?: string; env?: Record<string, string> }

export async function agora(o: { trust?: "known" | "asks"; home?: string; env?: Record<string, string> } = {}) {
    const home = o.home ?? folder(), journal = path.join(home, "journal.jsonl");
    process.env.AGORABLE_CLAUDE = path.join(ROOT, "test/pretend-claude.mjs");
    const a = new Agora({ home, harnesses: [claude], terminals: new Terminals(port()), resources: path.join(ROOT, "resources"), env: { PRETEND_JOURNAL: journal, PRETEND_TRUST: o.trust ?? "known", ...o.env } }), news: News[] = [];
    a.on((n) => news.push(n));
    await a.start();
    const entries = (who?: string): Entry[] => (fs.existsSync(journal) ? fs.readFileSync(journal, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as Entry).filter((e) => !who || e.who === who) : []);
    return {
        a, home, news, entries,
        lines: (where: string) => a.snapshot().lines[where] ?? [],
        idle: (id: string) => until(() => a.live(id).status === "idle" && !a.live(id).waiting.length),
        /** Closed as when the app quits, and opened again in the same folder. */
        async again(more: { env?: Record<string, string> } = {}) { await a.close(); return agora({ ...o, ...more, home }); },
        async [Symbol.asyncDispose]() { await a.close(); fs.rmSync(home, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 }); },
    };
}
