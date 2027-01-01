// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A server with tools (MCP), as it's said: where it is, or what starts it, what goes along with that, and which of it only the user may see.
// The window and Agorable both look at that in the same way. (What's pasted to add one is read in pasted.ts)

/** A server, as it was said. */
export interface Said {
    /** What it could be called. Empty: nobody has said that. */
    name: string;
    /** Where it is, or what starts it: it's one or the other, and the other is empty. What only the user may see isn't in there, but under
     *  "with": in its place is what it's called, as in "https://mcp.example/mcp?key=${key}". */
    at: string;
    runs: string;
    /** That, and what goes with what's asked there (in its headers) or in the environment of what's started, by name. Empty: only the user
     *  has that. */
    with: Record<string, string>;
}

// ---------- what's typed ----------

const any = (...all: RegExp[]): string => all.map((r) => r.source).join("|");
/** "$(pwd)": what a terminal asks somebody else for. */
const CALL = /\$\((?:[^()\n]|\([^()\n]*\))*\)/;
/** The pieces that a word is made of. A backslash is only a backslash: that's what paths have on Windows. But in front of a quote that's between
 *  two others it says that this one is part of the word, and so it does for a space in a path that's made of slashes. (And "<the folder that you
 *  want>" is one thing) */
const PIECE = new RegExp(any(/"((?:[a-z]:|\\)\\[^"]*)"/, /"((?:\\"|[^"])*)"/, /'([^']*)'/, /<[^<>"'\n]*>/, CALL, new RegExp(`/(?:\\\\[^\\w\\n]|${CALL.source}|[^\\s"'\\\\<])*`), new RegExp(`(?:(?!${CALL.source})[^\\s"'/<])+`), /</), "gi"), WORD = new RegExp(`(?:${PIECE.source})+`, "gi");
/** What's typed in a terminal, one by one. */
export const split = (line: string): string[] => [...line.matchAll(WORD)].map(([w]) => w.replace(PIECE, (p: string, a?: string, b?: string, c?: string) => a ?? b?.replace(/\\"/g, '"') ?? c ?? (p.startsWith("/") ? p.replace(/\\(\W)/g, "$1") : p)));
/** The other way round: what's typed for that. */
export const joined = (words: string[]): string => words.map((w) => (/^([^\s"'/<]+|[^\s"'\\<]+)$/.test(w) ? w : !w.includes('"') && (!w.endsWith("\\") || /^([a-z]:|\\)\\/i.test(w)) ? `"${w}"` : w.split(/('+)/).filter(Boolean).map((p) => (p.startsWith("'") ? `"${p}"` : `'${p}'`)).join(""))).join(" ");

/** Where the browser comes back to once the user has signed in. An app that they've made by hand for that has to name it. */
export const backTo = (port: number): string => `http://localhost:${port}/callback`, PORT = 41_414, BACK = backTo(PORT);

export const isAddress = (s: string): boolean => /^https?:\/\/[^\s/]+\S*$/i.test(s) && URL.canParse(s) && !/[{}$]/.test(new URL(s).host);
/** Where something is, whether or not it can be gone to. */
export const ADDRESS = /^https?:\/\/\S+$/i;
/** Any other one, too: "postgres://localhost/shop". */
const PLACE = /^[a-z][\w+.:-]*:\/\/\S+$/i;

// ---------- what stands there for something else ----------

/** What a name is made of: "exaApiKey", "X-Api-Key" and "EXA_API_KEY" are said in the same way. */
const parts = (name: string): string[] => name.replace(/[a-z\d](?=[A-Z])|[A-Z](?=[A-Z][a-z])/g, "$&-").toLowerCase().split(/[^a-z\d]+/).filter(Boolean);
/** What's in front of a key in a header. */
export const BY = /^(?:bearer|basic|token)\s+/i;
/** Websites have something in the place of what only their reader knows: "<folder>", "${FOLDER}", "your-folder", "REPLACE_ME". (But "Ann <ann@shop.example>"
 *  is somebody, and "Hi ${name}!" is what's meant) */
const OPEN = [
    /(?<![\w)\]])<[a-z][\w .,:'’/|-]*>(?!\w)/i, /\{\{[^{}]*\}\}/, CALL, /\$\{(?:[A-Z][A-Z\d_]*|(?:input|env|config|command):[^{}]*|workspaceFolder|userHome)\}|^\S*\$\{[^{}]*\}\S*$/, /^(?:\$(?:env:)?[A-Z][A-Z\d_]*|%\w+%|\{[\w :.-]+\}|\[[A-Z][A-Z\d_ -]*\])$/,
    /^\S*(?<![a-z])your(?!s(?![a-z])|self)[-_.]?[a-z\d]\S*$|^your(?: [\w-]+){1,3}$/i, /^(?:(?:change|replace|fill|edit)[-_ ]?(?:me|this)(?![a-z]).*|replace[-_ ]with[-_ ].*|(?:insert|enter|paste|put|add)[-_ ].*[-_ ]here|todo|tbd|fixme)$/i, /^[A-Z][A-Z\d_ -]*[-_ ]HERE$/,
];
/** Where a key goes, more than that has to be one: "sk-...", "xxx", "API_KEY", "paste-my-token". */
const DOTS = /^(.)\1{5,}$|\.{3}|…|\*{3}|•|(?:^|[-_ ])x{3,}$|x{5}/i, CAPITALS = /^[A-Z]{2,}(?:_[A-Z]+)+$/;
const WORDS = new Set("a an the my your our this insert enter paste put add replace with use in here go goes api apikey app access auth authorization bearer personal private secret client service bot key keys token tokens pat password passwd pass passphrase credential credentials value string id hidden redacted placeholder example".split(" "));
/** Something like "<your token>", that stands there for what only the user has. key: that's where a key goes. */
export function isOpen(value: string, key = false): boolean {
    const v = value.trim(), its = key ? v.replace(BY, "") : v;
    if (!its) return true;
    // (nobody writes a page of it. And what's in the middle of something counts where a key goes)
    if (v.length <= 200 && (OPEN.some((r) => r.test(its)) || key && (DOTS.test(its) || CAPITALS.test(its) || !!parts(its).length && parts(its).every((p) => WORDS.has(p))))) return true;
    const pass = /:\/\/[^/\s:@]*:([^/\s]+)@/.exec(v)?.[1];
    return pass !== undefined && isOpen(pass, true) || within(v).some(([k, x]) => itself(k, "") && isOpen(x, true));
}
/** (a sign or a number alone says nothing) */
const wants = (v: string, key = false): boolean => /[a-z]/i.test(v) && isOpen(v, key);
/** What it's called there, when nothing else says it: "<YOUR_TOKEN>". */
const named = (v: string): string => (random(v) ? "key" : /^\$(\(pwd\)|PWD)$/i.test(v) ? "folder" : v.replace(/^\W+|\W+$/g, "").replace(/^(input|env|config):/, "").replace(/^((the|a|insert|enter|paste|put|add|replace|with|your|my)[-_ ]+)+|[-_ ]+here$/gi, ""));
/** What the user still has to put into the name of where it is. That's one address for them, and another one for everybody else. (But "yourstory.com"
 *  is somewhere, and so may "todo.dev" be) */
export const lacking = (at: string): string | null => (/^(?:[a-z]+:\/\/)?(?:[^/?#]*@)?([^/?#]*)/i.exec(at)![1]!.match(/(?:<[^<>]*>|\$?\{[^{}]*\}|\[[^[\]]*\]|[^.:<[{$]|[<[{$])+/g) ?? []).find((p) => /[<[{$]|your[-_]|[A-Z]{4}/.test(p) && wants(p)) ?? null;

// ---------- keys ----------

/** How often letters and numbers take turns. In what somebody has thought of that's seldom more than once in a word, and there aren't three places
 *  with several capitals in a row. */
const turns = (v: string): number => v.split(/(?<=\d)(?=[a-z])|(?<=[a-z])(?=\d)/i).length - 1, mixed = (v: string): boolean => v.split(/[^a-z\d]+/i).some((p) => p.length > 11 && turns(p) > 1 || p.length > 15 && (p.match(/[A-Z]{2,}(?=[a-z])/g)?.length ?? 0) > 2);
const PATH = /^([a-z]:)?[.~]?[\\/]/i;
export const isPath = (v: string): boolean => PATH.test(v);
const KNOWN = /^(?:(?:sk|pk|rk|whsec|gh[oprsu]|github_pat|glpat|xox[a-z]|hf|npm|ntn|lin_api|sbp|shpat|figd|gsk|xai|nvapi|pplx|tvly|dop_v1|pypi)[-_]|ya29\.|AKIA|ASIA|AIza|eyJ|ATATT)[-_.\w]{8}/, UUID = /^[\da-f]{8}(-[\da-f]{4}){3}-[\da-f]{12}$/i;
const random = (v: string): boolean => KNOWN.test(v) && /\d/.test(v) || UUID.test(v) || /^[\w+/=.~:-]{12,}$/.test(v) && !PATH.test(v) && (mixed(v) || v.length > 19 && turns(v.replace(/[^a-z\d]+/gi, "")) > v.length / 4);
/** What's under such a name when it isn't a key: how many, whether, or how. */
const PLAINLY = /^(true|false|yes|no|on|off|none|null|auto|default|oauth2?|basic|bearer|header|query|env|stdio|https?|sse)$/i;
/** By its name it's one, whatever it is. Or it's one unless it can't be, or only when it looks like one. And what's said about one isn't. */
const SURELY = /passw|secret|passphrase|passcode|mnemonic|seed-phrase|(^|-)(pwd|pass|pw|sig|signature)$/, MAYBE = /key(?!board|word|space|stroke|frame)|token(?!iz)|auth(?!ors?(-|$)|ority)|credential|cookie|bearer|(^|-)(pat|dsn|jwt|otp|pin)$/, HARDLY = /(^|-)(session(-id)?|access|code|hook|webhook|k|licen[cs]e)$/;
const ABOUT = /-(type|mode|method|provider|scheme|prefix|user|username|email|name|url|uri|host|port|file|path|dir|folder|id|region|version|env|var|enabled|required|count|limit|budget|size|length|ttl|timeout|expiry|expires)$/;
const hard = (v: string): boolean => v.length > 5 && !/\s/.test(v) && !PATH.test(v) && (/\d/.test(v) && /[a-z]/i.test(v) || /[!$%^&*]/.test(v));
/** Whether all of that is a key. */
function itself(name: string, v: string): boolean {
    const n = parts(name).join("-"), about = ABOUT.test(n);
    if (SURELY.test(n) && !about) return true;
    if (isAddress(v)) return false;
    if (MAYBE.test(n) && !about) return !PLAINLY.test(v) && !(/^\d{1,7}$/.test(v) && !/(key|token|authorization|pin)$/.test(n)) && (!PATH.test(v) || mixed(v));
    return HARDLY.test(n) && hard(v) || /^bearer\s+\S+$/i.test(v) || random(v.replace(BY, ""));
}

/** A name and what's under it, in the middle of something else: '{"token": "x"}', "Server=db;Password=x", "Authorization: Bearer x". ends: what ends
 *  it when it isn't in quotes. */
const pairs = (ends: string): RegExp => new RegExp(String.raw`(?<name>[\w.-]{1,60})(?:\\{0,7}["'])?\s{0,4}[:=]\s{0,4}(?:\[\s{0,4})?(?:(?<quote>\\{1,7}["'])(?<a>[\s\S]*?)\k<quote>|"(?<b>(?:[^"\\]|\\[\s\S])*)"|'(?<c>[^']*)'|(?<d>(?:(?:bearer|basic|token)\s+)?[^${ends}]+))`, "gi");
const JSON_LIKE = pairs(String.raw`\s"'\\;&,{}[\]`), LIST = pairs(String.raw`;"'`), TEXT = pairs(String.raw`\s"'\\;&`);
const kind = (t: string): RegExp => (/^\s*[[{]/.test(t) ? JSON_LIKE : /;[^;]*=/.test(t) ? LIST : TEXT);
type Groups = Record<string, string | undefined>;
const under = (g: Groups): string => g.a ?? g.b ?? g.c ?? g.d ?? "";
/** For how much of a text it's worth to look: nobody has more than that there. In letters. */
const LONG = 8000;
const within = (v: string): [string, string][] => [...v.slice(0, LONG).matchAll(kind(v))].map((m) => [m.groups!.name!, under(m.groups as Groups)]);
/** Whether there's one in it. */
function holds(v: string, deep = 0): boolean {
    if (/:\/\/[^/\s:@]*:[^/\s]+@/.test(v)) return true;
    if (PLACE.test(v)) return Object.values(apart({ name: "", at: v, runs: "", with: {} }).with).some(Boolean);
    return deep < 3 && within(v).some(([k, x]) => !!x && (itself(k, x.trim()) || holds(x, deep + 1)));
}
/** Whether that's nobody's business but the user's: it's locked up then, and never shown again. */
export function isKey(name: string, value = ""): boolean {
    const v = value.trim().slice(0, LONG);
    return itself(name, v) || holds(v);
}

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
export const filled = (s: string, has: Record<string, string | null>, as: (v: string) => string = (v) => v): string => s.replace(GAP, (gap, k: string) => { const v = Object.hasOwn(has, k) ? has[k] : null; return v == null ? gap : as(v); });
/** How something is written in an address, so that it's nothing else there than what it is. */
export const inAddress = (v: string): string => encodeURIComponent(v.toWellFormed()).replace(/%3D/g, "=");
const read = (v: string): string => { try { return decodeURIComponent(v); } catch { return v; } };

/** What only the user may see is taken out of its address, or out of its command, and goes with the rest of that. Anybody may read those two then:
 *  they're in a file, and on a row in the window. */
export function apart(s: Said): Said {
    const has: Record<string, string> = Object.assign(Object.create(null), s.with), made = new Map<string, string>();
    /** (nothing else may go by that name already) */
    const gap = (name: string, value: string): string => {
        const is = isOpen(value, true) ? "" : value, its = (random(name) ? "" : name).replace(/[^\w.-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "key";
        let n = its;
        for (let i = 2; n in has && made.get(n) !== is; i++) n = `${its}-${i}`;
        has[n] = is;
        made.set(n, is);
        return `\${${n}}`;
    };
    /** (what's in front of it is no secret: "Bearer") */
    const whole = (v: string, name: string): string => { const by = BY.exec(v)?.[0] ?? ""; return `${by}${gap(name, v.slice(by.length))}`; };
    const address = (at: string, as: (v: string) => string = (v) => v): string => {
        // (a password may have an @ in it: the last one counts)
        const [, by = "", who, host = "", where = "", q, rest = ""] = /^([a-z][\w+.:-]*:\/\/)(?:([^\s/?#]*)@)?([^\s/?#@]*)([^?#]*)(?:\?([^#]*))?(#[\s\S]*)?$/i.exec(at) ?? [];
        if (!by) return inside(at);
        const [, user = "", pass] = /^([^:]*)(?::([\s\S]*))?$/.exec(who ?? "") ?? [];
        const its = who === undefined ? "" : hasGap(who) ? `${who}@` : pass ? `${user}:${gap("password", as(pass))}@` : random(as(user)) ? `${gap("key", as(user))}@` : `${who}@`;
        const steps = where.split("/").map((p) => { const v = as(p); return hasGap(p) ? p : random(v) || wants(v) ? gap(named(v), v) : /^:[a-z][\w-]*$/i.test(v) ? gap(v, "") : p; }).join("/");
        const asked = q?.split("&").map((p) => { const [, k = "", v] = /^([^=]*)(?:=([\s\S]*))?$/.exec(p)!, n = as(k); return hasGap(p) ? p : v === undefined ? (random(n) ? gap("key", n) : p) : isKey(n, as(v)) || wants(as(v), itself(n, "")) ? `${k}=${gap(n, as(v))}` : p; }).join("&");
        return `${by}${its}${inside(host)}${steps}${asked === undefined ? "" : `?${asked}`}${inside(rest)}`;
    };
    /** In the middle of something, where it is. */
    const inside = (t: string, of = kind(t), deep = 0): string => (t.length > LONG ? t : t.replace(of, (all: string, ...m: unknown[]) => {
        const g = m.at(-1) as Groups, k = g.name!, v = under(g), end = g.d !== undefined ? 0 : g.quote?.length ?? 1;
        if (!v || hasGap(v)) return all;
        const now = itself(k, v.trim()) || wants(v, itself(k, "")) ? whole(v, k) : deep < 3 ? inside(v, kind(v), deep + 1) : v;
        return now === v ? all : `${all.slice(0, all.length - end - v.length)}${now}${all.slice(all.length - end)}`;
    }));
    /** (one that's in the middle of a word: "<folder>:/data") */
    const pieces = (v: string): string => (/\s/.test(v.replace(/<[^<>\n]*>/g, "")) ? v : v.replace(/(?:<[^<>\n]*>|\$\([^()\n]*\)|\{[^{}\n]*\}|[^\\/:=,;@\s<]|<)+/g, (p) => (wants(p) ? gap(named(p), "") : p)));
    /** What's given under that name: all of it is one, or there's one in it. */
    const value = (v: string, name = ""): string => {
        if (!v || hasGap(v)) return v;
        const key = itself(name, "");
        if (key && itself(name, v)) return whole(v, name);
        if (PLACE.test(v)) return address(v);
        const [, k, sep, more] = /^([a-z_][\w.-]*)(=|:\s*)(?!=*$)([\s\S]+)$/i.exec(v) ?? [];
        if (k && !random(k)) return `${k}${sep}${value(more!, k)}`;
        if (itself(name, v) || wants(v, key) && !/[\\/:=,;@]/.test(v.replace(/<[^<>\n]*>|\{[^{}\n]*\}|\$\([^()\n]*\)/g, ""))) return whole(v, name || named(v));
        return inside(/^\s*[[{]/.test(v) ? v : pieces(v));
    };
    /** started: the one that says what's started. */
    const word = (w: string, i: number, all: string[], started: number): string => {
        const before = all[i - 1] ?? "", [, option, v] = /^(-e(?=[A-Z_][A-Z\d_]*=)|--?[\w.-]+=)([\s\S]+)$/.exec(w) ?? [];
        if (hasGap(w)) return w;
        if (/^(-l?i?c|\/[ck]|-command)$/i.test(before) && /\s/.test(w)) return script(w);
        // (what's started is no key, whatever it looks like. But it may have been something else after all)
        const by = /^--?([\w.-]+)$/.exec(before)?.[1];
        if (i === started && !(by && itself(by, ""))) return w;
        return option ? `${option}${value(v!, option.replace(/^-+|=$/g, ""))}` : !i && started >= 0 || w.startsWith("-") ? w : value(w, i > 1 || started < 0 ? by : "");
    };
    /** A line for a shell, that's one word here: nothing else in it changes. */
    const script = (line: string): string => {
        const words = split(line), now = words.map((w, i) => word(w, i, words, -1));
        let n = 0;
        return line.replace(WORD, (as: string) => {
            const i = n++, is = now[i]!;
            if (is === words[i]) return as;
            const its = gaps({ at: "", runs: is }).reduce((t, k) => { const v = made.get(k); return v ? t.replace(v, () => `\${${k}}`) : t; }, as);
            return split(its)[0] === is ? its : joined([is]);
        });
    };
    // (an editor asks for those, or has them from somewhere else. And what's after a # in an address isn't sent to anybody)
    const plain = (t: string): string => t.replace(/\$\{(?:input|env):([\w.-]+)\}/g, "${$1}"), line = plain(s.runs), words = split(line), started = which(words), all = words.map((w, i) => word(w, i, words, started));
    const at = s.at && address(plain(s.at).replace(/#.*$/s, ""), read), runs = all.every((w, i) => w === words[i]) ? line : joined(all);
    for (const k of gaps({ at, runs })) has[k] ??= "";
    return { ...s, at, runs, with: { ...has } };
}
/** And what anybody may read is written where it goes. Null: that's locked up. */
export function settled<S extends Pick<Said, "at" | "runs"> & { with: Record<string, string | null> }>(s: S): S {
    const its = gaps(s), open = Object.fromEntries(its.flatMap((k) => (s.with[k] ? [[k, s.with[k]]] : []))), some = Object.keys(open).length > 0;
    return { ...s, at: filled(s.at, open, inAddress), runs: some ? joined(split(s.runs).map((w) => filled(w, open))) : s.runs, with: { ...Object.fromEntries(Object.entries(s.with).filter(([k]) => !its.includes(k))), ...Object.fromEntries(its.filter((k) => !(k in open)).map((k) => [k, null])) } };
}

// ---------- what it could be called ----------

/** Words that say nothing about which one it is. */
const PLAIN = /^(mcp|api|www|app|server|servers|remote|main|index|dist|build|src|bin|cli|latest|run|start)$/i, HOSTS = /^(workers|pages|fly|deno|vercel|netlify|run|onrender|railway|azurewebsites|azurecontainerapps|herokuapp|ngrok|ngrok-free|amazonaws|cloudfront|trycloudflare)$/i;
/** What only starts others, and is called like them. */
const STARTS = /^(npx|pnpx|npm|pnpm|yarn|bunx?|uvx?|pipx|python[\d.]*|pyw?|node|deno|tsx|ts-node|docker|podman|nerdctl|java|dotnet|dnx|go|cargo|ruby|php|perl|(ba|z|da|fi)?sh|wsl|cmd|pwsh|powershell|env|sudo|op|mise)$/i;
/** What only says how it's started, and what has something after it. */
const SAYS = /^(run|exec|dlx|tool|x|start|i|install|serve|compose|--)$/i, TAKES = /^(-e|--env|-v|--volume|--name|--network|--mount|-p|--publish|--env-file|--with|--python|--directory|--project|--prefix|--cwd|-C|-w|--workdir|--user|-u|--platform|--entrypoint|--label|-l|--add-host|--gpus|--import|--require|-r|-cp|-classpath)$/, THERE = /^(--directory|--project|--prefix|--cwd|-C)$/;
/** (and those take nothing but the name of what they start) */
const PLAINLY_STARTS = /^(npx|pnpx|bunx|uvx)$/i, LIBRARY = /^@smithery\/cli(@|$)/;
/** Which word says what's started. */
function which(words: string[], from = 0): number {
    const program = (w: string): string => w.split(/[\\/]/).at(-1)!.replace(/\.(exe|cmd|bat|ps1)$/i, ""), starts = (w: string): boolean => STARTS.test(program(w)) || LIBRARY.test(w), is = program(words[from] ?? "");
    if (!starts(words[from] ?? "")) return from;
    for (let i = from + 1; i < words.length; i++) {
        const w = words[i]!;
        if (/^(--from|--package)$/.test(w) || w === "-m" && /^py/i.test(is)) return Math.min(i + 1, words.length - 1);
        if (/^-./.test(w) && w !== "--" || /^\/[a-z]$/i.test(w)) { if (TAKES.test(w)) i++; } else if (w !== "--" && (PLAINLY_STARTS.test(is) || !SAYS.test(w))) return starts(w) ? which(words, i) : i;
    }
    return from;
}
const nice = (s: string): string => { const words = s.replace(/[-_.\s]+/g, " ").trim(); return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 40).trim(); };
/** Without what nearly all of them have in their names. */
const bare = (s: string): string => s.replace(/^(mcp[-_]server|server|mcp)[-_]+/i, "").replace(/[-_]+(mcp[-_]server|server[-_]mcp|mcp|server)$/i, "");

function nameAt(at: string): string {
    const { hostname, port } = new URL(at);
    if (/^(localhost|[\d.]+|\[[\da-f:]+\])$/i.test(hostname)) return `Local${port ? ` ${port}` : ""}`;
    if (hostname === "api.githubcopilot.com") return "GitHub";
    const all = hostname.split(".").slice(0, -1), last = all.length > 1 && /^(co|com|org|net|gov|ac)$/.test(all.at(-1)!) ? all.slice(0, -1) : all, says = (p: string): boolean => !PLAIN.test(p);
    return nice(bare((HOSTS.test(last.at(-1) ?? "") ? last.slice(0, -1).findLast(says) : undefined) ?? last.findLast(says) ?? last.at(-1) ?? hostname));
}
function nameBy(words: string[]): string {
    const i = which(words), last = (words[i] ?? "").split(/&&|\|\||[;|\n]/).at(-1)!;
    // (that's a line for a shell: what it does in the end counts)
    if (i && /\s/.test(last.trim()) && /^(-l?i?c|\/[ck]|-command)$/i.test(words[i - 1]!)) return nameBy(split(last.replace(/^\s*(?:\w+=\S*\s+)+/, "")));
    const steps = (w = ""): string[] => w.replace(/\.(m?[jt]s|cjs|py|exe|cmd|bat|ps1|sh|jar|dll|csproj)$/i, "").replace(/-\d+(\.\d+)+[-.\w]*$/, "").split(/[\\/]/).map((p) => p.replace(/^@/, "").replace(/(@|==|:)[^@]*$/, "")).filter(Boolean);
    const says = (all: string[]): string | undefined => all.map(bare).findLast((p) => p && !PLAIN.test(p) && !hasGap(p)), there = words.findIndex((w) => THERE.test(w));
    return nice(says(steps(words[i])) ?? (there < 0 ? undefined : says(steps(words[there + 1]))) ?? steps(words[i]).findLast((p) => !hasGap(p)) ?? "");
}
/** By where it is, or by what starts it. */
export const nameOf = ({ at, runs }: Pick<Said, "at" | "runs">): string => (at ? isAddress(at) ? nameAt(at) : "" : nameBy(split(runs)));
