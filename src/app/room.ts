// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where there's room on the desktop: for one more to stand, for a conversation next to it, for the line that asks something.
// Points and areas are the system's own: every screen is somewhere on the same plane.

import type { Point } from "../shared/types.ts";

export interface Area { x: number; y: number; width: number; height: number }
/** Somebody who stands there: its feet, half as wide as it is, and how tall. */
export interface Standing extends Point { half: number; tall: number }

const clamp = (v: number, from: number, to: number): number => Math.max(from, Math.min(v, to));
export const holds = (a: Area, p: Point, by = 0): boolean => p.x >= a.x - by && p.y >= a.y - by && p.x < a.x + a.width + by && p.y < a.y + a.height + by;
const far = (a: Area, p: Point): number => Math.hypot(p.x - clamp(p.x, a.x, a.x + a.width), p.y - clamp(p.y, a.y, a.y + a.height));
/** The screen where that is, or the nearest one. */
export const nearest = <T extends Area>(all: T[], p: Point): T => all.reduce((best, a) => (far(a, p) < far(best, p) ? a : best));

/** The edges of something. */
export type Edges = Record<"left" | "top" | "right" | "bottom", number>;
const edges = ({ x, y, width, height }: Area): Edges => ({ left: x, top: y, right: x + width, bottom: y + height });
/** What of a window is on a screen, as that's measured in the window. */
export const inside = (a: Area, win: Area): Edges => ({ left: Math.max(0, a.x - win.x), top: Math.max(0, a.y - win.y), right: Math.min(win.width, a.x + a.width - win.x), bottom: Math.min(win.height, a.y + a.height - win.y) });

/** How far somebody's feet can go on a screen, for all of it to be seen. */
const ground = (a: Area, { half, tall }: { half: number; tall: number }): Edges => ({ left: a.x + Math.min(half, a.width / 2), top: a.y + Math.min(tall + 4, a.height), right: a.x + a.width - Math.min(half, a.width / 2), bottom: a.y + a.height - 2 });
/** There, or as near as it can be and still be seen whole: that screen may be gone, or smaller than it was. */
export function onScreen(all: Area[], p: Point, me: { half: number; tall: number }): Point {
    const g = ground(nearest(all, p), me);
    return { x: clamp(p.x, g.left, g.right), y: clamp(p.y, g.top, g.bottom) };
}

/** Room for one more: near `to` (at first, the lower right corner), beside Agorable's window rather than over it, and never on
 *  somebody. While there's room, along the bottom and a bubble's width apart, so that what one says isn't written over another's
 *  face. */
export function roomFor(area: Area, me: { half: number; tall: number }, others: Standing[], window: Area | null = null, to: Point | null = null): Point {
    const half = Math.max(me.half + 10, 46), tall = me.tall + 14, right = area.x + area.width, bottom = area.y + area.height;
    const from = to && holds(area, to) ? to : { x: right - half - 16, y: bottom - 12 };
    const on = (x: number, y: number): boolean => !!window && x + half > window.x && x - half < window.x + window.width && y > window.y && y - tall < window.y + window.height;
    const crowd = (x: number, y: number): number => others.reduce((n, p) => n + (Math.abs(p.y - y) < 240 ? Math.max(0, 210 - Math.abs(p.x - x)) : 0), 0);
    let best = from, least = Infinity;
    const ys = [from.y];
    for (let y = from.y - 24; y > area.y + tall + 60; y -= 24) ys.push(y);
    for (let y = from.y + 24; y <= bottom - 12; y += 24) ys.push(y);
    for (const y of ys) for (let x = area.x + half + 12; x < right - half - 12; x += 12) {
        const costs = Math.abs(x - from.x) * 0.7 + Math.abs(y - from.y) * 2 + crowd(x, y) * 1.1 + (on(x, y) ? 1500 : 0)
            + (others.some((p) => Math.abs(p.x - x) < half + p.half && y > p.y - p.tall - 26 && y - tall - 12 < p.y) ? 9000 : 0);
        if (costs < least) { least = costs; best = { x, y }; }
    }
    return { x: Math.round(best.x), y: Math.round(best.y) };
}

/** Where something opens over an icon next to the clock: wherever the bar that it's in is, it ends up on the screen. */
export function over(area: Area, icon: Area, { width, height }: { width: number; height: number }): Area {
    const x = icon.x + icon.width / 2 - width / 2, low = icon.y + icon.height / 2 > area.y + area.height / 2, right = area.x + area.width, bottom = area.y + area.height;
    return { x: Math.round(clamp(x, area.x + 8, right - width - 8)), y: Math.round(clamp(low ? icon.y - height - 8 : icon.y + icon.height + 8, area.y + 8, bottom - height - 8)), width: Math.round(width), height: Math.round(height) };
}

