// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody has in their hands when they want to add a server with tools (MCP): its address, the command that starts it, a piece of the
// settings of some program, or a button that's made for an editor. Each website shows another one, and here they're all the same.

import { ADDRESS, apart, filled, isAddress, isKey, isOpen, isPath, joined, lacking, nameOf, split } from "./mcp.ts";
import type { Said } from "./mcp.ts";

type Json = Record<string, unknown>;
const isTable = (v: unknown): v is Json => !!v && typeof v === "object" && !Array.isArray(v), obj = (v: unknown): Json => (isTable(v) ? v : {});
const str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");
/** (nobody has more than that in their hands. In letters) */
const MUCH = 200_000, LONG = 8000;
const NEITHER = "That doesn't look like a server. Paste its address, the command that starts it, or the JSON that its website shows.";

// ---------- settings ----------

// A table has nothing in it but what was said, whatever that's called: "__proto__" is a name like any other.
const table = (): Json => Object.create(null) as Json;
const SIGNS: Record<string, string> = { b: "\b", f: "\f", n: "\n", r: "\r", t: "\t" };
/** (one that isn't known stays as it is. And a path on Windows is often written as if there were none) */
const unescaped = (s: string): string => (/^[a-z]:\\(?!\\)/i.test(s) ? s : s.replace(/\\(?:u([\da-fA-F]{4})|U([\da-fA-F]{8})|([\s\S]))/g, (as, four?: string, eight?: string, sign?: string) => {
    if (sign !== undefined) return /["'\\/`]/.test(sign) ? sign : SIGNS[sign] ?? as;
    const code = parseInt(four ?? eight!, 16);
    return code > 0x10FFFF ? as : String.fromCodePoint(code);
}));
const BLANK = /(?:[\s,]+|\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/)*/y, NAME = /[\w$-]+/y, DOT = /[ \t]*\.[ \t]*/y, IS = /\s*[:=]\s*/y, BARE = /[\w.+:@-]+/y, ENDS = /[ \t]*\]\]?/y;
const TEXT = /"""([\s\S]*?)"""|'''([\s\S]*?)'''|"([^"\\\n]*(?:\\[^\n][^"\\\n]*)*)"|'([^'\n]*)'/y, HEAD = /\[\[?[ \t]*(?=(?:[\w-]+|"[^"\n]*"|'[^'\n]*')(?:[ \t]*\.[ \t]*(?:[\w-]+|"[^"\n]*"|'[^'\n]*'))*[ \t]*\])/y;

/** All that's in there: JSON, as people write it (with comments in it, a comma too many, other quotes or none, and without what's around it), or
 *  what Codex has its settings in (TOML). Null: it's neither. */
function settings(text: string): unknown[] | null {
    const all = table(), more: unknown[] = [];
    let i = 0, at = all;
    const take = (r: RegExp): RegExpExecArray | null => { r.lastIndex = i; const m = r.exec(text); if (m) i = r.lastIndex; return m; };
    const fail = (): never => { throw new Error("That isn't it."); };
    const quoted = (): string | null => { const [is, long, plain, one, raw] = take(TEXT) ?? []; return is === undefined ? null : long !== undefined ? unescaped(long.replace(/^\n/, "").replace(/\\\n\s*/g, "")) : one !== undefined ? unescaped(one) : plain?.replace(/^\n/, "") ?? raw!; };
    const key = (): string[] => { const k: string[] = []; do k.push(quoted() ?? (take(NAME) ?? fail())[0]); while (take(DOT)); return k; };
    /** (of several with the same name, it's about the last one) */
    const into = (from: Json, k: string[]): Json => k.reduce((o, n) => { const is = Array.isArray(o[n]) ? (o[n] as unknown[]).at(-1) : o[n]; return isTable(is) ? is : (o[n] = table()) as Json; }, from);
    const put = (o: Json, deep: number): void => { const k = key(), last = k.pop()!; if (!take(IS)) fail(); into(o, k)[last] = value(deep); };
    const value = (deep: number): unknown => {
        take(BLANK);
        const q = quoted(), open = text[i];
        if (q !== null) return q;
        if (deep > 30) fail();
        if (open === "{") { const o = table(); for (i++; take(BLANK), text[i] !== "}";) put(o, deep + 1); i++; return o; }
        if (open === "[") { const list: unknown[] = []; for (i++; take(BLANK), text[i] !== "]";) list.push(value(deep + 1)); i++; return list; }
        // (a number stays as it's written)
        const is = (take(BARE) ?? fail())[0];
        return is === "null" ? undefined : is;
    };
    try {
        for (take(BLANK); i < text.length; take(BLANK)) {
            const head = take(HEAD)?.[0];
            if (head) {
                const k = key(), last = k.at(-1)!, o = into(all, k.slice(0, -1));
                take(ENDS);
                if (head.startsWith("[[")) o[last] = [...(Array.isArray(o[last]) ? o[last] as unknown[] : []), at = table()]; else at = into(o, [last]);
            } else if (/[[{]/.test(text[i]!)) more.push(value(0));
            // (where it begins wasn't copied)
            else if (/[\]}]/.test(text[i]!)) i++;
            else put(at, 0);
        }
        return [all, ...more];
    } catch { return null; }
}

/** What programs have them under. Where one of those is, nothing else around it is one. */
const PLACES = ["mcpServers", "mcp_servers", "context_servers", "servers", "mcp"];
/** Wherever they are in there. */
function inside(v: unknown, name = "", deep = 0): Said[] {
    if (deep > 10 || !v || typeof v !== "object") return [];
    if (Array.isArray(v)) return v.flatMap((x) => inside(x, "", deep + 1));
    const is = one(v as Json, name), all = is ? [is] : PLACES.flatMap((k) => inside((v as Json)[k], "", deep + 1));
    return all.length ? all : Object.entries(v).flatMap(([k, x]) => (PLACES.includes(k) || k === "inputs" ? [] : inside(x, k, deep + 1)));
}
/** One of those that all programs have in their settings, whatever they call what's in it. */
function one(v: Json, name: string): Said | null {
    // (an editor has all that starts it in there)
    const o: Json = isTable(v.command) ? { ...v, ...v.command, command: v.command.path } : v, or = (v: unknown): string => str(v).replace(/\$\{\w+:-([^}]*)\}/g, "$1");
    const at = [o.url, o.serverUrl, o.httpUrl, o.uri, o.endpoint].map((v) => or(v).trim()).find((v) => /^(https?:\/\/|\$?\{|<)/i.test(v)), called = name || str(o.name), all = (...those: unknown[]): Json => Object.fromEntries(those.flatMap((o) => Object.entries(obj(o)).map(([k, v]) => [k, or(v)])));
    if (at) return { name: called, at, runs: "", with: given({ ...all(o.headers, o.http_headers, obj(o.requestInit).headers), ...Object.fromEntries(Object.keys(obj(o.env_http_headers)).map((k) => [k, ""])), ...(str(o.bearer_token_env_var) ? { Authorization: "" } : {}) }) };
    const first = (Array.isArray(o.command) ? o.command : [o.command]).map(or).filter(Boolean), args = Array.isArray(o.args) ? o.args.map(or) : split(or(o.args));
    // (what it has to have in its environment, and only the user has)
    const wants = (Array.isArray(o.env_vars) ? o.env_vars : []).map((v) => str(isTable(v) ? v.name : v));
    // (some write all of it in there)
    return first.length ? command([...(first.length === 1 && /\s/.test(first[0]!) && !isPath(first[0]!) ? split(first[0]!) : first), ...args], all(Object.fromEntries(wants.map((k) => [k, ""])), o.env, o.environment), called) : null;
}
/** What goes with it, and nothing where the user has to put their own. */
const given = (all: Json): Record<string, string> => Object.fromEntries(Object.entries(all).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), isOpen(str(v), isKey(k)) ? "" : str(v)]));
const headers = (lines: string[]): Record<string, string> => given(Object.fromEntries(lines.flatMap((l) => { const [, k, v] = /^\s*([\w-]+)\s*[:=]\s*([\s\S]*)$/.exec(l) ?? []; return k ? [[k, v!.trim()]] : []; })));

