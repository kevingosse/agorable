// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What assistants and chats run on: the programs that are on this computer, their models, how hard those think, and how much is
// asked before something is done. That's always shown by its name, also when nobody has chosen it. Both of Agorable's windows need
// this, so there's nothing in here that only one of them has.

import { closeMenus, h, icon, list, menu, menuIsOpen, near } from "./dom.ts";
import type { Item, Items, Where } from "./dom.ts";
import { ask, extensions, failed, harnesses, settings, sources } from "./state.ts";
import { there } from "./there.ts";
import { checks, comesTo, effortName } from "../shared/runs.ts";
import type { Runs } from "../shared/runs.ts";
import { lentOf } from "../shared/types.ts";
import type { HarnessInfo, LentModel, Live, Model, Permissions, SourceInfo } from "../shared/types.ts";

export type Run = Runs;
/** What that comes down to. */
type Used = Pick<Live, "model" | "effort" | "permissions">;

export const installed = (): HarnessInfo[] => harnesses.filter((x) => x.version !== null);
const missing = (): HarnessInfo[] => harnesses.filter((x) => x.version === null);
/** (one from an extension that's off has its name there) */
export const programOf = (harness: string, or = "The program it runs on"): string => harnesses.find((x) => x.id === harness)?.program ?? extensions.find((x) => x.id === harness)?.name ?? or;
export const infoOf = (harness: string): HarnessInfo | undefined => harnesses.find((x) => x.id === harness);
/** Why nothing can run on that now. */
const lacks = (harness: string): string => (harnesses.some((x) => x.id === harness) ? "isn't on this computer" : extensions.some((x) => x.id === harness) ? "isn't on" : "isn't there any more");

/** What something new runs on, when nobody says. Null: nothing's there to run on. */
export function usual(): Run | null {
    const there = installed(), mine = there.find((x) => x.id === settings.chatsOn), theirs = mine || !settings.chatsOn;
    return there.length ? { harness: (mine ?? there[0]!).id, model: theirs ? settings.chatsModel : "default", effort: theirs ? settings.chatsEffort : null, permissions: null } : null;
}
/** Keeps that for the next one. (How much it asks is only for this one: the settings have that for all) */
export const keepUsual = ({ harness, model, effort }: Run): void => ask.set({ chatsOn: harness, chatsModel: model, chatsEffort: effort });

/** Where to get those that aren't here, and how to have one that Agorable doesn't know. */
export const toGet = (at: Where, then?: (id: string) => void, back?: () => void): void => menu([...(missing().length ? [...missing().map((x) => ({ label: `Get ${x.program}`, icon: "out" as const, act: () => { window.open(x.site, "_blank"); } })), "-" as const] : []),
    there.program ? { label: "Another program…", icon: "plus", act: () => there.program!(then, back) } : null, { label: "Look again", icon: "search", act: () => void ask.look() }], at);

// ---------- models that come from somewhere else ----------

/** Where that is, after its name. */
export const whereabouts = (s: SourceInfo | undefined, m?: LentModel): string => (!s ? "not in the settings any more" : s.here && !m?.away ? "on this computer" : m?.away ? `in ${s.name}'s cloud` : `at ${s.name}`);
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
function from(id: string, d: Run, change: Change, at: Where): Items {
    const s = sources.find((x) => x.id === id);
    if (!s) return [];
    const title = { title: s.name }, can = s.models.filter((m) => m.tools), more: Items = s.added && there.source ? ["-", { label: "Edit…", icon: "gear", act: () => there.source!(s) }] : [];
    if (!s.on) return [title, { label: `Start ${s.name}`, icon: "bolt", act: () => { void start(s).then((is) => { if (!menuIsOpen()) return; if (is) menu(from(id, d, change, at), at); else closeMenus(); }); menu([{ title: `Starting ${s.name}…` }], at); } }];
    if (!s.speaks.length) return [title, { label: "Add a key…", icon: "gear", act: () => there.source?.(s) }];
    if (!s.by.length) return [title, ...harnesses.filter((x) => WORKERS.includes(x.id)).map((x) => ({ label: `Get ${x.program}`, icon: "out" as const, act: () => { window.open(x.site, "_blank"); } }))];
    return [
        title, ...can.map((m): Item => ({ label: m.name, note: about(m), check: d.model === `${m.id}@${s.id}`, act: () => change({ harness: s.by.includes(d.harness) ? d.harness : s.by[0]!, model: `${m.id}@${s.id}`, effort: null }) })),
        can.length ? null : { label: "Get a model", icon: "out", act: () => { window.open(s.is === "lmstudio" ? "https://lmstudio.ai/models" : "https://ollama.com/search?c=tools", "_blank"); } },
        ...more,
    ];
}
/** The programs that can do the work for one of those. */
export const WORKERS = ["claude", "codex", "copilot"];

