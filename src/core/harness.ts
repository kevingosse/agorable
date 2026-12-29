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
    /** Folders it may read in without asking: what the user gives it is there. */
    reads: string[];
    /** The files it must never write in. */
    guarded: string[];
    /** Where this start may put its files. */
    run: string;
    /** Where the "agorable" command is. */
    bin: string;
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

/** A question that the program asks on its screen before it starts. */
export interface Gate {
    what: "trust" | "unchecked";
    /** The folder it's about, as it's written there. */
    detail: string;
    /** Whether the cursor is on the yes. */
    onYes: boolean;
    onNo: boolean;
}

export interface Harness {
    info: Omit<HarnessInfo, "version">;
    /** Its version, or null when it isn't there. */
    find(): Promise<string | null>;
    launch(start: Start): Launch;
    /** What one of its hooks means. */
    report(event: string, body: Record<string, unknown>): Report;
    gate(screen: string): Gate | null;
    /** What it runs with, if this hook says so. */
    permissions(body: Record<string, unknown>): Permissions | null;
    /** Whether its screen says that it's busy. */
    busy(screen: string): boolean;
    /** Whether the question on its screen answers itself after a while. An arrow key stops that. */
    hurries(screen: string): boolean;
    keys: { down: string; up: string; enter: string; stop: string };
}
