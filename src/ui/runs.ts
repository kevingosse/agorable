// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants and chats run on: the programs that the user has set up, the models that come from somewhere else, and what all of
// those are called. Both of Agorable's windows need this, so there's nothing in here that only one of them has.

import { h, icon, list } from "./dom.ts";
import type { Icon } from "./dom.ts";
import { ask, extensions, failed, harnesses, marks, people, settings, sources } from "./state.ts";
import { usualOf, worksFor } from "../shared/runs.ts";
import type { Runs } from "../shared/runs.ts";
import { lentOf } from "../shared/types.ts";
import type { HarnessInfo, LentModel, Model, SourceInfo } from "../shared/types.ts";

export type Run = Runs;

/** Those that the user has set up, as far as they're on this computer. */
export const installed = (): HarnessInfo[] => harnesses.filter((x) => x.used && x.version !== null);
/** (one from an extension that's off has its name there) */
export const programOf = (harness: string, or = "The program it runs on"): string => harnesses.find((x) => x.id === harness)?.program ?? extensions.find((x) => x.id === harness)?.name ?? or;
export const infoOf = (harness: string): HarnessInfo | undefined => harnesses.find((x) => x.id === harness);
/** Whether that could start. (A model from somewhere else takes a program too, but not one that the user has set up) */
export const canRun = ({ harness, model }: Pick<Run, "harness" | "model">): boolean => { const x = infoOf(harness); return !!x && x.version !== null && (x.used || !!lentOf(model)); };
/** And why not. */
export const lacks = (harness: string): string => { const x = infoOf(harness); return x ? (x.used ? "isn't on this computer" : "isn't set up") : extensions.some((y) => y.id === harness) ? "isn't on" : "isn't there any more"; };

/** What becomes of those who run on it when it's removed: a program, or "@" and where a model comes from. "": there's nobody. */
export function without(id: string): string {
    const who = [...people.values()].filter((p) => { const from = lentOf(p.model)?.source; return (from ? `@${from}` : p.harness) === id; }).map((p) => p.name), many = who.length > 1;
    return who.length ? `${list(who)} ${many ? "run" : "runs"} on it, and ${many ? "sleep" : "sleeps"} until you pick something else.` : "";
}

/** What something new runs on, when nobody says. Null: there's nothing to run on. */
export function usual(): Run | null { const on = usualOf(harnesses, sources, settings); return on && { ...on, permissions: null }; }
/** Keeps that for the next one. (How much it asks is only for this one: the settings have that for all) */
export const keepUsual = ({ harness, model, effort }: Pick<Run, "harness" | "model" | "effort">): void => ask.set({ chatsOn: harness, chatsModel: model, chatsEffort: effort });

/** One of the icons, where there would be the picture of a program. */
export const sign = (pic: Icon, size = 18): Element => h("i.program-mark.none", { style: { width: `${size}px`, height: `${size}px` } }, icon(pic, size));
/** The picture of a program, or of somewhere else that models come from, in the colour of the text around it. */
export function emblem(of: string | SourceInfo, size = 18): Element {
    const at = typeof of === "string" ? marks[of] : undefined;
    return at ? h("i.program-mark", { style: { "--is": `url("${at}")`, width: `${size}px`, height: `${size}px` } }) : sign(typeof of === "string" ? "prompt" : of.is || of.here ? "chip" : "key", size);
}

/** Who makes a model, when that's in its id ("qwen/qwen3-coder"), and what it's called without that: the names have it before or after them.
 *  by: "", when nobody says. */
export function called({ id, name }: Pick<Model, "id" | "name">): { by: string; name: string } {
    const by = /^([^/\s:]+)\/./.exec(id)?.[1] ?? "", low = name.toLowerCase(), its = by.toLowerCase(), said = by && /^([^:/]{1,30}): \S/.exec(name)?.[1];
    if (!by) return { by, name };
    return said ? { by: said, name: name.slice(said.length + 2) } : { by, name: low.startsWith(`${its}/`) ? name.slice(by.length + 1) : low.endsWith(` (${its})`) ? name.slice(0, -by.length - 3) : name };
}

// ---------- models that come from somewhere else ----------

/** Where that is, after its name. */
export const whereabouts = (s: SourceInfo | undefined, m?: LentModel): string => (!s ? "not set up any more" : s.here && !m?.away ? "on this computer" : m?.away ? `in ${s.name}'s cloud` : `at ${s.name}`);
/** Of a model that a card has: which one that is. Null: it's one of its program's own. */
export function lentTo(model: string): { name: string; s: SourceInfo | undefined; m: LentModel | undefined } | null {
    const is = lentOf(model), s = is ? sources.find((x) => x.id === is.source) : undefined, m = s?.models.find((x) => x.id === is!.id);
    return is && { name: m?.name ?? is.id, s, m };
}
const money = (x: number): string => `$${x < 0.1 ? x.toFixed(3) : x.toFixed(2)}`;
/** What there's to know about one, in a few words. */
export const about = (m: LentModel): string => [m.size ? `${(m.size / 1e9).toFixed(1)} GB` : "", m.away ? "Cloud" : "", m.price ? (m.price.some(Boolean) ? `${money(m.price[0])} in, ${money(m.price[1])} out` : "Free") : ""].filter(Boolean).join(", ");
/** What's being started right now. */
const rising = new Set<string>();
export const isRising = (id: string): boolean => rising.has(id);
export async function start(s: SourceInfo): Promise<boolean> {
    rising.add(s.id);
    try { await ask.startSource(s.id); return true; } catch (err) { failed(err); return false; } finally { rising.delete(s.id); }
}
/** A button for that. It's gone once it's done. */
export function starter(s: SourceInfo, cls = ".btn.small"): HTMLElement {
    const el = h(`button${cls}`, { type: "button", onclick: () => { void start(s).then((is) => { if (is) el.remove(); else draw(); }); draw(); } }) as HTMLButtonElement, draw = (): void => { el.disabled = rising.has(s.id); el.textContent = el.disabled ? `Starting ${s.name}…` : `Start ${s.name}`; };
    draw();
    return el;
}
/** The programs that can do the work for one of those. */
export const WORKERS = "Claude Code, Codex or Copilot", WORKS = ["claude", "codex", "copilot"];
/** Whether they need that one for it. */
export const works = (id: string): boolean => worksFor(id, [...people.values(), { harness: settings.chatsOn, model: settings.chatsModel }], sources);
