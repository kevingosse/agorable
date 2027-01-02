// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What Agorable needs to know about a program that assistants and chats can run on. One file for each (claude.ts,
// antigravity.ts…), and one for all those that extensions bring (acp.ts); the rest of Agorable doesn't know which one it's
// talking to.
//
// They're not alike. Some tell all they do with hooks, for others a part of it is only on their screen, or in what they write
// down as they go. Some take a message at any time, some along with the answer to a hook, and some only when it's typed. And
// some have a server that Agorable joins, or are spoken to on their input and output, where everything is said and told (see
// Served).

import type { ChildProcess } from "node:child_process";
import type { Ask, Context, HarnessInfo, Permissions } from "../shared/types.ts";
import type { Hears, Own, Spoken } from "./running.ts";
import type { Tool } from "./server.ts";
import type { Lent, Speech } from "./sources.ts";

export interface Launch {
    /** The program, or a script or a .cmd: what that takes to run is found out when it's started (see running.ts). */
    file: string;
    args: string[];
    cwd: string;
    env: Record<string, string>;
    /** For one that's spoken to on its input and its output: each message has its length in front. (Left out: it has a line of its own) */
    sized?: true;
}

/** A server with tools, for a program that asks it over HTTP, or that starts it. name: letters, digits, "-" and "_", as it's in the names of
 *  its tools. headers: left out for those that Agorable passes on, and that want the same key as its own. */
export type Given = { name: string } & ({ url: string; headers?: Record<string, string> } | { file: string; args: string[]; env: Record<string, string> });

export interface Start {
    /** What it's called. Null: the program finds words of its own for what this is about. */
    name: string | null;
    /** "default", and null: whatever it's set up for. */
    model: string;
    effort: string | null;
    /** The model comes from somewhere else than the user's plan: that's where the program asks it. */
    lent?: Lent | null;
    /** The user reads what it writes, as it comes. If not, it's heard through its tools and nothing else. */
    chat: boolean;
    /** Its own folder, and the one it works in. */
    own: string;
    cwd: string;
    permissions: Permissions;
    /** Options of its own. */
    options: string[];
    /** What goes in its environment. */
    env: Record<string, string>;
    /** Folders it may read in without asking: what the user gives it is there. */
    reads: string[];
    /** It remembers in its own way: the program's own memory isn't in the way then. */
    ownMemory: boolean;
    /** The files it must never write in. */
    guarded: string[];
    /** The files and the folders that it must never read. Its own run folder is in one of them: only the program needs that. */
    hidden: string[];
    /** Where this start may put its files. */
    run: string;
    /** Whether the folder it works in can be trusted: it's Agorable's own, or the user has said so. Nothing is started there before that, so this
     *  is only false for what nobody starts yet. */
    trusted: boolean;
    /** Where the program can keep what it has to find again another time: one folder for all that run on it. */
    keeps: string;
    /** Where the "agorable" command is. */
    bin: string;
    /** The session it goes on with, as `session` gave it, or null for a new one. */
    resume: string | null;
    /** What it's told about itself. */
    instructions: string;
    /** Agorable's own server, for tools and hooks, and the key that says who's calling. */
    url: string;
    key: string;
    /** The tools that it finds there. */
    tools(): Tool[];
    /** More of those, that the user has given it. */
    servers: Given[];
    /** false: it goes without those that come with the account (HarnessInfo.brings). */
    connectors?: boolean;
    /** And those that are in the files of its folder, once that can be trusted: for a program that doesn't look for them there by itself. */
    there(): Given[];
}

/** Which model it is, as the program calls it, and how hard that one thinks. Null: it has only one way to. */
export interface On { model?: string; effort?: string | null; /** The user has just chosen that, in its terminal. */ chosen?: true }
/** The models of a program, and what it runs on when nobody says. signed: whether somebody's signed in there, for one that can say
 *  that. (Left out, or null: it can't, or nobody has to be) */
export type Has = Pick<HarnessInfo, "models" | "usual"> & Partial<Pick<HarnessInfo, "signed" | "brings">>;
/** Where it would be started, and with what in its environment: both can have settings of their own. */
export interface Place { cwd: string; env: Record<string, string> }

/** What the user is shown when it asks about something. */
export type Seen = Pick<Ask, "what" | "detail" | "change">;

/** Something that goes on once the turn is over, in a few words: a command, somebody who helps, or what it has set for later itself.
 *  All of that ends with the program. keeps: it comes back with the session, by itself. */
export interface Behind { id: string; what: string; keeps?: boolean }

/** One thing that happened in a conversation. user: they said that. other: somebody else did, or something. it: it wrote that. sums: all
 *  that came before, as its program has summed that up. did: it used a tool, or (without a name for that) did something else. ours: that
 *  tool is Agorable's. gave: what came back. Null: nothing did. told: that was on another program still, and was told to this one. */
