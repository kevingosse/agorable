// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the window and the rest of Agorable say to each other.

import type { Mood } from "./moods.ts";
import type { Drawing } from "./scene.ts";

/** What an assistant is up to. Asleep only means that nothing is running for it. */
export type Status = "asleep" | "starting" | "idle" | "thinking" | "working" | "asking" | "failed";

/** How much it asks before it does something. auto: the program judges by itself, and blocks what looks risky. edits: files
 *  change without asking where it works, the rest is asked. ask: everything is. never: nothing is asked, nor checked. */
export type Permissions = "auto" | "edits" | "ask" | "never";

export interface Assistant {
    /** Its folder's name. It stays the same when the assistant gets another name. */
    id: string;
    name: string;
    /** What it's for, in a few words. */
    job: string;
    role: string;
    personality: string;
    species: string;
    coat: string;
    harness: string;
    /** "default": as that program is set up (see runs.ts). */
    model: string;
    /** How hard it thinks, as that program calls it. Null: as it's set up there. */
    effort: string | null;
    /** The folder it works on, if any. Its own folder is something else. */
    folder: string | null;
    /** It has a way of its own to remember, from before it came here. If not, Agorable keeps its memory for it. */
    ownMemory: boolean;
    /** Starts with Agorable. */
    always: boolean;
    /** What it has to do when it starts with nobody writing to it. */
    first: string;
    /** What it has to do at set times. If it's asleep then, that wakes it up. */
    times: Time[];
    /** After a restart of Agorable, it goes on where it was. If not, it begins again from its memory. */
    resumes: boolean;
    pinned: boolean;
    /** Whom it may wake up without asking. */
    wakes: "anybody" | string[];
    /** Null: as in the settings. */
    permissions: Permissions | null;
    /** Options for the program it runs on, as they'd be typed in a terminal. */
    options: string;
    /** What it finds in its environment, besides what everybody does. Some are there and empty, and that means something too. */
    env: Record<string, string>;
    /** The servers of the library that it has. */
    servers: string[];
    /** It also has those that come with the account of its program, where there are any (HarnessInfo.brings). */
    connectors: boolean;
}

export interface Time {
    id: string;
    /** "08:00", by this computer's clock. */
    at: string;
    /** 0 is Sunday. None: every day. */
    days: number[];
    /** What it has to do then, in the user's words. */
    what: string;
}

/** A folder where an assistant worked before it came here. */
export interface Brought {
    folder: string;
    /** What it could be called, after its folder. */
    name: string;
    /** The files that tell it what it is: those that the program it runs on reads by itself. */
    says: string[];
    /** The program that reads those. */
    harness: string;
    /** What programs have learned by themselves while they worked there. */
    known: Notes[];
    /** The file in there that only some programs read, when all of them would if it were called AGENTS.md. */
    renames: string | null;
    /** Those who work there already, by name. */
    there: string[];
}

/** Notes that are somewhere else, and may come into somebody's memory: what a program has learned by itself about a folder, or what's in one that
 *  the user has picked. */
export interface Notes {
    dir: string;
    /** The program that they're from, by its id. Null: the user has picked that folder. */
    from: string | null;
    /** The folder that they're about: that one, or a larger one around it. */
    about: string;
    files: Leaf[];
}

export interface RoomInfo {
    id: string;
    name: string;
    about: string;
    color: string;
    /** What's behind it: one of the places there are (looks.ts), or one that was drawn for it. */
    scene: string;
    /** Those that were drawn for it and that it had, the last one at the end. */
    drawn: Drawing[];
    /** How the user sees it: as a "chat", as a "place" where everybody stands and speaks in bubbles, or the way an extension shows
     *  it (parts.ts, partOf). When that one isn't there, it's a chat. */
    view: string;
    members: string[];
}

/** A conversation with nobody in particular. What the user writes goes to a program as if they typed it there, and what it
 *  writes is what they read. It has no role, no memory and no room. It's in the list for the day, and found again after that. */
