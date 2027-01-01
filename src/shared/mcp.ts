// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody has in their hands when they want to add a server with tools (MCP): its address, the command that starts it, or
// a piece of the settings of some program, as its website shows it. Each website shows another one, and here they're all the same.

/** A server, as it was said. */
export interface Said {
    /** What it could be called. */
    name: string;
    /** Where it is, or what starts it: it's one or the other, and the other is empty. What only the user may see isn't in there, but under
     *  "with": in its place is what it's called, as in "https://mcp.example/mcp?key=${key}". */
    at: string;
    runs: string;
    /** That, and what goes with what's asked there (in its headers) or in the environment of what's started, by name. Empty: only the user
     *  has that. */
    with: Record<string, string>;
}
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");

// ---------- what's typed ----------

/** The pieces that a word is made of. A backslash is only a backslash: that's what paths have on Windows. But in front of a quote that's between
 *  two others it says that this one is part of the word, and so it does for a space in a path that's made of slashes. (And "<the folder that you
 *  want>" is one thing) */
const PIECE = /"((?:[a-z]:|\\)\\[^"]*)"|"((?:\\"|[^"])*)"|'([^']*)'|<[^<>"'\n]*>|\/(?:\\[^\w\n]|[^\s"'\\<])*|[^\s"'/<]+|</gi, WORD = new RegExp(`(?:${PIECE.source})+`, "gi");
/** What's typed in a terminal, one by one. */
export const split = (line: string): string[] => [...line.matchAll(WORD)].map(([w]) => w.replace(PIECE, (p: string, a?: string, b?: string, c?: string) => a ?? b?.replace(/\\"/g, '"') ?? c ?? (p.startsWith("/") ? p.replace(/\\(\W)/g, "$1") : p)));
/** The other way round: what's typed for that. */
export const joined = (words: string[]): string => words.map((w) => (/^([^\s"'/<]+|[^\s"'\\<]+)$/.test(w) ? w : !w.includes('"') && (!w.endsWith("\\") || /^([a-z]:|\\)\\/i.test(w)) ? `"${w}"` : w.split(/('+)/).filter(Boolean).map((p) => (p.startsWith("'") ? `"${p}"` : `'${p}'`)).join(""))).join(" ");

/** Where the browser comes back to once the user has signed in. An app that they've made by hand for that has to name it. */
export const backTo = (port: number): string => `http://localhost:${port}/callback`, PORT = 41_414, BACK = backTo(PORT);

export const isAddress = (s: string): boolean => /^https?:\/\/[^\s/]+\S*$/i.test(s) && URL.canParse(s) && !/[{}$]/.test(new URL(s).host);
/** Something like "<your token>", that stands there for what only the user has. */
const isOpen = (v: string): boolean => !v.trim() || /\$\{[^}]*\}|^\$[A-Z_]\w*$|^%\w+%$|<[^<>]+>|\b(your|my|insert|replace|enter|paste)((?:[-_ ]+[a-z\d]+)*[-_ ]+)?(api)?(key|token|secret|password|pat|id|here|url|value)\b|^(x{3,}|\*{3,}|\.{3}|…|changeme|todo)$|…|(x{4,}|\.{3}|\*{3,})$/i.test(v.trim());
const given = (all: Json): Record<string, string> => Object.fromEntries(Object.entries(all).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), isOpen(str(v)) ? "" : str(v)]));

/** How often letters and numbers take turns. In what somebody has thought of that's seldom more than once in a word. */
const turns = (v: string): number => v.split(/(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/i).length - 1, mixed = (v: string): boolean => v.split(/[^a-z\d]+/i).some((p) => p.length > 11 && turns(p) > 1);
const PATH = /^([a-z]:)?[.~]?[\\/]/i, KNOWN = /^(sk|pk|rk|gh[opsu]|github_pat|glpat|xox[a-z]|ya29|AKIA|AIza|eyJ)[-_.\w]{8}/;
const random = (v: string): boolean => KNOWN.test(v) || /^[\w+/=.~:-]{12,}$/.test(v) && !PATH.test(v) && (mixed(v) || v.length > 19 && turns(v.replace(/[^a-z\d]+/gi, "")) > 5);
/** What's under such a name when it isn't a key: how many, whether, or how. */
const PLAINLY = /^(true|false|yes|no|on|off|none|null|auto|default|oauth2?|basic|bearer|header|query|env)$/i;
/** Whether that's nobody's business but the user's: it's locked up then, and never shown again. */
export function isKey(name: string, value = ""): boolean {
    const v = value.trim();
    if (/passw|secret|(^|[_-])pwd$/i.test(name)) return true;
    if (isAddress(v)) return keyed(v);
    if (/key(?!board|word)|token|auth(?!ors?$)|credential|cookie|(^|[_-])(pat|dsn)$/i.test(name)) return !PLAINLY.test(v) && !(/^\d{1,7}$/.test(v) && !/(key|token|authorization)$/i.test(name)) && (!PATH.test(v) || mixed(v));
    return random(v.replace(/^(bearer|basic|token)\s+/i, "")) || /:\/\/[^/\s:@]*:[^/\s@]+@/.test(v);
}
const keyed = (at: string): boolean => Object.values(apart({ name: "", at, runs: "", with: {} }).with).some(Boolean);

/** What goes along with a server under that name, as it can be sent. far: in a header, and not in the environment. What can't be is thrown. */
export function fits(name: string, value: string, far: boolean): string {
    if (far ? !/^[\w!#$%&'*+.^`|~-]+$/.test(name) : !name || /[\s=\0]/.test(name)) throw new Error(`“${name}” can't be a name for that: ${far ? "it goes in a header" : "it goes in the environment"}, and has no spaces or other signs.`);
    // (what's copied from a website may have signs in it that nobody sees. Or dots, where the key should have been)
    const is = value.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim(), odd = far ? /[^\t\x20-\x7E\x80-\xFF]/.exec(is)?.[0] : undefined;
    if (odd) throw new Error(`There's ${odd < " " ? "a line break" : `a “${odd}”`} in ${name}, and that can't be sent. Is it all of it?`);
    return is;
}

// ---------- keys in an address or in a command ----------

const GAP = /\$\{([\w.-]+)\}/g, hasGap = (s: string): boolean => s.search(GAP) >= 0;
/** What those are called that it has a place for. */
export const gaps = ({ at, runs }: Pick<Said, "at" | "runs">): string[] => [...new Set([...(at || runs).matchAll(GAP)].map(([, k]) => k!))];
/** With what goes there, as far as that's known. */
export const filled = (s: string, has: Record<string, string | null>, as: (v: string) => string = (v) => v): string => s.replace(GAP, (gap, k: string) => { const v = has[k]; return v == null ? gap : as(v); });
/** How something is written in an address, so that it's nothing else there than what it is. */
export const inAddress = (v: string): string => encodeURIComponent(v.toWellFormed()).replace(/%3D/g, "=");
const read = (v: string): string => { try { return decodeURIComponent(v); } catch { return v; } };

/** What only the user may see is taken out of its address, or out of its command, and goes with the rest of that. Anybody may read those two then:
 *  they're in a file, and on a row in the window. */
export function apart(s: Said): Said {
    const has = { ...s.with }, made: Record<string, string> = {};
    /** (nothing else may go by that name already) */
    const gap = (name: string, value: string): string => {
        const is = isOpen(value) ? "" : value, its = name.replace(/^-+/, "").replace(/[^\w.-]+/g, "-").replace(/^-|-$/g, "") || "key";
        let n = its;
        for (let i = 2; n in has && !(n in made && made[n] === is); i++) n = `${its}-${i}`;
        has[n] = made[n] = is;
        return `\${${n}}`;
    };
    /** What it's called there, when nothing else says it: "<YOUR_TOKEN>". */
    const named = (v: string): string => (random(v) ? "key" : v.replace(/^\W+|\W+$/g, "").replace(/^(your|my|insert|enter|paste)[-_ ]+/i, "")), wants = (v: string): boolean => /[a-z]/i.test(v) && isOpen(v);
    const address = (at: string, as: (v: string) => string = (v) => v): string => at.replace(/^([a-z][\w+.-]*:\/\/)(?:([^\s/?#@]*)@)?([^/?#]*)([^?#]*)(?:\?([^#]*))?/i, (_, by: string, who: string | undefined, host: string, where: string, q: string | undefined) => {
        const [, user = "", pass] = /^([^:]*)(?::([\s\S]*))?$/.exec(who ?? "") ?? [];
        const its = who === undefined ? "" : hasGap(who) ? `${who}@` : pass ? `${user}:${gap("password", as(pass))}@` : random(as(user)) ? `${gap("key", as(user))}@` : `${who}@`;
        const parts = where.split("/").map((p) => (!hasGap(p) && (random(as(p)) || wants(as(p))) ? gap(named(as(p)), as(p)) : p)).join("/");
        const asked = q?.split("&").map((p) => { const [, k = "", v] = /^([^=]*)(?:=([\s\S]*))?$/.exec(p)!; return hasGap(p) ? p : v === undefined ? (random(as(p)) ? gap("key", as(p)) : p) : isKey(as(k), as(v)) || wants(as(v)) ? `${k}=${gap(as(k), as(v))}` : p; }).join("&");
        return `${by}${its}${host}${parts}${asked === undefined ? "" : `?${asked}`}`;
    });
    const word = (w: string, i: number, all: string[]): string => {
        // (the first one is what's started)
        if (!i || hasGap(w)) return w;
        const option = i > 1 ? /^--?([\w-]+)$/.exec(all[i - 1]!)?.[1] ?? "" : "", [, set, v = ""] = /^(--?[\w.-]+|[a-z_][\w.-]*)=([\s\S]+)$/i.exec(w) ?? [], [, head, colon, more = ""] = /^([a-z][\w-]+)(:\s*)([^\s/][\s\S]*)$/i.exec(w) ?? [];
        // (one that's in the middle of something: "<folder>:/data")
        if (/^[^<]+<[^<>]+>|<[^<>]+>[^>]+$/.test(w) && !isKey(option, w) && !isKey(set ?? head ?? "", v || more)) return w.replace(/<([^<>]+)>/g, (_, k: string) => gap(named(k), ""));
        if (set && (isKey(set, v) || wants(v))) return `${set}=${gap(set, v)}`;
        if (head && isKey(head, more)) return `${head}${colon}${gap(head, more)}`;
        if (option && !w.startsWith("-") && (isKey(option, w) || wants(w))) return gap(option, w);
        // (a piece of settings, that may be in quotes itself)
        if (/\{[\s\S]*"/.test(w)) return w.replace(/(\\*")([\w.-]+)\1(\s*:\s*)\1([^"\\]*)\1/g, (as, quote: string, k: string, sep: string, x: string) => (x && (isKey(k, x) || wants(x)) ? `${quote}${k}${quote}${sep}${quote}${gap(k, x)}${quote}` : as));
        if (/^[^\s:]*:\/\//.test(v || w)) return v ? `${set}=${address(v)}` : address(w);
        return random(w) || wants(w) ? gap(named(w), w) : w;
    };
    // (an editor asks for those, or has them from somewhere else)
    const plain = (t: string): string => t.replace(/\$\{(?:input|env):([\w.-]+)\}/g, "${$1}"), words = split(plain(s.runs)), all = words.map(word), at = s.at && address(plain(s.at), read), runs = all.every((w, i) => w === words[i]) ? plain(s.runs) : joined(all);
    for (const k of gaps({ at, runs })) has[k] ??= "";
    return { ...s, at, runs, with: has };
}
/** And what anybody may read is written where it goes. Null: that's locked up. */
export function settled<S extends Pick<Said, "at" | "runs"> & { with: Record<string, string | null> }>(s: S): S {
    const its = gaps(s), open = Object.fromEntries(its.flatMap((k) => (s.with[k] ? [[k, s.with[k]]] : []))), some = Object.keys(open).length > 0;
    return { ...s, at: filled(s.at, open, inAddress), runs: some ? joined(split(s.runs).map((w) => filled(w, open))) : s.runs, with: { ...Object.fromEntries(Object.entries(s.with).filter(([k]) => !its.includes(k))), ...Object.fromEntries(its.filter((k) => !(k in open)).map((k) => [k, null])) } };
}

// ---------- what it could be called ----------

/** Words that say nothing about which one it is. */
const PLAIN = /^(mcp|api|www|app|server|servers|remote|main|index|dist|build|src|bin|cli|latest)$/i, HOSTS = /^(workers|pages|fly|deno|vercel|netlify|run|onrender|railway|azurewebsites|azurecontainerapps|herokuapp|ngrok|ngrok-free|amazonaws|cloudfront|trycloudflare)$/i;
/** What only says how it's started, and what has something after it. */
const SAYS = /^(run|exec|dlx|tool|x|start|i|install|serve)$/i, TAKES = /^(-e|--env|-v|--volume|--name|--network|--mount|-p|--publish|--env-file|--from|--with|--python|--directory|--project|-w|--workdir|--package|--user|-u|--platform|--entrypoint|-m)$/;
const nice = (s: string): string => { const words = s.replace(/[-_.\s]+/g, " ").trim(); return words.charAt(0).toUpperCase() + words.slice(1); };
/** Without what nearly all of them have in their names. */
const bare = (s: string): string => s.replace(/^(mcp[-_]server|server|mcp)[-_]+/i, "").replace(/[-_]+(mcp[-_]server|server[-_]mcp|mcp|server)$/i, "");

function nameAt(at: string): string {
    const { hostname, port } = new URL(at);
    if (/^(localhost|[\d.]+|\[[\da-f:]+\])$/i.test(hostname)) return `Local${port ? ` ${port}` : ""}`;
    if (hostname === "api.githubcopilot.com") return "GitHub";
    const parts = hostname.split(".").slice(0, -1), last = parts.length > 1 && /^(co|com|org|net|gov|ac)$/.test(parts.at(-1)!) ? parts.slice(0, -1) : parts;
    const all = HOSTS.test(last.at(-1) ?? "") && last.length > 1 ? last.slice(0, -1) : last;
    return nice(bare(all.findLast((p) => !PLAIN.test(p)) ?? all.at(-1) ?? hostname));
}
function nameBy(words: string[]): string {
    const [program = "", ...rest] = words, all: string[] = [];
    for (let i = 0; i < rest.length; i++) { const w = rest[i]!; if (w.startsWith("-")) { if (w === "--from" || w === "--package" || w === "-m") all.push(rest[i + 1] ?? ""); if (TAKES.test(w)) i++; } else if (!SAYS.test(w) || all.length) all.push(w); }
    // (the first one is what's started, whatever that's given after it. By itself, a program is what it's called)
    const is = all.find(Boolean) ?? program, path = is.replace(/\.(m?[jt]s|cjs|py|exe|cmd|sh|jar|dll)$/i, "").replace(/-\d+(\.\d+)+[-.\w]*$/, ""), parts = path.split(/[\\/]/).map((p) => p.replace(/^@/, "").replace(/(@|==|:)[^@]*$/, "")).filter(Boolean);
    return nice(parts.map(bare).findLast((p) => p && !PLAIN.test(p)) ?? parts.at(-1) ?? "");
}
/** By where it is, or by what starts it. */
export const nameOf = ({ at, runs }: Pick<Said, "at" | "runs">): string => (at ? isAddress(at) ? nameAt(at) : "" : nameBy(split(runs)));

// ---------- what was pasted ----------

/** Out of a command. */
function command(words: string[], env: Record<string, string>, name = ""): Said | null {
    let all = words;
    // (what comes before it is for it alone. And cmd is only there for programs that can't start an npx by themselves)
    for (let m; (m = /^([A-Za-z_]\w*)=([\s\S]*)$/.exec(all[0] ?? "")); all = all.slice(1)) env = { ...env, ...given({ [m[1]!]: m[2]! }) };
    if (/^cmd(\.exe)?$/i.test(all[0] ?? "") && /^\/c$/i.test(all[1] ?? "")) all = all.slice(2);
    if (!all[0]) return null;
    // (that one only stands between a program that can't go anywhere by itself and a server that's somewhere else)
    const far = all.findIndex((w) => /^mcp-remote(@[\w.-]+)?$/.test(w)), at = far < 0 ? undefined : all.slice(far).find(isAddress);
    // (what's in its environment is only there to be put in one of those)
    if (at) return { name: name || nameAt(at), at, runs: "", with: headers(all.slice(far).flatMap((w, i, rest) => (/^(--header|-H)$/.test(w) ? [filled(rest[i + 1] ?? "", Object.fromEntries(Object.entries(env).filter(([, v]) => v)))] : []))) };
    return { name: name || nameBy(all), at: "", runs: joined(all), with: env };
}
const headers = (lines: string[]): Record<string, string> => given(Object.fromEntries(lines.flatMap((l) => { const [, k, v] = /^\s*([\w-]+)\s*[:=]\s*([\s\S]*)$/.exec(l) ?? []; return k ? [[k, v!.trim()]] : []; })));

/** One of those that all programs have in their settings, whatever they call what's in it. */
function one(o: Json, name: string): Said | null {
    // (what's used when nothing else is said)
    const or = (v: unknown): string => str(v).replace(/\$\{\w+:-([^}]*)\}/g, "$1");
    const at = [o.url, o.serverUrl, o.httpUrl, o.uri, o.endpoint].map(or).find(isAddress), called = name || str(o.name), env = given({ ...obj(o.env), ...obj(o.environment) });
    if (at) return {
        name: called || nameAt(at), at, runs: "",
        with: { ...given({ ...obj(o.headers), ...obj(o.http_headers), ...obj(obj(o.requestInit).headers) }), ...Object.fromEntries(Object.keys(obj(o.env_http_headers)).map((k) => [k, ""])), ...(str(o.bearer_token_env_var) ? { Authorization: "" } : {}) },
    };
    const first = Array.isArray(o.command) ? o.command.map(or) : str(o.command) ? [or(o.command)] : [], args = Array.isArray(o.args) ? o.args.map(or) : [];
    // (some write all of it in there)
    return first.length ? command([...(first.length === 1 && !args.length && !/[\\/]/.test(first[0]!) ? split(first[0]!) : first), ...args], env, called) : null;
}
/** Wherever they are in there. */
function inside(v: unknown, name = ""): Said[] {
    if (Array.isArray(v)) return v.flatMap((x) => inside(x, name));
    if (!v || typeof v !== "object") return [];
    const is = one(v as Json, name);
    return is ? [is] : Object.entries(v).flatMap(([k, x]) => inside(x, k));
}

/** (the settings of editors have comments in them, and a comma after the last one. And websites leave out what's around it) */
function json(text: string): unknown {
    const clean = (s: string): string => s.replace(/("(?:[^"\\]|\\.)*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (_, q?: string) => q ?? "").replace(/("(?:[^"\\]|\\.)*")|,(?=\s*[}\]])/g, (_, q?: string) => q ?? "");
    for (const s of [text, `{${text}}`]) try { return JSON.parse(clean(s)) as unknown; } catch { /* the other way, or none */ }
    return undefined;
}

/** What Codex has its settings in: as much of it as a server takes. Undefined: it isn't that. */
function toml(text: string): unknown {
    const all: Json = {}, space = /(?:\s|#[^\n]*)*/y, word = /"((?:[^"\\]|\\.)*)"|'([^']*)'|[\w-]+/y, dot = /\s*\.\s*/y;
    let i = 0, at = all;
    const take = (r: RegExp): RegExpExecArray | null => { r.lastIndex = i; const m = r.exec(text); if (m) i = r.lastIndex; return m; };
    const fail = (): never => { throw new Error("That isn't TOML."); };
    const need = (s: string): void => { take(space); if (!text.startsWith(s, i)) fail(); i += s.length; };
    const key = (): string[] => { const k: string[] = []; do { take(/\s*/y); const m = take(word) ?? fail(); k.push(m[1] ?? m[2] ?? m[0]); } while (take(dot)); return k; };
    const into = (from: Json, k: string[]): Json => k.reduce((o, n) => (o[n] = obj(o[n])), from);
    const put = (o: Json): void => { const k = key(), last = k.pop()!; need("="); into(o, k)[last] = value(); };
    const value = (): unknown => {
        take(space);
        const q = take(/"((?:[^"\\\n]|\\.)*)"/y);
        if (q) return JSON.parse(`"${q[1]}"`) as string;
        const plain = take(/'([^'\n]*)'/y);
        if (plain) return plain[1];
        if (text[i] === "[") { const list: unknown[] = []; for (i++; take(space), text[i] !== "]";) { list.push(value()); take(space); if (text[i] === ",") i++; else if (text[i] !== "]") fail(); } i++; return list; }
        if (text[i] === "{") { const o: Json = {}; for (i++; take(space), text[i] !== "}";) { put(o); take(space); if (text[i] === ",") i++; else if (text[i] !== "}") fail(); } i++; return o; }
        const w = take(/[\w.+:-]+/y) ?? fail();
        return w[0] === "true" ? true : w[0] === "false" ? false : Number.isNaN(Number(w[0])) ? w[0] : Number(w[0]);
    };
    try {
        for (take(space); i < text.length; take(space)) if (text[i] === "[") { const many = text[i + 1] === "["; i += many ? 2 : 1; at = into(all, key()); need(many ? "]]" : "]"); } else put(at);
        return all;
    } catch { return undefined; }
}

/** What's typed to add it to another program: "claude mcp add …", and those that are like it. */
function adds(words: string[]): Said[] {
    const from = words.findIndex((w, i) => /^add(-json)?$/.test(w) && words[i - 1] === "mcp"), rest = words.slice(from + 1);
    if (words[from] === "add-json") { const plain = rest.filter((w, i) => !w.startsWith("-") && !/^(-s|--scope)$/.test(rest[i - 1] ?? "")); return inside(json(plain.slice(1).join(" ")), plain[0]); }
    const env: Json = {}, heads: string[] = [];
    let name = "", at = "", all: string[] = [];
    for (let i = 0; i < rest.length; i++) {
        const [, option, inline] = /^(-\w|--[\w-]+)(?:=([\s\S]*))?$/.exec(rest[i]!) ?? [], next = (): string => inline ?? rest[++i] ?? "";
        if (rest[i] === "--") { all = rest.slice(i + 1); break; }
        if (!option) { if (!name) name = rest[i]!; else if (isAddress(rest[i]!)) at ||= rest[i]!; else { all = rest.slice(i); break; } continue; }
        if (/^(-e|--env)$/.test(option)) { do { const [, k, v] = /^([^=]+)=([\s\S]*)$/.exec(next()) ?? []; if (k) env[k] = v; } while (/^[A-Za-z_]\w*=/.test(rest[i + 1] ?? "")); }
        else if (/^(-H|--header)$/.test(option)) heads.push(next());
        else if (option === "--url") at = next();
        else if (option === "--bearer-token-env-var") { next(); heads.push("Authorization:"); }
        else if (/^(-t|-s|--transport|--type|--scope|--client-id|--callback-port|--timeout)$/.test(option)) next();
    }
    if (at || isAddress(name)) return [{ name: at ? name : nameAt(name), at: at || name, runs: "", with: headers(heads) }];
    const is = command(all, given(env), name);
    return is ? [is] : [];
}

/** All that's in there: what's pasted may have several of them. What's wrong with it is thrown. */
export const serversIn = (text: string): Said[] => found(text).map(apart);
function found(text: string): Said[] {
    // (websites write one command on several lines, and show where it's typed)
    const t = text.replace(/^\s*```\w*\n|\n\s*```\s*$/g, "").trim(), line = t.replace(/^\s*(\$|>|PS [^>]*>)\s+/, "").replace(/\s*[\\`^]\r?\n\s*/g, " ");
    if (!t) throw new Error("There's nothing in there.");
    if (isAddress(t)) return [{ name: nameAt(t), at: t, runs: "", with: {} }];
    if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(t) && URL.canParse(`https://${t}`) && !/\.(m?[jt]s|cjs|py|exe|cmd|sh|json|toml)$/i.test(t)) return [{ name: nameAt(`https://${t}`), at: `https://${t}`, runs: "", with: {} }];
    if (/^["'{[/]/.test(t) || /^[\w."-]+\s*=/m.test(t) || /^\[/m.test(t)) {
        const all = inside(json(t) ?? toml(t) ?? null);
        if (all.length) return all;
        if (/^["{[]/.test(t) && !/^"[^"]+"\s+\S/.test(t)) throw new Error(json(t) === undefined ? "That can't be read: a piece of it may be missing." : "There's no MCP server in there.");
    }
    if (/\n/.test(line.trim())) throw new Error("That isn't one command, nor anything else that's known here. Paste an address, one command, or the JSON that its website shows.");
    if (/^https?:\/\/\S*$/i.test(t)) throw new Error("That address isn't complete: something in it is for you to put there.");
    const words = split(line);
    if (words.some((w, i) => /^add(-json)?$/.test(w) && words[i - 1] === "mcp")) { const all = adds(words); if (all.length) return all; throw new Error("That command doesn't say where the server is, or what starts it."); }
    const is = command(words, {});
    if (!is) throw new Error("That doesn't look like a server. Paste its address, the command that starts it, or the JSON that its website shows.");
    return [is];
}
