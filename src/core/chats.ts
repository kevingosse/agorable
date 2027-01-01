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
import { AHEAD, chatKey, isRecent, lentOf } from "../shared/types.ts";
import type { Runs } from "../shared/runs.ts";
import type { Chat, Draft, Line, Live, Offered, Saying } from "../shared/types.ts";
import type { Agora, Stayed } from "./agora.ts";
import { slug } from "./files.ts";
import { reading, transcript, understood } from "./hatching.ts";
import type { On as Told } from "./harness.ts";
import { goingOn } from "./handover.ts";
import type { KeptChat, Up } from "./home.ts";
import { plain } from "./running.ts";
import { isGone, ONCE_MORE } from "./session.ts";
import type { Session } from "./session.ts";
import { chatting, cutShort, refused, withFiles } from "./words.ts";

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

type On = Partial<Runs> & { shell?: string };
/** Which chat a program is there for. Empty: for the next one, that nobody has begun yet. */
interface Whose { id: string }

export class Chats {
    private a: Agora;
    private all = new Map<string, KeptChat>();
    private told = new Map<string, string>();
    /** What's being written right now, by conversation. */
    readonly saying = new Map<string, Saying>();
    private ahead: { whose: Whose; s: Session; on: Runs; at: number } | null = null;

    constructor(a: Agora) {
        this.a = a;
        for (const c of a.home.chats()) this.all.set(c.id, c);
    }
    /** Those who were in the middle of an answer when Agorable was closed go on with it. So do those who had left something going in
     *  the background: that has ended, or it's something for later that only comes back with them. */
    start(before: Record<string, Up>): void {
        for (const c of [...this.all.values()]) {
            const where = chatKey(c.id), up = before[where];
            if (c.left) { const { left, ...rest } = c; this.a.waits.add(where, left.map((l) => ({ ...l, proof: l.text, at: c.at, direct: true }))); this.keep(rest); }
            const waits = this.a.waits.of(where).length;
            // (one that has gone on by itself has noticed nothing)
            if (this.a.awake.has(where) || !waits && !up?.busy && !up?.behind) continue;
            const cut = !waits && up && cutShort("Agorable was restarted", up);
            if (this.rise(c.id) && cut) this.a.note(where, cut);
        }
    }

    has(id: string): boolean { return this.all.has(id); }
    get(id: string): KeptChat {
        const c = this.all.get(id);
        if (!c) throw new Error(`There's no chat "${id}".`);
        return c;
    }
    private shown(c: KeptChat): Chat & { live: Live } { const { talk: _, from: __, left: ___, ...chat } = c; return { ...chat, live: this.a.live(chatKey(c.id)) }; }
    list(): (Chat & { live: Live })[] { return [...this.all.values()].map((c) => this.shown(c)); }
    keys(): string[] { return [...this.all.keys()].map(chatKey); }
    /** The conversations that are still in the list. */
    recent(): string[] { return [...this.all.values()].filter((c) => isRecent(c)).map((c) => chatKey(c.id)); }

    changed(id: string): void {
        const c = this.all.get(id);
        if (!c) return;
        const s = this.a.awake.get(chatKey(id));
        // (which session it is only counts once something was said there: there's nothing to go back to before. And one on another program is
        // about to end)
        if (s?.talk && s.on === c.harness && (s.talk !== c.talk || c.from && !s.up.from) && this.said(id)) { const { from: _, ...rest } = c, { from } = s.up; return this.keep({ ...rest, talk: s.talk, ...(from ? { from } : {}) }); }
        const chat = this.shown(c), now = JSON.stringify(chat);
        if (this.told.get(id) === now) return;
        this.told.set(id, now);
        this.a.tell({ type: "chat", chat });
    }
    private keep(c: KeptChat): void { this.all.set(c.id, c); this.a.home.saveChat(c); this.changed(c.id); }
    /** Where it is, also when its program isn't there. */
    up(id: string): Up { const { harness, talk, from } = this.get(id); return { on: harness, talk, cwd: this.a.home.scratch, ...(from ? { from } : {}), busy: false }; }
    private said(id: string): boolean { return this.a.log(chatKey(id)).lines.some((l) => l.from === "it"); }
    private add(id: string, line: Omit<Line, "at">): Line {
        const l = this.a.add(chatKey(id), { at: Date.now(), ...line });
        if (l.from !== "app") this.keep({ ...this.get(id), at: l.at });
        return l;
    }

