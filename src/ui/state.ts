// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the window knows. The truth is on the other side (core/agora.ts): this follows it.

import type { Answer, Assistant, Brought, Chapter, Chat, Draft, ExtensionInfo, Found, Guest, Handover, HarnessInfo, Hit, Leaf, LeafText, Line, Listed, Live, Looks, McpFound, McpInfo, McpServer, McpThere, News, Notes, Out, Part, Point, RoomInfo, Saying, Settings, Snapshot, Source, SourceInfo } from "../shared/types.ts";
import type { Runs } from "../shared/runs.ts";
import type { Drawing } from "../shared/scene.ts";
import { AGORA, chapterKey, chatKey, inAgora, isNews, roomKey, whoseIs } from "../shared/types.ts";
import { pasted } from "./pasted.ts";

/** What the window may ask for. The names are those of Agora's methods. */
export interface Bridge {
    platform: string;
    /** How things are written where the user is: "en-GB". That isn't the language of the system. */
    region: string;
    call(method: string, ...args: unknown[]): Promise<unknown>;
    news(fn: (n: News) => void): void;
    watch(id: string, fn: (data: string, whole: boolean) => void): () => void;
    /** settings: one that a program has its settings in. Those are often hidden. */
    /** For what: without that, it's one to work on. */
    pickFolder(what?: "settings" | "notes"): Promise<string | null>;
    pickFiles(): Promise<string[]>;
    /** Where a file is that was dropped here. Empty for one that was only copied. */
    pathOf(file: File): string;
    /** Opens a file, or shows it in its folder when opening it could run something. */
    openPath(path: string): void;
    /** Somewhere to go, that was asked for outside of the window; and something for its box. */
    go(fn: (where: string | null, draft?: { text: string; files: string[]; by: string | null }) => void): void;
    problem(fn: (text: string) => void): void;
    openFolder(which: "home" | "assistant" | "memory" | "extension" | "settings", id?: string): void;
    /** Ends what runs the pages of an extension, once they're gone from every window. */
    endPages(id: string): void;
    /** That, asked for by another window. */
    onEnded(fn: (id: string) => void): void;
    /** Over once a page of that extension can begin: it would go with what's being ended otherwise. */
    mayBegin(id: string): Promise<void>;
    frame(dark: boolean): void;
    /** Brings another window to the front: the one that a page has for itself, or Agorable's own, on a conversation and with
     *  something in its box. */
    front(which: { page: string } | { where: string; text?: string; by?: string | null }): void;
    /** Whether terminals find the "agorable" command; or decides it. */
    within(on?: boolean): Promise<boolean>;
    /** The Agorables that are there besides this one. */
    others(): Promise<{ home: string; title: string; owl: string }[]>;
    /** Makes one, and opens it; or opens one that's there. */
    another(title: string, owl: string): Promise<string | null>;
    openOther(home: string): Promise<void>;
    /** Whether it starts with the computer; or decides it. */
    starts(on?: boolean): Promise<boolean>;
    /** Between this window and the desktop: see app/desktop.ts. */
    desk(what: string, data?: object): void;
    onDesk(fn: (what: string, data: unknown) => void): void;
    /** Whether the keys that ask from anywhere are its own, or another program has them. suspend: while others are being chosen. */
    keys(suspend?: boolean): Promise<"none" | "ours" | "taken">;
}
export type Person = Assistant & { live: Live };
export type Asked = Chat & { live: Live };

const raw = (window as unknown as { agorable: Bridge }).agorable;
/** What's answered goes with what has happened by then: none of that is held back any longer. */
export const bridge: Bridge = { ...raw, call: async (method, ...args) => { try { return await raw.call(method, ...args); } finally { catchUp(); } }, go: (fn) => raw.go((...x) => { catchUp(); fn(...x); }), onDesk: (fn) => raw.onDesk((...x) => { catchUp(); fn(...x); }) };
export const mac = bridge.platform === "darwin";
export const cmd = (key: string): string => (mac ? `⌘ ${key}` : `Ctrl ${key}`);

