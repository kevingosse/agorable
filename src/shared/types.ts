// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the window and the rest of Agorable say to each other.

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
    model: string;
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
    /** The account it runs on. Null: the one that the user's own terminal has. */
    account: string | null;
    /** Options for the program it runs on, as they'd be typed in a terminal. */
    options: string;
    /** What it finds in its environment, besides what everybody does. Some are there and empty, and that means something too. */
    env: Record<string, string>;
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
    /** Those who work there already, by name. */
    there: string[];
}

/** Another sign-in, with a plan or a key of its own, for a program that assistants run on. */
export interface Account {
    id: string;
    harness: string;
    name: string;
    /** Where that program keeps it. */
    folder: string;
}

export interface RoomInfo {
    id: string;
    name: string;
    about: string;
    color: string;
    scene: string;
    members: string[];
}

/** Something that waits for the user's yes or no. */
export interface Ask {
    id: string;
    /** unchecked: the program wants to hear from the user that it may work with nothing asked and nothing checked. */
    kind: "tool" | "trust" | "unchecked" | "wake" | "choice";
    /** In a few words: "Run a command". */
    what: string;
    /** The command, the file, the folder: what a yes is about. */
    detail: string;
    /** Whether "always" can be answered. */
    always: boolean;
    /** What would change in a file. */
    change?: { before: string; after: string };
    /** What can be answered, when it isn't yes or no. */
    options?: string[];
}

/** One line of a conversation. */
export interface Line {
    at: number;
    /** Its number in a room. An assistant has to say which one it has read last before it can post. */
    n?: number;
    /** What was said before was cleared: the numbers go on from this one. */
    cleared?: number;
    /** "you", "app", an assistant's id, or "program:" and the name of another program. */
    from: string;
    /** What it was called then. */
    name?: string;
    text: string;
    /** Files that go with it: where they are. */
    files?: string[];
    /** In a room: who it's for, when it's for one of them. */
    to?: string;
    /** In an assistant's own conversation: somebody else wrote that to it. Their name. */
    letter?: string;
    /** In an assistant's own conversation: to find it again. */
    id?: string;
    /** What it did before it said that. */
    did?: string[];
    /** It didn't say it: that's what it wrote at the end of a turn. */
    quiet?: boolean;
    /** It woke up, or went to sleep. */
    turn?: "up" | "down";
    /** In an assistant's own conversation: the time that this was set for. Nobody wrote it just then. */
    time?: string;
    /** Those who were asleep when they were named, so that they can be woken up for it. */
    wake?: string[];
    /** In an assistant's own conversation: an extension that it made, or changed, for the user to look at. */
    offer?: string;
    /** A question that has been answered; or something that the program blocked by itself, and the text says why. */
    asked?: { what: string; detail: string; answer: Answer | "blocked"; /** What was picked, when there was more than yes or no. */ chose?: string };
}

export type Answer = "yes" | "no" | "always";

/** What only matters while Agorable runs. */
export interface Live {
    status: Status;
    /** What it's doing, in a few words. */
    line: string;
    ask: Ask | null;
    /** The messages (by id, or by room and number) that haven't reached it yet. */
    waiting: string[];
    /** They should have by now. */
    stuck: boolean;
    terminal: boolean;
    /** What it runs with now, whatever was chosen since. */
    permissions: Permissions | null;
}

export interface HarnessInfo {
    id: string;
    name: string;
    /** The program behind it. */
    program: string;
    models: { id: string; name: string }[];
    /** Null when it isn't on this computer. */
    version: string | null;
    /** Where to get it. */
    site: string;
    /** Whether it can have several accounts on one computer. */
    accounts: boolean;
}

export interface Settings {
    look: "system" | "light" | "dark";
    /** The list at the left: whole, or folded into pictures. */
    side: "wide" | "rail";
    /** For the assistants that have nothing else on their card. */
    permissions: Permissions;
    /** What the user is told about when the window isn't in front. mine: what's said to them, and what needs their OK. */
    tell: "all" | "mine" | "nothing";
    sound: boolean;
    /** Besides the usual one of each program. */
    accounts: Account[];
    /** What this Agorable is called, when there are several on one computer, and the colour of its owl. */
    title: string;
    owl: string;
    /** Closing the window leaves everybody at work. If not, it quits. */
    stays: boolean;
}

export interface Snapshot {
    home: string;
    settings: Settings;
    harnesses: HarnessInfo[];
    assistants: (Assistant & { live: Live })[];
    rooms: RoomInfo[];
    /** The end of each conversation, by the id of its assistant or "room:" and the id of its room. */
    lines: Record<string, Line[]>;
    /** How many of those the user hasn't read, where there are any. */
    unread: Record<string, number>;
    signed: Signed;
    guests: Guest[];
    extensions: ExtensionInfo[];
}
/** Something that was added to Agorable: a folder with pages, a program, or both. */
export interface ExtensionInfo {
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
    /** What the user agrees to by turning it on: its needs, then "site:…", "tool:…", "program" and "style". */
    wants: string[];
    needs: string[];
    /** Its files, for the places it has something in. */
    page?: string;
    glance?: string;
    panel?: string;
    style?: string;
    /** What's wrong with it, if anything is. */
    wrong: string | null;
    /** Another one each time it was loaded again. */
    version: number;
    /** The number on its tab. */
    count: number;
    /** Whether it has a program, and that's running. */
    runs: boolean;
}

/** Another program, that listens to what's said in some rooms, and can be written to. */
export interface Guest { id: string; name: string; rooms: string[] | "all" }
/** Who's signed in, by the id of an account, or of a program for its usual one. Null: nobody. What isn't there isn't known. */
export type Signed = Record<string, string | null>;

/** What the window is told as it happens. */
export type News =
    | { type: "assistant"; assistant: Assistant & { live: Live } }
    | { type: "assistant-gone"; id: string }
    | { type: "room"; room: RoomInfo }
    | { type: "room-gone"; id: string }
    | { type: "line"; where: string; line: Line }
    /** That conversation starts again from nothing. */
    | { type: "cleared"; where: string; line: Line }
    | { type: "read"; where: string }
    | { type: "settings"; settings: Settings }
    | { type: "signed"; signed: Signed }
    | { type: "guests"; guests: Guest[] }
    | { type: "extensions"; extensions: ExtensionInfo[] }
    /** Its program tells its pages something, or it's something that they may hear. */
    | { type: "extension-says"; id: string; what: string; data: unknown }
    /** Another program has something to tell the user. */
    | { type: "notify"; title: string; body: string; where: string | null }
    /** Another program brings the window up, with something for the user to send, or not. */
    | { type: "open"; where: string | null; text: string; files: string[] }
    /** A plain terminal ended by itself. */
    | { type: "terminal-over"; id: string };

/** The terminal to sign in. (No assistant can be called that.) */
export const SIGN_IN = "terminal:sign-in";
export const roomKey = (id: string): string => `room:${id}`;

/** Whether somebody said that, or it's only a note. */
export const isSaid = (l: Line): boolean => l.from !== "app" || !!l.letter;
/** Whether that's something the user may have missed, and not only a note about what happens. */
export const isNews = (where: string, l: Line): boolean => l.from !== "you" && (l.from !== "app" || (!l.turn && !l.asked && !l.time && !l.letter && !l.cleared && !where.startsWith("room:")));
