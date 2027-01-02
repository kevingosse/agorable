// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The programs that could be added to run on, out of a public list: https://agentclientprotocol.com/get-started/registry. Whoever
// makes one of them puts it there, with what starts it. One that's added becomes an extension that's nothing but that (see
// acp.ts): so it's turned off, changed and removed like any other, and an assistant can still write one for what isn't listed.
//
// When it's on this computer already, that one is used. Otherwise it's downloaded, and only if the list says what its file has to
// look like (sha256): that's checked before anything in there is run. For the others there's a link.
//
// Later on, the list may have another version of one that was added. The user is told, and sees what that one runs before it takes the
// place of the one that they have. If it doesn't work, nothing changes. Whoever is awake goes on with the one before.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Listed, Permissions, Started } from "../shared/types.ts";
import { asked, download, drop, packedIn, SAFE, unpack, within } from "./downloads.ts";
import { readJson, writeJson } from "./files.ts";
import type { Inside } from "./harness.ts";
import type { Found } from "./installed.ts";
import { locate, short, str, WINDOWS } from "./running.ts";

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), texts = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

const AT = "https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json";
/** How long the list is good for, and how long it's waited for. */
const FRESH = 60 * 60_000, SOON = 12_000;

/** What the list doesn't say: how each of them is made to ask as much as the user wants, and where it has its settings. Only what its makers
 *  have written down, or what's in its code. One that isn't here asks the way it's set up there, with the user's own settings. own: what
 *  it's called on a computer that has it, when that isn't in the list. */
interface Known { own?: string; plan?: string; reads?: string[]; config?: string; inside?: Inside; env?: Record<string, string>; levels: Partial<Record<Permissions, { set?: Record<string, string>; env?: Record<string, string> }>> }
const mode = (is: string): { set: Record<string, string> } => ({ set: { mode: is } });
const KNOWN: Record<string, Known> = {
    // (it has a judge too, that not everybody has yet: whoever doesn't couldn't start it at "Auto")
    "mistral-vibe": { own: "vibe-acp", plan: "Your Mistral plan", reads: ["AGENTS.md"], config: "VIBE_HOME", inside: { secret: [".env"], rules: ["config.toml"], usual: ".vibe", servers: ["config.toml"] }, levels: { ask: mode("ask"), edits: mode("accept-edits"), never: mode("auto-approve") } },
    gemini: { own: "gemini", plan: "Your Gemini key or plan", reads: ["GEMINI.md"], config: "GEMINI_CLI_HOME", inside: { secret: [".gemini/oauth_creds.json", ".gemini/gemini-credentials.json", ".gemini/.env"], rules: [".gemini/settings.json", ".gemini/policies"], usual: ".", servers: [".gemini/settings.json"] }, levels: { ask: mode("default"), edits: mode("autoEdit"), never: mode("yolo") } },
    "qwen-code": { own: "qwen", plan: "What you've set up in Qwen Code", reads: ["QWEN.md", "AGENTS.md"], config: "QWEN_HOME", inside: { secret: ["oauth_creds.json", ".env", "settings.json"], rules: ["settings.json"], usual: ".qwen", servers: ["settings.json"] }, levels: { ask: mode("default"), edits: mode("auto-edit"), auto: mode("auto"), never: mode("yolo") } },
    // (its "auto" asks about less than its "yolo", and nothing in it judges what's risky)
    "kimi-code": { own: "kimi", plan: "Your Kimi plan", reads: ["AGENTS.md"], config: "KIMI_CODE_HOME", inside: { secret: ["credentials", "config.toml"], rules: ["config.toml", "mcp.json"], usual: ".kimi-code", servers: ["mcp.json"] }, levels: { ask: mode("default"), never: mode("auto") } },
    // (it could have a folder of its own too, but what runs its models is only set up in a terminal of the user's)
    goose: { own: "goose", plan: "What you've set up in Goose", levels: { ask: { env: { GOOSE_MODE: "approve" } }, auto: { env: { GOOSE_MODE: "smart_approve" } }, never: { env: { GOOSE_MODE: "auto" } } } },
};
/** Those that Agorable has a way of its own for, and what they're called here. Of these, it only takes their pictures. */
const OURS: Record<string, string> = { "claude-acp": "claude", "codex-acp": "codex", "antigravity-acp": "antigravity", "github-copilot-cli": "copilot", "grok-build": "grok" };