    // ---------- what's written ----------

    /** What a new one runs on, when nobody says. The user is shown which model that is and how hard it thinks, so it's really started
     *  with those, and it stays with them. */
    private usual({ harness, model, effort, permissions = null }: On): Runs {
        const usually = this.a.usually, h = harness ?? this.a.usual, theirs = h === usually?.harness ? usually : null;
        const on = { harness: h, model: model ?? theirs?.model ?? "default", effort: effort ?? (model === undefined ? theirs?.effort : null) ?? null, permissions }, is = this.a.comesTo(on);
        return { ...on, model: this.a.startsAs(on), effort: is.effort };
    }
    /** What was chosen for it. */
    choice(where: string): Runs | null { return where === AHEAD ? this.ahead?.on ?? null : this.all.get(where.slice(5)) ?? null; }
    /** A new one begins with something to say. */
    begin(text: string, files: string[] = [], on: On = {}, pasted: string[] = []): string {
        if (!text.trim() && !files.length) throw new Error("There's nothing to ask in that.");
        const now = Date.now(), d = new Date(now), two = (n: number): string => String(n).padStart(2, "0"), title = titleOf(text, files);
        const id = slug(`${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${title}`, (x) => this.all.has(x) || fs.existsSync(this.a.home.chatOf(x)));
        this.keep({ id, title, named: false, ...this.usual(on), shell: SHELLS.includes(on.shell ?? "") ? on.shell! : freshShell([...this.all.values()]), began: now, at: now, pinned: false, talk: null });
        this.write(id, text, files, pasted);
        return id;
    }
    write(id: string, text: string, files: string[] = [], pasted: string[] = []): void {
        const words = plain(text).trim();
        if (!words && !files.length) return;
        const line = this.add(id, { from: "you", text: words, id: randomUUID(), ...(files.length ? { files } : {}) });
        this.a.gives(chatKey(id), { id: line.id!, text: withFiles(line.text, files), direct: true, pasted });
        this.rise(id);
    }

    /** offer: null, for a no. */
    change(id: string, patch: Partial<Pick<Chat, "title" | "pinned" | "harness" | "model" | "effort" | "permissions" | "offer">>): void {
        const before = this.get(id), s = this.a.awake.get(chatKey(id)), up = s?.up ?? this.up(id);
        let c: KeptChat = { ...before, ...patch, title: patch.title?.trim() || before.title };
        if (patch.title?.trim()) c.named = true;
        if (patch.harness !== undefined && patch.harness !== before.harness) c = this.goesOn({ ...c, model: patch.model ?? "default", effort: patch.effort ?? null }, up);
        else if (patch.model !== undefined && patch.effort === undefined) c.effort = this.a.keeps(c);
        this.keep(c);
        if (!s && c.harness !== before.harness) this.hasMoved(id);
        // (what it's answering now, it ends first)
        this.a.fits(chatKey(id), patch);
    }
    /** What it goes on with, once it's on another program. */
    private goesOn(c: KeptChat, was: Up): KeptChat { const { from: _, ...rest } = c, { talk, from } = goingOn(was, c.harness); return { ...rest, talk, ...(from ? { from } : {}) }; }
    private hasMoved(id: string): void { const c = this.get(id); if (c.talk || c.from) this.add(id, { from: "app", text: `Goes on with ${this.a.modelOf(c)}` }); }
    /** Its program says what it runs on: the user has chosen that in its terminal, or nobody could say so before. */
    private takes(id: string, s: Session, { model, effort, chosen }: Told): void {
        const c = this.all.get(id);
        if (!c || !model || lentOf(c.model) || !chosen && c.model !== "default") return;
        const now = { model: this.a.startsAs({ ...c, model }), effort: chosen ? effort ?? null : c.effort };
        s.chosen = { ...s.chosen, ...now };
        this.keep({ ...c, ...now });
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
        const c = this.get(id), log = this.a.log(chatKey(id)), said = transcript(log.page(log.size, 2000, true).lines), { harness, model, effort } = this.a.harnesses.find((h) => h.id === c.harness && h.version !== null && (h.used || lentOf(c.model))) ? c : this.usual({});
        if (!said) throw new Error("Nothing was said in there yet.");
        const d = understood(await this.a.think(reading(said), { harness, model, effort, cwd: this.a.home.scratch }));
        if (!d) throw new Error("Its answer can't be used.");
        return d;
    }
    /** What was said in it goes where it can still be found. */
    async drop(id: string): Promise<void> {
        const where = chatKey(this.get(id).id);
        this.a.waits.over(where);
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
        const o = this.usual(on);
        if (this.ahead && this.isOn(this.ahead.on, o) && this.ahead.s.chosen.permissions === this.a.asks(o)) { this.ahead.at = Date.now(); this.saidAhead = ""; return this.aheadIs(); }
        this.ahead?.s.stop();
        const whose = { id: "" };
        // (if it can't be, that's said when something is really asked)
        try { this.ahead = { whose, s: this.run(whose, { ...o, talk: null }), on: o, at: Date.now() }; } catch { this.ahead = null; }
        this.aheadIs();
    }
    /** (what a program is set up for may only be known once one of them was started without a word about it) */
    private isOn(a: Runs, b: Runs): boolean { const [x, y] = [a, b].map((r) => this.a.comesTo(r)); return a.harness === b.harness && (a.model === b.model || !!x!.model && x!.model.id === y!.model?.id) && (a.effort === b.effort || x!.effort === y!.effort) && a.permissions === b.permissions; }
    /** Somebody may have to sign in first, and it's better to know that before anything is asked. */
    private aheadIs(why?: string): void {
        const x = this.ahead, live = x ? this.a.live(AHEAD) : null, now = JSON.stringify([x?.on.harness, live]);
        if (now === this.saidAhead && !why) return;
        this.saidAhead = now;
        this.a.tell({ type: "ahead", harness: x?.on.harness ?? "", live, ...(why ? { why } : {}) });
    }
    private saidAhead = "[null,null]";
    /** Those programs have their settings somewhere else from now on. (A chat that's there goes on, and is told what was said when it starts
     *  the next time) */
    moved(programs: string[]): void { if (this.ahead && programs.includes(this.ahead.s.on)) this.ahead.s.renew(); }