export const people = new Map<string, Person>(), rooms = new Map<string, RoomInfo>(), chats = new Map<string, Asked>(), saying = new Map<string, Saying>(), lines = new Map<string, Line[]>(), unread = new Map<string, number>();
/** How much of a program that's being added is here, from 0 to 1. Null: nobody knows. */
export const coming = new Map<string, number | null>();
/** Where models come from, besides the programs' own plans. known: also what's on this computer, and that the user hasn't set up. */
export let sources: SourceInfo[] = [], known: SourceInfo[] = [];
const knows = (all: SourceInfo[]): void => { known = all; sources = all.filter((s) => s.used); };
/** Those with tools, in the order that they came. */
export let servers: McpInfo[] = [];
/** Pictures of programs, by their ids. */
export let marks: Record<string, string> = {};
/** The servers that the user has in their programs, and not here. Null: nobody has looked yet. */
export let theirs: McpFound[] | null = null;
/** Who's out on the desktop. */
export let out: Out = {};
/** The program that was started ahead, for the next thing that's asked. */
export let ahead: { harness: string; live: Live } | null = null;
export let harnesses: HarnessInfo[] = [], settings: Settings = { look: "system", side: "wide", agora: "chat", order: [], permissions: "auto", looksIn: {}, declined: [], providers: [], tell: "mine", sound: true, visits: false, stays: true, chatsOn: "", chatsModel: "default", chatsEffort: null, sources: [], servers: [], room: 32_768, offers: true, size: 3, perch: "up", askKeys: "Ctrl+Space", title: "", owl: "gold" }, home = "", guests: Guest[] = [], extensions: ExtensionInfo[] = [], looks: Looks[] = [];
export const chatAt = (where: string): Asked | null => (where.startsWith("chat:") ? chats.get(where.slice(5)) ?? null : null);
export const roomAt = (where: string): RoomInfo | null => (where.startsWith("room:") ? rooms.get(where.slice(5)) ?? null : null);
/** The Agora, as a room is: whoever's awake is there, and nobody can be written to. */
export const agora = (): RoomInfo => ({ id: "", name: "Agora", about: "", scene: "square", color: "#4E73D2", view: settings.agora, drawn: [], members: [...people.values()].filter(awake).sort((a, b) => a.name.localeCompare(b.name)).map((p) => p.id) });
/** By the name that stays when somebody is in another one: of an assistant's conversations, which one that is. */
const exactly = (where: string): string => { const p = people.get(where); return p ? chapterKey(p.id, p.live.chapter ?? "") : where; };
/** What nobody has read yet in what they say together: the first of it. */
export function firstNew(): Line | undefined {
    const left = new Map([...unread].flatMap(([where, n]) => (people.has(whoseIs(where)) ? [[exactly(where), n] as [string, number]] : [])));
    let first: Line | undefined;
    for (const l of [...lines.get(AGORA) ?? []].reverse()) { const n = left.get(l.in!) ?? 0; if (n) { left.set(l.in!, n - 1); first = l; } }
    return first;
}
/** Whether there's such a conversation: an assistant's (any of those they've had), a room's, or a chat. */
export const isThere = (where: string): boolean => people.has(whoseIs(where)) || !!roomAt(where) || !!chatAt(where);
/** How much there is to read there. By an assistant's id, that's in all of their conversations. */
export const toRead = (where: string): number => [...unread].reduce((n, [at, many]) => n + (at === where || whoseIs(at) === where ? many : 0), 0);
/** For a window that shows nothing but one of them. */
export const only = (s: Snapshot): void => { ({ extensions, looks } = s); emit("looks", ""); };
/** What the programs of extensions tell their pages, and what those pages may hear. */
export const says = new Set<(id: string, what: string, data: unknown) => void>();

