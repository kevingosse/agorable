// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The parts of the list at the left, and in what order they are: those that are always there, and what extensions add to them.

export const PARTS: Record<string, string> = { rooms: "Rooms", assistants: "Assistants", chats: "Chats" };
/** What an extension has there. */
export const partOf = (extension: string): string => `x:${extension}`;

/** All that there are, from the top. What nobody has put anywhere comes after the rest, but not under the chats when those are
 *  the last: there are more of them every day, and nothing under them would stay in its place. */
export function arranged(order: string[], added: string[] = []): string[] {
    const all = [...Object.keys(PARTS).filter((x) => x !== "chats"), ...added.filter((x) => !(x in PARTS)), "chats"], said = order.filter((x, i) => all.includes(x) && order.indexOf(x) === i), last = said.at(-1) === "chats" ? said.splice(-1) : [];
    return [...said, ...all.filter((x) => !said.includes(x) && !last.includes(x)), ...last];
}
