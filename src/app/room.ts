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

/** There, or as near as it can be and still be seen whole: that screen may be gone, or smaller than it was. */
export function onScreen(all: Area[], p: Point, { half, tall }: { half: number; tall: number }): Point {
    const a = nearest(all, p);
    return { x: clamp(p.x, a.x + Math.min(half, a.width / 2), a.x + a.width - Math.min(half, a.width / 2)), y: clamp(p.y, a.y + Math.min(tall + 4, a.height), a.y + a.height - 2) };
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

export type Side = "top" | "bottom" | "left" | "right";
/** Where a conversation is, next to somebody. */
export interface Next extends Area {
    /** What's in it grows from its bottom, or from its top. */
    grows: "up" | "down";
    /** The edges that the user can pull, and how far they go. The others are on the side of whoever it's next to. */
    free: Side[];
    room: Area;
}
/** Where a conversation goes next to somebody: over its head if there's room for all of it, beside it if there isn't. When there
 *  isn't enough room anywhere, it's where most of it can be. */
export function beside(area: Area, p: Standing, { width, height }: { width: number; height: number }): Next {
    const left = area.x + 8, top = area.y + 6, right = area.x + area.width - 8, bottom = area.y + area.height - 8, low = p.y - area.y > area.height / 2;
    const over: Area = { x: left, y: top, width: right - left, height: p.y - p.tall - 14 - top }, after: Area = { x: p.x + p.half + 16, y: top, width: right - p.x - p.half - 16, height: bottom - top }, before: Area = { ...after, x: left, width: p.x - p.half - 16 - left };
    const much = (r: Area): number => Math.min(width, Math.max(0, r.width)) * Math.min(height, Math.max(0, r.height));
    const r = over.height >= height ? over : [after, before, over].reduce((most, r) => (much(r) > much(most) ? r : most)), w = Math.round(Math.min(width, r.width)), hh = Math.round(Math.min(height, r.height)), up = r === over || low;
    const x = Math.round(r === over ? clamp(p.x - w / 2, left, right - w) : r === after ? r.x : r.x + r.width - w), y = Math.round(r === over ? r.y + r.height - hh : clamp(low ? p.y - hh : p.y - p.tall, top, bottom - hh));
    const from = r === after ? x : left, to = r === before ? x + w : right;
    return { x, y, width: w, height: hh, grows: up ? "up" : "down", free: [up ? "top" : "bottom", ...(r === after ? [] : ["left" as const]), ...(r === before ? [] : ["right" as const])], room: up ? { x: from, y: top, width: to - from, height: y + hh - top } : { x: from, y, width: to - from, height: bottom - y } };
}
