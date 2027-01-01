// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The terminals, seen from the rest of Agorable. They're held by another process, the keeper (host/keeper.ts), that stays for a
// while when this one goes away. Whoever comes next finds in there who has gone on, and what was known about them.
//
// It also holds the programs that have none, and that are spoken to on their input and output. What those say while nobody's there
// can't be seen on a screen later. So each line is kept until what came of it is in what's noted about them (see "note").

import type { Launch } from "./harness.ts";
import { inTerminal, piped, runWith, spoken } from "./running.ts";
import type { Heard, Hears, Run, Spoken } from "./running.ts";

/** Which way the two of them speak. The keeper may be of an older Agorable, or of a newer one: when it's another number, neither can
 *  be sure of what the other means, and it's told to close. ("hello" and "close" are the same in all of them, always. What one of
 *  them has never heard of, it leaves alone) */
export const SPEAKS = 1;

export type ToHost =
    | { t: "hello"; secret: string; speaks: number }
    | { t: "open"; id: string; launch: Omit<Launch, "args"> & Run; cols: number; rows: number }
    /** One that has no terminal. ("write", "watch" and "kill" are for those too) */
    | { t: "begin"; id: string; launch: Omit<Launch, "args"> & Run }
    | { t: "write"; id: string; data: string }
    | { t: "size"; id: string; cols: number; rows: number }
    | { t: "look"; id: string; q: number }
    | { t: "watch"; id: string; on: boolean }
    | { t: "kill"; id: string }
    /** Something for the next Agorable, if this one goes away. The keeper doesn't know what that is. Null: it isn't needed any more.
     *  heard: with that, nobody has to be told again what this program has said until then. */
    | { t: "note"; id: string; note: string | null; heard?: Heard }
    /** It's answered once all that was said before that has arrived. */
    | { t: "sync"; q: number }
    /** Where what programs ask is answered. Null: nowhere for now, and it waits. */
    | { t: "serve"; at: string | null }
    /** All of it ends, and that process too. */
    | { t: "close" };
/** What has ended: the code it ended with, why if that's known, and what was on its screen then. */
export interface Over { code: number; why?: string; last?: string }
/** One that was there before whoever says hello: what its terminal is called, and how it has ended, if it did in the meantime. */
export interface There { id: string; title?: string; over?: Over }
/** What's there. made: which keeper that is. url: the address that programs know, for as long as it's there. bare: it can also hold those
 *  that have no terminal. (Until 0.5 it couldn't) sized: also when they say how long each message is. (Until 0.7 it couldn't) */
export interface Hello { speaks: number; made: string; pid: number; url: string; open: There[]; notes: Record<string, string>; bare?: true; sized?: true }
export type FromHost =
    | { t: "hello" } & Hello
    | { t: "data"; id: string; data: string; whole?: boolean }
    /** One that has no terminal has said that. n: how many lines that makes. (It's only told to whoever has started it, or watches it:
     *  an older Agorable wouldn't know what that is) */
    | { t: "line"; id: string; n: number; line: string; aside?: true }
    | { t: "title"; id: string; title: string }
    | { t: "seen"; id: string; q: number; text: string }
    | { t: "exit"; id: string } & Over
    | { t: "synced"; q: number }
    /** Something went wrong in there, and nobody expected that. */
    | { t: "trouble"; text: string };

/** The way to that process, whoever started it. What it says first is hello. */
export interface Port {
    post(m: ToHost): void;
    listen(fn: (m: FromHost) => void): void;
    /** It ended, which it never should by itself. why: when it couldn't even begin. */
    lost(fn: (why?: string) => void): void;
    /** Nobody listens here any more. It goes on. */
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

const LOST = "The process that holds the terminals ended.";
const wait = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms).unref(); });

export class Terminals {
    private make: () => Port;
    private port: Port | null;
    private open = new Map<string, Ears>();
    /** Those that have no terminal. */
    private bare = new Map<string, { hears: Hears; heard: Heard }>();
    /** Whether they can be held there. */
    private takesBare = false;
    private takesSized = false;
    private asked = new Map<number, (text: string) => void>();
    private q = 0;
    /** Those that were there before, and that nobody has taken yet. */
    private left = new Map<string, There>();
    private serves: string | null = null;
    /** It was left, or closed: nothing begins here any more. */
    private done = false;
    /** The address that programs are given: what they ask there comes here, or waits for whoever comes next. */
    url = "";
    /** The keeper was lost, and there's another one now, that knows nothing. moved: it couldn't have the same address. */
    anew: (moved: boolean) => void = () => {};
    /** What was there when Agorable came. */
    readonly there: Promise<Hello>;

