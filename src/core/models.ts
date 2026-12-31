// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Which models each program has, what it runs on when nobody says, and whether somebody's signed in there. The user has set that up in
// the program itself, so it's asked, and asked again when one of the files where it keeps that has changed. Somebody whose program
// finds other settings (in the folder where it works, or where its environment says) may run on something else, so that's asked there.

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
    private all: Record<string, Pick<Has, "models" | "usual">>;
    /** Whether somebody's signed in there. (That isn't kept: it may be another day by then) */
    private signed = new Map<string, boolean | null>();
    /** The last time that each of them was asked, and which one of those was answered last. */
    private asked = new Map<string, { n: number; is: Promise<void> }>();
    private heard = new Map<string, number>();
    private stamps = new Map<string, string>();
    /** For those who have other settings. Null: it's being asked, or it doesn't say. */
    private theirs = new Map<string, { id: string; own: boolean; at: Place; files: string[]; stamp: string; has: Has | null }>();
    private one: Promise<void> = Promise.resolve();
    private over = false;

    constructor(o: Options) { this.o = o; this.all = o.home.models(); }
    close(): void { this.over = true; }

    of(h: Harness["info"]): Has & { signed: boolean | null } { return { ...(this.all[h.id] ?? { models: h.models, usual: h.usual }), signed: this.signed.get(h.id) ?? null }; }
    private usually(h: Harness): Place { return { cwd: this.o.home.scratch, env: this.o.env(h.info) }; }

    /** Asks that one, whatever it said before. */
    ask(id: string): Promise<void> {
        const n = (this.asked.get(id)?.n ?? 0) + 1, is = this.hears(id, n);
        this.asked.set(id, { n, is });
        return is;
    }
    /** Until it has answered what it was asked last. */
    said(id: string): Promise<void> { return this.asked.get(id)?.is ?? Promise.resolve(); }
    private async hears(id: string, n: number): Promise<void> {
        const h = this.o.runner(id);
        if (!h?.has) return;
        const at = this.usually(h);
        this.stamps.set(id, stamp(h.settles?.(at) ?? []));
        if (this.o.lost(h.info)) return;
        fs.mkdirSync(this.o.home.scratch, { recursive: true });
        const is = await h.has(at).catch(() => null);
        // (when it's asked several times at once, whoever began later knows better)
        if (!is || this.over || n < (this.heard.get(id) ?? 0) || JSON.stringify(this.usually(h)) !== JSON.stringify(at)) return;
        this.heard.set(id, n);
        const { signed = null } = is, was = this.signed.get(id) ?? null;
        this.signed.set(id, signed);
        const told = (is.models.length > 0 || !!is.usual) && this.knows(id, is);
        if (!told && signed !== was) this.o.news(id);
    }
    /** Its settings are somewhere else from now on, but for whoever has their own. */
    moved(id: string): void {
        for (const [key, x] of this.theirs) if (x.id === id && !x.own) this.theirs.delete(key);
        this.signed.delete(id);
        if (this.all[id]?.usual) this.knows(id, { ...this.all[id], usual: null });
        void this.ask(id);
    }
    /** Whether that's news. */
    private knows(id: string, { models, usual }: Has): boolean {
        const is = { models, usual };
        if (this.over || JSON.stringify(this.all[id]) === JSON.stringify(is)) return false;
        this.all = { ...this.all, [id]: is };
        this.o.home.saveModels(this.all);
        this.o.news(id);
        return true;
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