export type Past = ({ is: "user" | "other" | "it" | "sums"; text: string } | { is: "did"; tool: string; ours?: true; with: unknown; gave: string | null }) & { told?: true };

/** Where a program can be written to while it runs, and what it takes to be let in there. */
export interface Inbox { at: string; token: string }
/** What a program tells, in Agorable's words. answer: what this hook is answered, whatever happens. give: its answer can carry
 *  what others wrote in the meantime, and this makes one with that in it. */
export type Report = Told & { answer?: unknown; give?(texts: string[]): unknown };
type Told =
    /** inbox: where others can write to it while it runs (see Harness.push). */
    | { is: "ready"; inbox?: Inbox | null }
    /** It got something: the text as the model has it. refuse: what this hook is answered for its model not to get that. (give: that's
     *  only for what happened before. See Harness.takes) */
    | { is: "read"; text: string; refuse?: unknown }
    /** It asks its model for something more, in the same turn: whatever it looked like, that isn't over. And whatever it wanted to do
     *  before that is decided. */
    | { is: "goes-on" }
    /** It's about to do something. what: in a few words, or null when that's nobody's business. asks: what its question would be
     *  about, for the programs that only ask on their screen. by: who that is, when it's somebody who helps it. */
    | { is: "tool"; id: string; what: string | null; asks?: Seen; by?: string }
    /** That's over, whether it went well or not. */
    | { is: "tool-over"; id: string }
    /** So is all that it had begun, however each of them ended: also those that nothing else is told about, because a rule said no. */
    | { is: "tools-over"; by?: string }
    /** It asks for permission. The answer goes back to it. says: what its own answer for "always" is called (see Ask). by: who that is,
     *  when it's somebody who helps it. That one may ask while it does nothing itself, and it's the last to hear that this was a no. */
    | { is: "asks"; what: string; detail: string; always: boolean; says?: string; change?: Ask["change"]; by?: string; reply: (yes: "yes" | "no" | "always") => unknown }
    /** It wanted to do that, and the program blocked it without asking anybody. */
    | { is: "blocked"; id: string; what: string; detail: string; why: string }
    /** It's writing. text: what comes after the piece before. Another id is another message. more: it goes on after that, with a
     *  tool, so those aren't its last words. */
    | { is: "writes"; id: string; text: string; more?: boolean }
    /** Its turn is over. last: what it wrote at the end. Null: that's in what it writes down (see log). behind: what it has left
     *  going in the background. "open": whatever hasn't come to its end yet. */
    | { is: "done"; last: string | null; behind?: Behind[] | "open" }
    /** out: because nobody's signed in. behind: as above. (Left out: as it was) */
    | { is: "failed"; why: string; out?: boolean; behind?: Behind[] }
    /** In what it writes down (see log): something was cancelled, and its turn is over once it's at rest. (The same goes for one
     *  that failed, when that's only told there) refused: it has only stopped because the user said no to that. unread: what was
     *  written to it, and what it hadn't read yet, is lost with that. */
    | { is: "stopped"; behind?: Behind[]; refused?: string; unread?: true }
    /** Somebody has signed in, or nobody's signed in any more (out). */
    | { is: "account"; out: boolean }
    /** It found words for what this is about. */
    | { is: "titled"; title: string }
    /** What it runs on now. Left out: it doesn't say. */
    | ({ is: "runs" } & On)
    /** How full its context is. */
    | ({ is: "context" } & Context)
    | { is: "nothing" };

/** A question that the program asks on its screen, and that no hook tells about. Those that aren't known here (other) are the user's to
 *  answer there. */
export interface Gate {
    /** trust: whether it may work in that folder. tool: whether it may do what it's about to. */
    what: "trust" | "tool" | "other";
    /** What's written there. For a folder, only where it is. */
    detail: string;
    options: string[];
    /** The one that Enter would pick now. */
    at: number;
    /** About a tool: which of them is yes, which is no, and which is yes until it goes to sleep (-1: there's none). */
    means?: { yes: number; no: number; always: number };
    /** What that tool was given, as far as it's on the screen, line by line: without what the program itself says around that. */
    about?: string[];
}

/** A program with a server of its own, that several can join: Agorable is one of them, and says and hears everything there. Nothing is
 *  typed, and nothing is read from a screen. What `launch` gives starts that server. Its terminal is another one who joins, and
 *  it's only started once somebody wants to look. */