// ---------- commands ----------

/** What's on its line before a command, and is there for that one alone. Each terminal has another way to say it. */
const AHEAD = new RegExp(String.raw`^\s*(?:set\s+(?:"(?<a>\w+)=(?<av>[^"\n]*)"|(?<b>[a-z_]\w*)=(?<bv>[^&|\n]*?))\s*(?:&&?|$)|\$env:(?<c>\w+)\s*=\s*(?<cv>"[^"\n]*"|'[^'\n]*'|[^\s;]*)\s*(?:;|&&|$)|(?:(?:export|env)\s+)?(?<d>[a-z_]\w*)=(?<dv>(?:"(?:[^"\\]|\\.)*"|'[^']*'|\$\((?:[^()\n]|\([^()\n]*\))*\)|[^\s;&"'$]|\$(?!\())*)(?:\s*(?:;|&&)\s*|\s+|$))`, "i");
function ahead(line: string): { env: Record<string, string>; rest: string } {
    const env: Record<string, string> = {};
    let rest = line;
    for (let m: RegExpExecArray | null; rest && (m = AHEAD.exec(rest)); rest = rest.slice(m[0].length)) {
        const g = m.groups!, k = (g.a ?? g.b ?? g.c ?? g.d)!, v = (g.av ?? g.bv ?? g.cv ?? g.dv)!;
        env[k] = g.a || g.b ? v.trim() : split(v).join(" ");
    }
    return { env, rest: rest.trim() };
}
/** Whether there's more in it than one thing to start, or something that only a terminal knows. */
const MORE = /[&|<>^;`]|\$\(|%\w+%|\$\w/, OWN = /^(cd|chdir|pushd|call|start|set|echo|type|if|for|dir|copy|del|rem|source|\.)$/i;
/** On Windows, a command is often there only to start another one. That's as good without it, when there's nothing else to do. */
export function unshelled(words: string[]): { env: Record<string, string>; words: string[] } | null {
    const shell = /(?:^|[\\/])(cmd|pwsh|powershell)(?:\.exe)?$/i.exec(words[0] ?? "")?.[1], i = words.findIndex((w) => /^(\/c|-c(ommand)?)$/i.test(w));
    if (!shell || i < 1 || i === words.length - 1) return null;
    const all = words.slice(i + 1), line = all.length === 1 && /\s/.test(all[0]!) && !isPath(all[0]!) ? ahead(all[0]!) : null;
    const its = line ? split(line.rest) : all;
    return !its[0] || OWN.test(its[0]) || (line ? MORE.test(line.rest) : all.some((w) => /^(&&?|\|\|?|[<>]+|;)$/.test(w))) ? null : { env: line?.env ?? {}, words: its };
}
/** What starts it. */
function command(words: string[], env: Json, name = ""): Said | null {
    let all = words, has = env;
    for (let is; ; ) {
        const [, k, v] = /^([a-z_]\w*)=([\s\S]*)$/i.exec(all[0] ?? "") ?? [];
        if (k) { has = { ...has, [k]: v }; all = all.slice(1); } else if (/(^|[\\/])env$/.test(all[0] ?? "") && /^[a-z_]\w*=/i.test(all[1] ?? "")) all = all.slice(1); else if ((is = unshelled(all))) { has = { ...has, ...is.env }; all = is.words; } else break;
    }
    if (!all[0]) return null;
    // (that one only stands between a program that can't go anywhere by itself and a server that's somewhere else)
    const far = all.findIndex((w) => /^mcp-remote(@[\w.-]+)?$/.test(w)), at = far < 0 ? undefined : all.slice(far).find((w) => ADDRESS.test(w)), its = given(has);
    // (what's in its environment is only there to be put in one of those)
    if (at) return { name, at, runs: "", with: headers(all.slice(far).flatMap((w, i, rest) => (/^(--header|-H)$/.test(w) ? [filled(rest[i + 1] ?? "", Object.fromEntries(Object.entries(its).filter(([, v]) => v)))] : []))) };
    // (a container only gets what's named there, and that has to come from somewhere)
    if (/(^|[\\/])(docker|podman|nerdctl)(\.exe)?$/i.test(all[0])) for (const [i, w] of all.entries()) if (/^(-e|--env)$/.test(all[i - 1] ?? "") && /^[a-z_]\w*$/i.test(w) && isKey(w)) its[w] ??= "";
    const runs = joined(all);
    if (runs.length > LONG) throw new Error("That command is too long.");
    return { name, at: "", runs, with: its };
}

/** What adds one to another program, or sets it up there: only what it's about counts here. Null: it isn't such a command. */
function adds(words: string[], env: Record<string, string>): Said[] | null {
    const json = words.indexOf("--add-mcp"), from = words.findIndex((w, i) => /^add(-json)?$/.test(w) && words[i - 1] === "mcp"), by = words.findIndex((w) => /^(add|install)-mcp(@[\w.-]+)?$/.test(w));
    if (json >= 0) return understood(words.slice(json + 1).join(" "));
    if (from < 0 && by < 0) { if (words.includes("--client") && words.some((w) => /^(install|add)$/.test(w))) throw new Error("That one sets it up in another program. Paste its address, the command that starts it, or the JSON that its website shows."); return null; }
    const rest = words.slice((from < 0 ? by : from) + 1), has: Json = { ...env }, heads: string[] = [];
    if (words[from] === "add-json") { const plain = rest.filter((w, i) => !w.startsWith("-") && !/^(-s|--scope)$/.test(rest[i - 1] ?? "")); return understood(plain.slice(1).join(" "), plain[0]); }
    let name = "", at = "", all: string[] = [];
    for (let i = 0; i < rest.length; i++) {
        const w = rest[i]!, [, option, inline] = /^(-\w|--[\w-]+)(?:=([\s\S]*))?$/.exec(w) ?? [], next = (): string => inline ?? rest[++i] ?? "";
        if (w === "--") { all = rest.slice(i + 1); break; }
        if (!option) { if (ADDRESS.test(w)) at ||= w; else if (from < 0) all = /\s/.test(w) ? split(w) : ["npx", "-y", w]; else if (!name) name = w; else { all = rest.slice(i); break; } continue; }
        if (/^(-e|--env)$/.test(option)) { do { const [, k, v] = /^([^=]+)=([\s\S]*)$/.exec(next()) ?? []; if (k) has[k] = v; } while (/^[A-Za-z_]\w*=/.test(rest[i + 1] ?? "")); }
        else if (/^(-H|--header)$/.test(option)) heads.push(next());
        else if (option === "--name") name = next();
        else if (option === "--url") at = next();
        else if (option === "--command") all = [next(), ...all];
        else if (option === "--args") all = [...all, ...split(next())];
        else if (option === "--bearer-token-env-var") { next(); heads.push("Authorization:"); }
        else if (/^(-[tsac]|--(transport|type|scope|client-id|client|agent|callback-port|timeout|description|include-tools|exclude-tools))$/.test(option)) next();
    }
    if (at) return [{ name, at, runs: "", with: headers(heads) }];
    const is = command(all, has, name);
    if (!is) throw new Error("That command doesn't say where the server is, or what starts it.");
    return [is];
}

/** One after the other, without what's around them on a page: where they're typed, and what's only said about them. */
const PROMPT = /^\s*(?:[$%>❯»]|PS [^>\n]*>|[a-z]:\\[^>\n]*>|[\w.-]+@[\w.-]+:[^$#\n]*[$#])\s+/i;
function typed(text: string): { env: Record<string, string>; words: string[] }[] {
    // (websites write one on several lines. And what writes a text makes other signs out of some of them)
    const t = text.replace(/[\\`^][ \t]*\n[ \t]*/g, " ").replace(/\n[ \t]+(?=--?\w)/g, " ").replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'").replace(/(^|\s)[–—]{1,2}(?=\w)(\w(?!\S))?/g, (_, before: string, one?: string) => `${before}${one ? `-${one}` : "--"}`);
    let env: Record<string, string> = {};
    return t.split("\n").map((l) => l.replace(PROMPT, "").trim()).filter((l) => l && !/^(#|\/\/|::|rem\s)/i.test(l)).flatMap((l) => {
        const is = ahead(l), words = split(is.rest), ends = words.indexOf("#");
        env = { ...env, ...is.env };
        return words.length && ends ? [{ env, words: ends < 0 ? words : words.slice(0, ends) }] : [];
    });
}

