// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an assistant can change in Agorable when the user asks it to: whatever they could change themselves in the window.
// Most of it is shown to them first, word for word, and they agree with a button. What only changes how something looks, or
// what an assistant could change about itself anyway, is done at once.
//
// The tables below have everything that's on a card, in a room, about a chat and in the settings: something new there doesn't
// compile before it's said here how an assistant changes it.

import * as fs from "node:fs";
import * as path from "node:path";
import { inWords, switching } from "../shared/context.ts";
import { bodies, COLORS, freshBody, freshColor, PLACES } from "../shared/looks.ts";
import { keysOf, written } from "../shared/keys.ts";
import { apart, fits, gaps, isAddress, isKey, settled, split } from "../shared/mcp.ts";
import { bare, list } from "../shared/names.ts";
import { aboutOf, howMany, knows, titles } from "../shared/notes.ts";
import { arranged, partOf, PARTS } from "../shared/parts.ts";
import { effortName, isLocal, leaves, LOCAL, LOCALS, modelIn } from "../shared/runs.ts";
import type { Runs } from "../shared/runs.ts";
import { OWLS } from "../shared/owl.ts";
import { DAYS, isTime, nextDue, which } from "../shared/times.ts";
import { chapterKey, roomKey } from "../shared/types.ts";
import type { Assistant, Chapter, Chat, McpFound, McpServer, Model, RoomInfo, Settings, Time } from "../shared/types.ts";
import type { Agora } from "./agora.ts";
import { slug } from "./files.ts";
import { sumsOf } from "./memory.ts";
import { obj, unhidden } from "./running.ts";
import { idOf } from "./servers.ts";

/** Something that an assistant wants to have done. */
export interface Deed {
    /** As the question says it, after "May I?". */
    what: string;
    /** What a yes is about, in full. */
    detail: string;
    change?: { before: string; after: string };
    /** Nobody has to be asked. */
    free: boolean;
    /** Does it, and says what the assistant should know then. */
    act(): string | Promise<string>;
}

/** What the computer has to do with it: only the app knows how. */
export interface System {
    /** Whether Agorable starts with the computer. Without a value, it only says so. */
    starts(on?: boolean): boolean | Promise<boolean>;
    /** Whether any terminal has the "agorable" command. */
    command(on?: boolean): boolean | Promise<boolean>;
}

type Args = Record<string, unknown>;
/** What changes, line by line, for the user to read. What gives something away comes first, and what's long comes last: it could
 *  have pushed the rest out of sight. */
interface Row { key: string; before: string; after: string; late: number }
const LONG = 200;
/** (a text of several lines stands apart: none of them can pass for one of ours) */
const named = (name: string, s: string): string => (s.includes("\n") ? `${name}:\n${s.split("\n").map((l) => `    ${l}`).join("\n")}` : `${name}: ${s}`);
interface Field<T = unknown> {
    /** What it's for, in a few words. */
    about: string;
    /** Never asked: it only changes what's seen. */
    free?: true;
    /** Not asked when an assistant changes its own. */
    own?: true;
    /** What a yes gives away: that's what the user reads first. */
    much?: true;
    choices?: (x: { a: Agora; is: T }) => Record<string, string> | string[];
    /** Makes it out of what was given, or throws what's wrong with that. */
    as(v: unknown, x: { a: Agora; is: T }): unknown;
    /** As it's shown to the user. given: what the assistant said, when that's what it comes from. is: what it's a part of. other: how it was
     *  before, or how it would be then. */
    show?: (v: never, a: Agora, given: unknown, is: T, other: never) => string;
    /** What an assistant that looks it up is told, when that isn't all there is. */
    tells?: (v: never, a: Agora) => unknown;
}

const words = (most: number) => (v: unknown): string => { const s = String(v ?? "").trim(); if (s.length > most) throw new Error(`that's too long: ${most} characters at most`); return s; };
/** On one line, whatever it had: the others read it among their own instructions. */
const line = (most: number) => (v: unknown): string => words(most)(String(v ?? "").replace(/\s+/g, " "));
const name = (most: number) => (v: unknown): string => { const s = line(most)(v); if (!s) throw new Error("it can't be empty"); return s; };
const yes = (v: unknown): boolean => { if (typeof v === "boolean") return v; if (v === "true" || v === "false") return v === "true"; throw new Error("it's true or false"); };
/** One of those, by its id, or by what the user calls it. "": none, where that means something. */
const one = (from: Record<string, string> | string[], v: unknown): string => { const all = Array.isArray(from) ? from : Object.keys(from), s = String(v ?? ""), same = (x?: string): boolean => x?.toLowerCase() === s.toLowerCase(), it = all.find(same) ?? (Array.isArray(from) ? undefined : all.find((x) => same(from[x]))); if (it === undefined) throw new Error(`it's one of these: ${all.join(", ")}`); return it; };
const folder = (v: unknown): string | null => {
    const s = String(v ?? "").trim();
    if (!s) return null;
    if (!path.isAbsolute(s)) throw new Error("it has to be a full path");
    if (!fs.existsSync(s) || !fs.statSync(s).isDirectory()) throw new Error(`there's no folder ${s}`);
    return path.resolve(s);
};
const truth = (is: string, isnt: string) => (v: boolean): string => (v ? is : isnt);

/** Programs that somebody can run on, and the models that one of them has. */
/** Whether nobody's signed in there, as far as it says. That's something between that program and the user. */
const signedOut = (a: Agora, id: string): boolean => a.harnesses.find((h) => h.id === id)?.signed === false, SIGNS = "Nobody's signed in there: the user does that in Settings, Providers.";
const library = (a: Agora): Record<string, string> => Object.fromEntries(a.settings.servers.map((s) => [s.id, s.name]));
const programs = (a: Agora): Record<string, string> => Object.fromEntries(a.harnesses.filter((h) => h.used).map((h) => [h.id, h.version === null ? `${h.program}, which isn't on this computer` : signedOut(a, h.id) ? `${h.program}, where nobody's signed in` : h.program]));
/** What can be set up to run on, of what Agorable knows by itself. */
const providers = (a: Agora): Record<string, string> => Object.fromEntries([...a.harnesses.filter((h) => a.isOwn(h.id)).map((h) => h.id), ...LOCALS].map((id) => [id, a.nameOf(id)!]));
/** (one that isn't used can still do the work for a model from somewhere else: what's wrong with that otherwise is said by Agora.check) */
const program = (a: Agora, v: unknown): string => { const by = new Set(a.sources.all().flatMap((s) => s.by)); return one({ ...Object.fromEntries(a.harnesses.filter((h) => by.has(h.id)).map((h) => [h.id, h.program])), ...programs(a) }, v); };
/** Its own, and those that come from somewhere else: whoever can't run on one of those is changed for one that can (see `able`). */
const models = (a: Agora, harness: string): Record<string, string> => Object.fromEntries([["default", `as it's set up there: ${says(a, { harness, model: "default", effort: null })}`], ...(a.harnesses.find((h) => h.id === harness)?.models ?? []).map((m) => [m.id, m.name]), ...a.sources.all().flatMap((s) => (s.by.length ? s.models.filter((m) => m.tools).map((m) => [`${m.id}@${s.id}`, `${m.name}, ${s.here && !m.away ? "on this computer" : `at ${s.name}`}`]) : []))]);
/** The one that's meant: by its id, by what it's called, or by what its kind is called ("opus"), and that's the newest then. */
const model = (a: Agora, harness: string, v: unknown): string => { const its = modelsOf(a, harness), s = String(v ?? "").trim() || "default"; return modelIn(its, s)?.id ?? its.find((m) => m.name.toLowerCase().startsWith(`${s.toLowerCase()} `))?.id ?? one(models(a, harness), s); };
const modelsOf = (a: Agora, harness: string): Model[] => a.harnesses.find((h) => h.id === harness)?.models ?? [];
type On = Pick<Runs, "harness" | "model" | "effort">;
/** What that comes down to, as the window says it. */
const comes = (a: Agora, on: On): { model: string | null; effort: string | null } => { const { model, effort } = a.comesTo({ permissions: null, ...on }); return { model: model?.name ?? null, effort: effort && effortName(effort) }; };
const says = (a: Agora, on: On): string => { const { model, effort } = comes(a, on); return [model ?? "nobody can say", effort].filter(Boolean).join(", "); };
const usually = (s: string | null, chosen: boolean): string => (chosen ? s ?? "" : s ? `${s} (default)` : "default");
/** How hard that model can think. */
const strengths = (a: Agora, on: On): Record<string, string> => Object.fromEntries(a.comesTo({ permissions: null, ...on }).efforts.map((e) => [e, effortName(e)]));
const strength = (v: unknown, a: Agora, on: On): string | null => { const all = strengths(a, on); if (v === null || v === "" || v === "default") return null; if (!Object.keys(all).length) throw new Error("that model has only one way to think"); return one(all, v); };
const MODEL = "the model it runs on", EFFORT = "how hard that model thinks: more of that takes longer, and more of the user's plan. Empty: as it's set up for that model";
/** The program that goes with a model, when only the model was said. And how hard one thinks, where that's in its name. */
const able = (a: Agora, given: Args, now: string, [harness, model, effort]: [string, string, string] = ["harness", "model", "effort"]): void => {
    const is = model in given && !(harness in given) ? a.runsOn(String(given[model]), now) : now, id = String(given[model] ?? ""), its = modelIn(modelsOf(a, String(given[harness] ?? is)), id)?.also?.[id];
    if (is !== now) given[harness] = is;
    if (its && !(effort in given)) given[effort] = its;
};
const ROOMS: Record<string, string> = { 16384: "16,000 tokens", 32768: "32,000 tokens", 65536: "64,000 tokens", 131072: "128,000 tokens", 262144: "256,000 tokens" };
const looks = (a: Agora, harness: string): Record<string, string> => Object.fromEntries(bodies(harness, a.bodies).map((b) => [b, a.bodies[b]!.name]));
const HOW_MUCH = { auto: "Auto: each action is checked, and what looks risky is blocked", edits: "Accept edits: it changes files, and asks for the rest", ask: "Ask first, before files and commands", never: "Never ask: nothing is checked" };
/** As the window says it. */
const LEVEL = { auto: "Auto", edits: "Accept edits", ask: "Ask first", never: "Never ask" };
const level = (v: keyof typeof LEVEL | null, a: Agora): string => usually(LEVEL[v ?? a.settings.permissions], v !== null);

