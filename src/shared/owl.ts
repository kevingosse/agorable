// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The owl on Agorable's icon: 16 x 16 pixels, as on the coins of Athens. This is its left half, and the other is the same.

export const OWL: string[] = [
    "........", "..o.....", "..oo....", "..oyoooo", ".oyyyyyy", ".oyccccy", ".yciiccc", ".yciiccc",
    ".yciiccb", ".ycccccb", ".yyccccb", ".dyyccyy", ".dyyyyyy", "..dyydyy", "...ddyyy", "........",
].map((row) => row + [...row].reverse().join(""));
export const OWL_INK: Record<string, string> = { o: "#F6CE6B", y: "#E9B344", d: "#C98A2C", c: "#FFF5E2", i: "#2B2233", b: "#D9702F" };
