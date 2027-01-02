// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The settings: a page in the window, with a few tabs. What can be shown is shown (pictured.ts), the rest is rows. Where one thing leads
// to another, that's a step further in the same page; only a question with a yes or a no is asked in front of it.

import { effortChip, modelChip, PERMISSIONS } from "./chips.ts";
import { fill, h, icon, redraws } from "./dom.ts";
import { rows as extensionRows } from "./extensions.ts";
import type { Page } from "./home.ts";
import { owl } from "./look.ts";
import { asks, brings, checks, closes, hatches, looks, pictured, shown, sizes, stands, tells } from "./pictured.ts";
import type { Part } from "./pictured.ts";
import { providers } from "./providers.ts";
import { keepUsual, usual } from "./runs.ts";
import type { Run } from "./runs.ts";
import { ailing, library } from "./servers.ts";
import { choice, close, field, onStage, open, toggle } from "./sheets.ts";
import { ails } from "./slot.ts";
import { ask, bridge, extensions, harnesses, home as root, mac, on, servers, settings, sources } from "./state.ts";
import { pressed, written } from "../shared/keys.ts";
import { OWLS } from "../shared/owl.ts";
import type { Permissions, Settings } from "../shared/types.ts";

/** Where the window is when they're shown. */
export const SETTINGS = "settings:all";
declare const VERSION: string, HOMEPAGE: string;   // (see build.mjs)

/** What only the computer knows, as it was when somebody last asked. */
let next: { home: string; title: string; owl: string }[] = [], starts: boolean | null = null, within: boolean | null = null, bound: "none" | "ours" | "taken" = "ours";
/** It's shown again once any of that is known. */
let learns: () => void = () => {};
function learn(): void {
    void bridge.starts().then((is) => { starts = is; learns(); });
    void bridge.others().then((all) => { next = all; learns(); });
    void bridge.within().then((is) => { within = is; learns(); }, () => {});
    binds();
}
const binds = (): void => void bridge.keys().then((is) => { if (is !== bound) { bound = is; learns(); } });

// ---------- rows ----------

/** note: only what's wrong, or what can't be seen otherwise. */
const row = (name: string, end: Node | null, note: string | null = null): HTMLElement => h("div.set-row", { data: { id: name } }, h("span", h("b", name), note ? h("small", note) : null), end);
const switched = (name: string, is: boolean, change: (is: boolean) => void): HTMLElement => row(name, toggle(name, is, change));
function rows(all: () => (HTMLElement | null)[]): Part {
    const el = h("div.set-main"), update = (): void => redraws(el, () => fill(el, all()));
    update();
    return { el, update };
}

// ---------- what's in each of them ----------

