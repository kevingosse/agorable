// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that have no terminal, in the keeper (see keeper.ts): they're spoken to on their input and their output.
//
// What such a one has said is nowhere to be seen again. So each line stays here until Agorable has noted what came of it. If there's no
// Agorable, or another one, it begins with those: nothing is lost, and nothing is heard twice.

import { pipedAs, spoken } from "../core/running.ts";
import type { Heard } from "../core/running.ts";
import type { FromHost, Over, There, ToHost } from "../core/terminals.ts";

type About = Extract<ToHost, { t: "begin" | "write" | "watch" | "kill" }>;
type Line = Omit<Extract<FromHost, { t: "line" }>, "t" | "id">;
/** about: which note is about it. left: it was told to end, and nobody listens any more. */
interface One { is: ReturnType<typeof spoken> | null; lines: Line[]; n: number; size: number; about: string | null; watched: boolean; left: boolean; over: Over | null }

/** So much of what one says is kept while nobody's there. After that it waits. */
const MOST = 64 * 1024 * 1024;

export function bare(send: (m: FromHost) => void, most = MOST): { tell(m: About): void; heard(about: string, it: Heard): void; forget(about: string): void; has(id: string): boolean; alone(): void; all(): There[] } {
    const all = new Map<string, One>();
    // (one that doesn't listen would go on after this process, and nobody would know)
    process.on("exit", () => { for (const { is, over } of all.values()) if (!over) is?.end(); });

    /** It has ended, and whoever listens to it is told. (They may go before they've heard that. So it stays for as long as there's a note
     *  about it) */
    const gone = (id: string, one: One): void => { if (!one.over || !one.watched && !one.left) return; if (all.get(id) === one && (one.left || one.about === null)) all.delete(id); send({ t: "exit", id, ...one.over }); };
    function begin({ id, launch }: Extract<ToHost, { t: "begin" }>): void {
        const one: One = { is: null, lines: [], n: 0, size: 0, about: null, watched: true, left: false, over: null }, over = (code: number | null, why?: string): void => { one.over = { code: code ?? -1, ...(why ? { why } : {}) }; gone(id, one); };
        all.set(id, one);
        try {
            one.is = spoken(pipedAs(launch), {
                line(text, aside) {
                    if (one.left) return;
                    const l: Line = { n: ++one.n, line: text, ...(aside ? { aside } : {}) };
                    one.lines.push(l);
                    one.size += text.length;
                    if (one.watched) send({ t: "line", id, ...l }); else if (one.size > most) one.is?.rests(true);
                }, over,
            }, launch.sized);
        } catch (err) { over(-1, err instanceof Error ? err.message : String(err)); }
    }
    return {
        tell(m) {
            if (m.t === "begin") return begin(m);
            const one = all.get(m.id);
            if (!one) return;
            switch (m.t) {
                case "write": one.is?.write(m.data); break;
                case "watch":
                    if (!(one.watched = m.on)) break;
                    for (const l of one.lines) send({ t: "line", id: m.id, ...l });
                    one.is?.rests(false);
                    gone(m.id, one);
                    break;
                case "kill":
                    one.left = true;
                    one.lines = [];
                    one.is?.rests(false);
                    one.is?.leave();
                    gone(m.id, one);
                    break;
            }
        },
        heard(about, { id, n }) {
            const one = all.get(id);
            if (!one) return;
            one.about = about;
            const had = one.lines.findIndex((l) => l.n > n), done = one.lines.splice(0, had < 0 ? one.lines.length : had);
            one.size -= done.reduce((sum, l) => sum + l.line.length, 0);
        },
        forget(about) { for (const [id, one] of all) if (one.about === about) { one.about = null; if (one.over) all.delete(id); } },
        has: (id) => all.has(id),
        alone() { for (const one of all.values()) one.watched = false; },
        all: () => [...all].map(([id, { over }]) => ({ id, ...(over ? { over } : {}) })),
    };
}
