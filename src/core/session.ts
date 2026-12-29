// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// An assistant that's awake, or a chat that goes on: the program it runs on, in its terminal, and what's on its way to it.
//
// What the user says is typed in the terminal, as they'd do it themselves, because that's what the program believes to be
// the user. What the others say is pushed, for the programs that can take it, and the program itself says that it isn't
// from the user.
//
// Typing has a danger: Enter also answers questions. If one opens just before, "Go ahead" is what Enter says. So nothing is
// typed while a question is open, or while a tool runs, since it may ask for permission at any moment; and while something is
// being typed, the next tool has to wait.

import { randomUUID } from "node:crypto";
import type { Answer, Ask, Live, Permissions, Saying } from "../shared/types.ts";
import type { Gate, Harness, Launch } from "./harness.ts";
import type { Terminal, Terminals } from "./terminals.ts";

export interface Letter {
    /** What it's called outside of here, to say whether it has arrived. */
    id: string;
    text: string;
    how: "type" | "push";
    /** What shows, in what the model got, that this is in it. */
    proof: string;
    /** The user wrote it to this assistant, who owes them an answer. */
    direct?: boolean;
    /** It has already been sent a second time. */
    twice?: boolean;
}
interface Sent extends Letter { sent: number }

export interface Doors {
    /** Its status, its question or what waits for it changed. */
    changed(): void;
    /** A turn is over. last: what it wrote at the end. owed: the user wrote to it, and it didn't say anything to them. */
    done(last: string, did: string[], owed: boolean): void;
    failed(why: string): void;
    data(data: string, whole: boolean): void;
    /** Those have been read. */
    got(ids: string[]): void;
    /** The program said no by itself to something it wanted to do. */
    blocked(what: string, detail: string, why: string): void;
    /** In a chat: what it's writing, all of it so far. */
    writing?(s: Saying): void;
    /** In a chat: it has written that. more: it went on with something else, so that isn't its answer. */
    wrote?(s: Saying, more: boolean): void;
    /** The user stopped it halfway. */
    stopped?(): void;
    /** The program found words for what this is about. */
    titled?(title: string): void;
    /** Nothing runs any more. why: when nobody asked for that. left: what never reached it. again: that's for its next start,
     *  because it was only going to sleep. */
    over(why: string | null, left: Letter[], again: boolean): void;
}

/** How long it takes to worry, in milliseconds. (Shorter in some tests.) */
export const pace = { look: 5000, lost: 4000, enter: 800, late: 20_000, start: 30_000, calm: 3000 };
/** How it says that it has nothing to say. */
export const isDot = (text: string): boolean => /^[.\s]*$/.test(text);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const flat = (s: string): string => s.replace(/\s+/g, " ").trim();

export class Session {
    readonly key = randomUUID();
    /** Whose it is, and the folder it works in when that's one of the user's. */
    readonly who: { id: string; folder: string | null };
    /** What it did in this turn. */
    did: string[] = [];
    /** It asked to go to sleep once this turn is over. */
    sleepy = false;
    /** The program's own name for this session, to go on with it another time. */
    talk: string | null = null;

    private harness: Harness;
    private terminal: Terminal;
    private doors: Doors;
    private trusted: boolean;
    private permissions: Permissions;
    private ready = false;
    private ended = false;
    private stopping = false;
    private resumes = false;
    private busy = false;
    private owed = false;
    private why = "";
    /** Its screen is for the user: it's being set up, or somebody signs in there. */
    private setting = false;
    /** Nobody's signed in, and this is what it couldn't answer because of that. */
    private out = false;
    private missed: Letter[] = [];
    private turn: Letter[] = [];
    private doing = "";
    private push: ((text: string) => Promise<void>) | null = null;
    private letters: Letter[] = [];
    private sent: Sent[] = [];
    /** What runs, and how it was put in what it did. */
    private tools = new Map<string, string | null>();
    private asks: { ask: Ask; answer: (a: Answer | number) => void }[] = [];
    /** What it's writing now, and the last thing it wrote before that. */
    private writing: Saying | null = null;
    private wrote: Saying | null = null;
    /** One that begins, and that's nothing but a dot so far. */
    private dot: { id: string; text: string } | null = null;
    private halfTyped = false;
    private typing: Promise<void> | null = null;
    private pumping = false;
    private began = Date.now();
    /** How long it took to be there: on a computer that has a lot to do, everything else takes longer too. */
    private took = 0;
    private clock: NodeJS.Timeout;

