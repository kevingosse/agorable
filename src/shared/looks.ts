// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The bodies, the colours and the places there are, by name: for whoever chooses one without seeing them. They're drawn in
// src/ui/engine, and a test checks that both say the same.

/** only: just for those who run on that. */
export const BODIES: Record<string, { name: string; coats: string[]; only?: string }> = {
    mochi: { name: "Cat", coats: ["ginger", "smoke", "vanilla", "matcha"] },
    obol: { name: "Owl", coats: ["taupe", "night", "snow"] },
    boo: { name: "Ghost", coats: ["lavender", "mint", "peach"] },
    inky: { name: "Ink drop", coats: ["royal", "crimson", "moss"] },
    clippy: { name: "Paperclip", coats: ["steel", "gold"] },
    piper: { name: "Muse", coats: ["cream", "dusk"] },
    clawd: { name: "Clawd", coats: ["terracotta"], only: "claude" },
};
export const bodies = (harness: string): string[] => Object.keys(BODIES).filter((b) => !BODIES[b]!.only || BODIES[b]!.only === harness);
/** The eggs that chats are. */
export const SHELLS = ["cream", "sky", "rose", "sage", "lilac"];
/** For one more chat: two that are next to each other in the list are told apart by their eggs. */
export function freshShell(chats: { shell: string; began: number }[]): string {
    const last = chats.toSorted((x, y) => y.began - x.began).slice(0, 2).map((c) => c.shell), left = SHELLS.filter((s) => !last.includes(s));
    return left[Math.floor(Math.random() * left.length)]!;
}
export const PLACES: Record<string, string> = { quay: "The quay", olive: "The olive tree", stoa: "The stoa", square: "The square" };
/** What a room can have at first. */
export const COLORS = ["#4E73D2", "#A889CE", "#E59572", "#6DB594", "#C99A3C", "#D4506A"];

const any = <T>(from: T[]): T => from[Math.floor(Math.random() * from.length)]!;
/** A body that nobody has yet, if there's one left. */
export function freshBody(harness: string, taken: { species: string; coat: string }[]): { species: string; coat: string } {
    const all = bodies(harness).flatMap((species) => BODIES[species]!.coats.map((coat) => ({ species, coat }))), left = all.filter((b) => !taken.some((t) => t.species === b.species && t.coat === b.coat));
    return any(left.length ? left : all);
}
export const freshColor = (taken: { color: string }[]): string => COLORS.find((c) => !taken.some((t) => t.color === c)) ?? any(COLORS);
