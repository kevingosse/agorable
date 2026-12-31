// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Signing in to a program from the screen with all of them, whether anybody runs on it or not. The program does all of it by itself, with
// the user: in a terminal, or wherever it opens that. Agorable starts it, shows that terminal, and is told when it's over. It never
// learns who signed in, or with what.

import type { Harness, Place, Way } from "./harness.ts";
import { short } from "./running.ts";
import type { Terminal, Terminals } from "./terminals.ts";
import { signInKey } from "../shared/types.ts";
import type { Signing } from "../shared/types.ts";

interface Options {
    terminals: Terminals;
    /** Where that's started, and with what in its environment. */
    at(h: Harness): Place;
    /** Something came out of one of those terminals. */
    shows(where: string, data: string, whole: boolean): void;
    /** There's something else to show for that program. */
    news(id: string): void;
    /** It's done, as far as it says. Until Agorable knows about it. */
    done(id: string): Promise<void>;
}
interface One { is: Signing; terminal: Terminal | null; /** The user says which way. */ picks: ((n: number) => void) | null; /** Ends what it's at. */ stop(): void; over: boolean }

/** How long it may still take once it's done, in ms: it may be writing that down. */
const A_MOMENT = 4000;
/** The last thing that it wrote, however many lines of its terminal that takes. (An address that it wanted opened, or a code, is only
 *  long, and of no use any more) */
function lastOf(screen: string): string {
    const all = screen.split("\n"), wide = Math.max(60, ...all.map((l) => l.length)), said = all.filter((l) => l.trim() && !/https?:\/\//.test(l));
    let is = said.pop() ?? "";
    for (let l; (l = said.pop()) && l.length > wide - 12 && !/\S{40}/.test(l);) is = `${l}${l.length === wide ? "" : " "}${is}`;
    return short(is.trim(), 240);
}

export class SigningIn {
    private o: Options;
    private all = new Map<string, One>();
    constructor(o: Options) { this.o = o; }

    of(id: string): Signing | null { return this.all.get(id)?.is ?? null; }
    /** By what it's called, among all the terminals. */
    terminal(where: string): Terminal | null { return [...this.all].find(([id]) => signInKey(id) === where)?.[1].terminal ?? null; }

    /** n: which way it is, when that's said. */
    start(h: Harness, n: number | null = null): void {
        const { id } = h.info, was = this.all.get(id);
        if (was?.picks) { if (n !== null) was.picks(n); return; }
        if (was && was.is.is !== "wrong" && n === null) return;
        this.stop(id);
        const one: One = { is: { is: "begins" }, terminal: null, picks: null, stop: () => {}, over: false };
        this.all.set(id, one);
        this.o.news(id);
        void this.goes(h, one, n);
    }
    stop(id: string): void {
        const one = this.all.get(id);
        if (!one) return;
        this.all.delete(id);
        one.over = true;
        one.stop();
        this.o.news(id);
    }
    /** It says that somebody's signed in there now. (Not all of them end by themselves after that) */
    isIn(id: string): void {
        const one = this.all.get(id);
        if (one) setTimeout(() => this.ends(id, one), one.is.is === "wrong" ? 0 : A_MOMENT).unref();
    }
    /** (there may be another one by now) */
    private ends(id: string, one: One): void { if (this.all.get(id) === one) this.stop(id); }

    private async goes(h: Harness, one: One, n: number | null): Promise<void> {
        const { id, program, site, accounts } = h.info, now = (is: Signing): void => { if (one.over) return; one.is = is; this.o.news(id); };
        let leave = (): void => {};
        try {
            const ways = await h.ways!(this.o.at(h));
            leave = one.stop = ways.leave ?? leave;
            if (one.over) return;
            if (!ways.all.length) throw new Error(`${program} can't sign in from here. See ${site}`);
            const way = ways.all[n ?? (ways.all.length > 1 && !accounts ? await this.which(one, ways.all, now) : 0)];
            if (!way) return this.ends(id, one);
            if (way.run) await this.runs(signInKey(id), one, way.run, now); else { now({ is: "browser" }); await way.go!(); }
            if (one.over) return;
            await this.o.done(id);
            this.ends(id, one);
        } catch (err) { one.terminal = null; now({ is: "wrong", why: err instanceof Error ? err.message : String(err) }); } finally { leave(); }
    }
    private which(one: One, all: Way[], now: (is: Signing) => void): Promise<number> {
        return new Promise((done) => {
            const { stop } = one;
            one.picks = (n) => { one.picks = null; one.stop = stop; done(n); };
            one.stop = () => { stop(); done(-1); };
            now({ is: "which", ways: all.map(({ name, about }) => ({ name, about })) });
        });
    }
    private runs(where: string, one: One, run: NonNullable<Way["run"]>, now: (is: Signing) => void): Promise<void> {
        return new Promise((done, fail) => {
            const { stop } = one, t = one.terminal = this.o.terminals.start(where, run, {
                data: (d, whole) => this.o.shows(where, d, whole), title: () => {},
                exit: (code, why, last = "") => { if (code) fail(new Error(why ?? (lastOf(last) || "It ended before that was done."))); else done(); },
            }, 80, 14);
            one.stop = () => { t.kill(); stop(); done(); };
            now({ is: "terminal" });
        });
    }
}
