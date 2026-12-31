// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What there is to pick a model from: all that the user has set up, with the models of each, and what's found in there. How that's
// shown is up to picker.ts.

import type { Icon } from "./dom.ts";
import { about, called, canRun, infoOf, installed, isRising, lacks, programOf, start, WORKERS } from "./runs.ts";
import type { Run } from "./runs.ts";
import { ask, chats, extensions, failed, lines, people, sources } from "./state.ts";
import { there } from "./there.ts";
import { has, query } from "../shared/find.ts";
import { comesTo, isLocal, LOCAL } from "../shared/runs.ts";
import { chatKey, lentOf } from "../shared/types.ts";
import type { HarnessInfo, SourceInfo } from "../shared/types.ts";

/** What can be picked. */
export interface Choice {
    /** The same wherever it's shown: what it runs on, and which model. */
    id: string;
    name: string;
    /** With who makes it, the way it's called by whoever has it. */
    whole: string;
    by: string;
    note: string;
    /** Hardly anybody picks it any more. */
    old: boolean;
    is: boolean;
    run: Pick<Run, "harness" | "model" | "effort">;
}
/** One that's set up, and what it has. */
export interface Shelf {
    id: string;
    name: string;
    face: string | SourceInfo;
    choices: Choice[];
    /** What it takes before there's something to pick. */
    wants: Want | null;
}
/** brief: next to its name. does: what a click on it does. leaves: that's done somewhere else. */
export interface Want { brief: string; why: string; does: string; icon: Icon; busy?: boolean; leaves?: boolean; act(): unknown }
export interface Group { title: string; choices: Choice[] }
/** What's picked now. model: which one that comes down to. follows: it can be left to how its program is set up. */
export interface Now { d: Run; model: string | null; follows: boolean }

const providers = (): Pick<Want, "does" | "icon" | "leaves" | "act"> => ({ does: "Providers…", icon: "gear", leaves: true, act: () => there.providers() });

function ofProgram(x: HarnessInfo, { d, model, follows }: Now): Shelf {
    const mine = x.id === d.harness && !lentOf(d.model), usual = comesTo(x, { model: "default", effort: null }).model, left = mine && d.model === "default";
    // (one that nobody knows the models of still has one)
    const first: Choice[] = follows || !x.models.length ? [{ id: x.id, name: usual ? `Default (${called(usual).name})` : "Default model", whole: "", by: "", note: "", old: false, is: left, run: { harness: x.id, model: "default", effort: null } }] : [];
    return {
        id: x.id, name: x.program, face: x.id, wants: null,
        choices: [...first.map((c) => ({ ...c, whole: c.name })), ...x.models.map((m): Choice => ({ id: `${x.id} ${m.id}`, ...called(m), whole: m.name, note: "", old: !!m.less, is: mine && model === m.id && !(follows && left), run: { harness: x.id, model: m.id, effort: mine && d.effort && m.efforts?.includes(d.effort) ? d.effort : null } }))],
    };
}
function ofSource(s: SourceInfo, { d }: Now): Shelf {
    const can = s.models.filter((m) => m.tools), busy = isRising(s.id);
    const wants = (): Want | null => (!s.on ? { brief: "Not running", why: `${s.name} isn't running.`, does: busy ? "Starting…" : `Start ${s.name}`, icon: "bolt", busy, act: () => start(s) }
        : !s.speaks.length ? { brief: "No key", why: `${s.name} needs a key.`, does: "Add a key…", icon: "key", leaves: true, act: () => (there.source ? there.source(s) : there.providers()) }
        : !s.by.length ? { brief: "", why: `It takes ${WORKERS} as well: one of those does the work, and asks these models.`, ...providers() }
        : !can.length ? { brief: "", why: `${s.name} has no models yet.`, does: "Get a model", icon: "out", leaves: true, act: () => window.open(s.is === "lmstudio" ? "https://lmstudio.ai/models" : "https://ollama.com/search?c=tools", "_blank") } : null);
    return { id: `@${s.id}`, name: s.name, face: s, wants: wants(), choices: can.map((m): Choice => { const model = `${m.id}@${s.id}`; return { id: model, ...called(m), whole: m.name, note: about(m), old: false, is: d.model === model, run: { harness: s.by.includes(d.harness) ? d.harness : s.by[0]!, model, effort: null } }; }) };
}
/** What it runs on now, when nothing can: that isn't set up any more, or it isn't here. */
function gone({ d }: Now): Shelf | null {
    const from = lentOf(d.model)?.source, x = infoOf(d.harness), off = extensions.find((y) => y.id === d.harness && !y.on);
    if (from) { const name = isLocal(from) ? LOCAL[from].name : from; return sources.some((s) => s.id === from) ? null : { id: `@${from}`, name, face: d.harness, choices: [], wants: { brief: "", why: `${name} isn't set up.`, ...providers() } }; }
    if (canRun(d)) return null;
    const name = programOf(d.harness, d.harness), turnsOn = off && !x && there.turnsOn;
    return { id: d.harness, name, face: d.harness, choices: [], wants: { brief: "", why: `${name} ${lacks(d.harness)}.`, ...(turnsOn ? { does: `Turn on ${name}`, icon: "puzzle", leaves: true, act: () => turnsOn(off) } : x && !x.used && x.version !== null ? { does: `Set up ${name}`, icon: "plus", act: () => ask.addProvider(x.id).catch(failed) } : providers()) } };
}
export function shelves(now: Now): Shelf[] { const lost = gone(now); return [...(lost ? [lost] : []), ...installed().filter((x) => x.id !== lost?.id).map((x) => ofProgram(x, now)), ...sources.map((s) => ofSource(s, now))]; }

/** What was used last, by anybody. */
export function recent(all: Shelf[], most = 6): (Choice & { on: Shelf })[] {
    const known = new Map(all.flatMap((on) => on.choices.map((c) => [c.id, { ...c, on }] as const))), of = ({ harness, model, live }: Pick<Run, "harness" | "model"> & { live: { model: { id: string } | null } }): string => (lentOf(model) ? model : `${harness} ${model === "default" ? live.model?.id : model}`);
    const last = [...[...chats.values()].map((c) => ({ at: Math.max(c.at, lines.get(chatKey(c.id))?.at(-1)?.at ?? 0), id: of(c) })), ...[...people.values()].map((p) => ({ at: lines.get(p.id)?.at(-1)?.at ?? 0, id: of(p) }))].sort((a, b) => b.at - a.at);
    return [...new Set(last.map((x) => x.id))].flatMap((id) => known.get(id) ?? []).slice(0, most);
}

/** So many are easy to look through. With more, they're put together by who makes them. */
const FEW = 8;
export function grouped({ choices }: Shelf): Group[] {
    const now = choices.filter((c) => !c.old), old = choices.filter((c) => c.old), makers = [...new Set(now.map((c) => c.by))];
    return [...(now.length > FEW && makers.length > 1 ? makers.map((title) => ({ title, choices: now.filter((c) => c.by === title) })) : [{ title: "", choices: now }]), { title: "More", choices: old }].filter((g) => g.choices.length);
}
/** Those that are called like that, or whose maker or provider is. */
export function found(all: Shelf[], words: string): Group[] {
    const q = query(words), low = words.trim().toLowerCase();
    return all.map((s) => ({ title: s.name, choices: s.choices.filter((c) => { const text = `${c.whole} ${c.by} ${c.run.model} ${s.name}`; return q && has(q, text) || low && text.toLowerCase().includes(low); }).sort((a, b) => Number(a.old) - Number(b.old)) })).filter((g) => g.choices.length);
}
