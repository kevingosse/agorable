// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user is told about when they're looking at something else.

import type { Assistant, Chat, Line, Live, News, RoomInfo, Settings } from "../shared/types.ts";
import { BETWEEN, chatKey, isNews, whoseIs } from "../shared/types.ts";

export interface Notice {
    /** The conversation it's about, and where a click on it goes. */
    where: string;
    title: string;
    body: string;
    /** It's for the user, and not only something said in a room. */
    mine: boolean;
    /** What was said, when it's about that. */
    line?: Line;
}
export interface Known {
    settings: Settings;
    assistant(id: string): (Assistant & { live: Live }) | null;
    room(id: string): RoomInfo | null;
    chat(id: string): Chat | null;
    /** Whether somebody, or a chat, is in the middle of a turn. */
    busy(who: string): boolean;
}

const plain = (s: string): string => s.replace(/```[^\n]*\n?/g, "").replace(/[`*#]/g, "").replace(/\s+/g, " ").trim();
const short = (s: string): string => (s.length > 180 ? `${s.slice(0, 179)}…` : s);

/** Reads what happens, and says what's worth telling. A question is told at once, and only once. What somebody says is told when their
 *  turn is over, and then it's the last thing: there may be many on the way there. */
export function notices(known: () => Known): (n: News) => Notice[] {
    const asked = new Set<string>();
    /** What was said in a turn that goes on: by whom, and there the last thing in each conversation. */
    const later = new Map<string, Map<string, Notice>>();
    const over = (who: string): Notice[] => { const all = [...later.get(who)?.values() ?? []]; later.delete(who); return all; };
    const needsYou = (k: Known, id: string, name: string, { ask, needs }: Live): Notice | null => {
        const there = `terminal:${id}`, { tell } = k.settings;
        if (needs !== "terminal" && needs !== "look") asked.delete(there);
        else if (!asked.has(there)) { asked.add(there); return tell === "nothing" ? null : { where: id, ...(needs === "look" ? { title: `${name} may need an answer`, body: "" } : { title: `${name} needs an answer`, body: "" }), mine: true }; }
        if (!ask || asked.has(ask.id)) return null;
        asked.add(ask.id);
        return tell === "nothing" ? null : { where: id, title: `${name} needs your OK`, body: short(`${ask.what}: ${plain(ask.detail)}`), mine: true };
    };
    return (n) => {
        const k = known(), { tell } = k.settings;
        if (n.type === "assistant" || n.type === "chat") {
            const { id, name, live } = n.type === "chat" ? { id: chatKey(n.chat.id), name: `“${n.chat.title}”`, live: n.chat.live } : n.assistant, needs = needsYou(k, id, name, live), said = k.busy(id) ? [] : over(id);
            return [...(tell === "nothing" ? [] : said), ...(needs ? [needs] : [])];
        }
        // (the user has seen it meanwhile, or it isn't there any more)
        if (n.type === "read" || n.type === "cleared") for (const all of later.values()) all.delete(n.where);
        if (n.type === "assistant-gone") later.delete(n.id);
        // (what they write to each other is there for whoever wants to look: it isn't for the user)
        if (n.type !== "line" || n.where === BETWEEN || tell === "nothing" || !isNews(n.where, n.line)) return [];
        const { line, where } = n, text = short(plain(line.text) || (line.files?.length ? "A file" : "")), room = where.startsWith("room:"), who = line.from === "it" ? where : line.from;
        if (room && tell !== "all") return [];
        const is: Notice = room ? { where, title: k.room(where.slice(5))?.name ?? "A room", body: `${line.name ?? "Somebody"}: ${text}`, mine: false, line }
            : { where, title: (where.startsWith("chat:") ? k.chat(where.slice(5))?.title : k.assistant(whoseIs(where))?.name) ?? "Agorable", body: text, mine: true, line };
        if (!k.busy(who)) return [is];
        const all = later.get(who) ?? new Map<string, Notice>();
        // (what was said last is told last)
        all.delete(where);
        later.set(who, all.set(where, is));
        return [];
    };
}