/** Of a body that's said by its id, or by its name. Null: there's none like that, and that's said elsewhere. */
const coatsOf = (a: Agora, species: unknown): string[] | null => { const all = a.bodies; try { return all[one(Object.fromEntries(Object.entries(all).map(([id, b]) => [id, b.name])), species)]?.coats ?? null; } catch { return null; } };

const CARD: Record<Exclude<keyof Assistant, "id" | "times">, Field<Assistant>> = {
    name: { about: "what it's called", own: true, as: name(18) },
    job: { about: "what it's for, in a few words, for the user and for the others", own: true, as: line(60) },
    role: { about: "what it does, and what it never does: its instructions", own: true, as: words(20_000) },
    personality: { about: "how it is", own: true, as: words(4000) },
    species: { about: "its body", own: true, choices: ({ a, is }) => looks(a, is.harness), as: (v, { a, is }) => one(looks(a, is.harness), v), show: (v: string, a) => a.bodies[v]?.name ?? v },
    coat: { about: "the colour of its body", own: true, choices: ({ a, is }) => a.bodies[is.species]?.coats ?? [], as: (v, { a, is }) => one(a.bodies[is.species]?.coats ?? [], v) },
    pinned: { about: "whether it's in the list while it's asleep too", free: true, as: yes, show: truth("always", "when awake") },
    resumes: { about: "whether it goes on where it was when Agorable is closed and opened again, or begins again from its memory", own: true, as: yes, show: truth("goes on", "begins again") },
    always: { about: "whether it's awake all the time, from when Agorable starts. If not, it's awake when it's needed", much: true, as: yes, show: truth("always", "when needed") },
    first: { about: "what it has to do when it starts with nobody writing to it. Empty: nothing", much: true, as: words(4000) },
    folder: { about: "the folder it works on, as a full path. Empty: nothing in particular", much: true, as: folder },
    harness: { about: 'the program it runs on. The conversation is carried over to another one. With "new_conversation": true next to it, it starts a new one instead, and only has its memory', choices: ({ a }) => programs(a), as: (v, { a }) => program(a, v), show: (v: string, a) => a.nameOf(v) ?? v },
    model: { about: MODEL, choices: ({ a, is }) => models(a, is.harness), as: (v, { a, is }) => model(a, is.harness, v), show: (v: string, a, _, is) => usually(comes(a, { ...is, model: v, effort: null }).model, v !== "default") },
    effort: { about: EFFORT, choices: ({ a, is }) => strengths(a, is), as: (v, { a, is }) => strength(v, a, is), show: (v: string | null, a, _, is) => usually(comes(a, { ...is, effort: v }).effort, v !== null) },
    permissions: { about: "how much it asks before it does something. Empty: as in the settings. With a model that comes from somewhere else than its program's own plan, nobody can check what it does: auto is the same as edits then", much: true, choices: () => HOW_MUCH, as: (v) => (v === null || v === "" ? null : one(HOW_MUCH, v)), show: level },
    wakes: {
        about: 'whom it may wake up without asking: a list of ids, or "anybody"', much: true,
        as: (v, { a, is }) => (v === "anybody" ? v : (Array.isArray(v) ? v : String(v ?? "").split(",").filter((x) => x.trim())).map((x) => { const who = a.find(x); if (!who || who.id === is.id) throw new Error(who ? "it can't be itself" : `there's no assistant called "${String(x)}"`); return who.id; })),
        show: (v: Assistant["wakes"], a) => (v === "anybody" ? "anybody" : v.map(a.name).join(", ")),
    },
    ownMemory: { about: "whether it remembers in a way of its own, from before it came here. If not, Agorable keeps its memory", as: yes, show: truth("its own", "Agorable's") },
    options: { about: "options for the program it runs on, as they'd be typed in a terminal. Few people need that", much: true, as: words(4000) },
    env: {
        about: "variables for its environment, by name. Those you give are added; null takes one away. Few people need that", much: true,
        as: (v, { is }) => {
            if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('it\'s names and values: {"NAME": "value"}');
            const all: Record<string, string> = { ...is.env };
            for (const [k, x] of Object.entries(v)) if (x === null) delete all[k]; else all[k] = String(x);
            return all;
        },
        // (the others may be keys, and what's shown comes back to the assistant too)
        show: (v: Record<string, string>, _, given) => Object.entries(v).map(([k, x]) => (Object.hasOwn(given ?? {}, k) ? `${k}=${x}` : k)).join(", "),
    },
    servers: {
        about: "which servers with tools (MCP) it has, of those in the user's library: a list of all that it should have. Those of its folder come by themselves. To add one to the library, there's servers in the settings", much: true,
        choices: ({ a }) => library(a), as: (v, { a }) => { const said = all(v).map((x) => one(library(a), x)); return Object.keys(library(a)).filter((id) => said.includes(id)); }, show: (v: string[], a) => list(v.map((id) => library(a)[id] ?? id)),
    },
    connectors: { about: "whether it also has the connectors that the user has on claude.ai (Slack, Gmail and the like). They come with the account, so only on Claude Code", much: true, as: yes, show: truth("yes", "no") },
};

