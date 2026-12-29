// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The owl on Agorable's icon: 16 x 16 pixels, as on the coins of Athens. This is its left half, and the other is the same.

export const OWL: string[] = [
    "........", "..o.....", "..oo....", "..oyoooo", ".oyyyyyy", ".oyccccy", ".yciiccc", ".yciiccc",
    ".yciiccb", ".ycccccb", ".yyccccb", ".dyyccyy", ".dyyyyyy", "..dyydyy", "...ddyyy", "........",
].map((row) => row + [...row].reverse().join(""));
const INK = { c: "#FFF5E2", i: "#2B2233", b: "#D9702F" };
/** Its feathers: the light ones, those in the middle, and the dark ones. */
export const OWLS: Record<string, { o: string; y: string; d: string }> = {
    gold: { o: "#F6CE6B", y: "#E9B344", d: "#C98A2C" }, blue: { o: "#8FB8F2", y: "#5E8FE0", d: "#3F68B5" }, green: { o: "#9ADBA6", y: "#62B97A", d: "#3F8E58" },
    rose: { o: "#F7A9B8", y: "#E77A92", d: "#B9526C" }, violet: { o: "#C9B2F2", y: "#A283DD", d: "#7658B0" }, ash: { o: "#D5D2DC", y: "#A9A4B5", d: "#79738A" },
};
export const owlInk = (coat: string): Record<string, string> => ({ ...INK, ...(OWLS[coat] ?? OWLS.gold) });
