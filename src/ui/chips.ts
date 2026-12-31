// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The buttons that say what something runs on, how hard that thinks, and how much is asked before something is done. A click on one
// changes it. That's always shown by its name, also when nobody has chosen it.

import { h, icon, menu, under } from "./dom.ts";
import type { Item } from "./dom.ts";
import { picker } from "./picker.ts";
import { called, infoOf, installed, lacks, lentTo, programOf, whereabouts } from "./runs.ts";
import type { Run } from "./runs.ts";
import { settings } from "./state.ts";
import { checks, comesTo, effortName } from "../shared/runs.ts";
import { lentOf } from "../shared/types.ts";
import type { Live, Permissions } from "../shared/types.ts";

/** What that comes down to. */
type Used = Pick<Live, "model" | "effort" | "permissions">;
/** What the user has picked. */
type Change = (x: Partial<Run>) => void;
/** live: what it really runs with, for something that's there. brief: there's little room for it. follows: it can be left to what's
 *  set up elsewhere, and goes along with that. */
interface How { live?: Used; brief?: boolean; follows?: boolean }

/** How much it asks. */
export const PERMISSIONS: Record<Permissions, { name: string; note: string }> = {
    auto: { name: "Auto", note: "Blocks what looks risky" },
    edits: { name: "Accept edits", note: "Asks for all but files" },
    ask: { name: "Ask first", note: "Asks before files and commands" },
    never: { name: "Never ask", note: "Nothing is checked" },
};

/** What a choice comes down to, for something that isn't there yet. */
function wouldBe(d: Run): Used {
    const on = infoOf(d.harness), lent = lentTo(d.model), is = comesTo(on, d);
    return { model: lent ? { id: d.model, name: lent.name } : is.model, effort: lent ? null : is.effort, permissions: checks(d.permissions ?? settings.permissions, d.model, on) };
}
const down = (): SVGElement => icon("down", 12);
/** What nobody has chosen, by its name. */
const usually = (name: string | undefined): string => (name ? `Default (${name})` : "Default");

/** Its model, how hard that one thinks, and how much it asks, each to be changed. */
export const runChips = (d: Run, change: Change, how: How = {}): (HTMLElement | null)[] => [modelChip(d, change, how), effortChip(d, change, how), permissionsChip(d, change, how)];

export function modelChip(d: Run, change: Change, { live = wouldBe(d), brief = false, follows = false }: How = {}): HTMLElement {
    const x = infoOf(d.harness), lent = lentTo(d.model), program = programOf(d.harness, d.harness), name = x?.name ?? program, { model } = live, its = model ? called(model) : null, on = its?.name ?? "Default model";
    // (whose model it is goes without saying when there's only one program, or when it's in its name)
    const there = x?.version != null && (x.used || !!lent), whose = !brief && !lent && (installed().length > 1 || !there) && !on.toLowerCase().startsWith(name.toLowerCase());
    return h("button.chip.runs-with", { type: "button", title: !there ? `${program} ${lacks(d.harness)}` : lent ? `${program} does the work, and asks ${model?.name ?? lent.name}` : `${program} ${x.version}${its?.by ? `, ${model!.name}` : ""}`.trim(), onclick: (e: MouseEvent) => picker(under(e), { d, model: model?.id ?? null, follows }, change) },
        h("span", whose ? h("span.brand", `${name} `) : null, on, lent && !brief ? `, ${whereabouts(lent.s, lent.m)}` : null), down());
}

/** How hard it thinks. Null: that can't be chosen for that model. */
export function effortChip(d: Run, change: Change, { live = wouldBe(d), follows = false }: How = {}): HTMLElement | null {
    const all = lentOf(d.model) ? [] : comesTo(infoOf(d.harness), { model: live.model?.id ?? d.model, effort: null }).efforts;
    if (!all.length) return null;
    const usual = comesTo(infoOf(d.harness), { model: d.model, effort: null }).effort;
    return h("button.chip.effort", { type: "button", title: "Effort", onclick: (e: MouseEvent) => menu([{ title: "Effort" },
        follows ? { label: usually(usual ? effortName(usual) : undefined), check: d.effort === null, act: () => change({ effort: null }) } : null,
        ...all.map((x): Item => ({ label: effortName(x), check: live.effort === x && !(follows && d.effort === null), act: () => change({ effort: x }) }))], under(e)) }, h("span", live.effort ? effortName(live.effort) : "Default effort"), down());
}

export function permissionsChip(d: Pick<Run, "harness" | "model" | "permissions">, change: (x: { permissions: Permissions | null }) => void, { live, follows = false }: { live?: Pick<Used, "permissions">; follows?: boolean } = {}): HTMLElement {
    const on = infoOf(d.harness), real = (p: Permissions): Permissions => checks(p, d.model, on), chosen = d.permissions ?? settings.permissions, is = live?.permissions ?? real(chosen);
    return h("button.chip.permissions", { type: "button", class: is, title: is === "edits" && chosen === "auto" && real(chosen) === is ? "No Auto with this model" : PERMISSIONS[is].note, onclick: (e: MouseEvent) => menu([{ title: "Permissions" },
        follows ? { label: usually(PERMISSIONS[real(settings.permissions)].name), check: d.permissions === null, act: () => change({ permissions: null }) } : null,
        ...(Object.keys(PERMISSIONS) as Permissions[]).filter((p) => real(p) === p).map((p): Item => ({ label: PERMISSIONS[p].name, tip: PERMISSIONS[p].note, check: is === p && !(follows && d.permissions === null), danger: p === "never", act: () => change({ permissions: p }) }))], under(e, 0.5)) },
        h("span", PERMISSIONS[is].name), down());
}
