// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What Agorable needs to know about a program that assistants can run on. One file for each (claude.ts); the rest of
// Agorable doesn't know which one it's talking to.

import type { Assistant, Ask, HarnessInfo, Permissions } from "../shared/types.ts";

export interface Launch {
    file: string;
    args: string[];
    cwd: string;
    env: Record<string, string>;
}

export interface Start {
    assistant: Assistant;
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
    /** Those it must never read. */
    hidden: string[];
    /** Where this start may put its files. */
    run: string;
    /** Where the "agorable" command is. */
    bin: string;
    /** The session it goes on with, as `session` gave it, or null for a new one. */
    resume: string | null;
    /** What it's told about itself. */
    instructions: string;
    /** Agorable's own server, for tools and hooks, and the key that says who's calling. */
    url: string;
    key: string;
}

/** What a program tells, in Agorable's words. */
export type Report =
    | { is: "ready"; push: ((text: string) => Promise<void>) | null }
    /** It got something: the text as the model has it. */
    | { is: "read"; text: string }
    /** It's about to do something. what: in a few words, or null when that's nobody's business. */
    | { is: "tool"; id: string; what: string | null }
    /** That's over, whether it went well or not. */
    | { is: "tool-over"; id: string }
    /** It asks for permission. The answer goes back to it. */
    | { is: "asks"; what: string; detail: string; always: boolean; change?: Ask["change"]; reply: (yes: "yes" | "no" | "always") => unknown }
    /** It wanted to do that, and the program blocked it without asking anybody. */
    | { is: "blocked"; id: string; what: string; detail: string; why: string }
    /** Its turn is over. last: what it wrote at the end. */
    | { is: "done"; last: string }
    | { is: "failed"; why: string }
    | { is: "stopped" }
    | { is: "nothing" };

/** A question that the program asks on its screen, and that no hook tells about. Most come before it starts. */
export interface Gate {
    /** trust: whether it may work in that folder. unchecked: whether it's really to work with nothing checked. */
    what: "trust" | "unchecked" | "other";
    /** What's written there. For a folder, only where it is. */
    detail: string;
    options: string[];
    /** The one that Enter would pick now. */
    at: number;
}

export interface Harness {
    info: Omit<HarnessInfo, "version" | "accounts">;
    /** Its version, or null when it isn't there. */
    find(): Promise<string | null>;
    launch(start: Start): Launch;
    /** For a program that can have several accounts on one computer, each with a folder. Null as a folder: the usual one. */
    accounts?: {
        /** What tells the program which one it's on. */
        env(folder: string): Record<string, string>;
        /** Who's signed in there, in a few words. Null: nobody. Undefined: it can't say. */
        who(folder: string | null): Promise<string | null | undefined>;
        /** Whether it needs nobody to be signed in, with that in its environment. */
        without(env: Record<string, string>): boolean;
        /** What the user goes through to sign in, in a terminal. */
        signIn(folder: string | null, cwd: string): Launch;
    };
    /** Why one of those options can't be used, or null. Some would cut Agorable off from the program. */
    refuses(options: string[]): string | null;
    /** The files of a folder that this program reads by itself when it starts there. */
    reads: string[];
    /** For one task and nothing else: it's given on its standard input, and the program ends once it's done. read: what it
     *  answered, out of all that it printed. Null when that didn't work. */
    once(o: { cwd: string; model: string; permissions: Permissions; options: string[]; env: Record<string, string> }): Launch & { read(out: string): { text: string } | { wrong: string } };
    /** What one of its hooks means. */
    report(event: string, body: Record<string, unknown>): Report;
    gate(screen: string): Gate | null;
    /** The session that's running, if this hook says so. */
    session(body: Record<string, unknown>): string | null;
    /** What it runs with, if this hook says so. */
    permissions(body: Record<string, unknown>): Permissions | null;
    /** Whether its screen says that it's busy. */
    busy(screen: string): boolean;
    /** Whether the question on its screen answers itself after a while. An arrow key stops that. */
    hurries(screen: string): boolean;
    keys: { down: string; up: string; enter: string; stop: string };
}