    /** make: the way to that process. It's asked for another one if the first is lost. */
    constructor(make: () => Port) {
        this.make = make;
        let met = (_: Hello): void => {}, not = (_: Error): void => {};
        this.there = new Promise((done, fail) => { met = done; not = fail; });
        // (whoever waits for it is told, and nobody has to)
        this.there.catch(() => {});
        this.port = this.begin((h) => { for (const x of h.open) this.left.set(x.id, x); met(h); }, (why) => not(new Error(why ?? LOST)));
    }
    private begin(met: (h: Hello) => void = () => {}, not: (why?: string) => void = () => {}): Port {
        const port = this.make();
        let there = false;
        port.listen((m) => {
            if (m.t === "hello") { const was = this.url; this.url = m.url; this.takesBare = !!m.bare; this.takesSized = !!m.sized; there = true; met(m); if (was) this.anew(was !== m.url); return; }
            if (m.t === "seen" || m.t === "synced") { this.asked.get(m.q)?.(m.t === "seen" ? m.text : ""); this.asked.delete(m.q); return; }
            if (m.t === "trouble") return;
            const one = this.bare.get(m.id);
            if (m.t === "line") { one?.hears.line(m.line, !!m.aside); if (one) one.heard.n = m.n; return; }
            if (one && m.t === "exit") { this.bare.delete(m.id); one.hears.over(m.code, m.why); return; }
            const ears = this.open.get(m.id);
            if (m.t === "data") ears?.data(m.data, m.whole ?? false);
            else if (m.t === "title") ears?.title(m.title);
            else { this.open.delete(m.id); ears?.exit(m.code, m.why, m.last); }
        });
        port.lost((why) => {
            if (this.port !== port) return;
            this.port = null;
            const all = [...this.open.values()], bare = [...this.bare.values()];
            this.open.clear();
            this.bare.clear();
            this.forget();
            not(why);
            for (const ears of all) ears.exit(-1, why ?? LOST);
            for (const { hears } of bare) hears.over(-1, why ?? LOST);
            // (programs find Agorable there, also those that have no terminal. But one that can't even begin isn't started over and over)
            if (there && !this.done) this.port ??= this.begin();
        });
        if (this.serves) port.post({ t: "serve", at: this.serves });
        return port;
    }
    private post(m: ToHost): void { this.port?.post(m); }

    start(id: string, launch: Launch, ears: Ears, cols = 110, rows = 34): Terminal {
        this.open.set(id, ears);
        if (!this.done) this.port ??= this.begin();
        this.post({ t: "open", id, launch: { ...launch, ...inTerminal(launch.file, launch.args) }, cols, rows });
        return this.of(id);
    }
    /** One that has gone on by itself. gone: why it isn't there, when nobody can say. (It's told later on, and not at once: whoever takes
     *  it isn't ready for that yet) */
    take(id: string, ears: Ears, gone: string): Terminal {
        const is = this.left.get(id), over = is ? is.over : { code: 0, why: gone };
        this.left.delete(id);
        if (!over) this.open.set(id, ears);
        setImmediate(() => { if (is?.title) ears.title(is.title); if (over) ears.exit(over.code, over.why, over.last); });
        return this.of(id);
    }
    /** The same for one that has no terminal, and that's spoken to on its input and its output. (With an older keeper it's held here, and
     *  ends with this one) */
    speaks(id: string, launch: Launch, hears: Hears): Spoken {
        if (!(launch.sized ? this.takesSized : this.takesBare)) return spoken(piped(launch), hears, launch.sized);
        const it = this.hears(id, hears);
        if (!this.done) this.port ??= this.begin();
        this.post({ t: "begin", id, launch: { ...launch, ...runWith(launch.file, launch.args) } });
        return it;
    }
    /** Takes one of those that has gone on by itself, for whoever will listen to it. What it has said that isn't in what was noted comes
     *  first then, and after that how it ended, if it did. */
    goesOn(id: string): (hears: Hears) => Spoken {
        const there = this.left.delete(id);
        return (hears) => {
            const it = this.hears(id, hears);
            if (there) this.post({ t: "watch", id, on: true }); else { this.bare.delete(id); setImmediate(() => hears.over(null, "nobody knows why.")); }
            return it;
        };
    }
    private hears(id: string, hears: Hears): Spoken {
        const heard = { id, n: 0 };
        this.bare.set(id, { hears, heard });
        return { heard, write: (line) => this.post({ t: "write", id, data: line }), leave: () => this.post({ t: "kill", id }) };
    }
    private of(id: string): Terminal {
        return {
            write: (data) => this.post({ t: "write", id, data }),
            size: (c, r) => this.post({ t: "size", id, cols: c, rows: r }),
            look: () => new Promise((done) => { if (!this.port) return done(""); const q = ++this.q; this.asked.set(q, done); this.post({ t: "look", id, q }); }),
            watch: (on) => this.post({ t: "watch", id, on }),
            kill: () => this.post({ t: "kill", id }),
        };
    }
    /** Ends those that nobody will take, and gives them a moment for it: somebody else may go on where one of them was. */
    async drop(but: (id: string) => boolean): Promise<void> {
        const all = [...this.left.values()].filter((x) => !but(x.id));
        for (const { id, over } of all) { this.left.delete(id); if (over) this.post({ t: "kill", id }); }
        await Promise.race([Promise.all(all.filter((x) => !x.over).map(({ id }) => new Promise<void>((done) => { this.open.set(id, { data: () => {}, title: () => {}, exit: () => done() }); this.post({ t: "kill", id }); }))), wait(5000)]);
    }

    /** Keeps something for the next Agorable, or nothing any more. heard: how far that program was listened to, with what's in there. */
    note(id: string, note: string | null, heard?: Heard): void { this.post({ t: "note", id, note, ...(heard ? { heard } : {}) }); }
    /** Once all that was said until now has arrived there. */
    synced(): Promise<void> { return new Promise((done) => { if (!this.port) return done(); const q = ++this.q; this.asked.set(q, () => done()); this.post({ t: "sync", q }); }); }
    /** at: where what programs ask is answered from now on. Null: it waits. */
    serve(at: string | null): void { this.serves = at; this.post({ t: "serve", at }); }

    /** They all go on without this one. */
    async leave(): Promise<void> {
        await Promise.race([this.synced(), wait(5000)]);
        const { port } = this;
        this.done = true;
        this.port = null;
        port?.close();
        this.forget();
    }
    /** Ends them all. (That process gives them a moment for it, and ends those that don't listen) */
    async close(): Promise<void> {
        const { port } = this;
        this.done = true;
        if (port) await new Promise<void>((done) => { port.lost(() => done()); port.post({ t: "close" }); setTimeout(done, 3000); });
        port?.close();
        this.forget();
    }
    /** Nobody will answer those any more. */
    private forget(): void {
        for (const fn of this.asked.values()) fn("");
        this.asked.clear();
    }
}
