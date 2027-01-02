// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user has in their programs for themselves. None of that counts here, as each program has a folder of Agorable's for its
// settings (see configs.ts). But they may want some of it here too: so it's looked at, and nothing in there is ever changed.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { isAddress, isKey, settled } from "../shared/mcp.ts";
import { asSaid, entriesIn, settingsOf } from "../shared/pasted.ts";
import type { McpFound, McpServer, Settings } from "../shared/types.ts";
import type { Harness } from "./harness.ts";
import { obj, str } from "./running.ts";

type Its = Pick<Harness, "info" | "inside">;
type Json = Record<string, unknown>;

/** Each folder where the user has that program set up, of those that anybody knows of: where their environment says, where it usually is,
 *  and wherever else they've said. */
export function places({ info: { id, config }, inside }: Its, looksIn: Settings["looksIn"]): string[] {
    const all = [config && process.env[config], inside?.usual && path.join(os.homedir(), inside.usual), ...(looksIn[id] ?? [])].flatMap((d) => (d ? [path.resolve(d)] : []));
    return [...new Set(all)].filter((d) => fs.existsSync(d));
}

// ---------- servers with tools ----------

/** The files that may have some. (One that's next to such a folder is only meant for the one that's called like that) */
const filesOf = (dir: string, { usual, servers = [] }: NonNullable<Harness["inside"]>): string[] => servers.filter((f) => !f.startsWith("../") || path.basename(dir) === usual).map((f) => path.join(dir, f));
/** Whose folder that is, going by what's in there. Several of them call their file the same: then it's by what the folder is called. */
export function whose(dir: string, all: Its[]): string | null {
    const those = all.filter(({ inside }) => inside && filesOf(dir, inside).some((f) => fs.existsSync(f)));
    return (those.find(({ info: { id }, inside }) => dir.toLowerCase().includes(id) || path.basename(dir) === inside!.usual) ?? those[0])?.info.id ?? null;
}

/** What it takes from around it, put in: in a copy of it that's somewhere else, none of that would be there. */
function filled(v: Json, env: NodeJS.ProcessEnv): Json {
    const put = (x: unknown): unknown => (typeof x === "string" ? x.replace(/\$\{(?:env:)?(\w+)(?::-([^}]*))?\}/g, (as, k: string, or?: string) => env[k] ?? or ?? as) : Array.isArray(x) ? x.map(put) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, put(y)])) : x);
    const o = put(v) as Json, token = str(o.bearer_token_env_var), cwd = str(o.cwd), named = Object.entries(obj(o.env_http_headers)).map(([h, k]) => [h, str(k)] as const), wants = (Array.isArray(o.env_vars) ? o.env_vars : []).map((x) => (typeof x === "string" ? x : str(obj(x).name)));
    // (a file that's named from there)
    const at = (a: unknown): unknown => (cwd && typeof a === "string" && /[\\/.]/.test(a) && !/^-|:\/\//.test(a) && !path.isAbsolute(a) && fs.existsSync(path.join(cwd, a)) ? path.join(cwd, a) : a);
    return {
        ...o, command: at(o.command), ...(Array.isArray(o.args) ? { args: o.args.map(at) } : {}),
        headers: { ...obj(o.headers), ...(env[token] ? { Authorization: `Bearer ${env[token]}` } : {}), ...Object.fromEntries(named.flatMap(([h, k]) => (env[k] ? [[h, env[k]]] : []))) }, ...(env[token] ? { bearer_token_env_var: "" } : {}), env_http_headers: Object.fromEntries(named.filter(([, k]) => !env[k])),
        env: { ...Object.fromEntries(wants.flatMap((k) => (env[k] ? [[k, env[k]]] : []))), ...obj(o.env) }, env_vars: wants.filter((k) => !env[k]),
    };
}