/** What one of them takes to be here. */
interface Way { how: Listed["how"]; from: string; command: string[]; env: Record<string, string>; file?: { at: string; sha256: string; cmd: string } }
interface Entry { id: string; name: string; version: string; what: string; by: string; license: string; site: string; icon: string; distribution: Json }

const HERE = `${{ win32: "windows", darwin: "darwin" }[process.platform as string] ?? "linux"}-${os.arch() === "arm64" ? "aarch64" : "x86_64"}`;
/** Where one that was downloaded is, in the folder of its extension: each version has a place of its own there, as the one before may still
 *  run. It's called after what its file has to look like, and until 0.5.1 it was only ".program". (Nobody looks for changes in there: see
 *  extensions.ts) */
const INSIDE = /^\.program(-[0-9a-f]{12})?$/, placeOf = (sha256: string): string => `.program-${sha256.slice(0, 12)}`;
/** What gets one of them each time that it starts. */
const GETS = { npx: { args: ["-y"], needs: { name: "Node.js", site: "https://nodejs.org" } }, uvx: { args: [], needs: { name: "uv", site: "https://docs.astral.sh/uv/" } } };
/** What says which version it is, in what starts one: where it is, or what's got each time. Null: it's the user's own, or whichever is the
 *  newest each time. */
export function versionIn([first = "", ...more]: string[]): string | null {
    const place = /^\.\/([^/]+)\//.exec(first)?.[1] ?? "", got = Object.hasOwn(GETS, first) ? more.find((a) => !a.startsWith("-")) ?? "" : "";
    return INSIDE.test(place) ? place : /.(@|==)\d[\w.+-]*$/.test(got) ? got : null;
}

