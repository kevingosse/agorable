// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where Agorable keeps everything: plain files, in one folder.
//
//   agorable.json                    the settings
//   allowed.json                     what each assistant may do without asking, whom it may wake up, where it works, what it's started with,
//                                    and which servers of the library it has
//   assistants/<id>/assistant.json   its name, its body, what it runs on
//                   instructions.md  its role and its personality
//                   memory/          what it wrote down. It always has MEMORY.md, and how the rest is organized is its own business
//                   learned.json     what the user was asked about its folder: whether it should know what programs know about it
//                   chapters/<when>/   each of its conversations, and now.json says which one it's in
//                     chapter.json     what that's called, and where its program can go on with it
//                     talk.jsonl       what you and it said
//                   mail.json        what others wrote to it, until it has read it
//   rooms/<id>/room.json             its name, and who's in it
//              log.jsonl             what was said there
//   chats/<id>/chat.json             its title, and what it runs on
//              talk.jsonl            what was said in it
//   between.jsonl                    what they wrote to each other in private, for the user to follow
//   scratch/                         where chats work: what they make is there, unless they're told to put it somewhere else
//   files/                           pictures and files that were pasted in the window
//   awake.json                       who was awake, and in which session, to go on after a restart
//   waiting.json                     what the user has said to somebody who hasn't read it yet
//   seen.json                        how far the user has read, everywhere
//   looked.json                      what they've seen of each memory, to tell what's new in there
//   extensions/<id>/                 what was added to Agorable, and extension-data/<id>/ what each of those keeps
//   listed.json                      the public list of programs to run on, as it was the last time
//   models.json                      the models that each program had the last time, and what it was set up for
//   extensions.json                  which ones are on, and what the user agreed to
//   moves.json                       where the memory of somebody who remembers in its program's own way was until 0.13, as long as that
//                                    hasn't come along (see older.ts)
//   trusted.json                     the folders where the user has agreed that programs work: none is started in another one
//   door.json                        how the "agorable" command gets in, while Agorable runs
//   keeper.json                      how Agorable gets back in to those who go on without it, when it's started again
//   run/                             what the programs behind the assistants need while they run
//   programs/<id>/                   what one of those programs has to find again another time, and doesn't keep itself
//   installed/programs/<id>/         those that Agorable has downloaded for itself, and installed.json says which version of each is
//                                    started (see installed.ts)
//   installed/settings/<id>/         the settings of each program, its sign-in and its conversations, wherever it came from (see
//                                    configs.ts)
//   problems.txt                     what went wrong in Agorable itself, if anything did
//
// An assistant is its folder: copied somewhere else, it's the same one there. What it's allowed to do isn't in there, because
// it may write in its own folder, and that's not for it to change. What it runs on and where it works is in both: here, what's in
// allowed.json counts.

import * as fs from "node:fs";
import * as path from "node:path";
import { partOf, PARTS } from "../shared/parts.ts";
import { reads } from "../shared/scene.ts";
import type { Assistant, Chat, HarnessInfo, Out, RoomInfo, Settings } from "../shared/types.ts";
import { isSlug, note, read, readJson, write, writeJson } from "./files.ts";
import type { From } from "./handover.ts";
import { isIndex } from "./memory.ts";

/** Something that somebody wrote to one assistant, in private. */
export interface Mail {
    id: string;
    at: number;
    from: string;
    name: string;
    text: string;
    files?: string[];
    /** It was woken up for that. */
    wake?: boolean;
    /** It was asleep then. So that isn't in any of its conversations yet: it's a part of the one in which it reads it. */
    late?: boolean;
}

/** Somebody who's awake, and in which session, to go on with that another time. on: the program that understands that one. (Until 0.8, that
 *  wasn't said: it's the one on the card.) cwd: where it was started. from: where the conversation was before that, as long as nobody has
 *  read there what happened in it. */
export interface Up {
    on?: string;
    talk: string | null;
    cwd?: string;
    from?: From;
    /** Which of its conversations that was. (Until 0.11 there was only one) */
    chapter?: string;
    /** Where its program had its settings then: that session is only there. Null: where the user's own are. (Until 0.3, that wasn't said) */
    config?: string | null;
    busy: boolean;
    /** What went on in the background, and ends with its program. (Nothing in it: only what comes back with the session) */
    behind?: string[];
    /** Nobody has put it to sleep: its program has ended, some time before this was written. How many times in a row without a turn that
     *  came to its end. */
    down?: boolean;
    falls?: number;
    /** What the user wrote, and that it hadn't read. (Until 0.1. It's in a file of its own now) */
    left?: { text: string; id: string }[];
}