    /** trusted: whether its folder is Agorable's own, so that nobody has to be asked about it. */
    constructor(who: { id: string; folder: string | null }, harness: Harness, terminals: Terminals, launch: (key: string) => Launch, { permissions, trusted }: { permissions: Permissions; trusted: boolean }, doors: Doors) {
        this.who = who;
        this.harness = harness;
        this.permissions = permissions;
        this.trusted = trusted;
        this.doors = doors;
        this.terminal = terminals.start(this.key, launch(this.key), {
            data: (d, whole) => doors.data(d, whole),
            title: (t) => { const about = harness.title(t); if (about) doors.titled?.(about); },
            exit: (code, why) => this.exit(why ?? `${harness.info.program} ended by itself${code ? ` (code ${code})` : ""}.`),
        });
        this.clock = setInterval(() => { doors.changed(); void this.lost(); if (this.ready && !this.busy) void this.dialog(); }, pace.look);
        void this.begin();
    }

    /** Whether it ever got as far as listening. */
    get listened(): boolean { return this.ready; }
    get working(): boolean { return this.busy; }
    get live(): Live {
        const ask = this.asks[0]?.ask ?? null;
        const status = ask || this.setting ? "asking" : !this.ready ? "starting" : this.busy ? (this.doing ? "working" : "thinking") : this.why ? "failed" : "idle";
        const line = { asking: ask ? "Needs your OK" : "Needs you in its terminal", starting: "Waking up", working: this.doing, thinking: "Thinking", failed: this.why, idle: "Ready", asleep: "" }[status];
        return { status, line, ask, waiting: [...this.sent, ...this.letters].map((l) => l.id), stuck: this.stuck, needs: this.setting ? "terminal" : this.out ? "sign-in" : null, terminal: true, permissions: this.permissions };
    }
    /** Something should have arrived by now, or it should have started. */
    private get stuck(): boolean {
        if (this.asked || this.setting || this.ended) return false;
        if (!this.ready) return Date.now() - this.began > pace.start;
        return this.halfTyped ? this.letters.length > 0 : !this.tools.size && this.sent.some((l) => Date.now() - l.sent > pace.late);
    }

    // ---------- the beginning ----------

    // Some programs ask a question before they start. Whether they can trust the folder: in the assistant's own, that Agorable
    // made for it, the answer is yes. Anything else is for the user to say.
    private async begin(): Promise<void> {
        while (!this.ready && !this.ended) {
            if (await this.dialog()) await wait(1200);
            await wait(250);
        }
    }
    private choosing = false;
    /** Whether there's a question on its screen that no hook has told about. The user gets it, and their answer is picked there. */
    private async dialog(): Promise<boolean> {
        if (this.choosing || this.asked) return true;
        const screen = await this.terminal.look();
        if (this.ended) return false;
        if (this.harness.setup(screen)) { this.sets(); return true; }
        const g = this.harness.gate(screen);
        if (!g || this.asked || this.choosing) return false;
        // (that's one more thing to set up, and the user is there already)
        if (this.setting && g.what === "other") return true;
        this.choosing = true;
        try {
            const yes = g.options.findIndex((o) => /^yes\b/i.test(o));
            let pick = yes;
            if (g.what === "other" || yes < 0) pick = await this.wants({ kind: "choice", what: "A question from the program it runs on", detail: g.detail, always: false, options: g.options });
            else if (g.what === "unchecked" || !this.trusted) {
                const q = g.what === "trust" ? { what: "Work in this folder", detail: this.who.folder ?? g.detail } : { what: "Never ask", detail: "Nothing is asked, and nothing is checked" };
                if (await this.wants({ kind: g.what, ...q, always: false }) !== 0) { this.stop(); return true; }
            }
            if (pick >= 0) await this.pick(g, pick);
        } finally { this.choosing = false; }
        this.doors.changed();
        void this.pump();
        return true;
    }
    /** The user has something to do in its terminal. It's followed until that's over. */
    private sets(): void {
        if (this.setting) return;
        this.setting = true;
        this.doors.changed();
        let seen = Date.now();
        const over = (): void => { clearInterval(still); if (this.setting) { this.setting = false; this.doors.changed(); } };
        const still = setInterval(() => void this.terminal.look().then((screen) => {
            if (this.ended || !this.setting) return over();
            if (this.harness.setup(screen)) { seen = Date.now(); return; }
            // (between two of its screens there may be nothing for a moment; and before it has started, there's more to come)
            if (!this.ready || Date.now() - seen < 1500) return;
            this.halfTyped = false;
            if (this.out && !this.harness.out(screen)) { this.out = false; this.why = ""; this.letters.unshift(...this.missed.splice(0)); }
            over();
            void this.pump();
        }), 400);
    }
    /** Begins to sign in, where the program does that: in its terminal, with the user. */
    async signIn(): Promise<void> {
        if (!this.ready || this.busy || this.setting) return;
        this.deliver({ id: `sign-in:${randomUUID()}`, text: this.harness.signIn, how: "type", proof: this.harness.signIn });
        for (let left = 20; left && !this.setting && !this.ended; left--) { await wait(300); await this.dialog(); }
    }
    /** The number of the option that was picked. For a yes or no, 0 is yes. -1: it was answered in the terminal. */
    private wants(q: Omit<Ask, "id">): Promise<number> {
        this.setting = false;
        return new Promise((done) => {
            const one = this.ask(q, (a) => { clearInterval(still); done(typeof a === "number" ? a : a === "no" ? 1 : 0); });
            const still = setInterval(() => { if (this.ended) { clearInterval(still); done(-1); return; } void this.terminal.look().then((s) => { if (!this.ended && this.harness.gate(s)) return; clearInterval(still); this.drop(one); done(-1); }); }, 1000);
        });
    }
    // Enter picks whatever the cursor is on, and that may well be "No, exit". So it only comes once the cursor is seen on the
    // right one.
    private async pick(asked: Gate, option: number): Promise<void> {
        for (let left = 40; left && !this.ended; left--) {
            const g = this.harness.gate(await this.terminal.look());
            if (g?.what !== asked.what || g.detail !== asked.detail || g.options[option] !== asked.options[option]) return;
            // (a question that has just come up may not listen yet: then it's still there, and that's done again)
            if (g.at === option) { this.terminal.write(this.harness.keys.enter); await wait(500); continue; }
            this.terminal.write(g.at < option ? this.harness.keys.down : this.harness.keys.up);
            await wait(200);
        }
    }