/** As a chat, as a place, and with what extensions have for them: a way of their own to show a room, or else their page. */
const views = (a: Agora): Record<string, string> => ({ chat: "A chat", place: "A place", ...Object.fromEntries(a.extensions.list().flatMap((x) => (x.on && (x.view || x.page) ? [[partOf(x.id), x.name]] : []))) });
/** Those there are, those that extensions bring, and those that were drawn for that room. */
const pictures = (a: Agora, r: RoomInfo): Record<string, string> => ({ ...PLACES, ...Object.fromEntries([...a.extensions.places, ...r.drawn].map((d) => [d.id, d.name])) });
const ROOM: Record<Exclude<keyof RoomInfo, "id" | "members" | "drawn">, Field<RoomInfo>> = {
    // (those two are for whoever is in it)
    name: { about: "what it's called", as: name(30) },
    about: { about: "what it's about, in a few words", as: line(120) },
    scene: { about: "the picture behind it", free: true, choices: ({ a, is }) => pictures(a, is), as: (v, { a, is }) => one(pictures(a, is), v), show: (v: string, a) => PLACES[v] ?? [...a.extensions.places, ...a.allRooms().flatMap((r) => r.drawn)].find((d) => d.id === v)?.name ?? v },
    view: { about: "how the user sees it: as a chat, as a place where everybody stands and speaks in bubbles, or with what an extension shows beside what's said there", free: true, choices: ({ a }) => views(a), as: (v, { a }) => one(views(a), v), show: (v: string, a) => views(a)[v] ?? "A chat" },
    color: { about: `its colour, as #RRGGBB. For instance ${COLORS.join(", ")}`, free: true, as: (v) => { if (!/^#[0-9a-f]{6}$/i.test(String(v))) throw new Error("it's written as #4E73D2"); return String(v).toUpperCase(); } },
};

/** What a picture that isn't there yet should look like. */
function drawn(v: unknown, given: Args): string {
    const s = line(600)(v);
    if (!s) throw new Error("Say in draw what it should look like.");
    if ("scene" in given) throw new Error("Either scene, for a picture that's there, or draw, for another one.");
    return s;
}

const CHAT: Record<Exclude<keyof Chat, "id" | "named" | "shell" | "began" | "at" | "offer">, Field<Chat>> = {
    title: { about: "what it's called in the list", own: true, as: name(60) },
    pinned: { about: "whether it stays in the list. If not, it's there for the day, and can be looked for after that", free: true, as: yes, show: truth("always", "for the day") },
    harness: { about: "the program it runs on. The conversation is carried over to another one", choices: ({ a }) => programs(a), as: (v, { a }) => program(a, v), show: (v: string, a) => a.nameOf(v) ?? v },
    model: { about: MODEL, choices: ({ a, is }) => models(a, is.harness), as: (v, { a, is }) => model(a, is.harness, v), show: (v: string, a, _, is) => usually(comes(a, { ...is, model: v, effort: null }).model, v !== "default") },
    effort: { about: EFFORT, choices: ({ a, is }) => strengths(a, is), as: (v, { a, is }) => strength(v, a, is), show: (v: string | null, a, _, is) => usually(comes(a, { ...is, effort: v }).effort, v !== null) },
    permissions: { about: "how much it asks before it does something. Empty: as in the settings", much: true, choices: () => HOW_MUCH, as: (v) => (v === null || v === "" ? null : one(HOW_MUCH, v)), show: level },
};

const TALK: Record<"title", Field<Chapter>> = { title: { about: "what it's called in the list", own: true, as: name(60) } };

/** What the parts of the list are called: those that are always there, and those of extensions. */
const parts = (a: Agora): Record<string, string> => ({ ...PARTS, ...Object.fromEntries(a.extensions.list().flatMap((x) => (x.on && x.rows ? [[partOf(x.id), x.rows.title]] : []))) });
function inOrder(a: Agora, v: unknown): string[] {
    const is = parts(a), said = all(v).map((s) => {
        const it = Object.keys(is).find((id) => [id, is[id]!].some((n) => n.toLowerCase() === s.toLowerCase()));
        if (!it) throw new Error(`the list has no part called “${s}”. It has: ${Object.values(is).join(", ")}`);
        return it;
    });
    return arranged(said, Object.keys(is));
}

/** Of an assistant, and of a chat. */
const PLACE: Record<"out", Field<{ out: boolean }>> = {
    out: { about: "whether it's out on the user's desktop: it stands there, and what it says to the user is over its head too", free: true, as: yes, show: truth("on the desktop", "in the window") },
};

const ofChats = (a: Agora, s: Settings): On => ({ harness: s.chatsOn || a.usual, model: s.chatsModel, effort: s.chatsEffort });
const PERCH: Record<Settings["perch"], string> = { up: "Standing", peeks: "Peeking", off: "Hidden" };
const SIZES: Record<string, string> = { 2: "Small", 3: "Medium", 4: "Big" };
const SETTINGS: Record<keyof Settings, Field<Settings>> = {
    look: { about: "light or dark", free: true, choices: () => ({ system: "As the system", light: "Light", dark: "Dark" }), as: (v) => one(["system", "light", "dark"], v) },
    side: { about: "the list at the left", free: true, choices: () => ({ wide: "Whole", rail: "Folded into pictures" }), as: (v) => one(["wide", "rail"], v) },
    order: { about: 'the parts of that list, from the top, as in "Assistants, Rooms, Chats". What isn\'t said comes after', free: true, as: (v, { a }) => inOrder(a, v), show: (v: string[], a) => { const is = parts(a); return list(arranged(v, Object.keys(is)).map((x) => is[x]!)); } },
    title: { about: "what this Agorable is called, when there are several on this computer", free: true, as: line(24) },
    owl: { about: "the colour of the owl on its icon", free: true, choices: () => Object.keys(OWLS), as: (v) => one(Object.keys(OWLS), v) },
    perch: { about: "an assistant's mascot, on the box where the user writes to it: whole, only looking over its edge from behind, or not there", free: true, choices: () => PERCH, as: (v) => one(PERCH, v) },
    agora: { about: "how the Agora is shown, a page where the user sees what all assistants say to them: as one chat, or as a place where those who are awake stand", free: true, choices: () => ({ chat: "Chat", place: "Place" }), as: (v) => one(["chat", "place"], v) },
    sound: { about: "whether there's a sound when the user is told something", free: true, as: yes, show: truth("yes", "no") },
    visits: { about: "how the user is told: whoever has something for them comes out on their desktop, says it and goes back in, or it's a notification of the system", free: true, as: yes, show: truth("the mascots", "the system") },
    tell: { about: "what the user is told about when the window isn't in front", choices: () => ({ mine: "What's said to them in a conversation or a chat, and questions", all: "That, and what's said in rooms", nothing: "Nothing" }), as: (v) => one(["mine", "all", "nothing"], v), show: (v: Settings["tell"]) => ({ mine: "conversations", all: "rooms too", nothing: "none" })[v] },
    permissions: { about: "how much the assistants ask before they do something, when their card doesn't say", much: true, choices: () => HOW_MUCH, as: (v) => one(HOW_MUCH, v), show: (v: keyof typeof LEVEL) => LEVEL[v] },
    looksIn: {
        about: 'more folders where the user has a program set up for themselves, as full paths: {"claude": ["D:/work/claude"]}. Those you give are changed, and null is none. Nobody here runs with what\'s in there: each program has its settings in a folder of Agorable\'s. But what they have in there can be brought over, with bring', much: true,
        as: (v, { a, is }) => {
            if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('it\'s programs, and folders for each: {"claude": ["D:/work/claude"]}');
            const can = Object.fromEntries(a.harnesses.filter((h) => a.isOwn(h.id)).map((h) => [h.id, h.program])), all_ = { ...is.looksIn };
            for (const [k, x] of Object.entries(v)) { const id = one(can, k), dirs = [...new Set((Array.isArray(x) ? x : [x]).flatMap((d) => folder(d) ?? []))]; if (dirs.length) all_[id] = dirs; else delete all_[id]; }
            return all_;
        },
        show: (v: Settings["looksIn"], a) => Object.entries(v).map(([id, dirs]) => `${a.nameOf(id) ?? id}: ${list(dirs)}`).join("; ") || "none",
    },
    declined: {
        about: "which of the servers that the user has in their programs they don't want here, by name: they aren't offered those any more", free: true,
        as: (v, { a, is }) => { const found = a.serversFound(); return all(v).map((x) => { const it = found.find((f) => f.id === x || f.name.toLowerCase() === x.toLowerCase())?.id ?? is.declined.find((id) => id === x); if (!it) throw new Error(`there's no ${x} in their programs`); return it; }); },
        show: (v: string[], a) => { const found = a.serversFound(); return list(v.flatMap((id) => found.find((f) => f.id === id)?.name ?? [])) || "none"; },
    },
    providers: {
        about: "what there is to run on, of what Agorable knows by itself. Say all that there should be: what isn't said is removed, and whoever runs on that sleeps until they have something else. To add one more, there's program, and for services, sources",
        choices: ({ a }) => providers(a), as: (v, { a }) => { const said = all(v).map((x) => one(providers(a), x)); return Object.keys(providers(a)).filter((id) => said.includes(id)); }, show: (v: string[], a) => list(v.map((id) => a.nameOf(id) ?? id)),
    },
    stays: { about: "whether everybody stays at work when the window is closed. If not, that quits", as: yes, show: truth("yes", "no") },
    chatsOn: { about: "the program that new chats run on, and new assistants when nobody says which", choices: ({ a }) => programs(a), as: (v, { a }) => program(a, v), show: (v: string, a) => programs(a)[v] ?? a.nameOf(v) ?? "the first one that's there" },
    chatsModel: { about: "the model that new chats run on", choices: ({ a, is }) => models(a, is.chatsOn || a.usual), as: (v, { a, is }) => model(a, is.chatsOn || a.usual, v), show: (v: string, a, _, is) => usually(comes(a, { ...ofChats(a, is), model: v, effort: null }).model, v !== "default") },
    chatsEffort: { about: "how hard that model thinks in new chats. Empty: as it's set up for that model", choices: ({ a, is }) => strengths(a, ofChats(a, is)), as: (v, { a, is }) => strength(v, a, ofChats(a, is)), show: (v: string | null, a, _, is) => usually(comes(a, { ...ofChats(a, is), effort: v }).effort, v !== null) },
    sources: {
        about: 'other services that models come from, or other computers, by name: {"OpenRouter": {"at": "https://openrouter.ai/api/v1", "models": ["qwen/qwen3-coder"]}}. Those you give are added or changed, and null takes one away. If it wants a key, the user is asked for that in the window. Never ask for it yourself. Ollama and LM Studio on this computer aren\'t in here: those are added with program',
        as: (v, { is }) => {
            if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('it\'s names, and what each one is: {"OpenRouter": {"at": "https://…", "models": ["…"]}}');
            let all_ = [...is.sources];
            for (const [k, x] of Object.entries(v as Record<string, { at?: unknown; models?: unknown } | null>)) {
                const called = name(40)(k), was = all_.find((s) => [s.id, s.name.toLowerCase()].includes(called.toLowerCase())), at = String(x?.at ?? was?.at ?? "").trim().replace(/\/+$/, "");
                if (x === null) { all_ = all_.filter((s) => s !== was); continue; }
                if (!/^https?:\/\/[^\s/]+/i.test(at)) throw new Error(`where is ${called}? Its address goes in at, as in https://openrouter.ai/api/v1`);
                const models = x.models === undefined ? was?.models ?? [] : all(x.models).map((id) => was?.models.find((m) => m.id === id) ?? { id, name: id, room: null, tools: true }), same = was?.at === at && models.every((m) => was.models.includes(m));
                const s = { ...(was ?? { id: slug(called, (id) => isLocal(id) || all_.some((o) => o.id === id)), name: called }), at, models, speaks: same ? was.speaks : [] };
                all_ = was ? all_.map((o) => (o === was ? s : o)) : [...all_, s];
            }
            return all_;
        },
        show: (v: Settings["sources"]) => v.map((s) => `${s.name} (${s.at})${s.models.length ? `, with ${s.models.map((m) => m.id).join(", ")}` : ""}`).join("; "),
    },
    servers: {
        about: 'the user\'s library of servers with tools (MCP), by name: {"Linear": {"at": "https://mcp.linear.app/mcp"}} for one that\'s somewhere else, {"Files": {"runs": "npx -y @modelcontextprotocol/server-filesystem D:/papers"}} for one that\'s started here. Those you give are added or changed, and null takes one away. Assistants have those that are on their own page (servers), chats those with "chats": true, and whoever is new those with "fresh": true. "with" is what goes in its headers, or in its environment: {"LOG": "debug"}. What\'s a key goes in "needs", by its name alone: ["GITHUB_TOKEN"]. Where one goes into the address or the command itself, write ${NAME} there. The user is asked for that in the window, and to sign in where one does that. Never ask for a key yourself', much: true,
        as: (v, { is }) => inLibrary(v, is.servers),
        // (whatever differs is there in full, whoever said what. And what doesn't only as far as the assistant is told that anyway: what's shown
        // comes back to it)
        show: (v: McpServer[], _, given, __, other: McpServer[]) => v.map((s) => {
            const o = other.find((o) => o.id === s.id), moved = !o || o.at !== s.at || o.runs !== s.runs, as = (x: McpServer): string => JSON.stringify([x.at, x.runs, Object.entries(x.with).sort(), x.chats, x.fresh]);
            if (o ? as(o) === as(s) : given === undefined) return s.name;
            const more = Object.entries(s.with).map(([n, x]) => (x === null || o && Object.hasOwn(o.with, n) && o.with[n] === x ? n : `${n}=${x}`));
            return `${s.name} (${moved ? s.at || s.runs : isAt(s)}${more.length ? `, with ${more.join(", ")}` : ""}${s.chats ? ", for chats" : ""}${s.fresh ? ", for new assistants" : ""})`;
        }).join("; "),
        tells: (_, a) => Object.fromEntries(a.servers.list().map((s) => [s.id, { name: s.name, [s.at ? "at" : "runs"]: isAt(s), is: s.busy === "asked" ? "being tried" : s.wrong ? s.wrong.why : s.signed === false ? "The user has to sign in" : s.tools ? `works, ${s.tools.length} tools` : "not tried yet", chats: s.chats, fresh: s.fresh }])),
    },
    room: { about: "how much of a conversation the models on this computer keep in mind. More takes more of its memory, and is slower", choices: () => ROOMS, as: (v) => Number(one(ROOMS, v)), show: (v: number) => ROOMS[v] ?? `${v} tokens` },
    offers: { about: "whether a chat may offer, once, to go on as an assistant that remembers", free: true, as: yes, show: truth("yes", "no") },
    size: { about: "how big they are on the desktop", free: true, choices: () => SIZES, as: (v) => Number(one(SIZES, v)), show: (v: number) => SIZES[v] ?? String(v) },
    askKeys: { about: 'the keys that ask something from any program, as in "Ctrl+Space". No other program can use those then. Empty: none', as: (v) => { const s = String(v ?? "").trim(), keys = keysOf(s); if (s && !keys) throw new Error('it\'s a key with Ctrl, Alt or Super held, as in "Ctrl+Space" or "Ctrl+Alt+K"'); return keys ?? ""; }, show: (v: string) => written(v) || "none" },
};
const isAt = (s: McpServer): string => (s.at ? new URL(s.at).host : split(s.runs)[0] ?? "");
const isCalled = (s: McpServer, name: string): boolean => [s.id, s.name.toLowerCase()].includes(name.trim().toLowerCase());
/** The library, with what an assistant wants to have in there. */
function inLibrary(v: unknown, was: McpServer[]): McpServer[] {
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error('it\'s names, and what each one is: {"Linear": {"at": "https://…"}}');
    let all_ = was;
    const done = new Set<string>();
    for (const [k, x] of Object.entries(v as Record<string, Args | null>)) {
        const called = name(40)(k), old = all_.find((s) => isCalled(s, called)), id = old?.id ?? idOf(called, all_), odd = (...those: unknown[]): boolean => those.map(String).some((s) => unhidden(s) !== s);
        if (done.has(id)) throw new Error(`${called} is in there twice`);
        done.add(id);
        if (odd(called, x?.at ?? "", x?.runs ?? "", ...Object.entries(obj(x?.with)).flat())) throw new Error(`there's something in ${unhidden(called)} that nobody can see`);
        if (x === null) { all_ = all_.filter((s) => s !== old); continue; }
        if (typeof x !== "object") throw new Error(`what's ${called}? It has an address, in at, or a command that starts it, in runs`);
        const moves = "at" in x || "runs" in x;
        let at = moves ? String(x.at ?? "").trim() : old?.at ?? "", runs = moves ? line(4000)(x.runs) : old?.runs ?? "";
        if (!at === !runs) throw new Error(`what's ${called}? It has an address, in at, or a command that starts it, in runs`);
        if (at && !isAddress(at)) throw new Error(`where is ${called}? Its address goes in at, as in https://mcp.linear.app/mcp`);
        const more = x.with ?? {}, has: McpServer["with"] = { ...old?.with };
        if (moves) {
            const out = apart({ name: "", at, runs, with: {} }), key = Object.keys(out.with).find((k) => out.with[k]);
            if (key) throw new Error(`there's a key in ${at ? "that address" : "that command"}. Write \${${key}} in its place, and the user gives it in the window`);
            ({ at, runs } = out);
            // (what had its place in there goes nowhere else)
            if (old) for (const k of gaps(old)) delete has[k];
        }
        if (typeof more !== "object" || Array.isArray(more)) throw new Error('with is names and values: {"LOG": "debug"}');
        for (const [n, y] of Object.entries(more)) if (y === null) delete has[n]; else if (isKey(n, String(y))) throw new Error(`${n} looks like a key. Put its name in needs, and the user gives it in the window`); else has[n] = fits(n, words(4000)(y), !!at);
        for (const n of all(x.needs)) { fits(n, "", !!at); has[n] = null; }
        const is = settled({ at, runs, with: has }), moved = !old || old.at !== is.at || old.runs !== is.runs;
        const s: McpServer = {
            id, name: old?.name ?? called, ...is, fresh: "fresh" in x ? yes(x.fresh) : old?.fresh ?? false, chats: "chats" in x ? yes(x.chats) : old?.chats ?? false,
            ...(!moved && JSON.stringify(is.with) === JSON.stringify(old.with) ? { tools: old.tools, signs: old.signs, since: old.since } : { tools: null, signs: !moved && old.signs, since: Date.now() }),
        };
        all_ = old ? all_.map((o) => (o === old ? s : o)) : [...all_, s];
    }
    return all_;
}
const SYSTEM: Record<keyof System, Field> = {
    starts: { about: "whether Agorable starts with the computer", as: yes, show: truth("yes", "no") },
    command: { about: 'whether any terminal has the "agorable" command, for the user\'s scripts', as: yes, show: truth("yes", "no") },
};
// What each of those is called in the window, when it isn't the same.
const CALLED: Record<string, string> = {
    job: "Role", role: "Instructions", species: "Body", coat: "Colour", pinned: "In the list", resumes: "After a restart", always: "Awake", first: "On start", folder: "Folder", harness: "Program", options: "Launch options", servers: "MCP servers", connectors: "claude.ai connectors", wakes: "Can wake", ownMemory: "Memory", env: "Environment",
    about: "Topic", scene: "Background", view: "Shown as", color: "Colour", side: "List", order: "Order of the list", sound: "Sound", tell: "Notifications", visits: "Shown by", stays: "Keep running when closed", chatsOn: "New chats", chatsModel: "Model of new chats", chatsEffort: "Effort of new chats", sources: "Services", providers: "Providers", looksIn: "Also looks in", declined: "Not offered any more", room: "Context of local models", offers: "Chats offer to become assistants", size: "Mascots on the desktop", perch: "Mascot in the conversation", askKeys: "Quick question", out: "Where it is", starts: "Start with the computer", command: "The “agorable” command", title: "Name",
};
const called = (key: string): string => CALLED[key] ?? key.charAt(0).toUpperCase() + key.slice(1);

const SAME = "That's how it is already: nothing to change.";
const all = (x: unknown): string[] => (Array.isArray(x) ? x : String(x ?? "").split(",")).map((s) => String(s).trim()).filter(Boolean);
/** What counts only from the next time it wakes up. */
const LATER = ["role", "personality", "name", "job", "folder", "options", "env", "ownMemory"];
/** What it starts again for, once its turn is over. */
const AGAIN = ["harness", "model", "effort", "permissions", "servers", "connectors"];

interface Meant { kind: "assistant" | "room" | "extension" | "provider" | "chat" | "settings"; id: string }

export class Deeds {
    private a: Agora;
    private system: System | null;
    constructor(a: Agora, system: System | null) { this.a = a; this.system = system; }

    /** What that tool would do, or what it has to say when there's nothing to do. Null: it isn't one of these. */
    async of(me: string, tool: string, args: Args): Promise<Deed | string | null> {
        switch (tool) {
            case "look_up": return this.lookUp(me, args);
            case "set_time": return this.setTime(me, args);
            case "change": return this.change(me, args);
            case "hatch": return this.hatch(me, args);
            case "make_room": return this.makeRoom(me, args);
            case "remove": return this.remove(me, args);
            case "sleep": return this.sleep(me, args);
            case "restart": return this.restart(me);
            case "search": { const words = String(args.words).trim(); return { what: `Search all conversations for “${words}”`, detail: "", free: false, act: () => this.a.findFor(me, words) }; }
            default: return null;
        }
    }

    private restart(me: string): Deed {
        const cut = this.a.cut().filter((name) => name !== this.a.name(me));
        return { what: "Restart Agorable", detail: cut.length ? `This interrupts ${cut.join(", ")}.` : "", free: false, act: () => { this.a.restart({ by: me }); return "It's restarting. Go on with your work: you'll be told once it's back."; } };
    }

    // ---------- what's meant ----------

    /** What somebody calls something: an assistant, a room, an extension, a provider that's set up, a chat, the settings, or one of an
     *  assistant's conversations. */
    private async meant(me: string, x: unknown): Promise<Meant | { kind: "conversation"; id: string; with: Assistant; is: Chapter }> {
        const is = this.named(me, x);
        if (is) return is;
        // (what somebody's conversations are called is in files)
        const { a } = this, s = String(x).trim(), [, whose, which = ""] = /^([^/]+)\/(.+)$/.exec(s) ?? [], p = whose === undefined ? null : a.find(whose), one = p && (await a.chaptersOf(p.id)).find((c) => c.id === which || c.title.toLowerCase() === which.toLowerCase());
        if (one) return { kind: "conversation", id: chapterKey(p.id, one.id), with: p, is: one };
        throw new Error(`There's nothing called "${s}". look_up without anything has all there is.`);
    }
    /** Null: nothing is called that. */
    private named(me: string, x: unknown): Meant | null {
        const { a } = this, s = String(x ?? "").trim(), [, kind, rest] = /^(assistant|room|extension|provider|chat):(.+)$/i.exec(s) ?? [], low = s.toLowerCase();
        if (["you", "me", "myself", "yourself", "this chat"].includes(low)) return me.startsWith("chat:") ? { kind: "chat", id: me.slice(5) } : { kind: "assistant", id: me };
        const found = [
            { kind: "assistant" as const, id: a.find(rest ?? s)?.id }, { kind: "room" as const, id: a.roomNamed(rest ?? s)?.id },
            { kind: "extension" as const, id: a.extensions.list().find((e) => [e.id, e.name.toLowerCase()].includes((rest ?? s).toLowerCase()))?.id },
            { kind: "provider" as const, id: a.settings.providers.find((id) => [id, a.nameOf(id)?.toLowerCase()].includes((rest ?? s).toLowerCase())) },
        ].flatMap((f) => (f.id && (!kind || f.kind === kind.toLowerCase()) ? [{ kind: f.kind, id: f.id }] : []));
        if (found.length > 1) throw new Error(`There are several things called "${s}". Say which: ${found.map((f) => `"${f.kind}:${f.id}"`).join(", ")}.`);
        if (found[0]) return found[0];
        if (["settings", "agorable"].includes(low)) return { kind: "settings", id: "" };
        // (titles are only words, so they come last)
        const said = (rest ?? s).toLowerCase(), chats = a.chats.list().filter((c) => c.id === said || c.title.toLowerCase() === said).sort((x, y) => y.at - x.at);
        return chats[0] && (!kind || kind.toLowerCase() === "chat") ? { kind: "chat", id: chats[0].id } : null;
    }
    private someone(me: string, x: unknown): Assistant {
        if ((x === undefined || x === null || x === "") && me.startsWith("chat:")) throw new Error("You're a chat, and that's for an assistant. Say which one: people has who's there. If none of them is right for it, hatch one.");
        if (x === undefined || x === null || x === "") return this.a.get(me);
        const m = this.named(me, x);
        if (m?.kind !== "assistant") throw new Error(m ? `"${String(x)}" isn't an assistant.` : `There's nobody called "${String(x)}". people has who's there.`);
        return this.a.get(m.id);
    }

    // ---------- how it is now ----------

    private async lookUp(me: string, args: Args): Promise<string> {
        const { a } = this;
        if (args.what === undefined || args.what === "") {
            const ones = (title: string, x: string[]): string => `${title}: ${x.join(", ") || "none"}.`;
            return [ones("Assistants", a.people().map((p) => `${p.name} (${p.id})${p.id === me ? ", you" : ""}`)), ones("Rooms", a.allRooms().map((r) => `${r.name} (${r.id})`)), ones("Extensions", a.extensions.list().map((x) => `${x.name} (${x.id}), ${x.on ? "on" : "off"}`)), `Chats: ${a.chats.list().length || "none"}. look_up with "chats" says which.`, 'And "settings", for Agorable itself. look_up with one of them says all that can be changed there.'].join("\n");
        }
        if (/^chats$/i.test(String(args.what).trim())) return a.chats.list().sort((x, y) => y.at - x.at).slice(0, 60).map((c) => `- ${c.title} (chat:${c.id}), ${new Date(c.at).toISOString().slice(0, 10)}${`chat:${c.id}` === me ? ", you" : ""}`).join("\n") || "There are no chats.";
        if (/^conversations$/i.test(String(args.what).trim())) return me.startsWith("chat:") ? "A chat is only one." : (await a.chaptersOf(me)).slice(0, 60).map((c) => `- ${c.title} (${chapterKey(me, c.id)}), ${new Date(c.at).toISOString().slice(0, 10)}${c.id === a.live(me).chapter ? ", this one" : ""}`).join("\n") || "There's only this one.";
        if (/^programs$/i.test(String(args.what).trim())) return this.more();
        const m = await this.meant(me, args.what);
        if (m.kind === "conversation") return [`${m.is.title} (id: ${m.id}), a conversation between the user and ${m.with.id === me ? "you" : m.with.name}. With change:`, ...this.fields(TALK, m.is, false)].join("\n");
        if (m.kind === "chat") { const c = a.chats.get(m.id); return [`${c.title} (id: chat:${c.id}), a chat${`chat:${c.id}` === me ? ": that's you" : ""}. With change:`, ...this.fields(CHAT, c, false), ...this.fields(PLACE, this.isOut(`chat:${c.id}`), false)].join("\n"); }
        if (m.kind === "assistant") {
            const p = a.get(m.id);
            const { context } = a.live(p.id);
            return [`${p.name} (id: ${p.id})${p.id === me ? ", that's you" : ""}.${context ? ` Its context: ${inWords(context).join(". ")}.` : ""} With change:`, ...this.fields(CARD, p, m.id === me), ...this.fields(PLACE, this.isOut(p.id), false), ...this.hears(p),
                `With set_time, what it has to do at set times: ${p.times.length ? "" : "nothing yet."}`, ...p.times.map((t) => `- ${t.at}, ${which(t)}: ${t.what} (id: ${t.id})`)].join("\n");
        }
        if (m.kind === "room") {
            const r = a.room(m.id);
            return [`${r.name} (id: ${r.id}). With change:`, ...this.fields(ROOM, r, false), "- draw (another picture behind it, that isn't there yet: what it should look like, or what should be different from the one it has, in the user's words. It's drawn in half a minute or so, and they see it before it goes there)", ...(a.hasCleared(roomKey(r.id)) ? ["- cleared (what was said there was cleared: false brings it back)"] : []), `- members (who's in it besides the user, as a list of ids; or add and remove, for some of them): ${JSON.stringify(r.members)}`].join("\n");
        }
        if (m.kind === "extension") { const x = a.extensions.list().find((e) => e.id === m.id)!; return `${x.name} (id: ${x.id})${x.what ? `: ${x.what}` : ""}. With change:\n- on (whether it's there): ${x.on}${x.page ? `\n- window (whether its page is in a window of its own, for another screen, and not among the tabs): ${x.apart}` : ""}${x.page && !x.view ? `\n- rooms (where its page is as well, next to Chat and Place, beside what's said there: a list of ids): ${JSON.stringify(x.rooms)}` : ""}${x.wrong ? `\nIt's broken: ${x.wrong}` : ""}`; }
        return ["Agorable's settings. With change:", ...this.fields(SETTINGS, a.settings, false), ...(this.system ? this.fields(SYSTEM, await this.isSet(), false) : []), '- program (one more to run on, by its name. look_up with "programs" has them. One that isn\'t in there takes an extension)', ...this.offered()].join("\n");
    }
    /** All that can be added to run on: what Agorable knows by itself, and what's in the public list. */
    private async more(): Promise<string> {
        const [own, listed] = await Promise.all([this.known(), this.a.listed().catch((err: Error) => err.message)]), get = (site: string): string => ` The user has to get it first: ${site}`, HERE = " It's on this computer.", has = (id: string): string => ` It's added already.${signedOut(this.a, id) ? ` ${SIGNS}` : ""}`;
        return ['Programs that can be added to run on. With change: {"what": "settings", "to": {"program": "Goose"}}',
            ...own.map((x) => `- ${x.name} (${x.id}).${x.used ? has(x.id) : x.there ? HERE : this.a.canGet(x.id) ? " It isn't on this computer: Agorable downloads it then, only for itself." : get(x.site)}`),
            ...(typeof listed === "string" ? [`There are more in a public list. ${listed}`] : ["From a public list:", ...listed.map((x) => `- ${x.name} (${x.id}), by ${x.by}: ${x.what}${x.added ? `${has(x.id)}${x.newer ? " There's a newer version: adding it once more updates it." : ""}` : x.how === "here" ? HERE : x.needs ? ` It needs ${x.needs.name}: ${x.needs.site}` : x.how === "site" ? get(x.site) : ""}`)])].join("\n");
    }
    /** What Agorable knows by itself, and whether that's on this computer. */
    private async known(): Promise<{ id: string; name: string; used: boolean; there: boolean; site: string }[]> {
        const { a } = this, [on, from] = await Promise.all([a.look(), a.lookAround(true)]);
        return [...on.filter((h) => a.isOwn(h.id)).map((h) => ({ id: h.id, name: h.program, used: h.used, there: h.version !== null, site: h.site })), ...LOCALS.map((id) => ({ id, name: LOCAL[id].name, used: a.settings.providers.includes(id), there: from.some((s) => s.id === id), site: LOCAL[id].site }))];
    }
    /** Who has nothing to run on once those are gone. */
    private left(gone: string[], from?: string[]): string { const who = this.a.needs(gone, from).map((p) => p.name); return who.length ? `${list(who)} ${who.length > 1 ? "need" : "needs"} something else to run on then, and ${who.length > 1 ? "sleep" : "sleeps"} until that's chosen` : ""; }
    /** What becomes of what that program has in Agorable then. */
    private goesWith(id: string): string { const h = this.a.harnesses.find((x) => x.id === id); return h ? leaves(h, this.a.isWorker(id), this.a.people(), "recycle bin") : ""; }
    private isOut(who: string): { out: boolean } { return { out: who in this.a.out }; }
    private go(who: string, { out }: { out?: boolean }): void { if (out) this.a.takeOut(who); else if (out === false) this.a.callBack(who); }
    private async isSet(): Promise<Record<keyof System, boolean>> { return { starts: !!await this.system?.starts(), command: !!await this.system?.command() }; }
    private fields<T extends object>(from: Record<string, Field<T>>, is: T, own: boolean): string[] {
        return Object.entries(from).map(([key, f]) => {
            const has = (is as Record<string, unknown>)[key], v = f.tells ? f.tells(has as never, this.a) : has, of = f.choices?.({ a: this.a, is }), some = of && (Array.isArray(of) ? of.join(", ") : Object.entries(of).map(([k, x]) => `${k} (${x})`).join(", "));
            // (what's in somebody else's environment may be a key)
            return `- ${key} (${f.about}${some ? `. One of: ${some}` : ""}): ${key === "env" && !own ? `only the names: ${Object.keys(v as object).join(", ") || "none"}` : JSON.stringify(v)}`;
        });
    }

    // ---------- something changes ----------

    /** What was given for those fields, made into what they hold. And how the user is shown the difference. */
    private patch<T extends object>(from: Record<string, Field<T>>, is: T, to: Args, own: boolean, what: string, also: string[] = []): { patch: Partial<T>; before: string; after: string; rows: Row[]; free: boolean } {
        const now = { ...is } as Record<string, unknown>, patch: Record<string, unknown> = {}, wrong: string[] = [], rows: Row[] = [];
        let free = true;
        for (const key of Object.keys(to)) if (!Object.hasOwn(from, key)) throw new Error(`${what} has no "${key}". It has: ${[...Object.keys(from), ...also].join(", ")}.${key === "times" ? " For something at a set time, there's set_time." : ""}`);
        // (in the order of the table: a colour depends on the body, a model on the program)
        for (const [key, f] of Object.entries(from)) {
            if (!Object.hasOwn(to, key)) continue;
            const was = now[key];
            try { now[key] = f.as(to[key], { a: this.a, is: now as T }); } catch (err) { wrong.push(`${key}: ${err instanceof Error ? err.message : String(err)}`); continue; }
            if (JSON.stringify(was) === JSON.stringify(now[key])) continue;
            const show = (v: unknown, other: unknown, of: T, given?: unknown): string => (f.show ? f.show(v as never, this.a, given, of, other as never) : v === null ? "" : String(v)) || "nothing";
            patch[key] = now[key];
            const row = { key, before: named(called(key), show(was, now[key], is)), after: named(called(key), show(now[key], was, now as T, to[key])) };
            rows.push({ ...row, late: (row.after.length > LONG || row.after.includes("\n") ? 2 : 0) + (f.much ? 0 : 1) });
            free &&= Object.hasOwn(f, "free") || Object.hasOwn(f, "own") && own;
        }
        rows.sort((x, y) => x.late - y.late);
        if (wrong.length) throw new Error(`Nothing was changed. ${wrong.join(". ")}.`);
        return { patch: patch as Partial<T>, before: rows.map((r) => r.before).join("\n"), after: rows.map((r) => r.after).join("\n"), rows, free };
    }

    /** What another program is told of a conversation, for the user to know before they say yes. anew: nothing is. */
    private async goesAlong(where: string, { harness, model = "default" }: Partial<Runs>, anew = false): Promise<string> {
        const is = harness === undefined ? null : await this.a.handover(where, { harness, model });
        return !is ? "" : anew ? "A new conversation will be started: this one won't be carried over." : switching(is).join("\n");
    }
    private async change(me: string, args: Args): Promise<Deed | string> {
        const { a } = this, m = await this.meant(me, args.what ?? "you"), to = args.to;
        if (!to || typeof to !== "object" || Array.isArray(to)) throw new Error('Say in "to" what changes, and into what: {"name": "Pip"}. look_up has all there is.');
        if (m.kind === "assistant") {
            if ("bring" in (to as Args)) return this.notes(a.get(m.id), (to as Args).bring);
            const p = a.get(m.id), { out, new_conversation: forgets, ...given } = { ...to as Args }, own = p.id === me, anew = forgets !== undefined && yes(forgets), o = this.patch(PLACE, this.isOut(p.id), out === undefined ? {} : { out }, own, "");
            // (another body comes in a colour of its own, when nobody says which)
            const coats = "species" in given ? coatsOf(a, given.species) : null;
            if (coats && !("coat" in given) && !coats.includes(p.coat)) given.coat = coats[0];
            able(a, given, p.harness);
            if ("harness" in given && !("model" in given) && given.harness !== p.harness) given.model = "default";
            const c = this.patch(CARD, p, given, own, "A card", ["out", "new_conversation"]), keys = Object.keys(c.patch), later = keys.filter((k) => LATER.includes(k)), after = [c.after, o.after].filter(Boolean).join("\n");
            if (!after) return SAME;
            a.check({ ...p, ...c.patch });
            return {
                what: keys.length ? `Change ${p.name}` : o.patch.out ? `Put ${p.name} on the desktop` : `Bring ${p.name} back to the window`, detail: await this.goesAlong(p.id, c.patch, anew), ...(keys.length ? { change: { before: [c.before, o.before].filter(Boolean).join("\n"), after } } : {}), free: c.free,
                act: () => { const up = a.live(p.id).status !== "asleep"; this.go(p.id, o.patch); if (keys.length) a.change(p.id, "env" in c.patch ? { ...c.patch, env: CARD.env.as((to as Args).env, { a, is: a.get(p.id) }) as Record<string, string> } : c.patch, { anew }); if (c.patch.always && !up) a.wake(p.id); return `It's done: ${after.replaceAll("\n", "; ")}.${up && keys.some((k) => AGAIN.includes(k)) ? ` It counts once ${own ? "your" : "its"} turn is over.` : ""}${up && later.length ? ` ${own ? "You" : "It"} will notice from the next time ${own ? "you wake" : "it wakes"} up.` : ""}`; },
            };
        }
        if (m.kind === "room") {
            if ((to as Args).cleared === false) return { what: `Bring back what was cleared in ${a.room(m.id).name}`, detail: "", free: true, act: () => { a.bringBack(roomKey(m.id)); return "It's back."; } };
            const r = a.room(m.id), { members, add, remove, draw, ...rest } = to as Args, asked = draw === undefined ? "" : drawn(draw, rest), c = this.patch(ROOM, r, rest, false, "A room (it also has draw, members, add and remove)"), who = (x: unknown): string[] => all(x).map((s) => this.someone(me, s).id);
            const next = [...new Set([...(members === undefined ? r.members : who(members)), ...who(add)])].filter((x) => !who(remove).includes(x)), come = next.filter((x) => !r.members.includes(x)), go = r.members.filter((x) => !next.includes(x)), there = (x: string[]): string => `Members: ${x.map(a.name).join(", ") || "nobody"}`;
            // (the user is asked about that one when there's something to see)
            const draws = (): string => { void a.drawFor(me, r.id, asked); return `It's being drawn, and that takes half a minute or so. ${a.awake.get(me)?.free ? "It goes there by itself" : "The user sees it then, and says whether it goes there"}. You'll be told: don't wait for it in this turn.`; };
            if (!Object.keys(c.patch).length && !come.length && !go.length) return asked ? draws() : SAME;
            const moved = come.length || go.length;
            if (c.patch.name && bare(c.patch.name) !== bare(r.name)) a.isFreeRoom(c.patch.name);
            return {
                what: `Change the room ${r.name}`, detail: asked ? `New background: ${asked}` : "", change: { before: [c.before, moved ? there(r.members) : ""].filter(Boolean).join("\n"), after: [c.after, moved ? there(next) : ""].filter(Boolean).join("\n") }, free: c.free && !moved,
                act: () => { if (Object.keys(c.patch).length) a.changeRoom(r.id, c.patch); for (const x of come) a.join(r.id, x); for (const x of go) a.leave(r.id, x); return `It's done. ${a.room(r.id).name} (id: ${r.id}) has ${a.room(r.id).members.map(a.name).join(", ") || "nobody"} in it, and the user.${asked ? ` As for its picture: ${draws()}` : ""}`; },
            };
        }
        if (m.kind === "conversation") {
            const c = this.patch(TALK, m.is, to as Args, m.with.id === me, "A conversation");
            return !c.after ? SAME : { what: `Rename a conversation with ${m.with.name}`, detail: "", change: { before: c.before, after: c.after }, free: c.free, act: () => { a.renameChapter(m.id, c.patch.title!); return "It's done."; } };
        }
        if (m.kind === "chat") {
            const was = a.chats.get(m.id), own = me === `chat:${was.id}`, { out, ...given } = { ...to as Args }, o = this.patch(PLACE, this.isOut(`chat:${was.id}`), out === undefined ? {} : { out }, own, "");
            able(a, given, was.harness);
            if ("harness" in given && !("model" in given) && given.harness !== was.harness) given.model = "default";
            const c = this.patch(CHAT, was, given, own, "A chat", ["out"]), keys = Object.keys(c.patch), after = [c.after, o.after].filter(Boolean).join("\n"), called = own ? "this chat" : `the chat “${was.title}”`;
            if (!after) return SAME;
            return {
                what: keys.length ? `Change ${called}` : o.patch.out ? `Put ${called} on the desktop` : `Bring ${called} back to the window`, detail: await this.goesAlong(`chat:${was.id}`, c.patch), ...(keys.length ? { change: { before: [c.before, o.before].filter(Boolean).join("\n"), after } } : {}), free: c.free,
                act: () => { this.go(`chat:${was.id}`, o.patch); if (keys.length) a.changeChat(was.id, c.patch); return `It's done: ${after.replaceAll("\n", "; ")}.`; },
            };
        }
        if (m.kind === "extension") {
            const x = a.extensions.list().find((e) => e.id === m.id)!, given = to as Args, on = "on" in given ? yes(given.on) : null, apart = "window" in given ? yes(given.window) : null, room = (s: string): string => { const r = a.roomNamed(s.replace(/^room:/i, "")); if (!r) throw new Error(`There's no room called "${s}".`); return r.id; }, rooms = "rooms" in given ? all(given.rooms).map(room) : null;
            if (on === null && apart === null && !rooms) throw new Error('An extension is on or off: {"on": false}. Its page can be in a window of its own: {"window": true}, and in rooms as well, beside what\'s said there: {"rooms": ["garden"]}. Its files are for you to change.');
            // (closing that window undoes it, and so does the menu of the page)
            const come = rooms?.filter((r) => !x.rooms.includes(r)) ?? [], go = rooms ? x.rooms.filter((r) => !rooms.includes(r)) : [], named = (all: string[]): string => list(all.map((r) => a.room(r).name));
            if (come.length && x.view) throw new Error(`${x.name} has a way of its own to show rooms, so it's next to Chat and Place in all of them. For one that's shown that way: change that room, with {"view": "${partOf(x.id)}"}.`);
            if (apart !== null) a.apartExtension(x.id, apart);
            for (const r of come) a.pageInRoom(x.id, r, true);
            for (const r of go) a.pageInRoom(x.id, r, false);
            const is = [apart === null || apart === x.apart ? "" : apart ? "in a window of its own, and back among the tabs when the user closes that" : "back among the tabs", come.length ? `in ${named(come)}, beside what's said there` : "", go.length ? `not in ${named(go)} any more` : ""].filter(Boolean);
            if (on === null) return is.length ? `The page of ${x.name} is ${list(is)}.${x.on ? "" : " It isn't on yet, though."}` : SAME;
            if (on === x.on && !x.wrong) return SAME;
            // (what it wants is shown to the user, and that's where they say yes)
            if (on && x.on) { a.againExtension(x.id); return `${x.name} is loaded again. The "agorable log" command says what goes wrong with it, if it does again.`; }
            if (on) return a.offers(me, x.id);
            return { what: `Turn off ${x.name}`, detail: "", free: false, act: () => { a.turnExtension(x.id, false); return `${x.name} is off.`; } };
        }
        if ("program" in (to as Args)) return this.adds((to as Args).program);
        if ("bring" in (to as Args)) return this.brings(me, (to as Args).bring, (to as Args).for);
        const given = { ...to as Args };
        able(a, given, a.usual, ["chatsOn", "chatsModel", "chatsEffort"]);
        if ("chatsOn" in given && given.chatsOn !== a.usual) { given.chatsModel ??= "default"; given.chatsEffort ??= null; } else if ("chatsModel" in given) given.chatsEffort ??= null;
        const system = this.system ? Object.keys(SYSTEM).filter((k) => k in given) : [], is = system.length ? await this.isSet() : {} as Record<keyof System, boolean>;
        const c = this.patch(SETTINGS, a.settings, Object.fromEntries(Object.entries(given).filter(([k]) => !system.includes(k))), false, `Agorable's settings (${this.system ? `they also have ${Object.keys(SYSTEM).join(" and ")}` : "all of them"})`), s = this.patch(SYSTEM as Record<string, Field<object>>, is, Object.fromEntries(system.map((k) => [k, given[k]])), false, "");
        if (!Object.keys(c.patch).length && !Object.keys(s.patch).length) return SAME;
        const change = { before: [c.before, s.before].filter(Boolean).join("\n"), after: [c.after, s.after].filter(Boolean).join("\n") };
        const { providers, sources } = c.patch, gone = providers ? a.settings.providers.filter((id) => !providers.includes(id)) : [], from = sources ? a.settings.sources.map((s) => s.id).filter((id) => !sources.some((s) => s.id === id)) : [];
        return {
            what: "Change Agorable's settings", detail: [this.left(gone, [...gone.filter(isLocal), ...from]), ...gone.map((id) => { const goes = this.goesWith(id); return goes && `${a.nameOf(id)}: ${goes.charAt(0).toLowerCase()}${goes.slice(1)}`; })].filter(Boolean).join("\n"), change, free: c.free && !Object.keys(s.patch).length,
            act: async () => {
                // (there may be others in there by now than when this was asked)
                for (const k of ["sources", "servers"] as const) if (k in c.patch) Object.assign(c.patch, { [k]: SETTINGS[k].as(given[k], { a, is: a.settings }) });
                const was = a.settings.servers, now = c.patch.servers?.filter((s) => s.tools === null && !was.includes(s)).map((s) => s.id) ?? [];
                if (Object.keys(c.patch).length) a.set(c.patch);
                for (const [k, v] of Object.entries(s.patch)) await this.system![k as keyof System](v as boolean);
                return [`It's done: ${change.after.replaceAll("\n", "; ")}`, now.length ? await a.triesServers(now) : ""].filter(Boolean).map((x) => `${x}.`).join(" ");
            },
        };
    }

    /** What the user's programs know about the folder that somebody works on, and how notes get into a memory from somewhere else. */
    private hears(p: Assistant): string[] {
        if (!this.a.takesNotes(p.id)) return [];
        const { known } = this.a.foundFor(p.id);
        return [`- bring (notes that are somewhere else, for a copy of them to go into its memory: {"bring": ["D:/notes"]} takes all that are in that folder${known.length ? `. And what the user's programs know about its folder, by the program: {"bring": ["${this.program(known[0]!.from!)}"]}, or false when they don't want that` : ""})${known.length ? `: ${known.map((n) => knows([n], this.program)).join("; ")}` : ""}`];
    }
    private program = (id: string): string => this.a.nameOf(id) ?? id;
    private notes(p: Assistant, from: unknown): Deed | string {
        const { a } = this, { known } = a.foundFor(p.id);
        if (from === false || from === null) { if (!known.length) return SAME; a.bringNotes(p.id, []); return "It isn't offered any more."; }
        if (!a.takesNotes(p.id)) throw new Error(`${p.name} remembers in a way of its own (ownMemory), and Agorable doesn't know where that is.`);
        const those = [...new Map(all(from).flatMap((x) => {
            const its = known.filter((n) => [n.from!, this.program(n.from!), n.dir].some((y) => y.toLowerCase() === x.toLowerCase()));
            if (!its.length && !path.isAbsolute(x)) throw new Error(`There's nothing from "${x}" for ${p.name}: ${known.length ? list(known.map((n) => this.program(n.from!))) : "no program knows anything about its folder"}. It can also be a folder, as a full path.`);
            return its.length ? its : [a.notesThere(x, p.folder)];
        }).map((n) => [n.dir, n])).values()];
        if (!those.length) throw new Error('Say from where: {"bring": ["D:/notes"]}.');
        // (what they say yes to is what's in there now, and not what somebody may write there until then)
        const seen = Object.fromEntries(those.map((n) => [n.dir, sumsOf(n.dir)]));
        return {
            what: `Copy ${howMany(those)} into ${p.name}'s memory`, free: false, detail: those.map((n) => `${n.from ? `${this.program(n.from)}, about ${aboutOf(n)}` : n.dir}: ${list(titles([n])) || "one file"}`).join("\n"),
            act: () => {
                const n = a.bringNotes(p.id, those.map((x) => x.dir), seen), left = Object.values(seen).reduce((n, x) => n + Object.keys(x).length, 0) - n, up = a.live(p.id).status !== "asleep";
                return `It's done: ${n} ${n === 1 ? "file is" : "files are"} in ${p.name}'s memory.${left > 0 ? ` ${left} ${left === 1 ? "isn't: it was" : "aren't: they were"} changed after the user was asked.` : ""}${up ? " It reads that when it wakes up the next time." : ""}`;
            },
        };
    }

    /** Those that the user has in their programs for themselves, and not here: what an assistant is told, and what it can ask for. */
    private offered(): string[] {
        const all = this.a.serversFound();
        return all.length ? [`- bring (servers that the user has in their own programs, and not here: {"bring": ["${all[0]!.name}"]} brings over a copy, with its keys, for everybody. Or only for some: {"bring": […], "for": [their ids, "chats", "new"]}): ${all.map((x) => `${x.name}${all.some((y) => y !== x && y.name === x.name) ? ` (id: ${x.id})` : ""}, ${this.whence(x)}`).join("; ")}`] : [];
    }
    private whence(x: McpFound): string { return `from ${list(x.from.map((id) => this.a.harnesses.find((h) => h.id === id)?.program ?? id))}${x.folders.length ? `, where it's only for ${list(x.folders)}` : ""}`; }
    private brings(me: string, named: unknown, who: unknown): Deed | string {
        const { a } = this, found = a.serversFound();
        if (!found.length) return "The user has no servers in their programs that aren't here already.";
        const those = [...new Set(all(named).map((n) => {
            const its = found.filter((x) => x.id === n || x.name.toLowerCase() === n.toLowerCase());
            if (its.length !== 1) throw new Error(its.length ? `There are ${its.length} that are called ${n}: say which one by its id. look_up with "settings" has them.` : `There's no ${n} among them. look_up with "settings" has them.`);
            return its[0]!;
        }))], whom = who === undefined ? null : all(who), some = (k: RegExp): boolean => !whom || whom.some((x) => k.test(x)), chats = some(/^chats$/i), fresh = some(/^new$/i);
        if (!those.length) throw new Error(`Say which: ${list(found.map((x) => x.name))}.`);
        const to = whom ? [...new Set(whom.filter((x) => !/^(chats|new)$/i.test(x)).map((x) => this.someone(me, x).id))] : a.people().map((p) => p.id);
        return {
            what: `Bring over ${list(those.map((x) => unhidden(x.name)))}`, free: false,
            detail: [...those.map((x) => `${unhidden(x.name)}: ${unhidden(x.at || x.runs)}, ${this.whence(x)}${x.with.length ? `, with its ${list(x.with.map(unhidden))}` : ""}`), `For ${list([...to.map((id) => a.get(id).name), ...(chats ? ["chats"] : []), ...(fresh ? ["new assistants"] : [])]) || "nobody yet"}`].join("\n"),
            act: async () => {
                // (they may have something else there by now than what the user has said yes to)
                const now = a.serversFound(), still = those.filter((x) => now.some((y) => y.id === x.id && y.with.join("\n") === x.with.join("\n"))), others = list(those.filter((x) => !still.includes(x)).map((x) => x.name));
                if (!still.length) throw new Error(`${others} ${those.length > 1 ? "aren't" : "isn't"} there any more as the user was asked about ${those.length > 1 ? "them" : "it"}.`);
                return `It's done. ${await a.triesServers(a.bringServers(still.map((x) => x.id), { to: to.filter((id) => a.has(id)), chats, fresh }))}.${others ? ` Not ${others}, though: that has changed since the user was asked.` : ""}`;
            },
        };
    }

    /** Another program to run on: one that Agorable knows, or one from the list. */
    private async adds(named: unknown): Promise<Deed | string> {
        const low = String(named ?? "").trim().toLowerCase(), own = Object.entries(providers(this.a)).some(([id, name]) => [id, name.toLowerCase()].includes(low)) && (await this.known()).find((p) => p.id === low || p.name.toLowerCase() === low);
        if (own) {
            if (own.used && (own.there || !this.a.canGet(own.id))) return `${own.name} is there already.`;
            if (!own.there && !this.a.canGet(own.id)) return `${own.name} isn't on this computer. The user gets it at ${own.site}, and it can be added then.`;
            const comes = own.there ? null : await this.a.toGet(own.id);
            return { what: own.used ? `Download ${own.name}` : `Add ${own.name} to run on`, detail: comes ? `Version ${comes.version} is downloaded from ${comes.from}, only for Agorable` : "", free: false, act: async () => {
                await this.a.addProvider(own.id);
                const alone = isLocal(own.id) && !(await this.a.lookAround()).find((s) => s.id === own.id)?.by.length;
                return `${own.name} is there. ${alone ? `Its models need a program that does the work, and none of those is on this computer: ${list(this.a.workers, "or")}. Ask the user which one they'd like, and add it the same way.` : signedOut(this.a, own.id) ? SIGNS : "Assistants and chats can run on it."}`;
            } };
        }
        const x = (await this.a.listed()).find((p) => p.id === low || p.name.toLowerCase() === low);
        if (!x) throw new Error(`There's no program called "${String(named ?? "")}" in the list. look_up with "programs" has them.`);
        if (x.added && !x.newer) return `${x.name} is there already. If it's off, change it by its id, ${x.id}: {"on": true}.`;
        if (x.needs) return `${x.name} needs ${x.needs.name}, which isn't on this computer. The user gets it at ${x.needs.site}`;
        if (x.how === "site") return `${x.name} isn't on this computer. The user gets it at ${x.site}, and it can be added then.`;
        const run = x.runs.command.join(" ");
        return {
            what: x.newer ? `Update ${x.name}` : `Add ${x.name} to run on`, detail: [x.how === "download" ? `It's downloaded from ${x.from}` : "", `Run ${run}`, "It can do anything you can, and asks only when it wants to"].filter(Boolean).join("\n"), free: false,
            act: async () => { await this.a.addListed(x.id, x.runs); if (x.newer) return `${x.name} is another version now. Whoever is awake on it goes on with the one before, and has this one from the next time.`; return `${x.name} is there. Assistants and chats can run on it: its id is ${x.id}. ${signedOut(this.a, x.id) ? SIGNS : "Whoever isn't signed in there is asked to the first time."}`; },
        };
    }

    private setTime(me: string, args: Args): Deed | string {
        const { a } = this, p = this.someone(me, args.who), own = p.id === me, was = args.id === undefined ? null : p.times.find((t) => t.id === args.id), others = (): Time[] => a.get(p.id).times.filter((t) => t.id !== was?.id), says = (t: Time): string => `${which(t)} at ${t.at}`;
        if (args.id !== undefined && !was) throw new Error(`${own ? "You have" : `${p.name} has`} nothing at a set time with that id. look_up has what there is.`);
        if (args.remove) {
            if (!was) throw new Error("Say which one, with its id. look_up has them.");
            return { what: own ? `Stop doing this ${says(was)}` : `Have ${p.name} stop doing this ${says(was)}`, detail: was.what, free: false, act: () => { a.change(p.id, { times: others() }); return "It's gone: that won't be done any more."; } };
        }
        const [, h = "", m = ""] = /^(\d{1,2}):(\d\d)$/.exec(String(args.at ?? was?.at ?? "").trim()) ?? [], days = args.days === undefined ? was?.days ?? [] : [...new Set(all(args.days).map((d) => { const n = DAYS.findIndex((x) => x.toLowerCase() === d.toLowerCase()); if (n < 0) throw new Error(`"${d}" isn't a day. They're ${DAYS.join(", ")}.`); return n; }))].sort();
        const t: Time = { id: was?.id ?? crypto.randomUUID().slice(0, 8), at: `${h.padStart(2, "0")}:${m}`, days: days.length === 7 ? [] : days, what: String(args.what ?? was?.what ?? "").trim() };
        if (!t.what) throw new Error("Say in what has to be done then.");
        if (!isTime(t)) throw new Error('at is a time of the day, as in "08:00" or "17:30".');
        if (was && says(was) === says(t) && was.what === t.what) return "That's how it is already: nothing to change.";
        const next = new Date(nextDue(t, Date.now())), two = (n: number): string => String(n).padStart(2, "0");
        return {
            what: was ? `Change ${own ? "my" : `${p.name}'s`} schedule` : own ? `Do this ${says(t)}` : `Have ${p.name} do this ${says(t)}`, detail: was ? "" : t.what,
            ...(was ? { change: { before: `${says(was)}: ${was.what}`, after: `${says(t)}: ${t.what}` } } : {}), free: false,
            act: () => { a.change(p.id, { times: [...others(), t] }); return `It's set: ${says(t)} (id: ${t.id}). The next one is on ${DAYS[next.getDay()]} ${next.getFullYear()}-${two(next.getMonth() + 1)}-${two(next.getDate())}.`; },
        };
    }

    private hatch(me: string, args: Args): Deed {
        const { a } = this, { rooms, message, memory, ...said } = args, rest: Args = { ...said }, notes = (Array.isArray(memory) ? memory : memory ? [memory] : []).map((n) => String(n).replace(/\s+/g, " ").replace(/^[-*]\s/, "").trim()).filter(Boolean), harness = String(rest.harness ?? a.runsOn(String(rest.model ?? ""), rest.ownMemory && rest.folder ? a.movesIn(String(rest.folder)).harness : a.usual)), first = String(message ?? "").trim();
        able(a, rest, harness);
        const from = a.blank(), blank = { ...from, harness, model: harness === from.harness ? from.model : "default", ...freshBody(harness, a.people(), a.bodies) }, given: Args = { ...rest };
        if (!String(given.name ?? "").trim()) throw new Error("It needs a name.");
        if ("species" in given && !("coat" in given)) given.coat = coatsOf(a, given.species)?.[0];
        const c = this.patch(CARD, blank, given, false, "A card"), into = all(rooms).map((x) => { const r = a.roomNamed(x); if (!r) throw new Error(`There's no room called "${x}".`); return r; }), who = { ...blank, ...c.patch } as Assistant;
        a.check(who);
        if (notes.length && who.ownMemory) throw new Error("It remembers in a way of its own (ownMemory), so what it should know goes in there.");
        // (what it runs on and how much it asks are said in any case, and first)
        const seen = c.rows.filter((r) => !["name", "species", "coat", "harness", "model", "effort", "permissions"].includes(r.key)), on = named("Model", [a.harnesses.filter((h) => h.used && h.version !== null).length > 1 ? programs(a)[who.harness] : "", says(a, who)].filter(Boolean).join(", ")), long = (r: Row): boolean => r.late > 1;
        const wakes = first ? named("First message", first) : "", short = wakes.length <= LONG;
        return {
            what: `Hatch ${who.name}`, free: false,
            detail: [
                on, named("Permissions", LEVEL[a.asks(who)]), ...seen.filter((r) => !long(r)).map((r) => r.after), into.length ? `Rooms: ${into.map((r) => r.name).join(", ")}` : "", short ? wakes : "",
                ...(notes.length ? ["Memory:", ...notes.map((n) => `- ${n}`)] : []), short ? "" : wakes, ...seen.filter(long).map((r) => r.after),
            ].filter(Boolean).join("\n"),
            act: () => {
                const id = a.hatch(who, { notes, chat: me.startsWith("chat:") ? me.slice(5) : null });
                for (const r of into) a.join(r.id, id);
                if (first) a.post(id, { from: me, name: a.name(me), text: first, wake: true });
                if (first) a.rise(id); else if (who.always) a.wake(id);
                const { known } = a.foundFor(id);
                return `${who.name} is here now (id: ${id}), ${a.live(id).status === "asleep" ? "asleep" : "and waking up"}.${known.length ? ` ${knows(known, this.program)}. If the user wants a copy of that in its memory, change ${id} with {"bring": ${JSON.stringify([...new Set(known.map((n) => this.program(n.from!)))])}}.` : ""}`;
            },
        };
    }

    private makeRoom(me: string, args: Args): Deed {
        const { a } = this, { members, draw, ...rest } = args, asked = draw === undefined ? "" : drawn(draw, rest), blank: RoomInfo = { id: "", name: "", about: "", scene: "square", view: "chat", drawn: [], color: freshColor(a.allRooms()), members: [] };
        const c = this.patch(ROOM, blank, { ...rest, name: rest.name ?? "" }, false, "A room (it also has draw and members)"), inside = [...new Set(all(members).map((x) => this.someone(me, x).id))], r = { ...blank, ...c.patch, members: inside };
        a.isFreeRoom(r.name);
        return { what: `Create the room ${r.name}`, detail: [inside.length ? `Members: ${inside.map(a.name).join(", ")}` : "", r.about ? `Topic: ${r.about}` : "", asked ? `Background: ${asked}` : ""].filter(Boolean).join("\n"), free: false, act: () => { const { id: _, ...is } = r, id = a.open(is); if (asked) void a.drawFor(me, id, asked, true); return `The room ${r.name} is there (id: ${id}).${asked ? " Its picture is being drawn, and will be there in half a minute or so." : ""}`; } };
    }

    private async remove(me: string, args: Args): Promise<Deed> {
        const { a } = this, m = await this.meant(me, args.what ?? "");
        if (args.only_messages) {
            if (m.kind !== "room" && m.kind !== "assistant") throw new Error("Only a room or an assistant has messages.");
            // (once it's cleared, what's left of it is what was there before)
            if (m.kind === "room" && a.hasCleared(roomKey(m.id)) === "only") return { what: `Delete what was cleared in ${a.room(m.id).name}`, detail: "It goes to the recycle bin", free: false, act: async () => { await a.dropCleared(roomKey(m.id)); return "It's gone."; } };
            if (m.kind === "room") return { what: `Clear ${a.room(m.id).name}`, detail: "It can be brought back", free: false, act: () => { a.clear(roomKey(m.id)); return "It's cleared."; } };
            return { what: `Delete all conversations with ${a.name(m.id)}`, detail: "They go to the recycle bin", free: false, act: async () => { await a.dropChapter(m.id); return "They're gone."; } };
        }
        if (m.kind === "conversation") return { what: `Delete the conversation “${m.is.title}” with ${m.with.name}`, detail: "It goes to the recycle bin", free: false, act: async () => { await a.dropChapter(m.id); return "It's gone."; } };
        if (m.kind === "assistant") {
            const p = a.get(m.id);
            return { what: `Delete ${p.name}`, detail: "Its memory and conversation go to the recycle bin", free: false, act: async () => { await a.letGo(p.id); return `${p.name} is gone.`; } };
        }
        if (m.kind === "room") { const r = a.room(m.id); return { what: `Delete the room ${r.name}`, detail: "It goes to the recycle bin", free: false, act: async () => { await a.closeRoom(r.id); return `The room ${r.name} is gone.`; } }; }
        if (m.kind === "chat") { const c = a.chats.get(m.id); return { what: me === `chat:${c.id}` ? "Delete this chat" : `Delete the chat “${c.title}”`, detail: "It goes to the recycle bin", free: false, act: async () => { await a.dropChat(c.id); return "It's gone."; } }; }
        if (m.kind === "extension") { const x = a.extensions.list().find((e) => e.id === m.id)!; return { what: `Remove ${x.name}`, detail: ["It goes to the recycle bin", this.goesWith(x.id)].filter(Boolean).join("\n"), free: false, act: async () => { await a.removeExtension(x.id); return `${x.name} is gone.`; } }; }
        if (m.kind === "provider") {
            // (what it has in here goes with it, but for one that has to have the user's own settings)
            const h = a.harnesses.find((x) => x.id === m.id), works = a.isWorker(m.id), goes = !!h?.own && !works;
            return { what: `Remove ${a.nameOf(m.id)}`, detail: [this.left([m.id]), this.goesWith(m.id)].filter(Boolean).join("\n"), free: false, act: () => { a.dropProvider(m.id); return `${a.nameOf(m.id)} is gone from Agorable. ${goes ? "It can be downloaded" : "It stays on this computer, and can be added"} again.`; } };
        }
        throw new Error("That can't be taken away.");
    }

    /** Somebody else. (Its own sleep has nothing to ask.) */
    private sleep(me: string, args: Args): Deed | string {
        const { a } = this, p = this.someone(me, args.who);
        if (a.live(p.id).status === "asleep") return `${p.name} is asleep already.`;
        return args.now ? { what: `Stop ${p.name} now`, detail: "", free: false, act: () => { a.stop(p.id); return `${p.name} goes to sleep.`; } }
            : { what: `Put ${p.name} to sleep`, detail: "", free: false, act: () => { a.rest(p.id); return `${p.name} writes down what matters, and goes to sleep.`; } };
    }
}
