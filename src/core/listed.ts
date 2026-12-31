// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that could be added to run on, out of a public list: https://agentclientprotocol.com/get-started/registry. Whoever
// makes one of them puts it there, with what starts it. One that's added becomes an extension that's nothing but that (see
// acp.ts): so it's turned off, changed and removed like any other, and an assistant can still write one for what isn't listed.
//
// When it's on this computer already, that one is used. Otherwise it's downloaded, and only if the list says what its file has to
// look like (sha256): that's checked before anything in there is run. For the others there's a link.

import * as cp from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import type { Listed, Permissions, Started } from "../shared/types.ts";
import { readJson, writeJson } from "./files.ts";
import { inWindows, locate, short, str, WINDOWS } from "./running.ts";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

const AT = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";
/** How long the list is good for, and how long it's waited for. */
const FRESH = 60 * 60_000, SOON = 12_000;
/** The biggest file that's downloaded. */
const MOST = 1024 ** 3;

/** What the list doesn't say: how each of them is made to ask as much as the user wants. Only what its makers have written down, or
 *  what's in its code. One that isn't here asks the way it's set up there. own: what it's called
 *  on a computer that has it, when that isn't in the list. */
interface Known { own?: string; plan?: string; reads?: string[]; config?: string; env?: Record<string, string>; levels: Partial<Record<Permissions, { set?: Record<string, string>; env?: Record<string, string> }>> }
const mode = (is: string): { set: Record<string, string> } => ({ set: { mode: is } });
const KNOWN: Record<string, Known> = {
    // (it has a judge too, that not everybody has yet: whoever doesn't couldn't start it at "Auto")
    "mistral-vibe": { own: "vibe-acp", plan: "Your Mistral plan", reads: ["AGENTS.md"], config: "VIBE_HOME", levels: { ask: mode("ask"), edits: mode("accept-edits"), never: mode("auto-approve") } },
    gemini: { own: "gemini", plan: "Your Gemini key or plan", reads: ["GEMINI.md"], levels: { ask: mode("default"), edits: mode("autoEdit"), never: mode("yolo") } },
    "qwen-code": { own: "qwen", plan: "What you've set up in Qwen Code", reads: ["QWEN.md", "AGENTS.md"], levels: { ask: mode("default"), edits: mode("auto-edit"), auto: mode("auto"), never: mode("yolo") } },
    // (its "auto" asks about less than its "yolo", and nothing in it judges what's risky)
    "kimi-code": { own: "kimi", plan: "Your Kimi plan", reads: ["AGENTS.md"], levels: { ask: mode("default"), never: mode("auto") } },
    goose: { own: "goose", plan: "What you've set up in Goose", levels: { ask: { env: { GOOSE_MODE: "approve" } }, auto: { env: { GOOSE_MODE: "smart_approve" } }, never: { env: { GOOSE_MODE: "auto" } } } },
};
/** Those that Agorable has a way of its own for, and what they're called here. Of these, it only takes their pictures. */
const OURS: Record<string, string> = { "claude-acp": "claude", "codex-acp": "codex", "antigravity-acp": "antigravity", "github-copilot-cli": "copilot", "grok-build": "grok" };

/** What one of them takes to be here. */
interface Way { how: Listed["how"]; from: string; command: string[]; env: Record<string, string>; file?: { at: string; sha256: string; cmd: string } }
interface Entry { id: string; name: string; what: string; by: string; license: string; site: string; icon: string; distribution: Json }

const HERE = `${{ win32: "windows", darwin: "darwin" }[process.platform as string] ?? "linux"}-${os.arch() === "arm64" ? "aarch64" : "x86_64"}`;
/** Where one that was downloaded is, in the folder of its extension. (Nobody looks for changes in there: see extensions.ts) */
const INSIDE = ".program";
/** What gets one of them each time that it starts. */
const GETS = { npx: { args: ["-y"], needs: { name: "Node.js", site: "https://nodejs.org" } }, uvx: { args: [], needs: { name: "uv", site: "https://docs.astral.sh/uv/" } } };

/** Nobody on the way can change what comes from there. */
const SAFE = /^(https:\/\/|http:\/\/127\.0\.0\.1:)[^\s"'<>]+$/;

/** What's in the list, as far as it can be used. */
export function entries(x: unknown): Entry[] {
    const all = obj(x).agents, web = (v: unknown): string => (SAFE.test(str(v)) ? str(v) : "");
    return (Array.isArray(all) ? all.map(obj) : []).flatMap((a): Entry[] => {
        const id = str(a.id), name = str(a.name).trim();
        // (what an extension can be called: see extensions.ts)
        if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || id.length > 40 || !/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name) || Object.hasOwn(OURS, id)) return [];
        return [{ id, name, what: short(str(a.description), 200), by: short(texts(a.authors).map((x) => x.replace(/\s*<[^>]*>/, "")).join(", "), 60), license: short(str(a.license), 40), site: web(a.website) || web(a.repository) || "https://agentclientprotocol.com/get-started/agents", icon: web(a.icon), distribution: obj(a.distribution) }];
    }).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}