    // ---------- what's on its way ----------

    deliver(letter: Letter): void {
        this.letters.push(letter);
        this.doors.changed();
        void this.pump();
    }
    /** It has read that some other way. */
    forget(ids: string[]): void {
        this.letters = this.letters.filter((l) => !ids.includes(l.id));
        this.doors.changed();
    }
    /** What should have arrived is sent again. */
    again(): void {
        this.letters.unshift(...this.sent.map(({ sent: _, ...l }) => l));
        this.sent = [];
        this.doors.changed();
        void this.pump();
    }

    // Once in a while (one message in about 180, when it was tried), Claude Code takes a message right after the end of a turn,
    // and nothing comes of it. Its receipt is quick, so when there's none and it does nothing, that's sent again: once, and
    // after that the user is told.
    private async lost(): Promise<void> {
        const long = Math.min(pace.late, Math.max(pace.lost, 2 * this.took)), quiet = (): boolean => this.ready && !this.ended && !this.busy && !this.pumping && this.mayType && this.sent.some((l) => !l.twice && Date.now() - l.sent > long);
        if (!quiet() || this.harness.busy(await this.terminal.look()) || !quiet()) return;
        this.sent = this.sent.map((l) => ({ ...l, twice: true }));
        this.again();
    }

    // (what it would change in Agorable, or whom it would wake up, is Agorable's question: it isn't on that screen)
    private get asked(): boolean { return this.asks.some((a) => a.ask.kind !== "wake" && a.ask.kind !== "change"); }
    /** Whether it has asked for something in Agorable, and the user hasn't said anything yet. */
    get wondering(): boolean { return this.asks.some((a) => a.ask.kind === "wake" || a.ask.kind === "change"); }
    private get mayType(): boolean { return !this.asked && !this.setting && !this.choosing && !this.tools.size && !this.halfTyped; }