export interface Chat {
    id: string;
    title: string;
    /** The user chose that title, so nothing else changes it. */
    named: boolean;
    /** As on a card. */
    harness: string;
    model: string;
    effort: string | null;
    permissions: Permissions | null;
    /** Which egg it is. */
    shell: string;
    began: number;
    /** When something was last said in it. */
    at: number;
    /** It stays in the list. */
    pinned: boolean;
    /** It says that it could go on as an assistant. It does so once at most: null once the user has said no, or once somebody has
     *  hatched from there. */
    offer?: Offered | null;
}
/** What the user has told a chat, and when that would be of use again: the two blanks of a sentence. Either can be empty. */
export interface Offered { told: string; next: string }
/** What a chat would be as an assistant, as it's read back in it. left: what isn't kept, on purpose. */
export interface Draft { job: string; role: string; personality: string; notes: string[]; left: string }

/** Something that waits for the user's yes or no. */
export interface Ask {
    id: string;
    /** unchecked: the program wants to hear from the user that it may work with nothing asked and nothing checked. change:
     *  something that the assistant would change in Agorable. */
    kind: "tool" | "trust" | "unchecked" | "wake" | "choice" | "change";
    /** In a few words: "Run a command". */
    what: string;
    /** The command, the file, the folder: what a yes is about. */
    detail: string;
    /** Whether "always" can be answered. */
    always: boolean;
    /** What its program calls that answer, when only that says how much it's about: "Always allow npm". */
    says?: string;
    /** What would change, in a file or in Agorable. */
    change?: { before: string; after: string };
    /** What was drawn for a room, and the room's colour. A yes puts it there. */
    picture?: { drawing: Drawing; color: string };
    /** What can be answered, when it isn't yes or no. What's on a second line says more about that one. */
    options?: string[];
}

/** One line of a conversation. */
export interface Line {
    at: number;
    /** Its number in a room. An assistant has to say which one it has read last before it can post. */
    n?: number;
    /** What was said before was cleared: the numbers go on from this one. */
    cleared?: number;
    /** That's still there, and can be brought back. */
    kept?: true;
    /** "you", "app", an assistant's id, "it" in a chat, or "program:" and the name of another program. */
    from: string;
    /** What it was called then. */
    name?: string;
    text: string;
    /** Files that go with it: where they are. */
    files?: string[];
    /** How whoever said it feels about it: it's on their face. */
    mood?: Mood;
    /** In a room: who it's for, when it's for one of them. In what they write to each other (see BETWEEN): who got it, and what that one
     *  was called then. */
    to?: string;
    whom?: string;
    /** In an assistant's own conversation: somebody else wrote that to it. Their name. */
    letter?: string;
    /** In an assistant's own conversation, or in a chat: to find it again. */
    id?: string;
    /** What it did before it said that. */
    did?: string[];
    /** It didn't say it: that's what it wrote at the end of a turn. */
    quiet?: boolean;
    /** In a chat: it went on after that, so it isn't its answer yet. */
    onTheWay?: boolean;
    /** In a chat: when it began to write that, if something else came before it was done, or began then. See inOrder. */
    began?: number;
    /** It woke up, or went to sleep. */
    turn?: "up" | "down";
    /** In an assistant's own conversation: the time that this was set for. Nobody wrote it just then. */
    time?: string;
    /** Those who were asleep when they were named, so that they can be woken up for it. */
    wake?: string[];
    /** What has to run for its model to answer, by the id of that: it can be started from there. */
    starts?: string;
    /** In a chat: who hatched from there. */
    hatched?: string;
    /** In an assistant's own conversation: an extension that it made, or changed, for the user to look at. */
    offer?: string;
    /** In what all of them say together (see AGORA): which conversation that's from. */
    in?: string;
    /** What a tool of an extension has answered, drawn by one of its pages from what's in data. The text says what it is. */
    shown?: Shown;
    /** A question that has been answered; or something that the program blocked by itself, and the text says why; or
     *  something that the assistant changed in Agorable, with nothing to ask. */
    asked?: { what: string; detail: string; answer: Answer | "blocked" | "unasked"; /** What was picked, when there was more than yes or no. */ chose?: string; /** It was about Agorable, and what's in detail is only words. */ here?: boolean };
}

