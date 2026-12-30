// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user is told about when they're looking at something else.

import type { Assistant, Chat, Live, News, RoomInfo, Settings } from "../shared/types.ts";
import { chatKey, isNews } from "../shared/types.ts";

export interface Notice {
    /** The conversation it's about, and where a click on it goes. */
    where: string;
    title: string;
    body: string;
    /** It's for the user, and not only something said in a room. */
    mine: boolean;
}
export interface Known {
    settings: Settings;
    assistant(id: string): (Assistant & { live: Live }) | null;
    room(id: string): RoomInfo | null;
    chat(id: string): Chat | null;
}

const plain = (s: string): string => s.replace(/```[^\n]*\n?/g, "").replace(/[`*#]/g, "").replace(/\s+/g, " ").trim();
const short = (s: string): string => (s.length > 180 ? `${s.slice(0, 179)}…` : s);

/** Reads what happens, and says what's worth telling. Each question is told once. */
export function notices(known: () => Known): (n: News) => Notice | null {
    const asked = new Set<string>();
    return (n) => {
        const k = known(), { tell } = k.settings;
        if (n.type === "assistant" || n.type === "chat") {
            const { id, name, live: { ask, needs } } = n.type === "chat" ? { id: chatKey(n.chat.id), name: `“${n.chat.title}”`, live: n.chat.live } : n.assistant, there = `terminal:${id}`;
            if (needs !== "terminal" && needs !== "look") asked.delete(there);
            else if (!asked.has(there)) { asked.add(there); return tell === "nothing" ? null : { where: id, ...(needs === "look" ? { title: `${name} may need you`, body: "Nothing moves any more in the program it runs on. It may be asking you something." } : { title: `${name} needs you`, body: "The program it runs on has something for you to do before it can go on." }), mine: true }; }
            if (!ask || asked.has(ask.id)) return null;
            asked.add(ask.id);
            return tell === "nothing" ? null : { where: id, title: `${name} needs your OK`, body: short(`${ask.what}: ${plain(ask.detail)}`), mine: true };
        }
        if (n.type !== "line" || tell === "nothing" || !isNews(n.where, n.line)) return null;
        const { line, where } = n, text = short(plain(line.text) || (line.files?.length ? "A file" : ""));
        if (where.startsWith("room:")) return tell === "all" ? { where, title: k.room(where.slice(5))?.name ?? "A room", body: `${line.name ?? "Somebody"}: ${text}`, mine: false } : null;
        return { where, title: (where.startsWith("chat:") ? k.chat(where.slice(5))?.title : k.assistant(where)?.name) ?? "Agorable", body: text, mine: true };
    };
}
