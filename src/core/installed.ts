// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Programs to run on that Agorable has for itself, for whoever doesn't have them. They're downloaded into its own folder, kept up to
// date there, and deleted once the user doesn't want them any more. Nothing else on this computer changes: no other program finds
// them, and their settings are in there with them, wherever that can be. One that the user has already is used as it is, and left alone.
//
//   installed/programs/<id>/<version>/   the program, and what came with it
//   installed/settings/<id>/             its settings, its sessions, and its sign-in
//   installed.json                       which version is started
//
// Their makers have them in npm's registry, that's only asked for the file: nothing of npm has to be here. Antigravity is in the
// public list instead (see listed.ts). Both say what the file has to look like.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { pipeline } from "node:stream/promises";
import { createBrotliDecompress } from "node:zlib";
import type { Getting } from "../shared/types.ts";
import { asked, download, packedIn, SAFE, unpack, within } from "./downloads.ts";
import type { Sum, Tells } from "./downloads.ts";
import { readJson, writeJson } from "./files.ts";
import { harnesses, saysWhere } from "./harnesses.ts";
import { printed, str, WINDOWS } from "./running.ts";

interface From {
    /** What it's called in npm's registry, or in the public list. */
    npm?: string;
    listed?: string;
    /** What the program is called. */
    file: string;
    /** What it's started with. dir: where it is. (It doesn't look for newer ones by itself: it would have them somewhere else on this
     *  computer) */
    env(dir: string): Record<string, string>;
    /** The file with its sign-in, where its settings are. Left out: it only has those where it always does. */
    secret?: string;
    /** What's in its settings from the start, by file. */
    begins?: Record<string, string>;
}
const FROM: Record<string, From> = {
    // (its first questions are about its terminal, and nobody has to look at that)
    claude: { npm: "@anthropic-ai/claude-code", file: "claude", env: () => ({ DISABLE_AUTOUPDATER: "1", DISABLE_UPDATES: "1" }), secret: ".credentials.json", begins: { ".claude.json": '{ "hasCompletedOnboarding": true }\n' } },
    codex: { npm: "@openai/codex", file: "codex", env: () => ({}), secret: "auth.json", begins: { "config.toml": "check_for_update_on_startup = false\n" } },
    antigravity: { listed: "antigravity-acp", file: "agy", env: () => ({ AGY_CLI_DISABLE_AUTO_UPDATE: "true" }) },
    // (it's one file, that unpacks itself the first time)
    copilot: { npm: "@github/copilot", file: "copilot", env: (dir) => ({ COPILOT_AUTO_UPDATE: "false", COPILOT_CACHE_HOME: path.join(dir, "cache") }), secret: "config.json" },
    grok: { npm: "@xai-official/grok", file: "grok", env: () => ({ GROK_DISABLE_AUTOUPDATER: "1" }), secret: "auth.json" },
};

/** The newest one, and where it is. file: what the program is called in there, when that isn't what it's called otherwise. */
export interface Found { version: string; at: string; sum: Sum; file?: string }
/** One that's here. dir: its folder, next to its settings. file: the program, from there. came: when that was. looked: when a newer one
 *  was looked for last. */
interface One { version: string; dir: string; file: string; came: number; looked: number }

interface Options {
    /** Agorable's folder. */
    home: string;
    /** What the public list has by that name. */
    listed(name: string): Promise<Found>;
    /** How much of it has come. */
    tells(id: string, share: number | null): void;
    /** There's something else to show about that one. */
    news(id: string): void;
    /** There's another one to start than before. moved: it's the first one, or there's none any more, so its settings are somewhere else
     *  too. */
    changed(id: string, moved: boolean): void;
    /** Whether somebody still runs on what's in there. Null: on that program, wherever it is. */
    busy(id: string, dir: string | null): boolean;
    /** Puts a folder where the user can still get it back. */
    discard(dir: string): Promise<void>;
}