    // One after the other, in the order they came.
    private async pump(): Promise<void> {
        if (this.pumping) return;
        this.pumping = true;
        try {
            for (let l = this.letters[0]; l && this.ready && !this.ended; l = this.letters[0]) {
                if (l.how === "push" && !this.push) l.how = "type";
                if (l.how === "type") {
                    if (!this.mayType) break;   // (as soon as it can be: see hook)
                    if (await this.dialog() || !this.mayType || this.letters[0] !== l) continue;
                }
                this.letters.shift();
                // (a command of the program's own has no receipt)
                if (!(l.how === "type" && /^\/\w/.test(l.text))) this.sent.push({ ...l, sent: Date.now() });
                if (l.how === "type") { await this.type(l.text); void this.entered(l); }
                else try { await this.push!(l.text); } catch {
                    this.sent = this.sent.filter((s) => s.id !== l.id);
                    this.letters.unshift({ ...l, how: "type" });
                }
                this.doors.changed();
            }
        } finally { this.pumping = false; }
    }
    // When the computer is slow, the Enter after what's typed can come before its box listens to it: the text is in there, and
    // stays. It only takes another one.
    private async entered({ id, text }: Letter): Promise<void> {
        const there = (): boolean => !this.ended && !this.busy && this.mayType && this.sent.some((l) => l.id === id);
        for (let i = 0; i < 6; i++) {
            await wait(pace.enter);
            if (!there()) return;
            if (this.typing || !this.harness.holds(await this.terminal.look(), text) || !there() || this.typing) continue;
            this.terminal.write(this.harness.keys.enter);
        }
    }
    private async type(text: string): Promise<void> {
        let done = (): void => {};
        this.typing = new Promise((r) => { done = r; });
        // (pasted, so that a new line in it isn't an Enter)
        this.terminal.write(`\x1b[200~${text.replaceAll("\x1b", "")}\x1b[201~`);
        await wait(150);
        this.terminal.write(this.harness.keys.enter);
        await wait(250);
        this.typing = null;
        done();
    }

    // ---------- what it tells ----------

    async hook(event: string, body: Record<string, unknown>, gone: AbortSignal): Promise<unknown> {
        const r = this.harness.report(event, body);
        this.permissions = this.harness.permissions(body) ?? this.permissions;
        this.talk = this.harness.session(body) ?? this.talk;
        switch (r.is) {
            case "ready":
                this.push = r.push;
                // (its box needs a moment before it takes anything)
                this.took ||= Date.now() - this.began;
                if (!this.ready) setTimeout(() => { this.ready = true; this.setting = false; this.halfTyped = false; this.asks = this.asks.filter((a) => a.ask.kind !== "tool"); this.doors.changed(); void this.pump(); }, 400);
                break;
            case "read": {
                const text = flat(r.text), here = this.sent.filter((l) => text.includes(flat(l.proof)));
                this.sent = this.sent.filter((l) => !here.includes(l));
                if (here.length) this.doors.got(here.map((l) => l.id));
                if (!this.busy) { this.did = []; this.turn = []; }
                this.busy = true;
                this.out = false;
                this.why = this.doing = "";
                this.turn.push(...here.filter((l) => l.direct));
                if (here.some((l) => l.direct)) this.owed = true;
                break;
            }
            case "tool":
                while (this.typing) await this.typing;
                this.tools.set(r.id, r.what);
                if (r.what) { this.doing = r.what; this.did.push(r.what); }
                break;
            case "tool-over":
                this.tools.delete(r.id);
                if (!this.tools.size) this.doing = "";
                void this.pump();
                break;
            case "writes":
                // (the end of a message may come after the end of the turn, which had all of it already)
                if (r.id === this.wrote?.id) break;
                if (this.writing?.id !== r.id) {
                    // (with nothing but a dot, it says that it has nothing to add: what came before is its answer then)
                    this.dot = { id: r.id, text: (this.dot?.id === r.id ? this.dot.text : "") + r.text };
                    if (isDot(this.dot.text)) break;
                    if (this.writing) this.settle(true);
                    this.writing = { id: r.id, text: this.dot.text, did: this.did.splice(0) };
                } else this.writing.text += r.text;
                this.doors.writing?.(this.writing);
                break;
            case "blocked": {
                const at = this.did.lastIndexOf(this.tools.get(r.id) ?? "");
                if (at >= 0) this.did.splice(at, 1);
                this.tools.delete(r.id);
                if (!this.tools.size) this.doing = "";
                this.doors.blocked(r.what, r.detail, r.why);
                void this.pump();
                break;
            }
            case "asks": {
                // (some questions answer themselves after two minutes, and the user may be longer than that)
                const calm = setInterval(() => { if (this.ended) { clearInterval(calm); return; } void this.terminal.look().then((s) => { if (this.asked && this.harness.hurries(s)) this.terminal.write(this.harness.keys.down + this.harness.keys.up); }); }, pace.calm);
                const said = await new Promise<Answer | number | null>((done) => {
                    const one = this.ask({ kind: "tool", what: r.what, detail: r.detail, always: r.always, ...(r.change ? { change: r.change } : {}) }, done);
                    // (answered in the terminal: nobody waits for an answer from here any more)
                    gone.addEventListener("abort", () => { this.drop(one); done(null); }, { once: true });
                });
                clearInterval(calm);
                if (said === "no") this.tools.clear();
                return said === null ? null : r.reply(typeof said === "number" ? "yes" : said);
            }
            case "done": case "failed": case "stopped": {
                // (not every program tells what it writes as it comes, and what it wrote last is the end of it for all of them)
                if (r.is === "done" && !this.writing && !isDot(r.last) && r.last.trim() !== this.wrote?.text) this.writing = { id: randomUUID(), text: r.last, did: this.doors.wrote ? this.did.splice(0) : [] };
                this.settle(false, r.is === "done" ? r.last : "");
                const { did, owed } = this;
                this.busy = false;
                this.doing = "";
                this.did = [];
                this.owed = false;
                this.tools.clear();
                this.asks = this.asks.filter((a) => a.ask.kind !== "tool");
                if (r.is === "failed") { this.why = r.why; this.out = !!r.out; if (r.out) this.missed.push(...this.turn.map((l) => ({ ...l, twice: false }))); this.doors.failed(r.why); }
                if (r.is === "done") this.doors.done(r.last, did, owed);
                if (r.is === "stopped") this.doors.stopped?.();
                // (one that has asked for something hears what the user says first)
                if (this.sleepy && !this.wondering) this.stop(true);
                void this.pump();
                break;
            }
        }
        this.doors.changed();
        return null;
    }
    /** What it was writing is all there now. */
    private settle(more: boolean, whole = ""): void {
        const w = this.writing, text = (whole.trim().length > (w?.text.trim().length ?? 0) ? whole : w?.text ?? "").trim();
        this.writing = null;
        if (!w) return;
        this.wrote = { ...w, text };
        if (text) this.doors.wrote?.(this.wrote, more);
    }
    /** It said something to the user. What it had done until then goes with it. */
    spoke(): string[] {
        this.owed = false;
        return this.did.splice(0);
    }

