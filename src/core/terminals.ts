// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The terminals, seen from the rest of Agorable. They're held by another process (host/pty.ts).

import type { Launch } from "./harness.ts";
import { inTerminal } from "./running.ts";
import type { Run } from "./running.ts";

export type ToHost =
    | { t: "open"; id: string; launch: Omit<Launch, "args"> & Run; cols: number; rows: number }
    | { t: "write"; id: string; data: string }
    | { t: "size"; id: string; cols: number; rows: number }
    | { t: "look"; id: string; q: number }
    | { t: "watch"; id: string; on: boolean }
    | { t: "kill"; id: string }
    /** All of it ends, and that process too. */
    | { t: "close" };
export type FromHost =
    | { t: "data"; id: string; data: string; whole?: boolean }
    | { t: "title"; id: string; title: string }
    | { t: "seen"; id: string; q: number; text: string }
    /** last: what was on its screen then. */
    | { t: "exit"; id: string; code: number; why?: string; last?: string };

/** The way to that process, whoever started it. */
export interface Port {
    post(m: ToHost): void;
    listen(fn: (m: FromHost) => void): void;
    /** It ended, which it never should by itself. */
    lost(fn: () => void): void;
    close(): void;
}

export interface Terminal {
    write(data: string): void;
    size(cols: number, rows: number): void;
    /** What's on its screen now. */
    look(): Promise<string>;
    watch(on: boolean): void;
    kill(): void;
}
export interface Ears { data(data: string, whole: boolean): void; /** It gave its terminal another title. */ title(title: string): void; exit(code: number, why?: string, last?: string): void }

export class Terminals {
    private make: () => Port;
    private port: Port | null;
    private open = new Map<string, Ears>();
    private asked = new Map<number, (text: string) => void>();
    private q = 0;

    /** make: starts that process. It's asked for another one if the first is lost. */
    constructor(make: () => Port) {
        this.make = make;
        this.port = this.begin();
    }
    private begin(): Port {
        const port = this.make();
        port.listen((m) => {
            if (m.t === "seen") { this.asked.get(m.q)?.(m.text); this.asked.delete(m.q); return; }
            const ears = this.open.get(m.id);
            if (m.t === "data") ears?.data(m.data, m.whole ?? false);
            else if (m.t === "title") ears?.title(m.title);
            else { this.open.delete(m.id); ears?.exit(m.code, m.why, m.last); }
        });
        port.lost(() => {
            this.port = null;
            const all = [...this.open.values()];
            this.open.clear();
            this.forget();
            for (const ears of all) ears.exit(-1, "The process that holds the terminals ended.");
        });
        return port;
    }
    private post(m: ToHost): void { this.port?.post(m); }

    start(id: string, launch: Launch, ears: Ears, cols = 110, rows = 34): Terminal {
        this.open.set(id, ears);
        this.port ??= this.begin();
        this.post({ t: "open", id, launch: { ...launch, ...inTerminal(launch.file, launch.args) }, cols, rows });
        return {
            write: (data) => this.post({ t: "write", id, data }),
            size: (c, r) => this.post({ t: "size", id, cols: c, rows: r }),
            look: () => new Promise((done) => { if (!this.port) return done(""); const q = ++this.q; this.asked.set(q, done); this.post({ t: "look", id, q }); }),
            watch: (on) => this.post({ t: "watch", id, on }),
            kill: () => this.post({ t: "kill", id }),
        };
    }

    /** Ends them all, and gives them a moment for it. */
    async close(): Promise<void> {
        for (const id of this.open.keys()) this.post({ t: "kill", id });
        for (let left = 40; left && this.open.size; left--) await new Promise((r) => setTimeout(r, 50));
        const { port } = this;
        // (what hasn't listened by then is ended by that process: it knows which ones they are)
        if (port) await new Promise<void>((done) => { port.lost(done); port.post({ t: "close" }); setTimeout(done, 1000); });
        port?.close();
        this.forget();
    }
    /** Nobody will answer those any more. */
    private forget(): void {
        for (const fn of this.asked.values()) fn("");
        this.asked.clear();
    }
}