const NPM = "https://registry.npmjs.org";
const AN_HOUR = 3_600_000, A_DAY = 24 * AN_HOUR;
/** How long it may take to start for the first time, in ms: whatever guards this computer has a look at all of it. */
const FIRST = 120_000;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {});

/** What npm's registry has for this computer. */
export async function inNpm(name: string, signal: AbortSignal | null = null, on = `${process.platform}-${os.arch()}`): Promise<Found> {
    const at = process.env.AGORABLE_NPM_AT ?? NPM, get = async (what: string): Promise<Json> => obj(await (await asked(`${at}/${what}`, signal)).json());
    // (each kind of computer has a package of its own, and the one that people install only says which. Some of those go by another name)
    const its = `${name}-${on}`, is = str(obj((await get(`${name}/latest`)).optionalDependencies)[its]), [, other = its, version = is] = /^npm:(.+)@([^@]+)$/.exec(is) ?? [];
    if (!/^\d[\w.+-]*$/.test(version)) throw new Error("There's none for this kind of computer.");
    const { tarball, integrity } = obj((await get(`${other}/${version}`)).dist), sum = /(?:^|\s)sha512-([\w+/]+=*)/.exec(str(integrity))?.[1];
    if (!SAFE.test(str(tarball)) || !sum) throw new Error(`${new URL(at).host} doesn't say what its file has to look like.`);
    return { version, at: str(tarball), sum: { by: "sha512", as: "base64", is: sum } };
}

/** The program in what was unpacked: how deep it is depends on the computer that it's for. (Some are packed once more by themselves) */
async function programIn(dir: string, name: string): Promise<string> {
    const names = WINDOWS ? [`${name}.exe`, `${name}.cmd`] : [name], size = (f: string): number => fs.statSync(f).size;
    const file = fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && names.includes(e.name.replace(/\.br$/, ""))).map((e) => path.join(e.parentPath, e.name)).sort((a, b) => size(b) - size(a))[0];
    if (!file || !within(file, dir)) throw new Error(`There's no ${names[0]} in what was downloaded.`);
    const is = file.replace(/\.br$/, "");
    if (is !== file) { await pipeline(fs.createReadStream(file), createBrotliDecompress(), fs.createWriteStream(is)); fs.rmSync(file); }
    if (!WINDOWS) fs.chmodSync(is, 0o755);
    return is;
}
/** Deletes that. False: something in there still runs. (Windows doesn't let go of a program that does. It may need what's next to it, so
 *  that one goes first) */
async function drop(what: string): Promise<boolean> {
    try {
        const all = WINDOWS && fs.statSync(what).isDirectory() ? fs.readdirSync(what, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && /\.exe$/i.test(e.name)).map((e) => path.join(e.parentPath, e.name)) : [], size = (f: string): number => fs.statSync(f).size;
        for (const f of all.sort((a, b) => size(b) - size(a))) await fs.promises.unlink(f);
        await fs.promises.rm(what, { recursive: true, force: true, maxRetries: 3 });
        return true;
    } catch { return false; }
}

export class Installed {
    private o: Options;
    private all: Record<string, One>;
    /** quiet: it's a newer one, and nobody waits for that. */
    private coming = new Map<string, { stop: AbortController; is: Promise<void>; quiet: boolean }>();
    private wrong = new Map<string, string>();
    /** From when on there may be something to delete. */
    private left = 0;
    private tidying = false;
    constructor(o: Options) { this.o = o; this.all = readJson<Record<string, One>>(this.list) ?? {}; }
    private get list(): string { return path.join(this.o.home, "installed.json"); }
    private at(what: "programs" | "settings", id = ""): string { return path.join(this.o.home, "installed", what, id); }
    private note(id: string, is: One | null): void {
        const { [id]: was, ...others } = this.all;
        this.all = is ? { ...others, [id]: is } : others;
        writeJson(this.list, this.all);
        if (was?.dir !== is?.dir) this.o.changed(id, !was || !is);
    }

