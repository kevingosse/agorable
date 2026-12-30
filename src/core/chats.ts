// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Conversations with nobody in particular. What the user writes is typed to a program, as they'd do it in a terminal, and what
// that program writes is what they read: nothing stands in between, and it's told very little. A chat has no role, no memory
// and no room. It's in the list for the day. After that it's still there for whoever looks for it, and goes on where it was.

import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { freshShell, SHELLS } from "../shared/looks.ts";
import { AHEAD, chatKey, isRecent } from "../shared/types.ts";
import type { Chat, Draft, Line, Live, Offered, Permissions, Saying } from "../shared/types.ts";
import type { Agora } from "./agora.ts";
import { slug } from "./files.ts";
import { reading, transcript, understood } from "./hatching.ts";
import type { KeptChat, Up } from "./home.ts";
import type { Session } from "./session.ts";
import { chatting, refused, withFiles } from "./words.ts";

/** A program costs memory while it's there, and a chat finds its way back without it. So it's ended once nobody has written
 *  for that long (milliseconds), and there are never more than so many waiting. */
export const QUIET = 20 * 60_000, IDLE = 4;
/** One that was started ahead, and that nobody has used by then. */
const UNUSED = 3 * 60_000;

/** What a chat is called until the program finds something better: the beginning of what was asked. */
export function titleOf(text: string, files: string[] = []): string {
    const one = text.replace(/```[\s\S]*?(```|$)/g, " ").replace(/[`*#>]/g, "").replace(/\s+/g, " ").trim().replace(/[\s?.!:,;]+$/, "") || (files[0] ? path.basename(files[0]) : "") || "A question";
    const cut = one.length > 44 ? `${one.slice(0, 44).replace(/\s+\S*$/, "")}…` : one;
    return cut.charAt(0).toUpperCase() + cut.slice(1);
}

type On = { harness?: string; model?: string; shell?: string };
/** Which chat a program is there for. Empty: for the next one, that nobody has begun yet. */
interface Whose { id: string }

export class Chats {
    private a: Agora;
    private all = new Map<string, KeptChat>();
    private told = new Map<string, string>();
    /** What's being written right now, by conversation. */
    readonly saying = new Map<string, Saying>();
    private ahead: { whose: Whose; s: Session; harness: string; model: string; permissions: Permissions; at: number } | null = null;

    constructor(a: Agora) {
        this.a = a;
        for (const c of a.home.chats()) this.all.set(c.id, c);
    }
    /** Those who were in the middle of an answer when Agorable was closed go on with it. */
    start(before: Record<string, Up>): void {
        for (const c of this.all.values()) {
            const cut = before[chatKey(c.id)]?.busy;
            if (!c.left?.length && !cut) continue;
            if (this.rise(c.id) && !c.left?.length) this.a.note(chatKey(c.id), "Agorable was closed while you were answering. Go on with that, if it still makes sense.");
        }
    }

    has(id: string): boolean { return this.all.has(id); }
    get(id: string): KeptChat {
        const c = this.all.get(id);
        if (!c) throw new Error(`There's no chat "${id}".`);
        return c;
    }
    private shown(c: KeptChat): Chat & { live: Live } { const { talk: _, left: __, ...chat } = c; return { ...chat, live: this.a.live(chatKey(c.id)) }; }
    list(): (Chat & { live: Live })[] { return [...this.all.values()].map((c) => this.shown(c)); }
    keys(): string[] { return [...this.all.keys()].map(chatKey); }
    /** The conversations that are still in the list. */
    recent(): string[] { return [...this.all.values()].filter((c) => isRecent(c)).map((c) => chatKey(c.id)); }

    changed(id: string): void {
        const c = this.all.get(id);
        if (!c) return;
        const talk = this.a.awake.get(chatKey(id))?.talk;
        // (which session it is only counts once something was said there: there's nothing to go back to before)
        if (talk && talk !== c.talk && this.said(id)) return this.keep({ ...c, talk });
        const chat = this.shown(c), now = JSON.stringify(chat);
        if (this.told.get(id) === now) return;
        this.told.set(id, now);
        this.a.tell({ type: "chat", chat });
    }
    private keep(c: KeptChat): void { this.all.set(c.id, c); this.a.home.saveChat(c); this.changed(c.id); }
    private said(id: string): boolean { return this.a.log(chatKey(id)).lines.some((l) => l.from === "it"); }
    private add(id: string, line: Omit<Line, "at">): Line {
        const l = this.a.add(chatKey(id), { at: Date.now(), ...line });
        if (l.from !== "app") this.keep({ ...this.get(id), at: l.at });
        return l;
    }

    // ---------- what's written ----------

    /** What a new one runs on, when nobody says. */
    private usual({ harness, model }: On): { harness: string; model: string } {
        const { harnesses, settings } = this.a, there = harnesses.filter((h) => h.version !== null), h = harness ?? (there.find((x) => x.id === settings.chatsOn) ?? there[0] ?? harnesses[0])!.id;
        return { harness: h, model: model ?? (h === settings.chatsOn || !settings.chatsOn ? settings.chatsModel : "default") };
    }
    /** A new one begins with something to say. */
    begin(text: string, files: string[] = [], on: On = {}): string {
        if (!text.trim() && !files.length) throw new Error("There's nothing to ask in that.");
        const now = Date.now(), d = new Date(now), two = (n: number): string => String(n).padStart(2, "0"), title = titleOf(text, files);
        const id = slug(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${title}`, (x) => this.all.has(x) || fs.existsSync(this.a.home.chatOf(x)));
        this.keep({ id, title, named: false, ...this.usual(on), shell: SHELLS.includes(on.shell ?? "") ? on.shell! : freshShell([...this.all.values()]), began: now, at: now, pinned: false, talk: null });
        this.write(id, text, files);
        return id;
    }
    write(id: string, text: string, files: string[] = []): void {
        if (!text.trim() && !files.length) return;
        const { text: words, id: mine } = this.add(id, { from: "you", text: text.trim(), id: randomUUID(), ...(files.length ? { files } : {}) }), whole = withFiles(words, files);
        this.rise(id, mine)?.deliver({ id: mine!, text: whole, how: "type", proof: whole, direct: true });
    }

    /** offer: null, for a no. */
    change(id: string, patch: Partial<Pick<Chat, "title" | "pinned" | "harness" | "model" | "offer">>): void {
        const before = this.get(id), c = { ...before, ...patch, title: patch.title?.trim() || before.title };
        if (patch.title?.trim()) c.named = true;
        if (patch.harness !== undefined && patch.harness !== before.harness) { c.talk = null; c.model = patch.model ?? "default"; }
        this.keep(c);
        // (another model counts from what's written next. What it's answering now, it ends first)
        const s = this.a.awake.get(chatKey(id));
        if (s && (c.harness !== before.harness || c.model !== before.model)) { if (s.working) s.sleepy = true; else s.stop(true); }
    }
    /** Whether it can still say that it could go on as an assistant. */
    mayOffer(id: string): boolean { return this.a.settings.offers && this.all.get(id)?.offer === undefined; }
    /** It says so. (Not to somebody who has just asked their first question) */
    offers(id: string, offer: Offered): void {
        const c = this.get(id);
        if (!this.a.settings.offers) throw new Error("The user doesn't want chats to say that. Go on without it.");
        if (c.offer !== undefined) throw new Error("That was said already, and it can only be said once. Don't bring it up again.");
        if (this.a.log(chatKey(id)).lines.filter((l) => l.from === "you").length < 2) throw new Error("It's too early for that: the user has only asked one thing. Go on without it.");
        this.keep({ ...c, offer });
    }
    /** Somebody hatched from there. */
    hatched(id: string, who: string, name: string): void {
        this.add(id, { from: "app", text: `${name} hatched from this chat`, hatched: who });
        this.keep({ ...this.get(id), offer: null });
    }
    /** What it would be as an assistant, as it's read back by a program that can do nothing else. */
    async draft(id: string): Promise<Draft> {
        const c = this.get(id), log = this.a.log(chatKey(id)), said = transcript(log.page(log.size, 2000, true).lines), { harness, model } = this.a.harnesses.find((h) => h.id === c.harness && h.version !== null) ? c : this.usual({});
        if (!said) throw new Error("Nothing was said in there yet.");
        const d = understood(await this.a.think(reading(said), { harness, model, cwd: this.a.home.scratch }));
        if (!d) throw new Error("What it made of it can't be read.");
        return d;
    }
    /** What was said in it goes where it can still be found. */
    async drop(id: string): Promise<void> {
        const where = chatKey(this.get(id).id);
        this.a.awake.get(where)?.stop();
        for (let left = 80; left && this.a.awake.has(where); left--) await new Promise((r) => setTimeout(r, 50));
        await this.a.discard(this.a.home.chatOf(id));
        this.all.delete(id);
        this.told.delete(id);
        this.saying.delete(where);
        this.a.forget(where);
        this.a.tell({ type: "chat-gone", id });
    }

    // ---------- the program behind it ----------

    /** Somebody's about to ask something: what will answer is started now, so that it's there when they have. */
    ready(on: On = {}): void {
        const o = this.usual(on), { permissions } = this.a.settings;
        if (this.ahead && this.ahead.harness === o.harness && this.ahead.model === o.model && this.ahead.permissions === permissions) { this.ahead.at = Date.now(); this.saidAhead = ""; return this.aheadIs(); }
        this.ahead?.s.stop();
        const whose = { id: "" };
        // (if it can't be, that's said when something is really asked)
        try { this.ahead = { whose, s: this.run(whose, { ...o, talk: null }, []), ...o, permissions, at: Date.now() }; } catch { this.ahead = null; }
        this.aheadIs();
    }
    /** Somebody may have to sign in first, and it's better to know that before anything is asked. */
    private aheadIs(why?: string): void {
        const x = this.ahead, now = JSON.stringify([x?.harness, x?.s.live]);
        if (now === this.saidAhead && !why) return;
        this.saidAhead = now;
        this.a.tell({ type: "ahead", harness: x?.harness ?? "", live: x?.s.live ?? null, ...(why ? { why } : {}) });
    }
    private saidAhead = "[null,null]";

    /** Starts it, if it isn't there. mine: what the user has just written, which isn't part of what was said before. */
    private rise(id: string, mine?: string): Session | null {
        const c = this.get(id), where = chatKey(id), was = this.a.awake.get(where), x = this.ahead;
        if (was) return was;
        const before = c.talk ? [] : this.a.log(where).lines.filter((l) => l.id !== mine && !c.left?.some((o) => o.id === l.id));
        let s: Session;
        if (x && !c.talk && !before.length && x.harness === c.harness && x.model === c.model && x.permissions === this.a.settings.permissions && this.a.awake.get(AHEAD) === x.s) {
            this.ahead = null;
            this.aheadIs();
            x.whose.id = id;
            s = x.s;
            s.who.id = where;
            this.a.awake.delete(AHEAD);
            this.a.awake.set(where, s);
        } else try { s = this.run({ id }, c, before); } catch (err) { this.a.add(where, { at: Date.now(), from: "app", text: err instanceof Error ? err.message : String(err) }); this.changed(id); return null; }
        if (c.left) { const { left, ...rest } = c; this.keep(rest); for (const l of left) s.deliver({ id: l.id, text: l.text, how: "type", proof: l.text, direct: true }); }
        this.changed(id);
        return s;
    }
    private run(whose: Whose, { harness, model, talk }: Pick<KeptChat, "harness" | "model" | "talk">, before: Line[]): Session {
        const { a } = this, { home } = a, run = path.join(home.run, `chat.${whose.id || randomUUID().slice(0, 8)}`), where = (): string => chatKey(whose.id);
        fs.mkdirSync(home.scratch, { recursive: true });
        const s: Session = a.begin(where(), {
            called: "This chat", folder: null, config: null, harness, permissions: a.settings.permissions,
            start: { name: null, model, chat: true, own: home.scratch, options: [], env: {}, ownMemory: false, run, resume: talk, instructions: chatting(before, path.join(a.extensions.dir, "GUIDE.md"), this.mayOffer(whose.id)) },
        }, {
            changed: () => (whose.id ? this.changed(whose.id) : this.aheadIs()),
            data: (d, whole) => a.shows(where(), d, whole),
            writing: (w) => { this.saying.set(where(), { ...w }); a.tell({ type: "saying", where: where(), saying: { ...w } }); },
            wrote: ({ id, text, did, at }, more) => { this.saying.delete(where()); if (this.has(whose.id)) this.add(whose.id, { from: "it", id, text, ...(did.length ? { did } : {}), ...(more ? { onTheWay: true } : {}), ...((a.log(where()).lines.at(-1)?.at ?? 0) > at ? { began: at } : {}) }); },
            titled: (title) => { const c = this.all.get(whose.id); if (c && !c.named && c.title !== title) this.keep({ ...c, title }); },
            done: () => {},
            got: () => {},
            stopped: () => { this.add(whose.id, { from: "app", text: "You stopped it there" }); },
            refused: (what) => a.note(where(), refused(what)),
            failed: (why, starts) => { if (!whose.id) return this.aheadIs(why); this.add(whose.id, { from: "app", text: why, ...(starts ? { starts } : {}) }); },
            blocked: (what, detail, why) => { this.add(whose.id, { from: "app", text: why, asked: { what, detail, answer: "blocked" } }); },
            over: (why, left, again, back) => {
                const ahead = this.ahead?.s === s;
                if (ahead) this.ahead = null;
                if (a.awake.get(where()) !== s) return;
                a.awake.delete(where());
                fs.rmSync(run, { recursive: true, force: true });
                if (ahead) { if (back && !a.closing) this.ready({ harness, model }); else this.aheadIs(why ?? undefined); return; }
                const c = this.all.get(whose.id), late = left.filter((l) => l.direct).map(({ id, text }) => ({ id, text }));
                if (!c) return;
                // (its session can't be found any more: it's told what was said, and goes on from there. Anything else that it
                // hadn't read is given to it the next time)
                const lost = !!talk && !s.listened && !!why && !a.closing;
                this.keep({ ...c, ...(lost ? { talk: null } : {}), ...(late.length ? { left: late } : {}) });
                if (lost || ((back || again && late.length) && !a.closing)) { this.rise(whose.id); return; }
                if (why && !a.closing) this.add(whose.id, { from: "app", text: why });
                this.changed(whose.id);
            },
        });
        return s;
    }

    /** Ends the programs that nobody has needed for a while. */
    tidy(now: number): void {
        // (unless somebody is signing in there)
        if (this.ahead && now - this.ahead.at > UNUSED && !this.a.isShown(AHEAD)) this.ahead.s.stop();
        const idle = [...this.all.values()].flatMap((c) => { const where = chatKey(c.id), s = this.a.awake.get(where); return s?.listened && s.live.status === "idle" && !s.live.waiting.length && !this.a.isShown(where) ? [{ c, s }] : []; }).sort((x, y) => y.c.at - x.c.at);
        idle.forEach(({ c, s }, i) => { if (i >= IDLE || now - c.at > QUIET) s.stop(); });
    }
}
