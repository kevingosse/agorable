// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The folder where a program has its settings, its sign-in and its conversations: one for each of them, in Agorable's own, wherever the
// program itself came from. So what the user has set up there for themselves doesn't count here, and stays as it is. Whoever lives here
// has the same around them, whatever they run on.
//
//   installed/settings/<id>/
//
// A few have no way to be told where that is (`config` is null then). Those have the user's own.

import * as fs from "node:fs";
import * as path from "node:path";
import { read, write } from "./files.ts";
import type { Harness, Inside } from "./harness.ts";
import { LISTED } from "./listed.ts";

type Its = { info: Pick<Harness["info"], "id" | "config">; inside?: Inside | undefined };

export class Configs {
    private readonly root: string;
    private readonly all: Its[];
    /** all: the programs that Agorable knows by itself. */
    constructor(home: string, all: Its[]) { this.root = path.join(home, "installed", "settings"); this.all = all; }
    at(id: string): string { return path.join(this.root, id); }
    /** That one's. (Some of them want it to be there already) */
    of(its: Its): string | null {
        const { id, config } = its.info, at = this.at(id);
        if (!config) return null;
        if (!fs.existsSync(at)) { fs.mkdirSync(at, { recursive: true }); this.began.set(id, this.fills(its)); }
        return at;
    }
    /** Puts in there what one has from the start, as far as that isn't there. */
    fills({ info: { id }, inside }: Its): Record<string, string> {
        const began = inside?.begins?.() ?? {};
        for (const [file, text] of Object.entries(began)) { const f = path.join(this.at(id), file); if (!fs.existsSync(f)) write(f, text); }
        return began;
    }
    /** What no assistant may read in there, and what none may write. That goes for every program that anybody knows of, also for one that isn't
     *  there: whoever is awake when it comes goes on being so. And of one that nobody knows, it's all that's in there, but for those who run on
     *  it. */
    hidden(on: string): string[] { return this.files("secret", on); }
    guarded(on: string): string[] { return this.files("rules", on); }
    private files(which: "secret" | "rules", on: string): string[] {
        const known = [...this.all, ...LISTED].filter((x) => x.inside), there = fs.existsSync(this.root) ? fs.readdirSync(this.root) : [];
        return [...new Set([...known.flatMap(({ info: { id }, inside }) => inside![which].map((f) => path.join(this.at(id), f))), ...there.filter((id) => id !== on && !known.some((x) => x.info.id === id)).map((id) => this.at(id))])];
    }
    /** Nothing has come into it since it was made: there's nothing in there to get back. */
    private isNew(id: string): boolean {
        const began = this.began.get(id), at = this.at(id);
        return !!began && fs.readdirSync(at, { recursive: true, withFileTypes: true }).every((d) => { const f = path.join(d.parentPath, d.name); return d.isDirectory() || began[path.relative(at, f).replaceAll("\\", "/")] === read(f); });
    }
    private began = new Map<string, Record<string, string>>();
    private tidying = false;
    private gone = new Set<string>();
    /** The user doesn't want that one any more, or wants it again. So it's put away, also when it may be of use for something else one day. */
    drops(id: string, yes: boolean): void { if (yes) this.gone.add(id); else this.gone.delete(id); }
    /** Puts away those of programs that aren't used any more, where the user can still get them back. busy: somebody still runs on it. */
    async tidy(uses: (id: string) => boolean, busy: (id: string) => boolean, discard: (dir: string) => Promise<void>): Promise<void> {
        if (this.tidying) return;
        this.tidying = true;
        try { for (const id of fs.existsSync(this.root) ? fs.readdirSync(this.root) : []) if ((this.gone.has(id) || !uses(id)) && !busy(id)) { if (this.isNew(id)) fs.rmSync(this.at(id), { recursive: true }); else await discard(this.at(id)); this.gone.delete(id); } } catch (err) { console.error(err); } finally { this.tidying = false; }
    }
}
