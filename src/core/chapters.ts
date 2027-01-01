// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The conversations that somebody has had. One begins when they wake up with nothing but their memory, and it can be gone on with at any
// time after that: so what's needed for it is kept with it. Each of them has a folder, and which one they're in is only a name in a file.
// So nothing has to be moved while somebody still writes there, and one that was deleted is back in the list once its folder is.

import * as fs from "node:fs";
import * as path from "node:path";
import { isSaid } from "../shared/types.ts";
import type { Chapter, Line } from "../shared/types.ts";
import { isSlug, note, readJson } from "./files.ts";
import type { Up } from "./home.ts";
import { Log } from "./log.ts";
import { titleOf } from "./words.ts";

/** What its title is worth: what it has said itself is only better than nothing; then comes what it woke up for, then what the user has
 *  said there first, then what its program has found for it, and then what the user calls it. */
export const SAID = 1, WOKEN = 2, ASKED = 3, FOUND = 4, NAMED = 5;
/** What's kept of one. */
export interface KeptChapter extends Chapter {
    worth: number;
    /** Somebody has been awake in it. Until then it's still the next one. */
    woke: boolean;
    /** Where its program can go on with it. Null: nobody knows, and there's only what was said. */
    up: Up | null;
}
const BLANK: KeptChapter = { id: "", title: "", began: 0, at: 0, worth: 0, woke: false, up: null };

/** What's known of it once that was said there too. */
export function noted(c: KeptChapter, l: Line): KeptChapter {
    const first = l.turn === "up" ? /^Woke up: (.+)$/s.exec(l.text)?.[1] : undefined, worth = l.from === "you" ? ASKED : l.time || l.letter || first ? WOKEN : l.from === "app" ? 0 : SAID;
    const now = { ...c, began: c.began || l.at, at: isSaid(l) || l.time || !c.at ? l.at : c.at, woke: c.woke || l.turn === "up" };
    return worth > c.worth ? { ...now, title: titleOf(first ?? (l.letter ? `${l.letter}: ${l.text}` : l.text), l.files), worth } : now;
}

/** What one is called that began then. (In a list of files, they're in that order) */
function named(at: number): string {
    const d = new Date(at), two = (n: number): string => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
}

export class Chapters {
    private readonly dir: (who: string) => string;
    private readonly all = new Map<string, { now: string; known: Map<string, KeptChapter> }>();

    constructor(dir: (who: string) => string) { this.dir = dir; }

    folder(who: string, id = this.now(who)): string { return path.join(this.dir(who), id); }
    file(who: string, id?: string): string { return path.join(this.folder(who, id), "talk.jsonl"); }
    /** All of them, the one that began first comes first. */
    ids(who: string): string[] { try { return fs.readdirSync(this.dir(who), { withFileTypes: true }).filter((d) => d.isDirectory() && isSlug(d.name)).map((d) => d.name).sort(); } catch { return []; } }
    has(who: string, id: string): boolean { return isSlug(id) && (id === this.now(who) || fs.existsSync(this.folder(who, id))); }
    private its(who: string): { now: string; known: Map<string, KeptChapter> } {
        let is = this.all.get(who);
        if (!is) {
            const now = readJson<{ now?: unknown }>(path.join(this.dir(who), "now.json"))?.now;
            this.all.set(who, is = { now: isSlug(now) ? now : this.ids(who).at(-1) ?? named(Date.now()), known: new Map() });
        }
        return is;
    }
    /** The one that they're in, or were in last. (Nothing may have been said there yet: then there's no folder either) */
    now(who: string): string { return this.its(who).now; }
    goTo(who: string, id: string): void { this.its(who).now = id; note(path.join(this.dir(who), "now.json"), { now: id }); }
    /** The next one. Where nobody has been awake yet, that's still the one. */
    next(who: string): string {
        if (!this.get(who).woke) return this.now(who);
        const is = named(Date.now());
        for (let n = 1; ; n++) { const id = n > 1 ? `${is}-${n}` : is; if (!this.has(who, id)) return id; }
    }

    get(who: string, id = this.now(who)): KeptChapter {
        const { known } = this.its(who), is = known.get(id);
        if (is) return is;
        // (without the other file there's still all that was said)
        const kept = readJson<Partial<KeptChapter>>(path.join(this.folder(who, id), "chapter.json")), c = { ...BLANK, ...(kept ?? told(this.file(who, id))), id };
        known.set(id, c);
        if (!kept && c.began) this.save(who, c);
        return c;
    }
    private save(who: string, { id, ...c }: KeptChapter): void { note(path.join(this.folder(who, id), "chapter.json"), c); }
    /** Says something about it, and whether that wasn't known. */
    keep(who: string, id: string, what: Partial<Omit<KeptChapter, "id">>): boolean {
        const was = this.get(who, id), now = { ...was, ...what, id };
        if (JSON.stringify(was) === JSON.stringify(now)) return false;
        this.its(who).known.set(id, now);
        this.save(who, now);
        return true;
    }
    /** That was said in it. True: it isn't the same in the list any more. */
    said(who: string, id: string, l: Line): boolean { const was = this.get(who, id).title; this.keep(who, id, noted(this.get(who, id), l)); return was !== this.get(who, id).title; }

