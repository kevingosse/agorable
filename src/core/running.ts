// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the programs that assistants run on have in common, whoever made them: how they're found, started and ended, how what they do
// is said in Agorable's words, and how a question on their screen is read.

import * as cp from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import type { Behind, Gate, Launch, Place, Seen, Way } from "./harness.ts";

export const WINDOWS = process.platform === "win32";
/** In seconds: a question can wait for the user that long. */
export const A_DAY = 86_400;
/** And anything else for Agorable: what's asked while it's being replaced, or after it has crashed, is answered by the next one. */
export const A_WHILE = 900;
/** Agorable's own program, used as Node. (On Windows it's under another name, where it stays when Agorable is replaced: the app says
 *  where. See app/beside.ts) */
export const NODE = { file: process.execPath };
/** What comes with Windows, by its full path. A name alone is looked for in the folder that's worked in first, and whoever made that
 *  folder may have put something of theirs there under that name. */
export const inWindows = (...name: string[]): string => path.join(process.env.SystemRoot ?? "C:\\Windows", "System32", ...name);

// ---------- finding it, and starting it ----------

/** Where it is: in the PATH, or where installers put such things. said: a variable that says otherwise, and then it's looked for nowhere
 *  else on this computer. own: the one that Agorable has for itself. */
export function locate(name: string, said: string, more: string[] = [], own: Own | null = null): string | null {
    const told = process.env[said];
    if (told && fs.existsSync(told)) return told;
    if (told || own?.file) return own?.file ?? null;
    const names = WINDOWS ? [`${name}.exe`, `${name}.cmd`, `${name}.bat`] : [name], home = os.homedir();
    const dirs = [...(process.env.PATH ?? "").split(path.delimiter), path.join(home, ".local", "bin"), ...more, ...(WINDOWS ? [path.join(process.env.APPDATA ?? home, "npm"), path.join(process.env.LOCALAPPDATA ?? home, "Microsoft", "WinGet", "Links")] : ["/opt/homebrew/bin", "/usr/local/bin"])];
    return dirs.filter(Boolean).flatMap((d) => names.map((n) => path.join(d, n))).find((f) => fs.existsSync(f)) ?? null;
}

/** What the system is given to start. A text instead of a list is all of the line, and goes there as it is. */
export interface Run { file: string; args: string[] | string }

/** cmd.exe looks for signs of its own before anybody else reads the line, and what's after an "&" would be another command. So what
 *  has one is in quotes, and a quote in there is said twice then, or when it's without another: nothing is left open. (For a "%"
 *  there's one, and then nothing at all of a variable that's always there.) */