export interface Served {
    /** Where it listens, once that's on its screen. Left out: it has no server, and no terminal. It's started when it's joined, and
     *  nobody but Agorable speaks with it, on its input and its output. */
    at?(screen: string): string | null;
    /** tell: for all that it tells and all that it asks, and resolves to the answer. gone: that was answered in its terminal, or
     *  nobody waits for it any more. lost: the connection is broken, with why when that's known. What's in the way is thrown.
     *  starts: for one that has no server. It gives the program itself, or the one that has gone on. */
    join(at: string, ears: { tell(r: Report, gone?: AbortSignal): Promise<unknown>; lost(why?: string): void }, starts: (hears: Hears) => Spoken): Promise<Link>;
    /** Ends what was started to be joined, however far that got. */
    leave?(): Promise<void>;
}
/** What's known of one that was joined, for whoever joins it the next time. It's written down as JSON meanwhile. */
export type Joined = Record<string, unknown>;
/** One way to sign in to a program that has no terminal of its own: with something that's run in one (it ends with 0 once that's done),
 *  or by itself, wherever it opens that. */
export interface Way { name: string; about: string; run?: Launch; go?(): Promise<void> }
/** All the ways of one that nobody runs on yet. leave: what was started to know them can end. */
export interface Ways { all: Way[]; leave?(): void }
export interface Link {
    /** Its own name for this session. Empty: there's none yet, because nobody's signed in. */
    talk: string;
    /** What starts its terminal. Left out: it has none. */
    view?(): Promise<Launch>;
    /** The ways there are to sign in, for one that can't ask that in its terminal. */
    ways?(): Way[];
    /** It takes nothing while it works. What came in the meantime waits for the end of its turn, and goes in one message then. */
    oneByOne?: true;
    /** What the user says, and what the others do. It takes both at any time, and tells that it has read them (see Report). False:
     *  that was a command of its own, and it won't tell anything. */
    say(text: string): Promise<boolean>;
    push(text: string): Promise<void>;
    /** Stops what it's doing. */
    stop(): void;
    close(): void;
    /** What it takes to join it again, when it goes on without Agorable for a while (see Harness.again). Left out, or null: it can't. */
    keeps?(): Joined | null;
}

/** What's in the folder that a program has for its settings, each by where it is in there. */
export interface Inside {
    /** Who's signed in. No assistant may read that. */
    secret: string[];
    /** What has it run something, or ask about less: that counts for all that run on it, so no assistant may write it. */
    rules: string[];
    /** What's in a new one from the start. */
    begins?(): Record<string, string>;
    /** Where the user's own is, from their home folder. */
    usual?: string;
    /** The files that may have the servers (MCP) that the user has for themselves, whatever folder they work in. */
    servers?: string[];
}
/** One task, and nothing else. lent: as in Start, with the key for it. */
export interface Task { cwd: string; model: string; effort?: string | null; lent?: (Lent & { key: string }) | null; permissions: Permissions; options: string[]; env: Record<string, string>; plain?: boolean }
/** Something in its settings that turns its hooks off. managed: whoever looks after this computer has set that. */
export interface Mute { setting: string; file: string; managed?: boolean }

/** How one task is given to a program, and what it made of it. */
export type Once = Launch & {
    /** What it answered, out of all that it printed. */
    read(out: string): { text: string } | { wrong: string };
    /** Whether that's all of it already, for one that takes its time to end after that. */
    whole?(out: string): boolean;
    /** What's written on its standard input, when that isn't the words as they are. */
    gives?(words: string): string;
    /** For one that has to be spoken with: that does all of it, and it can end then. */
    talks?(child: ChildProcess, words: string): Promise<{ text: string } | { wrong: string }>;
};