/** name: what the extension was called then: it may be gone. */
export interface Shown { ext: string; name: string; file: string; data: unknown }

export type Answer = "yes" | "no" | "always";

/** What only matters while Agorable runs. */
/** How full the context of a conversation is, in tokens: all that its model has in front of it. */
export interface Context {
    used: number;
    size: number;
    /** About where its program sums it up by itself, to go on with less. Left out: it doesn't say. */
    sums?: number;
}
export interface Live {
    status: Status;
    /** What it's doing, in a few words. */
    line: string;
    /** What it did in this turn before that, since it last said something. */
    did: string[];
    ask: Ask | null;
    /** The messages (by id, or by room and number) that haven't reached it yet. */
    waiting: string[];
    /** They should have by now. */
    stuck: boolean;
    /** What it has left going in the background when its last turn was over, each in a few words. Empty: nobody knows what that is.
     *  All of that ends with its program. */
    behind: string[];
    /** Since when it's been at its turn. Null: it isn't, or nobody knows. */
    since: number | null;
    /** Null: it isn't awake, it hasn't answered anything yet, or its program doesn't say. */
    context: Context | null;
    /** The program it runs on needs the user. terminal: there's something to do in its own terminal now, to set it up or to sign
     *  in. sign-in: nobody's signed in, and that has to be begun. browser: they're signing in where it has opened that, and it
     *  waits until they have. look: nothing moves in its terminal any more, so it may be asking something there that isn't known. */
    needs: "terminal" | "sign-in" | "browser" | "look" | null;
    /** Whether it has a terminal to look at. */
    terminal: boolean;
    /** What it runs with, or would if it was awake: what was chosen, and then what its program says about that. model: null when
     *  nobody can say. effort: null when that one has none, or nobody can say. */
    model: { id: string; name: string } | null;
    effort: string | null;
    permissions: Permissions;
    /** Which of its conversations it's in, or was in last. (A chat is only one) */
    chapter?: string;
    /** Who has written to it in private since it fell asleep, by name: it reads that when it wakes up. */
    letters?: string[];
}

/** One conversation with an assistant. It begins when that one wakes up with nothing but its memory, and it can be gone on with later. */
export interface Chapter {
    id: string;
    title: string;
    /** When something was first said in it, and when something was last said. */
    began: number;
    at: number;
    /** How full its context was in the end, where that's known: about as much is read again when it's gone on with. */
    context?: Context;
}

/** What goes along when somebody gets another program in the middle of a conversation: that one only knows what it's told. tokens: about how
 *  much of what its model can keep in mind that takes. left: some of it isn't in there, as that would be too much. behind: what goes on in the
 *  background, and ends with the other program. busy: it's in the middle of something, and ends that first. */
export interface Handover { tokens: number; left: boolean; behind: string[]; busy: boolean; /** Where the servers are from that it doesn't have any more then. */ without: string | null }

/** A model that a program has. */
export interface Model {
    id: string;
    name: string;
    /** How hard it can think, from the least, as the program calls that. Left out: that can't be chosen. */
    efforts?: string[];
    /** How hard it thinks when nobody says. */
    effort?: string;
    /** An older one, or one for few people: it's further down. */
    less?: true;
    /** What else it's called, and how hard it thinks then, for a program that has that in its names. */
    also?: Record<string, string | null>;
    /** As for a whole program (see below): nobody judges what this one does. */
    judges?: false;
    /** How much of a conversation it can keep in mind, in tokens, when its program says so. */
    room?: number;
}

