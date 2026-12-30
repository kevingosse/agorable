// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// From a chat to an assistant. A chat is an egg, and forgets. When it has been told things that would have to be said again the
// next time, it cracks a little, and says what it could become: somebody with a role, a personality and a memory. Those are the
// three things to go through before anybody hatches. What goes into the memory isn't the chat, it's what was learned in it: the
// chat is read back, and the user corrects what's found there.

import { Body, still } from "./bodies.ts";
import { button, fill, h, icon, paint } from "./dom.ts";
import * as home from "./home.ts";
import { kit } from "./kit.ts";
import { accentOf, anyBody, choices, still as picture } from "./look.ts";
import { freshName, toneField } from "./sheets.ts";
import { ask, chats, failed, harnesses, people } from "./state.ts";
import type { Asked } from "./state.ts";
import { chatKey } from "../shared/types.ts";
import type { Offered } from "../shared/types.ts";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, still() ? Math.min(ms, 250) : ms));

/** Somebody who isn't there yet. It's kept with the chat until it hatches, or until the user has changed their mind. */
interface Making {
    name: string; job: string; role: string; personality: string;
    /** Null: a surprise. */
    look: { species: string; coat: string } | null;
    notes: { text: string; on: boolean }[];
    /** What wasn't kept, on purpose. */
    left: string;
    is: "reading" | "read" | "failed";
    why: string;
}
const making = new Map<string, Making>(), ends = new Set<End>(), seen = new Set<string>();
const changed = (id: string): void => { for (const e of ends) if (e.id === id) e.refresh(); };

/** Goes through what an assistant would be, at the end of that chat. */
export function start(id: string): void {
    const c = chats.get(id);
    if (!c) return;
    if (!making.has(id)) {
        making.set(id, { name: freshName(), job: "", role: "", personality: "", look: null, notes: [], left: "", is: "reading", why: "" });
        void read(id);
    }
    home.show(chatKey(id));
    changed(id);
}
/** (what it offered, if it did, is still there for when they change their mind) */
function stop(id: string): void { making.delete(id); changed(id); }

/** The chat is read back. What the user has written in the meantime stays. */
async function read(id: string): Promise<void> {
    const m = making.get(id)!;
    m.is = "reading";
    try {
        const d = await ask.draft(id);
        if (making.get(id) !== m) return;
        for (const k of ["job", "role", "personality"] as const) m[k] ||= d[k];
        m.left = d.left;
        for (const text of d.notes) {
            m.notes.push({ text, on: true });
            for (const e of ends) if (e.id === id) e.noted();
            await wait(260);
        }
        m.is = "read";
    } catch (err) { m.is = "failed"; m.why = err instanceof Error ? err.message : String(err); }
    for (const e of ends) if (e.id === id) e.dress();
}

const offered = ({ told, next }: Offered): string => `${told ? `You've told me ${told}. ` : ""}I'm only a chat: the next time${next ? ` ${next}` : ""}, you'd have to say it all again. An assistant has a role, a personality, and a memory that lasts.`;

/** What's at the end of a chat: nothing most of the time, or what it offers, or somebody about to hatch. */
export class End {
    readonly el = h("div.talk-end");
    readonly id: string;
    private is = "";
    private body: Body | null = null;
    private grows: (change: () => void) => void;
    /** What changes in the panel while it's there. */
    dress = (): void => {};
    noted = (): void => {};

    /** grows: what's added is kept in sight, if the end was. */
    constructor(id: string, grows: (change: () => void) => void) { this.id = id; this.grows = grows; ends.add(this); this.refresh(); }
    dispose(): void { ends.delete(this); this.body?.leave(); }
    refresh(): void {
        const c = chats.get(this.id), is = !c ? "" : making.has(this.id) ? "making" : c.offer ? "offer" : "";
        if (is === this.is) return;
        this.is = is;
        this.body?.leave();
        this.body = null;
        this.dress = this.noted = () => {};
        this.grows(() => fill(this.el, is === "making" ? this.panel(c!, making.get(this.id)!) : is === "offer" ? this.offer(c!) : null));
    }

    // ---------- what it offers ----------
    private offer(c: Asked): HTMLElement {
        const nest = h("div.offer-nest"), body = this.body = new Body({ species: "egg", coat: c.shell }), el = h("section.offer", { "aria-label": "Hatch into an assistant" }, nest,
            h("div", h("h3", "I could hatch into an assistant"), h("p", offered(c.offer!)),
                h("div.offer-go", h("button.btn.small.main", { onclick: () => start(c.id) }, icon("hatch", 14), "Hatch an assistant…"), h("button.btn.small", { onclick: () => ask.changeChat(c.id, { offer: null }) }, "No, thanks"))));
        paint(el, accentOf("egg", c.shell));
        body.is("attentive");
        body.stand(nest, "50%", "calc(100% - 5px)", 3);
        if (seen.has(c.id)) body.cracked = 1;
        else void wait(700).then(() => { seen.add(c.id); body.cracked = 1; body.boop(); });
        return el;
    }