export const failed = (err: unknown): void => { console.error(err); emit("error", err instanceof Error ? err.message : String(err)); };
const call = (method: string) => (...args: unknown[]): void => { bridge.call(method, ...args).catch(failed); };
export const ask = {
    /** anew: that begins another conversation, also with somebody who's in the middle of one. Over once all that has come of it is known here. */
    write: (where: string, text: string, files: string[], anew = false): Promise<void> => bridge.call("write", where, text, files, pasted(text), anew).then(() => {}, failed),
    /** Those that somebody has had, the last one first. */
    chaptersOf: (id: string) => bridge.call("chaptersOf", id) as Promise<Chapter[]>,
    renameChapter: call("renameChapter") as (where: string, title: string) => void,
    dropChapter: call("dropChapter") as (where: string) => void,
    speak: (room: string, text: string, to: string | null, files: string[]): void => call("speak")(room, text, to, files, pasted(text)),
    clear: call("clear") as (where: string) => void,
    bringBack: call("bringBack") as (where: string) => void,
    dropCleared: call("dropCleared") as (where: string) => void,
    read: call("read") as (where: string) => void,
    keepFile: (name: string, bytes: Uint8Array) => bridge.call("keepFile", name, bytes) as Promise<string>,
    /** anew: on another program, it begins again from its memory. */
    change: call("change") as (id: string, patch: Partial<Assistant>, how?: { anew: boolean }) => void,
    /** What that program would be told of the conversation, before it's the one. Null: there's nothing to tell. */
    handover: (where: string, to: Partial<Pick<Runs, "harness" | "model">> = {}) => bridge.call("handover", where, to) as Promise<Handover | null>,
    letGo: call("letGo") as (id: string) => void,
    wake: call("wake") as (id: string) => void,
    rest: call("rest") as (id: string) => void,
    stop: call("stop") as (id: string) => void,
    interrupt: call("interrupt") as (id: string) => void,
    again: call("again") as (id: string) => void,
    callIn: call("callIn") as (room: string, who: string) => void,
    answer: call("answer") as (id: string, ask: string, a: Answer | number) => void,
    changeRoom: call("changeRoom") as (id: string, patch: Partial<RoomInfo>) => void,
    closeRoom: call("closeRoom") as (id: string) => void,
    join: call("join") as (room: string, who: string) => void,
    leave: call("leave") as (room: string, who: string) => void,
    set: call("set") as (patch: Partial<Settings>) => void,
    size: call("size") as (id: string, cols: number, rows: number) => void,
    input: call("input") as (id: string, data: string) => void,
    search: (text: string, o: { where?: string; before?: number }) => bridge.call("search", text, o) as Promise<Hit[]>,
    part: (where: string, at: number, way: "around" | "before" | "after") => bridge.call("part", where, at, way) as Promise<Part>,
    /** Whose job that sounds like, or null. */
    suits: (text: string) => bridge.call("suits", text) as Promise<string | null>,
    /** To nobody in particular: that begins a chat, and says which. */
    begins: (text: string, files: string[], on: Partial<Runs> & { shell?: string }) => bridge.call("begins", text, files, on, pasted(text)) as Promise<string>,
    getReady: call("getReady") as (on: Partial<Runs>) => void,
    takeOut: call("takeOut") as (who: string, at?: Point) => void,
    callBack: call("callBack") as (who: string) => void,
    changeChat: call("changeChat") as (id: string, patch: Partial<Chat>) => void,
    dropChat: call("dropChat") as (id: string) => void,
    /** notes: what it knows from the start. chat: where those come from. */
    hatch: (who: Partial<Assistant>, from: { notes?: string[]; chat?: string; brings?: string[]; renames?: boolean } = {}) => bridge.call("hatch", who, from) as Promise<string>,
    /** What a chat would be as an assistant. */
    draft: (chat: string) => bridge.call("draft", chat) as Promise<Draft>,
    open: (room: Partial<RoomInfo>) => bridge.call("open", room) as Promise<string>,
    /** What's behind a room, from a few words. was: the one they're about, if there is one. */
    draw: (words: string, was: Drawing | null) => bridge.call("draw", words, was) as Promise<Drawing>,
    earlier: (where: string, have: number) => bridge.call("earlier", where, have) as Promise<Line[]>,
    look: async () => { harnesses = await bridge.call("look") as HarnessInfo[]; emit("cast", ""); },
    /** What runs models on this computer. all: also what the user hasn't set up. */
    lookAround: async (all = false) => { knows(await bridge.call("lookAround", all) as SourceInfo[]); emit("cast", ""); },
    /** Over once it can be picked. */
    addProvider: (id: string) => bridge.call("addProvider", id) as Promise<void>,
    getProgram: (id: string) => bridge.call("getProgram", id) as Promise<void>,
    dropProvider: call("dropProvider") as (id: string) => void,
    startSource: (id: string) => bridge.call("startSource", id) as Promise<void>,
    /** What's at an address, with that key, or the one that the one in the settings has. */
    sourceAt: (at: string, key: string, id: string | null) => bridge.call("sourceAt", at, key, id) as Promise<Pick<Source, "at" | "speaks" | "models" | "is">>,
    /** keys: what's locked up, for those that the user has typed something for. mine: an app that they've made by hand. */
    keepServer: (s: Omit<McpServer, "id" | "tools" | "signs" | "since"> & { id: string | null }, keys: Record<string, string>, mine: { id: string; secret: string } | null) => bridge.call("keepServer", s, keys, mine) as Promise<string>,
    dropServer: call("dropServer") as (id: string) => void,
    askServer: call("askServer") as (id: string) => void,
    signInServer: call("signInServer") as (id: string) => void,
    signOutServer: call("signOutServer") as (id: string) => void,
    stopServer: call("stopServer") as (id: string) => void,
    /** Those that come with a folder. */
    serversThere: (folder: string) => bridge.call("serversThere", folder) as Promise<McpThere[]>,
    /** Those that the user has in their programs for themselves, and not here: a copy of them, for some of those who live here. */
    lookForServers: async () => { theirs = await bridge.call("serversFound") as McpFound[]; emit("cast", ""); },
    bringServers: (ids: string[], who: { to: string[]; fresh: boolean; chats: boolean }) => bridge.call("bringServers", ids, who) as Promise<string[]>,
    /** Another folder where they have a program set up. Which one it is, or why it's none. */
    looksInto: (folder: string) => bridge.call("looksInto", folder) as Promise<string>,
    /** key: null for the one it has. */
    keepSource: (s: Omit<Source, "id"> & { id: string | null }, key: string | null) => bridge.call("keepSource", s, key) as Promise<string>,
    dropSource: call("dropSource") as (id: string) => void,
    /** The programs that could be added to run on. */
    listed: () => bridge.call("listed") as Promise<Listed[]>,
    addListed: (id: string, shown: Listed["runs"]) => bridge.call("addListed", id, shown) as Promise<void>,
    stopListed: call("stopListed") as (id: string) => void,
    turnExtension: call("turnExtension") as (id: string, on: boolean, shown?: string[]) => void,
    againExtension: call("againExtension") as (id: string) => void,
    /** Its page: in a window of its own, or back among the tabs. */
    apartExtension: call("apartExtension") as (id: string, apart: boolean) => void,
    /** And in that room, next to Chat and Place, which is how the room is shown from then on; or not any more. */
    pageInRoom: call("pageInRoom") as (id: string, room: string, is: boolean) => void,
    removeExtension: call("removeExtension") as (id: string) => void,
    /** What extensions have for what's typed in the search box. */
    finds: (words: string) => bridge.call("finds", words) as Promise<Found[]>,
    /** One of its rows was clicked, in the list or in what's found. */
    extensionRow: call("extensionRow") as (id: string, row: string) => void,
    /** To the program it runs on, in its terminal. */
    signIn: call("signIn") as (id: string) => void,
    signsIn: call("signsIn") as (program: string, way?: number) => void,
    stopsSigning: call("stopsSigning") as (program: string) => void,
    stopsGetting: call("stopsGetting") as (program: string) => void,
    movesIn: (folder: string) => bridge.call("movesIn", folder) as Promise<Brought>,
    foundFor: (id: string) => bridge.call("foundFor", id) as Promise<Pick<Brought, "known" | "renames">>,
    bringNotes: (id: string, from: string[]) => bridge.call("bringNotes", id, from) as Promise<number>,
    notesThere: (dir: string, folder: string | null) => bridge.call("notesThere", dir, folder) as Promise<Notes>,
    noteThere: (dir: string, at: string) => bridge.call("noteThere", dir, at) as Promise<LeafText>,
    rename: (id: string, yes: boolean) => bridge.call("rename", id, yes) as Promise<void>,
    /** The same as change, for those who want to know why it wasn't. */
    changing: (id: string, patch: Partial<Assistant>) => bridge.call("change", id, patch) as Promise<void>,
    memory: (id: string) => bridge.call("memory", id) as Promise<{ files: number; at: number }>,
    /** Its files, and one of them. */
    leaves: (id: string) => bridge.call("leaves", id) as Promise<Leaf[]>,
    leaf: (id: string, path: string) => bridge.call("leaf", id, path) as Promise<LeafText>,
};