    /** Whether that one can be had. */
    can(id: string): boolean { return Object.hasOwn(FROM, id); }
    /** The one that Agorable has, when that's what is started. (A variable may say that it's another one) */
    of(id: string): string | null {
        const is = this.all[id], told = process.env[saysWhere(id)], file = is && path.join(this.at("programs", id), is.dir, is.file);
        return file && fs.existsSync(file) && !(told && fs.existsSync(told)) ? file : null;
    }
    /** Where that one has its settings and its sign-in. Null: where it always does. */
    settings(id: string): string | null {
        if (!FROM[id]?.secret || !this.of(id)) return null;
        // (some of them want it to be there already)
        fs.mkdirSync(this.at("settings", id), { recursive: true });
        return this.at("settings", id);
    }
    /** Those that Agorable has. */
    get ids(): string[] { return Object.keys(this.all); }
    /** And those that are on their way, with somebody waiting for them. */
    get awaited(): string[] { return [...this.coming].filter(([, c]) => !c.quiet).map(([id]) => id); }
    /** What that one is started with, besides where its settings are. */
    env(id: string): Record<string, string> { return this.of(id) ? FROM[id]!.env(path.join(this.at("programs", id), this.all[id]!.dir)) : {}; }
    getting(id: string): Getting | null { const c = this.coming.get(id), why = this.wrong.get(id); return c && !c.quiet ? { is: "comes" } : why ? { is: "wrong", why } : null; }
    /** What no assistant may write in: what's in there is started for all of them. (Also when there's nothing yet: whoever is awake then
     *  goes on being so) */
    get guarded(): string[] { return [this.list, this.at("programs")]; }
    /** And what none may read. */
    get hidden(): string[] { return Object.entries(FROM).flatMap(([id, { secret }]) => (secret ? [path.join(this.at("settings", id), secret)] : [])); }

    /** Has it here. It's over once it can be started. */
    async get(id: string): Promise<void> {
        const was = this.coming.get(id);
        if (!was) return this.comes(id, false);
        was.quiet = false;
        this.o.news(id);
        return was.is;
    }
    private comes(id: string, quiet: boolean, now = Date.now()): Promise<void> {
        const stop = new AbortController(), mine = (): { quiet: boolean } | null => { const c = this.coming.get(id); return c?.stop === stop ? c : null; };
        const is = this.brings(id, now, () => mine()?.quiet === true, stop.signal, (share) => { if (mine()?.quiet === false) this.o.tells(id, share); }).then(() => { if (mine()) this.coming.delete(id); }, (err: unknown) => {
            const why = stop.signal.aborted ? "It was stopped." : err instanceof Error ? err.message : String(err), c = mine();
            if (c) this.coming.delete(id);
            if (c && !c.quiet) { this.wrong.set(id, why); this.o.news(id); }
            throw new Error(why);
        }).finally(() => { this.left = 0; });
        this.wrong.delete(id);
        this.coming.set(id, { stop, is, quiet });
        this.o.news(id);
        return is;
    }
    /** It isn't wanted after all, or they've seen what went wrong. */
    stop(id: string): void {
        const c = this.coming.get(id), is = this.coming.delete(id), was = this.wrong.delete(id);
        c?.stop.abort();
        if (is || was) this.o.news(id);
    }
    close(): void { for (const { stop } of this.coming.values()) stop.abort(); }

