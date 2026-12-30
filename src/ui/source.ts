// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Somewhere else that models can come from: a service that's paid by the word, or another computer. Its address, its key, and
// which of its models one wants to choose from. (Ollama and LM Studio on this computer are there by themselves.)

import { fill, h, icon } from "./dom.ts";
import { about } from "./runs.ts";
import { close, open } from "./sheets.ts";
import { ask } from "./state.ts";
import type { LentModel, Source, SourceInfo } from "../shared/types.ts";

/** Where one gets a key, for a service that has just about every model. */
const ROUTER = { name: "OpenRouter", at: "https://openrouter.ai/api/v1", keys: "https://openrouter.ai/settings/keys" };
const MOST = 60;

/** What it's called, when nobody has said: by its address. */
function nameOf(at: string): string {
    if (at.startsWith(new URL(ROUTER.at).origin)) return ROUTER.name;
    const { hostname, port } = new URL(at), words = hostname.split(".");
    if (/^[\d.]+$|^\[|^localhost$/.test(hostname)) return port ? `${hostname}:${port}` : hostname;
    const name = words.length > 1 ? words.at(-2)! : hostname;
    return name.charAt(0).toUpperCase() + name.slice(1);
}

/** s: the one to change. Null: another one. then: what comes back once it's done. */
export function sourceSheet(s: SourceInfo | null = null, then: () => void = close): void {
    let found: Pick<Source, "at" | "speaks" | "models" | "is"> | null = null, looking = false, words = "";
    const picked = new Map<string, LentModel>(s?.models.map((m) => [m.id, m]) ?? []);
    const input = (props: Record<string, unknown>): HTMLInputElement => h("input", { spellcheck: "false", autocomplete: "off", ...props }) as HTMLInputElement;
    const enter = (e: KeyboardEvent): void => { if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); void look(); } };
    const at = input({ type: "text", "aria-label": "Address", placeholder: ROUTER.at, value: s?.at ?? "", ...(s ? {} : { data: { first: "" } }), oninput: () => { found = null; draw(); }, onkeydown: enter });
    const key = input({ type: "password", "aria-label": "Key", placeholder: s?.key ? "It has one. Type another one to change it" : "Only if it wants one", ...(s ? { data: { first: "" } } : {}), oninput: () => { found = null; draw(); }, onkeydown: enter });
    const name = input({ type: "text", maxlength: "40", "aria-label": "Name", value: s?.name ?? "", oninput: () => draw() });
    const filter = input({ type: "search", "aria-label": "Look for a model", placeholder: "Look for a model", oninput: () => { words = filter.value.trim(); models(); } });
    const wrong = h("p.wrong", { role: "alert" }), quick = h("div.chips"), rows = h("div.its-models.scrolls", { role: "group", "aria-label": "Models" }), after = h("div"), foot = h("footer.sheet-foot");

    async function look(): Promise<void> {
        if (looking || !at.value.trim()) return;
        looking = true;
        wrong.textContent = "";
        draw();
        try {
            found = await ask.sourceAt(at.value, key.value, s?.id ?? null);
            at.value = found.at;
            name.value ||= nameOf(found.at);
            // (what's known about those that were picked before may have changed)
            for (const m of found.models) if (picked.has(m.id)) picked.set(m.id, m);
            if (found.models.length === 1) picked.set(found.models[0]!.id, found.models[0]!);
        } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
        looking = false;
        draw();
        if (found) filter.focus(); else (/key/.test(wrong.textContent) ? key : at).focus();
    }
    /** (some have hundreds: those that were picked come first, and one looks for the others) */
    function models(): void {
        const all = found?.models ?? [], low = words.toLowerCase(), those = [...all.filter((m) => picked.has(m.id)), ...all.filter((m) => !picked.has(m.id))].filter((m) => !low || `${m.id} ${m.name}`.toLowerCase().includes(low)), typed = words && !all.some((m) => m.id === words) ? { id: words, name: words, room: null, tools: true } : null;
        const row = (m: LentModel): HTMLElement => {
            const box = input({ type: "checkbox", checked: picked.has(m.id), disabled: !m.tools, onchange: () => { if (box.checked) picked.set(m.id, m); else picked.delete(m.id); draw(false); } });
            return h("label.its-model", { class: m.tools ? "" : "cant", title: m.id }, box, h("span", h("b", m.name), h("small", m.tools ? about(m) || (m.room ? `${Math.round(m.room / 1000)},000 tokens` : "") : "Can't use tools, so nobody can work on it")));
        };
        // (not all of them say what they have)
        fill(rows, those.slice(0, MOST).map(row), typed && !those.length ? row(typed) : null, those.length > MOST ? h("p.dim", `And ${those.length - MOST} more: look for the one you want.`) : null, !those.length && !typed ? h("p.dim", "It doesn't say which models it has. Type the name of one.") : null);
    }
    function draw(list = true): void {
        fill(quick, !at.value.trim() ? h("button.btn.small", { type: "button", onclick: () => { at.value = ROUTER.at; found = null; draw(); key.focus(); } }, ROUTER.name) : null, at.value.startsWith(new URL(ROUTER.at).origin) && !s?.key ? h("a.btn.small", { href: ROUTER.keys, target: "_blank" }, icon("out", 13), "Get a key there") : null);
        if (list) models();
        // (with that list, there's little room for more. And whoever got that far has read it)
        after.hidden = !found;
        lead.hidden = safe.hidden = !!found;
        const ready = !!found && picked.size > 0 && !!name.value.trim();
        fill(foot, s ? h("button.btn.quiet-danger", { onclick: () => { ask.dropSource(s.id); then(); } }, icon("trash", 14), "Take it away") : null, h("span.grow"), h("button.btn", { onclick: then }, "Cancel"),
            found ? h("button.btn.main", { disabled: !ready, onclick: () => void save() }, s ? "Save" : "Add it") : h("button.btn.main", { disabled: looking || !at.value.trim(), onclick: () => void look() }, looking ? "Looking…" : "See its models"));
    }
    async function save(): Promise<void> {
        try { await ask.keepSource({ id: s?.id ?? null, name: name.value.trim(), ...found!, models: [...picked.values()] }, key.value.trim() ? key.value.trim() : null); then(); } catch (err) { wrong.textContent = err instanceof Error ? err.message : String(err); }
    }

    const lead = h("p.dim.lead", "A service that's paid by the word, or another computer of yours. One of the programs you have still does the work: it only asks another model."), safe = h("p.dim", "It's locked up on this computer, and only goes to that address. No assistant can see it.");
    const field = (label: string, ...inside: (HTMLElement | null)[]): HTMLElement => h("div.field", h("span.field-label", label), inside);
    fill(after, field("Name", name), field("The models you want to choose from", filter, rows));
    draw();
    const el = open(s ? s.name : "Another service", h("div.source",
        lead, field("Address", at, quick), field("Key", key, safe), wrong, after), [], { width: 520 });
    el.querySelector(".sheet-foot")!.replaceWith(foot);
    if (s?.speaks.length) void look();
}
