// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants and chats run on: the programs that are on this computer, and their models. Both of Agorable's windows need
// this, so there's nothing in here that only one of them has.

import { closeMenus, h, icon, list, menu, menuIsOpen, near } from "./dom.ts";
import type { Item, Items, Where } from "./dom.ts";
import { ask, extensions, failed, harnesses, settings, sources } from "./state.ts";
import { there } from "./there.ts";
import { lentOf } from "../shared/types.ts";
import type { HarnessInfo, LentModel, SourceInfo } from "../shared/types.ts";

export type Run = { harness: string; model: string };

export const installed = (): HarnessInfo[] => harnesses.filter((x) => x.version !== null);
const missing = (): HarnessInfo[] => harnesses.filter((x) => x.version === null);
/** (one from an extension that's off has its name there) */
export const programOf = (harness: string, or = "The program it runs on"): string => harnesses.find((x) => x.id === harness)?.program ?? extensions.find((x) => x.id === harness)?.name ?? or;
export const infoOf = (harness: string): HarnessInfo | undefined => harnesses.find((x) => x.id === harness);
/** Why nothing can run on that now. */
const lacks = (harness: string): string => (harnesses.some((x) => x.id === harness) ? "isn't on this computer" : extensions.some((x) => x.id === harness) ? "isn't on" : "isn't there any more");

/** What something new runs on, when nobody says. Null: nothing's there to run on. */
export function usual(): Run | null {
    const there = installed(), mine = there.find((x) => x.id === settings.chatsOn);
    return there.length ? { harness: (mine ?? there[0]!).id, model: mine || !settings.chatsOn ? settings.chatsModel : "default" } : null;
}

/** Where to get those that aren't here, and how to have one that Agorable doesn't know. */
export const toGet = (at: Where): void => menu([...(missing().length ? [{ title: "Not on this computer" }, ...missing().map((x) => ({ label: x.name, note: `Where to get ${x.program}`, icon: "out" as const, act: () => { window.open(x.site, "_blank"); } })), "-" as const] : []),
    there.program ? { label: "Another program…", note: "Whoever you ask finds out how to add it", icon: "puzzle", act: () => there.program!(at) } : null, { label: "Look again", note: "If you've just installed one", icon: "search", act: () => void ask.look() }], at);
export const missingNames = (): string => list(missing().map((x) => x.name));
export const installedNames = (): string => list(installed().map((x) => `${x.program}${x.version ? ` ${x.version}` : ""}`));

type Model = HarnessInfo["models"][number];
/** Some come in several strengths, as in "Neon (High)" and "Neon (Low)". Those are together, or the list has no end. */
function families(models: Model[]): [string, Model[]][] {
    const all = new Map<string, Model[]>();
    for (const m of models) { const name = /^(.+) \([^()]+\)$/.exec(m.name)?.[1] ?? m.name; all.set(name, [...(all.get(name) ?? []), m]); }
    return [...all];
}

// ---------- models that come from somewhere else ----------

const gone = "somewhere that isn't in the settings any more";
/** Where that is, after its name. */
export const whereabouts = (s: SourceInfo | undefined, m?: LentModel): string => (!s ? `from ${gone}` : s.here && !m?.away ? "on this computer" : m?.away ? `in ${s.name}'s cloud` : `at ${s.name}`);
/** Of a model that a card has: which one that is. Null: it's one of its program's own. */
export function lentTo(model: string): { name: string; s: SourceInfo | undefined; m: LentModel | undefined } | null {
    const is = lentOf(model), s = is ? sources.find((x) => x.id === is.source) : undefined, m = s?.models.find((x) => x.id === is!.id);
    return is && { name: m?.name ?? is.id, s, m };
}
const money = (x: number): string => `$${x < 0.1 ? x.toFixed(3) : x.toFixed(2)}`;
/** What there's to know about one, in a few words. */
export const about = (m: LentModel): string => [m.size ? `${(m.size / 1e9).toFixed(1)} GB` : "", m.away ? "Not on this computer" : "", m.price ? (m.price.some(Boolean) ? `${money(m.price[0])} read, ${money(m.price[1])} written, for a million tokens` : "Free") : ""].filter(Boolean).join(", ");
/** What's being started right now. */
const rising = new Set<string>();
async function start(s: SourceInfo): Promise<boolean> {
    rising.add(s.id);
    try { await ask.startSource(s.id); return true; } catch (err) { failed(err); return false; } finally { rising.delete(s.id); }
}
/** A button for that. It's gone once it's done. */
export function starter(s: SourceInfo, cls = ".btn.small"): HTMLElement {
    const el = h(`button${cls}`, { type: "button", onclick: () => { void start(s).then((is) => { if (is) el.remove(); else draw(); }); draw(); } }) as HTMLButtonElement, draw = (): void => { el.disabled = rising.has(s.id); el.textContent = el.disabled ? `Starting ${s.name}…` : `Start ${s.name}`; };
    draw();
    return el;
}
/** Those that somewhere has, to pick one. */
function from(id: string, d: Run, change: (x: Run) => void, at: Where): Items {
    const s = sources.find((x) => x.id === id);
    if (!s) return [];
    const title = { title: s.here ? `${s.name}, on this computer` : s.name }, can = s.models.filter((m) => m.tools), not = s.models.filter((m) => !m.tools), more: Items = s.added && there.source ? ["-", { label: "Other models, or another key", icon: "gear", act: () => there.source!(s) }] : [];
    if (!s.on) return [title, { label: `Start ${s.name}`, note: "It isn't running", icon: "bolt", act: () => { void start(s).then((is) => { if (!menuIsOpen()) return; if (is) menu(from(id, d, change, at), at); else closeMenus(); }); menu([{ title: `Starting ${s.name}…` }], at); } }];
    if (!s.speaks.length) return [title, { label: "It wants a key", icon: "gear", act: () => there.source?.(s) }];
    if (!s.by.length) return [title, ...harnesses.filter((x) => WORKERS.includes(x.id)).map((x) => ({ label: `Get ${x.program}`, note: "It does the work, and asks that model", icon: "out" as const, act: () => { window.open(x.site, "_blank"); } }))];
    return [
        title, ...can.map((m): Item => ({ label: m.name, note: about(m), check: d.model === `${m.id}@${s.id}`, act: () => change({ harness: s.by.includes(d.harness) ? d.harness : s.by[0]!, model: `${m.id}@${s.id}` }) })),
        can.length ? null : { label: "Where to get a model", note: "One that can use tools", icon: "out", act: () => { window.open(s.is === "lmstudio" ? "https://lmstudio.ai/models" : "https://ollama.com/search?c=tools", "_blank"); } },
        not.length ? { title: `Can't use tools, so nobody can work on ${not.length > 1 ? "these" : "this one"}: ${list(not.map((m) => m.name))}` } : null, ...more,
    ];
}
/** The programs that can do the work for one of those. */
export const WORKERS = ["claude", "codex", "copilot"];

