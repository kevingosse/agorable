// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody has in their hands when they want to add a server with tools (MCP): its address, the command that starts it, or
// a piece of the settings of some program, as its website shows it. Each website shows another one, and here they're all the same.

/** A server, as it was said. */
export interface Said {
    /** What it could be called. */
    name: string;
    /** Where it is, or what starts it: it's one or the other, and the other is empty. */
    at: string;
    runs: string;
    /** What goes with what's asked there (in its headers), or in the environment of what's started, by name. Empty: only the user has that. */
    with: Record<string, string>;
}
type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), str = (v: unknown): string => (typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "");

// ---------- what's typed ----------

/** What's typed in a terminal, one by one. A backslash is only a backslash: that's what paths have on Windows. */
export const split = (line: string): string[] => [...line.matchAll(/(?:"[^"]*"|'[^']*'|[^\s"'])+/g)].map(([w]) => w.replace(/"([^"]*)"|'([^']*)'/g, (_, a?: string, b?: string) => a ?? b ?? ""));
/** The other way round: what's typed for that. */
export const joined = (words: string[]): string => words.map((w) => (/^[^\s"']+$/.test(w) ? w : !w.includes('"') ? `"${w}"` : w.split(/("+)/).filter(Boolean).map((p) => (p.startsWith('"') ? `'${p}'` : `"${p}"`)).join(""))).join(" ");

/** Where the browser comes back to once the user has signed in. An app that they've made by hand for that has to name it. */
export const backTo = (port: number): string => `http://localhost:${port}/callback`, PORT = 41_414, BACK = backTo(PORT);

export const isAddress = (s: string): boolean => /^https?:\/\/[^\s/]+\S*$/i.test(s) && URL.canParse(s);
/** Something like "<your token>", that stands there for what only the user has. */
const isOpen = (v: string): boolean => !v.trim() || /\$\{[^}]*\}|^\$[A-Z_]\w*$|^%\w+%$|<[^<>]+>|\b(your|my|insert|replace|enter|paste)[-_ ]?(own[-_ ]?)?\w*[-_ ]?(key|token|secret|password|pat|id|here|url|value)\b|^(x{3,}|\*{3,}|\.{3}|…|changeme|todo)$|…|(x{4,}|\.{3}|\*{3,})$/i.test(v.trim());
const given = (all: Json): Record<string, string> => Object.fromEntries(Object.entries(all).filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), isOpen(str(v)) ? "" : str(v)]));

/** Whether that's nobody's business but the user's: it's locked up then, and never shown again. */
export const isKey = (name: string, value = ""): boolean => /key|token|secret|passw|auth|credential|cookie|(^|[_-])(pat|pwd|dsn)$/i.test(name) || /^(sk|pk|rk|gh[opsu]|github_pat|glpat|xox[a-z]|ya29|AKIA|AIza|eyJ)[-_.\w]{8}/.test(value) || /:\/\/[^/\s:@]*:[^/\s@]+@/.test(value)
    || /^[\w+/=-]{28,}$/.test(value) && /\d/.test(value) && /[a-z]/i.test(value);

/** What goes along with a server under that name, as it can be sent. far: in a header, and not in the environment. What can't be is thrown. */
export function fits(name: string, value: string, far: boolean): string {
    if (far ? !/^[\w!#$%&'*+.^`|~-]+$/.test(name) : !name || /[\s=\0]/.test(name)) throw new Error(`“${name}” can't be a name for that: ${far ? "it goes in a header" : "it goes in the environment"}, and has no spaces or other signs.`);
    // (what's copied from a website may have signs in it that nobody sees. Or dots, where the key should have been)
    const is = value.replace(/[\u200B-\u200D\u2060\uFEFF]/g, "").trim(), odd = far ? /[^\t\x20-\x7E\x80-\xFF]/.exec(is)?.[0] : undefined;
    if (odd) throw new Error(`There's ${odd < " " ? "a line break" : `a “${odd}”`} in ${name}, and that can't be sent. Is it all of it?`);
    return is;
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
    const is = all.find(Boolean) ?? program, path = is.replace(/\.(m?[jt]s|cjs|py|exe|cmd|sh|jar|dll)$/i, ""), parts = path.split(/[\\/]/).map((p) => p.replace(/^@/, "").replace(/(@|==|:)[^@]*$/, "")).filter(Boolean);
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
    if (at) return { name: name || nameAt(at), at, runs: "", with: headers(all.slice(far).flatMap((w, i, rest) => (/^(--header|-H)$/.test(w) ? [rest[i + 1] ?? ""] : []))) };
    return { name: name || nameBy(all), at: "", runs: joined(all), with: env };
}
const headers = (lines: string[]): Record<string, string> => given(Object.fromEntries(lines.flatMap((l) => { const [, k, v] = /^\s*([\w-]+)\s*[:=]\s*([\s\S]*)$/.exec(l) ?? []; return k ? [[k, v!.trim()]] : []; })));

/** One of those that all programs have in their settings, whatever they call what's in it. */
function one(o: Json, name: string): Said | null {
    const at = [o.url, o.serverUrl, o.httpUrl, o.uri, o.endpoint].map(str).find(isAddress), called = name || str(o.name), env = given({ ...obj(o.env), ...obj(o.environment) });
    if (at) return {
        name: called || nameAt(at), at, runs: "",
        with: { ...given({ ...obj(o.headers), ...obj(o.http_headers), ...obj(obj(o.requestInit).headers) }), ...Object.fromEntries(Object.keys(obj(o.env_http_headers)).map((k) => [k, ""])), ...(str(o.bearer_token_env_var) ? { Authorization: "" } : {}) },
    };
    const first = Array.isArray(o.command) ? o.command.map(str) : str(o.command) ? [str(o.command)] : [], args = Array.isArray(o.args) ? o.args.map(str) : [];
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
export function serversIn(text: string): Said[] {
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
    const words = split(line);
    if (words.some((w, i) => /^add(-json)?$/.test(w) && words[i - 1] === "mcp")) { const all = adds(words); if (all.length) return all; throw new Error("That command doesn't say where the server is, or what starts it."); }
    const is = command(words, {});
    if (!is) throw new Error("That doesn't look like a server. Paste its address, the command that starts it, or the JSON that its website shows.");
    return [is];
}
