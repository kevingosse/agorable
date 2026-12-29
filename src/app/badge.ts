// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The number on the app's icon in the Windows taskbar, drawn by hand: there's nothing else there to draw it with.

const ROWS: Record<string, string[]> = {
    0: ["111", "101", "101", "101", "111"], 1: ["010", "110", "010", "010", "111"], 2: ["111", "001", "111", "100", "111"], 3: ["111", "001", "111", "001", "111"], 4: ["101", "101", "111", "001", "001"],
    5: ["111", "100", "111", "001", "111"], 6: ["111", "100", "111", "101", "111"], 7: ["111", "001", "010", "010", "010"], 8: ["111", "101", "111", "101", "111"], 9: ["111", "101", "111", "001", "111"], "+": ["000", "010", "111", "010", "000"],
};
export const SIZE = 32;

/** A red disc with a number in it, as BGRA pixels. */
export function badge(n: number): Buffer {
    const out = Buffer.alloc(SIZE * SIZE * 4), put = (x: number, y: number, r: number, g: number, b: number, a: number): void => { out.set([(b * a) / 255, (g * a) / 255, (r * a) / 255, a], (y * SIZE + x) * 4); };
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) { const far = Math.hypot(x - 15.5, y - 15.5), a = Math.max(0, Math.min(1, 16 - far)); if (a) put(x, y, 0xd1, 0x34, 0x4e, Math.round(a * 255)); }
    const text = n > 9 ? "9+" : String(n), k = text.length > 1 ? 3 : 4, w = (text.length * 4 - 1) * k, left = Math.round((SIZE - w) / 2), top = Math.round((SIZE - 5 * k) / 2);
    [...text].forEach((c, i) => ROWS[c]!.forEach((row, y) => [...row].forEach((on, x) => { if (on === "1") for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) put(left + (i * 4 + x) * k + dx, top + y * k + dy, 255, 255, 255, 255); })));
    return out;
}