    // ---------- who it's going to be ----------
    // The egg on one side, and on the other the three things that make an assistant. Each says what it's for: that's how one
    // learns what an assistant is.
    private panel(c: Asked, m: Making): HTMLElement {
        const body = this.body = new Body({ species: "egg", coat: c.shell }), stage = h("div.keep-stage"), list = h("ul.keep-notes"), status = h("div.keep-status"), looks = h("div.keep-looks"), tones = h("div"), size = (under = 16): number => body.fits((stage.clientHeight || 172) - under);
        const go = h("button.btn.main", { onclick: () => void hatch() }) as HTMLButtonElement;
        const name = h("input", { type: "text", maxlength: "18", spellcheck: "false", "aria-label": "Its name", value: m.name, oninput: () => { m.name = name.value.trim(); label(); } }) as HTMLInputElement;
        const job = h("input", { type: "text", maxlength: "60", spellcheck: "false", "aria-label": "Its role", placeholder: "Buys things for you", oninput: () => { m.job = job.value.trim(); label(); } }) as HTMLInputElement;
        const role = h("textarea", { rows: "2", spellcheck: "false", "aria-label": "What it does, and what it never does", placeholder: "What it does, and what it never does", oninput: () => { m.role = role.value.trim(); } }) as HTMLTextAreaElement;
        const other = h("input", { type: "text", placeholder: "Something else…", "aria-label": "Something else to remember", onkeydown: (e: KeyboardEvent) => { if (e.key !== "Enter" || !other.value.trim()) return; e.preventDefault(); m.notes.push({ text: other.value.trim(), on: true }); other.value = ""; this.noted(); } }) as HTMLInputElement;
        // (not before everything that it would keep has been seen)
        const label = (): void => { fill(go, icon("hatch", 15), `Hatch ${m.name || "it"}`); go.disabled = !m.name || !m.job || m.is === "reading"; go.title = m.is === "reading" || m.job ? "" : "What's its role?"; };
        const part = (title: string, why: string, ...fields: (Node | null)[]): HTMLElement => h("section.part", h("h4", title, h("small", why)), fields);
        const el = h("section.keep", { "aria-label": "Hatch into an assistant" },
            h("div.keep-side", stage, h("div.keep-name", name, button("Another name", "dice", () => { m.name = name.value = freshName(); label(); body.boop(); })), looks),
            h("div.keep-main", h("h3", "Hatch into an assistant"),
                part("Role", "What you'll go to it for.", job, role),
                part("Personality", "How it talks to you.", tones),
                part("Memory", "What it starts with. It adds what it learns, and still knows it the next time.", list, h("label.keep-add", icon("plus", 13), other), status)),
            h("footer", h("span.dim", "This chat stays as it is."), h("button.btn", { onclick: () => stop(c.id) }, "Not now"), go));

        const row = (n: Making["notes"][number]): HTMLElement => {
            const text = h("span", { contenteditable: "plaintext-only", spellcheck: "false", role: "textbox", "aria-label": "What to keep" }, n.text);
            const li = h("li", { class: n.on ? "" : "off" }, h("button.tick", { type: "button", role: "checkbox", "aria-checked": String(n.on), "aria-label": n.text, onclick: (e: Event) => { n.on = !n.on; (e.currentTarget as HTMLElement).setAttribute("aria-checked", String(n.on)); li.classList.toggle("off", !n.on); body.play(n.on ? "nod" : "headshake"); } }, icon("check", 12)), text);
            text.addEventListener("blur", () => { n.text = text.textContent!.trim() || n.text; text.textContent = n.text; });
            text.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); text.blur(); } });
            return li;
        };
        // Who's in there: a surprise, or somebody they pick.
        const drawLooks = (): void => fill(looks, h("button.dress.unknown", { type: "button", class: m.look ? "" : "on", title: "A surprise", "aria-label": "A surprise", onclick: () => { m.look = null; drawLooks(); body.boop(); } }, "?"),
            choices(c.harness).map((s) => {
                const on = m.look?.species === s.id, coat = on ? m.look!.coat : s.coats[0]!.id;
                return h("button.dress", { type: "button", class: on ? "on" : "", title: s.label, "aria-label": s.label, onclick: () => { m.look = { species: s.id, coat: on ? s.coats[(s.coats.findIndex((x) => x.id === coat) + 1) % s.coats.length]!.id : coat }; drawLooks(); body.boop(); } }, h("img.face", { src: picture(s.id, coat).url, alt: "", draggable: "false" }));
            }));
        this.noted = () => {
            const li = row(m.notes.at(-1)!);
            li.classList.add("new");
            this.grows(() => list.append(li));
            const at = li.getBoundingClientRect();
            body.look(at.left + 40, at.top + 10, 0.9);
            body.play("nod");
        };
        this.dress = () => {
            // (what's being written in one of them is the user's)
            for (const [box, k] of [[job, "job"], [role, "role"]] as const) if (document.activeElement !== box) box.value = m[k];
            fill(tones, toneField(() => m.personality, (x) => { m.personality = x; }));
            fill(status, m.is === "reading" ? [h("i.dots3"), "Reading the chat back"] : m.is === "failed" ? [h("span", `The chat couldn't be read back. ${m.why} You can fill this in yourself.`), h("button.inline", { onclick: () => { void read(c.id); this.dress(); } }, "Try again")] : m.left ? `Not kept: ${m.left}.` : m.notes.length ? null : "Nothing about you came up in this chat. What should it know?");
            body.is(m.is === "reading" ? "thinking" : "attentive");
            label();
        };
        drawLooks();
        fill(list, m.notes.map(row));
        this.dress();
        paint(el, accentOf("egg", c.shell));
        const stand = (): void => body.stand(stage, "50%", "calc(100% - 16px)", size());
        stand();
        requestAnimationFrame(stand);

        const hatch = async (): Promise<void> => {
            // (what was typed there was meant to be kept too)
            const also = other.value.trim();
            if (also) { m.notes.push({ text: also, on: true }); other.value = ""; this.noted(); }
            const look = m.look ?? anyBody(c.harness);
            (document.activeElement as HTMLElement | null)?.blur();
            el.classList.add("hatching");
            body.is("attentive");
            for (const n of [1, 2, 3]) { body.cracked = n; body.boop(); body.shaking = n === 3; await wait(n === 3 ? 640 : 430); }
            const { name, job, role, personality } = m, there = harnesses.some((x) => x.id === c.harness && x.version !== null);
            let id: string;
            try { id = await ask.hatch({ name, job, role, personality, ...look, ...(there ? { harness: c.harness, model: c.model } : {}) }, { notes: m.notes.filter((n) => n.on).map((n) => n.text), chat: c.id }); } catch (err) { failed(err); body.cracked = 0; body.shaking = false; el.classList.remove("hatching"); return; }
            body.shaking = false;
            body.cracked = 0;
            shards(stage, body, shellOf(c.shell));
            body.dress(look);
            // (its name goes under its feet)
            body.stand(stage, "50%", "calc(100% - 38px)", size(38));
            if (!still()) body.el.animate([{ transform: "scale(.72, 1.34)", filter: "brightness(6)" }, { transform: "scale(1.16, .84)", filter: "brightness(1.5)", offset: 0.55 }, { transform: "none", filter: "none" }], { duration: 340, easing: "ease-out" });
            body.play("cheer");
            body.mood("excited");
            paint(el, accentOf(look.species, look.coat));
            stage.append(h("b.born", name));
            await wait(1500);
            making.delete(c.id);
            // (unless they went somewhere else in the meantime)
            if (this.el.isConnected) { home.show(id); home.card(true); }
            changed(c.id);
        };
        return el;
    }
}

