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
//
// Not all programs tell everything with their hooks. For those that don't, their screen is looked at while they work, and what
// they write down is read as it comes (see watches).
//
// And with some, nothing of that is needed: they have a server that Agorable joins, or they're spoken to on their input and output,
// and all of it goes through there (see joins).
//
// When Agorable goes away without having been quit, most of these programs go on (see host/keeper.ts). So whatever is known about one
// is kept where the next Agorable finds it, each time that it changes, and that one goes on with it as if nothing had happened.

import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import type { Runs } from "../shared/runs.ts";
import type { Answer, Ask, Context, Live, Permissions, Saying } from "../shared/types.ts";
import type { Behind, Gate, Harness, Inbox, Joined, Launch, Link, On, Report, Seen, Served, Way } from "./harness.ts";
import type { From } from "./handover.ts";
import type { Up } from "./home.ts";
import { inShort, paste, plain, short, typing, unhidden } from "./running.ts";
import type { Heard, Hears, Spoken } from "./running.ts";
import type { Tool } from "./server.ts";
import type { Ears, Terminal, Terminals } from "./terminals.ts";

export interface Letter {
    /** What it's called outside of here, to say whether it has arrived. */
    id: string;
    text: string;
    how: "type" | "push";
    /** What shows, in what the model got, that this is in it. */
    proof: string;
    /** The user wrote it to this assistant, who owes them an answer. */
    direct?: boolean;
    /** What in there they have from somewhere else, and only pasted. */
    pasted?: string[];
    /** It has already been sent a second time. */
    twice?: boolean;
}
/** along: what happened before went with it, in front of it. */
interface Sent extends Letter { sent: number; along?: boolean }
const unsent = ({ sent: _, along: __, ...l }: Sent): Letter => l;

export interface Doors {
    /** Its status, its question or what waits for it changed. */
    changed(): void;
    /** What happened in its conversation, when it was on another program until now: in as many messages as it takes. size: of what it gets
     *  along with that, in bytes. */
    brings?(from: From, size: number): Promise<string[]>;
    /** A turn is over. last: what it wrote at the end. owed: the user wrote to it, and it didn't say anything to them. */
    done(last: string, did: string[], owed: boolean): void;
    /** starts: what has to be started first, when that's all there is to it. */
    failed(why: string, starts?: string | null): void;
    /** What's in the way of the model it asks, when that one isn't on its program's own plan: the program doesn't know who that is. */
    trouble?(): { text: string; starts: string | null } | null;
    data(data: string, whole: boolean): void;
    /** Those have been read. */
    got(ids: string[]): void;
    /** Those had been read, and nothing came of it: nobody's signed in, or nothing runs its model. */
    missed(letters: Letter[]): void;
    /** The program said no by itself to something it wanted to do. */
    blocked(what: string, detail: string, why: string): void;
    /** In a chat: what it's writing, all of it so far. */
    writing?(s: Saying): void;
    /** In a chat: it has written that. more: it went on with something else, so that isn't its answer. */
    wrote?(s: Saying, more: boolean): void;
    /** The user stopped it halfway. */
    stopped?(): void;
    /** They chose another model in its terminal, or it's told now which one it runs on. */
    runs?(on: On): void;
    /** They said no to that, and the program left everything there, without a word to its model. */
    refused?(what: string): void;
    /** The program found words for what this is about. */
    titled?(title: string): void;
    /** Somebody has signed in there, as far as it can tell. */
    signed?(): void;
    /** Nothing runs any more. why: when nobody asked for that. left: what never reached it. again: that's for its next start,
     *  because it was only going to sleep. back: it's to start at once, and to go on where it was. */
    over(why: string | null, left: Letter[], again: boolean, back: boolean): void;
    /** What whoever goes on with it has to know, each time that it may have changed. Null: nobody can. */
    keeps?(what: Kept | null): void;
}
const NOBODY: Doors = { changed: () => {}, done: () => {}, failed: () => {}, data: () => {}, got: () => {}, missed: () => {}, blocked: () => {}, over: () => {} };

/** Something that it has asked for in Agorable, as it did: so it can be asked for again (see Agora.call). */
export interface Again { tool: string; args: Record<string, unknown> }
/** What's known of one that runs. is: those below, by their names. joined: for one that has a server, or that's spoken to (see Link.keeps).
 *  heard: how far that one was listened to until then. */
export interface Kept { key: string; is: Record<string, unknown>; tools: [string, string | null][]; may: [string, Seen][]; theirs: string[]; wants: Again[]; joined: Joined | null; heard?: Heard }
/** (Whoever adds something to a session says whether that's part of it. There's a test for that) */
export const KEPT = ["file", "did", "boxed", "undecided", "sleepy", "slept", "parting", "stale", "chosen", "servers", "told", "warned", "turns", "given", "called", "from", "trusted", "level", "permissions", "resumes", "back", "busy", "owed", "why", "out", "fresh", "missed", "unheard", "turn", "doing", "since", "context", "inbox", "letters", "sent", "twice", "ran", "behind", "batch", "writing", "wrote", "dot", "log", "words", "halted", "refused", "wrong", "half", "began", "took", "env", "cwd"];
/** How long that may wait, in milliseconds. (What one of its hooks tells doesn't: it's kept before that's answered) */
const SOON = 100;

/** How long it takes to worry, in milliseconds. (Shorter in some tests.) */
export const pace = { look: 5000, lost: 4000, enter: 800, soon: 1500, late: 20_000, start: 30_000, calm: 3000, watch: 400, written: 1000, decided: 30_000 };
/** One that couldn't go on with a session tries again after so long: its program may be in the middle of an update. */
export const ONCE_MORE = [2500, 10_000];
/** Unless it says that there's no such session any more. */
export const isGone = (why: string): boolean => /\bno\b[^.:]{0,40}\b(conversation|session|thread|rollout)\b|\b(conversation|session|thread|rollout)\b[^.]{0,80}\b(not found|unknown|expired|missing|(isn't|is not|doesn't|does not|wasn't|was not|couldn't be|could not be) (there|exist|found))\b|\bcan't go on with a conversation\b/i.test(why);
/** How many times in a row its screen may look the same while it works. (With its animations off, Claude Code stands still for up to
 *  ten seconds before it begins to count them) */
const STILL = 15;
/** For how long something that was sent twice may still come a second time. */
const LATE_TWICE = 60_000;
/** Nobody has read what a tool said and begun to answer in less than that. */
const THINKS = 300;
/** How it says that it has nothing to say. */
export const isDot = (text: string): boolean => /^[.\s]*$/.test(text);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** What begins with "!" is run in the program's own shell, as in its terminal: without a question, and without a receipt. So it's
 *  never typed a second time. (Where nothing is typed, those are words like any others) */
const forShell = (l: Letter): boolean => l.how === "type" && l.text.startsWith("!");
/** On a screen, a long line is cut anywhere, and what has no form isn't there. */
const squash = (s: string): string => s.replace(/[\s\p{C}]+/gu, "");
/** Whether that's still the question that was asked. */
const same = (now: Gate, asked: Gate): boolean => now.what === asked.what && now.options.length === asked.options.length && squash(now.detail) === squash(asked.detail);

export class Session {
    readonly key: string;
    /** Whose it is, the folder it works in when that's one of the user's, and which of its conversations it's in. */
    readonly who: { id: string; folder: string | null; chapter?: string };
    /** What it did in this turn. */
    did: string[] = [];
    /** It asked to go to sleep once this turn is over. */
    sleepy = false;
    /** When something was last said in the conversation that it goes on with after it slept, until the user has written to it there. */
    slept: number | null = null;
    /** The user is somewhere else by now: once it has read that, and done what it says, it goes to sleep, whether it says so or not. */
    private parting: string | null = null;
    /** Something else was chosen for it meanwhile: it starts again with that once this turn is over, and goes on where it was. gently: and
     *  once nothing of its own goes on in the background, because that would end with it. */
    private stale: boolean | "gently" = false;
    /** What it was started with, and what it says about that itself. */
    chosen: Runs;
    /** Which servers of the library, and as they were then. */
    servers = "";
    told: On = {};
    /** It knows by now that what it has left going ends when it does. */
    warned = false;
    /** How many turns came to an end by themselves. */
    turns = 0;
    /** The program's own name for this session, to go on with it another time. One in which nothing was said yet can't be found again:
     *  until then, it's the one that it was started with. */
    get talk(): string | null { return this.fresh ? this.given : this.called ?? this.given; }
    private given: string | null;
    private called: string | null = null;
    /** Where its conversation was until now, for as long as it hasn't read what happened there. That goes along with the first thing that it
     *  gets. brought: the same, in words, once that's needed. */
    private from: From | null;
    private brought: string[] | null = null;

