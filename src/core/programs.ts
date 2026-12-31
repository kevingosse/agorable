// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What other programs on this computer can do here, with the "agorable" command. They speak under a name of their own, and
// that name says what they are: nobody takes them for the user, or for an assistant.

import * as fs from "node:fs";
import * as path from "node:path";
import { bare, isMeant } from "../shared/names.ts";
import { isSaid, roomKey, SPOTS } from "../shared/types.ts";
import type { Guest, Line, RoomInfo } from "../shared/types.ts";
import type { Agora } from "./agora.ts";
import { slug } from "./files.ts";
import { find } from "./find.ts";
import type { Result } from "./server.ts";

type Args = Record<string, unknown>;
interface Listener extends Guest { people: boolean; hear(event: unknown): void }

const list = (x: unknown): string[] => (Array.isArray(x) ? x : x === undefined ? [] : String(x).split(",")).map((s) => String(s).trim()).filter(Boolean);
const text = (x: unknown): string => (typeof x === "string" ? x.trim() : "");
const stamp = (at: number): string => { const d = new Date(at), two = (n: number): string => String(n).padStart(2, "0"); return `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`; };

export class Programs {
    private a: Agora;
    private listening = new Set<Listener>();

    constructor(a: Agora) {
        this.a = a;
        a.on((n) => {
            if (n.type === "line" && n.line.n && n.where.startsWith("room:")) {
                const room = n.where.slice(5);
                for (const g of this.listening) if (n.line.from !== g.id && (g.rooms === "all" || g.rooms.includes(room))) g.hear(this.message(room, n.line));
            }
            if (n.type === "assistant") for (const g of this.listening) if (g.people) g.hear({ type: "assistant", id: n.assistant.id, name: n.assistant.name, status: n.assistant.live.status, line: n.assistant.live.line });
        });
    }

    /** Those who are listening now. */
    get guests(): Guest[] { return [...this.listening].map(({ id, name, rooms }) => ({ id, name, rooms })); }
    /** Writes to one of them, if there's one with that name. */
    write(to: string, from: { id: string; name: string }, words: string, files: string[]): Guest | null {
        const who = to.trim().toLowerCase(), all = [...this.listening].filter((g) => g.id === who || g.name.toLowerCase() === who);
        for (const g of all) g.hear({ type: "private", from: from.id, name: from.name, text: words, ...(files.length ? { files } : {}), at: new Date().toISOString() });
        return all[0] ?? null;
    }

