// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The terminals, in a process of their own: what goes on in there never slows the window down, and if this one fails the
// window is still there to say so.
//
// Each terminal is also drawn here, unseen. That's how a question on its screen can be read, and how the window can show
// one that has been running for hours: it's given the screen as it is, then what follows.

import addon from "@xterm/addon-serialize";
import headless from "@xterm/headless";
import * as pty from "node-pty";
import type { FromHost, ToHost } from "../core/terminals.ts";

const HISTORY = 5000;   // lines
const NEW = 3000;       // ms
const WINDOWS = process.platform === "win32";

interface One { p: pty.IPty; term: InstanceType<typeof headless.Terminal>; all: InstanceType<typeof addon.SerializeAddon>; watched: boolean; over: boolean; /** When it was started, if a shell starts the program. */ shell: number | null }
/** What node-pty has inside, on Windows. There's a test for each thing that's done with it here. */
interface Agent { exitCode: number | undefined; innerPid: number; inSocket: { destroy(): void }; _conoutSocketWorker: { dispose(): void }; _getConsoleProcessList(): Promise<number[]>; kill(): void }
const inside = (p: pty.IPty): Agent | undefined => (WINDOWS ? (p as unknown as { _agent?: Agent })._agent : undefined);

/** Closes its console. The program is told, so it has the time to end what it has started. */
function end(one: One): void {
    if (one.over) return;
    one.over = true;
    // (for one that doesn't listen. node-pty would ask that console who's still in there, once it's closed and nobody answers,
    // and 5 s later end whatever has the program's number by then. It's only sure to be the program's until that has ended)
    const agent = inside(one.p);
    if (agent) agent._getConsoleProcessList = () => new Promise((done) => setTimeout(() => done(agent.exitCode === undefined ? [agent.innerPid] : []), 5000));
    // (a shell may be starting the program at this very moment. That can't be told before it has found its console, and would go on
    // without one, unseen. So only the shell is ended here, and the console closes a second later, as when it ends by itself)
    if (agent && one.shell && Date.now() - one.shell < NEW) agent.kill = () => { if (agent.exitCode === undefined) process.kill(agent.innerPid); };
    one.p.kill();
}
/** Its terminal is closed. On Windows, that may be a moment before it has ended; and the console of one that ended by itself would stay, with a thread here that listens to it. */
async function gone(p: pty.IPty, code: number): Promise<number> {
    const agent = inside(p);
    if (!agent) return code;
    agent.inSocket.destroy();
    agent._conoutSocketWorker.dispose();
    while (agent.exitCode === undefined) await new Promise((r) => setTimeout(r, 50));
    return agent.exitCode;
}

export function host(send: (m: FromHost) => void): (m: ToHost) => void {
    const all = new Map<string, One>();
    // (one that was still starting, or that doesn't listen, would go on after this process, and nobody would know)
    process.on("exit", () => {
        for (const { p } of all.values()) { const agent = inside(p); try { if (!agent) p.kill("SIGKILL"); else if (agent.exitCode === undefined && agent.innerPid) process.kill(agent.innerPid); } catch { /* it has ended just now */ } }
    });

    function open({ id, launch, cols, rows }: Extract<ToHost, { t: "open" }>): void {
        const term = new headless.Terminal({ cols, rows, scrollback: HISTORY, allowProposedApi: true }), serial = new addon.SerializeAddon();
        term.loadAddon(serial);
        let p: pty.IPty;
        try { p = pty.spawn(launch.file, launch.args, { cols, rows, cwd: launch.cwd, env: launch.env, name: "xterm-256color" }); } catch (err) {
            term.dispose();
            send({ t: "exit", id, code: -1, why: err instanceof Error ? err.message : String(err) });
            return;
        }
        const one: One = { p, term, all: serial, watched: false, over: false, shell: WINDOWS && /[\\/]cmd\.exe$/i.test(launch.file) ? Date.now() : null };
        all.set(id, one);
        // (sent on once it's drawn here, so that nothing falls between the screen as it was and what follows)
        p.onData((data) => term.write(data, () => { if (one.watched) send({ t: "data", id, data }); }));
        term.onData((data) => p.write(data));   // (what programs ask of a terminal is answered here, and only here)
        // (without the sign that turns in front of it while it works)
        let title = "";
        term.onTitleChange((t) => { const now = t.replace(/^[^\p{L}\p{N}]+/u, "").trim(); if (now && now !== title) send({ t: "title", id, title: title = now }); });
        p.onExit(async ({ exitCode }) => {
            const code = await gone(p, exitCode), last = await new Promise<string>((done) => term.write("", () => done(screen(term))));
            term.dispose();
            // (it may have been given up on, and started again under the same name)
            if (all.get(id) !== one) return;
            all.delete(id);
            send({ t: "exit", id, code, last, ...(p.pid ? {} : { why: `It couldn't be started (error ${code}).` }) });
        });
    }

    function screen(term: InstanceType<typeof headless.Terminal>): string {
        const b = term.buffer.active, lines: string[] = [];
        for (let i = 0; i < term.rows; i++) lines.push(b.getLine(b.baseY + i)?.translateToString(true) ?? "");
        return lines.join("\n").trimEnd();
    }

    return (m) => {
        if (m.t === "open") return open(m);
        if (m.t === "close") process.exit();
        const one = all.get(m.id);
        if (!one) { if (m.t === "look") send({ t: "seen", id: m.id, q: m.q, text: "" }); return; }
        switch (m.t) {
            case "write": one.p.write(m.data); break;
            case "size":
                if (one.over || m.cols < 2 || m.rows < 2 || (m.cols === one.term.cols && m.rows === one.term.rows)) break;
                try { one.p.resize(m.cols, m.rows); one.term.resize(m.cols, m.rows); } catch { /* it has ended by itself just now */ }
                break;
            case "look": one.term.write("", () => send({ t: "seen", id: m.id, q: m.q, text: screen(one.term) })); break;
            case "watch": if (m.on) one.term.write("", () => { one.watched = true; send({ t: "data", id: m.id, data: one.all.serialize(), whole: true }); }); else one.watched = false; break;
            case "kill": end(one); break;
        }
    };
}

// (what goes wrong with one terminal is no reason to lose them all: some of what's asked of one is only done later, and by then
// it may be gone)
process.on("uncaughtException", (err) => console.error("Something went wrong with a terminal:", err));

// Started by Electron, or by Node in the tests.
const parent = (process as unknown as { parentPort?: { on(e: "message", fn: (e: { data: ToHost }) => void): void; postMessage(m: FromHost): void } }).parentPort;
if (parent) { const on = host((m) => parent.postMessage(m)); parent.on("message", (e) => on(e.data)); }
else if (process.send) { const on = host((m) => process.send!(m)); process.on("message", (m) => on(m as ToHost)); process.on("disconnect", () => process.exit()); }