    private harness: Harness;
    private terminal: Terminal;
    private doors: Doors;
    private trusted: boolean;
    private trust: () => void;
    /** How much it asks: what it was started with, and what it says about that itself. */
    private level: Permissions;
    private permissions: Permissions;
    private ready = false;
    private ended = false;
    private stopping = false;
    private resumes = false;
    private back = false;
    private busy = false;
    private owed = false;
    private why = "";
    /** Its screen is for the user: it's being set up, or somebody signs in there. */
    private setting = false;
    /** They're signing in somewhere else, where it has opened that. */
    private elsewhere = false;
    /** Nobody's signed in, and this is what it couldn't answer because of that. fresh: it hasn't read anything yet. */
    private out = false;
    private fresh = true;
    private missed: Letter[] = [];
    /** What its model couldn't answer, because nothing runs that. */
    private unheard: Letter[] = [];
    private turn: Letter[] = [];
    private doing = "";
    private inbox: Inbox | null = null;
    /** The way to it, for one that has a server or that's spoken to. */
    private link: Link | null = null;
    /** Whether it's one of those, also before it's joined. */
    private served: boolean;
    /** The program itself, for one that's spoken to. */
    private spoken: Spoken | null = null;
    /** Whether it has a terminal of its own. */
    private screen: boolean;
    /** Starts its terminal again, if it's shown. */
    private anew: () => void = () => {};
    /** Has the user do something in a terminal. Resolves to how that ended, and to what was on its screen then. */
    private lends: (how: Launch) => Promise<{ code: number; last: string }> = () => Promise.reject(new Error("It has a terminal of its own."));
    private letters: Letter[] = [];
    private sent: Sent[] = [];
    /** What was sent a second time, and has arrived. When the program was only slow, the other one comes as well. */
    private twice: Sent[] = [];
    /** What runs, and how it was put in what it did. When the last of those was over. And when those that were asked for together
     *  began, with how much it had done before. */
    private tools = new Map<string, string | null>();
    private ran = 0;
    /** Those of them that may still come with a question, and since when: nothing is typed meanwhile, or that could be its answer. by: who
     *  helps it with that, and nothing for itself. */
    private undecided: { id: string; by: string; at: number }[] = [];
    /** When its turn began. */
    private since = 0;
    /** How full its context is, and when that's looked up again. */
    private context: Context | null = null;
    private later: NodeJS.Timeout | undefined;
    /** What it has left going when its last turn was over. */
    private behind: Behind[] = [];
    private batch: { at: number; did: number } | null = null;
    private asks: { ask: Ask; answer: (a: Answer | number) => void; again?: Again | undefined; by?: string | undefined }[] = [];
    /** How many of its hooks wait for the user now. */
    holds = 0;
    /** What it's writing now, and the last thing it wrote before that. */
    private writing: Saying | null = null;
    private wrote: Saying | null = null;
    /** One that begins, and that's nothing but a dot so far. */
    private dot: { id: string; text: string } | null = null;
    /** The file where it writes down what it does, and how far that has been read. */
    private log: { file: string; at: number } | null = null;
    private reading: Promise<void> = Promise.resolve();
    /** What it wrote last in this turn, as it's written down there. Null: nothing since the last thing it did. */
    private words: string | null = null;
    /** What was on its screen while it worked, how often it was the same, and since when it has moved again. frozen: that was too often. */
    private lately = { screen: "", same: 0, moved: 0 };
    private frozen = false;
    /** When the user has typed there last. */
    private typed = 0;
    /** What runs, and may ask something on its screen. */
    private may = new Map<string, Seen>();
    private watching = false;
    /** It was told to stop, or that it can't do that, and not every program says that it has stopped then. here: by the user. there:
     *  that's what it has written down, and it may be about a no. (The key that stops it may also have closed something in its
     *  terminal: whatever it does after that takes this back) */
    private halted: "here" | "there" | null = null;
    private refused = "";
    /** Something went wrong, for one that only writes that down. */
    private wrong: Extract<Report, { is: "failed" }> | null = null;
    private ending: Promise<void> | null = null;
    /** The program that it was started with. (Empty: that was an Agorable that didn't write this down) */
    file = "";
    private env: Record<string, string> = {};
    /** Where it was started. */
    private cwd = "";
    /** What the user has begun to type in its terminal, and hasn't sent. */
    private half = "";
    private typing: Promise<void> | null = null;
    private pumping = false;
    private began = Date.now();
    /** How long it took to be there: on a computer that has a lot to do, everything else takes longer too. */
    private took = 0;
    private clock: NodeJS.Timeout;
    /** Agorable is about to go, and this one stays. */
    private leaving = false;
    private keeping: NodeJS.Timeout | null = null;

    /** talk, from: where it was in its conversation, on this program or on another one. trusted: whether its folder is Agorable's own, or one that the user has agreed to before, so that nobody has to be asked about
     *  it. trust: they do now. tools: what it finds on Agorable's server. was: it runs already, and that's what was known of it. */
    constructor(who: Session["who"], harness: Harness, terminals: Terminals, launch: (key: string) => Launch & { served?: Served }, { chosen, servers, trusted, trust, tools, talk = null, from = null, was = null }: { chosen: Runs & { permissions: Permissions }; servers: string; trusted: boolean; trust: () => void; tools: () => Tool[]; talk?: string | null; from?: From | null; was?: Kept | null }, doors: Doors) {
        this.who = who;
        this.harness = harness;
        this.chosen = chosen;
        if (!was) this.servers = servers;
        this.level = this.permissions = chosen.permissions;
        this.trusted = trusted;
        this.trust = trust;
        this.given = talk;
        this.from = from;
        this.doors = { ...doors, changed: () => { this.keepSoon(); doors.changed(); } };
        this.key = was?.key ?? randomUUID();
        if (was) Object.assign(this, was.is, { tools: new Map(was.tools), may: new Map(was.may), theirs: new Set(was.theirs) });
        const { served, ...how } = was ? { file: this.file, args: [], cwd: this.cwd, env: this.env, ...(was.joined ? { served: harness.again!(was.joined, { cwd: this.cwd, env: this.env, tools }) } : {}) } : launch(this.key), ears: Ears = {
            data: (d, whole) => doors.data(d, whole),
            title: (t) => { const about = harness.title(t); if (about) doors.titled?.(about); },
            // (one that has never got as far as listening usually says why)
            exit: (code, why, last) => { const end = !this.ready && short((last ?? "").split("\n").filter((l) => l.trim()).slice(-4).join(" "), 300); this.exit(why ?? `${harness.info.program} ended by itself${code ? ` (code ${code})` : ""}${end ? `: ${end}` : "."}`); },
        };
        this.file = how.file;
        this.env = how.env;
        this.cwd = how.cwd;
        this.screen = !served || !!served.at;
        this.served = !!served;
        this.terminal = served ? this.joins(terminals, how, served, ears, !!was) : was ? terminals.take(this.key, ears, `${harness.info.program} isn't there any more.`) : trusted ? terminals.start(this.key, how, ears) : this.waits((size) => terminals.start(this.key, launch(this.key), ears, ...size));
        this.clock = setInterval(() => { doors.changed(); void this.lost(); void this.moves(); if (this.ready && (!this.busy || this.harness.boxed)) void this.dialog(); void this.pump(); }, pace.look);
        if (was) this.wasAlone(); else if (!served) void this.begin();
    }
    /** It has gone on by itself for a while. */
    private wasAlone(): void {
        const now = Date.now();
        this.sent = this.sent.map((l) => ({ ...l, sent: now }));
        // (one that has to be joined again is there once it is)
        if (this.served) { this.began = now; this.took = 0; return; }
        this.ready = true;
        for (const l of this.sent) if (l.how === "type" || !this.push) void this.entered(l);
        // (what's asked on its screen is still there)
        if (this.busy) void this.watches(); else void this.dialog();
        void this.pump();
    }
    private get kept(): Kept | null {
        const joined = this.link?.keeps?.() ?? null, me = this as unknown as Record<string, unknown>;
        if (!this.ready || this.stopping || this.ended || this.served && !joined) return null;
        return { key: this.key, is: Object.fromEntries(KEPT.map((k) => [k, me[k]])), tools: [...this.tools], may: [...this.may], theirs: [...this.theirs], wants: this.asks.flatMap((a) => a.again ?? []), joined, ...(this.spoken?.heard ? { heard: this.spoken.heard } : {}) };
    }
    private keepSoon(): void { this.keeping ??= setTimeout(() => this.keepNow(), SOON).unref(); }
    private keepNow(): void {
        if (this.keeping) clearTimeout(this.keeping);
        this.keeping = null;
        this.doors.keeps?.(this.kept);
    }
    /** Agorable goes, and this one goes on without it. False: it can't. */
    async leave(): Promise<boolean> {
        this.leaving = true;
        // (what's typed is typed to its end, and what it wrote last may be just about to be read)
        for (let left = 40; left && !this.ended && (this.typing || this.pumping || this.ending); left--) await wait(50);
        if (!this.kept) { this.leaving = false; return false; }
        this.keepNow();
        this.ended = true;
        this.doors = NOBODY;
        clearInterval(this.clock);
        return true;
    }