export interface HarnessInfo {
    id: string;
    name: string;
    /** The program behind it. */
    program: string;
    /** What the user has for it, as they'd say it: "Your Claude plan". */
    plan: string;
    models: Model[];
    /** What it runs on when nobody says which: that's as the user has set it up there. Null: nobody can say. */
    usual: { model: string; effort: string | null } | null;
    /** Null when it isn't on this computer, or when nobody has looked for it: that's only done for those that are used. */
    version: string | null;
    /** The user has set it up, or has added the extension that brings it. The others are only there to be added. */
    used: boolean;
    /** Whether somebody's signed in there, as it says itself. Null: it hasn't said that, or nobody has to be. */
    signed: boolean | null;
    /** Where that account has servers with tools of its own, that come with it: "claude.ai". Null: it has none, or nobody has said. */
    brings: string | null;
    /** The user signs in there now, or has tried to. */
    signing: Signing | null;
    /** Agorable downloads it for itself, or has tried to. (How much of it has come is told by "coming") */
    getting: Getting | null;
    /** The one that's started is Agorable's own (see core/installed.ts). */
    own: boolean;
    /** When it remembers in its own way, Agorable knows where that is. */
    knows: boolean;
    /** What one can sign in to there next to what most people have, by name. */
    accounts?: string[];
    /** Where to get it. */
    site: string;
    /** The variable that tells it to have its settings and its sign-in somewhere else. Null: it can't. */
    config: string | null;
    /** The extension that brings it. Left out: Agorable knows it by itself. */
    of?: string;
    /** It has nobody who could decide what looks risky. */
    judges?: false;
}

/** wrong: nothing came of it. */
export type Getting = { is: "comes" } | { is: "wrong"; why: string };
/** Signing in to a program when nobody runs on it yet. begins: it's being started for that. which: there's more than one way, and the
 *  user says which. terminal: it's done in there. browser: it has opened that by itself, and it's waited for. wrong: nothing came of it. */
export type Signing = { is: "begins" | "terminal" | "browser" } | { is: "which"; ways: { name: string; about: string }[] } | { is: "wrong"; why: string };
/** What that terminal is called. */
export const signInKey = (program: string): string => `sign-in:${program}`;

/** How it's made to ask as much as it should: more on its command line, in its environment, or set once it's there. */
export interface Level { args: string[]; env: Record<string, string>; set: Record<string, string | boolean> }
/** How a program that an extension brings is started. That's what the user agrees to, word for word. */
export interface Started { command: string[]; env: Record<string, string>; levels: Partial<Record<Permissions, Level>> }

/** A program that could be added to run on, out of the public list of those that speak the Agent Client Protocol. */
export interface Listed {
    id: string;
    name: string;
    /** The one that's in the list now. */
    version: string;
    what: string;
    /** Who makes it, and under which licence. */
    by: string;
    license: string;
    site: string;
    /** A picture as a data: address, in one colour. Empty: it has none. */
    icon: string;
    /** here: it's on this computer. download: its file comes from there. gets: npx or uvx gets it each time that it starts. needs: they
     *  would, and aren't on this computer. site: the user has to get it. */
    how: "here" | "download" | "gets" | "needs" | "site";
    /** Where it is, or comes from. */
    from: string;
    needs: { name: string; site: string } | null;
    /** What it's started with: that's what the user agrees to. */
    runs: Started;
    added: boolean;
    /** It is, and it's another version than the one in the list. */
    newer: boolean;
}

/** A model that doesn't come with the plan of a program. */
export interface LentModel {
    /** As it's called where it is. */
    id: string;
    name: string;
    /** How much of a conversation it can keep in mind, in tokens. Null: nobody says. */
    room: number | null;
    /** Whether it can use tools. Nobody can do anything here without. */
    tools: boolean;
    /** It isn't on this computer, although what runs the others is. */
    away?: true;
    /** What it takes on the disk, in bytes. */
    size?: number;
    /** What a million tokens cost, in dollars: those that it reads, and those that it writes. */
    price?: [number, number];
}
/** Another service that models come from, or another computer: the user said where that is. */
export interface Source {
    id: string;
    name: string;
    at: string;
    /** The ways it can be asked something (see Speech in sources.ts). None: that isn't known yet. */
    speaks: string[];
    /** What runs them there, when that has to be known. */
    is?: "ollama" | "lmstudio";
    /** Those that the user picked there. */
    models: LentModel[];
}
/** Somewhere that models come from, besides the programs' own plans: Ollama and LM Studio when they're on this computer, and
 *  what the user has added. On a card, one of its models is called "model@id" (see lentOf). */