// ---------- what changes ----------
// extensions: one was added, changed, or turned on or off. looks: and that's something for assistants or rooms to look like.
// line: something was said (where). saying: a chat goes on writing (where). person: somebody, or a chat, is up to something else
// (where). chapter: somebody's in another conversation now. chapters: what's known of those they've had has changed. cast: somebody, a
// room or a chat came, went or changed. look. ahead: what will answer the next question is up to
// something else, or it ended (and why).
type Kind = "coming" | "line" | "saying" | "cleared" | "chapter" | "chapters" | "person" | "cast" | "look" | "day" | "unread" | "error" | "extensions" | "looks" | "ahead" | "wants-key" | "wants-server";
const ears = new Map<Kind, Set<(what: string, l?: Line) => void>>();
export function on(kinds: string, fn: (what: string, l?: Line) => void): () => void {
    const all = kinds.split(" ") as Kind[];
    for (const k of all) (ears.get(k) ?? ears.set(k, new Set()).get(k)!).add(fn);
    return () => { for (const k of all) ears.get(k)?.delete(fn); };
}
export function emit(kind: Kind, what: string, l?: Line): void { for (const fn of [...(ears.get(kind) ?? [])]) { try { fn(what, l); } catch (err) { console.error(err); } } }

let reading: (where: string) => boolean = () => false;
export function whatIsRead(fn: (where: string) => boolean): void { reading = fn; }
export function read(where: string): void { ask.read(where); if (unread.delete(where)) emit("unread", where); }