/** On which side of somebody a conversation is: over their head, on their right ("after") or on their left. And whether what's in it
 *  grows from its bottom, or from its top. */
export interface Beside { on: "over" | "after" | "before"; grows: "up" | "down" }
/** How far it stays from the edges of the screen, from a head, and from a side. */
const EDGE = { x: 16, top: 12, bottom: 16 }, HEAD = 20, HIP = 22;
/** While somebody is carried around, it only goes to another side of them when there's that much more room than it needs there. */
const CLEAR = 40;
/** Where a conversation goes next to somebody: over its head if there's room for all of it, beside it if there isn't. When there
 *  isn't enough room anywhere, it's where most of it can be. was: where it is now, and how far the user has pulled it from there. */
export function beside(area: Area, p: Standing, { width, height }: { width: number; height: number }, was: Beside & { lean?: Point } | null = null): Area & Beside {
    const left = area.x + EDGE.x, top = area.y + EDGE.top, right = area.x + area.width - EDGE.x, bottom = area.y + area.height - EDGE.bottom, after = p.x + p.half + HIP, before = p.x - p.half - HIP;
    const all: Record<Beside["on"], Area> = { over: { x: left, y: top, width: right - left, height: p.y - p.tall - HEAD - top }, after: { x: after, y: top, width: right - after, height: bottom - top }, before: { x: left, y: top, width: before - left, height: bottom - top } };
    // (where it is already, it can be as big as there's room for: that's never quite a whole number)
    const fits = (k: Beside["on"]): boolean => { const more = was?.on === k ? -1 : was ? CLEAR : 0; return all[k].width >= width + (k === "over" ? -1 : more) && all[k].height >= height + (k === "over" ? more : -1); };
    const much = (k: Beside["on"]): number => Math.min(width, Math.max(0, all[k].width)) * Math.min(height, Math.max(0, all[k].height));
    const sides = was?.on === "before" ? ["before", "after"] as const : ["after", "before"] as const, on = fits("over") ? "over" : sides.find(fits) ?? ([...sides, "over"] as const).reduce((most, k) => (much(k) > much(most) ? k : most));
    const middle = area.y + area.height / 2 + (was && was.on !== "over" ? (was.grows === "up" ? -CLEAR : CLEAR) : 0), grows = on === "over" || p.y > middle ? "up" : "down", lean = was?.lean && was.on === on && was.grows === grows ? was.lean : { x: 0, y: 0 };
    const r = all[on], w = Math.round(Math.min(width, r.width)), hh = Math.round(Math.min(height, r.height));
    return {
        x: Math.round(on === "over" ? clamp(p.x - w / 2 + lean.x, left, right - w) : on === "after" ? r.x : r.x + r.width - w),
        y: Math.round(on === "over" ? r.y + r.height - hh : clamp((grows === "up" ? p.y - hh : p.y - p.tall) + lean.y, top, bottom - hh)),
        width: w, height: hh, on, grows,
    };
}
/** Where they stand once its edges were pulled. The edge that's right over them, or right beside them, takes them along; and the others do once
 *  they get there. was: where it was when they stood at p. */
export function along(p: Standing, was: Area, now: Area, { on }: Beside): Point {
    const a = edges(was), b = edges(now);
    return {
        x: on === "over" ? clamp(p.x, b.left + Math.min(p.half, p.x - a.left), b.right - Math.min(p.half, a.right - p.x)) : on === "after" ? p.x + b.left - a.left : p.x + b.right - a.right,
        y: on === "over" ? p.y + b.bottom - a.bottom : clamp(p.y, b.top + Math.min(p.tall, p.y - a.top), b.bottom - Math.min(0, a.bottom - p.y)),
    };
}
/** How far each of its edges can be pulled: as long as it's on the screen, and so are they. */
export function reach(area: Area, p: Standing, now: Area, { on }: Beside): Edges {
    const g = ground(area, p), b = edges(now), all = { left: area.x + EDGE.x, top: area.y + EDGE.top, right: area.x + area.width - EDGE.x, bottom: area.y + area.height - EDGE.bottom };
    if (on === "over") all.bottom = Math.min(all.bottom, b.bottom + g.bottom - p.y);
    if (on === "after") all.left = Math.max(all.left, b.left + g.left - p.x);
    if (on === "before") all.right = Math.min(all.right, b.right + g.right - p.x);
    // (where it is now is always possible)
    return { left: Math.min(all.left, b.left), top: Math.min(all.top, b.top), right: Math.max(all.right, b.right), bottom: Math.max(all.bottom, b.bottom) };
}
