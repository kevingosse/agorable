// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What something runs on: which model, how hard that one thinks, and how much it asks. What the user hasn't chosen is as they've
// set up the program itself, and they're shown what that comes down to: never just that it's "the usual one".

import { lentOf } from "./types.ts";
import type { Assistant, HarnessInfo, Model, Permissions } from "./types.ts";

/** What was chosen. "default", and null: as that program is set up. */
export type Runs = Pick<Assistant, "harness" | "model" | "effort" | "permissions">;

/** How hard a model can think, from the least. Each program has some of these. */
const EFFORTS: Record<string, string> = { none: "None", minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "Extra high", max: "Max", ultra: "Ultra" };
export const effortName = (e: string): string => EFFORTS[e] ?? e.charAt(0).toUpperCase() + e.slice(1);
export const isEffort = (e: string): boolean => Object.hasOwn(EFFORTS, e);
/** From the least, whatever order they come in. */
export const inOrder = (all: string[]): string[] => { const at = (e: string): number => { const i = Object.keys(EFFORTS).indexOf(e); return i < 0 ? 99 : i; }; return [...new Set(all)].sort((a, b) => at(a) - at(b)); };

/** (what's in brackets at the end of a name says how much room it has, and not which one it is) */
const bare = (id: string): string => id.replace(/\[\w+\]$/, "");
/** The one that has that name, or that is called like that too. */
export function modelIn(all: Model[], id: string): Model | undefined {
    const is = (x: string): Model | undefined => all.find((m) => m.id === x) ?? all.find((m) => m.also && Object.hasOwn(m.also, x));
    return is(id) ?? is(bare(id));
}

/** The name that something is started with, to be on that one again: the one from the list, but for one with more room than that. */
export const exactly = (id: string, is: { id: string } | null): string => (is && bare(id) === id ? is.id : id);

/** What a choice comes down to. model: null when nobody can say. effort: null when that can't be chosen, or when nobody can say. */
export interface Used { model: { id: string; name: string } | null; effort: string | null; efforts: string[] }
export function comesTo(on: Pick<HarnessInfo, "models" | "usual"> | undefined, { model, effort }: Pick<Runs, "model" | "effort">): Used {
    const usual = model === "default" ? on?.usual ?? null : null, id = model === "default" ? usual?.model ?? null : model, m = id === null ? undefined : modelIn(on?.models ?? [], id), efforts = m?.efforts ?? [];
    // (as long as its program hasn't said anything, what was chosen is taken at its word)
    const its = usual?.effort ?? (m && id !== null ? m.also?.[id] ?? m.also?.[bare(id)] : null) ?? m?.effort ?? null, can = (e: string | null): string | null => (e !== null && (!m || efforts.includes(e) || !m.efforts && !on?.usual) ? e : null);
    return { model: id === null ? null : { id: m?.id ?? id, name: m?.name ?? id }, effort: can(effort) ?? can(its), efforts };
}

/** How much it really asks, on that model and on that program. What looks risky is judged by another model of the same plan, and with
 *  one from somewhere else there's nobody for that (a small one was tried: it takes minutes, and then nothing is allowed). Some
 *  programs have nobody for it either, or not for their older models. So it's asked instead. */
export const checks = (p: Permissions, model: string, on?: Pick<HarnessInfo, "judges"> & Partial<Pick<HarnessInfo, "models" | "usual">>): Permissions => (p === "auto" && (lentOf(model) || on?.judges === false || modelIn(on?.models ?? [], model === "default" ? on?.usual?.model ?? "" : model)?.judges === false) ? "edits" : p);