const general = (): Part[] => [
    pictured<Settings["look"]>("Look", [{ is: "system", name: "As the system", scene: looks("system") }, { is: "light", name: "Light", scene: looks("light") }, { is: "dark", name: "Dark", scene: looks("dark") }], () => settings.look, (look) => ask.set({ look })),
    pictured<boolean>("When the window is closed", [{ is: true, name: "Everyone goes on", scene: closes(true) }, { is: false, name: "Everyone goes to sleep", scene: closes(false) }], () => settings.stays, (stays) => ask.set({ stays })),
    shown("Quick question", asks((settings.askKeys || "Ctrl+Space").split("+").map((k) => written(k, mac))), () => (bound === "taken" ? "Another program has those keys" : "From any program"), keysField),
    rows(() => [
        starts === null ? null : switched("Start with the computer", starts, (is) => { starts = is; void bridge.starts(is); learns(); }),
        within === null ? null : switched("“agorable” command", within, (yes) => { within = yes; learns(); bridge.within(yes).catch(() => { within = !yes; learns(); }); }),
        row("Data folder", h("button.btn.small", { title: root, onclick: () => bridge.openFolder("home") }, icon("folder", 14), "Open")),
        row("Other Agorables", h("div.chips", next.map((o) => h("button.btn.small.other", { title: o.home, onclick: () => void bridge.openOther(o.home) }, owl(o.owl), o.title || "Agorable")), h("button.btn.small", { onclick: () => agorable(false) }, icon("plus", 13), "New…"))),
        settings.title || next.length ? row("This Agorable", h("button.btn.small", { onclick: () => agorable(true) }, owl(), settings.title || "Agorable")) : null,
        h("p.version", `Agorable ${VERSION} · `, h("a", { href: HOMEPAGE, target: "_blank" }, "Source code")),
    ]),
];
const mascots = (): Part[] => [
    pictured<number>("On the desktop", ([[2, "Small"], [3, "Medium"], [4, "Big"]] as const).map(([is, name]) => ({ is, name, scene: sizes(is) })), () => settings.size, (size) => ask.set({ size })),
    pictured<Settings["perch"]>("In the conversation", ([["up", "Standing"], ["peeks", "Peeking"], ["off", "Hidden"]] as const).map(([is, name]) => ({ is, name, scene: stands(is) })), () => settings.perch, (perch) => ask.set({ perch })),
];
const assistants = (): Part[] => {
    const chats = (x: Partial<Run>): void => keepUsual({ ...usual()!, ...x });
    return [
        pictured<Permissions>("Permissions", (["auto", "edits", "ask", "never"] as const).map((is) => ({ is, name: PERMISSIONS[is].name, about: PERMISSIONS[is].note, cls: is, scene: checks(is) })), () => settings.permissions, (permissions) => ask.set({ permissions })),
        shown("Chats offer to become assistants", hatches, null, () => toggle("Chats offer to become assistants", settings.offers, (offers) => ask.set({ offers }))),
        rows(() => [
            usual() ? row("New chats", h("div.chips", modelChip(usual()!, chats, { follows: true }), effortChip(usual()!, chats, { follows: true }))) : null,
            sources.some((s) => s.here && !s.added && s.models.length) ? row("Context of local models", choice<number>([[16_384, "16k"], [32_768, "32k"], [65_536, "64k"], [131_072, "128k"]], settings.room, (room) => ask.set({ room }))) : null,
        ]),
    ];
};
const notifications = (): Part[] => {
    // (with none of them, there's nobody to show them and nothing to hear)
    const how = h("div"), by = pictured<boolean>("Shown by", [{ is: false, name: "The system", scene: brings(false) }, { is: true, name: "The mascots", scene: brings(true) }], () => settings.visits, (visits) => ask.set({ visits })), heard = rows(() => [switched("Sound", settings.sound, (sound) => ask.set({ sound }))]);
    how.append(by.el, heard.el);
    const update = (): void => { how.hidden = settings.tell === "nothing"; by.update(); heard.update(); };
    update();
    return [
        pictured<Settings["tell"]>("Notifications", [{ is: "mine", name: "Conversations", scene: tells("mine") }, { is: "all", name: "Rooms too", scene: tells("all") }, { is: "nothing", name: "None", scene: tells("nothing") }], () => settings.tell, (tell) => ask.set({ tell })),
        { el: how, update, dispose: by.dispose },
    ];
};
const programs = (): Part[] => {
    const all = providers(close);
    void ask.lookAround().catch(() => {});
    return [{ el: all.el, update: all.draw, dispose: all.dispose }];
};
const tools = (): Part[] => {
    const all = library((at) => { close(); if (at) all.points(at); });
    return [{ el: all.el, update: () => {}, starts: all.box, dispose: all.dispose }];
};
const more = (): Part[] => [rows(extensionRows)];

const TABS = { general: ["General", general], mascots: ["Mascots", mascots], assistants: ["Assistants", assistants], notifications: ["Notifications", notifications], providers: ["Providers", programs], servers: ["MCP servers", tools], extensions: ["Extensions", more] } as const;
export type Tab = keyof typeof TABS;
/** What needs the user in there, whichever is shown. */
const wrong = (tab: Tab): string | null => { const s = tab === "servers" && servers.find(ailing), x = tab === "extensions" && extensions.find(ails), p = tab === "providers" && harnesses.find((h) => h.used && h.version !== null && h.signed === false); return p ? `${p.program}: Not signed in` : s ? `${s.name}: ${ailing(s)}` : x ? `${x.name}: ${x.wrong ? "Stopped working" : "Wants more"}` : null; };

/** The one that was shown last is there again. */
let at: Tab = "general";
export class SettingsPage implements Page {
    private tabs = h("div.tabs", { role: "tablist", "aria-label": "Settings", onkeydown: (e: KeyboardEvent) => this.keys(e) });
    private inside = h("div.settings-in", { role: "tabpanel" });
    private room = h("div.settings-room", this.inside);
    readonly el = h("div.settings", this.tabs, this.room);
    private parts: Part[] = [];
    private top = 0;
    private off = on("cast extensions", (what) => { if (!what) { this.refresh(); binds(); } });

