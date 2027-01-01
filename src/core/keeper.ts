// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The way to the keeper, the process that holds the terminals (host/keeper.ts). It isn't one that ends with this one: when Agorable
// is replaced by a newer version, or when it has crashed, everybody goes on in there, and the next one takes over. How to get in is
// written down in Agorable's folder, for that one. If there's nobody there, one is started.

import * as cp from "node:child_process";
import { randomBytes } from "node:crypto";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { write } from "./files.ts";
import { byLine, cleanEnv } from "./running.ts";
import { SPEAKS } from "./terminals.ts";
import type { FromHost, Hello, Port, ToHost } from "./terminals.ts";

/** What's written down about one. made: which one it is (another version of Agorable has another one). port: where it listens for what
 *  programs ask, or where it's to try first. pid: it's there once it does. */
export interface Door { at: string; secret: string; made: string; port?: number; pid?: number }

export interface Keeps {
    /** Where that's written down. */
    file: string;
    made: string;
    /** Starts one, and tells it which file that is. */
    start(file: string): Promise<void>;
    /** There's one now, and that's its process. */
    here?(pid: number): void;
    /** Something went wrong there. */
    trouble(what: string): void;
}

/** How long it may take to be there: it may have to be looked through for viruses first, and the computer may have a lot to do. */
const STARTS = 30_000;
/** And how long it may take to say something. */
const SAYS = 10_000;
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

export const doorIn = (file: string): Door | null => { try { const d = JSON.parse(fs.readFileSync(file, "utf8")) as Partial<Door> | null; return d?.at && d.secret ? d as Door : null; } catch { return null; } };

/** Starts a program that goes on when this one ends, however that comes. On Windows, one can be ended together with all that it has
 *  started, and that goes by who started whom. So another one starts it, and is gone at once. */
export function started(node: string, args: string[], cwd: string): Promise<void> {
    const js = "const [node, ...args] = process.argv.slice(1); require('node:child_process').spawn(node, args, { detached: true, stdio: 'ignore', windowsHide: true }).unref()";
    return new Promise((done, fail) => {
        const child = cp.spawn(node, ["-e", js, node, ...args], { detached: true, stdio: "ignore", windowsHide: true, cwd, env: { ...cleanEnv(), ELECTRON_RUN_AS_NODE: "1" } });
        child.on("error", fail).on("exit", (code) => (code ? fail(new Error(`It ended with ${code}.`)) : done()));
        child.unref();
    });
}

/** Goes in there. Null: there's nobody. "stuck": there's somebody, and nothing comes from them. */
function met(door: Door, hear: (m: FromHost) => void, gone: () => void): Promise<{ s: net.Socket; hello: Hello } | "stuck" | null> {
    return new Promise((done) => {
        let hello: Hello | null = null;
        const s = net.connect(door.at, () => s.write(`${JSON.stringify({ t: "hello", secret: door.secret, speaks: SPEAKS } satisfies ToHost)}\n`));
        const late = setTimeout(() => { done("stuck"); s.destroy(); }, SAYS);
        s.on("error", () => {}).on("close", () => { clearTimeout(late); done(null); if (hello) gone(); });
        byLine(s, (line) => {
            const m = JSON.parse(line) as FromHost;
            if (!hello) { if (m.t !== "hello") return; hello = m; clearTimeout(late); done({ s, hello }); }
            hear(m);
        // (it ended while it was saying something)
        }, () => {});
    });
}

/** The keeper of that folder: the one that's there, or a new one. */
export function keeper({ file, made, start, here, trouble }: Keeps): Port {
    const ears: ((m: FromHost) => void)[] = [], over: ((why?: string) => void)[] = [], early: string[] = [];
    let s: net.Socket | null = null, left = false, ended: string | true | null = null;
    // (what's told before anybody listens would be lost, and so it is: whoever asks for this listens at once)
    const hear = (m: FromHost): void => { if (m.t === "trouble") trouble(m.text); if (!left) for (const fn of ears) fn(m); };
    const ends = (why?: string): void => { if (ended) return; ended = why ?? true; s = null; for (const fn of over) fn(why); };
    // (when it was told to close, that's what it does)
    let closes = false;
    const gone = (): void => { if (!closes && !left) trouble("The process that holds the terminals ended by itself."); ends(); };

    /** The one that's there, if it's one to go on with. If it isn't, it's over once this comes back. */
    const there = async (was: Door): Promise<net.Socket | null> => {
        let mine = false, close = (): void => {};
        const closed = new Promise<void>((done) => { close = done; }), one = await met(was, (m) => { if (mine) hear(m); }, () => { close(); if (mine) gone(); });
        // (it's still there, and it would go on with what it holds)
        if (one === "stuck") { trouble("The process that holds the terminals didn't answer."); if (was.pid) try { process.kill(was.pid, "SIGKILL"); } catch { /* it has ended just now */ } return null; }
        if (!one) return null;
        // (one that holds nothing makes room for a newer one)
        if (one.hello.speaks === SPEAKS && (one.hello.open.length || one.hello.made === made)) { mine = true; here?.(one.hello.pid); hear({ t: "hello", ...one.hello }); return one.s; }
        one.s.write(`${JSON.stringify({ t: "close" } satisfies ToHost)}\n`);
        await Promise.race([closed, wait(SAYS)]);
        return null;
    };
    void (async () => {
        await null;
        const was = doorIn(file);
        s = was && await there(was);
        if (!s && !left) {
            const name = `agorable-keeper-${randomBytes(8).toString("hex")}`;
            const door: Door = { at: process.platform === "win32" ? `\\\\.\\pipe\\${name}` : path.join(os.tmpdir(), `${name}.sock`), secret: randomBytes(24).toString("hex"), made, ...(was?.port ? { port: was.port } : {}) };
            write(file, JSON.stringify(door), 0o600);
            let wrong = "", end = Date.now() + STARTS;
            start(file).catch((err: Error) => { wrong = err.message; end = 0; });
            while (!(s = await there(door)) && !left) { if (Date.now() > end) throw new Error(`The process that holds the terminals doesn't start.${wrong && ` ${wrong}`}`); await wait(25); }
        }
        if (left) { s?.destroy(); return; }
        for (const l of early.splice(0)) s?.write(l);
    })().catch((err: unknown) => { const why = err instanceof Error ? err.message : String(err); trouble(why); ends(why); });

    return {
        post(m) { const l = `${JSON.stringify(m)}\n`; closes ||= m.t === "close"; if (s) s.write(l); else if (!ended) early.push(l); },
        listen(fn) { ears.push(fn); },
        lost(fn) { if (ended) fn(ended === true ? undefined : ended); else over.push(fn); },
        close() { left = true; s?.end(); s = null; },
    };
}

/** Ends the one of that folder, with everybody in there, if there's one. */
export async function closeKeeper(file: string): Promise<void> {
    const door = doorIn(file), one = door && await met(door, () => {}, () => {});
    if (!one || one === "stuck") return;
    await new Promise<void>((done) => { one.s.on("close", done); one.s.write(`${JSON.stringify({ t: "close" } satisfies ToHost)}\n`); setTimeout(done, SAYS); });
}
