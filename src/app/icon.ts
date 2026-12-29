// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The owl, for the window and for next to the clock, made of the same pixels as in the window.

import { nativeImage } from "electron";
import type { NativeImage } from "electron";
import { OWL, owlInk } from "../shared/owl.ts";

/** size: a multiple of 16. news: with a red dot, for what hasn't been read. coat: its colour. */
export function owl(size: number, news = false, coat = "gold"): NativeImage {
    const out = Buffer.alloc(size * size * 4), k = size / 16, inks = owlInk(coat);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const ink = inks[OWL[Math.floor(y / k)]![Math.floor(x / k)]!], dot = news && Math.hypot(x / k - 12, y / k - 3.5) < 3.6;
        const c = dot ? "#D1344E" : ink;
        if (c) out.set([parseInt(c.slice(5, 7), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(1, 3), 16), 255], (y * size + x) * 4);
    }
    return nativeImage.createFromBitmap(out, { width: size, height: size });
}