/** What it runs on, to be changed. brief: there's little room for it. */
export function modelChip(d: Run, change: (x: Run) => void, { brief = false } = {}): HTMLElement {
    // (which models there are may only be known later)
    const is = (): HarnessInfo | undefined => infoOf(d.harness), x = is(), lent = lentTo(d.model), program = programOf(d.harness, d.harness), name = x?.name ?? program, model = d.model === "default" ? null : lent?.name ?? x?.models.find((m) => m.id === d.model)?.name ?? d.model;
    const models = (y: HarnessInfo, at: Where): Items => {
        const one = (m: Model, label: string): Item => ({ label, check: y.id === d.harness && m.id === d.model, act: () => change({ harness: y.id, model: m.id }) });
        return [{ title: y.program }, ...families(y.models).map(([name, all]): Item => (all.length === 1 ? one(all[0]!, all[0]!.name) : { label: name, check: y.id === d.harness && all.some((m) => m.id === d.model), more: true, act: () => menu([{ title: name }, ...all.map((m) => one(m, m.name.slice(name.length + 2, -1)))], at) }))];
    };
    const pick = async (e: MouseEvent): Promise<void> => {
        const at = near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.4 });
        // (whether Ollama runs may have changed since. It says so in no time, and nobody waits for it when it doesn't)
        await Promise.race([ask.lookAround().catch(() => {}), new Promise((r) => setTimeout(r, 250))]);
        const x = is(), off = extensions.find((y) => y.id === d.harness && !y.on), more = installed().filter((y) => y.id !== d.harness), other: Items = sources.map((s): Item => ({ label: s.name, note: s.here ? (s.on ? "On this computer" : "On this computer. It isn't running") : s.speaks.length ? list(s.models.map((m) => m.name).slice(0, 3)) : "It wants a key", check: lentOf(d.model)?.source === s.id, more: true, act: () => menu(from(s.id, d, change, at), at) }));
        // (one after the other: with all their models at once, nobody would find anything)
        menu([...(x && x.version !== null ? models(x, at) : [{ title: `${program} ${lacks(d.harness)}` }, off && !x && there.turnsOn ? { label: `Turn ${off.name} on again`, icon: "puzzle" as const, act: () => there.turnsOn!(off) } : null]), more.length || missing().length || there.program ? "-" : null,
            ...more.map((y) => ({ label: y.name, note: y.program === y.name ? y.plan : y.program, more: true, act: () => (y.models.length > 1 ? menu(models(y, at), at) : change({ harness: y.id, model: "default" })) })),
            missing().length || there.program ? { label: more.length ? "Others" : "Something else", note: missingNames() || "A program that Agorable doesn't know yet", more: true, act: () => toGet(at) } : null,
            other.length || there.source ? "-" : null, ...other, there.source ? { label: "Another service…", note: "With its address and a key", icon: "plus", act: () => there.source!(null) } : null], at);
    };
    return h("button.chip.runs-with", { type: "button", title: lent ? `${program} does the work, and asks ${lent.name}` : x && x.version !== null ? `${program} ${x.version}`.trim() : `${program} ${lacks(d.harness)}`, onclick: (e: MouseEvent) => void pick(e) }, brief ? model ?? name : lent ? `${lent.name}, ${whereabouts(lent.s, lent.m)}` : `${name}, ${model ?? "your usual model"}`, icon("down", 12));
}
