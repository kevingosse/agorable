// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What extensions bring for the eyes: bodies for assistants, and places for rooms. Each is a file with nothing but data in it, so
// one that a stranger made can't do anything. What draws a body in the window reads it here too, and says all that's wrong with
// it at once, for whoever made it to correct it in one go. (resources/extension/MASCOTS.md is the guide they have for it.)

import * as fs from "node:fs";
import * as path from "node:path";
import "../ui/engine/core.js";
import "../ui/engine/glyphs.js";
import "../ui/engine/rig.js";
import "../ui/engine/body.js";
import "../ui/engine/pack.js";
import { reads } from "../shared/scene.ts";
import type { Drawing } from "../shared/scene.ts";
import { bodyOf } from "../shared/looks.ts";
import type { Mascot } from "../shared/types.ts";

const { compileMascot } = (globalThis as unknown as { Clawd: { compileMascot(pack: object, id: string): unknown } }).Clawd;
const LONG = 80_000, COATS = 8, HEX = /^#[0-9a-f]{6}$/i;

const isMap = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
function data(dir: string, file: string): Record<string, unknown> {
    let x: unknown;
    const text = fs.readFileSync(path.join(dir, file), "utf8");
    if (text.length > LONG) throw new Error(`${file} is ${text.length} characters long; at most ${LONG}.`);
    try { x = JSON.parse(text); } catch (err) { throw new Error(`${file} can't be read: ${err instanceof Error ? err.message : String(err)}`); }
    if (!isMap(x)) throw new Error(`${file} should be an object: { "name": … }.`);
    return x;
}
/** The colour that the app uses for whoever wears that one: in between, so that it can be read on light and on dark. */
function between(color: string): string {
    const [r, g, b] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16) / 255) as [number, number, number], hi = Math.max(r, g, b), lo = Math.min(r, g, b), l = (hi + lo) / 2, d = hi - lo;
    const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0, h = d ? (hi === r ? ((g - b) / d + 6) % 6 : hi === g ? (b - r) / d + 2 : (r - g) / d + 4) : 0, to = Math.max(0.42, Math.min(0.66, l)), c = (1 - Math.abs(2 * to - 1)) * s;
    return `#${[5, 3, 1].map((n) => { const k = (n + h) % 6; return Math.round((to + c / 2 - c * Math.max(0, Math.min(1, Math.min(k, 4 - k)))) * 255).toString(16).padStart(2, "0"); }).join("")}`.toUpperCase();
}

/** ext: whose it is. */
export function mascot(dir: string, ext: string, file: string): Mascot {
    const { coats: given, desk = [0, 0], accent, ...is } = data(dir, file), base = path.basename(file, ".json"), wrong: string[] = [], colors = isMap(is.colors) ? is.colors : {};
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(base)) wrong.push("its file is called with small letters, digits and dashes, and .json at the end.");
    if (!Array.isArray(desk) || desk.length !== 2 || !desk.every((n) => Number.isInteger(n) && Math.abs(n) <= 24)) wrong.push('"desk" is how far from its feet its laptop goes: [0, 0], in its own pixels.');
    const of = (at: string, x: unknown, usual: unknown): string => { if (x === undefined) return typeof usual === "string" && HEX.test(usual) ? between(usual) : "#8A8296"; if (typeof x === "string" && HEX.test(x)) return x; wrong.push(`${at}"accent" is ${JSON.stringify(x)}; colours are "#RRGGBB".`); return "#8A8296"; };
    const tries = (x: object, at = ""): void => { try { compileMascot(x, base); } catch (err) { wrong.push(...((err as { problems?: string[] }).problems ?? [String(err)]).map((p) => at + p)); } };
    tries(is);
    const all: Mascot["coats"] = {};
    if (given === undefined) all.usual = { accent: of("", accent, colors.B) };
    else if (!isMap(given) || !Object.keys(given).length || Object.keys(given).length > COATS) wrong.push(`"coats" are the colours it comes in, ${COATS} at most: { "red": {}, "arctic": { "accent": "#8FA6BC", "colors": { "B": "#EEF1F5" } } }.`);
    else for (const [name, c] of Object.entries(given)) {
        const at = `coats."${name}": `;
        if (!/^[a-z][a-z0-9 -]{0,19}$/i.test(name)) { wrong.push(`${at}that's its name, 20 letters at most.`); continue; }
        if (!isMap(c) || (c.colors !== undefined && !isMap(c.colors))) { wrong.push(`${at}it's { "accent", "colors" }, and {} for one that's as it's drawn.`); continue; }
        const dye = c.colors as Record<string, string> | undefined;
        // (what's wrong with all of it is only said once)
        if (dye && !wrong.length) tries({ ...is, colors: { ...colors, ...dye } }, at);
        all[name] = { accent: of(at, c.accent, dye?.B ?? colors.B), ...(dye ? { colors: dye } : {}) };
    }
    if (wrong.length) throw new Error(wrong.map((w) => `${file}: ${w}`).slice(0, 20).join("\n"));
    return { id: bodyOf(ext, base), file, name: String(is.name).trim(), desk: desk as [number, number], coats: all, is };
}
/** One that's called as its file, when it doesn't say. */
export function place(dir: string, file: string): { file: string; drawing: Drawing } {
    const x = data(dir, file), d = reads({ ...x, id: null, name: x.name ?? path.basename(file, ".json").replace(/[-_]+/g, " ") });
    if (!d) throw new Error(`${file}: there's nothing in it that can be drawn. It has "where", "ground", "far" or "things".`);
    return { file, drawing: d };
}