    /** Writes to it without its terminal, if it can take that. */
    private get push(): ((text: string) => Promise<void>) | null { const { inbox, harness } = this; return inbox && harness.push ? (text) => harness.push!(inbox, text) : null; }
    /** Whether that's on its way to it, or read in this turn. */
    knows(id: string): boolean { return [this.letters, this.sent, this.turn, this.missed, this.unheard].some((all) => all.some((l) => l.id === id)); }
    /** Whether it would go on without Agorable. */
    get stays(): boolean { return !!this.kept; }
    /** What it's writing now. */
    get saying(): Saying | null { return this.writing; }
    /** Whether it ever got as far as listening. (One that's joined may have been lost since) */
    get listened(): boolean { return this.ready || !!this.link && this.took > 0; }
    get working(): boolean { return this.busy; }
    /** Where it is, to go on with that another time. */
    get up(): Up { return { on: this.on, talk: this.talk, ...(this.who.chapter === undefined ? {} : { chapter: this.who.chapter }), cwd: this.cwd, ...(this.from ? { from: this.from } : {}), busy: this.busy || this.wondering, ...(this.behind.length ? { behind: this.behind.filter((b) => !b.keeps).map((b) => b.what) } : {}) }; }
    /** What it runs on. */
    get on(): string { return this.harness.info.id; }
    get program(): string { return this.harness.info.program; }
    /** The user has said that it never has to ask. (What it says about itself can take that back. But anything that runs there can
     *  say the opposite in its name, so that gives it nothing) */
    get free(): boolean { return this.level === "never" && this.permissions === "never"; }
    /** How much it asks now. The user can change that in its terminal too. */
    get asking(): Permissions { return this.permissions; }
    get live(): Omit<Live, "model" | "effort" | "permissions"> {
        const ask = this.asks[0]?.ask ?? null;
        const status = ask || this.setting || this.elsewhere || this.frozen ? "asking" : !this.ready ? "starting" : this.busy ? (this.doing ? "working" : "thinking") : this.why ? "failed" : "idle";
        const line = { asking: ask ? "Needs your OK" : this.setting ? "Needs an answer" : this.frozen ? "May need an answer" : "Signing in", starting: "Waking up", working: this.doing, thinking: "Thinking", failed: this.why, idle: "Ready", asleep: "" }[status];
        const at = this.doing ? this.did.lastIndexOf(this.doing) : -1;
        return { status, line, did: this.busy ? this.did.filter((_, i) => i !== at) : [], ask, waiting: [...this.sent, ...this.letters].map((l) => l.id), stuck: this.stuck, behind: this.behind.map((b) => b.what), since: (this.busy && this.since) || null, context: this.context, needs: this.setting ? "terminal" : this.elsewhere ? "browser" : this.out ? "sign-in" : this.frozen ? "look" : null, terminal: this.screen || this.setting };
    }
    /** Something should have arrived by now, or it should have started. */
    private get stuck(): boolean {
        if (this.asked || this.setting || this.elsewhere || this.frozen || this.ended) return false;
        if (!this.ready) return Date.now() - this.began > pace.start;
        // (one that's joined has it, and reads it as soon as it can)
        if (this.link && this.busy) return false;
        return this.halfTyped ? this.letters.length > 0 : !this.tools.size && this.sent.some((l) => !this.shells(l) && Date.now() - l.sent > pace.late);
    }
    private shells(l: Letter): boolean { return !this.served && forShell(l); }

    // ---------- the beginning ----------