const night = matchMedia("(prefers-color-scheme: dark)");
function dress(): void {
    const look = settings.look === "system" ? (night.matches ? "dark" : "light") : settings.look, root = document.documentElement;
    if (root.dataset.look === look) return;
    root.dataset.look = look;
    bridge.frame(look === "dark");
    emit("look", look);
}
night.addEventListener("change", dress);

export const members = (r: RoomInfo): Person[] => r.members.flatMap((m) => people.get(m) ?? []);
export const awake = (p: { live: Live }): boolean => p.live.status !== "asleep";
export const nameOf = (id: string, l?: Line): string => people.get(id)?.name ?? l?.name ?? "Somebody who left";

// What's pressed has to be there still when it's let go, and in the same place, or that was a click on nothing: while somebody is at
// work, what's drawn about it changes several times a second. So what's new waits for that, though never for long.
let pressed: ReturnType<typeof setTimeout> | undefined, hears: ((n: News) => void) | null = null;
const late: News[] = [], LONG = 1000;
function catchUp(): void { if (hears) for (const n of late.splice(0)) hears(n); }
/** in: until what's pressed is let go, and the click it makes was heard. */
function free(ms: number): void { clearTimeout(pressed); pressed = setTimeout(() => { pressed = undefined; catchUp(); }, ms); }
window.addEventListener("pointerdown", () => free(LONG), true);
for (const k of ["pointerup", "pointercancel"]) window.addEventListener(k, () => { if (pressed) free(20); }, true);