/** What's kept of a chat, besides what's shown. talk: the program's own name for that session, to go on with it. config, from, left: as
 *  above. */
export type KeptChat = Chat & { talk: string | null; config?: string | null; from?: From; left?: { text: string; id: string }[] };

type Allowed = Pick<Assistant, "permissions" | "wakes" | "first" | "times" | "options" | "env" | "servers" | "connectors">;
/** What's in both. */
type Runs = Pick<Assistant, "harness" | "model" | "effort" | "folder" | "ownMemory" | "always">;
const runs = ({ harness, model, effort, folder, ownMemory, always }: Runs): Runs => ({ harness, model, effort, folder, ownMemory, always });
export const NOTHING: Allowed = { permissions: null, wakes: [], first: "", times: [], options: "", env: {}, servers: [], connectors: true };
type Kept = Omit<Assistant, "id" | "role" | "personality" | keyof Allowed>;

/** about: the folder that it's about. */
export interface Moves { from: string; to: string; about: string }
/** In front of what went into what its program keeps for it, and not into what Agorable does. */
export const ITS_OWN = "own: ";

export class Home {
    readonly root: string;
    constructor(root: string) {
        this.root = path.resolve(root);
        for (const dir of ["assistants", "rooms", "run"]) fs.mkdirSync(path.join(this.root, dir), { recursive: true });
    }

    get run(): string { return path.join(this.root, "run"); }
    programOf(id: string): string { return path.join(this.root, "programs", id); }
    get files(): string { return path.join(this.root, "files"); }
    folderOf(id: string): string { return path.join(this.root, "assistants", id); }
    memoryOf(id: string): string { return path.join(this.folderOf(id), "memory"); }
    /** What its memory is about, going by what its files are called and by the one that lists them, if there's one. */
    notes(id: string): string {
        try {
            const dir = this.memoryOf(id), all = fs.readdirSync(dir).slice(0, 200), list = all.find(isIndex) ?? all.find((f) => /^(readme|index)\.md$/i.test(f));
            return `${all.map((f) => f.replace(/\.\w+$/, "").replace(/[-_]/g, " ")).join("\n")}\n${list ? fs.readFileSync(path.join(dir, list), "utf8").slice(0, 4000) : ""}`;
        } catch { return ""; }
    }
    /** What programs knew about a folder, and the user has said whether it should have that: it's asked once, and not again. */
    learned(id: string): unknown[] { const had = readJson<unknown>(path.join(this.folderOf(id), "learned.json")); return Array.isArray(had) ? had : []; }
    learns(id: string, what: string): void { const had = this.learned(id); if (!had.includes(what)) writeJson(path.join(this.folderOf(id), "learned.json"), [...had, what]); }
    /** Whose own memory still has to come along, and from where to where. (Nobody may write that: it's copied for them) */
    private get moving(): Record<string, Moves> { return readJson<Record<string, Moves>>(path.join(this.root, "moves.json")) ?? {}; }
    moves(id: string): Moves | null { return this.moving[id] ?? null; }
    saveMoves(id: string, is: Moves | null): void { const { [id]: was, ...all } = this.moving; if (was || is) note(path.join(this.root, "moves.json"), is ? { ...all, [id]: is } : Object.keys(all).length ? all : null); }
    chaptersOf(id: string): string { return path.join(this.folderOf(id), "chapters"); }
    roomOf(id: string): string { return path.join(this.root, "rooms", id); }
    chatOf(id: string): string { return path.join(this.root, "chats", id); }
    get between(): string { return path.join(this.root, "between.jsonl"); }
    get scratch(): string { return path.join(this.root, "scratch"); }

