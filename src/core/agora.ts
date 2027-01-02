// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who's there, what they say to each other, and who's awake. The window only shows this and asks for changes: it runs
// without one.

import { randomBytes, randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { BODIES, freshBody } from "../shared/looks.ts";
import type { Bodies } from "../shared/looks.ts";
import { moodOf, MOODS } from "../shared/moods.ts";
import { bare, called, isMeant, list } from "../shared/names.ts";
import { apart, fits, gaps, isAddress, nameOf, settled, split } from "../shared/mcp.ts";
import { kept, reads } from "../shared/scene.ts";
import type { Drawing } from "../shared/scene.ts";
import { isTime, lastDue } from "../shared/times.ts";
import { addNotes, filesIn, follow, INDEX, Memory, noteIn, notesIn, pointTo, sweep } from "./memory.ts";
import type { Sums } from "./memory.ts";
import { partOf } from "../shared/parts.ts";
import { checks, comesTo, exactly, isLocal, LOCAL, LOCALS, modelIn, usualOf, worksFor } from "../shared/runs.ts";
import type { Runs, Used } from "../shared/runs.ts";
import { AGORA, AHEAD, BETWEEN, chapterKey, chatKey, inAgora, isNews, isSaid, lentOf, roomKey, whoseIs } from "../shared/types.ts";
import { query } from "../shared/find.ts";
import type { Answer, Assistant, Brought, Chapter, Draft, Found, Handover, HarnessInfo, Hit, Leaf, LeafText, Line, Listed, Live, McpFound, McpInfo, McpServer, McpThere, News, Notes, Out, Part, Permissions, Point, RoomInfo, Settings, Shown, Snapshot, Source, SourceInfo, Time } from "../shared/types.ts";
import { ASKED, Chapters, FOUND, NAMED } from "./chapters.ts";
import { Chats } from "./chats.ts";
import { Configs } from "./configs.ts";
import { Deeds } from "./deeds.ts";
import type { Deed, System } from "./deeds.ts";
import { DRAWS_WITH, sketched, sketching } from "./drawing.ts";
import { Extensions } from "./extensions.ts";
import { noteAll, read, slug, write } from "./files.ts";
import { find, suits } from "./find.ts";
import type { Known, Place } from "./find.ts";
import { fromLog, goingOn, handed, perToken, retold } from "./handover.ts";
import type { From } from "./handover.ts";
import type { Harness, Past, Start, Task } from "./harness.ts";
import { firstNotes } from "./hatching.ts";
import { Home, ITS_OWN, NOTHING } from "./home.ts";
import type { Mail, Up } from "./home.ts";
import { Installed } from "./installed.ts";
import { List } from "./listed.ts";
import { Log } from "./log.ts";
import { Models } from "./models.ts";
import { ownFolders } from "./older.ts";
import { Programs } from "./programs.ts";
import { endAll, piped, plain, setupIn, whenOver, within } from "./running.ts";
import { Server } from "./server.ts";
import type { Caller, Result, Tool } from "./server.ts";
import { givenIn, idOf, served, Servers, thereIn } from "./servers.ts";
import { isGone, ONCE_MORE, pace, Session } from "./session.ts";
import type { Again, Doors, Kept, Letter } from "./session.ts";
import { SigningIn } from "./signing.ts";
import { isOverheard, forNow, Shut, Sources } from "./sources.ts";
import type { Keys } from "./sources.ts";
import type { Hello, Terminals } from "./terminals.ts";
import { places, renames, serversIn, whose } from "./theirs.ts";
import { CHAT_TOOLS, OFFER, TOOLS } from "./tools.ts";
import { Waiting } from "./waiting.ts";
import type { Waits } from "./waiting.ts";
import { AWAY, cameBack, cutShort, frame, frameRoom, instructions, newCode, notice, onTime, refused, REST, toDo, waited, what, withFiles, written } from "./words.ts";

/** What somebody else has written to it, as it's shown in its own conversation. */
const letter = ({ at, name, text, files }: Mail): Line => ({ at, from: "app", letter: name, text, ...(files?.length ? { files } : {}) });
const ASLEEP: Session["live"] = { status: "asleep", line: "Asleep", did: [], ask: null, waiting: [], stuck: false, behind: [], since: null, context: null, needs: null, terminal: false };
const SHOWN = 200, SAID = 80, PAGE = 20, MISSED = 10, LATE = 5 * 60_000;
/** How long one may take to write down what matters when the user is waiting for it somewhere else. */
const PUTS = 3 * 60_000;
/** After how long one whose program has ended counts as fallen. */
const FALLEN = 10_000;

/** What's kept of somebody whose program goes on when Agorable is gone (see host/keeper.ts). as: how it's written, for when that changes: then
 *  they start again instead, and go on where they were. lent: its model, when that isn't on its program's own plan. */
export interface Stayed { as: number; where: string; harness: string; lent: string | null; run: string; up: Up; is: Kept }
const STAYED = 1;
/** What's kept for Agorable itself, and what a question about a drawing is called there: no tool shows one. */
const OWN = "agorable", DRAWN = "drawn";
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Nobody has to be there for that. */
const late = (ms: number): Promise<void> => new Promise((r) => { setTimeout(r, ms).unref(); });

const no = (text: string): Result => ({ text, failed: true });
const isChat = (where: string): boolean => where.startsWith("chat:");
/** Where what was cleared then is, next to what's said now. */
const besides = (file: string, at: number): string => `${file.replace(/\.jsonl$/, "")}-${at}.jsonl`;
/** What tells a program to have its settings and its sign-in in another folder than the usual one. */
const elsewhere = (h: Pick<HarnessInfo, "config">, folder: string | null): Record<string, string> => (folder && h.config ? { [h.config]: folder } : {});
/** Whether it runs on one of those programs, or on a model from one of those places. (For a model like that, its program only does the
 *  work: whether the user has set that one up makes no difference) */
const isOn = ({ harness, model }: Pick<Runs, "harness" | "model">, programs: string[], from: string[] = programs.filter(isLocal)): boolean => { const lent = lentOf(model)?.source; return lent ? from.includes(lent) : programs.includes(harness); };

/** Whether all of those notes are among the others, word for word. */
const holds = (all: Notes, those: Notes): boolean => those.files.every((f) => all.files.some((x) => x.path === f.path && x.size === f.size) && read(path.join(all.dir, f.path)) === read(path.join(those.dir, f.path)));

/** What's left of a question once it's answered. */
const told = (q: Pick<Deed, "what" | "detail" | "change"> & { kind?: string }): { what: string; detail: string; here?: true } => ({ what: q.what, detail: q.detail || q.change?.after || "", ...(!q.kind || q.kind === "change" ? { here: true as const } : {}) });

export interface Options {
    home: string;
    harnesses: Harness[];
    terminals: Terminals;
    /** Where the files that come with Agorable are. */
    resources: string;
    /** And the "agorable" command that programs find in their terminals, if that's somewhere else. */
    bin?: string;
    /** What every program is started with, besides what Agorable itself was. */
    env?: Record<string, string>;
    /** What only the app can change on this computer. */
    system?: System;
    /** Where the keys of services are locked up. */
    keys?: Keys;
    /** Shows a page in the user's browser. */
    opens?: (url: string) => void;
    /** Takes a picture of an extension, and says where it is. */
    picture?: (o: Picture) => Promise<string>;
    /** Puts a folder where the user can still get it back. */
    discard?: (dir: string) => Promise<void>;
    /** Has the next one take over (see handOver). */
    restart?: (how: Restart) => void;
}
/** by: who has asked for that. away: somebody else starts the next one. seen: the user is waiting to see that one, whatever this one's
 *  window looks like now. */
export interface Restart { by?: string | null; away?: boolean; seen?: boolean }

/** What a picture of an extension shows. 0: as wide, or as high, as it usually is. */
export interface Picture { id: string; place: string; dark: boolean; width: number; height: number; /** For an answer: what draws it, and from what. */ file?: string; data?: unknown }

export class Agora {
    readonly home: Home;
    readonly extensions: Extensions;
    private readonly list: List;
    readonly chats: Chats;
    /** The conversations of each assistant. */
    readonly chapters: Chapters;
    readonly sources: Sources;
    readonly servers: Servers;
    private models: Models;
    private readonly signing: SigningIn;
    private readonly installed: Installed;
    private readonly configs: Configs;
    /** Those whose model isn't on their program's own plan, by the key they have: which one it is, and what's wrong with it. */
    private borrows = new Map<string, { model: string; wrong: string | null; starts?: string | null }>();
    private o: Options;
    private server: Server;
    private programs: Programs;
    private deeds: Deeds;
    private written: Memory;
    private key = randomBytes(24).toString("hex");
    private all = new Map<string, Assistant>();
    private rooms = new Map<string, RoomInfo>();
    private logs = new Map<string, Log>();
    /** The programs that run, by whose they are: an assistant's id, or a chat's key. */
    readonly awake = new Map<string, Session>();
    private found: HarnessInfo[] = [];
    private kept: Settings;
    private seen: Record<string, number>;
    private told = new Map<string, string>();
    private ears = new Set<(n: News) => void>();
    private watched = new Map<string, (d: string, whole: boolean) => void>();

    constructor(o: Options) {
        this.o = o;
        this.home = new Home(o.home);
        ownFolders(this.home, o.harnesses);
        this.configs = new Configs(this.home.root, o.harnesses);
        this.installed = new Installed({
            home: this.home.root, listed: (name) => this.list.one(name), tells: (id, share) => this.tell({ type: "coming", id, share }), news: (id) => this.hasNow(id), changed: (id) => this.isAnother(id),
            busy: (id, dir) => this.runsOnIt(id, dir), around: (id) => { const h = this.o.harnesses.find((x) => x.info.id === id)!; return elsewhere(h.info, this.configs.of(h)); },
        });
        this.written = new Memory(path.join(this.home.root, "looked.json"), (id) => this.home.memoryOf(id));
        this.waits = new Waiting(path.join(this.home.root, "waiting.json"));
        this.kept = this.home.settings();
        this.done = this.home.done();
        for (const a of this.home.assistants()) this.all.set(a.id, a);
        this.chapters = new Chapters((id) => this.home.chaptersOf(id));
        const made = [...this.all.keys()].flatMap((id) => { try { return this.chapters.settle(id).map((c) => ({ id, c })); } catch (err) { console.error(err); return []; } });
        for (const r of this.home.rooms()) this.rooms.set(r.id, { ...r, members: r.members.filter((m) => this.all.has(m)) });
        this.models = new Models({ home: this.home, env: (h) => this.startedWith(h), runner: (id) => (this.found.some((f) => f.id === id && f.used && f.version !== null) ? this.runners.find((h) => h.info.id === id) : undefined), news: (id) => this.hasNow(id) });
        this.chats = new Chats(this);
        this.outside = Object.fromEntries(Object.entries(this.home.out()).filter(([who]) => this.isHere(who)));
        this.seen = this.home.seen() ?? Object.fromEntries([...this.all.keys(), ...[...this.rooms.keys()].map(roomKey)].map((w) => [w, this.log(w).lines.at(-1)?.at ?? 0]));
        for (const { id, c } of made) this.unreadIn(id, c, this.seen[id] ?? 0);
        const keys = o.keys ?? forNow();
        this.sources = new Sources({ added: () => this.kept.sources, used: () => this.kept.providers, room: () => this.kept.room, keys, can: () => this.found.flatMap((f) => { const asks = f.version === null ? undefined : this.o.harnesses.find((h) => h.info.id === f.id)?.asks; return asks ? [{ id: f.id, asks }] : []; }) });
        this.servers = new Servers({
            all: () => this.kept.servers, keys, opens: (url) => this.o.opens?.(url), run: this.home.run, news: () => this.noteServers(),
            learns: (id, is) => { this.set({ servers: this.kept.servers.map((s) => (s.id === id ? { ...s, ...is } : s)) }); },
        });
        this.server = new Server((key) => {
            const from = this.borrows.get(key), asks: Caller["asks"] = from ? (way, body, headers, res) => this.sources.pass(from.model, way, body, headers, res, (why, starts) => { from.wrong = why; from.starts = starts; }) : undefined;
            if (key === this.key) return { tools: [], call: () => no("Programs have the agorable command."), do: (c, args) => this.programs.do(c, args), follow: (args, hear, gone) => this.programs.follow(args, hear, gone) };
            const s = [...this.awake.values()].find((x) => x.key === key);
            return s ? { asks, tools: this.toolsOf(s.who.id), call: (t, args) => this.call(s, t, args), do: (c, args) => this.does(s, c, args), hook: (e, body, gone) => s.hook(e, body, gone), ...this.passes(s) } : asks ? { asks, tools: [], call: () => no("There's nothing here for a task."), do: () => no("There's nothing here for a task.") } : null;
        });
        this.programs = new Programs(this);
        this.deeds = new Deeds(this, o.system ?? null);
        this.extensions = new Extensions(this, this.programs, o.resources);
        this.signing = new SigningIn({
            terminals: o.terminals, at: ({ info }) => { fs.mkdirSync(this.home.scratch, { recursive: true }); return { cwd: this.home.scratch, env: this.startedWith(info) }; },
            shows: (where, data, whole) => this.shows(where, data, whole), news: (id) => this.hasNow(id),
            done: async (id) => { await this.models.ask(id); if (this.found.find((f) => f.id === id)?.signed !== false) this.goOn(id); },
        });
        this.list = new List({ file: path.join(this.home.root, "listed.json"), has: (id) => this.extensions.has(id), work: (id) => path.join(this.extensions.dataOf(id), "coming"), add: (id, dir) => this.extensions.add(id, dir), renew: (id, dir, signal) => this.extensions.renew(id, dir, signal), all: () => this.extensions.runs(), busy: (id, now) => this.tasks.size > 0 || [...this.awake.values()].some((s) => s.on === id && !(fs.existsSync(s.file) && within(s.file, now))), tells: (id, share) => this.tell({ type: "coming", id, share }), drawn: () => this.tell({ type: "marks", marks: this.marks }) });
    }

    /** Where programs find Agorable. (Its own server is another one each time that Agorable starts) */
    private get url(): string { return this.o.terminals.url || this.server.url; }
    /** Everything that assistants and chats can run on: what Agorable knows by itself, and what extensions bring. */
    private get runners(): Harness[] { return [...this.o.harnesses, ...this.extensions.harnesses]; }
    /** Whether it knows that one by itself. */
    isOwn(program: string): boolean { return this.o.harnesses.some((h) => h.info.id === program); }
    /** Whether the user has set that up. (What an extension brings is there because they've added that) */
    private uses(program: string): boolean { return !this.isOwn(program) || this.kept.providers.includes(program); }
    /** Whether it's any good to know if that one is there: they use it, or it could do the work for a model from somewhere else. */
    private matters({ info, asks }: Harness): boolean { return this.uses(info.id) || !!asks && (this.kept.sources.length > 0 || LOCALS.some((id) => this.kept.providers.includes(id))); }
    /** That one isn't there any more: whoever runs on it goes to sleep. */
    without(program: string): Promise<void> {
        const those = [...this.awake].filter(([, s]) => s.on === program);
        this.signing.stop(program);
        for (const [, s] of those) s.stop();
        return this.allOver(those.map(([id]) => id));
    }
    /** The pictures of all that assistants can run on, or could. */
    private get marks(): Record<string, string> { return this.list.marks([...this.o.harnesses.map((h) => h.info.id), ...this.extensions.list().filter((x) => x.runsOn).map((x) => x.id)]); }
    /** What Agorable's own server has for an assistant, or for a chat. */
    private toolsOf(where: string): Tool[] { return [...(!isChat(where) ? TOOLS : this.chats.mayOffer(where.slice(5)) ? [...CHAT_TOOLS, OFFER] : CHAT_TOOLS), ...this.extensions.tools]; }

    async start(): Promise<void> {
        await this.server.listen();
        this.extensions.read();
        this.whatsUsed();
        const [{ all: stayed, by }] = await Promise.all([this.stayed(), this.look(this.runners.filter((h) => this.matters(h))), this.lookAround()]), on: { s: Session; wants: Again[] }[] = [];
        // Those who were awake go on with what they were at. Whoever begins again from its memory does so if it's always there.
        const before = this.home.up();
        this.ready = true;
        // (one that has never worked is in nobody's hands: it may have been out of reach, or Agorable was closed in the middle of it)
        for (const s of this.kept.servers) if (!s.tools) void this.servers.ask(s.id);
        // Some have never stopped.
        for (const [where, was] of stayed) {
            const s = isChat(where) ? this.chats.stays(where.slice(5), was) : this.rise(where, { still: was });
            if (s) on.push({ s, wants: was.is.wants }); else this.o.terminals.note(was.is.key, null);
        }
        await this.o.terminals.drop(() => false);
        for (const [id, { left, ...up }] of Object.entries(before)) if (this.all.has(id) && !this.awake.has(id)) {
            // (the user had gone on to another one of its conversations, and it was only to put this one away)
            if (this.get(id).resumes && (up.chapter ?? this.chapters.now(id)) === this.chapters.now(id)) this.fell.set(id, { ...up, chapter: this.chapters.now(id) });
            if (left) this.waits.add(id, left.map((l) => ({ ...l, proof: l.text, at: Date.now(), direct: true })));
        }
        for (const a of this.all.values()) {
            if (this.awake.has(a.id)) continue;
            const was = this.fell.get(a.id);
            if (was && !was.down && (was.talk || !a.always)) this.rise(a.id, { was }); else if (!was && before[a.id] && this.owes(a.id)) this.back(a.id); else if (a.always) this.rise(a.id, { begin: true });
            if (!this.awake.has(a.id)) this.unheard(a.id, "is asleep");
        }
        this.chats.start(before);
        this.noteUp();
        this.home.saveDoor({ url: this.url, key: this.key });
        this.extensions.start();
        this.clock();
        this.clockwork = setInterval(() => this.clock(), 10_000);
        // (whoever has asked for something meanwhile is answered now)
        this.o.terminals.anew = (moved) => { this.keepOwn(); if (!moved) return; this.home.saveDoor({ url: this.url, key: this.key }); for (const s of this.awake.values()) s.renew(); };
        this.o.terminals.serve(this.server.url);
        for (const { s, wants } of on) for (const w of wants) void this.asksAgain(s, w);
        if (by && this.awake.has(by)) this.note(by, "Agorable has restarted, and everybody is still there.");
        this.pictures();
    }
    /** Until 0.4, whatever was on this computer was there to run on. Of that, what was in use is what's set up now. */
    private whatsUsed(): void {
        if (this.home.knowsProviders) return;
        const all = [...this.all.values(), ...this.chats.list()], { chatsOn, chatsModel } = this.kept, used = new Set([chatsOn, ...all.map((x) => x.harness), ...[chatsModel, ...all.map((x) => x.model)].map((m) => lentOf(m)?.source)]);
        this.set({ providers: [...this.o.harnesses.map((h) => h.info.id), ...LOCALS].filter((id) => used.has(id)) });
    }
    /** Those who have gone on while Agorable wasn't there, by whose they are, as they were left. The others end now. by: who has asked for
     *  that restart. */
    private async stayed(): Promise<{ all: Map<string, Stayed>; by: string | null }> {
        const { terminals } = this.o, all = new Map<string, Stayed>(), read = <T>(s: string | undefined): T | null => { try { return JSON.parse(s ?? "null") as T | null; } catch { return null; } };
        const { notes, open } = await terminals.there.catch((): Pick<Hello, "notes" | "open"> => ({ notes: {}, open: [] })), mine = read<{ key: string; by?: string | null; like?: unknown }>(notes[OWN]);
        if (mine?.key) this.key = mine.key;
        this.like = mine?.like ?? null;
        for (const [id, note] of Object.entries(notes)) if (id !== OWN) {
            const x = read<Stayed>(note), h = this.runners.find((r) => r.info.id === x?.harness);
            if (x?.as === STAYED && x.is?.key === id && h && !!x.is.joined === !!h.again && (this.all.has(x.where) || isChat(x.where) && this.chats.has(x.where.slice(5))) && !all.has(x.where)) all.set(x.where, x); else terminals.note(id, null);
        }
        this.keepOwn();
        const theirs = new Set([...all.values()].flatMap(({ is: { key, joined } }) => (joined ? `${key}:server` : key)));
        if (open.length) await terminals.drop((id) => theirs.has(id));
        return { all, by: mine?.by ?? null };
    }
    /** What the last one looked like, when this one takes over from it. (That's for the app, and only the app knows what it means) */
    like: unknown = null;
    /** by: who has asked for a restart. */
    private keepOwn(by: string | null = null, like: unknown = null): void { this.o.terminals.note(OWN, JSON.stringify({ key: this.key, by, like })); }
    /** That question was still open when Agorable went away. */
    private async asksAgain(s: Session, { tool, args }: Again): Promise<void> {
        const n = s.open, r = tool === DRAWN ? this.showsDrawn(s.who.id, String(args.room), args.drawing as Drawing) : await Promise.resolve(this.call(s, tool, args)).catch((err: Error) => no(err.message));
        if (r && s.open === n) this.note(s.who.id, r.text);
    }
    private looks = 0;
    private lookedFor = new Map<string, number>();
    /** Looks again for the programs that assistants can run on. Those that can say which models they have are asked meanwhile. */
    async look(only = this.runners): Promise<HarnessInfo[]> {
        // (only then does it know whether that one can have its settings somewhere else)
        const finds = async (h: Harness): Promise<Harness["info"] & { version: string | null }> => { const version = await h.find({ file: this.installed.of(h.info.id), env: this.startedWith(h.info) }); return { ...h.info, version }; };
        const n = ++this.looks, all = await Promise.all(only.map(finds)), was = this.found;
        // (two may be looking at once: this one waited for the slowest of them, and the other may have begun later and know better.
        // And some may have come or gone meanwhile)
        const now = all.filter((f) => (this.lookedFor.get(f.id) ?? 0) < n);
        for (const f of now) this.lookedFor.set(f.id, n);
        this.found = this.runners.flatMap(({ info }) => { const it = now.find((f) => f.id === info.id) ?? was.find((f) => f.id === info.id) ?? (this.isOwn(info.id) ? { ...info, version: null } : null); return it ? [{ ...it, ...this.saysOf(info), used: this.uses(info.id) }] : []; });
        if (was.length && JSON.stringify(this.found) !== JSON.stringify(was)) this.tell({ type: "harnesses", harnesses: this.found });
        this.noteSources();
        this.extensions.looksAgain();
        for (const h of only) void this.models.ask(h.info.id);
        return this.found;
    }
    /** What it said about itself, and whether the user signs in there. */
    private saysOf(info: Harness["info"]): Pick<HarnessInfo, "models" | "usual" | "signed" | "brings" | "signing" | "getting" | "own" | "knows"> { return { ...this.models.of(info), signing: this.signing.of(info.id), getting: this.installed.getting(info.id), own: !!this.installed.of(info.id), knows: !!this.runners.find((h) => h.info.id === info.id)?.knows }; }
    /** What a program can run on is known now, or something else than before; or it's about signing in there. */
    private hasNow(id: string): void {
        const h = this.runners.find((x) => x.info.id === id), was = this.found, before = was.find((f) => f.id === id);
        if (this.closing || !h) return;
        this.found = this.found.map((f) => (f.id === id ? { ...f, ...this.saysOf(h.info) } : f));
        if (JSON.stringify(this.found) !== JSON.stringify(was)) this.tell({ type: "harnesses", harnesses: this.found });
        if (this.models.of(h.info).signed && !before?.signed) { this.signing.isIn(id); this.goOn(id); }
        this.allChanged();
    }
    /** Somebody has signed in to that program: whoever couldn't answer without that can now. */
    private goOn(id: string): void { for (const s of this.awake.values()) if (s.on === id) s.comesIn(); }
    /** The user signs in to that program, in its terminal or wherever it opens that. n: which of its ways, when they've said that. */
    signsIn(id: string, n: number | null = null): void {
        const h = this.runners.find((x) => x.info.id === id);
        if (!h?.ways || !this.found.some((f) => f.id === id && f.version !== null)) throw new Error(`One can't sign in to "${id}" from here.`);
        this.signing.start(h, n);
    }
    stopsSigning(id: string): void { this.signing.stop(id); }
    private allChanged(): void { for (const id of [...this.all.keys(), ...this.chats.keys()]) this.changed(id); }
    /** The same for what runs models on this computer. all: also what the user doesn't use. */
    async lookAround(all = false): Promise<SourceInfo[]> { await this.sources.look(all === true); this.noteSources(); return this.sources.every(); }
    private wereSources = "";
    private noteSources(): void {
        const sources = this.sources.every(), now = JSON.stringify(sources), news = now !== this.wereSources;
        this.wereSources = now;
        if (news && this.ready) this.tell({ type: "sources", sources });
    }
    /** What's at an address, before it's added. */
    sourceAt(at: string, key: string, id: string | null = null): Promise<Pick<Source, "at" | "speaks" | "models" | "is">> { return this.sources.at(String(at), String(key ?? "").trim() || null, id); }
    /** Whatever the user adds when there was nothing yet is what new chats run on from then on, whatever comes after it. Where nobody's
     *  signed in, that's as good as nothing, unless they've picked a model there. */
    private async first<T>(adds: () => T | Promise<T>): Promise<T> {
        const { usually: was, kept: { chatsOn, chatsModel } } = this, out = (id: string): boolean => this.found.some((f) => f.id === id && f.signed === false), none = !was || was.model === "default" && chatsModel === "default" && out(was.harness);
        const is = await adds();
        // (something else may have been added in the same moment, or they've picked one themselves)
        if (none && (this.kept.chatsOn !== chatsOn || this.kept.chatsModel !== chatsModel) && !out(this.kept.chatsOn)) return is;
        const now = none ? usualOf(this.found.filter((f) => f.signed !== false), this.sources.all(), { chatsOn: "", chatsModel: "default", chatsEffort: null }) ?? this.usually : was;
        // (what they had may not have been said anywhere: Ollama had no models yet when it was added)
        if (now && (none || !this.kept.chatsOn)) this.set({ chatsOn: now.harness, chatsModel: now.model, chatsEffort: now.effort });
        return is;
    }
    /** What one of those is called that Agorable knows by itself: a program, or what runs models here. Null: there's no such thing. */
    nameOf(id: string): string | null { return this.o.harnesses.find((h) => h.info.id === id)?.info.program ?? (isLocal(id) ? LOCAL[id].name : null); }
    /** One more to run on, of those. If it isn't on this computer, Agorable gets it. It's over once it can be picked, and once it has said
     *  whether somebody's signed in. */
    async addProvider(id: string): Promise<void> {
        if (this.nameOf(id) === null) throw new Error(`There's no "${id}" to run on.`);
        // (that may take minutes, and they may do anything meanwhile)
        await this.getProgram(id);
        await this.first(async () => {
            const { providers } = this.kept;
            if (providers.includes(id)) this.looking = this.looksFor([id]); else this.set({ providers: [...providers, id] });
            await this.looking;
            await this.hasSaid(id);
        });
    }
    /** Has it here, without setting it up: models from somewhere else need a program that does the work. It's over once that can start. */
    async getProgram(id: string): Promise<void> {
        const h = this.o.harnesses.find((x) => x.info.id === id);
        if (!h || !this.installed.can(id) || this.found.some((f) => f.id === id && f.version !== null)) return;
        // (they may have got it themselves a moment ago)
        if ((await this.look([h])).some((f) => f.id === id && f.version !== null)) return;
        await this.installed.get(id);
        await this.looking;
    }
    /** They don't want it any more, or they've seen what went wrong. */
    stopsGetting(id: string): void { this.installed.stop(id); }
    /** Whether Agorable can have that one for itself. */
    canGet(id: string): boolean { return this.installed.can(id); }
    /** Which version that would be, and where it comes from. */
    toGet(id: string): Promise<{ version: string; from: string }> { return this.installed.offers(id); }
    /** Agorable has another one for itself than before, or none any more. */
    private isAnother(id: string): void { if (this.ready) this.looking = this.looksFor([id]); }
    /** Whether somebody runs on that program. dir: on the one in there. */
    private runsOnIt(id: string, dir: string | null = null): boolean { return this.tasks.size > 0 || [...this.awake.values()].some((s) => s.on === id && (!dir || !s.file || within(s.file, dir))); }
    /** Until it has said what it has, and whether somebody's signed in. (One that's slow to say it doesn't hold anybody up) */
    private hasSaid(id: string): Promise<unknown> { return Promise.race([this.models.said(id), new Promise((r) => { setTimeout(r, 6000).unref(); })]); }
    /** Whoever runs on it sleeps until it's back, or until they have something else to run on. */
    dropProvider(id: string): void {
        this.installed.stop(id);
        this.set({ providers: this.kept.providers.filter((x) => x !== id) });
        if (!this.isWorker(id)) this.installed.remove(id);
    }
    /** Those that can do the work for a model from somewhere else, by their names. */
    get workers(): string[] { return this.o.harnesses.filter((h) => h.asks).map((h) => h.info.program); }
    /** Whether models from somewhere else need it for the work. */
    isWorker(id: string): boolean { return worksFor(id, [...this.all.values(), { harness: this.kept.chatsOn, model: this.kept.chatsModel }], this.sources.all()); }
    /** Something else is used now than before. */
    private usesNow(gone: string[], come: string[]): void {
        this.found = this.found.map((f) => ({ ...f, used: this.uses(f.id) }));
        this.tell({ type: "harnesses", harnesses: this.found });
        this.noteSources();
        for (const id of gone) this.signing.stop(id);
        for (const id of [...gone, ...come]) this.configs.drops(id, gone.includes(id) && !this.isWorker(id));
        for (const s of this.awake.values()) if (isOn({ harness: s.on, model: this.borrows.get(s.key)?.model ?? "" }, gone)) s.stop();
        this.looking = this.looksFor(come);
        this.allChanged();
        this.pictures();
    }
    /** (they come with the public list, and one that's used is shown with its own) */
    private pictures(): void { const has = this.marks; if (this.o.harnesses.some(({ info: { id } }) => this.kept.providers.includes(id) && !has[id])) void this.list.list().catch(() => {}); }
    /** Until those are found that were set up just now. */
    private looking: Promise<void> = Promise.resolve();
    /** (and what could do the work for a model from somewhere else, if that wasn't looked for yet) */
    private async looksFor(ids: string[]): Promise<void> {
        const on = this.runners.filter((h) => ids.includes(h.info.id) || this.matters(h) && !this.lookedFor.has(h.info.id));
        await Promise.all([on.length ? this.look(on) : null, LOCALS.some((x) => ids.includes(x)) ? this.lookAround() : null]);
    }

    /** key: another one, or null for the one it has. */
    keepSource({ id, name, at, speaks, models, is }: Omit<Source, "id"> & { id: string | null }, key: string | null = null): Promise<string> {
        const all = this.kept.sources, was = all.find((s) => s.id === id), s: Source = { id: was?.id ?? slug(name, (x) => isLocal(x) || all.some((o) => o.id === x)), name: name.trim() || "Somewhere else", at, speaks, models, ...(is ? { is } : {}) };
        if (key !== null) this.sources.setKey(s, key.trim() || null);
        return this.first(async () => { this.set({ sources: was ? all.map((o) => (o === was ? s : o)) : [...all, s] }); await this.looking; return s.id; });
    }
    dropSource(id: string): void {
        const s = this.kept.sources.find((o) => o.id === id);
        if (!s) return;
        this.sources.setKey(s, null);
        this.set({ sources: this.kept.sources.filter((o) => o !== s) });
    }

    // ---------- servers with tools ----------

    /** Those that somebody has, or that chats have. One that has never worked isn't among them yet: as soon as it does, it is. */
    private serversOf(where: string): McpServer[] { const its = isChat(where) ? null : this.all.get(where)?.servers ?? []; return this.kept.servers.filter((s) => s.tools && (its ? its.includes(s.id) : s.chats)); }
    private inOrder(ids: string[]): string[] { return this.kept.servers.map((s) => s.id).filter((id) => ids.includes(id)); }
    private noteServers(): void {
        if (!this.ready || this.closing) return;
        this.tell({ type: "servers", servers: this.servers.list() });
        for (const where of [...this.awake.keys()]) this.fits(where);
    }
    /** They may be switched on and off one after the other, and whoever has them starts again only once. */
    private soon = new Map<string, NodeJS.Timeout>();
    private serves(id: string): void {
        this.soon.delete(id);
        const s = this.awake.get(id), now = this.serversOf(id);
        // (what's being looked at may be another one in a moment, and that's told then)
        if (!s || this.closing || this.servers.list().some((x) => x.busy && (now.some((y) => y.id === x.id) || s.servers.split(" ").some((y) => y.startsWith(`${x.id}@`))))) return;
        if (s.servers !== this.servedTo(id)) s.renew(true);
    }
    /** What somebody is started with then. (Those of an account aren't Agorable's: it only says that they aren't wanted) */
    private servedTo(where: string): string { return [served(this.serversOf(where)), this.all.get(where)?.connectors === false ? "-connectors" : ""].filter(Boolean).join(" "); }
    /** What one that's awake asks the servers that it has. */
    private passes(s: Session): Pick<Caller, "pass" | "helps"> {
        const its = (id: string): string => { if (!this.serversOf(s.who.id).some((x) => x.id === id)) throw new Error("You don't have that server any more."); return id; };
        return {
            pass: (id, body, headers, res) => { let has = id; try { has = its(id); } catch { has = ""; } return this.servers.pass(has, body, headers, res); },
            helps: (id, what, body) => {
                try { its(id); } catch (err) { return { wrong: err instanceof Error ? err.message : String(err) }; }
                if (what === "ended") return this.servers.ended(id, typeof body.code === "number" ? body.code : null, Array.isArray(body.last) ? body.last.map(String) : []);
                try { return this.servers.starts(id, { cwd: s.up.cwd ?? this.home.scratch, env: this.all.get(s.who.id)?.env ?? {} }); } catch (err) { return { wrong: err instanceof Error ? err.message : String(err) }; }
            },
        };
    }
    /** One more, or another one than it was. typed: what it needs that nobody is to see, by name: only those that are new. mine: an app that
     *  the user has made by hand at a service that wants that. */
    keepServer({ id, name, at, runs, with: more, fresh, chats }: Pick<McpServer, "name" | "at" | "runs" | "with" | "fresh" | "chats"> & { id: string | null }, typed: Record<string, string> = {}, mine: { id: string; secret: string } | null = null): string {
        const all = this.kept.servers, was = all.find((s) => s.id === id) ?? null, said = { at: at.trim(), runs: runs.trim() };
        if (!said.at === !said.runs) throw new Error("A server has an address, or a command that starts it.");
        if (said.at && !isAddress(said.at)) throw new Error("That isn't an address. It looks like https://mcp.linear.app/mcp.");
        // (one that they've typed right into it is locked up like the others. What they've said isn't one stays as it is, and what had its place in
        // there goes nowhere else)
        const old = was ? gaps(was).filter((k) => !gaps(said).includes(k)) : [], its = Object.fromEntries(Object.entries(more).filter(([k]) => !old.includes(k)));
        const out = was?.at === said.at && was.runs === said.runs ? { ...said, with: {} } : apart({ name: "", ...said, with: Object.fromEntries(Object.entries(its).map(([k, v]) => [k, v ?? ""])) }), found = Object.entries(out.with).filter(([k]) => !(k in its));
        const given = { ...typed, ...Object.fromEntries(found.filter(([, v]) => v)) }, is = settled({ at: out.at, runs: out.runs, with: { ...its, ...Object.fromEntries(found.map(([k]) => [k, null])) } });
        const with_ = Object.fromEntries(Object.entries(is.with).map(([k, v]) => { const fit = fits(k, v ?? "", !!is.at); return [k, v === null ? v : fit]; })), keys = Object.fromEntries(Object.entries(given).map(([k, v]) => [k, fits(k, v, !!is.at)]));
        if (isOverheard(is.at) && Object.values(with_).includes(null)) throw new Error("Without https, anybody on the way could read that key.");
        const called = name.trim() || nameOf(is) || "Server", moved = !was || was.at !== is.at || was.runs !== is.runs, another = moved || !!mine || Object.values(keys).some((v) => v.trim()) || JSON.stringify(was.with) !== JSON.stringify(with_), keyed = Object.keys(with_).some((k) => /^authorization$/i.test(k));
        const s: McpServer = { id: was?.id ?? idOf(called, all), name: called, at: is.at, runs: is.runs, with: with_, fresh, chats, tools: another ? null : was.tools, signs: !moved && !keyed && was.signs, since: another ? Date.now() : was.since };
        this.servers.keep(s, keys, mine, was);
        this.set({ servers: was ? all.map((o) => (o === was ? s : o)) : [...all, s] });
        if (another) void this.servers.ask(s.id);
        return s.id;
    }
    dropServer(id: string): void { this.set({ servers: this.kept.servers.filter((s) => s.id !== id) }); }
    askServer(id: string): void { void this.servers.ask(id); }
    /** An assistant has added those: they're tried, and whatever they want is between them and the user. What came of it, for that one. */
    async triesServers(ids: string[]): Promise<string> {
        const all = ids.map((id) => this.servers.ask(id)), is = (id: string): McpInfo | undefined => this.servers.list().find((s) => s.id === id);
        const wants = (s: McpInfo): boolean => !!s.wrong?.key || s.signed === false;
        // (some have to be downloaded first)
        await Promise.race([Promise.all(all), late(25_000)]);
        void Promise.all(all).then(() => { const id = ids.find((id) => { const s = is(id); return s && wants(s); }); if (id) this.tell({ type: "wants-key", id, server: true }); });
        return ids.flatMap((id) => { const s = is(id); return s ? [`${s.name} ${s.busy ? "is still being tried: look_up says how that went" : s.wrong?.key ? `doesn't work yet: ${s.wrong.why} The user is shown where they give that` : s.signed === false ? "wants the user to sign in, and they're shown where they do that" : s.wrong ? `doesn't work: ${s.wrong.why}` : `works, and has ${s.tools?.length === 1 ? "one tool" : `${s.tools?.length || "no"} tools`}`}`.replace(/\.$/, "")] : []; }).join(". ");
    }
    signInServer(id: string): void { void this.servers.signIn(id); }
    signOutServer(id: string): void { this.servers.signOut(id); }
    stopServer(id: string): void { this.servers.stop(id); }
    /** Those that come with a folder, for everybody who works there. */
    serversThere(folder: string): McpThere[] { return thereIn(folder); }
    /** Those that the user has in their programs for themselves, and not here. */
    serversFound(): McpFound[] { return serversIn(this.runners, this.kept.looksIn, this.servers.known()).map((x) => x.is); }
    /** A copy of some of those, for whoever is said. What couldn't be brought over is thrown, and the others are here all the same. */
    bringServers(ids: string[], { to, fresh, chats }: { to: string[]; fresh: boolean; chats: boolean }): string[] {
        const wrong: string[] = [], came = serversIn(this.runners, this.kept.looksIn, this.servers.known()).filter(({ is }) => ids.includes(is.id)).flatMap(({ copy: { keys, ...s } }) => {
            // (another one may be called like that: each folder has its own "db")
            const taken = (n: string): boolean => this.kept.servers.some((o) => o.name.toLowerCase() === n.toLowerCase());
            let name = s.name;
            for (let n = 2; taken(name); n++) name = `${s.name} ${n}`;
            try { return [this.keepServer({ ...s, id: null, name, fresh, chats }, keys)]; } catch (err) { wrong.push(`${s.name}: ${err instanceof Error ? err.message : String(err)}`); return []; }
        });
        if (came.length) for (const id of to) this.change(id, { servers: [...this.get(id).servers, ...came] });
        if (wrong.length) throw new Error(wrong.join("\n"));
        return came;
    }
    /** One more folder where the user has a program set up for themselves. Which one that is shows by what's in there. */
    looksInto(folder: string): string {
        const dir = path.resolve(folder), id = whose(dir, this.runners), { looksIn } = this.kept;
        if (!id) throw new Error("No program has its servers in that folder. It's the one with the settings of a program, such as .claude or .codex.");
        if (!places(this.runners.find((h) => h.info.id === id)!, looksIn).includes(dir)) this.set({ looksIn: { ...looksIn, [id]: [...(looksIn[id] ?? []), dir] } });
        return id;
    }

    /** Of one that an assistant has added, what only that service can say. */
    private async learn(id: string): Promise<void> {
        try {
            const s = this.kept.sources.find((o) => o.id === id)!, is = await this.sources.at(s.at, null, id), now = this.kept.sources.find((o) => o.id === id);
            if (now?.at === s.at) this.set({ sources: this.kept.sources.map((o) => (o === now ? { ...o, ...is, models: o.models.map((m) => is.models.find((x) => x.id === m.id) ?? m) } : o)) });
        } catch (err) { if (err instanceof Shut) this.tell({ type: "wants-key", id }); }
    }
    /** Whoever couldn't be answered without it is asked again. */
    async startSource(id: string): Promise<void> {
        try { await this.sources.start(id); } finally { this.noteSources(); }
        for (const s of this.awake.values()) if (lentOf(this.borrows.get(s.key)?.model ?? "")?.source === id) s.retry();
    }
    /** Who does the work for that model: whoever does it now, if it can. */
    runsOn(model: string, now = this.usual): string { const s = lentOf(model)?.source, by = this.sources.all().find((x) => x.id === s)?.by ?? []; return !s || by.includes(now) ? now : by[0] ?? now; }

    /** What new chats run on, when nobody has said what. Null: there's nothing that could. */
    get usually(): Pick<Runs, "harness" | "model" | "effort"> | null { return usualOf(this.found, this.sources.all(), this.kept); }
    /** And the program that does it. */
    get usual(): string { return this.usually?.harness ?? this.o.harnesses[0]!.info.id; }

    // ---------- at set times ----------

    private done: Record<string, Record<string, number>>;
    private clockwork: NodeJS.Timeout | null = null;
    /** Looks for what's due. What was missed is done as soon as it can be, and once, however many times it was missed. */
    clock(now = Date.now()): void {
        if (this.closing || !this.ready) return;
        this.models.look();
        this.chats.tidy(now);
        // (one that only did the work for models from somewhere else, and there are none any more)
        for (const h of this.o.harnesses) if (this.installed.ids.includes(h.info.id) && !this.matters(h)) this.installed.remove(h.info.id);
        this.installed.renew(now);
        void this.installed.tidy(now);
        void this.configs.tidy((id) => { const h = this.o.harnesses.find((x) => x.info.id === id); return h ? this.matters(h) : this.extensions.has(id); }, (id) => this.runsOnIt(id), (dir) => this.discard(dir));
        void this.list.tidy();
        const due: { a: Assistant; t: Time; at: number }[] = [];
        for (const a of this.all.values()) for (const t of a.times) {
            const was = this.done[a.id]?.[t.id], at = lastDue(t, now);
            // (it has only just been set; or the computer's clock was ahead, and isn't any more)
            if (was === undefined || was > now) this.isDone(a.id, t, now); else if (at > was) due.push({ a, t, at });
        }
        for (const { a, t, at } of due.sort((x, y) => x.at - y.at)) {
            // (written down before, and not after: if anything goes wrong, it's better once too few than again and again)
            this.isDone(a.id, t, now);
            const say = (): void => { const id = randomUUID(); this.add(a.id, { at: Date.now(), from: "app", time: t.at, text: t.what.trim(), id }); this.gives(a.id, { id, text: onTime(t, now - at > LATE ? new Date(now).toTimeString().slice(0, 5) : null), direct: true }); };
            if (this.awake.has(a.id)) say(); else this.rise(a.id, { say });
        }
    }
    private isDone(id: string, t: Time, now: number): void { this.done = { ...this.done, [id]: { ...this.done[id], [t.id]: now } }; this.home.saveDone(this.done); }
    /** One that's new, or that's for another time now, counts from now on: not for earlier today. */
    private setTimes(a: Assistant, before: Time[]): void {
        const when = (t: Time): string => JSON.stringify([t.at, t.days]), same = a.times.filter((t) => before.some((b) => b.id === t.id && when(b) === when(t))), now = Date.now();
        if (same.length === a.times.length && a.times.length === before.length) return;
        const { [a.id]: was = {}, ...others } = this.done;
        this.done = a.times.length ? { ...others, [a.id]: Object.fromEntries(a.times.map((t) => [t.id, same.includes(t) ? was[t.id] ?? now : now])) } : others;
        this.home.saveDone(this.done);
    }

    closing = false;
    private ready = false;
    /** Everybody ends, and Agorable too. */
    async close(): Promise<void> {
        this.noteUp();
        this.closing = true;
        this.models.close();
        this.list.close();
        this.installed.close();
        if (this.clockwork) clearInterval(this.clockwork);
        this.home.saveDoor(null);
        for (const s of this.awake.values()) s.stop();
        for (const pid of [...this.tasks.keys(), ...this.leaving]) endAll(pid);
        // (whatever hangs there, Agorable doesn't stay for it)
        await Promise.race([Promise.all([this.allOver([...this.awake.keys()]), this.o.terminals.close(), this.extensions.close()]), late(12_000)]);
        this.ends();
    }
    /** Until they have all ended. (Some aren't in a terminal, and would go on without anybody to talk to if they were left too soon) */
    private async allOver(ids: string[]): Promise<void> { for (let left = 70; left && ids.some((id) => this.awake.has(id)); left--) await wait(50); }
    /** Only Agorable ends, and the next one is about to start: whoever can goes on without it meanwhile. by: who has asked for that. like:
     *  what this one looks like. */
    async handOver(by: string | null = null, like: unknown = null): Promise<void> {
        const { terminals } = this.o;
        this.noteUp();
        this.closing = true;
        this.models.close();
        this.list.close();
        this.installed.close();
        if (this.clockwork) clearInterval(this.clockwork);
        // (what's asked from now on waits for the next one. What was asked before is answered, unless that's for the user to do)
        terminals.serve(null);
        for (const end = Date.now() + 3000; Date.now() < end && (this.servers.passing || this.server.busy > [...this.awake.values()].reduce((n, s) => n + s.holds, 0));) await wait(50);
        this.servers.close();
        for (const pid of [...this.tasks.keys(), ...this.leaving]) endAll(pid);
        await Promise.race([this.extensions.close(), late(12_000)]);
        await this.allOver((await Promise.all([...this.awake].map(async ([id, s]) => { if (await s.leave()) return []; s.stop(); return [id]; }))).flat());
        this.keepOwn(by, like);
        await terminals.leave();
        this.ends();
    }
    private ends(): void {
        this.servers.close();
        this.server.close();
        for (const l of this.logs.values()) l.save();
        noteAll();
    }
    /** It's started again, and whoever is awake goes on meanwhile. */
    restart(how: Restart = {}): void { if (!this.o.restart) throw new Error("There's nobody here to start it again."); this.o.restart(how); }
    /** Those who'd be cut off if Agorable started again now: they can't go on without it, or have only just begun. */
    cut(): string[] { return [...new Set([...[...this.awake].filter(([, s]) => s.working && !s.stays).map(([id]) => this.name(id)), ...this.extensions.busy(), ...this.tasks.values(), ...this.awaited])]; }
    /** The names of those who are in the middle of something. */
    busy(): string[] { return [...new Set([...[...this.awake].filter(([, s]) => s.working || s.live.behind.length || s.live.status === "asking").map(([id]) => this.name(id)), ...this.extensions.busy(), ...this.tasks.values(), ...this.awaited])]; }
    private get awaited(): string[] { return this.installed.awaited.map((id) => `the download of ${this.nameOf(id)}`); }

    /** What a program that somebody runs on is started with, besides what Agorable itself was. config: where it has its settings, when
     *  that isn't the folder that it has for that here. Null: where the user's own are. */
    startedWith(h: Pick<HarnessInfo, "id" | "config">, config = this.configOf(h)): Record<string, string> { return { ...this.o.env, ...this.installed.env(h.id), ...elsewhere(h, config) }; }
    /** (one that's of no use here has none) */
    private configOf(info: Pick<HarnessInfo, "id" | "config">): string | null { const h = this.o.harnesses.find((x) => x.info.id === info.id); return !h || this.matters(h) ? this.configs.of({ info, inside: h?.inside }) : null; }
    /** The same, for the user to look at. */
    settingsOf(id: string): string { const h = this.runners.find((x) => x.info.id === id); return h && this.configOf(h.info) || this.home.root; }
    /** Where the program had its settings in which that conversation is, for it to go on there. Undefined: there's none, or nothing's left of
     *  it. */
    whereIs(was: Pick<Up, "talk" | "config"> | null): string | null | undefined { return was?.talk && (!was.config || fs.existsSync(was.config)) ? was.config : undefined; }
    /** What other programs find in their environment when they're started from here. */
    get around(): Record<string, string> { const { ELECTRON_RUN_AS_NODE: _, ...env } = process.env; return { ...env as Record<string, string>, ...this.o.env }; }
    async picture(o: Picture): Promise<string> { if (!this.o.picture) throw new Error("There's no window to take a picture of."); return this.o.picture(o); }
    /** The programs that could be added to run on. */
    listed(): Promise<Listed[]> { return this.list.list(); }
    /** Over once it can be picked. Another version of one that's there already takes its place. */
    async addListed(id: string, shown: Listed["runs"]): Promise<void> { await this.first(async () => { await this.list.add(String(id), shown); await this.look(this.extensions.harnesses); await this.hasSaid(String(id)); }); }
    stopListed(id: string): Promise<void> { return this.list.stop(String(id)); }
    turnExtension(id: string, on: boolean, shown: string[] = []): void { this.extensions.turn(id, on, Array.isArray(shown) ? shown.map(String) : []); }
    againExtension(id: string): void { this.extensions.again(id); }
    apartExtension(id: string, apart: boolean): void { this.extensions.apart(id, apart); }
    /** Its page in a room too, which shows it from then on; or not any more. */
    pageInRoom(id: string, room: string, is: boolean): void {
        const as = partOf(id), { view } = this.room(room);
        if (is) return this.changeRoom(room, { view: as });
        this.extensions.inRoom(id, room, false);
        if (view === as) this.changeRoom(room, { view: "chat" });
    }
    async removeExtension(id: string): Promise<void> { await this.list.stop(id); await this.extensions.remove(id, (d) => this.discard(d)); }
    /** For its pages. (Options of a program can run commands, and so can what's in its config folder. A page can't: only a program
     *  of its own may give some.) */
    extensionDoes(id: string, method: string, { options, config, ...args }: Record<string, unknown> = {}): Promise<unknown> {
        if (method === "task" && (options !== undefined || config !== undefined)) throw new Error("Only its program can give options to a task.");
        return this.extensions.does(id, method, args);
    }
    extensionAsk(id: string, what: string, data: unknown): Promise<unknown> { return this.extensions.ask(id, what, data); }
    extensionRow(id: string, row: string): void { this.extensions.row(id, row); }
    /** For the search box: what extensions have for those words. */
    finds(words: string): Promise<Found[]> { return this.extensions.finds(words); }

    // ---------- one task, and nothing else ----------

    private tasks = new Map<number, string>();
    /** Those that have said all they had to say, and only have to end. */
    private leaving = new Set<number>();
    /** Has something done by an assistant that's only there for that: no name, no memory, no room. */
    task(by: { id: string; name: string }, args: Record<string, unknown>): Promise<{ text: string }> {
        const words = String(args.text ?? "").trim(), model = String(args.model ?? (args.harness ? "default" : this.usualModel)), harness = this.runners.find((h) => h.info.id === (args.harness ?? this.runsOn(model))), cwd = args.folder ? String(args.folder) : this.extensions.dataOf(by.id), minutes = Math.min(240, Number(args.minutes) || 45);
        if (!words) throw new Error("What's the task? It goes in text.");
        if (!harness) throw new Error(`There's no "${String(args.harness)}" to run on.`);
        if (!this.uses(harness.info.id) && !lentOf(model)) throw new Error(this.unused(harness.info.id));
        const options = Array.isArray(args.options) ? args.options.map(String) : [], wrong = harness.refuses(options);
        // (it has no card: what's on one is said with it, or is the user's to say)
        if (wrong) throw new Error(wrong.replace(/ is on its card already, under “(\w+)”\.$/, (_, x: string) => (x === "Model" ? ' goes in "model" and "effort".' : " is for the user to say, in the settings.")));
        if (!args.folder) fs.mkdirSync(cwd, { recursive: true }); else if (!fs.existsSync(cwd)) throw new Error(`There's no folder ${cwd}.`);
        return this.once(by.name, words, minutes, harness, { cwd, model, effort: args.effort ? String(args.effort) : null, permissions: this.kept.permissions, options, env: elsewhere(harness.info, args.config ? String(args.config) : null) });
    }
    /** Something to read, and to answer: by a program that can do nothing else. */
    async think(words: string, { harness, model, effort = null, cwd }: { harness: string; model: string; effort?: string | null; cwd: string }): Promise<string> {
        const on = this.runners.find((h) => h.info.id === harness);
        if (!on) throw new Error(`There's no "${harness}" to run on.`);
        fs.mkdirSync(cwd, { recursive: true });
        return (await this.once("Agorable", words, 5, on, { cwd, model, effort, permissions: "ask", options: [], env: {}, plain: true })).text;
    }
    /** What's behind a room, from a few words. was: what they've just seen, to have it changed. */
    async draw(words: string, was: unknown = null): Promise<Drawing> {
        const asked = String(words ?? "").replace(/\s+/g, " ").trim().slice(0, 600), on = this.usual;
        if (!asked) throw new Error("Say what it looks like.");
        if (!this.usually) throw new Error("There's nothing to run on yet that could draw it.");
        // (whoever has their chats on a model of this computer doesn't want these words to go anywhere else either)
        const own = this.usualModel, quick = DRAWS_WITH[on], model = own === "default" && quick && modelIn(this.found.find((x) => x.id === on)?.models ?? [], quick) ? quick : own;
        const d = sketched(await this.think(sketching(asked, was ? reads(was) : null), { harness: on, model, cwd: this.home.scratch }), asked);
        if (!d) throw new Error("What came back can't be drawn. Try again, or with other words.");
        return d;
    }
    private once(by: string, words: string, minutes: number, harness: Harness, o: Omit<Task, "lent">): Promise<{ text: string }> {
        const from = this.sources.lent(o.model, harness.asks ?? [], this.server.url), key = randomUUID(), lent = from && { ...from, key }, with_ = { ...this.startedWith(harness.info), ...o.env };
        const { file, args, env, cwd, read, gives, whole, talks } = harness.once({ ...o, effort: this.strength(harness.info.id, o), lent, permissions: this.asks({ ...o, harness: harness.info.id }), env: with_ });
        if (lent) this.borrows.set(key, { model: o.model, wrong: null });
        return new Promise<{ text: string }>((done, fail) => {
            const p = piped({ file, args, cwd, env });
            let out = "", err = "", late = false, told = false, timer = setTimeout(() => { late = true; endAll(p.pid!); }, minutes * 60_000);
            const over = (then: () => void): void => { clearTimeout(timer); this.tasks.delete(p.pid ?? 0); this.leaving.delete(p.pid ?? 0); if (!told) then(); told = true; }, slow = (): void => fail(new Error(`It wasn't done after ${minutes} minutes.`));
            const says = (r: { text: string } | { wrong: string }): void => { if ("text" in r) done(r); else fail(new Error(r.wrong)); };
            if (p.pid) this.tasks.set(p.pid, by);
            // (nobody has to wait until it has gone, but it does have to go)
            const goes = (): void => { if (!p.pid || p.exitCode !== null || p.signalCode !== null) return; this.leaving.add(p.pid); timer = setTimeout(() => endAll(p.pid!), 60_000); };
            if (talks) {
                whenOver(p, () => { clearTimeout(timer); this.leaving.delete(p.pid ?? 0); });
                void talks(p, words).then((r) => { over(() => { if (late) slow(); else says(r); }); goes(); });
                return;
            }
            p.stdout.setEncoding("utf8").on("data", (d: string) => {
                out += d;
                if (told || !whole?.(out)) return;
                over(() => says(read(out)));
                goes();
            });
            p.stderr.setEncoding("utf8").on("data", (d: string) => { err = (err + d).slice(-2000); });
            p.on("error", (e) => over(() => fail(e)));
            whenOver(p, () => over(() => { if (late) return slow(); const r = read(out); says("text" in r ? r : { wrong: err.trim() || r.wrong }); }));
            p.stdin.on("error", () => {});
            p.stdin.end(gives ? gives(words) : words);
        }).catch((err: unknown) => { throw new Error(this.borrows.get(key)?.wrong ?? (err instanceof Error ? err.message : String(err))); }).finally(() => this.borrows.delete(key));
    }

    /** What the user has said, and that hasn't been read yet. */
    readonly waits: Waiting;
    /** Something from them, for an assistant or for a chat. If it's asleep, it's there when it wakes up. */
    gives(who: string, { pasted = [], ...what }: Omit<Waits, "at" | "proof" | "chapter"> & { proof?: string }): void {
        const s = this.awake.get(who), chapter = what.room !== undefined || isChat(who) ? undefined : this.chapters.now(who);
        const w: Waits = { at: Date.now(), proof: what.text, ...what, ...(chapter === undefined ? {} : { chapter }), ...(pasted.length ? { pasted } : {}) };
        this.waits.add(who, [w]);
        // (while it puts another one away, it has to wait)
        if (s && (chapter === undefined || s.who.chapter === chapter)) s.deliver({ ...w, text: this.backs(s, w), how: "type" });
    }
    /** Whoever the user comes back to knows how long that has been. (A command of its program's own stays as it is) */
    private backs(s: Session, w: Waits, text = w.text): string {
        const { slept } = s;
        if (slept === null || !w.direct || /^[!/]/.test(text)) return text;
        s.slept = null;
        return cameBack(text, slept);
    }
    // (what was read lately, in case nothing comes of it: nobody's signed in, or nothing runs its model)
    private lately = { said: new Map<string, Waits>(), mail: new Map<string, Mail>() };
    /** Those have been read. */
    hasRead(who: string, ids: string[]): void {
        const { said, mail } = this.lately, mine = ids.filter((x) => x.startsWith("mail:")).map((x) => x.slice(5));
        for (const w of this.waits.of(who)) if (ids.includes(w.id)) said.set(`${who} ${w.id}`, w);
        this.waits.over(who, ids);
        if (mine.length) {
            const all = this.home.mail(who);
            for (const m of all) if (mine.includes(m.id)) mail.set(m.id, m);
            this.home.saveMail(who, all.filter((m) => !mine.includes(m.id)));
            for (const m of mine) this.arrivals.get(m)?.();
        }
        for (const map of [said, mail]) for (const key of map.keys()) if (map.size > 100) map.delete(key);
    }
    /** They were, but nothing came of it. */
    hasMissed(who: string, letters: Letter[]): void {
        this.waits.add(who, letters.flatMap((l) => this.lately.said.get(`${who} ${l.id}`) ?? []));
        const back = letters.flatMap((l) => this.lately.mail.get(l.id.replace(/^mail:/, "")) ?? []);
        if (back.length) { const all = this.home.mail(who); this.home.saveMail(who, [...back.filter((m) => !all.some((x) => x.id === m.id)), ...all]); }
    }
    /** What has waited for it is given to one that has just begun. */
    hands(who: string, s: Session): void { for (const w of this.waits.in(who, s.who.chapter)) if (!s.knows(w.id)) s.deliver({ ...w, text: this.backs(s, w, waited(w.text, w.at)), how: "type" }); }

    /** Those who aren't awake although nobody put them to sleep: their program has ended, or couldn't start. Once they're awake again
     *  they go on where they were. at: when that was, if it was since Agorable is there. */
    private fell = new Map<string, Up & { at?: number }>();
    // Who's awake is written down as it changes, and not only at the end: there may be no end, but a power cut. (When the computer is
    // shut down, the programs may end before Agorable does: so it takes a while until somebody counts as fallen)
    private wasUp = "";
    noteUp(): void {
        if (this.closing || !this.ready) return;
        const fallen = [...this.fell].map(([id, { at, ...up }]) => [id, at !== undefined && Date.now() - at > FALLEN ? { ...up, down: true } : up] as const);
        const all: Record<string, Up> = Object.fromEntries([...fallen, ...[...this.awake].filter(([id]) => id !== chatKey("")).map(([id, s]) => [id, s.up] as const)]), now = JSON.stringify(all);
        if (now !== this.wasUp) { this.wasUp = now; this.home.saveUp(all); }
    }
    private falls(id: string, up: Up): void { this.fell.set(id, { ...up, at: Date.now() }); setTimeout(() => this.noteUp(), FALLEN + 1000).unref(); }

    on(fn: (n: News) => void): () => void { this.ears.add(fn); return () => this.ears.delete(fn); }
    tell(n: News): void { for (const fn of this.ears) fn(n); }

    snapshot(): Snapshot {
        const lines: Record<string, Line[]> = {};
        for (const id of this.all.keys()) lines[id] = this.log(id).lines.slice(-SHOWN);
        for (const where of [...[...this.rooms.keys()].map(roomKey), ...this.chats.recent(), BETWEEN]) lines[where] = this.log(where).lines.slice(-SHOWN);
        lines[AGORA] = this.allSaid(SAID);
        return { home: this.home.root, settings: this.kept, harnesses: this.found, sources: this.sources.every(), servers: this.servers.list(), marks: this.marks, assistants: this.people(), rooms: [...this.rooms.values()], chats: this.chats.list(), lines, saying: Object.fromEntries(this.chats.saying), unread: this.unread(), guests: this.programs.guests, extensions: this.extensions.list(), looks: this.extensions.looks, out: this.outside };
    }

    set(patch: Partial<Settings>): void {
        const was = this.kept;
        this.kept = { ...this.kept, ...patch };
        this.home.saveSettings(this.kept);
        this.tell({ type: "settings", settings: this.kept });
        if (patch.permissions) { for (const where of [...this.awake.keys()]) this.fits(where); this.allChanged(); }
        if (patch.providers && this.ready) this.usesNow(was.providers.filter((x) => !this.kept.providers.includes(x)), this.kept.providers.filter((x) => !was.providers.includes(x)));
        if (patch.sources) {
            const gone = was.sources.map((s) => s.id).filter((id) => !this.kept.sources.some((s) => s.id === id));
            for (const s of this.awake.values()) if (isOn({ harness: "", model: this.borrows.get(s.key)?.model ?? "" }, [], gone)) s.stop();
            this.noteSources();
            if (this.ready) this.looking = this.looksFor([]);
            for (const s of patch.sources) if (!s.speaks.length) void this.learn(s.id);
        }
        if (patch.servers) {
            const gone = was.servers.map((s) => s.id).filter((id) => !this.kept.servers.some((s) => s.id === id));
            for (const id of gone) this.servers.forget(id);
            for (const a of this.all.values()) if (a.servers.some((id) => gone.includes(id))) this.change(a.id, { servers: a.servers });
            this.noteServers();
        }
    }

    // ---------- who's there ----------

    get(id: string): Assistant {
        const a = this.all.get(id);
        if (!a) throw new Error(`There's no assistant "${id}".`);
        return a;
    }
    room(id: string): RoomInfo {
        const r = this.rooms.get(id);
        if (!r) throw new Error(`There's no room "${id}".`);
        return r;
    }
    get harnesses(): HarnessInfo[] { return this.found; }
    people(): (Assistant & { live: Live })[] { return [...this.all.values()].map((a) => ({ ...a, live: this.live(a.id) })); }
    has(id: string): boolean { return this.all.has(id); }
    get settings(): Settings { return this.kept; }
    allRooms(): RoomInfo[] { return [...this.rooms.values()]; }
    roomNamed(x: unknown, among = this.allRooms()): RoomInfo | null { return called(String(x ?? "").trim().replace(/^#/, ""), among); }
    snapshotRoom(id: string): RoomInfo | null { return this.rooms.get(id) ?? null; }
    live(id: string): Live {
        const s = this.awake.get(id), k = this.choice(id), chapter = this.all.has(id) ? this.chapters.now(id) : undefined, waiting = (): string[] => this.waits.in(id, chapter).map((w) => w.id), letters = s || !chapter ? [] : this.home.mail(id).flatMap((m) => (m.late ? m.name : []));
        // (one that still has to put another conversation away is only about to be here)
        const now: Session["live"] = !s ? { ...ASLEEP, waiting: waiting() } : s.who.chapter === chapter ? s.live : { ...s.live, ...(s.live.ask ? {} : { status: "starting", line: "Puts the other conversation away", did: [] }), waiting: waiting(), stuck: false, context: null };
        return { ...now, ...(chapter === undefined ? {} : { chapter }), ...(letters.length ? { letters } : {}), ...(k ? this.runs(k, s) : { model: null, effort: null, permissions: this.kept.permissions }) };
    }
    /** What was chosen for somebody, or for a chat. */
    private choice(id: string): Assistant | Runs | null { return isChat(id) ? this.chats.choice(id) : this.all.get(id) ?? null; }
    /** What a program has, for whoever that is about. */
    private setUp(k: Assistant | Runs): Pick<HarnessInfo, "models" | "usual"> | undefined { return ("folder" in k ? this.models.at({ ...k, cwd: k.folder ?? this.home.folderOf(k.id) }, !k.folder || this.home.trusts(k.folder)) : null) ?? this.found.find((f) => f.id === k.harness); }
    /** What a choice comes down to, by the names that the user knows. */
    comesTo(k: Assistant | Runs): Used {
        const is = comesTo(this.setUp(k), k), lent = lentOf(k.model), named = (id: string): string => this.runners.find((h) => h.info.id === k.harness)?.calls?.(id) ?? id;
        if (lent) return { model: { id: k.model, name: this.sources.all().find((s) => s.id === lent.source)?.models.find((m) => m.id === lent.id)?.name ?? lent.id }, effort: null, efforts: [] };
        return is.model && is.model.name === is.model.id ? { ...is, model: { ...is.model, name: named(is.model.id) } } : is;
    }
    /** The same in one word: its model, or its program when nobody can say which one that has. */
    modelOf(k: Assistant | Runs): string { return this.comesTo(k).model?.name ?? this.runners.find((h) => h.info.id === k.harness)?.info.program ?? k.harness; }
    /** The name of its model for its program: what's set up there, or what was chosen. */
    startsAs(k: Assistant | Runs): string { const id = k.model === "default" ? this.setUp(k)?.usual?.model : k.model; return id && !lentOf(id) ? exactly(id, this.comesTo(k).model) : k.model; }
    /** How hard it's told to think. (A model that can't do that, or that comes from somewhere else, is left as it is) */
    private strength(harness: string, { model, effort = null }: { model: string; effort?: string | null }): string | null { const is = comesTo(this.found.find((f) => f.id === harness), { model, effort }); return lentOf(model) || is.effort !== effort ? null : effort; }
    /** On another model, it thinks as hard as before if that one can do that too. */
    keeps(k: Assistant | Runs): string | null { return k.effort !== null && this.comesTo(k).efforts.includes(k.effort) ? k.effort : null; }
    asks(k: Pick<Runs, "harness" | "model" | "permissions">): Permissions { return checks(k.permissions ?? this.kept.permissions, k.model, this.found.find((f) => f.id === k.harness)); }
    /** What somebody runs on, or would: what was chosen, and then what the program says. (The user can change that in its terminal too) */
    private runs(k: Assistant | Runs, s?: Session): Pick<Live, "model" | "effort" | "permissions"> {
        const is = this.comesTo(k), asks = this.asks(k), its = s?.on === k.harness ? s : null, told = its && its.chosen.model === k.model && its.chosen.effort === k.effort && !lentOf(k.model) ? its.told : {};
        const now = told.model ? this.comesTo({ ...k, model: told.model, effort: told.effort ?? k.effort }) : is, same = now.model?.id === is.model?.id;
        return { model: now.model, effort: told.effort ?? (same ? is : now).effort, permissions: its && its.chosen.permissions === asks ? its.asking : asks };
    }
    /** What was chosen counts at once: whoever runs with something else starts again with that, and goes on where it was. picked: what
     *  the user has just said, also when it was started with that already: it may be on something else by now. */
    fits(id: string, picked: Partial<Runs> = {}): void {
        const s = this.awake.get(id), k = this.choice(id);
        if (!s || !k) return;
        const now = this.runs(k, s), is = this.comesTo(k), asks = this.asks(k);
        if (s.on !== k.harness || s.chosen.model !== k.model || s.chosen.effort !== k.effort || s.chosen.permissions !== asks
            || picked.model !== undefined && now.model?.id !== is.model?.id || picked.effort !== undefined && now.effort !== is.effort || picked.permissions !== undefined && now.permissions !== asks) {
            if (picked.model === undefined && picked.harness === undefined) this.staysOn(s);
            s.renew();
        }
        else if (s.servers !== this.servedTo(id)) { clearTimeout(this.soon.get(id)); this.soon.set(id, setTimeout(() => this.serves(id), pace.soon).unref()); }
    }
    /** Whoever has nothing chosen was started with what its program is set up for, and that may be another model by now. It's in the middle of
     *  something, so it stays on the one that it has, and that the user sees, until they pick another one. (A chat always has one) */
    private staysOn(s: Session): void {
        const a = this.all.get(s.who.id), its = s.told.model;
        if (!a || !its || s.on !== a.harness || a.model !== "default" || s.chosen.model !== "default") return;
        const was = { ...a, model: its }, is = this.comesTo(was).model;
        if (!is || is.id === this.comesTo(a).model?.id) return;
        const now = { ...a, model: this.startsAs(was) };
        this.all.set(a.id, now);
        this.home.saveAssistant(now);
        this.changed(a.id);
    }
    name = (id: string): string => (id === "you" ? "the user" : isChat(id) ? (this.chats.has(id.slice(5)) ? `“${this.chats.get(id.slice(5)).title}”` : "a chat that's gone") : this.all.get(id)?.name ?? "somebody who left");
    /** Whether that's somebody, or a chat, that's still there. */
    private isHere(id: string): boolean { return isChat(id) ? this.chats.has(id.slice(5)) : this.all.has(id); }
    /** The one that somebody means by that: its id, or its name. */
    find(who: unknown): Assistant | null { return called(String(who ?? "").trim().replace(/^@/, ""), this.all.values()); }
    /** Why nobody new can be called that. */
    private isTaken(name: string): string | null {
        const same = (o: { name: string }): boolean => bare(o.name) === bare(name);
        if (isMeant(name)) return bare(name) === "agorable" ? `“${name}” is the app's own name. Pick another one.` : `“${name}” already means something here. Pick another name.`;
        const other = [...this.all.values()].find(same);
        if (other) return `There's ${other.name} already. Two with the same name would be taken for each other.`;
        return this.extensions.list().some(same) ? `There's an extension called “${name}” already.` : this.programs.guests.some(same) ? `There's a program called “${name}” already.` : null;
    }
    roomsOf(id: string): RoomInfo[] { return [...this.rooms.values()].filter((r) => r.members.includes(id)); }

    private changed(id: string): void {
        this.noteUp();
        if (isChat(id)) return this.chats.changed(id.slice(5));
        const a = this.all.get(id), s = this.awake.get(id);
        if (!a) return;
        if (s && !s.working) this.keepsUp(s);
        const assistant = { ...a, live: this.live(id) }, now = JSON.stringify(assistant);
        if (this.told.get(id) === now) return;
        this.told.set(id, now);
        this.tell({ type: "assistant", assistant });
    }

    /** One that nobody has said anything about. */
    /** With a model of this computer, or one that the user pays by the word, there may be no plan to fall back on: then somebody new
     *  has the same. */
    private get usualModel(): string { const { model = "" } = this.usually ?? {}; return lentOf(model) ? model : "default"; }
    blank(): Assistant { return { id: "", name: "", job: "", role: "", personality: "", species: "mochi", coat: "ginger", harness: this.usual, model: this.usualModel, effort: null, folder: null, ownMemory: false, always: false, resumes: true, pinned: true, ...NOTHING, servers: this.kept.servers.filter((s) => s.fresh).map((s) => s.id) }; }
    /** notes: what it knows from the start. chat: where those come from. brings: the notes that come along from somewhere else, and renames:
     *  whether the CLAUDE.md of its folder gets the other name. Without those, nobody has asked the user yet. */
    hatch(who: Partial<Omit<Assistant, "id">> & { name: string }, { notes = [], chat = null, brings, renames: named }: { notes?: string[]; chat?: string | null; brings?: string[]; renames?: boolean } = {}): string {
        const id = slug(who.name, (x) => this.all.has(x) || isMeant(x) || fs.existsSync(this.home.folderOf(x)));
        const a: Assistant = { ...this.blank(), ...who, name: who.name.trim() || "Nameless", id };
        a.servers = this.inOrder(a.servers);
        if (brings?.length) this.placeFor(a, brings);
        this.check(a);
        this.all.set(id, a);
        this.home.saveAssistant(a);
        const from = chat !== null && this.chats.has(chat) ? this.chats.get(chat) : null;
        if (notes.length && !a.ownMemory) write(path.join(this.home.memoryOf(id), INDEX), firstNotes(notes, from?.title ?? null));
        this.setTimes(a, []);
        this.changed(id);
        if (brings) this.bringNotes(id, brings);
        if (named !== undefined) this.rename(id, named);
        if (from) this.chats.hatched(from.id, id, a.name);
        return id;
    }
    /** What's in a folder where an assistant worked before. It stays as it is: Agorable only gives it a name and a face. */
    movesIn(folder: string): Brought {
        const at = path.resolve(folder), words = path.basename(at).replace(/[-_.]+/g, " ").trim(), says = (id: string): string[] => { const h = this.runners.find((x) => x.info.id === id), all = (h?.reads ?? []).filter((f) => fs.existsSync(path.join(at, f))); return all.length > 1 ? all.filter((f) => f !== h!.alone) : all; };
        // (what's written there may be for another program than the usual one: it goes on with that one, if it's here)
        const harness = [this.usual, ...this.found.filter((f) => f.used && f.version !== null).map((f) => f.id)].find((id) => says(id).length) ?? this.usual;
        const its = (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 18).trim();
        let name = its;
        for (let n = 2; name && this.isTaken(name); n++) name = `${its.slice(0, 17 - String(n).length).trim()} ${n}`;
        return { folder: at, name, says: says(harness), harness, known: this.known(at), renames: this.renames(at), there: [...this.all.values()].filter((a) => a.folder && path.resolve(a.folder) === at).map((a) => a.name) };
    }
    /** What programs have learned by themselves about a folder, and keep in files of their own: here, or where the user has them set up for
     *  themselves. not: what somebody has in another place already. */
    private known(folder: string, not: (k: Notes) => boolean = () => false): Notes[] {
        const all = this.o.harnesses.flatMap((h) => [...new Set([this.configOf(h.info) ?? [], places(h, this.kept.looksIn)].flat())].flatMap((at) => {
            const k = h.knows?.(folder, this.startedWith(h.info, at)), files = k ? notesIn(k.dir) : [];
            return k && files.length ? [{ ...k, from: h.info.id, files: files.map((f) => ({ ...f, fresh: false })) }] : [];
        })).filter((k) => !not(k));
        // (somebody here may have had a copy of them, and learned nothing since)
        return all.filter((n, i) => !all.some((x, j) => i !== j && x.from === n.from && holds(x, n) && (j > i || !holds(n, x))));
    }
    /** Where its notes are: here, or where its program has them when it remembers in its own way. Null: then nobody knows where. */
    private notesOf(a: Assistant): string | null {
        const h = this.runners.find((x) => x.info.id === a.harness);
        return !a.ownMemory ? this.home.memoryOf(a.id) : a.folder && h?.knows ? h.knows(a.folder, { ...this.startedWith(h.info), ...a.env }).dir : null;
    }
    /** Whether somebody's notes can come from somewhere else. */
    takesNotes(id: string): boolean { return !!this.notesOf(this.get(id)); }
    /** Where those go. It's said before anything is done when that can't be. */
    private placeFor(a: Assistant, from: string[]): string {
        const to = this.notesOf(a);
        if (!to) throw new Error(`${a.name} remembers in a way of its own, and Agorable doesn't know where that is.`);
        for (const dir of from) this.notesThere(dir, a.folder);
        return to;
    }
    /** What there is for somebody in the folder that they work on, and the user hasn't said yet whether they want that: what programs know about
     *  it, and a file that more of them would read with another name. */
    foundFor(id: string): Pick<Brought, "known" | "renames"> {
        const a = this.get(id), to = this.notesOf(a), had = this.home.learned(id), { folder } = a;
        if (!folder) return { known: [], renames: null };
        // (a program has one memory for that folder, whoever works there: what's in it has gone its own way by now. And until 0.9, what was copied
        // was in a folder of its own)
        const isNew = (k: Notes): boolean => {
            const program = this.nameOf(k.from!)!, name = path.basename(k.about) || "disk", as = this.askedAs(k);
            return k.dir !== to && !had.includes(as) && !(as === `${program}: ${k.about}` && (had.includes(`${program}: ${name}`) || fs.existsSync(path.join(to!, `from-${slug(program)}`, name))));
        };
        return { known: !to || a.ownMemory && (this.home.moves(id) || notesIn(to).length) ? [] : this.known(folder, (k) => had.includes(`${ITS_OWN}${this.askedAs(k)}`)).filter(isNew), renames: had.includes(`CLAUDE.md: ${folder}`) ? null : this.renames(folder) };
    }
    /** What's written down once the user has said something about that. (What a program has learned in Agorable isn't what it knew before) */
    private askedAs({ from, dir, about }: Notes): string {
        const h = this.o.harnesses.find((x) => x.info.id === from)!, here = this.configOf(h.info);
        return `${h.info.program}${here && within(dir, here) ? " in Agorable" : ""}: ${about}`;
    }
    /** A copy of the notes in those folders goes among its own, and nothing says any more where they came from: they're as good on any other program.
     *  None: the user wants none of them. seen: what was in each of those when they were asked. Without that, it's all that there is for it. */
    bringNotes(id: string, from: string[], seen: Record<string, Sums> | null = null): number {
        const a = this.get(id), to = from.length ? this.placeFor(a, from) : "", { known } = this.foundFor(id);
        const n = from.reduce((n, dir) => n + addNotes(dir, to, path.basename(this.notesThere(dir, a.folder).about) || "disk", false, seen && (seen[dir] ?? {})).size, 0);
        for (const k of known) if (!seen || k.dir in seen) this.home.learns(id, `${a.ownMemory && from.length ? ITS_OWN : ""}${this.askedAs(k)}`);
        this.changed(id);
        return n;
    }
    /** What's in a folder that the user has picked. It may also be the one where a program has all that it knows, or what it knows about that folder. */
    notesThere(dir: string, folder: string | null): Notes {
        const at = path.resolve(dir), its = folder ? this.o.harnesses.flatMap((h): Omit<Notes, "files">[] => {
            const k = h.knows?.(folder, this.startedWith(h.info, at));
            return !k ? [] : at.endsWith(path.sep + path.relative(at, k.dir)) ? [{ about: k.about, dir: at, from: h.info.id }] : whose(at, this.o.harnesses) === h.info.id ? [{ ...k, from: h.info.id }] : [];
        })[0] : undefined, files = notesIn(its?.dir ?? at);
        if (!files.length) throw new Error(its && its.dir !== at ? `${this.nameOf(its.from!)} knows nothing about ${folder} in there.` : "There are no notes in that folder: no .md, and no .txt.");
        // (a memory is seldom called after what it's about)
        return { dir: at, from: null, about: /^(memory|memories|notes)$/i.test(path.basename(at)) ? path.dirname(at) : at, ...its, files: files.map((f) => ({ ...f, fresh: false })) };
    }
    noteThere(dir: string, at: string): LeafText { return noteIn(path.resolve(dir), at); }
    /** The CLAUDE.md in there, if it could be called AGENTS.md: whoever reads the one also has to read the other. */
    private renames(folder: string): string | null { return renames(folder) && this.o.harnesses.every((h) => !h.reads.includes("CLAUDE.md") || h.reads.includes("AGENTS.md")) ? "CLAUDE.md" : null; }
    /** That's done for the folder that somebody works on. no: they don't want that, and aren't asked again. */
    rename(id: string, yes: boolean): void {
        const { folder } = this.get(id);
        if (!folder) return;
        if (!yes) this.home.learns(id, `CLAUDE.md: ${folder}`);
        else if (this.renames(folder)) fs.renameSync(path.join(folder, "CLAUDE.md"), path.join(folder, "AGENTS.md"));
        this.changed(id);
    }
    /** Until 0.13, whoever remembers in its program's own way did that where the user has that program set up. That comes along to where its next
     *  conversation is. */
    private follows(a: Assistant): void {
        const was = this.home.moves(a.id);
        if (!was || this.notesOf(a) !== was.to || !fs.existsSync(was.from)) return;
        follow(was.from, was.to, path.basename(was.about) || "disk");
        this.home.learns(a.id, `${ITS_OWN}${this.askedAs({ ...was, dir: was.from, from: a.harness, files: [] })}`);
        this.home.saveMoves(a.id, null);
    }
    /** Until 0.9, those were in a folder that was called after the program. */
    private settles(id: string): void {
        const to = this.home.memoryOf(id);
        for (const { info } of this.o.harnesses) {
            const was = `from-${slug(info.program)}`, from = path.join(to, was);
            let all: string[];
            try { all = fs.readdirSync(from, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name); } catch { continue; }
            for (const name of all) {
                const went = [...addNotes(path.join(from, name), to, name, true)].map(([a, b]): [string, string] => [`${was}/${name}/${a}`, b]);
                pointTo(to, [...went, [`${was}/${name}/`, ""]]);
                this.written.moved(id, went);
                this.home.learns(id, `${info.program}: ${name}`);
            }
            sweep(from);
        }
    }
    /** Whoever gets another program begins again from their memory, if the user wants that. Without that they're told what happened. */
    private anew = new Set<string>();
    /** anew: that, for somebody who's awake. */
    change(id: string, patch: Partial<Omit<Assistant, "id">>, { anew = false } = {}): void {
        const before = this.get(id), a = { ...before, ...patch, id };
        a.name = a.name.trim() || before.name;
        if (a.harness !== before.harness) {
            a.model = patch.model ?? "default";
            a.effort = patch.effort ?? null;
            // (some bodies come with one program only)
            if (![undefined, a.harness].includes(this.bodies[a.species]?.only)) Object.assign(a, freshBody(a.harness, [...this.all.values()].filter((o) => o.id !== id), this.bodies));
        }
        else if (patch.model !== undefined && patch.effort === undefined) a.effort = this.keeps(a);
        if (patch.servers) a.servers = this.inOrder(patch.servers);
        this.check(a);
        this.all.set(id, a);
        this.home.saveAssistant(a);
        if (a.harness !== before.harness) { if (!anew) this.anew.delete(id); else if (this.awake.has(id)) this.anew.add(id); else this.fell.delete(id); }
        this.setTimes(a, before.times);
        this.fits(id, patch);
        this.changed(id);
    }
    /** Whether it could be like that. If not, that's thrown. */
    check(a: Assistant): void {
        // (a name that it had before this was looked at stays its own, and so do its options)
        const was = this.all.get(a.id), wrong = (was && bare(was.name) === bare(a.name) ? null : this.isTaken(a.name)) ?? (was && was.options === a.options && was.harness === a.harness ? null : this.runners.find((h) => h.info.id === a.harness)?.refuses(split(a.options))) ?? Object.keys(a.env).filter((k) => !/^[^\s=]+$/.test(k)).map((k) => `“${k}” can't be the name of a variable.`)[0] ?? (a.times.every(isTime) ? null : "Something that's set for a time needs an hour, and something to do.") ?? this.cant(a)
            // (with nothing to run on yet, there's no other choice)
            ?? (was && was.harness === a.harness && was.model === a.model || this.uses(a.harness) || lentOf(a.model) || !this.usually ? null : this.unused(a.harness));
        if (wrong) throw new Error(wrong);
    }

    /** Why its program can't run on its model. */
    private cant({ harness, model }: Pick<Assistant, "harness" | "model">): string | null {
        const from = lentOf(model), s = from && this.sources.all().find((x) => x.id === from.source), name = (id: string): string => this.runners.find((h) => h.info.id === id)?.info.program ?? id;
        return !s || s.by.includes(harness) || !s.speaks.length ? null : `${name(harness)} can't run on ${from.id}.${s.by.length ? ` ${list(s.by.map(name)).replace(/ and ([^ ]+( [^ ]+)*)$/, " or $1")} can.` : ""}`;
    }

    // ---------- a conversation that goes on with another program ----------

    /** What happened in it. It's read from the program that had it, and when that one can't say, it's what Agorable knows. */
    private async happened(where: string, { harness, talk, config, cwd, at }: From): Promise<Past[]> {
        const h = this.runners.find((h) => h.info.id === harness), its = talk && h?.past ? await h.past(talk, { cwd, env: this.startedWith(h.info, config && !fs.existsSync(config) ? undefined : config) }).catch((err) => { console.error(err); return null; }) : null;
        if (its?.length) return its;
        // (what it hasn't read yet isn't part of that)
        const log = this.log(where), who = whoseIs(where), waits = new Set(this.waits.of(who).map((w) => w.id)), lines = log.page(log.size, 2000, true).lines.filter((l) => l.at <= at && !(l.id && waits.has(l.id)));
        return fromLog(lines, isChat(where) ? "it" : who);
    }
    /** How much of that whoever goes on with it is told at most, in bytes: no more than half of what its model can keep in mind. size: of
     *  what it gets along with it. per: how many of those make a token there. */
    private takes({ harness, model }: Pick<Runs, "harness" | "model">, size = 0): { most: number; each: number | undefined; per: number } {
        const k = { harness, model, effort: null, permissions: null }, is = this.comesTo(k).model, lent = lentOf(model), its = `${harness} ${model} ${is?.name ?? ""}`, per = perToken(its), takes = this.runners.find((h) => h.info.id === harness)?.takes;
        const room = (lent ? this.sources.all().find((s) => s.id === lent.source)?.models.find((m) => m.id === lent.id) : modelIn(this.setUp(k)?.models ?? [], is?.id ?? model))?.room ?? (/gemini/i.test(its) ? 1_000_000 : 200_000);
        return { most: Math.max(4000, Math.min(room * per / 2, takes && !takes.parts ? takes.most - size : Infinity) - 2000), each: takes?.parts ? takes.most : undefined, per };
    }
    /** All that happened in there while it was on another program, for the one that goes on with it. */
    private beforeOf(where: string): string { return path.join(path.dirname(this.fileOf(where)), "before.txt"); }
    /** What whoever goes on with it is told. All that's missing there is in a file. */
    private async brings(where: string, from: From, on: Pick<Runs, "harness" | "model">, size: number): Promise<string[]> {
        const all = await this.happened(where, from), code = newCode(), { most, each } = this.takes(on, size), t = retold(all, code, { most }), file = this.beforeOf(where);
        if (!all.length) return [];
        // (what was in there when it came to that program is still part of it)
        if (t.cut || t.left) write(file, [all.some((p) => p.told) ? read(file)?.trim() : "", ...retold(all.filter((p) => !p.told), code, { whole: true }).parts].filter(Boolean).join("\n"));
        return handed(t, code, { each, file, behind: from.behind, same: from.harness === on.harness });
    }
    /** What that would be, before the user decides. Null: nothing was said yet, or it goes on as it is. */
    async handover(where: string, to: Partial<Pick<Runs, "harness" | "model">> = {}): Promise<Handover | null> {
        const id = whoseIs(where), now = this.choice(id), on = { harness: to.harness ?? now?.harness ?? "", model: to.model ?? "default" }, up = this.upOf(where);
        const from = up && goingOn(up, on.harness).from, all = from ? await this.happened(where, from) : [], code = newCode();
        if (!from || !all.length) return null;
        const { most, each, per } = this.takes(on), t = retold(all, code, { most }), size = Buffer.byteLength(handed(t, code, { each, file: this.beforeOf(where) }).join(""));
        return { tokens: Math.round(size / per), left: t.left, behind: (from.behind ?? []).filter(Boolean), busy: !!up?.busy,
            without: on.harness !== now?.harness && !lentOf(now?.model ?? "") && this.all.get(id)?.connectors !== false ? this.found.find((h) => h.id === now?.harness)?.brings ?? null : null };
    }
    /** Where somebody was in there. Null: nobody has read anything in it yet, or the next thing that's said begins another one. */
    private upOf(where: string): Up & { at?: number } | null {
        const id = whoseIs(where), s = this.awake.get(id), fell = this.fell.get(id);
        if (isChat(id)) return s?.up ?? this.chats.up(id.slice(5));
        const { chapter } = this.at(where);
        return s?.who.chapter === chapter ? s.up : fell?.chapter === chapter ? fell : where === id ? null : this.upIn(id, chapter);
    }
    /** The same for one that it isn't in any more. When nobody knows what its program calls it, there's still what was said. */
    private upIn(id: string, chapter: string): Up | null {
        const { woke, up } = this.chapters.get(id, chapter), on = this.get(id).harness, cwd = this.get(id).folder ?? this.home.folderOf(id);
        return !woke ? null : up && (up.talk || up.from) ? { ...up, chapter } : this.retells({ on, talk: null, cwd, chapter, busy: false });
    }
    /** For one that its program can't go on with by itself: it's told what happened there, as far as anybody knows. */
    private retells({ on, talk, config, cwd = "", from, ...up }: Up): Up { return { ...up, on, cwd, talk: null, from: { harness: on ?? "", talk: from ? null : talk, ...(config === undefined ? {} : { config }), cwd, at: Date.now() } }; }
    /** What's needed to go on with it is kept, for as long as it's there. */
    private keepsUp(s: Session): void {
        const { id, chapter } = s.who, { on, talk, config, cwd, from } = s.up, { context } = s.live;
        if (chapter !== undefined && talk) this.chapters.keep(id, chapter, { up: { on, talk, config, cwd, ...(from ? { from } : {}), busy: false }, ...(context ? { context } : {}) });
    }

    /** It leaves, and its folder goes where it can still be found. */
    async letGo(id: string): Promise<void> {
        const s = this.awake.get(id), folder = this.home.folderOf(this.get(id).id);
        if (s) { s.stop(); for (let left = 80; left && this.awake.has(id); left--) await new Promise((r) => setTimeout(r, 50)); }
        for (const r of this.roomsOf(id)) this.leave(r.id, id);
        for (const o of this.all.values()) if (Array.isArray(o.wakes) && o.wakes.includes(id)) this.change(o.id, { wakes: o.wakes.filter((w) => w !== id) });
        await this.discard(folder);
        this.home.forget(id);
        this.written.forget(id);
        this.setTimes({ ...this.get(id), times: [] }, this.get(id).times);
        this.forget(id);
        this.all.delete(id);
        this.chapters.forget(id);
        this.told.delete(id);
        this.tell({ type: "assistant-gone", id });
    }
    /** That conversation isn't there any more. */
    forget(where: string): void {
        const dir = this.all.has(where) ? this.home.folderOf(where) : null;
        for (const file of [...this.logs.keys()]) if (dir ? within(file, dir) : file === this.fileOf(where)) this.logs.delete(file);
        for (const w of Object.keys(this.seen)) if (w === where || w.startsWith(`${where}/`)) delete this.seen[w];
        this.waits.over(where);
        this.fell.delete(where);
        this.callBack(where);
    }
    /** Puts something where it can still be found. */
    async discard(what: string): Promise<void> {
        const away = this.o.discard ?? ((what: string): void => { const to = path.join(this.home.root, "gone"); fs.mkdirSync(to, { recursive: true }); fs.renameSync(what, path.join(to, `${path.basename(what)}-${Date.now()}`)); });
        // (something may hold it for a moment: a scanner that looks at all that's new, or what has just ended there)
        for (let left = 5; fs.existsSync(what); left--) try { return await away(what); } catch (err) { if (!left) throw err; await wait(400); }
    }

    // ---------- out on the desktop ----------

    private outside: Out;
    get out(): Out { return this.outside; }
    /** Out of the window: somebody, or a chat. at: where its feet go. Without that, it stays where it is, or goes wherever there's
     *  room. visit: only to say something. */
    takeOut(who: string, at: Point | null = null, visit = false): void {
        if (!this.isHere(who)) throw new Error(`There's nobody called "${who}" to take out.`);
        const was = this.outside[who], { x, y } = at ?? was ?? {}, to = x === undefined || y === undefined ? null : { x: Math.round(x), y: Math.round(y), ...(visit ? { visit } : {}) };
        if (was === undefined || (to && (was?.x !== to.x || was.y !== to.y || was.visit !== to.visit))) this.nowOut({ ...this.outside, [who]: to });
    }
    /** Back into the window. */
    callBack(who: string): void {
        const { [who]: was, ...others } = this.outside;
        if (was !== undefined) this.nowOut(others);
    }
    private nowOut(out: Out): void { this.outside = out; this.home.saveOut(out); this.tell({ type: "out", out }); }

    // ---------- rooms ----------

    open(r: { name: string } & Partial<Omit<RoomInfo, "id">>): string {
        const id = slug(r.name, (x) => this.rooms.has(x) || fs.existsSync(this.home.roomOf(x)));
        this.isFreeRoom(r.name.trim() || id);
        this.keep({ about: "", color: "#4E73D2", scene: "square", view: "chat", drawn: [], ...r, members: (r.members ?? []).filter((m) => this.all.has(m)), name: r.name.trim() || id, id });
        for (const m of this.room(id).members) this.introduce(id, m);
        return id;
    }
    /** All that an assistant can look like: with what extensions bring. */
    get bodies(): Bodies { return { ...BODIES, ...this.extensions.bodies }; }

    // (what's drawn is read again each time: whoever gave it, only what can be drawn gets into the room's file. And what an
    // extension brings is the room's from then on: it's still there when that isn't)
    private keep(x: RoomInfo): void { const r = { ...x, drawn: kept([...x.drawn, ...this.extensions.places.filter((d) => d.id === x.scene)].flatMap((d) => reads(d) ?? []), x.scene) }; this.rooms.set(r.id, r); this.home.saveRoom(r); this.tell({ type: "room", room: r }); }
    /** Whether a room could be called that. If not, that's thrown. */
    isFreeRoom(name: string): void { if (this.allRooms().some((r) => bare(r.name) === bare(name))) throw new Error(`There's a room called “${name}” already.`); }
    changeRoom(id: string, patch: Partial<Omit<RoomInfo, "id" | "members">>): void {
        const r = this.room(id);
        if (patch.name?.trim() && bare(patch.name) !== bare(r.name)) this.isFreeRoom(patch.name.trim());
        // (a page that it's shown with is in there from then on)
        if (patch.view?.startsWith(partOf(""))) this.extensions.inRoom(patch.view.slice(partOf("").length), id, true);
        if (patch.scene && patch.scene !== r.scene) this.sketches.delete(id);
        this.keep({ ...r, ...patch, name: patch.name?.trim() || r.name, members: r.members, id });
    }
    async closeRoom(id: string): Promise<void> {
        for (const m of this.room(id).members) { this.note(m, `The room "${id}" is gone.`); this.waits.over(m, this.waits.of(m).filter((w) => w.room === id).map((w) => w.id)); }
        await this.discard(this.home.roomOf(id));
        this.rooms.delete(id);
        this.sketches.delete(id);
        this.extensions.outOf(id);
        this.forget(roomKey(id));
        this.tell({ type: "room-gone", id });
    }
    join(room: string, who: string): void {
        const r = this.room(room), a = this.get(who);
        if (r.members.includes(who)) return;
        this.keep({ ...r, members: [...r.members, who] });
        this.add(roomKey(room), { at: Date.now(), from: "app", text: `${a.name} joined` });
        this.introduce(room, who);
    }
    leave(room: string, who: string): void {
        const r = this.room(room);
        if (!r.members.includes(who)) return;
        this.keep({ ...r, members: r.members.filter((m) => m !== who) });
        this.add(roomKey(room), { at: Date.now(), from: "app", text: `${this.name(who)} left` });
        this.note(who, `You aren't in the room "${room}" any more.`);
    }
    /** What was drawn for a room, and isn't behind it: that's what "the same, but by night" is about, until there's something else. */
    private sketches = new Map<string, Drawing>();
    /** Somebody wants something to be drawn for a room. That takes a while. The user sees it then, and says whether it goes there:
     *  unless they have already, or nothing is asked for that one. */
    async drawFor(who: string, room: string, words: string, agreed = false): Promise<void> {
        const says = (text: string): void => { this.add(who, { at: Date.now(), from: "app", text }); }, place = (): string => this.rooms.get(room)?.name ?? "";
        let d: Drawing;
        try { const { drawn, scene } = this.room(room); d = await this.draw(words, this.sketches.get(room) ?? drawn.find((x) => x.id === scene)); } catch (err) {
            const why = err instanceof Error ? err.message : String(err);
            if (agreed && this.isHere(who)) says(`The picture for ${place()} couldn't be drawn: ${why}`);
            return this.note(who, `What you asked to have drawn for the room "${room}" couldn't be: ${why}`);
        }
        if (!this.rooms.has(room) || !this.isHere(who)) return;
        this.sketches.set(room, d);
        if (agreed) this.putDrawn(room, d); else this.showsDrawn(who, room, d);
    }
    private putDrawn(room: string, d: Drawing, use = true): void { const r = this.room(room); this.changeRoom(room, { drawn: [...r.drawn, d], ...(use ? { scene: d.id } : {}) }); }
    /** What an assistant had drawn is there, and the user says whether it's used. */
    private showsDrawn(who: string, room: string, d: Drawing): void {
        const s = this.awake.get(who), place = this.rooms.get(room)?.name, what = `Put this behind ${place}`, put = (use = true): void => this.putDrawn(room, d, use);
        if (place === undefined) return;
        if (s?.free) { put(); this.add(who, { at: Date.now(), from: "app", text: "", asked: { what, detail: d.words, answer: "unasked", here: true } }); return this.note(who, `What you asked to have drawn is behind the room "${room}" now.`); }
        // (it fell asleep before it was drawn: there's nobody to ask, and it isn't lost)
        if (!s) { put(false); this.add(who, { at: Date.now(), from: "app", text: `“${d.name}” is drawn. It's among the pictures of ${place}, in its settings.` }); return; }
        s.ask({ kind: "change", what, detail: d.words, picture: { drawing: d, color: this.room(room).color }, always: false }, (said) => {
            if (said === "no") return this.note(who, `The user doesn't want what was drawn for the room "${room}". If they say what should be different, ask for it again with just that: what they've seen is known.`);
            if (!this.rooms.has(room)) return;
            put();
            this.note(who, `The user agreed: what was drawn is now behind the room "${room}". They see it when that room is shown as a place.`);
        }, { tool: DRAWN, args: { room, drawing: d } });
    }
    // Nobody else is told when somebody comes or goes: that would be a turn for each of them, to say nothing.
    private introduce(room: string, who: string): void {
        const r = this.room(room), others = r.members.filter((m) => m !== who).map(this.name);
        this.note(who, `You're now in the room "${room}"${r.about ? ` (${r.about})` : ""}, with the user${others.length ? ` and ${list(others)}` : ""}. Its last message is number ${this.log(roomKey(room)).last}. You don't need to say hello.`);
    }
    /** Something from Agorable, for somebody who's awake. */
    note(who: string, text: string): void {
        const f = notice(text);
        this.awake.get(who)?.deliver({ id: `note:${f.code}`, text: f.text, how: "push", proof: f.code });
    }

    // ---------- what's said ----------

    log(where: string): Log {
        const file = this.fileOf(where);
        let l = this.logs.get(file);
        if (!l) this.logs.set(file, l = new Log(file));
        return l;
    }
    /** Whose conversation that is, and which of them. (By its id alone, it's the one that an assistant is in) */
    private at(where: string): { id: string; chapter: string } {
        const id = whoseIs(where), chapter = where === id ? this.chapters.now(id) : where.slice(id.length + 1);
        if (where !== id && !this.chapters.has(id, chapter)) throw new Error("That conversation isn't there any more.");
        return { id, chapter };
    }
    /** What it's called for everybody else: that's only its id for the one that it's in. */
    private called(where: string): string { const id = whoseIs(where); return where !== id && this.chapters.now(id) === where.slice(id.length + 1) ? id : where; }
    add(where: string, line: Line): Line {
        const log = this.log(where), was = log.wrong, as = this.called(where);
        log.add(line);
        if (!where.includes(":")) { const { id, chapter } = this.at(where); if (this.chapters.said(id, chapter, line)) this.tell({ type: "chapters", who: id }); }
        this.tell({ type: "line", where: as, line });
        if (log.wrong && !was) this.tell({ type: "line", where: as, line: { at: Date.now(), from: "app", text: `This couldn't be written down: ${log.wrong}. It's here until Agorable is closed, and it's tried again.` } });
        return line;
    }
    /** Something to see in an assistant's own conversation, or in a chat. False: that's neither. */
    shown(who: string, text: string, shown: Shown): boolean {
        if (!this.isHere(who)) return false;
        this.add(who, { at: Date.now(), ...(isChat(who) ? { from: "it", id: randomUUID() } : { from: who, name: this.name(who) }), text, shown });
        return true;
    }
    /** What was said before the last lines, for whoever has that many already. */
    earlier(where: string, have: number): Line[] {
        if (where === AGORA) { const all = this.allSaid(have + SAID); return all.slice(0, Math.max(0, all.length - have)); }
        const l = this.log(where);
        while (l.lines.length < have + SHOWN && l.earlier()) { /* further back */ }
        const to = Math.max(0, l.lines.length - have);
        return l.lines.slice(Math.max(0, to - SHOWN), to);
    }
    private fileOf(where: string): string { return where === BETWEEN ? this.home.between : where.startsWith("room:") ? path.join(this.home.roomOf(where.slice(5)), "log.jsonl") : isChat(where) ? path.join(this.home.chatOf(where.slice(5)), "talk.jsonl") : this.chapters.file(this.at(where).id, this.at(where).chapter); }

    // ---------- the conversations of an assistant ----------

    /** All of them, the last one first. */
    chaptersOf(id: string): Promise<Chapter[]> { return this.chapters.list(this.get(id).id); }
    /** What the user calls one. */
    renameChapter(where: string, title: string): void {
        const { id, chapter } = this.at(where);
        if (title.trim() && this.chapters.keep(id, chapter, { title: title.trim(), worth: NAMED })) this.tell({ type: "chapters", who: id });
    }
    /** One of them goes where it can still be found. (By an assistant's id alone: all of them) */
    async dropChapter(where: string): Promise<void> {
        const id = this.get(whoseIs(where)).id, one = where === id ? null : this.at(where).chapter, folder = one === null ? this.home.chaptersOf(id) : this.chapters.folder(id, one), goes = (c?: string): boolean => c !== undefined && (one === null || c === one), here = goes(this.chapters.now(id)), s = this.awake.get(id);
        this.waits.over(id, this.waits.of(id).filter((w) => goes(w.chapter)).map((w) => w.id));
        if (s && goes(s.who.chapter)) { s.stop(); for (let left = 80; left && this.awake.get(id) === s; left--) await wait(50); }
        if (goes(this.fell.get(id)?.chapter)) this.fell.delete(id);
        for (const file of [...this.logs.keys()]) if (within(file, folder)) this.logs.delete(file);
        for (const w of Object.keys(this.seen)) if (w === id ? here : one === null ? whoseIs(w) === id : w === where) delete this.seen[w];
        this.home.saveSeen(this.seen);
        if (fs.existsSync(folder)) await this.discard(folder);
        if (one === null) this.chapters.forget(id); else this.chapters.drop(id, one);
        const gone = one === null ? id : chapterKey(id, one);
        if (here && !this.awake.has(id)) this.isIn(id);
        this.tell({ type: "chapters", who: id, gone });
        this.changed(id);
    }
    /** It's in that one from now on. */
    private enters(id: string, chapter: string): void {
        const was = this.chapters.now(id), where = chapterKey(id, chapter);
        if (was === chapter) return;
        const { [id]: seen = 0, [where]: its = Date.now() - 1, ...others } = this.seen;
        this.seen = { ...others, [id]: its };
        this.chapters.goTo(id, chapter);
        this.unreadIn(id, was, seen);
        this.home.saveSeen(this.seen);
        this.isIn(id);
    }
    private isIn(id: string): void { this.tell({ type: "chapter", who: id, chapter: this.chapters.now(id), lines: this.log(id).lines.slice(-SHOWN), unread: Object.fromEntries(Object.entries(this.unread()).filter(([w]) => whoseIs(w) === id)) }); }
    /** It isn't in that one any more, and what the user hasn't read there is still unread. seen: until when they have. */
    private unreadIn(id: string, chapter: string, seen: number): void {
        const where = chapterKey(id, chapter);
        if (chapter !== this.chapters.now(id) && this.chapters.get(id, chapter).at > seen && this.log(where).lines.some((l) => l.at > seen && isNews(id, l))) this.seen[where] = seen;
    }
    /** Goes on in one of them, or in the next one. say: what the user has to say there. Whoever's awake in another one puts that away first. */
    private takesUp(id: string, chapter: string | null, say: () => void): void {
        // (one that has just woken up with nothing to do yet is in a new one already)
        const s = this.awake.get(id), now = this.chapters.now(id), to = chapter ?? (s?.who.chapter === now && !this.chapters.get(id).title ? now : this.chapters.next(id)), fell = this.fell.get(id);
        this.enters(id, to);
        if (!s) this.back(id, say, fell?.chapter === to ? fell : undefined);
        else if (s.who.chapter !== to) { say(); this.putsAway(s); this.changed(id); }
        else { s.remains(); say(); }
    }
    /** It wakes up in the one that it's in: where it was, and when nobody has been awake there yet, with its memory. */
    private back(id: string, say: () => void = () => {}, was: Up & { at?: number } | null = this.upIn(id, this.chapters.now(id))): void {
        const { woke, at } = this.chapters.get(id);
        this.rise(id, { say, was, ...(woke && was?.at === undefined ? { since: at } : {}) });
    }
    /** Whether the user has said something in there that it hasn't read. */
    private owes(id: string): boolean { return this.waits.of(id).some((w) => w.direct && w.chapter === this.chapters.now(id)); }
    /** It writes down what matters, and ends. (With nothing said in it yet, there's nothing to write) */
    private putsAway(s: Session): void {
        const f = notice(AWAY);
        setTimeout(() => { if (this.awake.get(s.who.id) === s && s.who.chapter !== this.chapters.now(s.who.id)) s.stop(); }, PUTS).unref();
        if (!s.turns && !s.working) s.stop(); else s.parts({ id: `note:${f.code}`, text: f.text, how: "push", proof: f.code });
    }
    /** What was said last with somebody, in whichever of their conversations. most: of how many of those. */
    lastOf(id: string, many: number, is: (l: Line) => boolean = isSaid, most = Infinity): Line[] { return this.lastIn(id, many, is, most).map(({ l }) => l); }
    private lastIn(id: string, many: number, is: (l: Line) => boolean, most = Infinity): { where: string; l: Line }[] {
        const out: { where: string; l: Line }[] = [];
        for (const chapter of this.chapters.ids(id).reverse().slice(0, most)) {
            const where = chapterKey(id, chapter), log = this.log(where);
            while (log.lines.filter(is).length < many && log.earlier()) { /* further back */ }
            out.push(...log.lines.filter(is).slice(-many).map((l) => ({ where, l })));
            if (out.length >= many) break;
        }
        return out.sort((a, b) => a.l.at - b.l.at).slice(-many);
    }

    /** The same of all of them together, as it's told in the Agora. */
    private allSaid(many: number): Line[] {
        return [...this.all.keys()].flatMap((id) => this.lastIn(id, many, (l) => !!inAgora(id, id, l)).flatMap(({ where, l }) => inAgora(id, where, l) ?? [])).sort((a, b) => a.at - b.at).slice(-many);
    }

    // ---------- finding it again ----------

    private looked = 0;
    /** What was said with those words in it, what was said last first: everywhere, or in one conversation. */
    search(text: string, { where, before }: { where?: string; before?: number } = {}): Promise<Hit[]> {
        // (for what's in the box now: whatever was looked for before that is dropped. And what one of them has written to somebody who's asleep
        // isn't in any of their conversations yet)
        const mine = ++this.looked, late = new Set(where ? [] : [...this.all.keys()].flatMap((id) => this.home.mail(id).flatMap((m) => (m.late ? `${m.at} ${id}` : []))));
        return find([...this.places(where ? [where] : null), ...(late.size ? [{ where: BETWEEN, file: this.fileOf(BETWEEN), only: (l: Line) => late.has(`${l.at} ${l.to}`) }] : [])], text, { many: 30, ...(before ? { before } : {}), over: () => this.looked !== mine });
    }
    places(only: string[] | null = null): Place[] {
        return (only ?? [...this.all.keys(), ...[...this.rooms.keys()].map(roomKey), ...this.chats.keys()]).flatMap((at) => {
            const id = whoseIs(at);
            return this.all.has(id) ? this.chapters.ids(id).map((c) => ({ where: this.called(chapterKey(id, c)), file: this.chapters.file(id, c) })) : [{ where: at, file: this.fileOf(at) }];
        });
    }
    /** What was said around a place in there: some of what comes before, and what follows. Or only one of both, to go on. */
    part(where: string, at: number, way: "around" | "before" | "after" = "around"): Part {
        const log = this.log(where), before = way === "after" ? null : log.page(at, way === "before" ? SHOWN : 60, true), after = way === "before" ? null : log.page(at, way === "after" ? SHOWN : 140, false), from = (before ?? after)!.from, to = (after ?? before)!.to;
        return { lines: [...(before?.lines ?? []), ...(after?.lines ?? [])], from, to, first: from === 0, last: to >= log.size };
    }
    private knows: { at: number; all: Known[] } | null = null;
    /** Whose job that sounds like, if it's clearly somebody's. */
    suits(text: string): string | null {
        if (!this.knows || Date.now() - this.knows.at > 60_000) this.knows = { at: Date.now(), all: [...this.all.values()].map((a) => ({ a, told: this.lastOf(a.id, 150, (l) => l.from === "you", 8).map((l) => l.text), notes: this.home.notes(a.id) })) };
        return suits(text, this.knows.all.flatMap(({ a, ...x }) => { const now = this.all.get(a.id); return now ? [{ a: now, ...x }] : []; }));
    }
    /** What was found, as an assistant is told: others wrote that, so it comes between two lines with a code. */
    private tells(me: string, words: string, hits: Hit[], many: number): string {
        if (!hits.length) return `Nothing was said there with “${words}” in it. Words are looked for from their beginning, and all of them have to be in the same message: try with fewer, or others.`;
        const where = (h: Hit): string => (h.where === me ? (isChat(me) ? "here" : "in your conversation with the user") : whoseIs(h.where) === me ? "in another conversation of yours with the user" : h.where.startsWith("room:") ? `in the room "${h.where.slice(5)}", message ${h.n}` : isChat(h.where) ? `in the user's chat ${this.name(h.where)}` : `between the user and ${this.name(whoseIs(h.where))}`);
        const who = (h: Hit): string => (h.from === "you" ? "The user" : h.from === me ? "You" : h.from === "it" ? "The AI" : h.name ?? this.name(h.from));
        return `${frame(`What was said with “${words}” in it, the last first`, "those who said it", hits.map((h) => `- ${who(h)}, ${where(h)}${written(h.at) || ", just now"}: ${h.text}`).join("\n")).text}${hits.length === many ? "\nThere's more, said before that: another word would narrow it down." : ""}`;
    }
    /** For an assistant that looks everywhere, once the user has said yes. (What others have written to each other isn't for it) */
    async findFor(me: string, words: string, only: string[] | null = null): Promise<string> { return this.tells(me, words, await find(this.places(only), words, { many: 20, reader: me }), 20); }

    /** The user has read what's there. */
    read(at: string): void {
        const where = this.called(at), last = this.log(where).lines.at(-1)?.at ?? 0, earlier = whoseIs(where) !== where;
        // (of those that somebody isn't in any more, only the ones with something unread are in there)
        if (earlier ? !(where in this.seen) : (this.seen[where] ?? 0) >= last) return;
        if (earlier) delete this.seen[where]; else this.seen[where] = last;
        this.home.saveSeen(this.seen);
        this.tell({ type: "read", where });
    }
    /** How many lines the user hasn't read, where there are any. */
    unread(): Record<string, number> {
        const earlier = Object.keys(this.seen).filter((w) => this.all.has(whoseIs(w)) && whoseIs(w) !== w && this.chapters.has(whoseIs(w), w.slice(whoseIs(w).length + 1)));
        const all = [...this.all.keys(), ...earlier, ...[...this.rooms.keys()].map(roomKey), ...this.chats.recent(), BETWEEN].map((w) => [w, this.log(w).lines.filter((l) => l.at > (this.seen[w] ?? 0) && isNews(w, l)).length] as const);
        return Object.fromEntries(all.filter(([, n]) => n));
    }
    /** Starts a room again from nothing, or what assistants wrote to each other. What was said is kept next to it, until the user wants it
     *  back, or gone. The numbers of a room go on: an assistant may remember the last one. */
    clear(where: string): void {
        if (where !== BETWEEN) this.room(where.slice("room:".length));
        const at = Date.now(), { file, last, lines } = this.log(where);
        if (lines.every((l) => l.cleared !== undefined)) return;
        fs.renameSync(file, besides(file, at));
        this.logs.delete(file);
        this.log(where).add({ at, from: "app", cleared: last, kept: true, text: "Cleared" });
        this.isOther(where);
        this.read(where);
    }
    /** What was cleared there is back, before all that was said since. */
    bringBack(where: string): void {
        const { file, line, since } = this.wasCleared(where), its = besides(file, line.at);
        this.holds(where, [fs.readFileSync(its), since]);
        fs.rmSync(its, { force: true });
    }
    /** Or nobody wants it any more. */
    async dropCleared(where: string): Promise<void> {
        const { file, line: { kept: _, ...line }, since } = this.wasCleared(where);
        this.holds(where, [Buffer.from(`${JSON.stringify(line)}\n`), since]);
        await this.discard(besides(file, line.at));
    }
    /** Whether there's something to bring back, and whether anything was said since. */
    hasCleared(where: string): "only" | "since" | null { try { return this.wasCleared(where).since.length ? "since" : "only"; } catch { return null; } }
    private wasCleared(where: string): { file: string; line: Line; since: Buffer } {
        const log = this.log(where), { file } = log;
        log.save();
        if (log.wrong) throw new Error(log.wrong);
        const all = fs.existsSync(file) ? fs.readFileSync(file) : Buffer.alloc(0), end = all.indexOf(10) + 1, line = end ? JSON.parse(all.toString("utf8", 0, end)) as Line : null;
        if (!line?.kept || !fs.existsSync(besides(file, line.at))) throw new Error("There's nothing to bring back.");
        return { file, line, since: all.subarray(end) };
    }
    private holds(where: string, all: Buffer[]): void {
        const { file } = this.log(where);
        write(file, Buffer.concat(all));
        this.logs.delete(file);
        this.isOther(where);
    }
    private isOther(where: string): void { this.tell({ type: "cleared", where, lines: this.log(where).lines.slice(-SHOWN) }); }
    /** Keeps something that the user pasted, so that it can be given as a file. */
    keepFile(name: string, bytes: Uint8Array): string { return this.home.keep(name, bytes); }

    /** The user asks something, to nobody in particular. */
    begins(text: string, files: string[] = [], on: Partial<Runs> & { shell?: string } = {}, pasted: string[] = []): string { return this.chats.begin(text, files, on, pasted); }
    /** They're about to. */
    getReady(on: Partial<Runs> = {}): void { this.chats.ready(on); }
    changeChat(id: string, patch: Parameters<Chats["change"]>[1]): void { this.chats.change(id, patch); }
    /** What that chat would be as an assistant. */
    draft(id: string): Promise<Draft> { return this.chats.draft(id); }
    dropChat(id: string): Promise<void> { return this.chats.drop(id); }

    /** The user writes to an assistant, or in a chat. If it's asleep, that wakes it up. pasted: which parts of it they have from
     *  somewhere else. In one of its conversations, it goes on with that one. Without one of those, whoever's awake is in the middle of one,
     *  and whoever's asleep begins another. anew: it does that in any case. */
    write(where: string, text: string, files: string[] = [], pasted: string[] = [], anew = false): void {
        if (isChat(where)) return this.chats.write(where.slice(5), text, files, pasted);
        const { id, chapter } = this.at(where), words = plain(text).trim();
        this.get(id);
        if (!words && !files.length) return;
        // (somebody who's about to begin another one is as good as there. Unless the user has gone back to this one: then that isn't wanted
        // any more)
        const next = anew || where === id && (this.awake.has(id) ? this.anew.has(id) : !this.fell.has(id));
        if (!next) this.anew.delete(id);
        this.takesUp(id, next ? null : chapter, () => {
            const line = this.add(id, { at: Date.now(), from: "you", text: words, id: randomUUID(), ...(files.length ? { files } : {}) });
            this.gives(id, { id: line.id!, text: withFiles(line.text, files), direct: true, pasted });
        });
    }

    /** Somebody else writes to an assistant, in private. That waits until it's awake, and wakes nobody up. */
    post(to: string, m: Omit<Mail, "id" | "at">): string {
        const s = this.awake.get(to), mail: Mail = { id: randomUUID(), at: Date.now(), ...m, text: plain(m.text), ...(s ? {} : { late: true }) };
        this.home.saveMail(to, [...this.home.mail(to), mail]);
        if (s) this.add(this.mine(s), letter(mail));
        this.passed(mail, to, this.name(to));
        if (s) this.bring(s, mail); else this.changed(to);
        return mail.id;
    }
    /** What one of them has written to another one: the user can follow all of that in one place. (They aren't told, and can't get at it) */
    private passed({ at, from, name, text, files }: Omit<Mail, "id">, to: string, whom: string): void {
        this.add(BETWEEN, { at, n: this.log(BETWEEN).last + 1, from, name, to, whom, text, ...(files?.length ? { files } : {}) });
    }
    private arrivals = new Map<string, () => void>();
    /** Whether that private message is read before long. */
    arrives(id: string, ms: number): Promise<boolean> {
        return new Promise((done) => { const late = setTimeout(() => { this.arrivals.delete(id); done(false); }, ms); this.arrivals.set(id, () => { clearTimeout(late); this.arrivals.delete(id); done(true); }); });
    }
    private bring(s: Session, m: Mail): void {
        const f = frame(`${m.wake ? "What you were woken up for" : "A message for you alone"}${written(m.at)}`, `${m.name}${m.from.includes(":") ? "" : ` (id: ${m.from})`}, ${what(m.from)}, NOT the user`, withFiles(m.text, m.files));
        s.deliver({ id: `mail:${m.id}`, text: f.text, how: "push", proof: f.code });
    }

    /** The user speaks in a room. Those who are awake read it. */
    speak(room: string, text: string, to: string | null = null, files: string[] = [], pasted: string[] = []): void {
        const r = this.room(room), words = plain(text).trim();
        if (!words && !files.length) return;
        const line = this.number(r, { at: Date.now(), from: "you", text: words, ...(files.length ? { files } : {}), ...(to && r.members.includes(to) ? { to } : {}) }, pasted);
        // Whoever is named and asleep hasn't heard it, and the user may think it has.
        const up = r.members.filter((m) => this.awake.has(m)), missed = this.named(r, line).filter((m) => !up.includes(m)), nobody = r.members.length > 0 && !up.length;
        if (missed.length) this.add(roomKey(room), { at: Date.now(), from: "app", wake: missed, text: `${list(missed.map(this.name))} ${missed.length > 1 ? "are" : "is"} asleep` });
        else if (nobody) this.add(roomKey(room), { at: Date.now(), from: "app", wake: r.members.slice(0, 3), text: "Everybody's asleep" });
    }
    /** Whom that's for, among those who are in there. */
    private named(r: RoomInfo, line: Line): string[] { return r.members.filter((m) => m === line.to || (!line.to && new RegExp(`(?<![\\p{L}\\p{N}])${this.name(m).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(line.text))); }
    /** It isn't awake any more, and the user has said something in a room that it hasn't read. They're told, unless it was for others. */
    private unheard(id: string, is: string): void {
        for (const room of new Set(this.waits.of(id).flatMap((w) => w.room ?? []))) {
            const r = this.rooms.get(room), n = Number(this.waits.of(id).findLast((w) => w.room === room)!.id.split(":")[1]), line = r && this.log(roomKey(room)).from(n)[0];
            if (r && line && (this.named(r, line).includes(id) || !r.members.some((m) => this.awake.has(m)))) this.add(roomKey(room), { at: Date.now(), from: "app", wake: [id], text: `${this.name(id)} ${is} without reading your last message` });
        }
    }
    number(r: RoomInfo, line: Omit<Line, "n">, pasted: string[] = []): Line {
        const key = roomKey(r.id), done = this.add(key, { n: this.log(key).last + 1, ...line, text: plain(line.text) });
        for (const m of r.members) if (m !== line.from) this.hand(r, done, m, pasted);
        return done;
    }
    /** Gives somebody a message of a room, if it's awake. */
    private hand(r: RoomInfo, line: Line, who: string, pasted: string[] = []): void {
        const f = frameRoom(r, line, this.name), what = { id: `${r.id}:${line.n}`, text: f.text, proof: f.code };
        if (!this.awake.has(who)) return;
        if (line.from === "you") this.gives(who, { ...what, room: r.id, pasted }); else this.awake.get(who)!.deliver({ ...what, how: "push" });
    }
    /** It has found that by itself. */
    private hasFound(s: Session, r: RoomInfo, lines: Line[]): void { const ids = lines.map((l) => `${r.id}:${l.n}`); s.forget(ids); this.waits.over(s.who.id, ids); }
    /** Wakes somebody up for what was just said in a room. */
    callIn(room: string, who: string): void {
        const r = this.room(room), log = this.log(roomKey(room)), last = log.lines.findLast((l) => l.from === "you" && l.n);
        if (this.awake.has(who) || !r.members.includes(who)) return;
        const waits = this.waits.of(who).some((w) => w.id === `${room}:${last?.n}`);
        this.rise(who);
        if (last && !waits) this.hand(r, last, who);
    }

    // ---------- awake and asleep ----------

    /** Starts a program in a terminal, for an assistant or for a chat. What's in the way of that is thrown. config: where it has its
     *  settings, for one that goes on with something that's only there. */
    begin(where: string, still: Stayed | null, x: { called: string; folder: string | null; harness: string; config?: string | null | undefined; permissions: Permissions; falls?: number | undefined; chapter?: string; start: Pick<Start, "name" | "model" | "effort" | "chat" | "options" | "env" | "ownMemory" | "connectors" | "own" | "run" | "resume" | "instructions"> & { from?: From | null } }, doors: Doors): Session {
        const harness = this.runners.find((h) => h.info.id === x.harness), cwd = x.folder ?? x.start.own;
        if (!harness) throw new Error(this.gone(x.harness));
        if (!still && !this.uses(x.harness) && !lentOf(x.start.model)) throw new Error(this.unused(x.harness));
        if (!still && this.found.find((f) => f.id === x.harness)?.version == null) throw new Error(`${harness.info.program} isn't on this computer.`);
        if (!still && !fs.existsSync(cwd)) throw new Error(`The folder ${cwd} is gone.`);
        const env = { ...this.startedWith(harness.info, x.config), ...x.start.env };
        const mute = !still && harness.mutes?.({ cwd, env: { ...process.env, ...env } });
        if (mute) throw new Error(`Agorable needs ${harness.info.program}'s hooks, and “${mute.setting}” turns them off in ${mute.file}${mute.managed ? " (set by whoever manages this computer)" : ""}.`);
        const lent = still ? null : this.sources.lent(x.start.model, harness.asks ?? [], this.url), { model, effort } = x.start, permissions = this.asks({ ...x, model }), chosen = { harness: x.harness, model, effort, permissions }, trusts = (): boolean => !x.folder || this.home.trusts(x.folder);
        // (one that goes on where it was would stay on the model that it had then, whatever the program is set up for by now)
        const same = x.start.resume && model === "default" ? { ...this.choice(where), ...chosen } : null, on = same ? { model: this.startsAs(same), effort: effort ?? this.comesTo(same).effort } : { model, effort: this.strength(x.harness, chosen) };
        const has = this.serversOf(where), bin = this.o.bin ?? path.join(this.o.resources, "bin");
        const its = still ? still.lent : lent ? x.start.model : null, start = (key: string): ReturnType<Harness["launch"]> => harness.launch({ ...x.start, ...on, lent, trusted: trusts(), env, permissions, servers: this.servers.given(has, { url: this.url, key, bin }), there: () => (x.folder && trusts() ? givenIn(cwd, env) : []), reads: [this.home.files, this.extensions.dir, ...(isChat(where) && where !== AHEAD ? [this.home.chatOf(where.slice(5))] : [])], guarded: [...this.home.guarded, ...this.installed.guarded, ...this.configs.guarded(x.harness), ...(x.start.chat ? this.steers(cwd) : this.home.recordsOf(where))], hidden: [...this.home.hidden, ...this.configs.hidden(x.harness)], cwd, keeps: this.home.programOf(harness.info.id), bin, url: this.url, key, tools: () => this.toolsOf(where) });
        const hears: Doors = { ...doors, signed: () => void this.models.ask(x.harness), runs: (on) => { if (on.model && x.start.model === "default" && !x.start.resume && !x.start.env[harness.info.config ?? ""]) this.models.learns(x.harness, { model: on.model, effort: on.effort ?? null }); doors.runs?.(on); } };
        let noted: string | null = null;
        const keeps = (is: Kept | null): void => {
            const up: Up = { ...s.up, ...(x.falls ? { falls: x.falls } : {}) }, now = is && s.who.id !== chatKey("") ? JSON.stringify({ as: STAYED, where: s.who.id, harness: x.harness, lent: its, run: x.start.run, up, is } satisfies Stayed) : null;
            if (now !== noted) this.o.terminals.note(s.key, noted = now, is?.heard);
        };
        const s: Session = new Session({ id: where, folder: x.folder, ...(x.chapter === undefined ? {} : { chapter: x.chapter }) }, harness, this.o.terminals, start, { chosen, servers: this.servedTo(where), trusted: trusts(), trust: () => this.home.trust(cwd), tools: () => this.toolsOf(where), talk: x.start.resume, from: x.start.from ?? null, was: still?.is ?? null }, { brings: (from, size) => this.brings(x.chapter === undefined ? where : chapterKey(where, x.chapter), from, { harness: x.harness, model: x.start.model }, size), ...!its ? hears : { ...doors, trouble: () => { const b = this.borrows.get(s.key); return b?.wrong ? { text: b.wrong, starts: b.starts ?? null } : null; }, over: (...how) => { this.borrows.delete(s.key); doors.over(...how); } }, keeps });
        if (its) this.borrows.set(s.key, { model: its, wrong: null });
        this.awake.set(where, s);
        return s;
    }

    /** What would tell whoever works in that folder what to do, or have their program run something. All chats work in the same one, so
     *  none of them may write that there. */
    private steers(folder: string): string[] {
        const set = setupIn(folder);
        return [...set, ...[...new Set(this.runners.flatMap((h) => h.reads))].map((f) => path.join(folder, f)).filter((f) => !set.some((s) => within(f, s)))];
    }

    /** Of one that the user hasn't set up, or has removed. */
    private unused(program: string): string { return `${this.nameOf(program) ?? program} isn't set up.`; }
    /** Who runs on one of those, or on a model that comes from there. */
    needs(programs: string[], from?: string[]): Assistant[] { return [...this.all.values()].filter((p) => isOn(p, programs, from)); }
    /** What became of a program that an extension brought. */
    private gone(program: string): string {
        const e = this.extensions.list().find((x) => x.id === program);
        return e?.on && e.wrong ? `“${e.name}” doesn't work: ${e.wrong}` : `The extension “${e?.name ?? program}” is ${e ? "off" : "gone"}.`;
    }

    /** With nobody writing to it: it does what it has to do when it starts, if there's anything. */
    wake(id: string): void { this.rise(id, { begin: true }); }

    /** Starts the program behind an assistant. Always something that somebody does: nothing else wakes one up. If it can't
     *  be started, that's said in its conversation, after what `say` has to add there. was: it goes on where it was. Null: it begins
     *  from its memory, and that's another conversation. back: it was only gone for a second, which is nobody's business. tries: how many
     *  times that didn't work. instead: it's told what was said, because its program can't go on with that. still: it runs already, and nobody
     *  notices anything. since: it slept since then, and the user has come back to that conversation. */
    rise(id: string, { say = () => {}, begin = false, still = null, was: its = still?.up ?? this.fell.get(id) ?? null, back = false, tries = 0, instead = null, since = null }: { say?: () => void; begin?: boolean; still?: Stayed | null; was?: Up & { at?: number } | null; back?: boolean; tries?: number; instead?: Up | null; since?: number | null } = {}): Session | null {
        const a = this.get(id), before = this.awake.get(id), was = its && !still ? goingOn(its, a.harness) : its, moved = was !== its, goes = !!(was?.talk || was?.from);
        if (before) return before;
        const chapter = its ? its.chapter ?? this.chapters.now(id) : this.chapters.next(id), where = chapterKey(id, chapter), { title, worth } = this.chapters.get(id, chapter);
        // (one that has never stopped may still have to put another one away)
        if (!still) this.enters(id, chapter);
        // (and nothing is moved around for somebody who's in the middle of something)
        if (!goes && !still) try { this.settles(id); } catch { /* the next time, then */ }
        if (!still && this.whereIs(was) === undefined) try { this.follows(a); } catch (err) { console.error(err); }
        const own = this.home.folderOf(id), run = path.join(this.home.run, id), others = [...this.all.values()].filter((o) => o.id !== id);
        const words = instructions(a, { own, memory: this.home.memoryOf(id), others, guide: path.join(this.extensions.dir, "GUIDE.md"), rooms: this.roomsOf(id).map((room) => ({ room, last: this.log(roomKey(room.id)).last, others: others.filter((o) => room.members.includes(o.id)) })) });
        let s: Session;
        try {
            s = this.begin(id, still, {
                called: a.name, folder: a.folder, harness: still?.harness ?? a.harness, config: this.whereIs(was), permissions: a.permissions ?? this.kept.permissions, falls: was?.falls, chapter,
                // (it finds its own words for what this is about. But not for what it's told of it, or when the user has)
                start: { name: was?.from || worth === NAMED ? title : null, model: a.model, effort: a.effort, chat: false, own, options: split(a.options), env: a.env, ownMemory: a.ownMemory, connectors: a.connectors, run, resume: was?.talk ?? null, from: was?.from ?? null, instructions: words },
            }, {
                changed: () => this.changed(id),
                data: (d, whole) => this.shows(id, d, whole),
                // The user wrote to it, and it only answered in its terminal. That happens, and shouldn't be lost.
                done: (last, did, owed) => { if (owed && last.trim() && last.trim() !== ".") this.add(where, { at: Date.now(), from: id, name: this.name(id), text: last.trim(), quiet: true, ...(did.length ? { did } : {}) }); },
                got: (ids) => this.hasRead(id, ids),
                missed: (letters) => this.hasMissed(id, letters),
                titled: (title) => { if (this.chapters.get(id, chapter).worth <= FOUND && bare(title) !== bare(a.name) && this.chapters.keep(id, chapter, { title, worth: FOUND })) this.tell({ type: "chapters", who: id }); },
                failed: (why, starts) => { this.add(where, { at: Date.now(), from: "app", text: why, ...(starts ? { starts } : {}) }); },
                refused: (what) => this.note(id, refused(what)),
                blocked: (what, detail, reason) => { this.add(where, { at: Date.now(), from: "app", text: reason, asked: { what, detail, answer: "blocked" } }); },
                // (what's chosen in its terminal is on its card then)
                runs: (on) => { if (!on.chosen || !on.model || lentOf(this.get(id).model)) return; const now = { model: this.startsAs({ ...this.get(id), model: on.model }), effort: on.effort ?? null }; s.chosen = { ...s.chosen, ...now }; this.change(id, now); },
                over: (why, left, again, back) => {
                    if (this.awake.get(id) !== s) return;
                    this.awake.delete(id);
                    fs.rmSync(run, { recursive: true, force: true });
                    if (!this.all.has(id)) return;
                    this.keepsUp(s);
                    const anew = this.anew.delete(id), moved = this.chapters.now(id) !== chapter, waits = this.waits.in(id, chapter), unread = waits.some((w) => w.direct), wakes = again && unread && !anew;
                    if (this.closing) { this.add(where, { at: Date.now(), from: "app", turn: "down", text: "Agorable was closed" }); return this.changed(id); }
                    // (the user is in another one by now, and that's where it wakes up. What they have said in this one is still for it)
                    if (moved) {
                        this.add(where, { at: Date.now(), from: "app", turn: "down", text: unread ? "Went to sleep without reading your last message" : "Went to sleep" });
                        if (this.owes(id)) this.back(id); else { this.unheard(id, "went to sleep"); this.changed(id); }
                        return;
                    }
                    // (one that never got as far as listening: what it was to go on with may be gone. But its program may also be in the
                    // middle of an update, so it's tried a few times before it's only told what was said. And what it was at is only
                    // forgotten when that works)
                    if (why && !s.listened && was?.talk && !anew) {
                        const later = isGone(why) ? undefined : ONCE_MORE[tries];
                        this.fell.set(id, was);
                        if (later === undefined) this.rise(id, { begin: a.always, was: this.retells({ ...was, chapter }), instead: was });
                        else { this.changed(id); setTimeout(() => { if (!this.closing && this.all.has(id) && !this.awake.has(id) && this.chapters.now(id) === chapter) this.rise(id, { begin, was, back: true, tries: tries + 1, since }); }, later).unref(); }
                        return;
                    }
                    // (what it was at may be what ends it. But one that never listened hasn't been told yet where it was: another program
                    // can still go on with that)
                    if (why && !s.listened && instead) this.falls(id, instead);
                    else if (why && !anew) { const { from, ...up } = s.up, falls = s.turns ? 1 : (was?.falls ?? 0) + 1, ends = falls > 1; this.falls(id, { ...(falls === 2 && up.talk ? this.retells(up) : { ...up, ...(ends ? { talk: null } : {}), ...(from && !(ends && s.listened) ? { from } : {}) }), busy: s.working, falls }); }
                    if (!back || anew) this.add(where, { at: Date.now(), from: "app", turn: "down", text: why ? `${why.replace(/[^.!?…”]$/, "$&.")}${unread ? " It hasn't read your last message." : ""}` : unread && !wakes && (anew || !back) ? "Went to sleep without reading your last message" : "Went to sleep" });
                    if (!back && !wakes) this.unheard(id, why ? "ended" : "went to sleep");
                    // (whoever puts it to sleep, or begins again, doesn't want it to come back to that the next time)
                    if (!back && !wakes && !why) this.waits.over(id, waits.map((w) => w.id)); else if (anew) this.waits.over(id, waits.filter((w) => w.chapter).map((w) => w.id));
                    this.changed(id);
                    // (the user wrote to it while it was going to sleep: that's the same as waking it up)
                    if (!back && !wakes) return;
                    // (one that's only started again has heard nothing yet: all that was on its way is still for it, and it goes on with
                    // what it was to go on with. On another program it's told what happened, unless the user wants it to begin from its memory)
                    const { behind: ended = [], ...up } = s.up, next = this.rise(id, anew ? { was: null } : { was: { ...up, busy: false, ...(s.on === this.get(id).harness ? {} : { behind: ended }) }, back });
                    if (back) for (const l of left) if (l.how === "push" && !l.id.startsWith("mail:")) next?.deliver(l);
                },
            });
        } catch (err) {
            // (it isn't lost: there may be another program that can go on with it)
            if (was && goes) this.falls(id, was);
            say();
            this.add(where, { at: Date.now(), from: "app", text: err instanceof Error ? err.message : String(err) });
            this.changed(id);
            return null;
        }
        const first = begin && !goes && a.first.trim();
        this.fell.delete(id);
        // (what came while it slept is a part of the conversation in which it reads it)
        const mail = this.home.mail(id);
        for (const m of mail) if (m.late) this.add(where, letter(m));
        if (mail.some((m) => m.late)) this.home.saveMail(id, mail.map(({ late: _, ...m }) => m));
        // (that it woke up is there already when it has to be told)
        if (!back && !still) this.add(where, { at: Date.now(), from: "app", ...(instead ? { text: `${s.program} couldn't go on with this by itself, so it's told what was said` } : { turn: "up", text: first ? `Woke up: ${first}` : "Woke up" }) });
        if (back && moved) this.add(where, { at: Date.now(), from: "app", text: `Goes on with ${this.modelOf(a)}` });
        for (const m of this.home.mail(id)) if (!s.knows(`mail:${m.id}`)) this.bring(s, m);
        if (first) this.waits.over(id, this.waits.of(id).filter((w) => w.id.startsWith("first:")).map((w) => w.id));
        s.slept = still ? s.slept : since;
        this.hands(id, s);
        say();
        // (an Agorable from before has left it on its way to another one)
        if (still && chapter !== this.chapters.now(id)) this.putsAway(s);
        const cut = !still && goes && was && since === null && !this.waits.in(id, chapter).length && cutShort(was.at === undefined ? "Agorable was restarted" : "Your program ended", was);
        if (cut) this.note(id, cut);
        if (first) this.gives(id, { id: `first:${s.key}`, text: toDo(first), proof: first });
        this.changed(id);
        return s;
    }
    /** That's all for now: it writes down what matters, and goes to sleep by itself. */
    rest(id: string): void { this.note(id, REST); }
    /** At once, whatever it was doing. */
    stop(id: string): void { this.awake.get(id)?.stop(); }
    interrupt(id: string): void { this.awake.get(id)?.interrupt(); }
    again(id: string): void { this.awake.get(id)?.again(); }
    /** The user signs in to the program it runs on, in its terminal. */
    signIn(id: string): void { void this.awake.get(id)?.signIn(); }

    /** a: for a question with options of its own, the number of the one that was picked. */
    answer(id: string, ask: string, a: Answer | number): void {
        const q = this.awake.get(id)?.answer(ask, a);
        if (!q || q.kind === "wake" || !this.isHere(id)) return;
        this.add(this.awake.has(id) ? this.mine(this.awake.get(id)!) : id, { at: Date.now(), from: "app", text: "", asked: { ...told(q), ...(typeof a === "number" ? { answer: "yes", chose: q.options?.[a]?.split("\n")[0] ?? "" } : { answer: a }) } });
    }

    /** How much it wrote down, and when it last did. */
    memory(id: string): { files: number; at: number } { return this.written.sum(this.get(id).id); }
    /** What's in there, and one of its files, for the user to look at. */
    leaves(id: string): Leaf[] { return this.written.leaves(this.get(id).id); }
    leaf(id: string, at: string): LeafText { return this.written.leaf(this.get(id).id, at); }

    // ---------- its terminal ----------

    /** Shows a terminal: what's on its screen comes first (whole), then what follows. data null: it isn't looked at any more. id null:
     *  none of them is. */
    watch(id: string | null, data: ((d: string, whole: boolean) => void) | null = () => {}): void {
        for (const was of id === null ? [...this.watched.keys()] : [id]) if (this.watched.delete(was)) (this.awake.get(was) ?? this.signing.terminal(was))?.watch(false);
        if (id === null || !data) return;
        this.watched.set(id, data);
        (this.awake.get(id) ?? this.signing.terminal(id))?.watch(true);
    }
    isShown(id: string): boolean { return this.watched.has(id); }
    /** Something came out of that terminal. */
    shows(id: string, data: string, whole: boolean): void { this.watched.get(id)?.(data, whole); }
    size(id: string, cols: number, rows: number): void { (this.awake.get(id) ?? this.signing.terminal(id))?.size(cols, rows); }
    input(id: string, data: string): void { const s = this.awake.get(id); if (s) s.input(data); else this.signing.terminal(id)?.write(data); }

    // ---------- what assistants do ----------

    /** The conversation that its program is in. */
    private mine(s: Session): string { return s.who.chapter === undefined ? s.who.id : chapterKey(s.who.id, s.who.chapter); }
    private call(s: Session, tool: string, args: Record<string, unknown>): Result | Promise<Result> {
        const me = s.who.id, chat = isChat(me), text = typeof args.text === "string" ? args.text.trim() : "", files = Array.isArray(args.files) ? args.files.map(String) : [], more = files.length ? { files } : {};
        // (one that isn't there is no reason not to say it)
        const mood = moodOf(args.mood), felt = mood ? { mood } : {}, faceless = args.mood && !mood ? ` There's no mood "${String(args.mood)}", so it went without one. There's ${MOODS.join(", ")}.` : "";
        const lost = ["say", "post", "send"].includes(tool) ? files.find((f) => !path.isAbsolute(f) || !fs.existsSync(f)) : undefined;
        if (lost !== undefined) return no(`Nothing was sent: there's no file "${lost}". Give full paths.`);
        if (chat && TOOLS.some((t) => t.name === tool) && !CHAT_TOOLS.some((t) => t.name === tool)) return no("That's for assistants. You're a chat: the user reads what you write, and there's nobody else here.");
        const room = (): RoomInfo | null => this.roomNamed(args.room, this.roomsOf(me));
        // (now and then one of them says the very same thing again right away, as if it hadn't been told that it was said)
        const again = (last?: Line): boolean => !!last && last.from === me && last.text === plain(text) && String(last.files ?? []) === String(files) && Date.now() - last.at < 60_000;
        const noRoom = (): Result => { const mine = this.roomsOf(me).map((r) => `"${r.id}"`); return no(`You aren't in a room called "${String(args.room ?? "")}". ${mine.length ? `Yours: ${mine.join(", ")}.` : "You aren't in any room."}`); };
        switch (tool) {
            case "say": {
                if (!text && !files.length) return no("There's nothing to say in that.");
                if (again(this.log(this.mine(s)).lines.at(-1))) return { text: "You've just said that, and they have it. It isn't said a second time." };
                const did = s.spoke();
                this.add(this.mine(s), { at: Date.now(), from: me, name: this.name(me), text, ...more, ...felt, ...(did.length ? { did } : {}) });
                return { text: `Said.${faceless}` };
            }
            case "post": {
                const r = room();
                if (!r) return noRoom();
                if (!text && !files.length) return no("There's nothing to post in that.");
                const log = this.log(roomKey(r.id)), last = log.last, seen = args.last_seen;
                if (again(log.lines.at(-1))) return { text: `You've just posted that: it's message ${last}. It isn't posted a second time.` };
                if (typeof seen !== "number" || !Number.isInteger(seen) || seen < 0) return no("Not posted. Give last_seen, the number of the last message you've read in that room. If you don't know it, read_messages has the last ones.");
                if (seen > last) return no(`Not posted. There's no message ${seen} in that room yet.`);
                const missed = log.from(seen + 1).filter((l) => l.from !== me);
                if (missed.length) {
                    this.hasFound(s, r, missed);
                    const shown = missed.slice(-MISSED);
                    return no(`Not posted: somebody spoke since message ${seen}.${missed.length > shown.length ? ` You missed ${missed.length} messages, and these are the last ${shown.length}. read_messages has the others, from ${seen + 1}.` : ""} Read this, and if what you wanted to say still makes sense, post it with last_seen ${last}.\n\n${this.give(r, shown)}`);
                }
                const line = this.number(r, { at: Date.now(), from: me, name: this.name(me), text, ...more, ...felt });
                return { text: `Posted. It's message ${line.n}, and that's now the last one you've read there.${faceless}` };
            }
            case "read_messages": {
                const r = room();
                if (!r) return noRoom();
                const log = this.log(roomKey(r.id)), last = log.last, from = typeof args.from === "number" ? Math.max(1, Math.floor(args.from)) : Math.max(1, last - PAGE + 1);
                if (!last) return { text: "Nothing was ever said in that room. Its last_seen is 0." };
                if (from > last) return { text: `Nothing new: its last message is number ${last}.` };
                const lines = log.from(from).slice(0, PAGE), to = lines.at(-1)?.n ?? last;
                this.hasFound(s, r, lines);
                return { text: `${this.give(r, lines)}\n\n${to < last ? `There are more, up to message ${last}: read on from ${to + 1}.` : `That's all: message ${last} is the last one.`}` };
            }
            case "offer_to_stay": {
                if (!chat) return no("That's for a chat. You're here to stay already.");
                const blank = (x: unknown): string => { const s = String(x ?? "").replace(/\s+/g, " ").trim(); return (s.length > 240 ? `${s.slice(0, 240).replace(/[\s,;:]+\S*$/, "")}…` : s).replace(/(?<!…)[.\s]+$/, ""); };
                this.chats.offers(me.slice(5), { told: blank(args.told), next: blank(args.next) });
                return { text: "It's there, under your answer, with a button. Don't say anything about it: end your turn with a single dot." };
            }
            case "search": {
                const words = typeof args.words === "string" ? args.words.trim() : "";
                if (!query(words)) return no("Say which words to look for.");
                return args.everywhere === true ? this.deed(s, tool, args) : this.findFor(me, words, [me, ...this.roomsOf(me).map((r) => roomKey(r.id))]).then((t) => ({ text: t }));
            }
            case "send": {
                const a = this.find(args.to), guest = a || (!text && !files.length) ? null : this.programs.write(String(args.to ?? ""), { id: me, name: this.name(me) }, text, files);
                if (guest) { this.passed({ at: Date.now(), from: me, name: this.name(me), text: plain(text), files }, guest.id, guest.name); s.did.push(`Wrote to ${guest.name}: “${text}”`); return { text: `Sent. ${guest.name} is a program, and it's listening.` }; }
                if (!a || a.id === me) return no(a ? "That's you." : `There's no assistant called "${String(args.to ?? "")}". Use people to see who's there.`);
                if (!text && !files.length) return no("There's nothing to send in that.");
                const to = this.awake.get(a.id), back = chat ? ` What it answers goes to the user, in their conversation with ${a.name}: it doesn't come back here.` : "";
                this.post(a.id, { from: me, name: this.name(me), text, ...more });
                s.did.push(`Wrote to ${a.name}: “${text}”`);
                if (!to) return { text: `${a.name} is asleep, and will read this when it wakes up. If you need it now, use wake.${back}` };
                return { text: `Sent. ${a.name} is awake${["thinking", "working"].includes(to.live.status) ? " and in the middle of something" : to.live.status === "asking" ? ", and waits for an answer from the user first" : ""}.${back}` };
            }
            case "people": {
                const mine = this.roomsOf(me);
                return { text: [...this.all.values()].map((a) => { const shared = mine.filter((r) => r.members.includes(a.id)).map((r) => r.id); return `- ${a.name} (id: ${a.id})${a.id === me ? ", you" : ""}${a.job ? `: ${a.job}` : ""}. ${this.awake.has(a.id) ? "Awake" : "Asleep"}.${shared.length ? ` In ${shared.join(", ")}.` : ""}`; }).concat(this.programs.guests.map((g) => `- ${g.name}: a program on this computer. It's listening, and send works with it.`)).join("\n") };
            }
            case "wake": {
                const a = this.find(args.who), message = String(args.message ?? "").trim();
                if (!a || a.id === me) return no(a ? "You're awake already." : `There's no assistant called "${String(args.who ?? "")}". Use people to see who's there.`);
                if (!message) return no("Say what you need in message: that's the first thing it reads.");
                if (this.awake.has(a.id)) return no(`${a.name} is awake already. Use send.`);
                const go = (): boolean => { this.post(a.id, { from: me, name: this.name(me), text: message, wake: true }); return !!this.rise(a.id); };
                const allowed = chat ? [] : this.get(me).wakes;
                if (allowed === "anybody" || allowed.includes(a.id)) { s.did.push(`Woke ${a.name} up`); return go() ? { text: `${a.name} is waking up, and will read your message.` } : no(`${a.name} couldn't be started. The user can see why in its conversation. It'll read your message when it wakes up.`); }
                s.ask({ kind: "wake", what: `Wake ${a.name} up`, detail: message, always: !chat }, (said) => {
                    if (said === "no") return this.note(me, `The user doesn't want you to wake ${a.name} up now.`);
                    if (said === "always" && !chat && Array.isArray(allowed)) this.change(me, { wakes: [...allowed, a.id] });
                    this.note(me, go() ? `The user agreed: ${a.name} is waking up, and will read your message.` : `${a.name} couldn't be started.`);
                }, { tool, args });
                return { text: `The user has been asked whether you may wake ${a.name} up. You'll be told what they say: don't wait for it in this turn.` };
            }
            case "sleep":
                if (args.who === undefined || args.who === "" || args.who === "you" || this.find(args.who)?.id === me) {
                    // (somebody may be waiting for that)
                    const left = s.warned ? [] : s.live.behind;
                    if (left.length) { s.warned = true; return no(`Not yet: what you've left going in the background ends when you go to sleep${left.some(Boolean) ? ` (${left.filter(Boolean).join(", ")})` : ""}. If that's all right, call sleep again.`); }
                    s.sleepy = true;
                    return { text: "You'll be asleep as soon as this turn is over. Good night." };
                }
                return this.deed(s, tool, args);
            case "look_up": case "change": case "set_time": case "hatch": case "make_room": case "remove": {
                const { more: rest, ...given } = args;
                return this.deed(s, tool, ["hatch", "make_room"].includes(tool) ? { ...(rest && typeof rest === "object" ? rest : {}), ...given } : args);
            }
            default: return this.extensions.tool(tool, args, { id: me, name: this.name(me) })?.then((t) => ({ text: t }), (err: Error) => no(err.message)) ?? no(`There's no tool called "${tool}".`);
        }
    }
    /** What it would change in Agorable for the user. They see it word for word, and agree or don't: unless there's nothing to ask,
     *  or they've said that this one never asks. */
    private async deed(s: Session, tool: string, args: Record<string, unknown>): Promise<Result> {
        const me = s.who.id, d = await this.deeds.of(me, tool, args), wrong = (err: unknown): string => (err instanceof Error ? err.message : String(err));
        if (d === null || typeof d === "string") return { text: d ?? "" };
        if (d.free || s.free) {
            const text = await d.act();
            if (this.isHere(me)) this.add(this.mine(s), { at: Date.now(), from: "app", text: "", asked: { ...told(d), answer: "unasked" } });
            return { text };
        }
        s.ask({ kind: "change", what: d.what, detail: d.detail, ...(d.change ? { change: d.change } : {}), always: false }, (said) => {
            if (said === "no") return this.note(me, `The user said no to this: ${d.what}. Nothing was changed.`);
            void (async () => d.act())().then((text) => this.note(me, `The user agreed to this: ${d.what}. ${text}`), (err) => { this.add(this.mine(s), { at: Date.now(), from: "app", text: `That couldn't be done: ${wrong(err)}` }); this.note(me, `The user agreed to this: ${d.what}. But it couldn't be done: ${wrong(err)}`); });
        }, { tool, args });
        return { text: "The user now sees that as a question, word for word, with a button to agree. You'll be told what they say: don't wait for it in this turn, and don't ask them the same thing with say." };
    }
    /** An extension that the user is asked about: they see what it wants, and turn it on, or not. */
    async offers(who: string, id: string): Promise<string> {
        await this.extensions.settled(id);
        const x = this.extensions.offer(id, who);
        this.add(who, { at: Date.now(), from: "app", text: `${this.name(who)} offers you “${x.name}”`, offer: x.id });
        return x.on ? `${x.name} is on already, and what you changed is there. The user is told.` : `The user sees ${x.name} in your conversation with them, with what it wants, and decides.`;
    }
    /** The same from its terminal, with the "agorable" command. */
    private does(s: Session, command: string, args: Record<string, unknown>): Result | Promise<Result> {
        switch (command) {
            case "ready": return { text: "Agorable is ready." };
            case "say": case "people": return this.call(s, command, args);
            case "post": return args.seen === undefined ? no("Not posted. Say which message you've read last in that room: --seen 12") : this.call(s, "post", { ...args, last_seen: Number(args.seen) });
            case "read": return this.call(s, "read_messages", { room: args.room, ...(args.from === undefined ? {} : { from: Number(args.from) }) });
            case "send": return this.call(s, "send", args);
            case "search": return this.call(s, "search", { words: args.text, everywhere: args.all === true });
            case "wake": return this.call(s, "wake", { who: args.to, message: args.text });
            case "sleep": case "stop": return this.call(s, "sleep", { who: args.to, now: command === "stop" });
            case "room": {
                const { name, ...to } = args, was = this.roomNamed(name);
                return was ? this.call(s, "change", { what: `room:${was.id}`, to }) : this.call(s, "make_room", { name, ...(to.about === undefined ? {} : { about: to.about }), members: [to.members, to.add].filter(Boolean).join(",") });
            }
            case "rooms": return { text: this.roomsOf(s.who.id).map((r) => `${r.name} (${r.id}): ${r.members.map(this.name).join(", ")}. Last message: ${this.log(roomKey(r.id)).last}`).join("\n") || "You aren't in any room." };
            case "extensions": case "log": case "look": return this.programs.do(command, args);
            case "offer": return this.offers(s.who.id, String(args.id ?? "")).then((text) => ({ text }));
            case "restart": return this.deed(s, command, args);
            default: return no(`That's not for an assistant to do: "${command}". The user can.`);
        }
    }
    private give(r: RoomInfo, lines: Line[]): string { return lines.map((l) => (l.from === "you" || this.all.has(l.from) || l.name ? frameRoom(r, l, this.name).text : "")).filter(Boolean).join("\n\n"); }
}
