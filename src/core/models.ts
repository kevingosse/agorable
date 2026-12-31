// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which models each program has, and what it runs on when nobody says. The user has set that up in the program itself, so it's asked,
// and asked again when one of the files where it keeps that has changed. Somebody whose program finds other settings (in the folder
// where it works, or where its environment says) may run on something else, so that's asked there.

import * as fs from "node:fs";
import type { Assistant } from "../shared/types.ts";
import type { Harness, Has, Place } from "./harness.ts";
import type { Home } from "./home.ts";

/** Whose program it is, and where that starts. */
export type Whose = Pick<Assistant, "harness" | "folder" | "env"> & { cwd: string };

interface Options {
    home: Home;
    /** What that program is started with. */
    env(h: Harness["info"]): Record<string, string>;
    /** Whether the folder with its settings isn't there: it would make itself a new one. */
    lost(h: Harness["info"]): boolean;
    /** That program, when it's on this computer. */
    runner(id: string): Harness | undefined;
    /** Something else is known about it now. */
    news(id: string): void;
}

const stamp = (files: string[]): string => files.map((f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } }).join();

export class Models {
    private o: Options;
    /** By program: what it said the last time. */
    private all: Record<string, Has>;
    private stamps = new Map<string, string>();
    /** For those who have other settings. Null: it's being asked, or it doesn't say. */
    private theirs = new Map<string, { id: string; own: boolean; at: Place; files: string[]; stamp: string; has: Has | null }>();
    private one: Promise<void> = Promise.resolve();
    private over = false;

    constructor(o: Options) { this.o = o; this.all = o.home.models(); }
    close(): void { this.over = true; }

    of(h: Harness["info"]): Has { return this.all[h.id] ?? { models: h.models, usual: h.usual }; }
    private usually(h: Harness): Place { return { cwd: this.o.home.scratch, env: this.o.env(h.info) }; }

    /** Asks that one, whatever it said before. */
    async ask(id: string): Promise<void> {
        const h = this.o.runner(id);
        if (!h?.has) return;
        const at = this.usually(h);
        this.stamps.set(id, stamp(h.settles?.(at) ?? []));
        if (this.o.lost(h.info)) return;
        fs.mkdirSync(this.o.home.scratch, { recursive: true });
        const is = await h.has(at).catch(() => null);
        if (is && (is.models.length || is.usual) && JSON.stringify(this.usually(h)) === JSON.stringify(at)) this.knows(id, is);
    }
    /** Its settings are somewhere else from now on, but for whoever has their own. */
    moved(id: string): void {
        for (const [key, x] of this.theirs) if (x.id === id && !x.own) this.theirs.delete(key);
        if (this.all[id]?.usual) this.knows(id, { ...this.all[id], usual: null });
        void this.ask(id);
    }
    private knows(id: string, is: Has): void {
        if (this.over || JSON.stringify(this.all[id]) === JSON.stringify(is)) return;
        this.all = { ...this.all, [id]: is };
        this.o.home.saveModels(this.all);
        this.o.news(id);
    }
    /** One that can't say it has told what it runs on, and nobody had chosen that. */
    learns(id: string, usual: NonNullable<Has["usual"]>): void { const h = this.o.runner(id); if (h && !this.of(h.info).usual) this.knows(id, { ...this.of(h.info), usual }); }

    /** For those who are asked about: whether their files have changed since. */
    look(): void {
        for (const [id, was] of this.stamps) { const h = this.o.runner(id); if (h?.settles && stamp(h.settles(this.usually(h))) !== was) void this.ask(id); }
        for (const x of this.theirs.values()) if (stamp(x.files) !== x.stamp) this.asks(x);
    }

    /** What there is for somebody. trusted: whether its program may start in that folder. */
    at(who: Whose, trusted: boolean): Has | null {
        const h = this.o.runner(who.harness);
        if (!h) return null;
        const usual = this.of(h.info), said = Object.keys(who.env).some((k) => /model|effort/i.test(k)), own = !!h.info.config && !!who.env[h.info.config], at = { cwd: who.cwd, env: { ...this.o.env(h.info), ...who.env } };
        if (!h.has || !h.settles || !trusted) return usual;
        const known = h.settles(this.usually(h)), files = h.settles(at);
        if (!said && files.every((f) => known.includes(f) || !own && !fs.existsSync(f))) return usual;
        const key = JSON.stringify([who.harness, who.cwd, said || own ? who.env : null]), before = this.theirs.get(key);
        if (before) return before.has ?? usual;
        const x = { id: who.harness, own, at, files, stamp: "", has: null };
        this.theirs.set(key, x);
        this.asks(x);
        return usual;
    }
    /** (one after the other: each of those is a program that starts) */
    private asks(x: { id: string; at: Place; files: string[]; stamp: string; has: Has | null }): void {
        x.stamp = stamp(x.files);
        this.one = this.one.then(async () => {
            const is = this.over ? null : await this.o.runner(x.id)?.has?.(x.at).catch(() => null);
            if (!is || this.over || JSON.stringify(is) === JSON.stringify(x.has)) return;
            x.has = is;
            this.o.news(x.id);
        }).catch(() => {});
    }
}
