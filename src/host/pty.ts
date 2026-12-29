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

export function host(send: (m: FromHost) => void): (m: ToHost) => void {
    const all = new Map<string, { p: pty.IPty; term: InstanceType<typeof headless.Terminal>; all: InstanceType<typeof addon.SerializeAddon>; watched: boolean; over: boolean }>();

    function open({ id, launch, cols, rows }: Extract<ToHost, { t: "open" }>): void {
        const term = new headless.Terminal({ cols, rows, scrollback: HISTORY, allowProposedApi: true }), serial = new addon.SerializeAddon();
        term.loadAddon(serial);
        let p: pty.IPty;
        try { p = pty.spawn(launch.file, launch.args, { cols, rows, cwd: launch.cwd, env: launch.env, name: "xterm-256color" }); } catch (err) {
            term.dispose();
            send({ t: "exit", id, code: -1, why: err instanceof Error ? err.message : String(err) });
            return;
        }
        const one = { p, term, all: serial, watched: false, over: false };
        all.set(id, one);
        // (sent on once it's drawn here, so that nothing falls between the screen as it was and what follows)
        p.onData((data) => term.write(data, () => { if (one.watched) send({ t: "data", id, data }); }));
        term.onData((data) => p.write(data));   // (what programs ask of a terminal is answered here, and only here)
        // (without the sign that turns in front of it while it works)
        let title = "";
        term.onTitleChange((t) => { const now = t.replace(/^[^\p{L}\p{N}]+/u, "").trim(); if (now && now !== title) send({ t: "title", id, title: title = now }); });
        p.onExit(({ exitCode }) => { all.delete(id); term.dispose(); send({ t: "exit", id, code: exitCode }); });
    }

    function screen(term: InstanceType<typeof headless.Terminal>): string {
        const b = term.buffer.active, lines: string[] = [];
        for (let i = 0; i < term.rows; i++) lines.push(b.getLine(b.baseY + i)?.translateToString(true) ?? "");
        return lines.join("\n").trimEnd();
    }

    return (m) => {
        if (m.t === "open") return open(m);
        const one = all.get(m.id);
        if (!one) { if (m.t === "look") send({ t: "seen", id: m.id, q: m.q, text: "" }); return; }
        switch (m.t) {
            case "write": one.p.write(m.data); break;
            // (from when it's told to end until it has, its console is left alone. On Windows, closing it twice breaks the memory of
            // this process, and that would be the end of all the others)
            case "size":
                if (one.over || m.cols < 2 || m.rows < 2 || (m.cols === one.term.cols && m.rows === one.term.rows)) break;
                // (it may have ended by itself just now)
                try { one.p.resize(m.cols, m.rows); one.term.resize(m.cols, m.rows); } catch { one.over = true; }
                break;
            case "look": one.term.write("", () => send({ t: "seen", id: m.id, q: m.q, text: screen(one.term) })); break;
            case "watch": if (m.on) one.term.write("", () => { one.watched = true; send({ t: "data", id: m.id, data: one.all.serialize(), whole: true }); }); else one.watched = false; break;
            case "kill": if (!one.over) { one.over = true; one.p.kill(); } break;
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
