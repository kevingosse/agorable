// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the user has in their programs for themselves. None of that counts here, as each program has a folder of Agorable's for its
// settings (see configs.ts). But they may want some of it here too: so it's looked at, and nothing in there is ever changed.

import { createHash } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BY, gaps, isAddress, isKey, settled } from "../shared/mcp.ts";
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

/** What it takes from around it, put in: in a copy of it that's somewhere else, none of that would be there. secret: what's called like a key there.
 *  In an address and in a command, which anybody may read, only its place is there, by that name. */
function filled(v: Json, around: NodeJS.ProcessEnv): { is: Json; secret: Record<string, string> } {
    const secret: Record<string, string> = {}, env = Object.fromEntries(Object.entries(around).filter((x): x is [string, string] => !!x[1]));
    // (what goes along with it may be called like that too, and that's for itself)
    const own = [v.env, v.environment, v.headers, v.http_headers].flatMap((o) => Object.keys(obj(o))), called = (k: string): string => (own.includes(k) ? `${k}-2` : k);
    const take = (k: string, is: string): string => { if (isKey(k, is)) secret[called(k)] = is; return is; };
    const put = (x: unknown, deep = false): unknown => (typeof x === "string" ? x.replace(/\$\{(?:env:)?(\w+)(?::-([^}]*))?\}/g, (as, k: string, or?: string) => { const is = env[k] ? take(k, env[k]) : or; return is === undefined ? as : secret[called(k)] && !deep ? `\${${called(k)}}` : is; })
        : Array.isArray(x) ? x.map((y) => put(y, deep)) : x && typeof x === "object" ? Object.fromEntries(Object.entries(x).map(([k, y]) => [k, put(y, true)])) : x);
    const o = Object.fromEntries(Object.entries(v).map(([k, x]) => [k, put(x)])) as Json, token = str(o.bearer_token_env_var), cwd = str(o.cwd), named = Object.entries(obj(o.env_http_headers)).map(([h, k]) => [h, str(k)] as const), wants = (Array.isArray(o.env_vars) ? o.env_vars : []).map((x) => (typeof x === "string" ? x : str(obj(x).name)));
    // (a file that's named from there)
    const at = (a: unknown): unknown => (cwd && typeof a === "string" && /[\\/.]/.test(a) && !/^-|:\/\//.test(a) && !path.isAbsolute(a) && fs.existsSync(path.join(cwd, a)) ? path.join(cwd, a) : a);
    const is = {
        ...o, command: at(o.command), ...(Array.isArray(o.args) ? { args: o.args.map(at) } : {}),
        headers: { ...obj(o.headers), ...(env[token] ? { Authorization: `Bearer ${env[token]}` } : {}), ...Object.fromEntries(named.flatMap(([h, k]) => (env[k] ? [[h, take(k, env[k])]] : []))) }, ...(env[token] ? { bearer_token_env_var: "" } : {}), env_http_headers: Object.fromEntries(named.filter(([, k]) => !env[k])),
        env: { ...Object.fromEntries(wants.flatMap((k) => (env[k] ? [[k, env[k]]] : []))), ...obj(o.env) }, env_vars: wants.filter((k) => !env[k]),
    };
    return { is, secret };
}