// ---------- what's shown, and changed ----------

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
const under = (e: MouseEvent, much = 0.4): Where => near(e, { up: (e.currentTarget as HTMLElement).getBoundingClientRect().top > innerHeight * much });
/** What nobody has chosen, by its name. */
const usually = (name: string | undefined): string => (name ? `Default (${name})` : "Default");

/** Its model, how hard that one thinks, and how much it asks, each to be changed. */
export const runChips = (d: Run, change: Change, how: How = {}): (HTMLElement | null)[] => [modelChip(d, change, how), effortChip(d, change, how), permissionsChip(d, change, how)];

export function modelChip(d: Run, change: Change, { live = wouldBe(d), brief = false, follows = false }: How = {}): HTMLElement {
    // (which models there are may only be known later)
    const is = (): HarnessInfo | undefined => infoOf(d.harness), x = is(), lent = lentTo(d.model), program = programOf(d.harness, d.harness), name = x?.name ?? program, model = live.model?.name ?? "Default model";
    const models = (y: HarnessInfo, at: Where): Items => {
        const mine = y.id === d.harness, one = (m: Model): Item => ({ label: m.name, check: mine && live.model?.id === m.id && !(follows && d.model === "default"), act: () => change({ harness: y.id, model: m.id, effort: mine && d.effort && m.efforts?.includes(d.effort) ? d.effort : null }) });
        const old = y.models.filter((m) => m.less), most = old.length ? y.models.filter((m) => !m.less || mine && live.model?.id === m.id) : y.models;
        return [{ title: y.program }, follows ? { label: usually(comesTo(y, { model: "default", effort: null }).model?.name), check: mine && d.model === "default", act: () => change({ harness: y.id, model: "default", effort: null }) } : null, ...most.map(one),
            old.length ? { label: "More", more: true, act: () => menu([{ title: y.program }, ...old.map(one)], at) } : null];
    };
    const pick = async (e: MouseEvent): Promise<void> => {
        const at = under(e);
        // (whether Ollama runs may have changed since. It says so in no time, and nobody waits for it when it doesn't)
        await Promise.race([ask.lookAround().catch(() => {}), new Promise((r) => setTimeout(r, 250))]);
        const x = is(), off = extensions.find((y) => y.id === d.harness && !y.on), more = installed().filter((y) => y.id !== d.harness), other: Items = sources.map((s): Item => ({ label: s.name, note: s.here && !s.on ? "Not running" : !s.speaks.length ? "No key" : null, check: lentOf(d.model)?.source === s.id, more: true, act: () => menu(from(s.id, d, change, at), at) }));
        // (one after the other: with all their models at once, nobody would find anything)
        menu([...(x && x.version !== null ? models(x, at) : [{ title: `${program} ${lacks(d.harness)}` }, off && !x && there.turnsOn ? { label: `Turn on ${off.name}`, icon: "puzzle" as const, act: () => there.turnsOn!(off) } : null]), more.length || missing().length || there.program ? "-" : null,
            ...more.map((y) => ({ label: y.name, more: true, act: () => (y.models.length > 1 ? menu(models(y, at), at) : change({ harness: y.id, model: "default", effort: null })) })),
            missing().length || there.program ? { label: "Others", more: true, act: () => toGet(at, (id) => change({ harness: id, model: "default", effort: null })) } : null,
            other.length || there.source ? "-" : null, ...other, there.source ? { label: "New service…", icon: "plus", act: () => there.source!(null) } : null], at);
    };
    // (whose model it is goes without saying when there's only one program, or when it's in its name)
    const whose = !brief && !lent && (installed().length > 1 || x?.version == null) && !model.toLowerCase().startsWith(name.toLowerCase());
    return h("button.chip.runs-with", { type: "button", title: lent ? `${program} does the work, and asks ${lent.name}` : x && x.version !== null ? `${program} ${x.version}`.trim() : `${program} ${lacks(d.harness)}`, onclick: (e: MouseEvent) => void pick(e) }, h("span", whose ? h("span.brand", `${name} `) : null, model, lent && !brief ? `, ${whereabouts(lent.s, lent.m)}` : null), down());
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