    constructor(tab: Tab = at) {
        onStage({ name: () => TABS[at][0], shows: (step) => this.steps(step) });
        learns = () => this.refresh();
        this.goes(tab);
        learn();
    }
    goes(tab: Tab): void {
        close();
        at = tab;
        for (const p of this.parts) p.dispose?.();
        this.parts = TABS[tab][1]();
        fill(this.inside, this.parts.map((p) => p.el));
        this.inside.setAttribute("aria-label", TABS[tab][0]);
        this.room.scrollTop = 0;
        this.draw();
        this.parts.find((p) => p.starts)?.starts!.focus();
    }
    private draw(): void {
        redraws(this.tabs, () => fill(this.tabs, (Object.keys(TABS) as Tab[]).map((id) => { const ill = wrong(id); return h("button.tab", { type: "button", role: "tab", "aria-selected": String(id === at), tabindex: id === at ? "0" : "-1", data: { id }, title: ill ?? "", onclick: () => this.goes(id) }, TABS[id][0], ill ? icon("warn", 14) : null); })));
    }
    /** One step further in there, in the place of what was there; or back. */
    private steps(step: HTMLElement | null): void {
        if (step) { if (!this.inside.hidden) this.top = this.room.scrollTop; this.inside.hidden = true; this.room.append(step); this.room.scrollTop = 0; } else { this.inside.hidden = false; this.room.scrollTop = this.top; }
    }
    private keys(e: KeyboardEvent): void {
        const all = Object.keys(TABS) as Tab[], by = ({ ArrowRight: 1, ArrowLeft: -1 } as Record<string, number>)[e.key];
        if (!by) return;
        e.preventDefault();
        this.goes(all[(all.indexOf(at) + by + all.length) % all.length]!);
        this.tabs.querySelector<HTMLElement>(`[data-id="${at}"]`)?.focus();
    }
    focus(): void { if (!this.room.contains(document.activeElement)) this.tabs.querySelector<HTMLElement>(`[data-id="${at}"]`)?.focus({ preventScroll: true }); }
    refresh(): void { this.draw(); for (const p of this.parts) p.update(); }
    dispose(): void { onStage(null); this.off(); learns = () => {}; for (const p of this.parts) p.dispose?.(); this.parts = []; }
}

// ---------- a few of their own ----------

/** Another one next to this one; or another name and owl for this one. */
function agorable(self: boolean): void {
    let coat = self ? settings.owl : Object.keys(OWLS).find((c) => c !== settings.owl)!;
    const name = h("input", { type: "text", maxlength: "24", spellcheck: "false", placeholder: self ? "Agorable" : "Work", value: self ? settings.title : "", data: { first: "" }, oninput: () => { go.disabled = !self && !name.value.trim(); no.textContent = ""; }, onkeydown: (e: KeyboardEvent) => { if (e.key === "Enter" && !e.isComposing && !go.disabled) go.click(); } }) as HTMLInputElement;
    const no = h("p.wrong", { role: "alert" }), all = h("div.dress-row"), draw = (): void => fill(all, Object.keys(OWLS).map((c) => h("button.dress.of-owl", { type: "button", class: c === coat ? "on" : "", title: c, "aria-label": c, "aria-pressed": String(c === coat), onclick: () => { coat = c; draw(); } }, owl(c))));
    const go = h("button.btn.main", { disabled: !self, onclick: async () => {
        if (self) { ask.set({ title: name.value.trim(), owl: coat }); return close(); }
        const why = await bridge.another(name.value.trim(), coat);
        if (why) no.textContent = why; else { close(); learn(); }
    } }, self ? "Save" : "Create") as HTMLButtonElement;
    draw();
    open(self ? "This Agorable" : "New Agorable", h("div", field("Name", name), field("Owl", all), no), [h("button.btn", { onclick: close }, "Cancel"), go], { width: 440, steps: true });
}

/** The keys that ask something from any program: what they are, and others. */
function keysField(): HTMLElement {
    const { askKeys } = settings, el = h("button.btn.small.keys", { type: "button", onclick: () => record() }, askKeys ? written(askKeys, mac) : "None") as HTMLButtonElement;
    function record(): void {
        el.classList.add("on");
        fill(el, "Press keys, or Del for none");
        void bridge.keys(true);
        const over = (keys?: string): void => {
            window.removeEventListener("keydown", press, true);
            el.removeEventListener("blur", none);
            el.classList.remove("on");
            void bridge.keys(false);
            if (keys !== undefined && keys !== askKeys) ask.set({ askKeys: keys }); else fill(el, askKeys ? written(askKeys, mac) : "None");
        };
        const none = (): void => over(), press = (e: KeyboardEvent): void => {
            e.preventDefault();
            e.stopPropagation();
            const alone = !e.ctrlKey && !e.altKey && !e.metaKey && !e.shiftKey, keys = pressed(e);
            if (alone && e.key === "Escape") over(); else if (alone && ["Delete", "Backspace"].includes(e.key)) over(""); else if (keys) over(keys);
        };
        window.addEventListener("keydown", press, true);
        el.addEventListener("blur", none);
        el.focus();
    }
    return el;
}