/** The colours of an egg's shell. */
const shellOf = (coat: string): string[] => { const c: Record<string, string> = { B: "#FAEEDC", M: "#E2CDB0", L: "#FFF9EF", ...kit.SPECIES.egg?.coats[coat]?.colors }; return [c.B!, c.M!, c.L!]; };
/** What's left of the shell. */
function shards(on: HTMLElement, body: Body, colors: string[]): void {
    if (still()) return;
    const f = body.feet(), r = on.getBoundingClientRect(), any = (a: number, b: number): number => a + Math.random() * (b - a);
    for (let i = 0; i < 14; i++) {
        const p = h("i.shard", { style: { left: `${f.x - r.left}px`, top: `${f.y - r.top - body.tall / 2}px`, "--k": `${body.k}px`, "--c": colors[i % colors.length] ?? "#FAEEDC" } }), a = -Math.PI / 2 + any(-1.7, 1.7), d = any(30, 78), x = Math.cos(a) * d;
        on.append(p);
        void p.animate([{ transform: "translate(-50%, -50%) rotate(0)", opacity: 1 }, { transform: `translate(${x * 0.8}px, ${Math.sin(a) * d}px) rotate(${any(-160, 160)}deg)`, opacity: 1, offset: 0.45, easing: "ease-in" }, { transform: `translate(${x}px, ${body.tall / 2}px) rotate(${any(-320, 320)}deg)`, opacity: 0 }], { duration: any(650, 950), easing: "ease-out" }).finished.then(() => p.remove());
    }
}
