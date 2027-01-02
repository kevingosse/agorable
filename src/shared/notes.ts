// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's said about notes that are somewhere else and may come into somebody's memory: for the window, and for an assistant who's asked.

import { few, list } from "./names.ts";
import type { Notes } from "./types.ts";

/** What they're called, without the one that only lists the others. */
export const titles = (all: Notes[]): string[] => all.flatMap((n) => n.files.filter((f) => !/^memory\.md$/i.test(f.path)).map((f) => f.path.split("/").pop()!.replace(/\.\w+$/, "")));
/** How many that makes. (With nothing but that list, it's one) */
export const howMany = (all: Notes[]): string => { const n = Math.max(1, titles(all).length); return `${n} ${n > 1 ? "memories" : "memory"}`; };
/** The folder that they're about, by its name. */
export const aboutOf = ({ about }: Notes): string => about.split(/[\\/]/).filter(Boolean).pop() ?? about;
/** "Claude Code has 12 memories about tides: harbour, moon and 10 more". program: what one of them is called. */
export const knows = (all: Notes[], program: (id: string) => string): string => {
    const who = [...new Set(all.flatMap((n) => (n.from ? [program(n.from)] : [])))], names = few(titles(all));
    return `${list(who)} ${who.length > 1 ? "have" : "has"} ${howMany(all)} about ${list([...new Set(all.map(aboutOf))])}${names ? `: ${names}` : ""}`;
};