    /** Those in which something was said, the last one first. */
    async list(who: string): Promise<Chapter[]> {
        const { known } = this.its(who), ids = this.ids(who), strange = ids.filter((id) => !known.has(id));
        // (there may be years of them)
        for (let i = 0; i < strange.length; i += 64) await Promise.all(strange.slice(i, i + 64).map(async (id) => {
            const text = await fs.promises.readFile(path.join(this.folder(who, id), "chapter.json"), "utf8").catch(() => "");
            let kept: Partial<KeptChapter> | null = null;
            try { kept = JSON.parse(text) as Partial<KeptChapter>; } catch { /* then it's looked up in what was said */ }
            if (kept && !known.has(id)) known.set(id, { ...BLANK, ...kept, id });
        }));
        return ids.map((id) => this.get(who, id)).filter((c) => c.title).sort((a, b) => b.at - a.at).map(({ id, title, began, at, context }) => ({ id, title, began, at, ...(context ? { context } : {}) }));
    }
    /** Its folder isn't there any more. */
    drop(who: string, id: string): void { const is = this.its(who); is.known.delete(id); if (is.now === id) { is.now = named(Date.now()); if (is.now === id) is.now += "-2"; note(path.join(this.dir(who), "now.json"), { now: is.now }); } }
    forget(who: string): void { this.all.delete(who); }

    /** Until 0.11, all that was ever said to somebody was in one file. There, another conversation began whenever they had been put to
     *  sleep. (What was cleared, and is back from where it was put, is in a file of its own. That's older than what came after it) Gives
     *  back those that were made of it. */
    settle(who: string): string[] {
        const own = path.dirname(this.dir(who)), cleared = (f: string): number => Number(/^talk-(\d+)\.jsonl$/.exec(f)?.[1] ?? Infinity), old = fs.existsSync(own) ? fs.readdirSync(own).filter((f) => /^talk(-\d+)?\.jsonl$/.test(f)).sort((a, b) => cleared(a) - cleared(b)) : [];
        return old.flatMap((f) => {
            const file = path.join(own, f), made = parts(fs.readFileSync(file)).flatMap(({ bytes, lines }) => (lines.every((l) => l.cleared !== undefined) ? [] : [this.adds(who, bytes, lines)]));
            if (made.length && (f === "talk.jsonl" || !readJson(path.join(this.dir(who), "now.json")))) this.goTo(who, made.at(-1)!);
            fs.rmSync(file, { force: true });
            return made;
        });
    }
    private adds(who: string, bytes: Buffer, lines: Line[]): string {
        const is = named(lines[0]!.at);
        for (let n = 1; ; n++) {
            const id = n > 1 ? `${is}-${n}` : is, file = this.file(who, id), there = fs.existsSync(file);
            if (!there) { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(`${file}.new`, bytes); fs.renameSync(`${file}.new`, file); }
            // (it's there already when this was cut short the last time, and something may have been said since)
            if (!fs.readFileSync(file).subarray(0, bytes.length).equals(bytes)) { if (there) continue; throw new Error(`${file} isn't what was written there.`); }
            const c = { ...lines.reduce(noted, BLANK), id };
            if (there) this.get(who, id); else { this.its(who).known.set(id, c); this.save(who, c); }
            return id;
        }
    }
}

/** What's known of one from what was said in it. */
function told(file: string): Partial<KeptChapter> {
    if (!fs.existsSync(file)) return {};
    const log = new Log(file), { title, worth, began, woke } = log.page(0, 400, false).lines.reduce(noted, BLANK), last = log.lines.findLast(isSaid) ?? log.lines.at(-1);
    // (what Agorable has noted there before anybody was awake is the beginning of the next one)
    return { title, worth, began, at: last?.at ?? began, woke: woke || log.lines.some((l) => l.turn || l.from !== "app" && l.from !== "you") };
}

/** A file with all that was ever said, by conversation, each as it's in there. */
function parts(all: Buffer): { bytes: Buffer; lines: Line[] }[] {
    const out: { bytes: Buffer; lines: Line[] }[] = [];
    let from = 0, lines: Line[] = [];
    for (let at = 0; at < all.length;) {
        const next = all.indexOf(10, at) + 1 || all.length;
        let l: Line | null = null;
        try { l = JSON.parse(all.toString("utf8", at, next)) as Line; } catch { /* (a damaged one goes along) */ }
        at = next;
        if (l) lines.push(l);
        if (at < all.length && !(l?.turn === "down" && /^Went to sleep/.test(l.text))) continue;
        if (lines.length) { out.push({ bytes: all.subarray(from, at), lines }); from = at; lines = []; }
    }
    return out;
}