export interface SourceInfo extends Source {
    /** On this computer. */
    here: boolean;
    /** The user has added it. */
    added: boolean;
    /** They have, or they've set it up: that's for what's on this computer already. The others are only there to be added. */
    used: boolean;
    /** Whether it answers. (Those that aren't here are only asked when there's something to ask) */
    on: boolean;
    /** Whether it can be started from here. */
    starts: boolean;
    /** Whether there's a key for it. Which one is nobody's business. */
    key: boolean;
    /** The programs on this computer that can run on its models, the best first. */
    by: string[];
}
/** What a card says when its model comes from somewhere else: "ministral-3:8b@ollama". */
export function lentOf(model: string): { id: string; source: string } | null {
    const m = /^(.+)@([a-z][a-z0-9-]*)$/.exec(model);
    return m ? { id: m[1]!, source: m[2]! } : null;
}

/** A server with tools (MCP), in the user's library. Who has it is on everybody's page, and what comes with the folder where somebody works
 *  isn't in here (see McpThere). */
export interface McpServer {
    /** Also what programs call it, and that's in the names of its tools. So it stays the same when the server gets another name. */
    id: string;
    name: string;
    /** Where it is, or the command that starts it: it's one or the other, and the other is empty. */
    at: string;
    runs: string;
    /** What goes with what's asked there (in its headers), or in the environment of what's started. Null: that's locked up, and nobody is
     *  shown what it is. When its address or its command has a place for it ("${key}"), it goes there instead. */
    with: Record<string, string | null>;
    /** Whoever is new has it from the start, and so do chats. */
    fresh: boolean;
    chats: boolean;
    /** What its tools are called, as it said the last time. Null: it hasn't yet. */
    tools: string[] | null;
    /** The user signs in there. */
    signs: boolean;
    /** When it last became another one: whoever has it starts again then. */
    since: number;
}
/** And how it is. */
export interface McpInfo extends McpServer {
    /** Whether they're signed in. Null: nobody has to be. */
    signed: boolean | null;
    /** What's wrong with it, as far as anybody knows. key: it's a key that's missing, or another one. sign: the user has to sign in again for
     *  that, and what they've agreed to until now still works. */
    wrong: { why: string; key?: true; sign?: true } | null;
    /** What only the user has, and hasn't given yet. */
    lacks: string[];
    /** One can only sign in there with an app that the user has made there by hand. */
    app: boolean;
    /** What it's at: it's asked what it has, or the user signs in. */
    busy: "asked" | "signing" | null;
}
/** One that's in the files of a folder: whoever works there has it too. */
export interface McpThere { name: string; at: string; runs: string; /** The file that says so. */ from: string }
/** One that the user has in their programs for themselves, and not in Agorable. */
export interface McpFound {
    /** It stays the same as long as it's the same server, wherever that was found. */
    id: string;
    name: string;
    at: string;
    runs: string;
    /** What comes along with it, by name: its keys, and whatever else is in its environment or in its headers. */
    with: string[];
    /** The programs that have it, by id. */
    from: string[];
    /** It's only there for whoever works in one of those. Empty: it's for all that they do. */
    folders: string[];
}