function forCmd(a: string): string {
    if (/^[\w#$*+\-./:?@\\]*[\w#$*+\-./:?@]$/.test(a)) return a;
    const quote = /[&|<>^()%!]/.test(a) || a.split('"').length % 2 === 0 ? '""' : '\\"';
    return `"${a.replace(/[\r\n]+/g, " ").replace(/(\\*)("|$)/g, (_, b: string, q: string) => b + b + (q && quote)).replaceAll("%", "%%cd:~,%")}"`;
}
const byCmd = (file: string, args: string[]): Run => ({ file: inWindows("cmd.exe"), args: `/d /e:ON /v:OFF /s /c "${[file, ...args].map(forCmd).join(" ")}"` });

/** What runs that: a script needs Node, and a .cmd needs cmd.exe. But what npm writes in one only says which script Node is to run,
 *  and nothing has to be in between for that. */
export function runWith(file: string, args: string[]): Run {
    if (/\.[cm]?js$/.test(file)) return { file: NODE.file, args: [file, ...args] };
    if (!/\.(cmd|bat)$/i.test(file)) return { file, args };
    let text = "";
    try { text = fs.readFileSync(file, "utf8"); } catch { /* whoever starts it is told */ }
    const dir = path.dirname(file), [, first = "", script] = /"%_prog%"([^"%\r\n]*)"%dp0%\\([^"%\r\n]+)" %\*\s*$/.exec(text) ?? [];
    const node = script ? [path.join(dir, "node.exe"), locate("node", "") ?? ""].find((f) => f.endsWith(".exe") && fs.existsSync(f)) : null;
    return node ? { file: node, args: [...first.split(/\s+/).filter(Boolean), path.join(dir, script!), ...args] } : byCmd(file, args);
}
/** The same, in a terminal. On Windows, Electron only finds the one it's started in when something else that's in there starts it.
 *  (That's so under both of its names. What's typed there is another matter: see resources/extension/node.cjs.) */
export function inTerminal(file: string, args: string[]): Run {
    const run = runWith(file, args);
    return WINDOWS && process.versions.electron && [NODE.file, process.execPath].includes(run.file) && typeof run.args !== "string" ? byCmd(run.file, run.args) : run;
}
const asIs = ({ args }: Run): { windowsHide: true; windowsVerbatimArguments: boolean } => ({ windowsHide: true, windowsVerbatimArguments: typeof args === "string" });

/** One that's spoken to on its input and its output. It leads a group of its own, where there's such a thing: it's ended with all that
 *  it has started. */
export const piped = ({ file, args, ...where }: Omit<Launch, "cwd"> & { cwd?: string }): cp.ChildProcessWithoutNullStreams => pipedAs({ ...where, ...runWith(file, args) });
/** The same, when it's known already what runs it. */
export const pipedAs = ({ file, args, cwd, env }: Run & { cwd?: string; env: Record<string, string> }): cp.ChildProcessWithoutNullStreams => cp.spawn(file, [args].flat(), { ...asIs({ file, args }), ...(cwd ? { cwd } : {}), env, stdio: ["pipe", "pipe", "pipe"], detached: !WINDOWS });
/** What it prints when it's asked something, and nothing if that goes wrong. code: what it ended with, if it did by itself. cwd: where it's asked
 *  that. Not where Agorable was started, which is often the user's home: what they've set up for themselves there would count as that of a project,
 *  and somebody who's only signed in by that as signed in everywhere. */
export function printed(file: string, args: string[], { env = {}, ms = 15_000, cwd = os.tmpdir() }: { env?: Record<string, string>; ms?: number; cwd?: string } = {}): Promise<{ ok: boolean; out: string; code: number | null }> {
    const run = runWith(file, args);
    return new Promise((done) => { cp.execFile(run.file, [run.args].flat(), { ...asIs(run), cwd, timeout: ms, maxBuffer: 8 * 1024 * 1024, env: { ...cleanEnv(), ELECTRON_RUN_AS_NODE: "1", ...env } }, (err, out) => done({ ok: !err, out, code: !err ? 0 : typeof err.code === "number" ? err.code : null })).stdin?.end(); });
}
/** Whether that version is one that already has what came with the other one. */
export const since = (is: string | null, from: string): boolean => { const a = (is ?? "").split(".").map(Number), b = from.split(".").map(Number), i = b.findIndex((n, i) => (a[i] || 0) !== n); return i < 0 || (a[i] || 0) > b[i]!; };
/** What a program is started with here, and where it is when Agorable has it for itself (see installed.ts). */
export interface Own { file: string | null; env: Record<string, string> }
/** Its version, empty when it doesn't say, or null when it doesn't even start. */
export async function versionOf(file: string, env: Record<string, string> = {}): Promise<string | null> {
    const { ok, out } = await printed(file, ["--version"], { env });
    return ok ? /\d[\d.]*/.exec(out)?.[0] ?? "" : null;
}

/** One on top of the other. On Windows, Path and PATH are the same. */
export function withEnv(env: Record<string, string>, more: Record<string, string>): Record<string, string> {
    const names = new Set(Object.keys(more).map((k) => k.toUpperCase()));
    return { ...(WINDOWS ? Object.fromEntries(Object.entries(env).filter(([k]) => !names.has(k.toUpperCase()))) : env), ...more };
}
/** What terminals leave about themselves, for what's started in them. */
const TERMINALS = /^(TERM|COLORTERM|TERM_(PROGRAM|SESSION|FEATURES).*|WT_(SESSION|PROFILE_ID)|CONEMU.*|VSCODE_.*|WAVETERM.*|KITTY_.*|ITERM_.*|WEZTERM_.*|ALACRITTY_.*|GHOSTTY_.*|ZED_TERM|TMUX.*|STY|LC_TERMINAL.*|TERMINAL_EMULATOR|TERMINUS_SUBLIME)$/i;
/** What Agorable's own say. (Started from the desktop there would be nothing, and some programs draw other signs then than those that
 *  are looked for on their screens) */
export const OURS_IS = { TERM: "xterm-256color", COLORTERM: "truecolor" };
/** What a program is started with. If Agorable was itself started from a Claude Code session, or in a terminal, those left things
 *  about themselves there, which would be wrong for another one. What the user set on purpose stays. */
export function cleanEnv(from: NodeJS.ProcessEnv = process.env): Record<string, string> {
    const theirs = (k: string): boolean => /^(CLAUDE_CODE_|CLAUDE_AGENT|CLAUDECODE$|CLAUDE_PID$|CLAUDE_EFFORT$|CLAUDE_AFK_|AI_AGENT)/i.test(k) && !/^CLAUDE_CODE_(USE_|SKIP_|OAUTH_TOKEN$|GIT_BASH_PATH$)/i.test(k);
    return Object.fromEntries(Object.entries(from).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== "ELECTRON_RUN_AS_NODE" && !TERMINALS.test(e[0]) && !(from.CLAUDECODE && theirs(e[0]))));
}
/** All that one finds around it in a terminal of Agorable's: the "agorable" command, and the way back to here. */
export function around(more: Record<string, string>, { bin, url, key }: { bin: string; url: string; key: string }): Record<string, string> {
    const env = withEnv({ ...cleanEnv(), ...OURS_IS }, more), PATH = Object.keys(env).find((k) => k.toUpperCase() === "PATH") ?? "PATH";
    env[PATH] = `${bin}${path.delimiter}${env[PATH] ?? ""}`;
    return { ...env, AGORABLE_URL: url, AGORABLE_KEY: key, AGORABLE_NODE: NODE.file };
}
/** Signing in with a program's own command for that, in a terminal and with the user. */
export const signsIn = (file: string, args: string[], { cwd, env }: Place, name = "", about = ""): Way => ({ name, about, run: { file, args, cwd, env: withEnv({ ...cleanEnv(), ...OURS_IS }, env) } });
/** For the programs whose hooks are commands: one that brings what a hook says here, and prints the answer. */
export const hookCommand = (bin: string, event: string): string => (WINDOWS ? `agorable hook ${event}` : `/bin/sh '${path.join(bin, "agorable").replaceAll("'", "'\\''")}' hook ${event}`);

// ---------- one that's spoken to on its input and its output ----------

/** Tells of one of them. (What goes wrong with it is no reason to lose those that came along with it: they may be about somebody else) */
const tell = (each: (message: string) => void, message: string): void => { try { each(message); } catch (err) { setImmediate(() => { throw err; }); } };
/** Each line that comes from there, as soon as all of it is there. rest: what's told of what comes after the last of them. (Where every
 *  message is a line, it was cut off, and it's none) */
export function byLine(from: NodeJS.ReadableStream, each: (line: string) => void, rest = each): void {
    // (a long one comes in many pieces, and they're only put together once all of them are there)
    let parts: string[] = [];
    from.setEncoding("utf8");
    from.on("data", (d: string) => {
        const all = d.split("\n"), last = all.pop()!;
        if (all.length) { all[0] = parts.join("") + all[0]; parts = []; }
        if (last) parts.push(last);
        for (const l of all) if (l.trim()) tell(each, l.trimEnd());
    }).on("end", () => { const l = parts.join("").trimEnd(); if (l) tell(rest, l); });
}
/** The same for one that puts the length of each message in front of it, as the servers of editors do. */
export function bySize(from: NodeJS.ReadableStream, each: (message: string) => void): void {
    let parts: Buffer[] = [], has = 0, needs = 0;
    from.on("data", (d: Buffer) => {
        parts.push(d);
        has += d.length;
        if (has < needs) return;   // (see byLine)
        let got = Buffer.concat(parts);
        needs = 0;
        for (let head; (head = got.indexOf("\r\n\r\n")) >= 0;) {
            const end = head + 4 + (Number(/content-length: *(\d+)/i.exec(got.toString("latin1", 0, head))?.[1]) || 0);
            if (got.length < end) { needs = end; break; }
            if (end > head + 4) tell(each, got.toString("utf8", head + 4, end));
            got = got.subarray(end);
        }
        parts = [got];
        has = got.length;
    // (what's left is no message: it may say why it has ended)
    }).on("end", () => { for (const l of Buffer.concat(parts).toString().split("\n")) if (l.trim()) tell(each, l.trimEnd()); });
}
/** What a line of a log begins with: when that was, and how bad it is. */
const LOGGED = /^\s*\d{4}-\d\d-\d\dT[\d:.]+Z?\s+(TRACE|DEBUG|INFO|WARN|ERROR)\s+/;
/** What went wrong, out of the last lines that a program printed: the error itself, and where, without what's around it. */
export function reason(lines: string[]): string {
    const mine = lines.filter((l) => (LOGGED.exec(l)?.[1] ?? "ERROR") === "ERROR" && !/^Node\.js v|\((node:|.*[\\/]node_modules[\\/])|^\s+at node:|^\s*$/.test(l)).map((l) => l.replace(LOGGED, "")), at = mine.findLastIndex((l) => /^\s*(Uncaught )?[\w.]*(Error|Exception)\b/.test(l));
    return (at < 0 ? mine.slice(-6) : mine.slice(at, at + 5)).join("\n").trim();
}
/** Once a program has ended, and all that it wrote is here. (One that has left something running in the background never closes its
 *  output: whoever waited for that would wait for as long as that runs) */
export function whenOver(child: cp.ChildProcess, then: (code: number | null) => void): void {
    let told = false;
    const over = (code: number | null): void => { if (told) return; told = true; then(code); };
    child.on("close", over).on("exit", (code) => { setTimeout(() => { if (!told) for (const s of [child.stdout, child.stderr]) s?.destroy(); over(code); }, 1000); });
}
/** Ends a program, and those it started. */
export function endAll(pid: number): void {
    if (WINDOWS) { cp.spawn(inWindows("taskkill.exe"), ["/pid", String(pid), "/t", "/f"], { windowsHide: true, stdio: "ignore" }).on("error", () => {}); return; }
    try { process.kill(-pid, "SIGKILL"); } catch { /* it ended meanwhile */ }
}

/** So much of what one of them has said has got here. */
export interface Heard { id: string; n: number }
/** One of them, wherever it's held. */
export interface Spoken {
    write(line: string): void;
    /** Nobody needs it any more. With its input closed most of them end by themselves. One that doesn't is ended, with all that it has
     *  started. */
    leave(): void;
    /** For one that goes on without Agorable: how far it was listened to. */
    heard?: Heard;
}
/** What comes from there. aside: that's on its other output, where programs say what goes wrong. why: when it's known before anybody has
 *  looked at what it said. */
export interface Hears { line(line: string, aside: boolean): void; over(code: number | null, why?: string): void }
/** How long it has to end by itself, once nobody needs it. */
const LEAVES = 2500;
/** One that was started here. sized: as in Launch. rests: it isn't listened to for a while, and waits with what it has to say. */
export function spoken(child: cp.ChildProcess, { line, over }: Hears, sized = false): Spoken & { rests(on: boolean): void; end(): void } {
    let gone = false, late: NodeJS.Timeout | undefined;
    const ends = (code: number | null, why?: string): void => { if (gone) return; gone = true; clearTimeout(late); over(code, why); }, end = (): void => { if (!gone && child.pid) endAll(child.pid); };
    // (what's still on its way once it has ended isn't much, and it's lost if nobody takes it)
    const rests = (on: boolean): void => { for (const s of [child.stdout!, child.stderr!]) if (on && child.exitCode === null && child.signalCode === null) s.pause(); else s.resume(); };
    child.on("error", (err) => ends(null, err.message)).on("exit", () => rests(false));
    whenOver(child, (code) => ends(code));
    child.stdin!.on("error", () => {});
    byLine(child.stderr!, (l) => line(l, true));
    (sized ? bySize : byLine)(child.stdout!, (l) => line(l, false));
    return {
        write: (l) => { if (child.stdin!.writable) child.stdin!.write(sized ? `Content-Length: ${Buffer.byteLength(l)}\r\n\r\n${l}` : `${l}\n`); },
        leave: () => { child.stdin!.end(); late ??= setTimeout(end, LEAVES); },
        rests, end,
    };
}

// ---------- words ----------

export type Json = Record<string, unknown>;
/** What a program has said, as far as it is what it should be. */
export const obj = (v: unknown): Json => (v && typeof v === "object" && !Array.isArray(v) ? v as Json : {}), all = (v: unknown): Json[] => (Array.isArray(v) ? v.map(obj) : []);
export const str = (v: unknown): string => (typeof v === "string" ? v : "");
export const short = (s: string, n = 80): string => { const one = s.replace(/\s+/g, " ").trim(); return one.length > n ? `${one.slice(0, n - 1)}…` : one; };
/** What nobody can see in it, or what turns the letters after it around, as it's written in code: "\u202E". (What a family of emoji is held together by
 *  does neither, and somebody who writes from right to left needs the marks that say so) */
export const unhidden = (s: string): string => s.replace(/[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFC]/.test(s) ? /[^\P{Cf}\u061C\u200C-\u200F]|[^\P{Cc}\t\n\r]/gu : /[^\P{Cf}\u200C\u200D]|[^\P{Cc}\t\n\r]/gu, (c) => { const is = c.codePointAt(0)!.toString(16).toUpperCase(); return is.length > 4 ? `\\u{${is}}` : `\\u${is.padStart(4, "0")}`; });
export const base = (file: string): string => file.split(/[\\/]/).pop() ?? file;
/** Of what it's doing: whoever shows that has room for a line, or for all of it. */
export const WHOLE = 400;
const LONG = 20_000, some = (s: string): string => (s.length > LONG ? `${s.slice(0, LONG)}\n(and ${s.length - LONG} more characters)` : s);

/** What one has left in the background when its turn is over, and what it has set for later itself, the way Claude Code and Grok
 *  tell it. */
export function behind(tasks: unknown, timers: unknown): Behind[] {
    const all = (v: unknown): Record<string, unknown>[] => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") : []);
    const when = (t: Record<string, unknown>): string => { const d = new Date(Number(t.next_fire_at)); return Number(t.next_fire_at) ? `at ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}` : /^(every|in|at) /.test(str(t.schedule)) ? str(t.schedule) : "later"; };
    return [
        ...all(tasks).filter((t) => !/^(completed|failed|killed|stopped)$/.test(str(t.status))).map((t) => {
            const about = str(t.description), command = str(t.command) || (t.type === "monitor" ? about : "");
            return { id: str(t.id), what: about && about !== command ? short(about, WHOLE) : command ? `\`${short(command, WHOLE)}\`` : "" };
        }),
        ...all(timers).map((t) => ({ id: str(t.id), what: `something ${when(t)}`, keeps: true })),
    ];
}

/** Something that a program does with one of its tools. Each has names of its own for those. */
export type Act = Does & {
    /** What that tool was given besides, and that nothing here has words for (see besides). */
    also?: string;
};
type Does =
    /** about: what it says about it itself. free: outside of the sandbox that its commands run in otherwise. */
    | { does: "run"; command: string; about?: string; free?: boolean }
    | { does: "read"; file: string }
    /** before: empty, or left out, when the file is new or all of it changes. */
    | { does: "write"; file: string; before?: string; after?: string; whole?: boolean }
    /** where: which folder, and which files in there. None: where it works. */
    | { does: "find"; what: string; where?: string }
    | { does: "search"; what: string }
    | { does: "page"; url: string }
    /** It has somebody help. told: what that one is told to do. */
    | { does: "help"; about: string; told: string }
    | { does: "use"; tool: string; input: unknown }
    /** Agorable's own tools: what they do is seen anyway. Or something that only concerns itself. */
    | { does: "nothing" };

/** All that a tool was given, but for what's said already, or what changes nothing for anybody. The user says yes to all of it, and
 *  another version of the program may bring something that matters, and that nobody here has heard of. */
export const besides = (input: Record<string, unknown>, said: string[]): string => Object.entries(input).filter(([k, v]) => !said.includes(k) && v !== false && v !== "" && v != null).map(([k, v]) => `${k}: ${typeof v === "string" ? v : JSON.stringify(v)}`).join("\n");

/** What it's doing, in a few words, or null when that's nobody's business. */
export function doing(a: Act): string | null {
    switch (a.does) {
        case "run": return a.about ? short(a.about, WHOLE) : `Running \`${short(a.command, WHOLE)}\``;
        case "read": return `Reading ${base(a.file)}`;
        case "write": return `Writing in ${base(a.file)}`;
        case "find": return `Looking for \`${short(a.what, WHOLE)}\``;
        case "search": return `Searching the web for “${short(a.what, WHOLE)}”`;
        case "page": { let host = a.url; try { host = new URL(a.url).hostname; } catch { /* as it is */ } return `Reading a page of ${short(host, 50)}`; }
        case "help": return a.about ? `Having somebody help: ${short(a.about, WHOLE)}` : "Having somebody help";
        case "use": return `Using ${a.tool}`;
        case "nothing": return null;
    }
}
/** What the user is shown when it asks whether it may: all that a yes is about. If there's too much of it, that's said. */
export function asking(a: Act): Seen {
    const all = (...parts: (string | undefined)[]): string => some(parts.filter(Boolean).join("\n"));
    switch (a.does) {
        case "run": return { what: a.free ? "Run a command outside of its sandbox" : "Run a command", detail: all(a.command, a.also) };
        case "read": return { what: "Read a file", detail: all(a.file, a.also) };
        case "write": return { what: a.whole ? "Write a file" : "Change a file", detail: all(a.file, a.also), change: { before: some(a.before ?? ""), after: some(a.after ?? "") } };
        case "find": return { what: "Look through files", detail: all(a.where ? `${a.what} in ${a.where}` : a.what, a.also) };
        case "search": return { what: "Search the web", detail: all(a.what, a.also) };
        case "page": return { what: "Read a web page", detail: all(a.url, a.also) };
        case "help": return { what: "Have somebody help", detail: all(a.about, a.told, a.also) };
        case "use": { const one = JSON.stringify(a.input ?? {}); return { what: `Use ${a.tool}`, detail: some(one.length > 100 ? JSON.stringify(a.input, null, 2) : one) }; }
        case "nothing": return { what: "Use a tool of Agorable's", detail: "" };
    }
}

/** The same in one piece, for the one who has wanted that and is told that it was a no. */
export const inShort = ({ what, detail }: Seen): string => `${what}: ${detail.length > 600 ? `${detail.slice(0, 600)}…` : detail}`;

// ---------- a patch ----------

/** What happens to one file. diff: all of it when it's new, or else what changes, with what's around that. */
export interface Change { path: string; kind: { type: "add" | "delete" | "update"; move_path?: string | null }; diff: string }

/** One side of a change: the lines that go, or those that come, with what's around them. */
function side({ kind, diff }: Change, sign: "-" | "+"): string {
    if (kind.type !== "update") return (kind.type === "add") === (sign === "+") ? diff.replace(/\n$/, "") : "";
    return diff.split("\n").filter((l) => l && !l.startsWith(sign === "-" ? "+" : "-") && !l.startsWith("\\")).flatMap((l, i) => (l.startsWith("@@") ? (i ? ["…"] : []) : [l.slice(1)])).join("\n");
}
export function changing(all: Change[]): Seen {
    const name = (c: Change): string => (c.kind.move_path ? `${c.path}\nto ${c.kind.move_path}` : c.path), [one] = all, sides = (sign: "-" | "+"): string => all.map((c) => (all.length > 1 ? `${base(c.path)}:\n${side(c, sign)}` : side(c, sign))).join("\n\n");
    const seen = asking({ does: "write", file: all.map(name).join("\n"), before: sides("-"), after: sides("+") });
    return { ...seen, what: all.length > 1 ? `Change ${all.length} files` : one?.kind.type === "add" ? "Write a file" : one?.kind.type === "delete" ? "Delete a file" : one?.kind.move_path ? "Move a file" : "Change a file" };
}

// ---------- its screen ----------

export interface Menu { text: string; options: string[]; at: number }

/** A menu on its screen: what's above it, its options, and where the cursor is. cursor: the signs that one can be. foot: what's written
 *  under a menu, and nowhere else. */
export function menu(screen: string, cursor: string, foot: RegExp): Menu | null {
    const lines = screen.split("\n").map((l) => l.replace(/[│┃|]\s*$/, "").replace(/^\s*[│┃|](?= )/, " ").trimEnd()), first = new RegExp(`^\\s*[${cursor}] +(?=\\S)`), sign = new RegExp(`^(\\s*)[${cursor}](?= )`);
    const end = lines.findLastIndex((l) => foot.test(l));
    // (a real one is the last thing there: a menu in what was said has the box under it)
    if (end < 0 || lines.slice(end + 1).filter((l) => l.replace(/[\s─╰╯━]/g, "")).length > 1) return null;
    const on = lines.findLastIndex((l, i) => i < end && first.test(l)), line = /^\s*[─━═▔╭]{10,}/;
    // (what's above a line across the screen isn't what it asks now, but what was said before)
    if (on < 0 || lines.slice(on, end).some((l) => line.test(l))) return null;
    const bare = (l: string): string => l.replace(sign, "$1 "), col = first.exec(lines[on]!)![0].length, option = (l: string): boolean => bare(l).search(/\S/) === col, inside = (l: string): boolean => !l || bare(l).search(/\S/) >= col;
    let top = on, last = on, at: number[] = [];
    const numbers = lines.map((l) => (option(l) ? Number(/^\s*(\d+)[.)] /.exec(bare(l))?.[1] ?? 0) : 0)), its = numbers[on]!;
    if (its) {
        // (they're numbered: what's between two of them is the rest of a long one, wherever that starts)
        at = [on];
        for (let n = its - 1, i = on - 1; n > 0 && i >= 0; i--) if (numbers[i] === n) { at.unshift(i); n--; }
        for (let n = its + 1, i = on + 1; i < end; i++) if (numbers[i] === n) { at.push(i); n++; }
        top = at[0]!;
        last = end - 1;
    } else {
        while (top > 0 && inside(lines[top - 1]!) && (lines[top - 1] || (top > 1 && lines[top - 2] && inside(lines[top - 2]!)))) top--;
        while (last + 1 < end && inside(lines[last + 1]!)) last++;
        at = lines.slice(top, last + 1).flatMap((l, i) => (l && option(l) ? [top + i] : []));
    }
    if (at.length < 2) return null;
    // (what's further to the right explains an option, and what's further to the left is the rest of it)
    const whole = at.map((i, k) => [bare(lines[i]!), ...lines.slice(i + 1, at[k + 1] ?? last + 1).filter((l) => l && l.search(/\S/) < col)].map((l) => l.trim()).join(" "));
    const text = lines.slice(0, top).map((l) => l.replace(/^[\s─╭╮╰╯━═▔]+|[─╭╮╰╯━═▔]+$/g, ""));
    // (what was on the screen before the question, if a line was drawn between them)
    const from = lines.slice(0, top).findLastIndex((l) => line.test(l));
    return { text: text.slice(from + 1).join("\n").replace(/\n{3,}/g, "\n\n").trim(), options: whole.map((o) => o.replace(/^\d+[.)]\s+/, "")), at: at.indexOf(on) };
}

/** Text as it can be typed: without what a terminal takes for colours or for keys, which comes along when something was copied out of
 *  one, and without halves of a character. */
export const plain = (s: string): string => s.toWellFormed().replace(/\x1b(\[[0-?]*[ -/]*[@-~]|\][^\x07\x1b\n]*(\x07|\x1b\\)|[()][0-9A-Z]|[=>78])?/g, "").replace(/\r\n?/g, "\n").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f]/g, "");

/** Text for a terminal, all of it at once: a new line in there isn't an Enter, and nothing is taken for a key. */
export const paste = (s: string): string => `\x1b[200~${s}\x1b[201~`;

/** What somebody has begun to type, after some more keys. (Where they are in it isn't followed: that would take the whole of its
 *  box, and all that counts is whether anything is in there) */
export function typing(was: string, keys: string): string {
    let now = was;
    for (const [key, pasted] of keys.matchAll(/\x1b\[200~([\s\S]*?)(?:\x1b\[201~|$)|\x1b\[[0-?]*[ -/]*[@-~]|\x1bO[\s\S]|\x1b[\s\S]|[\s\S]/gu)) {
        if (pasted !== undefined) now += pasted;
        else if (key === "\x1b\r" || key === "\x1b\n" || key === "\n") now += "\n";
        else if (["\r", "\x03", "\x15", "\x1b"].includes(key)) now = "";
        else if (key === "\x7f" || key === "\b") now = now.replace(/[\s\S]$/u, "");
        else if (key === "\x17" || key === "\x1b\x7f") now = now.replace(/\S*\s*$/, "");
        else if (key >= " " && !key.startsWith("\x1b")) now += key;
    }
    return now;
}

/** What programs write around what they ask about: whole lines, and what a line begins with. */
const AROUND = /^(do you want to (run this command|allow this)\?|requesting permission for:|run this command\?|(allow creation of|accept) this file( edit)?\?|shift\+tab to .*|[↑↓] \d+ .*)$/i, BEFORE = /^(do you want to (create|update|edit|delete|move|rename|overwrite)|allow (edit|write|read|fetch)( to|:)?|start subagent) +/i;
/** What it's about, line by line. (In a change, each line has its number and a sign in front. One with a number only is what's
 *  around it in the file) */
const aboutWhat = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter((l) => !AROUND.test(l) && !/^\d+(\s+(?![+-]).*)?$/.test(l)).map((l) => l.replace(BEFORE, "").replace(/^\d+\s+[+-]\s{0,3}/, "").replace(/\s\+\d+ -\d+$/, "").replace(/[?…]+$/, "").replace(/^["“](.*)["”]$/, "$1").trim()).filter(Boolean);

/** A menu that asks whether it may do something: which answer is yes, which is no, and which is yes until it goes to sleep. Some
 *  answers would be kept in the program's own settings: those are for the user to pick there, and Agorable doesn't. */
export function mayIt({ text, options, at }: Menu): Gate {
    const find = (is: RegExp, not: RegExp): number => options.findIndex((o) => is.test(o) && !not.test(o)), more = /\b(always|never|again|remember|persist|session|conversation|allow edits)\b/i;
    const yes = find(/^yes\b/i, more), no = find(/^no\b/i, more), always = find(/^yes\b.*\bthis (session|conversation)\b/i, /persist|anything/i);
    return yes >= 0 && no >= 0 ? { what: "tool", detail: text, options, at, means: { yes, no, always }, about: aboutWhat(text) } : { what: "other", detail: text, options, at };
}
/** The folder that a question of trust is about. */
export const folderIn = (text: string): string => text.split("\n").map((l) => l.trim()).find((l) => /^([A-Za-z]:[\\/]|[~/]|\\\\)/.test(l)) ?? "";

/** Where that is in the end, whatever links lead there, also when it isn't there yet. Nowhere ("") when that can't be known. */
export function really(file: string): string {
    const at = path.resolve(file), up = path.dirname(at);
    try { return fs.realpathSync.native(at); } catch { /* it isn't there yet, or it's a link to something that isn't */ }
    try { if (fs.lstatSync(at, { throwIfNoEntry: false })?.isSymbolicLink()) return ""; } catch { return ""; }
    if (up === at) return at;
    const there = really(up);
    return there && path.join(there, path.basename(at));
}
/** Whether a name is one of those that are meant with a "*" or a "?" in them. (However many there are, this doesn't take long) */
function fits(name: string, like: string): boolean {
    let n = 0, l = 0, star = -1, from = 0;
    while (n < name.length) {
        if (like[l] === "*") { star = l++; from = n; } else if (like[l] === "?" || like[l] === name[n]) { l++; n++; } else if (star >= 0) { l = star + 1; n = ++from; } else return false;
    }
    while (like[l] === "*") l++;
    return l === like.length;
}
/** One letter out of several, and what else may be in a name in some shells and isn't read here: then the rest may be anything. */
const ONE = /\[[!^]?[^[\]!^][^[\]]*\]/g, MORE = WINDOWS ? /\[[\s\S]*/ : /[[(][\s\S]*/;
/** All that a word in a command may be the name of, seen from a folder, as far as there's anything by that name. With a "*" in it, or
 *  something like that, it's whatever fits. Of those that are in one folder there's only that folder, and the links among them. Null:
 *  that can't be known, or not by then. */
export function meant(word: string, from: string, until = Infinity): string[] | null {
    // (on Windows, "link/.." is where that link is. Elsewhere it's next to where that leads)
    const at = WINDOWS ? path.resolve(from, word) : path.isAbsolute(word) ? word : `${from}/${word}`, { root } = path.parse(at), parts = at.slice(root.length).split(WINDOWS ? "\\" : "/"), up = (d: string): string => path.dirname(really(d) || d);
    // (looking for something on another computer already tells that one who's asking. And "**" goes further down in some shells)
    if (WINDOWS ? at.startsWith("\\\\") && root !== path.parse(from).root || /^[\\/]\?/.test(word) : word.includes("**")) return null;
    let all = [root];
    for (const [i, part] of parts.entries()) {
        // (Windows doesn't look at dots behind a name)
        const name = WINDOWS ? part.replace(/(?<=[^. ])[. ]+$/, "") : part, like = name.replace(ONE, "?").replace(MORE, "*").toLowerCase(), last = i === parts.length - 1;
        if (!/[*?]/.test(like)) { all = [...new Set(all.map((d) => (name === ".." ? up(d) : path.join(d, name))))]; continue; }
        all = [...new Set(all.flatMap((d) => {
            let its: fs.Dirent[] = [];
            try { its = Date.now() > until ? [] : fs.readdirSync(d, { withFileTypes: true }).filter((e) => fits(e.name.toLowerCase(), like)); } catch { /* then there's nothing in there */ }
            return [path.join(d, name), ...(last && its.length ? [d] : []), ...(!WINDOWS && like.startsWith(".") && fits("..", like) ? [up(d)] : []), ...its.filter((e) => e.isSymbolicLink() || !last && e.isDirectory()).map((e) => path.join(d, e.name))];
        }))];
        if (all.length > 200 || Date.now() > until) return null;
    }
    return all.filter((f) => { try { return !!fs.lstatSync(f, { throwIfNoEntry: false }); } catch { return false; } });
}
/** Whether one may end up where it may not, when it goes through all of these folders and wherever the links in there lead. If there's too much
 *  of that to know it soon, it may. */
export async function leadsOut(folders: string[], may: (file: string) => boolean, ms = 3000): Promise<boolean> {
    const until = Date.now() + ms, left = [...new Set(folders)], all = left.map(itself);
    while (left.length) {
        const found = await Promise.all(left.splice(0, 32).map(async (d) => Promise.all((await fs.promises.readdir(d, { withFileTypes: true }).catch(() => [])).filter((e) => e.isDirectory() || e.isSymbolicLink()).map(async (e) => {
            const at = path.join(d, e.name);
            return { at, to: e.isSymbolicLink() ? await fs.promises.realpath(at).catch(() => "") : null };
        }))));
        for (const { at, to } of found.flat()) {
            if (to && all.some((d) => to === d || within(to, d))) continue;
            if (to !== null && (!to || all.length > 100 || !may(to))) return true;
            left.push(to ?? at);
            if (to) all.push(to);
        }
        if (Date.now() > until) return true;
    }
    return false;
}
/** All the names of these folders. Some programs work in the place that a link leads to, and a rule only says yes by the name that's in
 *  it. */
export const names = (dirs: string[]): string[] => [...new Set(dirs.flatMap((d) => [d, really(d) || d]))];
/** Whether a file is in a folder, going by what their paths say. */
export function within(file: string, folder: string): boolean {
    const on = path.relative(folder, file);
    return !!on && on.split(path.sep)[0] !== ".." && !path.isAbsolute(on);
}

const itself = (folder: string): string => really(folder) || path.resolve(folder);
/** The same, wherever links lead. The folder isn't in itself. */
export const isIn = (file: string, folder: string): boolean => { const at = really(file); return !!at && within(at, itself(folder)); };
/** Whether it's that one, or in there. */
export const isOrIn = (file: string, folder: string): boolean => { const at = really(file); return !!at && (within(at, itself(folder)) || !path.relative(at, itself(folder))); };

// What programs go by in the folder where they work: what they run by themselves, and what they may do. Whoever can write that can do
// anything the next time, so writing in a folder without asking never means those. Where a program has to be told by name, it's
// these. Where Agorable is asked each time, it's anything that's hidden there: there are always more of them.
const SETUP = [".git", ".mcp.json", ".claude", ".codex", ".agents", ".gemini", ".grok", ".copilot", ".cursor", ".vscode", ".idea", ".husky", ".envrc", ".github/hooks", ".github/mcp.json", ".github/copilot"];
export const setupIn = (...dirs: string[]): string[] => [...new Set(dirs)].flatMap((d) => SETUP.map((f) => path.join(d, f)));
/** Whether that's a folder, or could be one: then what's in there needs a rule of its own. (Each of them makes a command line longer,
 *  and cmd.exe takes no more than 8191 letters) */
export const mayHold = (file: string): boolean => !/\.(jsonl?|md|toml)$/i.test(file);
const HARMLESS = /^\.(git(ignore|keep|attributes)|(docker|npm|eslint|prettier)ignore|editorconfig|keep|nojekyll)$/i;
function setsUp(file: string, folder: string): boolean {
    const parts = path.relative(itself(folder), really(file) || path.resolve(file)).split(path.sep);
    // (on Windows, one file has more names than the one that shows)
    return parts.some((p, i) => (p.startsWith(".") && !(i === parts.length - 1 && HARMLESS.test(p))) || /~\d|:|[. ]$/.test(p));
}
/** Whether it may write there without asking. */
export const isFree = (file: string, folders: string[]): boolean => folders.some((d) => isIn(file, d) && !setsUp(file, d));
/** The same, for a hook that has it ask. A program goes by the name of a folder where it may write, and in there may be a link that
 *  leads anywhere else, or what other programs go by. */
export const strays = (file: string, folders: string[]): boolean => !isFree(file, folders) && folders.some((d) => within(file, d) || within(file, itself(d)));
/** Those folders, in the address of a hook, and out of what it gets. */
export const freeIn = (folders: string[]): string => `free=${encodeURIComponent(JSON.stringify(folders))}`;
export function freeOf(body: Record<string, unknown>): string[] {
    try { const all: unknown = JSON.parse(str(body.free)); return Array.isArray(all) ? all.map(String) : []; } catch { return []; }
}

/** The repository that a folder is in, whichever of its worktrees that is, or the folder itself. */
export function repository(folder: string): string {
    for (let at = path.resolve(folder); ; at = path.dirname(at)) {
        const git = path.join(at, ".git");
        try {
            if (fs.statSync(git).isDirectory()) return at;
            const main = /^gitdir: (.+)[\\/]\.git[\\/]worktrees[\\/]/.exec(fs.readFileSync(git, "utf8"))?.[1];
            return main ? path.resolve(at, main) : at;
        } catch { /* further up */ }
        if (path.dirname(at) === at) return path.resolve(folder);
    }
}

/** What a program was set to, in a file of its own. There may be comments in it. */
export function settingsIn(file: string): Record<string, unknown> {
    try { return (JSON.parse(fs.readFileSync(file, "utf8").replace(/^\uFEFF/, "").replace(/^\s*\/\/.*$/gm, "")) ?? {}) as Record<string, unknown>; } catch { return {}; }
}
/** Where an organization sets what holds for Claude Code on all of its computers. (Others read that, too) */
export const MANAGED = path.join(WINDOWS ? path.join(process.env.ProgramFiles ?? "C:\\Program Files", "ClaudeCode") : process.platform === "darwin" ? "/Library/Application Support/ClaudeCode" : "/etc/claude-code", "managed-settings.json");

/** For one task: what's there to start, when it isn't. */
export function there(program: string | null, name: string): string {
    if (!program) throw new Error(`${name} isn't on this computer.`);
    return program;
}