/** Where the pictures are, by what each of them is called here. */
const pictures = (x: unknown): [string, string][] => { const all = obj(x).agents; return (Array.isArray(all) ? all.map(obj) : []).flatMap((a): [string, string][] => { const id = str(a.id), at = str(a.icon); return SAFE.test(at) ? [[Object.hasOwn(OURS, id) ? OURS[id]! : id, at]] : []; }); };
/** How it would get here. on: which kind of computer this is. finds: where a program with that name is on it. */
export function wayTo({ id, distribution }: Pick<Entry, "id" | "distribution">, on = HERE, finds = (name: string): string | null => locate(name, "")): Way {
    const file = obj(obj(distribution.binary)[on]), cmd = str(file.cmd).replaceAll("\\", "/").replace(/^\.\//, ""), base = path.posix.basename(cmd).replace(/\.(exe|cmd)$/i, ""), own = KNOWN[id]?.own ?? base;
    const by = (["npx", "uvx"] as const).find((k) => str(obj(distribution[k]).package)), its = by ? obj(distribution[by]) : file, args = texts(its.args), env = Object.fromEntries(Object.entries(obj(its.env)).filter((e): e is [string, string] => typeof e[1] === "string" && /^\w+$/.test(e[0])));
    const there = own && finds(own), at = str(file.archive), sha256 = str(file.sha256).toLowerCase();
    if (there) return { how: "here", from: there, command: [own, ...args], env };
    if (by) return { how: finds(by) ? "gets" : "needs", from: str(its.package), command: [by, ...GETS[by].args, str(its.package), ...args], env };
    // (nothing that's outside of what was downloaded)
    if (SAFE.test(at) && /^[0-9a-f]{64}$/.test(sha256) && cmd && !cmd.split("/").includes("..") && !path.posix.isAbsolute(cmd) && !cmd.includes(":")) return { how: "download", from: new URL(at).host, command: [`./${INSIDE}/${cmd}`, ...args], env, file: { at, sha256, cmd } };
    return { how: "site", from: "", command: own ? [own, ...args] : [], env };
}
export const levelsOf = (id: string): Started["levels"] => Object.fromEntries(Object.entries(KNOWN[id]?.levels ?? {}).map(([p, l]) => [p, { args: [], env: l.env ?? {}, set: l.set ?? {} }]));

/** What the user sees of a download. */
type Tells = (share: number | null) => void;
async function download(at: string, to: string, sha256: string, tells: Tells, signal: AbortSignal): Promise<void> {
    const r = await fetch(at, { signal });
    if (!r.ok || !r.body) throw new Error(`${new URL(at).host} says ${r.status}.`);
    const all = Number(r.headers.get("content-length")) || 0, hash = createHash("sha256");
    let come = 0, told = 0;
    await pipeline(Readable.fromWeb(r.body as Parameters<typeof Readable.fromWeb>[0]), async function* (from) {
        for await (const part of from as AsyncIterable<Buffer>) {
            if ((come += part.length) > MOST) throw new Error("It's too big.");
            hash.update(part);
            // (that it's all there is said once it's the right file)
            if (come !== all && Date.now() - told > 200) { told = Date.now(); tells(all ? Math.min(1, come / all) : null); }
            yield part;
        }
    }, fs.createWriteStream(to), { signal });
    if (hash.digest("hex") !== sha256) throw new Error("That isn't the file that the list says it is, so nothing of it was used.");
}
/** (Windows and macOS have one that also opens .zip) */
function unpack(file: string, to: string): Promise<void> {
    const zip = /\.zip$/i.test(file) && !WINDOWS && process.platform !== "darwin", run = zip ? ["unzip", "-q", file, "-d", to] : [WINDOWS ? inWindows("tar.exe") : "tar", "-xf", file, "-C", to];
    return new Promise((done, fail) => { cp.execFile(run[0]!, run.slice(1), { windowsHide: true, maxBuffer: 1024 ** 2 }, (err, _, said) => (err ? fail(new Error(`It can't be unpacked: ${short(said.trim() || err.message, 200)}`)) : done())); });
}
/** Whether that's in there, wherever its links lead. */
const within = (file: string, dir: string): boolean => { const rest = path.relative(fs.realpathSync(dir), fs.realpathSync(file)); return !!rest && !rest.startsWith("..") && !path.isAbsolute(rest); };

/** What it takes of the rest: which extensions there are, and to have one more. */
interface Around { file: string; has(id: string): boolean; work(id: string): string; add(id: string, dir: string): Promise<void>; tells(id: string, share: number | null): void; /** There are other pictures than before. */ drawn(): void }

export class List {
    private o: Around;
    private all: Entry[] = [];
    private at = 0;
    private icons: Map<string, string>;
    private asking: Promise<void> | null = null;
    private coming = new Map<string, AbortController>();
    constructor(o: Around) { this.o = o; this.icons = new Map(Object.entries(this.kept()?.icons ?? {})); }
    private kept(): { list: unknown; icons: Record<string, string> } | null { return readJson(this.o.file); }
    /** Of those programs, as far as that's known. */
    marks(of: string[]): Record<string, string> { return Object.fromEntries(of.flatMap((id) => { const is = this.icons.get(id); return is ? [[id, is]] : []; })); }

    private async load(): Promise<void> {
        const kept = this.all.length ? null : this.kept();
        if (kept) this.all = entries(kept.list);
        try {
            const r = await fetch(process.env.AGORABLE_LIST_AT ?? AT, { signal: AbortSignal.timeout(SOON) });
            if (!r.ok) throw new Error(String(r.status));
            const list: unknown = await r.json(), all = entries(list);
            if (!all.length) throw new Error("nothing in it");
            this.all = all;
            this.at = Date.now();
            // (they're drawn in one colour, and shown in the text's. One that doesn't come isn't worth waiting for)
            const had = this.icons.size;
            await Promise.all(pictures(list).map(async ([id, icon]) => {
                if (this.icons.has(id)) return;
                try { const i = await fetch(icon, { signal: AbortSignal.timeout(SOON / 2) }), svg = i.ok ? await i.text() : ""; if (/<svg[\s>]/.test(svg) && svg.length < 40_000) this.icons.set(id, `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`); } catch { /* then it has none */ }
            }));
            writeJson(this.o.file, { list, icons: Object.fromEntries(this.icons) });
            if (this.icons.size !== had) this.o.drawn();
        } catch { if (!this.all.length) throw new Error("The list can't be loaded. Is this computer online?"); }
    }
    private async known(): Promise<Entry[]> {
        if (!this.all.length || Date.now() - this.at > FRESH) await (this.asking ??= this.load().finally(() => { this.asking = null; }));
        return this.all;
    }
    async list(): Promise<Listed[]> {
        return (await this.known()).map((e): Listed => {
            const { how, from, command, env } = wayTo(e), by = command[0] === "uvx" ? "uvx" : "npx";
            return { id: e.id, name: e.name, what: e.what, by: e.by, license: e.license, site: e.site, icon: this.icons.get(e.id) ?? "", how, from, needs: how === "needs" ? GETS[by].needs : null, runs: { command: command.map((c, i) => (i || !c.startsWith("./") ? c : path.basename(c))), env, levels: levelsOf(e.id) }, added: this.o.has(e.id) };
        });
    }
    /** Has it here, as one more to run on. shown: what the user has seen that it would run. The list may have changed since. */
    async add(id: string, shown: Listed["runs"]): Promise<void> {
        const e = (await this.known()).find((x) => x.id === id), is = (await this.list()).find((x) => x.id === id);
        if (!e || !is) throw new Error("That one isn't in the list any more.");
        if (this.o.has(id)) throw new Error(`${e.name} is there already.`);
        if (JSON.stringify(is.runs) !== JSON.stringify(shown)) throw new Error(`${e.name} runs something else now than what you were shown. Have another look at it.`);
        if (is.how === "site" || is.how === "needs") throw new Error(`${is.needs?.name ?? e.name} isn't on this computer.`);
        if (this.coming.has(id)) return;
        const { command, env, file } = wayTo(e), dir = this.o.work(id), one = new AbortController();
        this.coming.set(id, one);
        try {
            fs.rmSync(dir, { recursive: true, force: true });
            const program = path.join(dir, INSIDE);
            fs.mkdirSync(file ? program : dir, { recursive: true });
            if (file) {
                const last = decodeURIComponent(path.posix.basename(new URL(file.at).pathname)), packed = /\.(zip|tar|tgz|tbz2|tar\.\w+)$/i.test(last), got = packed ? `${dir}.${/\.zip$/i.test(last) ? "zip" : "tar"}` : path.join(program, file.cmd), its = path.join(program, file.cmd);
                this.o.tells(id, 0);
                try {
                    fs.mkdirSync(path.dirname(got), { recursive: true });
                    await download(file.at, got, file.sha256, (share) => this.o.tells(id, share), one.signal);
                    this.o.tells(id, 1);
                    if (packed) await unpack(got, program);
                } finally { if (packed) fs.rmSync(got, { force: true }); }
                if (!fs.existsSync(its) || !within(its, program)) throw new Error(`There's no ${path.basename(file.cmd)} in what was downloaded.`);
                if (!WINDOWS) fs.chmodSync(its, 0o755);
            }
            one.signal.throwIfAborted();
            const { plan, reads, config, env: more } = KNOWN[id] ?? { levels: {} };
            writeJson(path.join(dir, "extension.json"), { name: e.name, icon: "prompt", what: e.what, runsOn: { command, site: e.site, ...(plan ? { plan } : {}), ...(reads ? { reads } : {}), ...(config ? { config } : {}), env: { ...env, ...more }, levels: levelsOf(id) } });
            await this.o.add(id, dir);
        } catch (err) { throw one.signal.aborted ? new Error("It was stopped.") : err; } finally { this.coming.delete(id); fs.rmSync(dir, { recursive: true, force: true }); }
    }
    /** It isn't wanted after all, while it's still coming. */
    stop(id: string): void { this.coming.get(id)?.abort(); }
    close(): void { for (const one of this.coming.values()) one.abort(); }
}