    private async newest(id: string, signal: AbortSignal | null = null): Promise<Found> { const { npm, listed } = FROM[id]!; return npm ? inNpm(npm, signal) : this.o.listed(listed!); }
    /** What there is to have, and where that comes from. */
    async offers(id: string): Promise<{ version: string; from: string }> { const { version, at } = await this.newest(id); return { version, from: new URL(at).host }; }
    private async brings(id: string, now: number, quiet: () => boolean, signal: AbortSignal, tells: Tells): Promise<void> {
        const { file: name, begins, secret } = FROM[id]!, began = Date.now(), { version, at, sum, file } = await this.newest(id, signal), was = this.all[id];
        signal.throwIfAborted();
        // (whoever asks for it has none that starts)
        if (quiet() && was?.version === version) return this.note(id, { ...was, looked: now });
        // (one that was here before may still run)
        const root = this.at("programs", id), packed = packedIn(at), dir = [version, ...Array.from({ length: 99 }, (_, i) => `${version}-${i + 2}`)].find((d) => !fs.existsSync(path.join(root, d)))!, to = path.join(root, dir), got = packed ? `${to}.${packed}` : path.join(to, `${name}${WINDOWS ? ".exe" : ""}`);
        try {
            fs.mkdirSync(to, { recursive: true });
            tells(0);
            await download(at, got, sum, tells, signal);
            tells(1);
            if (packed) await unpack(got, to);
            signal.throwIfAborted();
            const is = await programIn(to, packed && file ? path.basename(file).replace(/\.(exe|cmd)$/i, "") : name), its = path.join(path.dirname(is), `${name}${path.extname(is)}`), settings = this.at("settings", id), { config } = harnesses.find((h) => h.info.id === id)!.info;
            if (its !== is) fs.renameSync(is, its);
            if (secret) fs.mkdirSync(settings, { recursive: true });
            for (const [f, text] of Object.entries(begins ?? {})) if (!fs.existsSync(path.join(settings, f))) fs.writeFileSync(path.join(settings, f), text);
            // (that takes longer than it ever does again)
            if (!(await printed(its, ["--version"], { env: { ...FROM[id]!.env(to), ...(config && secret ? { [config]: settings } : {}) }, ms: FIRST })).ok) throw new Error("It has come, but it doesn't start on this computer.");
            signal.throwIfAborted();
            this.note(id, { version, dir, file: path.relative(to, its), came: now + Date.now() - began, looked: now });
        } catch (err) { await drop(to); throw err; } finally { if (packed) await drop(got); }
    }

    /** Looks for newer ones, once a day. Whoever is awake goes on with the one that they have. */
    renew(now = Date.now()): void {
        for (const [id, is] of Object.entries(this.all)) {
            if (this.coming.has(id) || !this.of(id) || now - is.looked < A_DAY) continue;
            // (when that doesn't work, it's tried again in an hour)
            this.comes(id, true, now).catch(() => { const it = this.all[id]; if (it) this.note(id, { ...it, looked: now - A_DAY + AN_HOUR }); });
        }
    }
    /** The user doesn't want that one any more. It's deleted as soon as nobody runs on it. */
    remove(id: string): void {
        this.stop(id);
        if (!this.all[id]) return;
        this.left = 0;
        this.note(id, null);
    }
    /** Deletes what's of no use any more: older ones, those that were removed, and what a download has left behind. What still runs is
     *  for another time. */
    async tidy(now = Date.now()): Promise<void> {
        if (this.tidying || now < this.left) return;
        this.tidying = true;
        this.left = Infinity;
        const later = (ms: number): void => { this.left = Math.min(this.left, now + ms); };
        try {
            const there = (dir: string): string[] => (fs.existsSync(dir) ? fs.readdirSync(dir) : []);
            for (const id of there(this.at("programs"))) {
                const at = this.at("programs", id);
                for (const name of there(at)) {
                    const is = this.all[id], what = path.join(at, name);
                    if (name === is?.dir) continue;
                    // (something may still be about to start in the one before)
                    if (is && now - is.came < AN_HOUR) later(is.came + AN_HOUR - now); else if (this.coming.has(id) || this.o.busy(id, is ? what : null) || !await drop(what)) later(0);
                }
                if (!this.all[id] && !this.coming.has(id) && !there(at).length) await drop(at);
            }
            for (const id of there(this.at("settings"))) if (!this.all[id]) { if (this.coming.has(id) || this.o.busy(id, null)) later(0); else await this.o.discard(this.at("settings", id)); }
        } catch (err) { later(AN_HOUR); console.error(err); } finally { this.tidying = false; }
    }
}