    /** Nothing is started in a folder before the user has said that it can be trusted: what's in there may have a program do anything as soon
     *  as it looks. Some ask about that themselves, but not when they trust a folder that it's in, and then whoever made this one could answer
     *  all that they'd ask in there. (In an assistant's own, that Agorable made for it, there's nobody else to trust) */
    private async mayStart(): Promise<boolean> {
        if (this.trusted) return true;
        const yes = await new Promise<Answer | number>((done) => this.ask({ kind: "trust", what: "Trust this folder", detail: this.who.folder ?? this.cwd, always: false }, done));
        if (yes !== "yes" && yes !== 0) { this.stop(); return false; }
        this.trusted = true;
        this.trust();
        this.began = Date.now();
        return !this.ended;
    }
    /** Its terminal, once it may start. Until then there's nothing in there. */
    private waits(starts: (size: [number, number]) => Terminal): Terminal {
        let it: Terminal | null = null, shown = false, size: [number, number] = [110, 34];
        void (async () => {
            await null;
            if (!await this.mayStart()) return;
            try { it = starts(size); } catch (err) { this.exit(err instanceof Error ? err.message : String(err)); return; }
            if (shown) it.watch(true);
        })();
        return {
            write: (data) => it?.write(data),
            size: (cols, rows) => { size = [cols, rows]; it?.size(cols, rows); },
            look: async () => (await it?.look()) ?? "",
            watch: (on) => { shown = on; it?.watch(on); },
            kill: () => { if (it) it.kill(); else setImmediate(() => this.exit(null)); },
        };
    }
    // Some programs ask something before they start. Whether they can trust the folder is known by then. Anything else is between them and the user.
    private async begin(): Promise<void> {
        let was = "", since = Date.now();
        while (!this.took && !this.ended) {
            const screen = await this.terminal.look();
            if (screen !== was) { was = screen; since = Date.now(); }
            if (await this.dialog()) await wait(1200);
            // (something's there, and it doesn't go on: whatever that is, they can see it)
            else if (this.harness.boxed && screen.trim() && Date.now() - since > pace.look) this.sets();
            else if (this.harness.rests?.(await this.terminal.look())) {
                const wrong = await this.harness.prepare?.({ look: () => this.terminal.look(), write: (keys) => this.terminal.write(keys), wait }, this.permissions);
                if (wrong) return this.exit(wrong);
                this.starts();
            }
            await wait(250);
        }
    }
    /** It's there. (Its box needs a moment before it takes anything) */
    private starts(): void {
        if (this.took) return;
        this.took = Math.max(1, Date.now() - this.began);
        if (this.link) { this.ready = true; this.doors.changed(); void this.pump(); return; }
        setTimeout(() => { this.ready = true; this.setting = false; this.half = ""; this.asks = this.asks.filter((a) => a.ask.kind !== "tool"); this.doors.changed(); void this.pump(); }, 400);
    }
    private choosing = false;
    /** Its own box has been there. From then on, nothing else belongs on its screen without it. */
    private boxed = false;
    /** Whether what's there is for the user. */
    private forThem(screen: string): boolean {
        if (this.harness.boxed?.(screen)) { this.boxed = true; return false; }
        return this.boxed && !!screen.trim() || this.harness.setup(screen) || this.harness.gate(screen)?.what === "other";
    }
    /** The same, and not only for a moment: it draws its screen anew now and then, and what a hook has told about goes away once that's
     *  answered. */
    private async lasts(screen: string): Promise<boolean> {
        for (let left = 3; this.forThem(screen) && !this.asked && !this.halfTyped && !this.ended; left--) {
            if (!left || !this.busy && this.harness.setup(screen)) return true;
            await wait(400);
            screen = await this.terminal.look();
        }
        return false;
    }
    /** Whether there's something on its screen that no hook has told about. What may be done, and what's known already, is picked there.
     *  For anything else the user gets its terminal. */
    private async dialog(): Promise<boolean> {
        if (this.link) return false;
        if (this.choosing || this.asked) return true;
        const screen = await this.terminal.look();
        if (this.ended) return false;
        // (that's known before anything was asked then. Later on, the end of a turn says it)
        if (this.fresh && !this.out && this.harness.out(screen)) { this.out = true; this.doors.changed(); }
        const g = this.harness.gate(screen), yes = g?.options.findIndex((o) => /^yes\b/i.test(o)) ?? -1;
        if (this.asked || this.choosing) return false;
        if (!g || g.what === "other" || g.what === "trust" && yes < 0) { if (!this.setting && await this.lasts(screen)) this.sets(); return this.setting; }
        this.choosing = true;
        try { if (g.what === "tool") await this.permits(g); else await this.pick(g, yes); }
        // (what was written meanwhile waits for that, and its turn may be over by now)
        finally { this.choosing = false; this.doors.changed(); void this.pump(); }
        return true;
    }
    /** The user has something to do in its terminal. It's followed until that's over. */
    private sets(): void {
        if (this.setting) return;
        this.setting = true;
        this.doors.changed();
        let seen = Date.now(), went = false;
        const over = (): void => { clearInterval(still); if (this.setting) { this.setting = false; this.doors.changed(); } };
        const still = setInterval(() => void this.terminal.look().then((screen) => {
            if (this.ended || !this.setting) return over();
            if (!this.asked && this.forThem(screen)) {
                seen = Date.now();
                // (they come back from their browser, and nothing is left for them to do)
                const on = !!this.harness.goesOn?.(screen);
                if (on && !went) this.terminal.write(this.harness.keys.enter);
                went = on;
                return;
            }
            // (between two of its screens there may be nothing for a moment; and before it has started, there's more to come)
            if (!this.ready || Date.now() - seen < 1500) return;
            this.half = "";
            if (this.out && !this.harness.out(screen)) this.isIn();
            over();
            void this.pump();
        }), 400);
    }
    /** What its model needed runs now: it's told once more what came to nothing. */
    retry(): void {
        if (!this.unheard.length || this.busy) return;
        this.why = "";
        this.letters.unshift(...this.unheard.splice(0));
        void this.pump();
    }
    /** Somebody has signed in. What couldn't be answered before that can be now. */
    private isIn(): void { this.out = false; this.why = ""; this.letters.unshift(...this.missed.splice(0)); this.doors.signed?.(); }
    /** It starts again, and gets what it couldn't answer. */
    private begins(): void { this.letters.unshift(...this.missed.splice(0)); this.back = true; this.stop(true); this.doors.signed?.(); }
    /** Somebody has signed in. That may have been here, and then it goes on by itself in a moment. */
    comesIn(): void { setTimeout(() => { if (this.out && !this.ended) this.begins(); }, 700).unref(); }
    /** Begins to sign in, where the program does that: in its terminal, with the user. */
    async signIn(): Promise<void> {
        // (it may say that nobody's signed in before it listens to anything)
        while (!this.ready && !this.setting && !this.ended) await wait(200);
        // (what it was given last may be coming to nothing just now, because nobody's signed in: that's over in a moment)
        const { busy } = this;
        while (this.busy && !this.ended) await wait(100);
        if (busy && !this.out || this.setting || this.ended) return;
        if (this.link?.ways) { void this.goes(this.link.ways()); return; }
        // (its terminal asks for that when it starts, and what comes of it is told)
        if (this.link) { this.setting = true; this.anew(); this.doors.changed(); return; }
        const words = this.harness.signIn;
        // (one that only asks for that when it starts)
        if (words === null) return this.begins();
        this.deliver({ id: `sign-in:${randomUUID()}`, text: words, how: "type", proof: words });
        for (let left = 20; left && !this.setting && !this.ended; left--) { await wait(300); await this.dialog(); }
    }
    /** One that has no terminal says which ways there are to sign in. Some of them are something to do in one, and it starts again
     *  after that. The others it goes by itself, and most of those are in the browser: it's only waited for. */
    private async goes(ways: Way[]): Promise<void> {
        const { program, site } = this.harness.info, wrong = (why: string): void => { if (!this.ended) this.doors.failed(why); };
        if (this.asked) return;
        // (what it had opened may be closed, and nobody would ever know)
        if (this.elsewhere) return this.begins();
        if (!ways.length) return wrong(`${program} can't sign in from here. See ${site}`);
        const n = ways.length < 2 ? 0 : await new Promise<Answer | number>((done) => this.ask({ kind: "choice", what: `Sign in to ${program}`, detail: "", always: false, options: [...ways.map((w) => (w.about ? `${w.name}\n${w.about}` : w.name)), "Not now"] }, done)), way = ways[Number(n)];
        if (!way || this.ended) return;
        if (way.run) {
            this.setting = true;
            this.doors.changed();
            const { code, last } = await this.lends(way.run).catch((err: Error) => ({ code: 1, last: err.message }));
            this.setting = false;
            this.half = "";
            if (!code) return this.begins();
            wrong(`Not signed in to ${program}${last ? `: ${short(last.split("\n").filter((l) => l.trim()).slice(-3).join(" "), 300)}` : ""}`);
        } else {
            this.elsewhere = true;
            this.doors.changed();
            try { await way.go!(); this.elsewhere = false; if (this.ended) return; this.called = this.link!.talk || null; this.isIn(); void this.pump(); } catch (err) { this.elsewhere = false; wrong(`Not signed in to ${program}: ${err instanceof Error ? err.message : String(err)}`); }
        }
        this.doors.changed();
    }
    /** The number of the option that was picked. For a yes or no, 0 is yes, 1 is no, and 2 is always. -1: it was answered in the
     *  terminal. about: when another question may take the place of this one. */
    private wants(q: Omit<Ask, "id">, about?: Gate): Promise<number> {
        this.setting = false;
        return new Promise((done) => {
            const one = this.ask(q, (a) => { clearInterval(still); done(typeof a === "number" ? a : ["yes", "no", "always"].indexOf(a)); });
            let missed = 0;
            const gone = (): void => { clearInterval(still); this.drop(one); done(-1); };
            const still = setInterval(() => { if (this.ended) return gone(); void this.terminal.look().then((s) => {
                const g = this.ended ? null : this.harness.gate(s);
                // (while it draws its screen again, there may be nothing for a moment)
                if (g && (!about || same(g, about))) { missed = 0; return; }
                if (this.ended || ++missed >= 2) gone();
            }); }, 600);
            this.gone = gone;
        });
    }
    /** That question was answered in the terminal. */
    private gone: () => void = () => {};
    /** It asks on its screen whether it may do something. The user is asked that here, and their answer is picked there. */
    private async permits(g: Gate): Promise<void> {
        const { yes, no, always } = g.means!, id = this.which(g), seen = (id && this.may.get(id)) || { what: "Do this", detail: g.detail };
        // (it may ask more than once about the same thing, and then the others come first)
        if (id) { this.may.delete(id); this.may.set(id, seen); this.theirs.add(id); }
        this.about = id;
        const said = await this.wants({ kind: "tool", ...seen, always: always >= 0 }, g);
        this.about = null;
        if (said >= 0) await this.pick(g, [yes, no, always][said]!);
        // (nothing may come any more about what it wasn't allowed to do)
        if (said !== 1) return;
        this.refused = inShort(seen);
        if (id) this.finished([id]);
    }
    /** What it's asking about now. */
    private about: string | null = null;
    /** What the user was asked about on its screen: when that isn't allowed, it's them who didn't. */
    private theirs = new Set<string>();
    /** What that question is about: the only thing it could be, or the only one of several that has in it all that's being asked. It's
     *  its model that wrote all those words, and one may well have the other's in it. So when that isn't sure, nothing is guessed:
     *  the user gets what's on the screen, or they'd say yes to one thing, and another one would be done. */
    private which(g: Gate): string | null {
        if (this.may.size === 1) return [...this.may.keys()][0]!;
        const said = (g.about ?? g.detail.split("\n")).map(squash).filter(Boolean);
        const could = [...this.may].filter(([id, { detail, change }]) => {
            // (the name of a file may be given in short, and is asked about in full)
            const its = squash([this.tools.get(id), detail, change?.before, change?.after, ...detail.split("\n").map((l) => path.resolve(this.cwd, l))].join("\n"));
            return said.every((l) => its.includes(l));
        });
        return could.length === 1 ? could[0]![0] : null;
    }
    // Enter picks whatever the cursor is on, and that may well be "No, exit". So it only comes once the cursor is seen on the
    // right one.
    private async pick(asked: Gate, option: number): Promise<void> {
        for (let left = 40; left && !this.ended; left--) {
            const g = this.harness.gate(await this.terminal.look());
            if (!g || !same(g, asked) || g.options[option] !== asked.options[option]) return;
            // (a question that has just come up may not listen yet: then it's still there, and that's done again. But two that are
            // about a tool may look the same, and nobody has answered the second one)
            if (g.at === option) { this.terminal.write(this.harness.keys.enter); await wait(500); if (g.what === "tool") return; continue; }
            this.terminal.write(g.at < option ? this.harness.keys.down : this.harness.keys.up);
            await wait(200);
        }
    }