export interface Settings {
    look: "system" | "light" | "dark";
    /** The list at the left: whole, or folded into pictures. */
    side: "wide" | "rail";
    /** Its parts, from the top (see parts.ts). */
    order: string[];
    /** For the assistants that have nothing else on their card. */
    permissions: Permissions;
    /** By program: more folders where the user has settings for it, besides the one where it always has them. None of them counts here, but
     *  what's in there can be brought over. */
    looksIn: Record<string, string[]>;
    /** What was found there and offered, and they didn't want it (McpFound.id): they aren't asked again. It can still be brought over. */
    declined: string[];
    /** What the user has set up to run on, of what Agorable knows by itself: its programs, and what runs models on this computer. (All
     *  else that they've added is an extension, or one of the sources) */
    providers: string[];
    /** What the user is told about when the window isn't in front. mine: what's said to them, and what needs their OK. */
    tell: "all" | "mine" | "nothing";
    sound: boolean;
    /** Whoever has something to tell them comes out on the desktop for that, and goes back in. If not, it's a notification. */
    visits: boolean;
    /** What this Agorable is called, when there are several on one computer, and the colour of its owl. */
    title: string;
    owl: string;
    /** Closing the window leaves everybody at work. If not, it quits. */
    stays: boolean;
    /** What new chats run on. Empty: the first program that's there. */
    chatsOn: string;
    chatsModel: string;
    chatsEffort: string | null;
    /** Where models come from that the user has added. */
    sources: Source[];
    /** And the servers with tools, for those who have them on their page. */
    servers: McpServer[];
    /** How much of a conversation those on this computer keep in mind, in tokens. More takes more of its memory. */
    room: number;
    /** A chat that has learned something about the user can offer to go on as an assistant. */
    offers: boolean;
    /** How big they are on the desktop: of the screen, for each of their own pixels. */
    size: number;
    /** An assistant stands on the box where the user writes to it, or only looks over its edge from behind, or isn't there. */
    perch: "up" | "peeks" | "off";
    /** How the Agora is shown, where all that they say comes together. */
    agora: "chat" | "place";
    /** The keys that ask something from any program: "Ctrl+Space" (see keys.ts). Empty: none. */
    askKeys: string;
}

/** Somewhere on the user's screens. */
export interface Point { x: number; y: number }
/** Those who are out on the desktop, by conversation, and where their feet are. Null: wherever there's room, till the desktop
 *  says where that is. visit: it only came to say something, and goes back in after that. */
export type Out = Record<string, (Point & { visit?: true }) | null>;

export interface Snapshot {
    home: string;
    settings: Settings;
    harnesses: HarnessInfo[];
    sources: SourceInfo[];
    servers: McpInfo[];
    /** Pictures of programs, as data: addresses, in one colour. Those that aren't there have none, or it isn't known yet. */
    marks: Record<string, string>;
    assistants: (Assistant & { live: Live })[];
    rooms: RoomInfo[];
    chats: (Chat & { live: Live })[];
    /** The end of each conversation, by the id of its assistant, or "room:" or "chat:" and the id of that. Chats from before
     *  today aren't there: what was said in them is asked for. */
    lines: Record<string, Line[]>;
    /** What's being written in a chat right now. */
    saying: Record<string, Saying>;
    /** How many of those the user hasn't read, where there are any. */
    unread: Record<string, number>;
    guests: Guest[];
    extensions: ExtensionInfo[];
    looks: Looks[];
    out: Out;
}
/** A row that an extension has in the list, or in what's found. go: the conversation that's shown when it's clicked. */
export interface Row { id: string; text: string; note: string; icon: string; count: number; busy: boolean; go: string | null }
/** What an extension has found, and what's written above it. */
export interface Found { id: string; title: string; all: Row[] }

/** Where an extension can have a page. (resources/extension/GUIDE.md says what each of those is for.) */
export const SPOTS = ["page", "view", "glance", "panel", "line", "card", "attach", "clock"] as const;
export type Spot = (typeof SPOTS)[number];
/** What an extension says next to the clock. level: from 0 to 1. image: drawn by itself, instead of the rest. */
export interface Shows { text: string; level: number | null; tone: "" | "good" | "warn" | "bad"; tip: string; image: string }

