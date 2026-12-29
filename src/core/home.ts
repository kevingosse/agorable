// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Where Agorable keeps everything: plain files, in one folder.
//
//   agorable.json                    the settings
//   allowed.json                     what each assistant may do without asking, and whom it may wake up
//   assistants/<id>/assistant.json   its name, its body, what it runs on
//                   instructions.md  its role and its personality
//                   memory/          what it wrote down. How that's organized is its own business
//                   talk.jsonl       what you and it said
//   rooms/<id>/room.json             its name, and who's in it
//              log.jsonl             what was said there
//   run/                             what the programs behind the assistants need while they run
//
// An assistant is its folder: copied somewhere else, it's the same one there. What it's allowed to do isn't in there, because
// it may write in its own folder, and that's not for it to change.

import * as fs from "node:fs";
import * as path from "node:path";
import type { Assistant, RoomInfo, Settings } from "../shared/types.ts";
import { isSlug, read, readJson, write, writeJson } from "./files.ts";

type Allowed = Pick<Assistant, "permissions" | "wakes">;
type Kept = Omit<Assistant, "id" | "role" | "personality" | keyof Allowed>;

export class Home {
    readonly root: string;
    constructor(root: string) {
        this.root = path.resolve(root);
        for (const dir of ["assistants", "rooms", "run"]) fs.mkdirSync(path.join(this.root, dir), { recursive: true });
    }

    get run(): string { return path.join(this.root, "run"); }
    folderOf(id: string): string { return path.join(this.root, "assistants", id); }
    memoryOf(id: string): string { return path.join(this.folderOf(id), "memory"); }
    talkOf(id: string): string { return path.join(this.folderOf(id), "talk.jsonl"); }
    roomOf(id: string): string { return path.join(this.root, "rooms", id); }

    /** The files that no assistant may write in, wherever it works. */
    get guarded(): string[] { return ["agorable.json", "allowed.json"].map((f) => path.join(this.root, f)); }
    private allowed(): Record<string, Allowed> { return readJson<Record<string, Allowed>>(path.join(this.root, "allowed.json")) ?? {}; }
    private allow(id: string, what: Allowed | null): void {
        const { [id]: was, ...others } = this.allowed();
        if (JSON.stringify(was ?? null) !== JSON.stringify(what)) writeJson(path.join(this.root, "allowed.json"), what ? { ...others, [id]: what } : others);
    }
    /** For one that's gone: another one could get its name some day. */
    forget(id: string): void { this.allow(id, null); }

    settings(): Settings { return { look: "system", side: "wide", permissions: "auto", ...readJson<Partial<Settings>>(path.join(this.root, "agorable.json")) }; }
    saveSettings(s: Settings): void { writeJson(path.join(this.root, "agorable.json"), s); }

    assistants(): Assistant[] {
        const allowed = this.allowed();
        return this.inside("assistants").flatMap((id) => {
            const kept = readJson<Partial<Kept>>(path.join(this.folderOf(id), "assistant.json"));
            if (!kept) return [];
            const { role, personality } = parts(read(path.join(this.folderOf(id), "instructions.md")) ?? "");
            return [{
                name: id, job: "", species: "mochi", coat: "ginger", harness: "claude", model: "default", folder: null, always: false, pinned: true,
                ...kept, wakes: allowed[id]?.wakes ?? [], permissions: allowed[id]?.permissions ?? null, id, role, personality,
            }];
        });
    }
    saveAssistant({ id, role, personality, wakes, permissions, ...kept }: Assistant): void {
        fs.mkdirSync(this.memoryOf(id), { recursive: true });
        const file = path.join(this.folderOf(id), "instructions.md"), before = parts(read(file) ?? "");
        // (it's a file that the user, or the assistant, may write in too: it's left alone unless one of those two changed)
        if (before.role !== role || before.personality !== personality || !fs.existsSync(file)) write(file, instructions(role, personality));
        writeJson(path.join(this.folderOf(id), "assistant.json"), kept);
        this.allow(id, { wakes, permissions });
    }

    rooms(): RoomInfo[] {
        return this.inside("rooms").flatMap((id) => {
            const kept = readJson<Partial<RoomInfo>>(path.join(this.roomOf(id), "room.json"));
            return kept ? [{ name: id, about: "", color: "#4E73D2", scene: "square", members: [], ...kept, id }] : [];
        });
    }
    saveRoom({ id, ...kept }: RoomInfo): void { writeJson(path.join(this.roomOf(id), "room.json"), kept); }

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