    // ---------- one that has a server, or that's spoken to ----------

    /** Starts that server, and joins it. What it gives is its terminal, which isn't started before somebody wants to see it: it
     *  weighs as much as all the rest, and nothing depends on it. One without a server is started by whoever joins it, and only
     *  has something to show while the user signs in. */
    private joins(terminals: Terminals, how: Launch, served: Served, ears: Ears, still: boolean): Terminal {
        let view: Terminal | null = null, shown = false, size: [number, number] = [110, 34], said = "", coming = false, gone: string | undefined;
        const its: Ears = { data: () => {}, title: () => {}, exit: (code, why) => ears.exit(code, why ?? (this.link ? undefined : said.split("\n").find((l) => /error/i.test(l))?.trim())) }, id = `${this.key}:server`;
        const server = !served.at ? null : still ? terminals.take(id, its, `${this.harness.info.program} isn't there any more.`) : terminals.start(id, how, its);
        const starts = server ? null : still ? terminals.goesOn(id) : (hears: Hears): Spoken => terminals.speaks(id, how, hears);
        const opens = (it: Launch, over: (code: number) => void): Terminal => {
            const t: Terminal = terminals.start(this.key, it, { ...ears, exit: (code) => { if (view !== t) return; view = null; over(code); } }, ...size);
            view = t;
            if (shown) t.watch(true);
            return t;
        };
        const show = async (): Promise<void> => {
            if (!this.link?.view || view || coming || this.ended) return;
            coming = true;
            // (whoever leaves from there means it, as in any other terminal. If it couldn't even join, it's not missed)
            try { opens(await this.link.view(), (code) => { if (!code) this.stop(); }); } catch { /* it's gone, and that's told anyway */ } finally { coming = false; }
        };
        this.anew = () => { const old = view; view = null; old?.kill(); if (shown) void show(); };
        this.lends = (it) => new Promise((done) => {
            let last = "";
            const t = opens(it, (code) => { clearInterval(looks); done({ code, last }); }), looks = setInterval(() => void t.look().then((s) => { last = s.trim() || last; }), 300);
        });
        void (async () => {
            await null;
            // (it would begin to read in there at once)
            if (!await this.mayStart()) return;
            // (the end of a server takes a moment to be told, and says more than that nobody answers there any more)
            const lost = (why?: string): void => { this.ready = false; gone = why; if (!why) setTimeout(() => this.exit(`Lost the connection to ${this.harness.info.program}.`), 5000); else if (this.link) this.exit(why); };
            let at: string | null = served.at ? null : "";
            while (at === null && !this.ended) if ((at = served.at!(said = (await server!.look()) || said)) === null) await wait(100);
            if (at === null || this.ended) return;
            try {
                const link = await served.join(at, { tell: (r, gone = new AbortController().signal) => this.hears(r, gone), lost }, (hears) => (this.spoken = starts!(hears)));
                if (this.ended) return link.close();
                this.link = link;
                this.called = link.talk || null;
                if (gone) return this.exit(gone);
            } catch (err) { if (server) await wait(1500); this.exit(`${this.harness.info.program} couldn't start: ${short(err instanceof Error ? err.message : String(err), 400)}`); return; }
            this.starts();
            if (shown) void show();
        })();
        return {
            write: (data) => view?.write(data),
            size: (cols, rows) => { size = [cols, rows]; view?.size(cols, rows); },
            look: async () => (await view?.look()) ?? "",
            watch: (on) => { shown = on; if (on) void show(); view?.watch(on); },
            kill: () => { this.link?.close(); view?.kill(); server?.kill(); if (!server) void served.leave?.().then(() => this.exit(null)); },
        };
    }

    // ---------- what's on its way ----------

    deliver(letter: Letter): void {
        // (the user has written to it since it was told to go: they want it back)
        if (this.stopping && letter.direct) this.resumes = true;
        this.letters.push({ ...letter, text: plain(letter.text), proof: plain(letter.proof), ...(letter.pasted ? { pasted: letter.pasted.map(plain) } : {}) });
        this.doors.changed();
        void this.pump();
    }
    /** It has read that some other way. */
    forget(ids: string[]): void {
        this.letters = this.letters.filter((l) => !ids.includes(l.id));
        this.doors.changed();
    }
    /** What should have arrived is sent again. (Also over something that seems to be half typed: whoever asks for that has looked) */
    again(): void {
        this.half = "";
        this.letters.unshift(...this.sent.filter((l) => !this.shells(l)).map(unsent));
        this.sent = this.sent.filter((l) => this.shells(l));
        this.doors.changed();
        void this.pump();
    }

    // Once in a while (one message in about 180, when it was tried), Claude Code takes a message right after the end of a turn,
    // and nothing comes of it. Its receipt is quick, so when there's none and it does nothing, that's sent again: once, and
    // after that the user is told.
    private async lost(): Promise<void> {
        // (a server says at once whether it has taken it)
        if (this.link) return;
        await this.follow();
        const long = Math.min(pace.late, Math.max(pace.lost, 2 * this.took)), quiet = (): boolean => this.ready && !this.ended && !this.busy && !this.pumping && this.mayType && this.sent.some((l) => !l.twice && Date.now() - l.sent > (l.along ? pace.late : long));
        if (!quiet() || this.harness.busy(await this.terminal.look()) || !quiet()) return;
        const run = this.sent.filter(forShell);
        if (run.length) {
            this.sent = this.sent.filter((l) => !forShell(l));
            this.doors.got(run.map((l) => l.id));
            this.doors.failed("Run as a command. The result is in the terminal.");
            if (!this.sent.length) return this.doors.changed();
        }
        this.sent = this.sent.map((l) => ({ ...l, twice: true }));
        this.again();
    }

    // (what it would change in Agorable, or whom it would wake up, is Agorable's question: it isn't on that screen)
    private get asked(): boolean { return this.asks.some((a) => a.ask.kind !== "wake" && a.ask.kind !== "change"); }
    /** How many times it has asked for something that can be asked for again (see Again). */
    get open(): number { return this.asks.filter((a) => a.again).length; }
    /** Whether it has asked for something in Agorable, and the user hasn't said anything yet. */
    get wondering(): boolean { return this.asks.some((a) => a.ask.kind === "wake" || a.ask.kind === "change"); }
    private get mayType(): boolean { return !this.asked && !this.setting && !this.frozen && !this.choosing && !this.halfTyped && !this.undecided.some((u) => Date.now() - u.at < pace.decided); }
    private get halfTyped(): boolean { return !!this.half.trim(); }