/** What's in the list, as far as it can be used. */
export function entries(x: unknown): Entry[] {
    const all = obj(x).agents, web = (v: unknown): string => (SAFE.test(str(v)) ? str(v) : "");
    return (Array.isArray(all) ? all.map(obj) : []).flatMap((a): Entry[] => {
        const id = str(a.id), name = str(a.name).trim();
        // (what an extension can be called: see extensions.ts)
        if (!/^[a-z][a-z0-9]*(-[a-z0-9]+)*$/.test(id) || id.length > 40 || !/^[\p{L}\p{N}][\p{L}\p{N} ._'-]{0,39}$/u.test(name) || Object.hasOwn(OURS, id)) return [];
        return [{ id, name, version: short(str(a.version), 20), what: short(str(a.description), 200), by: short(texts(a.authors).map((x) => x.replace(/\s*<[^>]*>/, "")).join(", "), 60), license: short(str(a.license), 40), site: web(a.website) || web(a.repository) || "https://agentclientprotocol.com/get-started/agents", icon: web(a.icon), distribution: obj(a.distribution) }];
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
    if (SAFE.test(at) && /^[0-9a-f]{64}$/.test(sha256) && cmd && !cmd.split("/").includes("..") && !path.posix.isAbsolute(cmd) && !cmd.includes(":")) return { how: "download", from: new URL(at).host, command: [`./${placeOf(sha256)}/${cmd}`, ...args], env, file: { at, sha256, cmd } };
    return { how: "site", from: "", command: own ? [own, ...args] : [], env };
}
/** Where that one is told to have its settings, and what's in there. (Also for one that was added before that was known) */
export const configOf = (id: string): string | null => KNOWN[id]?.config ?? null;
export const insideOf = (id: string): Inside | undefined => KNOWN[id]?.inside;
/** All of those, whether they're here or not. */
export const LISTED = Object.entries(KNOWN).map(([id, { config = null, inside }]) => ({ info: { id, config }, inside }));
export const levelsOf = (id: string): Started["levels"] => Object.fromEntries(Object.entries(KNOWN[id]?.levels ?? {}).map(([p, l]) => [p, { args: [], env: l.env ?? {}, set: l.set ?? {} }]));

/** What it takes of the rest: which extensions there are, and to have one more. */
interface Around {
    file: string; has(id: string): boolean; work(id: string): string; add(id: string, dir: string): Promise<void>;
    /** The same, in the place of the one that's there. If it doesn't work, that one stays. */
    renew(id: string, dir: string, signal: AbortSignal): Promise<void>;
    /** Those that bring something to run on, whoever has made them, by their ids: what starts it, and the folder that it's in. */
    all(): Record<string, { command: string[]; dir: string }>;
    /** Whether somebody runs on another version of it than the one in there. */
    busy(id: string, now: string): boolean;
    tells(id: string, share: number | null): void; /** There are other pictures than before. */ drawn(): void;
}

export class List {
    private o: Around;
    private all: Entry[] = [];
    private at = 0;
    private icons: Map<string, string>;
    private asking: Promise<void> | null = null;
    private coming = new Map<string, { stop: AbortController; over: Promise<void> }>();
    constructor(o: Around) { this.o = o; this.icons = new Map(Object.entries(this.kept()?.icons ?? {})); }
    private kept(): { list: unknown; icons: Record<string, string> } | null { return readJson(this.o.file); }
    /** Of those programs, as far as that's known. */
    marks(of: string[]): Record<string, string> { return Object.fromEntries(of.flatMap((id) => { const is = this.icons.get(id); return is ? [[id, is]] : []; })); }

    private async load(): Promise<void> {
        const kept = this.all.length ? null : this.kept();
        if (kept) this.all = entries(kept.list);
        try {
            const list: unknown = await (await asked(process.env.AGORABLE_LIST_AT ?? AT, null, SOON)).json(), all = entries(list);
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
    /** One that Agorable has a way of its own for, and that's only to be had there. */
    async one(id: string): Promise<Found> {
        await this.known();
        const all = obj(this.kept()?.list).agents, x = (Array.isArray(all) ? all.map(obj) : []).find((a) => a.id === id), file = x && wayTo({ id, distribution: obj(x.distribution) }, HERE, () => null).file, version = str(x?.version);
        if (!file || !/^\d[\w.+-]*$/.test(version)) throw new Error("There's none for this kind of computer.");
        return { version, at: file.at, sum: { by: "sha256", as: "hex", is: file.sha256 }, file: file.cmd };
    }
    /** Which version of that one is there, when it's one that came from here. */
    private had(id: string): string | null { return versionIn(this.o.all()[id]?.command ?? []); }
    /** How it would get here. (Another version of one that came from here comes from there too, whatever the user has got meanwhile) */
    private way(e: Entry): Way { return this.had(e.id) === null ? wayTo(e) : wayTo(e, HERE, (name) => (Object.hasOwn(GETS, name) ? locate(name, "") : null)); }
    async list(): Promise<Listed[]> {
        return (await this.known()).map((e): Listed => {
            const { how, from, command, env } = this.way(e), had = this.had(e.id), is = versionIn(command), by = command[0] === "uvx" ? "uvx" : "npx";
            return { id: e.id, name: e.name, version: e.version, what: e.what, by: e.by, license: e.license, site: e.site, icon: this.icons.get(e.id) ?? "", how, from, needs: how === "needs" ? GETS[by].needs : null, runs: { command: command.map((c, i) => (i || !c.startsWith("./") ? c : path.basename(c))), env, levels: levelsOf(e.id) }, added: this.o.has(e.id), newer: had !== null && is !== null && had !== is };
        });
    }
    /** Has it here, as one more to run on, or the version that's in the list now. shown: what the user has seen that it would run. The list
     *  may have changed since. */
    async add(id: string, shown: Listed["runs"]): Promise<void> {
        const e = (await this.known()).find((x) => x.id === id), is = (await this.list()).find((x) => x.id === id);
        if (!e || !is) throw new Error("That one isn't in the list any more.");
        if (is.added && !is.newer) throw new Error(`${e.name} is there already.`);
        if (JSON.stringify(is.runs) !== JSON.stringify(shown)) throw new Error(`${e.name} runs something else now than what you were shown. Have another look at it.`);
        if (is.how === "site" || is.how === "needs") throw new Error(`${is.needs?.name ?? e.name} isn't on this computer.`);
        if (this.coming.has(id)) return;
        const stop = new AbortController(), over = this.brings(e, is, stop.signal).finally(() => { this.coming.delete(id); this.left ||= is.newer; void this.tidy(); });
        this.coming.set(id, { stop, over });
        await over;
    }
    private async brings(e: Entry, { newer }: Listed, signal: AbortSignal): Promise<void> {
        const { id } = e, { command, env, file } = this.way(e), dir = this.o.work(id);
        try {
            fs.rmSync(dir, { recursive: true, force: true });
            const program = path.join(dir, file ? placeOf(file.sha256) : "");
            fs.mkdirSync(program, { recursive: true });
            if (file) {
                const packed = packedIn(file.at), its = path.join(program, file.cmd), got = packed ? `${dir}.${packed}` : its;
                this.o.tells(id, 0);
                try {
                    fs.mkdirSync(path.dirname(got), { recursive: true });
                    await download(file.at, got, { by: "sha256", as: "hex", is: file.sha256 }, (share) => this.o.tells(id, share), signal);
                    this.o.tells(id, 1);
                    if (packed) await unpack(got, program);
                } finally { if (packed) fs.rmSync(got, { force: true }); }
                if (!fs.existsSync(its) || !within(its, program)) throw new Error(`There's no ${path.basename(file.cmd)} in what was downloaded.`);
                if (!WINDOWS) fs.chmodSync(its, 0o755);
            }
            signal.throwIfAborted();
            const { plan, reads, config, env: more } = KNOWN[id] ?? { levels: {} };
            writeJson(path.join(dir, "extension.json"), { name: e.name, icon: "prompt", what: e.what, runsOn: { command, site: e.site, ...(plan ? { plan } : {}), ...(reads ? { reads } : {}), ...(config ? { config } : {}), env: { ...env, ...more }, levels: levelsOf(id) } });
            await (newer ? this.o.renew(id, dir, signal) : this.o.add(id, dir));
        } catch (err) { throw signal.aborted ? new Error("It was stopped.") : err; } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    }
    /** There may be something to delete. */
    private left = true;
    private tidying = false;
    /** Deletes what another version has taken the place of, once nobody runs on it any more. */
    async tidy(): Promise<void> {
        if (!this.left || this.tidying) return;
        this.left = false;
        this.tidying = true;
        try {
            for (const [id, { dir }] of Object.entries(this.o.all())) {
                const is = (): string => versionIn(this.o.all()[id]?.command ?? []) ?? "";
                if (!INSIDE.test(is())) continue;
                // (one that's coming is in there a moment before it's the one that's used)
                for (const name of fs.readdirSync(dir)) if (INSIDE.test(name) && name !== is() && (this.coming.has(id) || this.o.busy(id, path.join(dir, is())) || !await drop(path.join(dir, name)))) this.left = true;
            }
        } catch (err) { console.error(err); } finally { this.tidying = false; }
    }
    /** It isn't wanted after all, while it's still coming. Over once nothing is left of that. */
    async stop(id: string): Promise<void> { const one = this.coming.get(id); one?.stop.abort(); await one?.over.catch(() => {}); }
    close(): void { for (const one of this.coming.values()) one.stop.abort(); }
}
