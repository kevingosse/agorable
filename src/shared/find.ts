// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's looked for in what was said: words, in any order, each from its beginning, whatever the accents and the capitals. What's
// between quotes is looked for as it is.

import { plain } from "./md.ts";

const LIKE: Record<string, string> = { a: "aàáâãäåāą", c: "cçćč", d: "dď", e: "eèéêëēęě", g: "gğ", i: "iìíîïīı", l: "lł", n: "nñńň", o: "oòóôõöøō", r: "rř", s: "sśšş", t: "tť", u: "uùúûüūů", y: "yýÿ", z: "zźżž" };
const bare = (s: string): string => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const like = (word: string): string => [...bare(word)].map((c) => (LIKE[c] ? `[${LIKE[c]}]` : c.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&"))).join("");
/** (a word begins somewhere in most languages, but not in those that are written without spaces) */
const spaced = (word: string): boolean => /^[\p{L}\p{N}]/u.test(word) && !/^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u.test(word);

export interface Query {
    /** Each has to be there. */
    all: RegExp[];
    /** What a line that has them must have too, as it's written in a file: to pass over all the others quickly. */
    quick: RegExp;
}

/** Null: there's nothing to look for in that. */
export function query(text: string): Query | null {
    const terms = [...text.matchAll(/"([^"]+)"|[^\s"]+/g)].map((m) => (m[1] ?? m[0]).trim().split(/\s+/)).filter((t) => t.some((w) => /[\p{L}\p{N}]/u.test(w)));
    if (!terms.length) return null;
    const longest = terms.flat().reduce((a, b) => (b.length > a.length ? b : a)), end = (w: string): string => w.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") || w;
    return {
        all: terms.map((t) => { const words = t.length > 1 ? t : [end(t[0]!)]; return new RegExp(`${spaced(words[0]!) ? "(?<![\\p{L}\\p{N}])" : ""}${words.map(like).join("\\s+")}`, "iu"); }),
        quick: new RegExp(like(end(longest)), "iu"),
    };
}
export const has = (q: Query, text: string): boolean => q.all.every((r) => r.test(text));

/** The part of a text where those words are, on one line. */
export function around(q: Query, text: string, size = 170): string {
    const one = plain(text), at = Math.max(0, Math.min(...q.all.map((r) => { const i = one.search(r); return i < 0 ? one.length : i; })));
    if (one.length <= size) return one;
    const to = Math.max(0, Math.min(at === one.length ? 0 : at - 45, one.length - size)), from = to ? one.indexOf(" ", to) + 1 || to : 0, cut = one.slice(from, from + size);
    return `${from ? "…" : ""}${from + size < one.length ? `${cut.replace(/\s+\S*$/, "")}…` : cut}`;
}

/** A text in pieces: those that were looked for, and what's between them. */
export function pieces(q: Query, text: string): { text: string; found: boolean }[] {
    const marks: [number, number][] = q.all.flatMap((r) => [...text.matchAll(new RegExp(r.source, "giu"))].map((m): [number, number] => [m.index, m.index + m[0].length])).sort((a, b) => a[0] - b[0]), out: { text: string; found: boolean }[] = [];
    let at = 0;
    for (const [from, to] of marks) {
        if (from < at) continue;
        if (from > at) out.push({ text: text.slice(at, from), found: false });
        out.push({ text: text.slice(from, to), found: true });
        at = to;
    }
    if (at < text.length) out.push({ text: text.slice(at), found: false });
    return out;
}

/** How well something is called by what's typed: by the beginning of its name, by a word of it, by what goes with it. 9: not
 *  at all. Lower is better. */
export function rank(typed: string, name: string, ...others: string[]): number {
    const q = query(typed);
    if (!q) return 9;
    if (bare(name).startsWith(bare(typed.trim()))) return 0;
    return has(q, name) ? 1 : has(q, [name, ...others].join(" ")) ? 2 : bare(name).includes(bare(typed.trim())) ? 3 : 9;
}
