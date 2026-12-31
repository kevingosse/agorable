// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// When something is due that was set for a time of the day, by this computer's clock.

import type { Time } from "./types.ts";

export const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

/** That time, so many days after the day of `from`. (Made from a date and not by adding hours: some days have 23 or 25.) */
function on(t: Time, from: number, days: number): number | null {
    const [h, m] = t.at.split(":").map(Number) as [number, number], d = new Date(from), day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + days);
    return !t.days.length || t.days.includes(day.getDay()) ? new Date(day.getFullYear(), day.getMonth(), day.getDate(), h, m).getTime() : null;
}
/** The last time it was due, up to now. */
export function lastDue(t: Time, now: number): number {
    for (let back = 0; back <= 7; back++) { const at = on(t, now, -back); if (at !== null && at <= now) return at; }
    return 0;
}
/** The next time it will be. */
export function nextDue(t: Time, now: number): number {
    for (let days = 0; days <= 7; days++) { const at = on(t, now, days); if (at !== null && at > now) return at; }
    return Infinity;
}

/** "every day", "on weekdays", "on Monday and Friday" */
export function which({ days }: Pick<Time, "days">): string {
    // (the week starts on Monday in here, and Sunday is 0)
    const all = [...new Set(days)].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)), names = all.map((d) => DAYS[d]!);
    if (!all.length || all.length === 7) return "every day";
    if (all.join() === "1,2,3,4,5") return "on weekdays";
    if (all.join() === "6,0") return "at weekends";
    return `on ${names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`}`;
}
export const isTime = (t: Time): boolean => /^([01]\d|2[0-3]):[0-5]\d$/.test(t.at) && !!t.id && !!t.what?.trim() && Array.isArray(t.days) && t.days.every((d) => Number.isInteger(d) && d >= 0 && d < 7);

/** How long something has taken so far, or did: 8s, 4m 5s, 1h 20m. */
export function lasted(ms: number): string {
    const s = Math.max(0, Math.floor(ms / 1000)), m = Math.floor(s / 60), h = Math.floor(m / 60);
    return h ? `${h}h ${m % 60}m` : m ? `${m}m ${s % 60}s` : `${s}s`;
}