    message(room: string, l: Line): Record<string, unknown> {
        return { type: "message", room, n: l.n, from: l.from, name: l.from === "you" ? "You" : l.name ?? this.a.name(l.from), text: l.text, ...(l.files?.length ? { files: l.files } : {}), ...(l.mood ? { mood: l.mood } : {}), ...(l.to ? { to: l.to } : {}), at: new Date(l.at).toISOString() };
    }
    /** The same for what's said in private, between the user and an assistant, or in a letter that it got. */
    told(who: string, l: Line): Record<string, unknown> {
        return { who, from: l.letter ? "letter" : l.from, name: l.letter ?? (l.from === "you" ? "You" : l.name ?? this.a.name(l.from)), text: l.text, ...(l.files?.length ? { files: l.files } : {}), ...(l.mood ? { mood: l.mood } : {}), at: new Date(l.at).toISOString() };
    }
    private who(as: unknown): { id: string; name: string } {
        const name = String(as ?? "").replace(/\s+/g, " ").trim();
        if (!name) throw new Error('Say who\'s speaking: --as "Build"');
        // (it goes in the line that says who wrote a message, and that line isn't for it to write)
        if (!/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name)) throw new Error(`"${name}" can't be a name: letters, digits and spaces, 40 at most.`);
        if (isMeant(name) || this.a.find(name) || this.a.people().some((p) => bare(p.name) === bare(name))) throw new Error(`"${name}" is somebody else here. A program has a name of its own.`);
        return { id: `program:${slug(name, () => false)}`, name };
    }
    private room(x: unknown): RoomInfo {
        const r = this.a.roomNamed(x);
        if (!r) throw new Error(`There's no room called "${String(x ?? "")}". There ${this.a.allRooms().length ? `are: ${this.a.allRooms().map((o) => o.id).join(", ")}` : "are none"}.`);
        return r;
    }
    private assistant(x: unknown) {
        const a = this.a.find(x);
        if (!a) throw new Error(`There's no assistant called "${String(x ?? "")}".`);
        return a;
    }
    private files(x: unknown): string[] {
        const all = Array.isArray(x) ? x.map(String) : [], lost = all.find((f) => !path.isAbsolute(f) || !fs.existsSync(f));
        if (lost !== undefined) throw new Error(`There's no file "${lost}".`);
        return all;
    }

    /** What a program asks for. What's wrong is thrown, and said to it. as: when it's known already who that is. */
    async do(command: string, args: Args, as?: { id: string; name: string }): Promise<Result> {
        const { a } = this, who = (x: unknown): { id: string; name: string } => as ?? this.who(x);
        switch (command) {
            case "ready": return { text: "Agorable is ready.", data: { ready: true, home: a.home.root } };
            case "people": {
                const all = a.people().map((p) => ({ id: p.id, name: p.name, job: p.job, status: p.live.status, line: p.live.line, folder: p.folder, rooms: a.roomsOf(p.id).map((r) => r.id) }));
                return { text: all.map((p) => `${p.name} (${p.id}): ${p.line.toLowerCase()}${p.job ? `. ${p.job}` : ""}`).join("\n") || "Nobody yet.", data: all };
            }
            case "rooms": {
                const all = a.allRooms().map((r) => ({ id: r.id, name: r.name, about: r.about, members: r.members, last: a.log(roomKey(r.id)).last }));
                return { text: all.map((r) => `${r.name} (${r.id}): ${r.members.map(a.name).join(", ") || "nobody"}. Last message: ${r.last}`).join("\n") || "No rooms yet.", data: all };
            }
            case "read": {
                const r = this.room(args.room), log = a.log(roomKey(r.id)), last = log.last, many = Math.min(5000, Math.max(1, Number(args.last) || (args.from ? 5000 : 20))), from = Number(args.from) || Math.max(1, last - many + 1);
                const messages = log.from(from).slice(0, many).map((l) => this.message(r.id, l));
                return { text: messages.map((m) => `#${m.n} ${m.name}, ${stamp(Date.parse(String(m.at)))}: ${m.text}${m.files ? ` [${(m.files as string[]).join(", ")}]` : ""}`).join("\n") || "Nothing.", data: { room: r.id, last, messages } };
            }
            case "search": {
                const words = text(args.text), only = args.room === undefined ? a.allRooms() : [this.room(args.room)], hits = await find(a.places(only.map((r) => roomKey(r.id))), words, { many: Math.min(500, Math.max(1, Number(args.last) || 30)) });
                if (!words) throw new Error("Which words?");
                return { text: hits.map((h) => `${h.where.slice(5)} #${h.n} ${h.from === "you" ? "The user" : h.name ?? a.name(h.from)}, ${stamp(h.at)}: ${h.text}`).join("\n") || "Nothing.", data: hits.map((h) => ({ room: h.where.slice(5), n: h.n, at: new Date(h.at).toISOString(), from: h.from, name: h.from === "you" ? "The user" : h.name ?? a.name(h.from), text: h.text })) };
            }
            // (only for an extension that the user has said yes to: other programs have the rooms)
            case "talk": {
                if (!as) throw new Error("Only an extension can read that, once it's allowed to.");
                const p = this.assistant(args.who), log = a.log(p.id), many = Math.min(1000, Math.max(1, Number(args.last) || 20));
                while (log.lines.filter(isSaid).length < many && log.earlier()) { /* further back */ }
                return { text: "", data: { messages: log.lines.filter(isSaid).slice(-many).map((l) => this.told(p.id, l)) } };
            }
            case "post": {
                const me = who(args.as), r = this.room(args.room), words = text(args.text), files = this.files(args.files), last = a.log(roomKey(r.id)).last;
                if (!words && !files.length) throw new Error("There's nothing to post in that.");
                if (args.seen !== undefined && Number(args.seen) < last) return { text: `Not posted: somebody spoke since message ${Number(args.seen)}. The last one is ${last}.`, data: { last }, failed: true };
                const line = a.number(r, { at: Date.now(), from: me.id, name: me.name, text: words, ...(files.length ? { files } : {}) });
                return { text: `Posted. It's message ${line.n}.`, data: { n: line.n } };
            }
            case "send": case "wake": {
                const me = who(args.as), to = this.assistant(args.to), words = text(args.text), files = this.files(args.files), up = a.live(to.id).status !== "asleep";
                if (command === "wake" && up) return { text: `${to.name} is awake already: nothing was sent.`, data: { awake: true, woken: false } };
                if (command === "send" && !words && !files.length) throw new Error("There's nothing to send in that.");
                const id = words || files.length ? a.post(to.id, { from: me.id, name: me.name, text: words, ...(files.length ? { files } : {}), ...(command === "wake" ? { wake: true } : {}) }) : null;
                if (command === "wake") {
                    if (id) a.rise(to.id); else a.wake(to.id);
                    if (a.live(to.id).status === "asleep") return { text: `${to.name} couldn't be started. Its conversation says why.`, data: { awake: false }, failed: true };
                }
                const awake = a.live(to.id).status !== "asleep", read = id && args.read !== undefined && awake ? await a.arrives(id, (Number(args.read) || 120) * 1000) : undefined;
                if (read === false) return { text: `${to.name} hasn't read it yet.`, data: { awake, read }, failed: true };
                return { text: !awake ? `${to.name} is asleep, and will read this when it wakes up.` : read ? `${to.name} has read it.` : command === "wake" ? `${to.name} is waking up.` : "Sent.", data: { awake, ...(command === "wake" ? { woken: true } : {}), ...(read ? { read } : {}) } };
            }
            case "sleep": case "stop": {
                const who = this.assistant(args.to);
                if (a.live(who.id).status === "asleep") return { text: `${who.name} is asleep already.`, data: { awake: false } };
                if (command === "sleep") { a.rest(who.id); return { text: `${who.name} writes down what matters, and goes to sleep.`, data: { awake: true } }; }
                a.stop(who.id);
                return { text: `${who.name} goes to sleep.`, data: { awake: false } };
            }
            case "room": {
                const name = text(args.name), was = a.roomNamed(name), about = args.about === undefined ? {} : { about: text(args.about) };
                if (!name) throw new Error("What's it called?");
                const members = args.members === undefined ? null : list(args.members).map((m) => this.assistant(m).id), add = list(args.add).map((m) => this.assistant(m).id), remove = list(args.remove).map((m) => this.assistant(m).id);
                const id = was?.id ?? a.open({ name, ...about, members: members ?? add });
                if (was) {
                    if (args.about !== undefined) a.changeRoom(id, about);
                    for (const m of [...(members ?? []), ...add]) a.join(id, m);
                    for (const m of a.room(id).members) if (remove.includes(m) || (members && !members.includes(m) && !add.includes(m))) a.leave(id, m);
                }
                const r = a.room(id);
                return { text: `${was ? "Changed" : "Made"}: ${r.name} (${r.id}), with ${r.members.map(a.name).join(", ") || "nobody"}.`, data: { id, members: r.members, made: !was } };
            }
            case "notify": {
                const me = who(args.as), words = text(args.text);
                if (!words) throw new Error("There's nothing to tell in that.");
                a.tell({ type: "notify", title: text(args.title) || me.name, body: words, where: args.to === undefined ? null : this.where(args.to) });
                return { text: "The user is told." };
            }
            case "open": {
                a.tell({ type: "open", where: args.to === undefined ? null : this.where(args.to), text: text(args.text), files: this.files(args.files), by: as?.name ?? (text(args.as) || "A program on this computer") });
                return { text: "It's in front." };
            }
            case "extensions": {
                await a.extensions.settle();
                const all = a.extensions.list();
                return { text: all.map((x) => `${x.name} (${x.id}): ${x.wrong ? `broken. ${x.wrong}` : x.on ? `on${x.rows ? `, with ${x.rows.all.length} rows in the list` : ""}` : x.more.length ? "off, until the user agrees to what it wants now" : "off"}`).join("\n") || "None yet.", data: all };
            }
            // (away: somebody else starts the next one, as the installer does. pid: it's gone once that has ended)
            case "restart": a.restart({ away: args.away === true, seen: args.seen === true }); return { text: "Agorable is restarting.", data: { pid: process.pid } };
            case "log": return { text: a.extensions.logged(await this.extension(args.id)) || "Nothing went wrong." };
            case "look": {
                const id = await this.extension(args.id), draws = args.draws === undefined ? undefined : String(args.draws), x = a.extensions.list().find((e) => e.id === id)!;
                if (x.wrong) throw new Error(x.wrong);
                // (one that only brings mascots or places is looked at by looking at those, one by one)
                const look = a.extensions.looks.find((l) => l.of === id), files = [...(look?.mascots ?? []), ...(look?.places ?? [])].map((f) => f.file), its = args.place ? files.find((f) => f === String(args.place) || path.basename(f) === String(args.place)) : SPOTS.some((s) => x[s]) ? undefined : files[0];
                if (!its && /\.json$/i.test(String(args.place ?? ""))) throw new Error(`It brings no mascot or place called "${args.place}".${files.length ? ` There's ${files.join(", ")}.` : ""}`);
                if (its) {
                    const file = await a.picture({ id, file: its, place: look!.mascots.some((m) => m.file === its) ? "mascot" : "scene", dark: !!args.dark, width: Number(args.width) || 0, height: Number(args.height) || 0 }), others = files.filter((f) => f !== its);
                    return { text: `Here's a picture of ${its}: ${file}${others.length ? `\nFor the others: ${others.map((f) => `--place ${f}`).join(", ")}` : ""}`, data: { file } };
                }
                let data: unknown = null;
                if (args.data !== undefined) try { data = JSON.parse(String(args.data)); } catch { throw new Error("--data takes JSON."); }
                const file = await a.picture({ id, ...(draws ? { file: draws, data } : {}), place: draws ? "answer" : String(args.place ?? "page"), dark: !!args.dark, width: Number(args.width) || 0, height: Number(args.height) || 0 }), log = a.extensions.logged(id);
                return { text: `Here's a picture of it: ${file}${log ? `\n\nThe end of its log:\n${log.split("\n").slice(-12).join("\n")}` : ""}`, data: { file } };
            }
            default: throw new Error(`There's no command called "${command}". "agorable help" has them all.`);
        }
    }
    private async extension(x: unknown): Promise<string> {
        const id = String(x ?? "");
        await this.a.extensions.settled(id);
        if (!this.a.extensions.has(id)) throw new Error(`There's no extension "${id}" in ${this.a.extensions.dir}.`);
        return id;
    }
    /** A conversation: a room, or an assistant. */
    private where(x: unknown): string {
        const r = this.a.roomNamed(x), p = this.a.find(x);
        if (!r && !p) throw new Error(`There's nobody and no room called "${String(x)}".`);
        return p ? p.id : roomKey(r!.id);
    }

    /** From now on it hears what's said, until it's gone. after: what it has read already, by room, to begin with what it missed. */
    follow(args: Args, hear: (event: unknown) => void, gone: AbortSignal): void {
        const me = this.who(args.as), rooms = args.rooms === "all" ? "all" as const : list(args.rooms).map((r) => this.room(r).id), after = (args.after ?? {}) as Record<string, unknown>;
        const g: Listener = { ...me, rooms, people: !!args.people, hear };
        for (const [name, n] of Object.entries(after)) { const r = this.room(name); for (const l of this.a.log(roomKey(r.id)).from(Number(n) + 1)) if (l.from !== me.id) hear(this.message(r.id, l)); }
        this.listening.add(g);
        hear({ type: "ready", last: Object.fromEntries(this.a.allRooms().filter((r) => rooms === "all" || rooms.includes(r.id)).map((r) => [r.id, this.a.log(roomKey(r.id)).last])) });
        this.a.tell({ type: "guests", guests: this.guests });
        gone.addEventListener("abort", () => { this.listening.delete(g); this.a.tell({ type: "guests", guests: this.guests }); }, { once: true });
    }
}