/** What was said in a conversation that's deleted, or by somebody who's gone, isn't in what they say together any more. */
function without(gone: string): void {
    const all = lines.get(AGORA) ?? [], left = all.filter((l) => l.in !== gone && whoseIs(l.in!) !== gone);
    if (left.length < all.length) { lines.set(AGORA, left); emit("cleared", AGORA); }
}

export async function begin(): Promise<void> {
    document.documentElement.dataset.os = mac ? "mac" : "windows";
    const hear = (n: News): void => {
        switch (n.type) {
            case "assistant": { const was = people.get(n.assistant.id); people.set(n.assistant.id, n.assistant); if (!lines.has(n.assistant.id)) lines.set(n.assistant.id, []); emit("person", n.assistant.id); if (!was || JSON.stringify({ ...was, live: awake(was) }) !== JSON.stringify({ ...n.assistant, live: awake(n.assistant) })) emit("cast", n.assistant.id); break; }
            case "assistant-gone": people.delete(n.id); for (const all of [lines, unread]) for (const where of [...all.keys()]) if (whoseIs(where) === n.id) all.delete(where); emit("cast", n.id); without(n.id); break;
            case "chapter": {
                // By their id alone, it's the one they're in. What's here of any other is by its own name. (If that's this one, it goes
                // further back than what comes along)
                const p = people.get(n.who), was = p?.live.chapter, had = lines.get(n.who), its = chapterKey(n.who, n.chapter), now = lines.get(its) ?? n.lines;
                if (had && was !== undefined && was !== n.chapter) lines.set(chapterKey(n.who, was), had);
                lines.delete(its);
                lines.set(n.who, now);
                if (p) people.set(n.who, { ...p, live: { ...p.live, chapter: n.chapter } });
                for (const where of [...unread.keys()]) if (whoseIs(where) === n.who) unread.delete(where);
                for (const [where, many] of Object.entries(n.unread)) unread.set(where, many);
                emit("chapter", n.who);
                emit("unread", n.who);
                break;
            }
            case "chapters": emit("chapters", n.who); if (n.gone) without(n.gone); break;
            case "room": rooms.set(n.room.id, n.room); if (!lines.has(roomKey(n.room.id))) lines.set(roomKey(n.room.id), []); emit("cast", roomKey(n.room.id)); break;
            case "room-gone": rooms.delete(n.id); lines.delete(roomKey(n.id)); unread.delete(roomKey(n.id)); emit("cast", roomKey(n.id)); break;
            case "chat": {
                const where = chatKey(n.chat.id), was = chats.get(n.chat.id), { live: _, at: __, ...now } = n.chat, before = was ? (({ live: _, at: __, ...x }) => JSON.stringify(x))(was) : "";
                // (what was said in one from another day is asked for once somebody opens it. A new one has nothing to ask for)
                if (!was) lines.set(where, []);
                chats.set(n.chat.id, n.chat);
                emit("person", where);
                if (JSON.stringify(now) !== before || was?.at !== n.chat.at) emit("cast", where);
                break;
            }
            case "chat-gone": { const where = chatKey(n.id); chats.delete(n.id); lines.delete(where); saying.delete(where); unread.delete(where); emit("cast", where); break; }
            case "saying": saying.set(n.where, n.saying); emit("saying", n.where); break;
            case "settings": settings = n.settings; dress(); emit("cast", ""); break;
            case "harnesses": harnesses = n.harnesses; emit("cast", ""); break;
            case "sources": knows(n.sources); emit("cast", ""); break;
            case "servers": {
                // (one that's here now isn't among theirs any more, and one that was removed may be there again)
                const had = servers.map((s) => s.id).join();
                servers = n.servers;
                emit("cast", "");
                if (theirs && had !== servers.map((s) => s.id).join()) void ask.lookForServers().catch(failed);
                break;
            }
            case "marks": marks = n.marks; emit("cast", ""); break;
            case "wants-key": emit(n.server ? "wants-server" : "wants-key", n.id); break;
            case "ahead": ahead = n.live && { harness: n.harness, live: n.live }; emit("ahead", n.why ?? ""); break;
            case "line": {
                const all = lines.get(n.where), here = reading(n.where);
                all?.push(n.line);
                if (saying.get(n.where)?.id === n.line.id) saying.delete(n.where);
                // (a room can go on for days without anybody looking: what's far back is asked for again)
                if (all && all.length > 1200 && !here) all.splice(0, all.length - 400);
                if (here) ask.read(n.where); else if (isNews(n.where, n.line)) { unread.set(n.where, (unread.get(n.where) ?? 0) + 1); emit("unread", n.where); }
                emit("line", n.where, n.line);
                const who = whoseIs(n.where), told = people.has(who) ? inAgora(who, exactly(n.where), n.line) : null, together = lines.get(AGORA);
                if (told && together) { together.push(told); if (together.length > 1200) together.splice(0, together.length - 400); emit("line", AGORA, told); }
                break;
            }
            case "cleared": lines.set(n.where, n.lines); emit("cleared", n.where); break;
            case "guests": guests = n.guests; emit("cast", "guests"); break;
            case "extensions": extensions = n.extensions; emit("extensions", ""); break;
            case "coming": coming.set(n.id, n.share); emit("coming", n.id); break;
            case "looks": looks = n.looks; emit("looks", ""); break;
            case "out": { const were = out; out = n.out; for (const who of new Set([...Object.keys(were), ...Object.keys(out)])) if (who in were !== who in out) emit("cast", who); break; }
            case "extension-says": for (const fn of says) fn(n.id, n.what, n.data); break;
            case "read": if (unread.delete(n.where)) emit("unread", n.where); break;
        }
    };
    // (what happens while the first picture of it all is on its way comes after it)
    bridge.news((n) => { late.push(n); if (!pressed) catchUp(); });
    const s = await bridge.call("snapshot") as Snapshot;
    for (const a of s.assistants) people.set(a.id, a);
    for (const r of s.rooms) rooms.set(r.id, r);
    for (const c of s.chats) chats.set(c.id, c);
    for (const [k, v] of Object.entries(s.saying)) saying.set(k, v);
    for (const [k, v] of Object.entries(s.lines)) lines.set(k, v);
    for (const [k, v] of Object.entries(s.unread)) unread.set(k, v);
    ({ harnesses, marks, settings, home, guests, extensions, looks, out, servers } = s);
    knows(s.sources);
    dress();
    emit("looks", "");
    hears = hear;
    // (a window stays open for days: past midnight, what was said today was said yesterday)
    const date = (): string => new Date(Date.now()).toDateString();
    let today = date();
    const look = (): void => { const is = date(); if (is !== today) { today = is; emit("day", is); } };
    setInterval(look, 20_000);
    window.addEventListener("focus", look);
    // (a line that the picture has already isn't said twice)
    for (const n of late.splice(0)) if (n.type !== "line" || !lines.get(n.where)?.some((l) => l.at === n.line.at && l.text === n.line.text && l.from === n.line.from)) hear(n);
}