/** Something that was added to Agorable: a folder with pages, a program, or both. With its file for each of the places it's in. */
export interface ExtensionInfo extends Partial<Record<Spot, string>> {
    id: string;
    name: string;
    icon: string;
    /** What it's for, in a few words. */
    what: string;
    /** The assistant that made it, if it was one. */
    by: string | null;
    on: boolean;
    /** It was on, and this is what it wants now beyond what was agreed to. It's off until that's settled. */
    more: string[];
    /** The user was asked, and doesn't want it. */
    no: boolean;
    /** What the user agrees to by turning it on: its needs, then "site:…", "tool:…", "finds", "program" and "style". */
    wants: string[];
    needs: string[];
    style?: string;
    /** What's written above what it finds. */
    finds?: string;
    /** The program that it brings for assistants and chats to run on: what starts it, whether that's on this computer, and where to
     *  get it. */
    runsOn?: { command: string; there: boolean; site: string };
    /** Its part of the list: what's written above it, and its rows. */
    rows?: { title: string; all: Row[] };
    /** What's wrong with it, if anything is. */
    wrong: string | null;
    /** Another one each time it was loaded again. */
    version: number;
    /** The number on its tab. */
    count: number;
    /** Its page is in a window of its own. */
    apart: boolean;
    /** The rooms where its page is as well, next to Chat and Place. */
    rooms: string[];
    /** What its icon next to the clock says. Null: nothing yet. */
    shows: Shows | null;
    /** Whether it has a program, and that's running. */
    runs: boolean;
}

/** A body for assistants. file: what it was read from, in its extension. desk: how far from its feet its laptop goes. is: what
 *  draws it, as that file has it (src/ui/engine/pack.js). */
export interface Mascot { id: string; file: string; name: string; desk: [number, number]; coats: Record<string, { accent: string; colors?: Record<string, string> }>; is: Record<string, unknown> }
/** What an extension brings for assistants and for rooms to look like. It can be seen before that's on, and only worn since. */
export interface Looks { of: string; on: boolean; mascots: Mascot[]; places: { file: string; drawing: Drawing }[] }

/** Another program, that listens to what's said in some rooms, and can be written to. */
export interface Guest { id: string; name: string; rooms: string[] | "all" }

/** Something that a chat is writing: all of it so far, and what it did before. It becomes a line with the same id. */
export interface Saying { id: string; text: string; did: string[]; /** When it began. */ at: number }
/** What a chat writes is only kept once it's all there, and something else may have come in the meantime: a question that was
 *  answered, something that was drawn, or more from the user. It's read where it began. */
export function inOrder(lines: Line[]): Line[] {
    const all: Line[] = [];
    for (const l of lines) { let i = all.length; if (l.began) while (i && (all[i - 1]!.began ?? all[i - 1]!.at) > l.began) i--; all.splice(i, 0, l); }
    return all;
}

/** What the window is told as it happens. */
/** Something that was said, as it's found. */
export interface Hit {
    where: string;
    /** Where it is in what was said there. */
    pos: number;
    at: number;
    from: string;
    name?: string;
    /** Its number, in a room. */
    n?: number;
    /** What's around the words that were looked for, on one line. */
    text: string;
}
/** A part of what was said, from anywhere in it. from, to: where that part is. first, last: whether it's the beginning, or the end. */
export interface Part { lines: Line[]; from: number; to: number; first: boolean; last: boolean }

/** One of the files of a memory. fresh: written since the user last looked at it. */
export interface Leaf { path: string; at: number; size: number; fresh: boolean }
/** What's in it. text: null when that isn't text. more: it goes on after that. fresh: which lines weren't there the last time. */
export interface LeafText { file: string; at: number; text: string | null; more: boolean; picture: boolean; fresh: number[] }