    /** The next one that can go now: what others wrote may have to wait for a hook that takes it along (see gives). */
    private get next(): Letter | undefined { return this.letters.find((l) => l.how === "type" || this.push || !(this.busy && this.harness.gives)); }
    // One after the other, in the order they came.
    private async pump(): Promise<void> {
        if (this.pumping) return;
        this.pumping = true;
        try {
            // (once it's told to go, nothing more is given to it: it couldn't do anything about it, and the next one can)
            for (let l = this.next; l && this.ready && !this.ended && !this.stopping && !this.leaving; l = this.next) {
                // (what's for the program itself goes alone, and it isn't told twice. Where a hook takes that along, it only has to be there by then)
                const first = this.from && !this.sent.some((s) => s.along) && !/^\/\w/.test(l.text) && !this.shells(l);
                if (first && !this.brought) { await this.recalls(); continue; }
                const before = first && !this.harness.takes?.parts ? this.brought!.join("\n\n") : "";
                if (this.link) {
                    if (this.out || (this.busy && this.link.oneByOne)) break;
                    // (what came while it couldn't take anything is all one message for it. But a command of its own has to be alone)
                    const alone = this.letters.findIndex((x) => x.text.startsWith("/")), all = this.link.oneByOne && alone ? this.letters.slice(0, alone < 0 ? undefined : alone) : [l], text = [before, ...all.map((x) => x.text)].filter(Boolean).join("\n\n");
                    this.letters = this.letters.filter((x) => !all.includes(x));
                    this.sent.push(...all.map((x) => ({ ...x, sent: Date.now(), ...(before ? { along: true } : {}) })));
                    // (when it's only the connection that's gone, what was written comes back at the end: see exit)
                    const taken = (): void => { this.sent = this.sent.filter((s) => !all.some((x) => x.id === s.id)); this.doors.got(all.map((x) => x.id)); };
                    try { if (l.how === "push" && all.length === 1 && !before) await this.link.push(text); else if (!await this.link.say(text)) taken(); } catch (err) { if (!this.ended && !this.stopping && this.ready) { taken(); this.why = short(err instanceof Error ? err.message : String(err), 240); this.doors.failed(this.why); } }
                    this.doors.changed();
                    continue;
                }
                const typed = l.how === "type" || !this.push || !!before;
                if (typed) {
                    if (!this.mayType) break;   // (as soon as it can be: see hook)
                    if (await this.dialog() || !this.mayType || this.next !== l) continue;
                }
                this.letters = this.letters.filter((x) => x !== l);
                // (a command of the program's own has no receipt)
                if (typed && /^\/\w/.test(l.text)) this.doors.got([l.id]); else this.sent.push({ ...l, sent: Date.now(), ...(before ? { along: true } : {}) });
                // (none of what happened before is something that the user has just said, nor is what somebody else wrote)
                if (typed) { await this.type(before ? { text: `${before}\n\n${l.text}`, pasted: [before, ...(l.how === "push" ? [l.text] : l.pasted ?? [])] } : l); void this.entered(l); }
                else try { await this.push!(l.text); } catch {
                    this.sent = this.sent.filter((s) => s.id !== l.id);
                    this.letters.unshift({ ...l, how: "type" });
                }
                this.doors.changed();
            }
        } finally { this.pumping = false; }
    }
    /** Puts together what happened before. (Whatever goes wrong with that, what it was written still reaches it) */
    private async recalls(): Promise<void> {
        const size = this.letters.reduce((n, l) => n + Buffer.byteLength(l.text), 0);
        this.brought = (await this.doors.brings?.(this.from!, size).catch((err) => { console.error(err); return []; }) ?? []).map(plain);
    }
    /** That goes with the answer to the hook that says what it has read. */
    private async catchesUp(make: (texts: string[]) => unknown): Promise<unknown> {
        if (!this.from) return null;
        if (!this.brought) await this.recalls();
        const all = this.brought!;
        this.from = this.brought = null;
        this.doors.changed();
        return all.length ? make(all) : null;
    }
    /** What others wrote in the meantime goes with the answer to a hook. */
    private gives(make: (texts: string[]) => unknown): unknown {
        const all = this.push ? [] : this.letters.filter((l) => l.how === "push");
        if (!all.length) return null;
        this.letters = this.letters.filter((l) => !all.includes(l));
        this.doors.got(all.map((l) => l.id));
        this.doors.changed();
        return make(all.map((l) => l.text));
    }
    // When the computer is slow, the Enter after what's typed can come before its box listens to it: the text is in there, and
    // stays. It only takes another one.
    private async entered({ id, text }: Letter): Promise<void> {
        const there = (): boolean => !this.ended && !this.busy && this.mayType && this.sent.some((l) => l.id === id);
        for (let i = 0; i < 6; i++) {
            await wait(pace.enter);
            await this.follow();
            if (!there()) return;
            if (this.typing || !this.harness.holds(await this.terminal.look(), text) || !there() || this.typing) continue;
            this.terminal.write(this.harness.keys.enter);
        }
    }
    private async type({ text, pasted = [] }: Pick<Letter, "text" | "pasted">): Promise<void> {
        let done = (): void => {};
        this.typing = new Promise((r) => { done = r; });
        // (after a backslash, Enter is a new line)
        const all = text.replace(/\\$/, "$& "), parts = this.harness.types?.(all, pasted) ?? [paste(all.replace(/\n/g, this.harness.keys.line ?? "$&"))];
        for (const [i, p] of parts.entries()) { if (i) await wait(20); this.terminal.write(p); }
        await wait(150);
        this.terminal.write(this.harness.keys.enter);
        await wait(250);
        this.typing = null;
        done();
    }

    // ---------- what it tells ----------

