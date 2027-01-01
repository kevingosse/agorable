// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user has said, and that nobody has read yet. It's written down as soon as it's said, and taken out once it was read.
// So whatever ends in between, a program, Agorable or the whole computer, they don't have to say it again.

import { note, readJson } from "./files.ts";

/** Something that's typed to a program. at: when it was said. room: where, if it wasn't only for that one. chapter: in which of its
 *  conversations it was. pasted: what in there isn't in their own words. */
export interface Waits { id: string; text: string; proof: string; at: number; direct?: boolean; room?: string; chapter?: string; pasted?: string[] }

export class Waiting {
    private file: string;
    private all: Record<string, Waits[]>;

    constructor(file: string) {
        this.file = file;
        this.all = readJson<Record<string, Waits[]>>(file) ?? {};
    }

    /** What's there for an assistant, or for a chat: what was said first comes first. */
    of(who: string): Waits[] { return this.all[who] ?? []; }
    /** What it's given in that conversation: what was said there, and what was said anywhere else than in its own. */
    in(who: string, chapter: string | undefined): Waits[] { return this.of(who).filter((w) => !w.chapter || w.chapter === chapter); }
    add(who: string, more: Waits[]): void {
        const was = this.of(who), now = more.filter((l) => !was.some((x) => x.id === l.id));
        if (now.length) this.keep(who, [...was, ...now].sort((a, b) => a.at - b.at));
    }
    /** Those were read, or don't matter any more. Without ids: none of them does. */
    over(who: string, ids?: string[]): void {
        const was = this.of(who), left = ids ? was.filter((l) => !ids.includes(l.id)) : [];
        if (left.length !== was.length) this.keep(who, left);
    }
    private keep(who: string, now: Waits[]): void {
        const { [who]: _, ...others } = this.all;
        this.all = now.length ? { ...others, [who]: now } : others;
        note(this.file, Object.keys(this.all).length ? this.all : null);
    }
}
