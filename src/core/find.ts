// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Finds something in all that was ever said. There's no index: the files are read from their end, a piece at a time, and that's
// quick enough for years of them. What was said last comes first.

import * as fs from "node:fs/promises";
import { around, has, query } from "../shared/find.ts";
import type { Query } from "../shared/find.ts";
import { whoseIs } from "../shared/types.ts";
import type { Assistant, Hit, Line } from "../shared/types.ts";

const PIECE = 256 * 1024;
/** How many files are open at once: there may be thousands of conversations. */
const OPEN = 24;
/** only: which of what's in there counts. */
export interface Place { where: string; file: string; only?: (l: Line) => boolean }
export interface Looking {
    many: number;
    /** Only what was said before that. */
    before?: number;
    /** Nobody wants to know any more. */
    over?: () => boolean;
    /** Which assistant it's for: of what they write to each other it finds what it got itself. Without it, it's for the user. */
    reader?: string;
}

/** (what Agorable notes on the side isn't something that was said, but for what others wrote) */
const said = (l: Line, letters: boolean): boolean => !!l.text && (l.from !== "app" || letters && !!l.letter);

async function inside({ where, file, only = () => true }: Place, q: Query, { many, before = Infinity, over = () => false, reader = whoseIs(where) }: Looking): Promise<Hit[]> {
    const fd = await fs.open(file).catch(() => null), hits: Hit[] = [];
    if (!fd) return hits;
    try {
        let rest = Buffer.alloc(0);
        for (let to = (await fd.stat()).size; to > 0 && hits.length < many && !over();) {
            const from = Math.max(0, to - PIECE), piece = Buffer.alloc(to - from);
            await fd.read(piece, 0, piece.length, from);
            const all = rest.length ? Buffer.concat([piece, rest]) : piece, first = from ? all.indexOf(10) + 1 : 0;
            to = from;
            // (a line that's longer than that: the rest of it comes before)
            if (from && !first) { rest = all; continue; }
            rest = all.subarray(0, first);
            if (!q.quick.test(all.toString("utf8", first))) continue;
            for (let end = all.length; end > first && hits.length < many;) {
                const at = Math.max(first, all.lastIndexOf(10, end - 2) + 1), line = all.toString("utf8", at, end);
                end = at;
                if (!q.quick.test(line)) continue;
                let l: Line;
                try { l = JSON.parse(line) as Line; } catch { continue; }
                if (l.at >= before || !said(l, reader === whoseIs(where)) || !only(l) || !has(q, l.text)) continue;
                hits.push({ where, pos: from + at, at: l.at, from: l.from, ...(l.n ? { n: l.n } : {}), ...(l.letter ? { name: l.letter } : l.name ? { name: l.name } : {}), text: around(q, l.text) });
            }
        }
    } finally { await fd.close(); }
    return hits;
}

export async function find(places: Place[], text: string, o: Looking): Promise<Hit[]> {
    const q = query(text);
    if (!q) return [];
    const all: Hit[] = [], left = places.values();
    await Promise.all(Array.from({ length: OPEN }, async () => { for (const p of left) all.push(...await inside(p, q, o)); }));
    return all.sort((a, b) => b.at - a.at).slice(0, o.many);
}

// ---------- whose job that is ----------

// (words that say nothing about a job, in the languages that come most often)
const COMMON = new Set(("about above after again against ahead all also always and another any anybody anyone anything are around ask asked back because been before being below best better between both but buy call came can cannot come could day days did didn does doesn doing don done down each easy either else end enough even ever every everybody everyone everything few find first for from full gave get gets getting give given goes going gone good got had has have having her here hers him his hour how its into isn just keep kept kind knew know known last late later least less let like little long look looking lot lots made make makes making many may maybe mean might mine minute month more most much must myself near need needs never new next nice nobody not nothing now off often old once one only open other others our out over own part people place please put question quick quite rather ready real really right said same say says see seen send set several shall she should show since small some somebody someone something sometimes soon still stop such sure take takes tell than thank thanks that the their them then there these they thing things think this those though three through time times today together told tomorrow tonight too took tried try trying two under until upon use used user uses using very want wants was way ways week well went were what whatever when where whether which while who whole whom whose why will with within without won word words work works would write writes writing written year yes yesterday yet you your yours " +
    "aux avec avoir bien bon bonne car ces cet cette ceux chaque chez comme comment dans des donc dire dit elle elles encore entre est été être faire fait faut hier ici ils jamais jour les leur leurs lui mais merci mes moi mois moins mon même nos notre nous oui par parce pas peu peut peux plus pour pourquoi pouvez près puis quand que quel quelle quelque quelqu qui quoi rien sans ses seulement soit son sont sous suis sur tes toi ton toujours tous tout toute toutes trop très une vers veux voir vos votre vous").split(" "));
/** The words of a text that say what it's about, cut down to what plants, plant and planting have in common. */
function topics(text: string): Set<string> {
    const words = text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").match(/[\p{L}\p{N}]{3,}/gu) ?? [];
    return new Set(words.filter((w) => !COMMON.has(w)).map((w) => (w.length > 4 ? w.replace(/(?<=.{3})(ings?|ed|e?s|e)$/, "") : w)));
}

/** Somebody who's there, and what else is known about them: what the user has told them, and what they wrote down. */
export interface Known { a: Pick<Assistant, "id" | "name" | "job" | "role">; told: string[]; notes: string }
/** Whose job that sounds like, when it's clearly one's and nobody else's. */
export function suits(text: string, all: Known[]): string | null {
    const about = topics(text);
    // (it's called by its name)
    const called = all.filter(({ a }) => a.name.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${a.name.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text));
    if (called.length) return called.length === 1 ? called[0]!.a.id : null;
    if (!about.size) return null;
    const knows = all.map(({ a, told, notes }) => {
        const often = new Map<string, number>(), all = new Map<string, number>(), more = (words: Iterable<string>, n: number): void => { for (const w of words) all.set(w, Math.max(all.get(w) ?? 0, n)); };
        for (const t of told) for (const w of topics(t)) often.set(w, (often.get(w) ?? 0) + 1);
        more(topics(notes), 1.5);
        more(topics(a.role), 2);
        more([...often].filter(([, n]) => n > 1).map(([w]) => w), 2);
        more(topics(a.job), 3);
        return { id: a.id, all };
    });
    const score = knows.map(({ id, all }) => ({ id, n: [...about].reduce((n, w) => n + (all.get(w) ?? 0) / Math.max(1, knows.filter((k) => k.all.has(w)).length), 0) })).sort((x, y) => y.n - x.n);
    return score[0] && score[0].n >= 2 && score[0].n >= 1.5 * (score[1]?.n ?? 0) ? score[0].id : null;
}