    /** Starts it, if it isn't there, and gives it what hasn't been read yet: that isn't part of what was said before. tries: how many
     *  times it couldn't go on where it was. anew: it can't. Then it's told what was said, as it is on another program, and goes on from
     *  there. */
    private rise(id: string, { tries = 0, anew = false } = {}): Session | null {
        const is = this.get(id), where = chatKey(id), was = this.a.awake.get(where), x = this.ahead;
        if (was) return was;
        const waits = this.a.waits.of(where), said = this.a.log(where).lines.some((l) => (l.from === "you" || l.from === "it") && !waits.some((w) => w.id === l.id));
        const c: KeptChat = { ...is, ...(anew ? { talk: null } : {}), ...((anew || !is.talk) && !is.from && said ? { from: { harness: is.harness, talk: null, cwd: this.a.home.scratch, at: Date.now() } } : {}) };
        // (one that gives its own names would make one out of what it's told)
        if (c.from && !is.named) this.keep({ ...is, named: c.named = true });
        let s: Session;
        if (x && !c.talk && !c.from && this.isOn(x.on, c) && x.s.chosen.permissions === this.a.asks(c) && this.a.awake.get(AHEAD) === x.s) {
            this.ahead = null;
            this.aheadIs();
            x.whose.id = id;
            s = x.s;
            s.who.id = where;
            this.a.awake.delete(AHEAD);
            this.a.awake.set(where, s);
            s.chosen = { ...s.chosen, model: c.model, effort: c.effort };
            this.takes(id, s, s.told);
        } else try { s = this.run({ id }, c, tries); } catch (err) { this.a.add(where, { at: Date.now(), from: "app", text: err instanceof Error ? err.message : String(err) }); this.changed(id); return null; }
        this.a.hands(where, s);
        this.changed(id);
        return s;
    }
    /** Its program has gone on while there was no Agorable. */
    stays(id: string, still: Stayed): Session | null {
        const where = chatKey(id);
        try {
            const s = this.run({ id }, { ...this.get(id), harness: still.harness, talk: still.up.talk }, 0, still);
            if (s.saying) this.saying.set(where, { ...s.saying });
            this.a.hands(where, s);
            return s;
        } catch (err) { this.a.add(where, { at: Date.now(), from: "app", text: err instanceof Error ? err.message : String(err) }); return null; } finally { this.changed(id); }
    }
    private run(whose: Whose, { harness, model, effort, permissions, talk, from }: Runs & Pick<KeptChat, "talk" | "from">, tries = 0, still: Stayed | null = null): Session {
        const { a } = this, { home } = a, run = still?.run ?? path.join(home.run, `chat.${whose.id || randomUUID().slice(0, 8)}`), where = (): string => chatKey(whose.id);
        fs.mkdirSync(home.scratch, { recursive: true });
        const s: Session = a.begin(where(), still, {
            called: "This chat", folder: null, harness, permissions: permissions ?? a.settings.permissions,
            start: { name: from ? this.get(whose.id).title : null, model, effort, chat: true, own: home.scratch, options: [], env: {}, ownMemory: false, run, resume: talk, from: from ?? null, instructions: chatting(path.join(a.extensions.dir, "GUIDE.md"), this.mayOffer(whose.id)) },
        }, {
            changed: () => { if (!whose.id) return this.aheadIs(); a.noteUp(); this.changed(whose.id); },
            data: (d, whole) => a.shows(where(), d, whole),
            writing: (w) => { this.saying.set(where(), { ...w }); a.tell({ type: "saying", where: where(), saying: { ...w } }); },
            wrote: ({ id, text, did, at }, more) => { this.saying.delete(where()); if (this.has(whose.id)) this.add(whose.id, { from: "it", id, text, ...(did.length ? { did } : {}), ...(more ? { onTheWay: true } : {}), ...(more || (a.log(where()).lines.at(-1)?.at ?? 0) > at ? { began: at } : {}) }); },
            titled: (title) => { const c = this.all.get(whose.id); if (c && !c.named && c.title !== title) this.keep({ ...c, title }); },
            runs: (on) => { if (whose.id) this.takes(whose.id, s, on); },
            done: () => {},
            got: (ids) => a.hasRead(where(), ids),
            missed: (letters) => a.hasMissed(where(), letters),
            stopped: () => { this.add(whose.id, { from: "app", text: "Stopped" }); },
            refused: (what) => a.note(where(), refused(what)),
            failed: (why, starts) => { if (!whose.id) return this.aheadIs(why); this.add(whose.id, { from: "app", text: why, ...(starts ? { starts } : {}) }); },
            blocked: (what, detail, why) => { this.add(whose.id, { from: "app", text: why, asked: { what, detail, answer: "blocked" } }); },
            over: (why, _left, _again, back) => {
                const ahead = this.ahead?.s === s;
                if (ahead) this.ahead = null;
                if (a.awake.get(where()) !== s) return;
                a.awake.delete(where());
                fs.rmSync(run, { recursive: true, force: true });
                if (ahead) { if (back && !a.closing) this.ready({ harness, model, effort, permissions }); else this.aheadIs(why ?? undefined); return; }
                const { id } = whose;
                if (!this.has(id)) return;
                if (a.closing) return this.changed(id);
                // (its session may be gone. But its program may also be in the middle of an update, so it's tried a few times before
                // it's told what was said and goes on from there. Unless it's to be another program now)
                const moved = s.on !== this.get(id).harness;
                if (why && talk && !s.listened && !moved) {
                    const later = isGone(why) ? undefined : ONCE_MORE[tries];
                    if (later === undefined) this.rise(id, { anew: true }); else setTimeout(() => { if (!a.closing && this.has(id)) this.rise(id, { tries: tries + 1 }); }, later).unref();
                    return this.changed(id);
                }
                if (why && !moved) this.add(id, { from: "app", text: why });
                // (what it was at when it ended is only known now)
                if (moved) { this.keep(this.goesOn(this.get(id), s.up)); this.hasMoved(id); }
                a.noteUp();
                this.changed(id);
                // (nobody puts a chat to sleep: when its program was ended just as the user wrote, there's another one for that)
                if ((!why || moved) && (back || a.waits.of(where()).length)) this.rise(id);
            },
        });
        return s;
    }

    /** Ends the programs that nobody has needed for a while. (What one has left going in the background would end with it) */
    tidy(now: number): void {
        // (unless somebody is signing in there)
        if (this.ahead && now - this.ahead.at > UNUSED && !this.a.isShown(AHEAD)) this.ahead.s.stop();
        const idle = [...this.all.values()].flatMap((c) => { const where = chatKey(c.id), s = this.a.awake.get(where); return s?.listened && s.live.status === "idle" && !s.live.waiting.length && !s.live.behind.length && !this.a.isShown(where) ? [{ c, s }] : []; }).sort((x, y) => y.c.at - x.c.at);
        idle.forEach(({ c, s }, i) => { if (i >= IDLE || now - c.at > QUIET) s.stop(); });
    }
}