    async hook(event: string, body: Record<string, unknown>, gone: AbortSignal): Promise<unknown> {
        // (what it has written down by now comes before this, and the end of a turn before the next one)
        while (this.ending) await this.ending;
        await this.follow(body);
        const r = this.harness.report(event, body);
        this.permissions = this.harness.permissions(body) ?? this.permissions;
        this.called = this.harness.session(body) ?? this.called;
        this.isOn(this.harness.runs?.(body));
        this.fills(body);
        const said = await this.hears(r, gone);
        // (whatever it's answered, the next Agorable has to know that this was heard)
        this.keepNow();
        return said;
    }
    /** What it says that it runs on. (Another model has another strength, until that's told too) */
    private isOn(on: On | null | undefined): void {
        if (!on) return;
        const { chosen, ...is } = on, now = is.model && is.model !== this.told.model ? is : { ...this.told, ...is }, news = JSON.stringify(now) !== JSON.stringify(this.told);
        this.told = now;
        if (!news) return;
        this.doors.runs?.({ ...now, ...(chosen ? { chosen } : {}) });
        this.doors.changed();
    }
    private isFull({ used, size, sums }: Context): void {
        // (it has gone past that, so it isn't where that was thought to be)
        const now = { used, size, ...(sums && used <= sums * 1.03 ? { sums } : {}) };
        if (this.ended || !(used > 0 && size > 0) || JSON.stringify(now) === JSON.stringify(this.context)) return;
        this.context = now;
        this.doors.changed();
    }
    private fills(body: Record<string, unknown>): void {
        const look = async (): Promise<void> => { const c = await this.harness.context!(body, { cwd: this.cwd, env: this.env }).catch(() => null); if (c) this.isFull(c); };
        if (!this.harness.context) return;
        void look();
        // (what it has just been answered may only be written down after that)
        clearTimeout(this.later);
        this.later = setTimeout(() => void look(), pace.written);
        this.later.unref();
    }
    /** One thing that it tells, and what it's answered. gone: nobody waits for that any more. */
    private async hears(r: Report, gone: AbortSignal): Promise<unknown> {
        // (whatever it still begins with now comes to nothing)
        if (this.stopping) return r.answer ?? null;
        if (r.is === "runs") { const { is: _, ...on } = r; this.isOn(on); return null; }
        if (r.is === "context") { this.isFull(r); return null; }
        if (r.is !== "nothing") this.goesOn();
        switch (r.is) {
            case "ready":
                this.inbox = r.inbox ?? null;
                this.starts();
                break;
            case "read": {
                // (nobody is to read the same thing twice, and answer it twice)
                const is = squash(r.text), same = (l: Sent): boolean => (l.along ? is.endsWith(squash(l.text)) : squash(l.text) === is), again = this.twice.find((l) => same(l) && Date.now() - l.sent < LATE_TWICE);
                if (again && r.refuse && !this.sent.some(same)) { this.twice = this.twice.filter((l) => l !== again); return r.refuse; }
                if (!this.busy) { this.did = []; this.turn = []; this.since = Date.now(); }
                this.busy = true;
                this.out = this.fresh = false;
                this.halted = null;
                this.why = this.doing = this.refused = "";
                this.wrong = null;
                this.words = null;
                this.batch = null;
                this.receives(r.text);
                void this.watches();
                break;
            }
            case "goes-on":
                this.halted = null;
                this.wrong = null;
                this.words = null;
                if (!this.busy) { this.busy = true; this.since = Date.now(); void this.watches(); }
                if (this.undecided.some((u) => !u.by)) { this.undecided = this.undecided.filter((u) => u.by); void this.pump(); }
                break;
            case "tool":
                while (this.typing) await this.typing;
                this.halted = null;
                this.wrong = null;
                this.undecided.push({ id: r.id, by: r.by ?? "", at: Date.now() });
                if (!this.batch || (!this.tools.size && Date.now() - this.ran > THINKS)) this.batch = { at: Date.now(), did: this.did.length };
                this.tools.set(r.id, r.what);
                if (r.asks) this.may.set(r.id, r.asks);
                this.words = null;
                this.refused = "";
                if (r.what) { this.doing = r.what; this.did.push(r.what); }
                break;
            case "tool-over":
                this.halted = null;
                this.finished([r.id]);
                this.ran = Date.now();
                void this.pump();
                break;
            case "tools-over":
                this.finished(this.undecided.flatMap((u) => (u.by === (r.by ?? "") ? [u.id] : [])));
                this.ran = Date.now();
                void this.pump();
                break;
            case "writes": this.writes(r); break;
            case "titled": this.doors.titled?.(r.title); break;
            case "account":
                if (r.out) { this.out = true; break; }
                this.setting = false;
                if (this.out) this.isIn();
                void this.pump();
                break;
            case "blocked": {
                const at = this.did.lastIndexOf(this.tools.get(r.id) ?? "");
                if (at >= 0) this.did.splice(at, 1);
                this.finished([r.id]);
                this.ran = Date.now();
                if (!this.theirs.has(r.id)) this.doors.blocked(r.what, r.detail, r.why);
                void this.pump();
                break;
            }
            case "asks": {
                // (some questions answer themselves after two minutes, and the user may be longer than that)
                const calm = setInterval(() => { if (this.ended) { clearInterval(calm); return; } void this.terminal.look().then((s) => { if (this.asked && this.harness.hurries(s)) this.terminal.write(this.harness.keys.down + this.harness.keys.up); }); }, pace.calm);
                if (!this.link) this.holds++;
                const said = await new Promise<Answer | number | null>((done) => {
                    const one = this.ask({ kind: "tool", what: r.what, detail: r.detail, always: r.always, ...(r.says ? { says: r.says } : {}), ...(r.change ? { change: r.change } : {}) }, done, undefined, r.by);
                    // (answered in the terminal: nobody waits for an answer from here any more)
                    gone.addEventListener("abort", () => { this.drop(one); done(null); }, { once: true });
                });
                clearInterval(calm);
                if (!this.link) this.holds--;
                // (whoever helps it stops there, and it would never hear why)
                if (said === "no" && r.by) this.doors.refused?.(inShort(r)); else if (said === "no") { this.tools.clear(); this.undecided = []; }
                return said === null ? null : r.reply(typeof said === "number" ? "yes" : said);
            }
            case "done": case "failed": case "stopped":
                if (r.is === "done" && r.last === null) this.ends(r);
                // (nobody has stopped it: it waits to hear how to go on without that)
                else if (r.is === "stopped" && r.refused) { this.over({ is: "done", last: "", behind: r.behind ?? this.behind }); this.doors.refused?.(r.refused); } else this.over(r);
                break;
        }
        this.doors.changed();
        return r.answer ?? (r.give ? r.is === "read" ? this.catchesUp(r.give) : this.gives(r.give) : null);
    }
    /** Those are over, or will never begin. */
    private finished(ids: string[]): void {
        if (this.about !== null && ids.includes(this.about)) this.gone();
        for (const id of ids) { this.tools.delete(id); this.may.delete(id); }
        this.behind = this.behind.filter((b) => !ids.includes(b.id));
        this.undecided = this.undecided.filter((u) => !ids.includes(u.id));
        if (!this.tools.size) this.doing = "";
    }
    /** Its receipt: whatever is in there has arrived. */
    private receives(got: string): void {
        const text = squash(got), here = this.sent.filter((l) => text.includes(squash(l.proof))), direct = here.filter((l) => l.direct);
        this.sent = this.sent.filter((l) => !here.includes(l));
        this.twice.push(...here.filter((l) => l.twice));
        if (here.some((l) => l.along)) this.from = this.brought = null;
        if (here.length) this.doors.got(here.map((l) => l.id));
        this.turn.push(...here);
        if (direct.length) this.owed = true;
    }
    private writes(r: { id: string; text: string }): void {
        // (the end of a message may come after the end of the turn, which had all of it already)
        if (r.id === this.wrote?.id) return;
        if (this.writing?.id !== r.id) {
            // (with nothing but a dot, it says that it has nothing to add: what came before is its answer then)
            this.dot = { id: r.id, text: (this.dot?.id === r.id ? this.dot.text : "") + r.text };
            if (isDot(this.dot.text)) return;
            if (this.writing) this.settle(true);
            // (the end of a message may only be told once what it leads to has begun: it goes before that. One that's joined tells
            // everything in the order in which it happens, and a quick one writes as soon as it's done)
            const b = !this.link && (this.tools.size || Date.now() - this.ran < THINKS) ? this.batch : null;
            this.batch = null;
            // (where what it writes isn't said to anybody, what it did waits for what is)
            this.writing = { id: r.id, text: this.dot.text, did: this.doors.wrote ? this.did.splice(0, b?.did ?? this.did.length) : [], at: b ? b.at - 1 : Date.now() };
        } else this.writing.text += r.text;
        this.doors.writing?.(this.writing);
    }
    /** Its turn is over. */
    private over(r: Extract<Report, { is: "done" | "failed" | "stopped" }>): void {
        // (its screen may have said so before)
        if (r.is === "stopped" && !this.busy && this.harness.rests) return;
        const last = r.is === "done" ? r.last ?? "" : "";
        // (not every program tells what it writes as it comes, and what it wrote last is the end of it for all of them)
        if (!this.writing && !isDot(last) && last.trim() !== this.wrote?.text) this.writing = { id: randomUUID(), text: last, did: this.doors.wrote ? this.did.splice(0) : [], at: Date.now() };
        this.settle(false, last);
        const { did, owed } = this;
        this.busy = false;
        this.goesOn();
        this.doing = "";
        this.did = [];
        this.owed = false;
        const { turn } = this;
        this.turn = [];
        if (r.is === "done" || r.behind) {
            const open = [...this.tools].flatMap(([id, what]) => (what ? [{ id, what: what.replace(/^Running (?=`)/, "") }] : []));
            this.behind = r.behind !== "open" ? r.behind ?? [] : open.length ? open : [{ id: "", what: "" }];
            if (!this.behind.length) this.warned = false;
        }
        this.tools.clear();
        this.undecided = [];
        this.may.clear();
        // (whoever helps it goes on, and so does what they ask)
        this.asks = this.asks.filter((a) => a.ask.kind !== "tool" || a.by);
        if (r.is === "stopped" && r.unread) this.letters.unshift(...this.sent.splice(0).map(unsent));
        const trouble = r.is === "failed" ? this.doors.trouble?.() : null;
        if (r.is === "failed") {
            const lost = turn.map((l) => ({ ...l, twice: false }));
            this.why = trouble?.text ?? r.why;
            this.out = !!r.out && !trouble;
            if (this.out) this.missed.push(...lost); else if (trouble?.starts) this.unheard.push(...lost);
            if (this.out || trouble?.starts) this.doors.missed(lost);
            this.doors.failed(this.why, trouble?.starts);
        }
        // (what came to nothing before that is part of what it has read)
        if (r.is === "done") { this.turns++; this.doors.got(this.unheard.splice(0).map((l) => l.id)); this.doors.done(last, did, owed); }
        if (r.is === "stopped") this.doors.stopped?.();
        // (one that has asked for something hears what the user says first)
        if (this.parting !== null && ![...this.letters, ...this.sent].some((l) => l.id === this.parting)) this.sleepy = true;
        if (this.sleepy && !this.wondering) this.stop(true); else if (this.stale) this.renew(this.stale === "gently");
        void this.pump();
        void this.follow();
    }
    /** The same, for one that only writes down what it wrote last. It isn't kept waiting for that: the last line may come only
     *  once its hook has been answered. */
    private ends(r: Extract<Report, { is: "done" }> = { is: "done", last: null }): void {
        if (this.ending) return;
        this.ending = (async () => {
            for (let left = 20; left && this.words === null && !this.wrong && !this.ended; left--) { await wait(150); await this.follow(); }
        })().then(() => { this.ending = null; if (this.ended) return; this.over(this.wrong ?? { ...r, last: this.words ?? "" }); this.doors.changed(); });
    }

    // ---------- what it doesn't tell ----------

    // Its screen always moves while it works, if only for the seconds that it counts. When nothing has moved there for a while, it may
    // well be waiting for an answer: these programs change with every week, and a question in other words isn't one that's known
    // here. Nobody would ever hear of it, so the user is told to look.
    private async moves(): Promise<void> {
        const works = (): boolean => !this.link && this.ready && this.busy && !this.ended && !this.asks.length && !this.choosing && !this.setting;
        if (!works()) { this.goesOn(); return; }
        const screen = await this.terminal.look(), { lately } = this, same = screen === lately.screen;
        if (!works()) return;
        // (what they type there moves it, too)
        this.lately = { screen, same: same ? lately.same + 1 : 0, moved: same || Date.now() - this.typed < pace.look ? 0 : lately.moved + 1 };
        if (this.frozen ? this.lately.moved > 1 : this.lately.same < STILL) this.goesOn(false); else if (!this.frozen) { this.frozen = true; this.doors.changed(); }
    }
    /** It does something again. */
    private goesOn(anew = true): void {
        if (anew) this.lately = { screen: "", same: 0, moved: 0 };
        if (!this.frozen) return;
        this.frozen = false;
        this.doors.changed();
        void this.pump();
    }

    // Some have hooks for most of what they do, and not for all of it. A question that they only ask on their screen, a turn
    // that was stopped, what they write: for as long as they work, that's looked for.
    private async watches(): Promise<void> {
        const h = this.harness;
        if (this.watching || !(h.log || h.rests)) return;
        this.watching = true;
        let still = 0;
        while (this.busy && !this.ended) {
            await wait(pace.watch);
            await this.follow();
            if (!this.busy || this.ended || this.choosing) { still = 0; continue; }
            const screen = await this.terminal.look();
            if (h.gate(screen)) { still = 0; void this.dialog(); continue; }
            // (it may be at rest for a moment between two things. And no hook comes when it was stopped, or when something went
            // wrong that it doesn't tell about)
            still = h.rests?.(screen) ? still + 1 : 0;
            if (!this.busy || this.ending || still < (this.halted || this.refused || this.wrong ? 2 : 15)) continue;
            const { refused } = this;
            // (a no may be written down as a stop, too)
            if (this.halted === "here" || (this.halted && !refused)) this.over({ is: "stopped" }); else if (this.wrong) this.over(this.wrong); else if (refused) { this.over({ is: "done", last: "" }); this.doors.refused?.(refused); } else this.ends();
            this.doors.changed();
        }
        this.watching = false;
    }
    /** Reads what it has written down since the last time. body: what one of its hooks says, which may be about another file. */
    private follow(body?: Record<string, unknown>): Promise<void> {
        const { log } = this.harness;
        if (!log) return this.reading;
        return (this.reading = this.reading.then(async () => {
            const file = body && log.at(body, this.env);
            // (what was in there before is over)
            if (file && file !== this.log?.file) { this.log = { file, at: await fs.promises.stat(file).then((s) => s.size, () => 0) }; return; }
            const l = this.log, size = l ? await fs.promises.stat(l.file).then((s) => s.size, () => 0) : 0;
            if (!l || size <= l.at) return;
            const f = await fs.promises.open(l.file, "r");
            try {
                const { buffer, bytesRead } = await f.read(Buffer.alloc(size - l.at), 0, size - l.at, l.at), end = buffer.subarray(0, bytesRead).lastIndexOf(10);
                // (its last line may not be all there yet)
                if (end < 0) return;
                l.at += end + 1;
                for (const line of buffer.subarray(0, end).toString("utf8").split("\n")) {
                    let what: Record<string, unknown>;
                    try { what = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
                    for (const r of log.means(what)) this.notes(r);
                }
            } finally { await f.close(); }
        }).catch(() => {}));
    }
    private notes(r: Report): void {
        if (r.is === "context") return this.isFull(r);
        // (the beginning of a turn has a hook. But it may go wrong before it has begun, and then that's about what it was just given)
        if (!this.busy) {
            if (r.is !== "failed" || !this.sent.length) return;
            const all = this.sent.splice(0);
            this.doors.got(all.map((l) => l.id));
            this.turn = all;
            this.over(r);
            return this.doors.changed();
        }
        if (r.is === "read") this.receives(r.text);
        // (no hook tells that when it's a rule that has said no)
        if (r.is === "tool-over" && this.tools.has(r.id)) { this.finished([r.id]); this.doors.changed(); void this.pump(); }
        if (r.is === "stopped") this.halted ??= "there";
        // (it may try again by itself, and then it goes on)
        if (r.is === "failed") this.wrong = r;
        if (r.is !== "writes") return;
        this.halted = null;
        this.wrong = null;
        // (that may be written down late, when it's at something else already)
        this.words = r.more ? null : r.text;
        // (an assistant is only heard when it means to be)
        if (this.doors.wrote && r.text.trim()) this.writes(r);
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

    /** again: for something that it has asked for in Agorable. by: for somebody who helps it. */
    ask(what: Omit<Ask, "id">, answer: (a: Answer | number) => void, again?: Again, by?: string): Ask {
        // (a yes is about what it says)
        const { says, change, options } = what, ask = { id: randomUUID(), ...what, what: unhidden(what.what), detail: unhidden(what.detail), ...(says ? { says: unhidden(says) } : {}), ...(change ? { change: { before: unhidden(change.before), after: unhidden(change.after) } } : {}), ...(options ? { options: options.map(unhidden) } : {}) };
        this.asks.push({ ask, answer, again, by });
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
        // (there may be one more, about something else that was begun with that)
        this.undecided = this.undecided.map((u) => ({ ...u, at: Date.now() }));
        this.doors.changed();
        void this.pump();
    }

    // ---------- its terminal ----------

    watch(on: boolean): void { this.terminal.watch(on); }
    size(cols: number, rows: number): void { this.terminal.size(cols, rows); }
    /** The user types there. What they began and haven't sent isn't to be mixed with a message. */
    input(data: string): void {
        this.typed = Date.now();
        this.terminal.write(data);
        // (a question takes those keys for itself)
        if (!this.asked && !this.choosing) this.half = typing(this.half, data);
        if (!this.halfTyped) void this.pump();
        if (this.busy && (data === this.harness.keys.stop || data === "\x1b" || data === "\x03")) this.halted = "here";
    }

    /** Stops what it's doing, and it stays awake. */
    interrupt(): void {
        if (!this.busy) return;
        this.halted = "here";
        if (this.link) this.link.stop(); else this.terminal.write(this.harness.keys.stop);
    }

    // ---------- the end ----------

    /** The user goes on in another conversation: it puts this one away, and ends. */
    parts(away: Letter): void { if (this.parting !== null) return; this.parting = away.id; this.interrupt(); this.deliver(away); }
    /** They're back before it has. */
    remains(): void { if (this.parting === null) return; this.forget([this.parting]); this.parting = null; }

    /** What was chosen for it is something else now. */
    renew(gently = false): void {
        if (this.stopping || this.ended) return;
        if (this.busy || this.wondering || gently && this.behind.some((b) => !b.keeps)) { this.stale = gently && this.stale !== true ? "gently" : true; return; }
        this.back = true;
        this.stop(true);
    }
    /** again: what the user has just written to it, and that it hasn't read, wakes it up again. */
    stop(again = false): void {
        if (this.stopping) { this.resumes ||= again; return; }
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
        // (one part of it may have ended without the other)
        this.terminal.kill();
        this.asks = [];
        this.settle(false);
        this.keepNow();
        this.doors.over(this.stopping ? null : why, [...this.missed, ...this.unheard, ...this.sent.filter((l) => !this.shells(l)).map(({ sent: _, ...l }) => l), ...this.letters], this.resumes, this.back);
    }
}
