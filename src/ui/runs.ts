// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants and chats run on: the programs that are on this computer, and their models. Both of Agorable's windows need
// this, so there's nothing in here that only one of them has.

import { h, icon, list, menu, near } from "./dom.ts";
import type { Item, Items, Where } from "./dom.ts";
import { ask, harnesses, settings } from "./state.ts";
import type { HarnessInfo } from "../shared/types.ts";

export type Run = { harness: string; model: string };

export const installed = (): HarnessInfo[] => harnesses.filter((x) => x.version !== null);
const missing = (): HarnessInfo[] => harnesses.filter((x) => x.version === null);
export const programOf = (harness: string, or = "The program it runs on"): string => harnesses.find((x) => x.id === harness)?.program ?? or;

/** What something new runs on, when nobody says. Null: nothing's there to run on. */
export function usual(): Run | null {
    const there = installed(), mine = there.find((x) => x.id === settings.chatsOn);
    return there.length ? { harness: (mine ?? there[0]!).id, model: mine || !settings.chatsOn ? settings.chatsModel : "default" } : null;
}

/** Where to get those that aren't here. */
export const toGet = (at: Where): void => menu([{ title: "Not on this computer" }, ...missing().map((x) => ({ label: x.name, note: `Where to get ${x.program}`, icon: "out" as const, act: () => { window.open(x.site, "_blank"); } })), "-", { label: "Look again", note: "If you've just installed one", icon: "search", act: () => void ask.look() }], at);
export const missingNames = (): string => list(missing().map((x) => x.name));
export const installedNames = (): string => list(installed().map((x) => `${x.program}${x.version ? ` ${x.version}` : ""}`));

type Model = HarnessInfo["models"][number];
/** Some come in several strengths, as in "Neon (High)" and "Neon (Low)". Those are together, or the list has no end. */
function families(models: Model[]): [string, Model[]][] {
    const all = new Map<string, Model[]>();
    for (const m of models) { const name = /^(.+) \([^()]+\)$/.exec(m.name)?.[1] ?? m.name; all.set(name, [...(all.get(name) ?? []), m]); }
    return [...all];
}

/** What it runs on, to be changed. brief: there's little room for it. */
export function modelChip(d: Run, change: (x: Run) => void, { brief = false } = {}): HTMLElement {
    // (which models there are may only be known later)
    const is = (): HarnessInfo | undefined => harnesses.find((y) => y.id === d.harness), x = is(), name = x?.name ?? d.harness, model = d.model === "default" ? null : x?.models.find((m) => m.id === d.model)?.name ?? d.model;
    const models = (y: HarnessInfo, at: Where): Items => {
        const one = (m: Model, label: string): Item => ({ label, check: y.id === d.harness && m.id === d.model, act: () => change({ harness: y.id, model: m.id }) });
        return [{ title: y.program }, ...families(y.models).map(([name, all]): Item => (all.length === 1 ? one(all[0]!, all[0]!.name) : { label: name, check: y.id === d.harness && all.some((m) => m.id === d.model), more: true, act: () => menu([{ title: name }, ...all.map((m) => one(m, m.name.slice(name.length + 2, -1)))], at) }))];
    };
    const pick = (e: MouseEvent): void => {
        const x = is(), at = near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * 0.4 }), more = installed().filter((y) => y.id !== d.harness);
        // (one after the other: with all their models at once, nobody would find anything)
        menu([...(x && x.version !== null ? models(x, at) : [{ title: `${x?.program ?? d.harness}: not on this computer` }]), more.length || missing().length ? "-" : null,
            ...more.map((y) => ({ label: y.name, note: y.program, more: true, act: () => (y.models.length > 1 ? menu(models(y, at), at) : change({ harness: y.id, model: "default" })) })),
            missing().length ? { label: more.length ? "Others" : "Something else", note: missingNames(), more: true, act: () => toGet(at) } : null], at);
    };
    return h("button.chip.runs-with", { type: "button", title: x?.version ? `${x.program} ${x.version}` : `${x?.program ?? d.harness} isn't on this computer`, onclick: pick }, brief ? model ?? name : `${name}, ${model ?? "your usual model"}`, icon("down", 12));
}