/** As the library has it: what only the user may see is apart from the rest. */
export type Copy = Pick<McpServer, "name" | "at" | "runs" | "with"> & { keys: Record<string, string> };
/** Which one it is. (An address from before 2025 and the one that came after it are the same one) */
const which = ({ at, runs }: Pick<McpServer, "at" | "runs">): string => (at ? at.replace(/\/sse\/?(?=$|\?)/, "/mcp").replace(/\/$/, "") : runs);
/** A part of an app, as the system keeps those. */
const INSIDE = /[\\/]WindowsApps[\\/]|\.app[\\/]Contents[\\/]/i;
/** One of them. id: the program that has it. Null: it's turned off there, or there's nothing to go by. */
function copied(id: string, name: string, v: Json, env: NodeJS.ProcessEnv): Copy | null {
    if (String(v.enabled) === "false" || String(v.disabled) === "true") return null;
    // (its own app has put that there, and it isn't any good anywhere else)
    if (INSIDE.test(str(v.command)) && str(v.command).toLowerCase().includes(id)) return null;
    try {
        const { is, secret } = filled(v, env), s = asSaid(is, name);
        if (!s || s.at && !isAddress(s.at)) return null;
        const open = gaps(s), all = Object.entries(s.with).map(([k, x]): [string, string] => [k, x || open.includes(k) && secret[k] || ""]), isSecret = (k: string, x: string): boolean => isKey(k, x) || Object.values(secret).some((y) => x.includes(y));
        return { name: s.name, ...settled({ at: s.at, runs: s.runs, with: Object.fromEntries(all.map(([k, x]) => [k, isSecret(k, x) ? null : x])) }), keys: Object.fromEntries(all.filter(([k, x]) => x && isSecret(k, x))) };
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
/** What goes along with one of them, as far as it's known. */
type With = McpServer["with"];
const goes = ({ with: more, keys }: Copy): With => ({ ...more, ...keys });
const value = (v: string): string => v.trim().replace(BY, "");
/** Two that look the same, and have another key or another database under the same name, aren't the same one. */
const clash = (a: With, b: With): boolean => Object.entries(a).some(([k, v]) => v && b[k] && value(v) !== value(b[k]!));
/** Those that the user has, each of them once, and what it takes to have it here as well. has: what's here already. */
export function serversIn(all: Its[], looksIn: Settings["looksIn"], has: Pick<McpServer, "at" | "runs" | "with">[], env: NodeJS.ProcessEnv = process.env): { is: McpFound; copy: Copy }[] {
    const found: { is: McpFound; copy: Copy }[] = [];
    for (const x of all) for (const dir of x.inside?.servers ? places(x, looksIn) : []) for (const file of filesOf(dir, x.inside!)) for (const [name, v, folder] of within(file)) {
        const copy = copied(x.info.id, name, v, env);
        if (!copy) continue;
        const at = which(copy), its = goes(copy), names = Object.keys(its).sort(), same = found.filter((f) => which(f.copy) === at);
        // (one that's only for a folder may have something there that the others don't)
        const was = same.find((f) => !clash(goes(f.copy), its) && (f.is.with.join("\n") === names.join("\n") || !folder && !f.is.folders.length));
        if (!was) {
            // (the first of them goes by that alone, as it does when there's no other. What goes along with them may change, and is nobody's business)
            const id = createHash("sha256").update(same.length ? JSON.stringify([at, file, folder, name]) : at).digest("hex").slice(0, 12);
            found.push({ is: { id, name: copy.name, at: copy.at, runs: copy.runs, with: names, from: [x.info.id], folders: folder ? [folder] : [] }, copy });
            continue;
        }
        // (what the one doesn't know, the other one may)
        const { is, copy: to } = was;
        to.with = Object.fromEntries([...new Set([...Object.keys(to.with), ...Object.keys(copy.with)])].map((k) => [k, to.with[k] === null || copy.with[k] === null ? null : to.with[k] || copy.with[k] || ""]));
        to.keys = { ...copy.keys, ...to.keys };
        is.with = Object.keys(goes(to)).sort();
        if (!is.from.includes(x.info.id)) is.from.push(x.info.id);
        // (one that's for everything isn't only for a folder any more)
        if (!folder) is.folders = []; else if (is.folders.length && !is.folders.includes(folder)) is.folders.push(folder);
    }
    return found.filter(({ copy }) => !has.some((h) => which(h) === which(copy) && !clash(h.with, goes(copy)))).sort((a, b) => Number(!!a.is.folders.length) - Number(!!b.is.folders.length));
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
