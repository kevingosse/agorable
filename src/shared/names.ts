// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who can be called what. In a room, a letter or a question, a name is all that anybody sees of somebody: so nobody can have the
// name of somebody else, or one that means the user or Agorable itself.

/** A name without what two of them may only seem to differ in: capitals, spaces, signs, and what isn't even seen. */
export const bare = (name: string): string => name.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "") || name.trim();

const MEANT = new Set(["you", "me", "it", "user", "theuser", "app", "agorable", "anybody", "anyone", "everybody", "everyone", "nobody"]);
/** Whether that means somebody, or everybody, already. */
export const isMeant = (name: string): boolean => MEANT.has(bare(name));

/** The one that's called that. An id is only what somebody was called when they came: when it's somebody else's name now, that's
 *  who is meant. */
export function called<T extends { id: string; name: string }>(name: string, all: Iterable<T>): T | null {
    const s = name.trim().toLowerCase(), those = [...all], named = those.filter((x) => x.name.toLowerCase() === s);
    return named.length === 1 ? named[0]! : those.find((x) => x.id === s) ?? named[0] ?? null;
}

/** As one would say them. */
export const list = (names: string[], and = "and"): string => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} ${and} ${names.at(-1)}`);
/** The same, of as many as fit on a line. */
export const few = (names: string[]): string => (names.length > 3 ? list([...names.slice(0, 2), `${names.length - 2} more`]) : list(names));