    // ---------- questions ----------

    ask(what: Omit<Ask, "id">, answer: (a: Answer | number) => void): Ask {
        const ask = { id: randomUUID(), ...what };
        this.asks.push({ ask, answer });
        this.doors.changed();
        return ask;
    }
    answer(id: string, a: Answer | number): Ask | null {
        const one = this.asks.find((x) => x.ask.id === id);
        if (!one) return null;
        this.drop(one.ask);
        one.answer(a);
        return one.ask;
    }
    private drop(ask: Ask): void {
        this.asks = this.asks.filter((x) => x.ask !== ask);
        this.doors.changed();
        void this.pump();
    }

    // ---------- its terminal ----------

    watch(on: boolean): void { this.terminal.watch(on); }
    size(cols: number, rows: number): void { this.terminal.size(cols, rows); }
    /** The user types there. What they began and haven't sent isn't to be mixed with a message. */
    input(data: string): void {
        this.terminal.write(data);
        if (/[\r\x03\x15]|^\x1b$/.test(data)) this.halfTyped = false;
        else if (/^(\x1b\[200~|[^\x00-\x1f\x7f])/.test(data)) this.halfTyped = true;
        if (!this.halfTyped) void this.pump();
    }

    /** Stops what it's doing, and it stays awake. */
    interrupt(): void { if (this.busy) this.terminal.write(this.harness.keys.stop); }

    // ---------- the end ----------

    /** again: what the user has just written to it, and that it hasn't read, wakes it up again. */
    stop(again = false): void {
        if (this.stopping) return;
        this.stopping = true;
        this.resumes = again;
        this.terminal.kill();
        // (one that doesn't listen isn't waited for)
        setTimeout(() => this.exit(null), 3000).unref();
    }
    private exit(why: string | null): void {
        if (this.ended) return;
        this.ended = true;
        clearInterval(this.clock);
        this.asks = [];
        this.settle(false);
        this.doors.over(this.stopping ? null : why, [...this.sent.map(({ sent: _, ...l }) => l), ...this.letters], this.resumes);
    }
}