export interface Harness {
    info: Omit<HarnessInfo, "version" | "used" | "signed" | "brings" | "signing" | "getting" | "own" | "knows">;
    /** The ways it can ask a model something that isn't on its own plan, the best first. None: it only runs on its own. */
    asks?: Speech[];
    /** What's in the folder that `info.config` is about. */
    inside?: Inside;
    /** Its version, or null when it isn't there. own: what it's started with here, and the one that Agorable has for itself, if it has one:
     *  that comes before any that's on this computer. */
    find(own?: Own | null): Promise<string | null>;
    launch(start: Start): Launch & { served?: Served };
    /** To join one again that has gone on by itself: with what was kept of it, and how it was started. What happened in the meantime
     *  is told as if it happened then. */
    again?(was: Joined, how: Pick<Start, "cwd" | "env" | "tools">): Served;
    /** Writes to one that's running, where it has said that others can. */
    push?(to: Inbox, text: string): Promise<void>;
    /** Whether its screen is for the user: it's being set up for the first time, or somebody signs in. That's between the two of
     *  them, and Agorable only shows it. */
    setup(screen: string): boolean;
    /** Whether its own box is on its screen. For those where it's always there but while something else wants an answer: whatever that
     *  is, it's for the user, and nobody has to know it here. */
    boxed?(screen: string): boolean;
    /** Whether all that's left to do on such a screen is to press Enter. */
    goesOn?(screen: string): boolean;
    /** Whether its screen says that nobody's signed in. */
    out(screen: string): boolean;
    /** What's typed there to sign in. Null: it only asks for that when it starts. */
    signIn: string | null;
    /** How one signs in when nobody runs on it yet. The first way is for most people, and the next ones are those of its `accounts`. If it
     *  has none of those, all the ways are as good, and the user is asked. */
    ways?(at: Place): Promise<Ways>;
    /** Why one of those options can't be used, or null. Some would cut Agorable off from the program. */
    refuses(options: string[]): string | null;
    /** The files of a folder that this program reads by itself when it starts there. */
    reads: string[];
    /** The one of those that it only reads when none of the others is there. */
    alone?: string;
    /** Where it keeps what it has learned by itself about a folder, in plain files (there may be none yet), and which folder that really is
     *  about: it may be a larger one. env: what it's started with. */
    knows?(folder: string, env: Record<string, string>): { dir: string; about: string };
    /** What happened in one of its conversations, as it has written that down itself: since it was summed up the last time, when that can
     *  be read, or else from the beginning. at: where it was started, and with what. Null: there's nothing of it. */
    past?(talk: string, at: Place): Promise<Past[] | null>;
    /** How many bytes one message may have there: what's longer is cut, and its model never sees all of it. parts: what happened before
     *  (see handover.ts) goes along with the answer to the hook that says what it has read, in as many of those as it takes. */
    takes?: { most: number; parts?: true };
    /** For one task and nothing else: it's given on its standard input, and the program ends once it's done. read: what it
     *  answered, out of all that it printed. plain: it only has that to read and to answer, and nothing that it could do. */
    once(o: Task): Once;
    /** Whether nothing could be heard from it in this folder, for those that tell what they do through hooks: it would do what it's
     *  asked to, and nobody would ever see it. So that's looked at before it starts. */
    mutes?(o: { cwd: string; env: NodeJS.ProcessEnv }): Mute | null;
    /** What one of its hooks means. */
    report(event: string, body: Record<string, unknown>): Report;
    gate(screen: string): Gate | null;
    /** The session that's running, if this hook says so. */
    session(body: Record<string, unknown>): string | null;
    /** What it runs with, if this hook says so. */
    permissions(body: Record<string, unknown>): Permissions | null;
    /** What this is about, out of the title it gives its terminal. Null: that's only its own name. */
    title(terminal: string): string | null;
    /** Whether that's still in its box, on this screen. */
    holds(screen: string, text: string): boolean;
    /** Whether its screen says that it's busy. */
    busy(screen: string): boolean;
    /** Whether the question on its screen answers itself after a while. An arrow key stops that. */
    hurries(screen: string): boolean;
    /** Whether its screen shows that it waits for the user, and does nothing else. Only for those whose hooks don't always tell that
     *  they've started, that they were stopped, or that something went wrong. */
    rests?(screen: string): boolean;
    /** What has to be done in its terminal once it's there, before anybody writes to it. If that can't be done, it can't start: then
     *  it's what's wrong. */
    prepare?(terminal: { look(): Promise<string>; write(keys: string): void; wait(ms: number): Promise<void> }, permissions: Permissions): Promise<string | null>;
    /** The answers to its hooks can carry what others wrote while it works (see Report). When it does nothing, that's typed. */
    gives?: true;
    /** What it writes down as it goes, for what its hooks don't tell: which file that is, if this hook says so, and what a line of
     *  it means. */
    log?: {
        at(body: Record<string, unknown>, env: Record<string, string>): string | null;
        means(line: Record<string, unknown>): Report[];
    };
    /** How full its context is, for one that only writes that down: this hook says where. That may be a moment after it. */
    context?(body: Record<string, unknown>, at: Place): Promise<Context | null>;
    /** What it runs on now, if this hook says so. */
    runs?(body: Record<string, unknown>): On | null;
    /** The models it can run on, and which one that is when nobody says. No model is asked anything for that. */
    has?(at: Place): Promise<Has>;
    /** The files that say what it runs on there when nobody does, whether they exist or not. */
    settles?(at: Place): string[];
    /** What a model is called that isn't in its list. */
    calls?(id: string): string;
    /** What's written to its terminal, part after part, for that text to be in its box. pasted: those parts of it that the user has
     *  from somewhere else. Without it, all of it is one paste. */
    types?(text: string, pasted: string[]): string[];
    /** line: what a new line is in what's typed there, when that isn't one. */
    keys: { down: string; up: string; enter: string; stop: string; line?: string };
}