// ---------- all of it ----------

const GONE = /[^\P{C}\n\t]/gu;
/** What's between two lines of ```: on a page, that's what's meant to be copied. */
function fenced(t: string): string[] {
    const all: string[] = [];
    let end = "", its: string[] = [];
    for (const l of t.split("\n")) {
        const mark = /^[ \t>]*(`{3,}|~{3,})/.exec(l)?.[1];
        if (!end) { if (mark) { end = mark; its = []; } } else if (mark?.startsWith(end)) { all.push(its.join("\n")); end = ""; } else its.push(l);
    }
    return (end ? [...all, its.join("\n")] : all).filter((x) => x.trim());
}
/** Without what's around it in a text. */
function plain(text: string): string {
    let t = text.trim();
    for (let m; (m = /^(?:(`+)([^`\n]+)\1|(["'])((?:(?!\3)[^\n])+)\3|<([a-z][\w+.-]*:[^<>\s]+)>|\*\*([^*\n]+)\*\*|\[[^[\]\n]*\]\(<?([^()\s<>]+)>?\))$/.exec(t)); ) {
        // (one that's in quotes may be a path with spaces in it)
        if (m[4] !== undefined && !ADDRESS.test(m[4]) && (isPath(m[4]) || !/\s/.test(m[4]))) break;
        t = (m[2] ?? m[4] ?? m[5] ?? m[6] ?? m[7])!.trim();
    }
    return t;
}
const reads = (v: string): string => { try { return decodeURIComponent(v); } catch { return v; } };
/** A button for an editor has all of it in its address. */
function linked(t: string): Said[] {
    const [, scheme = "", where = "", asked = ""] = /^([a-z][\w+.-]*):([^?\s]*)\?(\S+)$/i.exec(t) ?? [], q = new URLSearchParams(asked), to = q.get("url") ?? "", config = q.get("config")?.trim() ?? "";
    if (!scheme || /^https?$/i.test(scheme) && !/\/(install-mcp|mcp\/(install|add)|redirect)\b/i.test(where)) return [];
    if (/^\s*\{/.test(reads(asked))) return understood(reads(asked));
    if (/^vscode/i.test(to)) return linked(to);
    if (/^(%7B|\{)/i.test(config)) return understood(reads(config), q.get("name") ?? "");
    try { return understood(new TextDecoder().decode(Uint8Array.from(atob(config.replace(/[ -]/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0))), q.get("name") ?? ""); } catch { return []; }
}
/** An address, with or without what's in front of it. */
function addressed(t: string): string | null {
    // (what ends a sentence isn't a part of it)
    if (/^https?:\/\/(?:<[^<>\n]*>|[^\s<])+$/i.test(t)) return t.replace(/[.,;:]+$/, "");
    if (!/^(?:[\w-]+(?:\.[\w-]+)+|localhost|[\w-]+(?=:\d)|\[[\da-f:]+\])(?::\d+)?(?:[/?]\S*)?$/i.test(t) || /^[^/?]*\.(m?[jt]s|cjs|py|exe|cmd|bat|ps1|sh|json|toml|jar|rb)$/i.test(t)) return null;
    const at = `${/^(localhost|[\d.]+|\[[\da-f:]+\]|[\w-]+:\d+)(?=[:/?]|$)/i.test(t) ? "http" : "https"}://${t}`;
    return URL.canParse(at) ? at : null;
}
/** Those in a piece of settings, as it is or as it was meant: what it was copied from may have made other quotes out of some of them. */
function understood(t: string, name = ""): Said[] {
    for (const text of new Set([t, t.replace(/[“”„]/g, '"').replace(/[‘’‚]/g, "'"), t.replaceAll('\\"', '"')])) { const all = (settings(text) ?? []).flatMap((v) => inside(v, name)); if (all.length) return all; }
    return [];
}

function found(text: string): Said[] {
    const t = plain(text), at = addressed(t), link = t ? linked(t) : [];
    if (!t) throw new Error("There's nothing in there.");
    if (link.length) return link;
    const only = (ats: string[]): Said[] => ats.map((at) => ({ name: "", at: addressed(at)!, runs: "", with: {} })), words = t.split(/\s+/);
    if (at || words.every((w) => ADDRESS.test(w))) return only(at ? [at] : words);
    const all = understood(t);
    if (all.length) return all;
    const lines = typed(t), those = lines.flatMap(({ words, env }) => adds(words, env) ?? []), [first = ""] = lines[0]?.words ?? [];
    if (those.length) return those;
    // (a page says more about it, before and after)
    const rows = t.split("\n"), last = Math.max(t.lastIndexOf("}"), t.lastIndexOf("]"), t.lastIndexOf('"')), starts = [/:\s*\{/.exec(t)?.index ?? 0, ...rows.slice(0, 6).map((_, i) => rows.slice(0, i).join("\n").length)];
    for (const from of new Set(starts)) for (const to of new Set([t.length, last + 1])) { const all = understood(t.slice(from, to).replace(/^:/, "")); if (all.length) return all; }
    // ("Server URL: https://…", or that on a line of its own. And in a sentence, as nobody starts something that's called "The")
    const ats = rows.flatMap((l) => /^(?:[^:]{1,60}:)?\s*(https?:\/\/[^\s<>"'`]+)$/i.exec(l.trim())?.[1] ?? []), said = ats.length || !/^[A-Z][a-z']*$/.test(first) ? ats : t.match(/https?:\/\/[^\s<>"'`()[\]]+/gi) ?? [];
    if (new Set(said).size === 1) return only(said.slice(0, 1));
    if (/^([{[]|("[^"\n]*"|'[^'\n]*')\s*:|[\w$-]+\s*:\s*[{["'])/.test(t)) throw new Error(settings(t) ? "There's no MCP server in there." : "That can't be read: a piece of it may be missing.");
    if (lines.length > 1 || lines[0]?.words.some((w) => /^(&&?|\|\|?|;|>>?)$/.test(w))) throw new Error("That isn't one command, nor anything else that's known here. Paste an address, one command, or the JSON that its website shows.");
    if (/^-|:$|^[a-z][\w+.-]+:\/\//i.test(first)) throw new Error(NEITHER);
    if (/^(?:sudo )?(?:(?:npm|pnpm|yarn|bun|pip3?|uv|pipx|brew|winget|scoop|choco|apt(?:-get)?|cargo|gem|go|dotnet)(?: tool| global| pip)? (?:-g |--global )?(?:i|install|add)|docker pull|git clone)(?= )/.test(lines[0]?.words.join(" ") ?? "")) throw new Error("That only installs it. Paste the command that starts it, or the JSON that its website shows.");
    const is = lines[0] && command(lines[0].words, lines[0].env);
    if (!is) throw new Error(NEITHER);
    return [is];
}
/** (what nobody has given a name to is called after what it is, and never after a key that's in there) */
const finished = (s: Said): Said => { const is = apart(s); return { ...is, name: s.name.trim() || nameOf(is) }; };

/** All that's in there: what's pasted may have several of them. What's wrong with it is thrown. */
export function serversIn(text: string): Said[] {
    if (text.length > MUCH) throw new Error("That's too much. Paste only the piece that's about the server.");
    // (a page has signs in it that nobody sees, and that are in the way)
    const t = text.replace(/\r\n?/g, "\n").replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, " ").replace(GONE, "");
    let all: Said[] = [], wrong: unknown;
    for (const piece of [...fenced(t), t]) try { all = found(piece); break; } catch (err) { wrong ??= err; }
    if (!all.length) throw wrong;
    for (const { at } of all) if (at) {
        const lacks = lacking(at);
        if (lacks) throw new Error(`That address isn't complete: put your own in place of “${lacks}”.`);
        if (!isAddress(at)) throw new Error("That isn't an address. It looks like https://mcp.linear.app/mcp.");
    }
    return all.map(finished);
}
/** What's in a whole file with the settings of a program, whatever it's written in. Null: it can't be read. */
export function settingsOf(text: string): Json | null {
    const t = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
    try { return obj(JSON.parse(t)); } catch { const all = settings(t) as Json[] | null; return all && (all.find((x) => Object.keys(x).length) ?? {}); }
}
/** Those that are in there, as they're written, by what they're called. Only where programs have them: whatever else is in there isn't one. */
export function entriesIn(v: Json): [string, Json][] {
    const all = v.mcpServers ?? v.mcp_servers;
    return Array.isArray(all) ? all.filter(isTable).map((x) => [str(x.name), x]) : Object.entries(obj(all)).flatMap(([k, x]) => (isTable(x) ? [[k, x]] : []));
}
/** One that's in a file with settings, by what it's called there. Null: it isn't one. */
export function asSaid(v: unknown, name: string): Said | null { const is = isTable(v) ? one(v, name) : null; return is && finished(is); }