    /** What no assistant may read: what others are started with, the way in for programs, and the folder with what each one's program
     *  needs, where the key that it speaks with may be (not all of them take that from their environment). */
    get hidden(): string[] { return [...["allowed.json", "door.json", "keeper.json", "keys.json"].map((f) => path.join(this.root, f)), this.run]; }
    saveDoor(door: { url: string; key: string } | null): void {
        const file = path.join(this.root, "door.json");
        if (door) fs.writeFileSync(file, JSON.stringify(door), { mode: 0o600 }); else fs.rmSync(file, { force: true });
    }
    /** The files that no assistant may write in, wherever it works. */
    get guarded(): string[] { return ["agorable.json", "keys.json", "allowed.json", "seen.json", "looked.json", "models.json", "awake.json", "waiting.json", "door.json", "keeper.json", "extensions.json", "times.json", "trusted.json", "moves.json"].map((f) => path.join(this.root, f)); }
    /** What an assistant can't write in its own folder either: who it is, and what was said to it. */
    recordsOf(id: string): string[] { return ["assistant.json", "chapters", "mail.json"].map((f) => path.join(this.folderOf(id), f)); }
    /** Until 0.3, each one had a config folder on its card: those that are still there, by assistant. */
    configs(): Record<string, string> { return Object.fromEntries(Object.entries(this.allowed()).flatMap(([id, a]) => { const { config } = a as { config?: unknown }; return typeof config === "string" && config ? [[id, config]] : []; })); }
    private allowed(): Record<string, Allowed & Partial<Runs>> { return readJson<Record<string, Allowed & Partial<Runs>>>(path.join(this.root, "allowed.json")) ?? {}; }
    private allow(id: string, what: (Allowed & Runs) | null): void {
        const { [id]: was, ...others } = this.allowed();
        if (JSON.stringify(was ?? null) !== JSON.stringify(what)) writeJson(path.join(this.root, "allowed.json"), what ? { ...others, [id]: what } : others);
    }
    /** For one that's gone: another one could get its name some day. */
    forget(id: string): void { this.allow(id, null); this.saveMoves(id, null); }

    trusts(folder: string): boolean { return (readJson<string[]>(path.join(this.root, "trusted.json")) ?? []).includes(path.resolve(folder)); }
    trust(folder: string): void { if (!this.trusts(folder)) writeJson(path.join(this.root, "trusted.json"), [...(readJson<string[]>(path.join(this.root, "trusted.json")) ?? []), path.resolve(folder)]); }

    settings(): Settings {
        const s: Settings = { look: "system", side: "wide", agora: "chat", order: Object.keys(PARTS), permissions: "auto", looksIn: {}, declined: [], providers: [], tell: "mine", sound: true, visits: false, stays: true, title: "", owl: "gold", chatsOn: "", chatsModel: "default", chatsEffort: null, sources: [], servers: [], room: 32_768, offers: true, size: 3, perch: "up", askKeys: "Ctrl+Space", ...readJson<Partial<Settings>>(path.join(this.root, "agorable.json")) };
        // (0.3.3 only knew whether it's there)
        return typeof s.perch === "boolean" ? { ...s, perch: s.perch ? "up" : "peeks" } : s;
    }
    /** Whether the user was ever asked what there is to run on. (Until 0.4 it was whatever was on this computer) */
    get knowsProviders(): boolean { return Array.isArray(readJson<Partial<Settings>>(path.join(this.root, "agorable.json"))?.providers); }
    saveSettings(s: Settings): void { writeJson(path.join(this.root, "agorable.json"), s); }

    up(): Record<string, Up> { return readJson<Record<string, Up>>(path.join(this.root, "awake.json")) ?? {}; }
    saveUp(all: Record<string, Up>): void { note(path.join(this.root, "awake.json"), all); }

    out(): Out { return readJson<Out>(path.join(this.root, "desktop.json")) ?? {}; }
    /** (without those who are only there for a moment) */
    saveOut(all: Out): void { note(path.join(this.root, "desktop.json"), Object.fromEntries(Object.entries(all).filter(([, at]) => !at?.visit))); }

    models(): Record<string, Pick<HarnessInfo, "models" | "usual">> { return readJson<Record<string, Pick<HarnessInfo, "models" | "usual">>>(path.join(this.root, "models.json")) ?? {}; }
    saveModels(all: Record<string, Pick<HarnessInfo, "models" | "usual">>): void { note(path.join(this.root, "models.json"), all); }

    /** When each thing that was set for a time was last done, by assistant. */
    done(): Record<string, Record<string, number>> { return readJson<Record<string, Record<string, number>>>(path.join(this.root, "times.json")) ?? {}; }
    saveDone(all: Record<string, Record<string, number>>): void { note(path.join(this.root, "times.json"), all); }

    /** When the last line was written that the user has read, in each conversation. Null before the first time. */
    seen(): Record<string, number> | null { return readJson<Record<string, number>>(path.join(this.root, "seen.json")); }
    saveSeen(s: Record<string, number>): void { note(path.join(this.root, "seen.json"), s); }

    mail(id: string): Mail[] { return readJson<Mail[]>(path.join(this.folderOf(id), "mail.json")) ?? []; }
    saveMail(id: string, all: Mail[]): void { note(path.join(this.folderOf(id), "mail.json"), all.length ? all : null); }