/** As the library has it: what only the user may see is apart from the rest. */
export type Copy = Pick<McpServer, "name" | "at" | "runs" | "with"> & { keys: Record<string, string> };
/** Which one it is. (An address from before 2025 and the one that came after it are the same one) */
const which = ({ at, runs }: Pick<McpServer, "at" | "runs">): string => (at ? at.replace(/\/sse\/?(?=$|\?)/, "/mcp").replace(/\/$/, "") : runs);
/** One of them. Null: it's turned off there, or there's nothing to go by. */
function copied(name: string, v: Json, env: NodeJS.ProcessEnv): Copy | null {
    if (String(v.enabled) === "false" || String(v.disabled) === "true") return null;
    try {
        const s = asSaid(filled(v, env), name), keys = Object.fromEntries(Object.entries(s?.with ?? {}).filter(([k, x]) => x && isKey(k, x)));
        return s && (!s.at || isAddress(s.at)) ? { name: s.name, ...settled({ at: s.at, runs: s.runs, with: Object.fromEntries(Object.entries(s.with).map(([k, x]) => [k, isKey(k, x) ? null : x])) }), keys } : null;
    } catch { return null; }
}
/** (nobody has one that's larger than that) */
const MOST = 32 * 1024 * 1024;
/** All that are in a file, and for which folder. Null: for all. */
function within(file: string): [string, Json, string | null][] {
    try {
        const v = fs.statSync(file).size <= MOST ? settingsOf(fs.readFileSync(file, "utf8")) : null;
        return v ? [...entriesIn(v).map(([k, x]): [string, Json, null] => [k, x, null]), ...Object.entries(obj(v.projects)).flatMap(([dir, x]) => { const its = entriesIn(obj(x)); return its.length && fs.existsSync(dir) ? its.map(([k, y]): [string, Json, string] => [k, y, path.resolve(dir)]) : []; })] : [];
    } catch { return []; }
}
/** Those that the user has, each of them once, and what it takes to have it here as well. has: what's here already. */
export function serversIn(all: Its[], looksIn: Settings["looksIn"], has: McpServer[], env: NodeJS.ProcessEnv = process.env): { is: McpFound; copy: Copy }[] {
    const found = new Map<string, { is: McpFound; copy: Copy }>(), here = new Set(has.map(which));
    for (const x of all) for (const dir of x.inside?.servers ? places(x, looksIn) : []) for (const file of filesOf(dir, x.inside!)) for (const [name, v, folder] of within(file)) {
        const copy = copied(name, v, env);
        if (!copy || here.has(which(copy))) continue;
        const id = createHash("sha256").update(which(copy)).digest("hex").slice(0, 12), was = found.get(id)?.is;
        if (!was) found.set(id, { is: { id, name: copy.name, at: copy.at, runs: copy.runs, from: [x.info.id], folders: folder ? [folder] : [] }, copy });
        else {
            if (!was.from.includes(x.info.id)) was.from.push(x.info.id);
            // (one that's for everything isn't only for a folder any more)
            if (!folder) was.folders = []; else if (was.folders.length && !was.folders.includes(folder)) was.folders.push(folder);
        }
    }
    return [...found.values()].sort((a, b) => Number(!!a.is.folders.length) - Number(!!b.is.folders.length));
}

// ---------- what tells them what to do in a folder ----------

/** Claude Code only reads an AGENTS.md when none of these is there, or in a folder above. */
export const INSTEAD = ["CLAUDE.md", ".claude/CLAUDE.md", "CLAUDE.local.md"];
/** The home of whoever runs this, also where the environment says another one. */
const its = (): string => { try { return os.userInfo().homedir; } catch { return ""; } };
/** "@~/rules.md" in there is a file that comes with it. In a CLAUDE.md, Claude Code asks about one that's outside of the folder, and in an AGENTS.md
 *  it leaves that out without a word. */
const OUTSIDE = /(^|\s)@(~|\/|\.\.\/|[A-Za-z]:[\\/])/m;
/** Whether its CLAUDE.md could just as well be called AGENTS.md: more programs read that one, and Claude Code would still find it. */
export function renames(folder: string): boolean {
    const at = path.resolve(folder), homes = [os.homedir(), its()];
    try { if (!fs.lstatSync(path.join(at, "CLAUDE.md")).isFile() || fs.existsSync(path.join(at, "AGENTS.md")) || OUTSIDE.test(fs.readFileSync(path.join(at, "CLAUDE.md"), "utf8"))) return false; } catch { return false; }
    // (the one in the home is for everything, and doesn't count as one of a folder)
    for (let dir = at; ; dir = path.dirname(dir)) {
        if (INSTEAD.some((f) => !(dir === at && f === "CLAUDE.md") && !(homes.includes(dir) && f.startsWith(".claude/")) && fs.existsSync(path.join(dir, f)))) return false;
        if (path.dirname(dir) === dir) return true;
    }
}