export type News =
    | { type: "assistant"; assistant: Assistant & { live: Live } }
    | { type: "assistant-gone"; id: string }
    | { type: "room"; room: RoomInfo }
    | { type: "room-gone"; id: string }
    | { type: "chat"; chat: Chat & { live: Live } }
    | { type: "chat-gone"; id: string }
    | { type: "saying"; where: string; saying: Saying }
    | { type: "line"; where: string; line: Line }
    /** Somebody's in another conversation from now on. lines: the end of that one. unread: how much there is to read in any of theirs. */
    | { type: "chapter"; who: string; chapter: string; lines: Line[]; unread: Record<string, number> }
    /** The list of their conversations isn't the same any more. */
    | { type: "chapters"; who: string; /** That one was deleted; or all of them, when it's who. */ gone?: string }
    /** That conversation starts again from nothing. */
    | { type: "cleared"; where: string; lines: Line[] }
    | { type: "read"; where: string }
    | { type: "settings"; settings: Settings }
    /** One of the programs came or went, or has told which models it can run on. */
    | { type: "harnesses"; harnesses: HarnessInfo[] }
    | { type: "sources"; sources: SourceInfo[] }
    | { type: "servers"; servers: McpInfo[] }
    | { type: "marks"; marks: Record<string, string> }
    /** That one doesn't answer without a key, and only the user should have that in their hands. server: it's one with tools, and it may
     *  also want them to sign in. */
    | { type: "wants-key"; id: string; server?: true }
    /** How the program is that was started ahead, for the next thing that's asked. Null: there's none any more. why: it ended by itself. */
    | { type: "ahead"; harness: string; live: Live | null; why?: string }
    | { type: "guests"; guests: Guest[] }
    | { type: "out"; out: Out }
    | { type: "extensions"; extensions: ExtensionInfo[] }
    /** How much of a program from the list is here. Null: nobody knows how much there is. */
    | { type: "coming"; id: string; share: number | null }
    | { type: "looks"; looks: Looks[] }
    /** Its program tells its pages something, or it's something that they may hear. */
    | { type: "extension-says"; id: string; what: string; data: unknown }
    /** Another program has something to tell the user. */
    | { type: "notify"; title: string; body: string; where: string | null }
    /** Another program brings the window up, with something for the user to send, or not. */
    /** by: who asked for that. */
    | { type: "open"; where: string | null; text: string; files: string[]; by: string };

export const roomKey = (id: string): string => `room:${id}`;
export const chatKey = (id: string): string => `chat:${id}`;
/** One of the conversations of an assistant. (By its id alone, it's the one that it's in) */
export const chapterKey = (who: string, chapter: string): string => `${who}/${chapter}`;
/** Whose conversation that is: an assistant's id, whichever of its own it is. The others are what they are. */
export const whoseIs = (where: string): string => (where.includes(":") ? where : where.split("/", 1)[0]!);
/** Where the one is that was started ahead, until something is asked. */
export const AHEAD = chatKey("");
/** All that they write to each other in private, in one place for the user to follow. (No assistant has an id with a colon in it) */
export const BETWEEN = "between:all";
/** How much there is for the user to read, all in all. What they write to each other isn't for them: it's only there if they want to look. */
export const toRead = (unread: Iterable<[string, number]>): number => [...unread].reduce((all, [where, n]) => (where === BETWEEN ? all : all + n), 0);
const HOUR = 3_600_000;
/** Whether a chat is still in the list. Nobody goes back to the others, and they can be found. */
export const isRecent = (c: Chat, now = Date.now()): boolean => c.pinned || now - c.at < 16 * HOUR;

/** What all assistants say to the user, as one conversation. Nothing is kept there: it's made of theirs. */
export const AGORA = "agora:all";
/** How something in a conversation with one of them is told there. Null: it isn't. (What Agorable has to say about them is news as well) */
export const inAgora = (who: string, where: string, l: Line): Line | null => (isNews(who, l) && [who, "app"].includes(l.from) ? { at: l.at, from: who, text: l.text, in: where, ...(l.files ? { files: l.files } : {}), ...(l.mood ? { mood: l.mood } : {}) } : null);

/** Whether somebody said that, or it's only a note. */
export const isSaid = (l: Line): boolean => l.from !== "app" || !!l.letter;
/** Whether that's something the user may have missed, and not only a note about what happens. */
export const isNews = (where: string, l: Line): boolean => l.from !== "you" && !l.onTheWay && (l.from !== "app" || (!l.turn && !l.asked && !l.time && !l.letter && !l.cleared && !l.hatched && !where.startsWith("room:")));