    /** Keeps something that was pasted, and says where. */
    keep(name: string, bytes: Uint8Array): string {
        const now = new Date(), two = (n: number): string => String(n).padStart(2, "0");
        // (its own name, without what a disk or a command could stumble on)
        const own = path.basename(name).replace(/[<>:"/\\|?*\x00-\x1f`$%&;'^]/g, " ").replace(/\s+/g, " ").replace(/^[\s.]+|[\s.]+$/g, "").slice(-80) || "file";
        const at = path.join(this.files, `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`, `${two(now.getHours())}${two(now.getMinutes())}${two(now.getSeconds())}`);
        for (let i = 1; ; i++) {
            const file = path.join(`${at}${i > 1 ? `-${i}` : ""}`, own);
            fs.mkdirSync(path.dirname(file), { recursive: true });
            try { fs.writeFileSync(file, bytes, { flag: "wx" }); return file; } catch (err) { if ((err as NodeJS.ErrnoException).code !== "EEXIST") throw err; }
        }
    }

    assistants(): Assistant[] {
        const allowed = this.allowed();
        return this.inside("assistants").flatMap((id) => {
            const kept = readJson<Partial<Kept>>(path.join(this.folderOf(id), "assistant.json"));
            if (!kept) return [];
            const { role, personality } = parts(read(path.join(this.folderOf(id), "instructions.md")) ?? ""), { config: _, ...its } = { ...NOTHING, ...allowed[id] } as Allowed & Partial<Runs> & { config?: string | null };
            const a: Assistant = {
                name: id, job: "", species: "mochi", coat: "ginger", harness: "claude", model: "default", effort: null, folder: null, ownMemory: false, always: false, resumes: true, pinned: true,
                ...kept, ...its, ...(its.harness === undefined ? {} : { effort: its.effort ?? null }), id, role, personality,
            };
            // (one that comes from somewhere else, or from a version that had this in its folder only)
            if (its.harness === undefined) this.allow(id, { ...allowed[id], ...its, ...runs(a) });
            return [a];
        });
    }
    saveAssistant({ id, role, personality, wakes, permissions, first, times, options, env, servers, connectors, ...kept }: Assistant): void {
        fs.mkdirSync(this.memoryOf(id), { recursive: true });
        const file = path.join(this.folderOf(id), "instructions.md"), before = parts(read(file) ?? "");
        // (it's a file that the user, or the assistant, may write in too: it's left alone unless one of those two changed)
        if (before.role !== role || before.personality !== personality || !fs.existsSync(file)) write(file, instructions(role, personality));
        writeJson(path.join(this.folderOf(id), "assistant.json"), kept);
        this.allow(id, { wakes, permissions, first, times, options, env, servers, connectors, ...runs(kept) });
    }

    rooms(): RoomInfo[] {
        return this.inside("rooms").flatMap((id) => {
            const kept = readJson<Partial<RoomInfo>>(path.join(this.roomOf(id), "room.json"));
            return kept ? [{ name: id, about: "", color: "#4E73D2", scene: "square", members: [], ...kept, view: kept.view === "place" || String(kept.view).startsWith(partOf("")) ? kept.view! : "chat", drawn: (Array.isArray(kept.drawn) ? kept.drawn : []).flatMap((d) => reads(d) ?? []), id }] : [];
        });
    }
    saveRoom({ id, ...kept }: RoomInfo): void { writeJson(path.join(this.roomOf(id), "room.json"), kept); }

    chats(): KeptChat[] {
        if (!fs.existsSync(path.join(this.root, "chats"))) return [];
        return this.inside("chats").flatMap((id) => {
            const kept = readJson<Partial<KeptChat>>(path.join(this.chatOf(id), "chat.json"));
            return kept ? [{ title: id, named: false, harness: "claude", model: "default", effort: null, permissions: null, shell: "cream", began: 0, at: 0, pinned: false, talk: null, ...kept, id }] : [];
        });
    }
    saveChat({ id, ...kept }: KeptChat): void { note(path.join(this.chatOf(id), "chat.json"), kept); }

    private inside(dir: string): string[] {
        return fs.readdirSync(path.join(this.root, dir), { withFileTypes: true }).filter((d) => d.isDirectory() && isSlug(d.name)).map((d) => d.name).sort();
    }
}

const instructions = (role: string, personality: string): string => `# Role\n\n${role.trim()}\n${personality.trim() ? `\n# Personality\n\n${personality.trim()}\n` : ""}`;

/** The role and the personality out of that file, however it was edited: what's under neither title is part of the role. */
export function parts(text: string): { role: string; personality: string } {
    const role: string[] = [], personality: string[] = [];
    let into = role;
    for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
        const title = /^#\s+(role|personality)\s*$/i.exec(line)?.[1]?.toLowerCase();
        if (title) into = title === "role" ? role : personality; else into.push(line);
    }
    return { role: role.join("\n").trim(), personality: personality.join("\n").trim() };
}
