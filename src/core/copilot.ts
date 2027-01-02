// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// GitHub Copilot CLI. The user's own, as it is, signed in by themselves. Agorable only starts it, and speaks with it on its input and its
// output, the way GitHub's own SDK does: in JSON, with the length of each message in front of it. (What that SDK has started ends when
// whoever uses it goes away, and here it has to go on while Agorable is replaced: see keeper.ts. So it isn't used)
//
// All that it does is told there, and all that's Agorable's is in what's asked for when a conversation begins: nothing is written
// anywhere. Some of it isn't what one would think, and that's what most of this file is about:
//
//   - its options about what it may do, and with which tools, only count in its terminal, and nothing says so. So what the user has put
//     on the card is said in another way, or it can't be used (see said);
//   - a rule that says no holds at every level, by any name that a file has. One that says yes goes by the name alone, and a link in a
//     folder may lead anywhere. So where its own judge decides, a hook has it ask about those. That hook never says yes, as this would
//     go past all the rules;
//   - it reads a message as soon as it comes, also while it works. What it hasn't read when it's stopped is lost;
//   - it begins some turns by itself, when something has ended in the background;
//   - its own commands aren't messages. Each has an answer, and with some of them that's what its model has to do.

import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import { decided, HELLO, notThere, questions, Refused, served, Wire } from "./acp.ts";
import type { Around, Ears, Message } from "./acp.ts";
import { linesOf, Story } from "./handover.ts";
import type { Behind, Harness, Joined, Link, Past, Place, Report, Seen, Start } from "./harness.ts";
import { isSmall } from "./sources.ts";
import type { Lent } from "./sources.ts";
import { all, around, asking, behind, besides, changing, cleanEnv, doing, isFree, isOrIn, leadsOut, locate, mayHold, meant, names, obj, piped, printed, setupIn, short, signsIn, spoken, str, strays, there, WINDOWS, withEnv } from "./running.ts";
import type { Act, Change, Json } from "./running.ts";
import { WITHOUT } from "./words.ts";

const NAME = "GitHub Copilot CLI";
let program: string | null = null;

/** What starts it that way. */
const TALKS = ["--headless", "--stdio", "--no-auto-update"];
/** What Agorable is called there, and so are its tools, and the models that it lends. */
const OUR = "agorable";
/** How much it asks. In "manual" that's about everything, and Agorable knows what nobody has to be asked about: see asks. */
const MODES: Record<Permissions, string> = { auto: "assisted", edits: "manual", ask: "manual", never: "allow-all" };

const list = (v: unknown): string[] => (Array.isArray(v) ? v.map(String) : []);
/** What's wrong, without what it has in front of that. */
const plainly = (why: string): string => why.replace(/^Request [\w.]+ failed with message: /, "").replace(/^Failed to get response from the AI model; [\s\S]*? Last error: /, "");

// ---------- its rules ----------

/** argument: which of those. Null: all of them. */
interface Rule { kind: string; argument: string | null }
/** About a file, or about all that's in a folder (**). Some letters mean something else there: a "?" is any one letter. */
const rule = (kind: "read" | "write", file: string, all = false): Rule => ({ kind, argument: `${file.replace(/[()[\]{}!*?]/g, "?")}${all ? `${path.sep}**` : ""}` });
const about = (kind: "read" | "write", files: string[]): Rule[] => files.flatMap((f) => [rule(kind, f), ...(mayHold(f) ? [rule(kind, f, true)] : [])]);
/** The same, as it's written in an option. */
const written = ({ kind, argument }: Rule): string => (argument === null ? kind : `${kind}(${argument})`);
const asRule = (text: string): Rule => { const [, kind = text, argument = null] = /^([^()]+)\(([\s\S]*)\)$/.exec(text) ?? []; return { kind, argument }; };

// ---------- what it does ----------

/** What a patch does, file by file. (Some of its models change files with that, and others have a tool for each kind of change) */
export function patched(text: string, cwd: string): Change[] {
    const all: Change[] = [], at = (file: string): string => (path.isAbsolute(file) || !cwd ? file : path.join(cwd, file));
    for (const line of text.replace(/^\*\*\* End Patch[\s\S]*/m, "").replace(/\n$/, "").split("\n")) {
        const [, does, file] = /^\*\*\* (Add File|Update File|Delete File|Move to): (.+?)\s*$/.exec(line) ?? [], last = all.at(-1);
        if (does === "Move to") { if (last) last.kind.move_path = at(file!); continue; }
        if (does) { all.push({ path: at(file!), kind: { type: does === "Add File" ? "add" : does === "Delete File" ? "delete" : "update" }, diff: "" }); continue; }
        if (last && !/^\*\*\* /.test(line)) last.diff += `${last.kind.type === "add" ? line.replace(/^\+/, "") : line}\n`;
    }
    return all;
}

/** What it gives its tools, and that's either said already or changes nothing for anybody. */
const SAID = ["command", "description", "shellId", "mode", "initial_wait", "requestSandboxBypass", "path", "paths", "file_text", "old_str", "new_str", "view_range", "forceReadLargeFiles", "pattern", "output_mode", "-i", "-A", "-B", "-C", "-n", "head_limit", "multiline", "query", "url", "max_length", "start_index", "raw",
    "prompt", "name", "agent_type", "thoroughness", "details", "timeout"];
/** What only concerns itself: its notes, its earlier sessions, those that help it. */
const QUIET = /^((read|stop|list)_(powershell|bash)|(read|list|stop)_agents?|sql|session_\w+|update_todo|report_intent|skill|get_context_remaining|new_context|tool_search_tool|fetch_copilot_cli_documentation|read_memories)$/;
/** Something that it does with one of its tools. server: whose that is, when it isn't its own. by: who helps it, when it's theirs. said:
 *  what it was answered when it asked. */
interface Call { name: string; server: string; input: unknown; by: string; said?: "yes" | "no" }
/** The same, in Agorable's words. */
function act({ name, server, input }: Call): Act {
    const a = typeof input === "string" ? { it: input } : obj(input), file = str(a.path), also = besides(a, SAID), where = (Array.isArray(a.paths) ? a.paths.map(String).join(", ") : str(a.paths)) || file, tool = name.replaceAll("_", " ");
    if (server === OUR || !server && QUIET.test(name)) return { does: "nothing" };
    if (server) return { does: "use", tool: `${server}: ${tool}`, input: a };
    switch (name) {
        case "powershell": case "bash": return { does: "run", command: str(a.command), about: str(a.description), free: a.requestSandboxBypass === true, also };
        case "view": return { does: "read", file, also };
        case "create": return { does: "write", file, whole: true, after: str(a.file_text), also };
        case "edit": return { does: "write", file, before: str(a.old_str), after: str(a.new_str), also };
        case "rg": case "grep": case "glob": return { does: "find", what: str(a.pattern), where, also };
        case "search_code_subagent": return { does: "find", what: str(a.query), also };
        case "web_search": return { does: "search", what: str(a.query), also };
        case "web_fetch": return { does: "page", url: str(a.url), also };
        case "task": return { does: "help", about: str(a.description), told: str(a.prompt), also };
        default: return { does: "use", tool, input: a };
    }
}
/** The same: in a few words, all that a yes would be about, and the files that it changes or looks at. */
interface Told { what: string | null; seen: Seen; writes: string[]; reads: string[] }
function tells(c: Call, cwd: string): Told {
    const patch = c.name === "apply_patch" && !c.server ? patched(typeof c.input === "string" ? c.input : str(obj(c.input).input), cwd) : [];
    if (patch.length) return { what: patch.length > 1 ? `Writing in ${patch.length} files` : doing({ does: "write", file: patch[0]!.path }), seen: changing(patch), writes: patch.flatMap((c) => [c.path, ...(c.kind.move_path ? [c.kind.move_path] : [])]), reads: [] };
    const a = act(c), file = (does: Act["does"]): string[] => (a.does === does && "file" in a ? [path.resolve(cwd, a.file)] : []);
    return { what: doing(a), seen: asking(a.does === "nothing" ? { does: "use", tool: c.name.replaceAll("_", " "), input: c.input } : a), writes: file("write"), reads: file("read") };
}
/** What its question is about, by what it says there. */
function asked({ kind, ...p }: Json, by: string): Call {
    const [name, input] = kind === "commands" ? ["bash", { command: p.fullCommandText }] : kind === "write" ? ["create", { path: p.fileName, file_text: p.newFileContents ?? p.diff }] : kind === "read" ? ["view", { path: p.path }] : kind === "url" ? ["web_fetch", { url: p.url }]
        : [str(p.toolName) || str(kind), p.args ?? p.toolArgs ?? p];
    return { name, server: str(p.serverName), input, by };
}

const WHY: Record<string, string> = {
    quota: "Your plan's limit is reached for now.",
    rate_limit: "That was too much at once. Try again in a moment.",
    context_limit: "This conversation is too long for the model it runs on.",
    capacity: "GitHub's servers have too much to do. Try again in a moment.",
};
/** Why a turn came to nothing. lent: its model isn't on the user's plan, so it has nothing to do with who's signed in. */
function failed(d: Json, lent = false): Extract<Report, { is: "failed" }> {
    const kind = str(d.errorType);
    return kind === "authentication" && !lent ? { is: "failed", why: `Not signed in to ${NAME}.`, out: true } : { is: "failed", why: WHY[kind] ?? (short(plainly(str(d.message)), 240) || "Something went wrong.") };
}
/** (Some of what goes wrong has nothing to do with what it was asked) */
const isAside = (d: Json): boolean => /trust|plugin|mcp|hook/i.test(str(d.errorType));
/** Why it didn't get to do something, out of what its model is told. */
const blockedBy = (said: string): string => {
    const [, rules, hook] = /^Permission to run this tool was denied due to the following rules: ([\s\S]+)$|^Denied by \w+ hook: ([\s\S]+)$/.exec(said) ?? [];
    return rules ? `One of its rules says no to that: ${short(rules.replaceAll("`", ""), 200)}.` : hook ? `One of its hooks says no to that: ${short(hook, 200)}` : short(said, 300) || "It isn't allowed to.";
};

// ---------- joining it ----------

/** What was written to it, until it has read that. sent: it has it, by that id once it has said so. command: it's one of its own, with what
 *  comes after it. told: that's what one of those has made of it, and it's part of the same turn. */
interface Put { text: string; sent: boolean; id?: string; others?: true; command?: string; input?: string; told?: true }
/** All that's known of one that runs. It's written down as JSON for the next Agorable, that may go on with it. */
interface It {
    s: Around;
    lent: boolean;
    talk: string;
    /** What it may do without asking, and what it may not at all. later: what it may as well once it's known that Agorable's hook is asked
     *  (somebody may have turned those off). */
    may: Rule[];
    not: Rule[];
    later: Rule[] | null;
    /** Whether it's at something, which turn that is, the message that it's writing, and what's in it. */
    busy: boolean;
    turn: number;
    saying: string;
    last: string;
    /** It was told to stop. */
    halted: boolean;
    /** What went wrong, until its turn is over. */
    wrong: Json | null;
    put: Put[];
    /** The number under which one of its own commands is answered, while it's at that. */
    at: number | null;
    /** A turn that's over, until it's known what it has left going. What's told after that waits. */
    over: { stopped: boolean } | null;
    held: Message[];
    calls: Record<string, Call>;
    /** What it has asked for didn't get there, and it tries again. */
    again: boolean;
    /** Those who help it, and what each of them is there for. */
    helpers: Record<string, string>;
    /** What it has left going, and what it's told when something of that has ended. */
    left: Behind[];
    noted: string;
    asked: Message[];
}
/** start: starts it, or finds the one that has gone on. at: how it was started. */
interface Now { start(hear: (m: Message) => void): Wire; ears: Ears; at: Place }

/** Commands that only look at something, and those that only go through what another one gives them. */
const LOOKS = /^(get-content|gc|cat|type|get-childitem|gci|ls|dir|get-item|gi|test-path|resolve-path|get-filehash|get-location|gl|pwd|get-date|get-command|gcm|which|write-(output|host)|echo|start-sleep|sleep|stat|du|basename|dirname|realpath)$/i;
const SIFTS = /^(select(-object|-string)?|sls|sort(-object)?|group(-object)?|measure(-object)?|where(-object)?|\?|get-unique|format-(table|list|wide)|f[tlw]|out-string|convert(from|to)-json|head|tail|wc|cut|tr|grep|rg|findstr)$/i;
/** What git does with what's in the folder, and nothing else. (Some of the rest goes to another computer) */
const IN_GIT = /^(status|diff|log|show|branch|tag|blame|reflog|stash|grep|ls-files|ls-tree|rev-parse|rev-list|merge-base|describe|shortlog|show-ref|for-each-ref|cat-file)( |$)|^(remote( -v)?|--version)$/;
/** What has some of them do more than that: start a program, write a file, or go by a list of names that's in one. (What begins with two dashes
 *  can be cut short) */
const MORE: Record<string, RegExp> = { rg: /^-([a-zA-Z]*z|-(pre|hos|sea))/, git: /^-(O|-(ou|op))/, wc: /^--f/, du: /^--f/, ...(WINDOWS ? {} : { sort: /^-([a-zA-Z\d.,]*[oT]|-(o|co|t|fil))/ }) };
/** What takes a command somewhere else. Without a place, that isn't where it was (and it's told here as if it were). */
const GOES = /^(cd|chdir|sl|set-location|pushd|push-location)$/i;
/** What stands for something else, and only whatever runs the command knows for what. (For PowerShell, a dash, a quote or a space can also be one
 *  of those that are only used in print) */
const STANDS = WINDOWS ? /[$`{}\x85\u2013-\u2015\u2018-\u201f]|[^\S \t\r\n]|@['"]|(?<![\w^@])~|:\/\// : /[$`{}\\]|(?<![\w^@])~|:\/\/|[<>]\(/;
/** Whether a part of a command is one of those, word by word. given: it gets something from the part before it. Then it may take that for the
 *  name of a file, and nobody knows which one that would be. */
function isKnown([name = "", ...words]: string[], given: boolean): boolean {
    if (name !== "git" && words.some((w) => /^[\w.\\]{2,}:|%/.test(w)) || words.some((w) => MORE[name.toLowerCase()]?.test(w))) return false;
    if (given || SIFTS.test(name)) return SIFTS.test(name) || !WINDOWS && name === "cat" && !words.length;
    return name === "git" ? IN_GIT.test(words.join(" ").replace(/^(--no-pager|-P) /, "")) : LOOKS.test(name) || GOES.test(name) && words.length === 1 && /^[^-+]/.test(words[0]!);
}
/** The folders where a part of a command goes wherever the links in there lead: from the one that it's run in, and from those that it names. at:
 *  what there is by such a name. */
function deepIn([name = "", ...words]: string[], from: string, at: (name: string) => string[]): string[] {
    const has = (is: RegExp): boolean => words.some((w) => is.test(w)), lists = /^(get-childitem|gci|ls|dir)$/i.test(name);
    let on = words.filter((w) => !w.startsWith("-")), deep = /^rg$/i.test(name) ? has(/^-([a-zA-Z]*L|-fol)/) : lists ? has(WINDOWS ? /^-fol/i : /^-([a-zA-Z]*[LH]|-de)/) : /^(grep|du)$/i.test(name) && has(/^-([a-zA-Z]*[RSLDH]|-de)/);
    if (name === "git") {
        // For git, a junction is a folder like any other, as long as it doesn't know what's in there. (With a ":" in front it's anywhere in its
        // repository. And it compares folders that have nothing to do with one, without being told)
        on = on.slice(1).map((w) => (/^:[/(]/.test(w) ? path.parse(from).root : w));
        deep = has(/^-([a-z]*o|u(?!n)|-(unt|no-i|oth))/) || words.includes("diff") && on.filter((w) => at(w).length).length > 1;
    } else if (lists && WINDOWS) {
        // PowerShell also does when it looks for a name in all the folders of one. That's so as well when it's asked for something by its name,
        // and that isn't there: then it's looked for from there on. (What comes after these options is no name)
        on = words.filter((w, i) => !w.startsWith("-") && !/^-(i|ex|filt|dep|ea$|errora|at)/i.test(words[i - 1] ?? ""));
        deep ||= has(/^-([rs]|dep)/i) && (has(/^-([in]|ex)/i) || on.some((w) => /[*?[]/.test(w) || !at(w).length));
        on = on.map((w) => (at(w).length ? w : path.dirname(w)));
    }
    return deep ? [from, ...on.flatMap(at)] : [];
}

/** What of a word may be a name. There can be several in one, and what an option is given can be written right after it. */
const bare = (word: string): string[] => [word, ...(word.includes(",") ? word.split(",") : [])].flatMap((w) => (!w.startsWith("-") ? [w] : w.startsWith("--") ? [w.slice(w.indexOf("=") + 1 || w.length)] : [...w.slice(0, 200)].map((_, i) => w.slice(i + 1))));

/** What it's at while it tries something again, or does what one of its commands says. */
const AGAIN = "again", COMMAND = "command";
/** Those of its own commands that make sense here. Others are about its terminal, or about what's on the card: then that's where. */
const COMMANDS = ["compact", "context", "usage", "env", "skills", "init", "review", "security-review", "rubber-duck", "research"];
const ON_CARD: Record<string, string> = { model: "Model", permissions: "Permissions", "allow-all": "Permissions", "reset-allowed-tools": "Permissions" };

const eventOf = (m: Message): Json => obj(m.params.event), byOf = (m: Message): string => str(eventOf(m).agentId);

/** Everything that's said there, and heard, once it runs. */
function speaks(x: It, { start, ears, at }: Now): { wire: Wire; link: Link; asks(what: string, params?: Json): Promise<Json>; sets(): Promise<Json>; waits(n: number): void; goesOn(asked: Message[]): void } {
    const tell = (r: Report): void => { void ears.tell(r); }, { ask, first, drop } = questions(x, ears.tell), { cwd, own } = x.s, its = [own ?? cwd, cwd];
    const asks = (what: string, params: Json = {}): Promise<Json> => wire.ask(`session.${what}`, { sessionId: x.talk, ...params });
    /** (When it's gone, that's told already) */
    const does = (what: string, params: Json = {}): void => { asks(what, params).catch(() => {}); };
    const sets = (): Promise<Json> => asks("permissions.configure", { rules: { approved: x.may, denied: x.not } });

    // ---------- what it's given ----------

    const begins = (): void => { Object.assign(x, { busy: true, turn: x.turn + 1, saying: "", last: "", halted: false, wrong: null, again: false, noted: "" }); };
    /** Gives it what waits, as far as it can take that now. */
    const sends = (): void => {
        for (const p of x.put) {
            if (p.sent) continue;
            // (when it was told to stop, this would be lost with all the rest. And for a command it has to be at rest)
            if (x.halted || x.over || x.at !== null || p.command && (x.busy || x.put.some((q) => q.sent))) return;
            p.sent = true;
            if (p.command) runs(p); else gives(p, { prompt: p.text });
        }
    };
    const gives = (p: Put, what: Json): void => {
        // (where its judge decides, that one knows then that it isn't the user who has written this)
        asks("send", { mode: "immediate", ...(p.others ? { source: `agent-${OUR}` } : {}), ...what }).then((r) => { p.id = str(r.messageId); }, (err: Error) => {
            if (wire.gone || !x.put.includes(p)) return;
            // (it may take that once it's done with what it's at)
            if (x.busy && !p.told) { p.sent = false; return; }
            read(p);
            x.wrong = { message: err.message };
            ends(false);
        });
    };
    /** It has read that. */
    const read = (p: Put): void => {
        x.put = x.put.filter((q) => q !== p);
        if (p.told) return;
        if (!x.busy) begins();
        tell({ is: "read", text: p.text });
    };
    /** One of its own commands is a turn like any other. */
    const runs = (p: Put): void => {
        read(p);
        tell({ is: "tool", id: COMMAND, what: doing({ does: "run", command: p.text }) });
        waits(wire.asks("session.commands.invoke", { sessionId: x.talk, name: p.command, input: p.input }));
    };
    /** What comes of that: something to show, or something that its model is to do. */
    const waits = (n: number): void => {
        const over = (stopped = x.halted): void => { x.at = null; tell({ is: "tool-over", id: COMMAND }); if (stopped) ends(true); };
        x.at = n;
        wire.awaits(n, (r) => {
            const text = str(r.text) || str(r.message), { halted } = x;
            over();
            if (halted) return;
            if (r.kind !== "agent-prompt") { writes(`${COMMAND}.${x.turn}`, r.markdown === true || !text.includes("\n") ? text : `\`\`\`\n${text}\n\`\`\``); return ends(false); }
            const p: Put = { text: str(r.displayPrompt), sent: true, told: true };
            x.put = [p, ...x.put];
            gives(p, { prompt: r.prompt, displayPrompt: r.displayPrompt });
        }, (err) => { if (wire.gone) return; x.wrong = { message: err.message }; over(); ends(false); });
    };

    // ---------- its turns ----------

    /** It's at something, also when nobody has asked it to: then something has ended in the background. */
    const works = (): void => {
        if (x.again) { x.again = false; tell({ is: "tool-over", id: AGAIN }); }
        x.wrong = null;
        if (x.busy) return;
        const { noted } = x;
        begins();
        tell({ is: "read", text: noted });
    };
    const ends = (stopped: boolean): void => { if (!x.busy || x.over) return; x.over = { stopped }; settles(); };
    const goes = (): Promise<Behind[]> => asks("tasks.list").then((r) => behind(all(r.tasks).filter((t) => t.status === "running"), []), () => x.left);
    /** Its turn is over, and it's told with that what it has left going. */
    const settles = (): void => void goes().then((left) => {
        if (wire.gone || !x.over) return;
        const { over: { stopped }, wrong, last } = x;
        Object.assign(x, { over: null, busy: false, halted: false, wrong: null, left, calls: Object.fromEntries(Object.entries(x.calls).filter(([, c]) => c.by)) });
        // (whoever helps it goes on, and so does what they ask)
        drop((m) => !byOf(m));
        if (stopped) { x.put = []; tell({ is: "stopped", behind: left, unread: true }); } else tell(wrong ? { ...failed(wrong, x.lent), behind: left } : { is: "done", last, behind: left });
        while (x.held.length && !x.over) means(x.held.shift()!);
        sends();
    });
    const writes = (id: string, text: string): void => {
        if (!text || !x.busy || x.halted) return;
        if (id !== x.saying) { x.saying = id; x.last = ""; }
        x.last += text;
        tell({ is: "writes", id, text });
    };

    // ---------- what it tells ----------

    const means = (m: Message): void => {
        if (m.method === "hooks.invoke") return hooked(m);
        if (m.id !== undefined) return wire.refuse(m.id);
        const e = eventOf(m), d = obj(e.data), by = byOf(m), id = str(d.toolCallId);
        if (m.method !== "session.event") return;
        switch (e.type) {
            case "user.message": {
                const p = x.put.find((p) => p.sent && p.id === d.messageId) ?? x.put.find((p) => p.sent && !p.id && p.text.trim() === str(d.content).trim());
                // (it also tells what it was given by something else than that)
                if (!by && p) return read(p);
                return by || d.source ? undefined : read({ text: str(d.content), sent: true });
            }
            case "system.notification": if (!by && !x.busy) x.noted = str(d.content); return;
            case "assistant.turn_start": if (!by && !x.busy) works(); return;
            case "assistant.message_delta": if (by) return; works(); return writes(str(d.messageId), str(d.deltaContent));
            // (not all of them write piece by piece)
            case "assistant.message": {
                const text = str(d.content), had = d.messageId === x.saying ? x.last : "";
                if (by) return;
                works();
                return text.startsWith(had) ? writes(str(d.messageId), text.slice(had.length)) : undefined;
            }
            case "tool.execution_start": {
                const server = str(d.mcpServerName), c: Call = x.calls[id] = { name: (server && str(d.mcpToolName)) || str(d.toolName), server, input: d.arguments, by };
                if (by) return;
                works();
                return tell({ is: "tool", id, what: tells(c, cwd).what });
            }
            case "tool.execution_complete": {
                const c = x.calls[id], no = obj(d.error);
                delete x.calls[id];
                if (c && !c.said && no.code === "denied") { const is = tells(c, cwd); return tell({ is: "blocked", id, ...is.seen, why: isFor(is) === "no" ? notThere(!is.writes.length) : blockedBy(str(no.message)) }); }
                return by ? undefined : tell({ is: "tool-over", id });
            }
            case "permission.requested": void wonders(m); return;
            case "permission.completed": return drop((q) => obj(eventOf(q).data).requestId === d.requestId);
            case "subagent.started": x.helpers[by] = short(str(obj(x.calls[id]?.input).description) || str(d.agentDescription) || str(d.agentDisplayName)); return;
            case "subagent.completed": case "subagent.failed":
                for (const [id, c] of Object.entries(x.calls)) if (c.by === by) delete x.calls[id];
                return drop((q) => byOf(q) === by);
            // (while it works, that's told once it's done)
            case "session.background_tasks_changed":
                if (!by && !x.busy && x.left.length) void goes().then((left) => { const was = x.left; x.left = left; for (const b of was) if (!left.some((l) => l.id === b.id)) tell({ is: "tool-over", id: b.id }); });
                return;
            // (up to five times, and it waits longer and longer in between)
            case "assistant.turn_retry": {
                const whose = x.lent ? "its model" : "GitHub";
                if (by || !x.busy || x.again) return;
                x.again = true;
                return tell({ is: "tool", id: AGAIN, what: d.reason === "rate_limit" ? `Trying again, as ${whose} has too much to do` : `Trying to reach ${whose} again` });
            }
            case "session.error": {
                const p = x.put.find((p) => p.sent && p.id === d.originatingMessageId) ?? x.put.find((p) => p.sent);
                if (by || isAside(d)) return;
                // (its model never got to read that)
                if (!x.busy && p) read(p);
                if (x.busy) x.wrong = d;
                return;
            }
            // (the second one comes when nothing at all goes on any more, and an older one may only have that)
            case "assistant.idle": case "session.idle": if (!by && x.at === null) ends(d.aborted === true); return;
            case "session.usage_info": if (!by) tell({ is: "context", used: Number(d.currentTokens) || 0, size: Number(d.tokenLimit) || 0 }); return;
            case "session.title_changed": if (!by && str(d.title).trim()) tell({ is: "titled", title: short(str(d.title), 60) }); return;
            case "session.model_change": if (!by && !x.lent && d.newModel) tell({ is: "runs", ...onIt(d.newModel, d.reasoningEffort) }); return;
        }
    };
    const hear = (m: Message): void => { if (x.over && m.id === undefined) x.held.push(m); else means(m); };

    // ---------- what it asks ----------

    /** Where its own judge decides, it's asked first about what a name doesn't tell: see the top. */
    const hooked = (m: Message): void => {
        const i = obj(m.params.input), far = m.params.hookType === "preToolUse" && tells({ name: str(i.toolName), server: "", input: i.toolArgs, by: "" }, cwd).writes.some((f) => strays(f, its));
        if (x.later) { x.may = [...x.may, ...x.later]; x.later = null; sets().catch(() => {}); }
        wire.answer(m.id!, far ? { output: { permissionDecision: "ask", permissionDecisionReason: "In Agorable, it asks first." } } : {});
    };
    /** What it's answered without asking the user, as far as it's about files. */
    const isFor = ({ writes, reads }: Pick<Told, "writes" | "reads">): "yes" | "no" | null => decided({ kind: writes.length ? "edit" : "read", input: {}, files: writes.length ? writes : reads, diffs: [] }, x.s);
    /** A command that only looks at something, where it may. It says that itself, and which files those could be. But it doesn't always know:
     *  a name may only come together while that runs, be one of many, or be about something else than a file. Then it isn't this, and neither
     *  is what isn't known here. And it leaves some out (//./C:/x), so every word may be a name. What it is then are the folders where it goes
     *  wherever links lead. */
    const looks = (is: Json): string[] | null => {
        const text = str(is.fullCommandText), places = list(is.possiblePaths), parts = all(is.commandSegments), piped = text.replaceAll("||", "").includes("|");
        if (is.readOnly !== true || is.hasWriteFileRedirection || is.hasParseErrors || all(is.possibleUrls).length || STANDS.test(text)) return null;
        if (!parts.length || !parts.every((c, i) => c.workingDirectory && !c.hasUnboundExecutableContent && isKnown(list(c.staticTokens), piped && i > 0))) return null;
        const dirs = [...new Set([cwd, ...parts.map((c) => str(c.workingDirectory))])], until = Date.now() + 300, found = new Map<string, string[] | null>();
        const at = (w: string, d: string): string[] => { const k = `${d}\n${w}`; if (!found.has(k)) found.set(k, Date.now() > until ? null : meant(w, d, until)); return found.get(k) ?? []; };
        for (const w of new Set([...places, ...parts.flatMap((c) => list(c.staticTokens).slice(1)).flatMap(bare)])) for (const d of dirs) at(w, d);
        const deep = parts.flatMap((c) => { const d = str(c.workingDirectory); return deepIn(list(c.staticTokens), d, (w) => at(w, d)); }), there = [...found.values()];
        if (there.includes(null)) return null;
        const reads = [...new Set([...dirs, ...dirs.flatMap((d) => places.map((p) => path.resolve(d, p))), ...there.flatMap((f) => f ?? [])])];
        return reads.length <= 100 && isFor({ writes: [], reads }) === "yes" ? deep : null;
    };
    const wonders = async (m: Message): Promise<void> => {
        const by = byOf(m), d = obj(eventOf(m).data), is = obj(d.permissionRequest), shows = obj(d.promptRequest), id = str(is.toolCallId), { permissions } = x.s, judge = obj(d.assistedApprovalAssessment), judged = permissions === "auto";
        const c = x.calls[id] ?? asked(shows, by), { seen, ...its_ } = tells(c, cwd), says = (result: Json): void => does("permissions.handlePendingPermissionRequest", { requestId: d.requestId, result }), yes = (): void => says({ kind: "approve-once" });
        const places = [shows.resolvedPath, shows.fileName, shows.path, ...all(shows.fileEdits).flatMap((f) => [obj(f.before).path, obj(f.after).path])].map(str).filter(Boolean);
        const writes = [...its_.writes, ...(shows.kind === "write" ? places : [])], reads = [...its_.reads, ...(shows.kind === "read" ? places : [])], said = isFor({ writes, reads });
        if (d.resolvedByHook === true) return;
        if (c.server === OUR) return yes();
        if (!by && !x.busy) return says({ kind: "reject" });
        if (said === "no") { c.said = "no"; tell({ is: "blocked", id, ...seen, why: notThere(!writes.length) }); return says({ kind: "reject", feedback: notThere(!writes.length) }); }
        // (somebody else's hook may want the user to be asked, and so may whoever looks after this computer)
        const must = shows.kind === "hook" || [is, shows].some((q) => q.managedApprovalRequired === true);
        // (it asks twice about a command with an address in it, and the user has seen all of it the first time)
        if (!must && (said || c.said === "yes" || judged && judge.recommendation === "approve" && !writes.some((f) => strays(path.resolve(cwd, f), its)))) return yes();
        const deep = must ? null : looks(is), out = deep?.length ? await first(m, leadsOut(deep, (f) => isFor({ writes: [], reads: [f] }) === "yes")) : !deep;
        if (out === null) return;
        if (!out) return yes();
        // What a yes can be for from now on, when that's no more than what the user can see.
        const ids = list(shows.commandIdentifiers), often = must ? null : permissions === "ask" && writes.length && writes.every((f) => isFree(path.resolve(cwd, f), [cwd])) ? {}
            : shows.kind === "commands" && shows.canOfferSessionApproval === true && ids.length ? { says: `Always allow ${short(ids.join(", "), 40)}`, approval: { kind: "commands", commandIdentifiers: ids } }
            : shows.kind === "mcp" ? { approval: { kind: "mcp", serverName: shows.serverName, toolName: shows.toolName } } : null;
        const why = judge.recommendation === "requireApproval" ? short(str(judge.rationale), 200) : "";
        const answer = await ask(m, { ...seen, ...(why ? { detail: `${seen.detail}\nwhy: ${why}` } : {}), always: !!often, ...(often?.says ? { says: often.says } : {}), ...(by ? { by: x.helpers[by] || "Somebody who helps it" } : {}) });
        if (!answer) return;
        c.said = answer === "no" ? "no" : "yes";
        if (answer === "no") return says({ kind: "reject", feedback: WITHOUT });
        if (answer === "always" && often && !often.approval) x.s.permissions = "edits";
        says(answer === "always" && often?.approval ? { kind: "approve-for-session", approval: often.approval } : { kind: "approve-once" });
    };

    const wire = start(hear), link: Link = {
        talk: x.talk,
        async say(text) {
            const [, name = "", input = ""] = /^\/([\w:-]+)(?:\s+([\s\S]*))?$/.exec(text.trim()) ?? [], c = name ? all((await asks("commands.list")).commands).find((c) => c.name === name || list(c.aliases).includes(name)) : undefined;
            if (c && ON_CARD[str(c.name)]) throw new Error(`/${name} is on its card already, under “${ON_CARD[str(c.name)]}”.`);
            if (c ? c.kind !== "skill" && !COMMANDS.includes(str(c.name)) : name && !input) throw new Error(`/${name} only works in ${NAME}'s own terminal.`);
            x.put.push({ text, sent: false, ...(c ? { command: str(c.name), input } : {}) });
            sends();
            return true;
        },
        async push(text) { x.put.push({ text, sent: false, others: true }); sends(); },
        stop() {
            if (!x.busy || x.halted) return;
            x.halted = true;
            drop((m) => !byOf(m));
            does(x.at === null ? "abort" : "history.abortManualCompaction");
        },
        close: () => wire.leave(),
        // (it starts again after that)
        ways: () => [signsIn(there(program, NAME), ["login"], at)],
        ...(wire.stays ? { keeps: () => (x.talk ? { ...x, n: wire.n } : null) } : {}),
    };
    void wire.ended.then((why) => ears.lost(`${NAME} isn't there any more: ${why}`));
    return { wire, link, asks, sets, waits, goesOn(asked) { for (const m of asked) void wonders(m); if (x.over) settles(); sends(); } };
}
/** (Without a strength, it doesn't say which one that is) */
const onIt = (model: unknown, effort: unknown): { model: string; effort?: string } => ({ model: str(model), ...(effort ? { effort: str(effort) } : {}) });

/** What it can do that a small model doesn't need, and that takes a lot of words to say. And the servers that it has by itself. */
const MANY = ["run_dynamic_workflow", "dynamic_workflows_manage", "session_store_sql", "sql", "task", "read_agent", "list_agents", "write_agent", "fetch_copilot_cli_documentation", "skill"], THEIRS = ["github-mcp-server", "githubiq"];
/** A model from somewhere else, in a name that has nothing in it that it could take for something else. */
const called = (l: Lent): string => l.name.replace(/[^\w.]+/g, "-");
const speech = (l: Lent): string => (l.asks === "responses" ? "responses" : "completions");

async function join({ start, ears, at }: Now, s: Start, its: Said): Promise<Link> {
    const { name, cwd, own, permissions, guarded, hidden, lent, model, effort, resume, ownMemory, instructions, url, key, servers } = s, small = !!lent && isSmall(lent), judged = permissions === "auto", reads = [...s.reads, ...its.reads];
    // (in a folder where there's something that nobody may look at, it has to ask)
    const may = judged ? about("read", names([own, cwd, ...reads]).filter((d) => !hidden.some((h) => isOrIn(h, d)))) : [], later = judged ? names([own, cwd]).map((d) => rule("write", d, true)) : null;
    const x: It = {
        s: { cwd, own, permissions, reads, guarded, hidden }, lent: !!lent, talk: "", may: [{ kind: OUR, argument: null }, ...may, ...its.may], not: [...about("write", guarded), ...about("read", hidden), ...its.not], later,
        busy: false, turn: 0, saying: "", last: "", halted: false, wrong: null, put: [], at: null, over: null, held: [], calls: {}, again: false, helpers: {}, left: [], noted: "", asked: [],
    };
    const { wire, link, asks, sets } = speaks(x, { start, ears, at }), { protocolVersion } = await wire.ask("connect", {}, HELLO);
    if (!(Number(protocolVersion) >= 3)) throw new Error("this one is too old. Get a newer one.");
    if (!lent && (await wire.ask("auth.getStatus", {})).isAuthenticated === false) void ears.tell({ is: "account", out: true });
    const { availableTools, excludedTools, disabledMcpServers, ...more } = its.asks, params: Json = {
        clientName: OUR, requestPermission: true, streaming: true, includeSubAgentStreamingEvents: false, envValueMode: "direct", workingDirectory: cwd,
        // (all that the folder has for it, as in its terminal: the user has said that it can be trusted)
        enableConfigDiscovery: true, trustWorkingDirectory: "session",
        permissionMode: MODES[permissions], ...(judged ? { hooks: true } : {}), systemMessage: { mode: "append", content: instructions }, memory: { enabled: ownMemory },
        ...(!lent ? { ...(model === "default" ? {} : { model }), ...(effort ? { reasoningEffort: effort } : {}) } : {
            model: `${OUR}/${called(lent)}`, providers: [{ name: OUR, type: "openai", baseUrl: `${lent.url}/v1`, wireApi: speech(lent), apiKey: key }],
            models: [{ id: called(lent), provider: OUR, name: lent.name, maxPromptTokens: Math.round(lent.room * 0.85), maxOutputTokens: Math.min(32_000, Math.round(lent.room / 8)), maxContextWindowTokens: lent.room }],
        }),
        ...more, ...(availableTools ? { availableTools: [...list(availableTools), OUR, ...servers.map((x) => x.name)] } : {}), disabledMcpServers: [...list(disabledMcpServers), ...(small ? THEIRS : [])],
        // (it has one memory for all of the user's sessions, at GitHub)
        excludedTools: [...list(excludedTools), ...(ownMemory ? [] : ["store_memory", "vote_memory"]), ...(small ? MANY : [])],
        // (or else it doesn't know those tools before it has searched for one)
        mcpServers: { ...its.servers, ...Object.fromEntries(servers.map((x) => [x.name, { ...("url" in x ? { type: "http", url: x.url, headers: x.headers ?? { Authorization: `Bearer ${key}` } } : { type: "local", command: x.file, args: x.args, env: x.env }), tools: ["*"] }])), [OUR]: { type: "http", url: `${url}/mcp`, headers: { Authorization: `Bearer ${key}` }, tools: ["*"], deferTools: "never" } },
    };
    const begins = (): Promise<Json> => wire.ask("session.create", { ...params, ...(name ? { name } : {}) });
    const r = !resume ? await begins() : await wire.ask("session.resume", { ...params, sessionId: resume }).catch((err: Error) => {
        // (nothing was ever said in that one)
        if (/no saved events/i.test(err.message)) return begins();
        throw /not found/i.test(err.message) ? new Error("it has no such conversation any more.") : err;
    }), { modelId: on, reasoningEffort: level } = obj(r.modelState);
    x.talk = link.talk = str(r.sessionId) || resume!;
    await sets();
    if (lent || !on) return link;
    // (it goes on with the model that it was on, and that may have been from somewhere else)
    if (str(on).startsWith(`${OUR}/`)) await asks("model.switchTo", { modelId: "auto" }); else void ears.tell({ is: "runs", ...onIt(on, level) });
    return link;
}
/** Goes on with one that has gone on by itself. What it has said meanwhile comes now, and what it had asked before that is asked again. */
async function again(now: Now, was: Joined): Promise<Link> {
    const { n, asked, ...rest } = was as unknown as It & { n: number }, x: It = { ...rest, asked: [] }, { wire, link, waits, goesOn } = speaks(x, now);
    // (the last one may have asked for something that isn't noted, and what's answered to that isn't for this one)
    wire.n = n + 1000;
    if (x.at !== null) waits(x.at);
    // (once it's joined)
    setImmediate(() => goesOn(asked));
    return link;
}
/** (What it says on the side is for whoever looks for what's wrong with it. What's wrong here isn't) */
const joined = (at: Place, joins: (now: Now) => Promise<Link>): ReturnType<typeof served> => served((hear, starts) => new Wire(starts, hear, (line) => { if (line.startsWith("Agorable")) console.error(line); }),
    (start, ears) => joins({ start, ears, at }).catch((err: Error) => { throw new Error(plainly(err.message)); }));

/** Asks it a few things, without any conversation. Null: it said no to that one. */
async function learns<T extends string>(methods: T[], { cwd, env }: Place, ms = 20_000): Promise<Record<T, Json | null>> {
    const how = { file: there(program, NAME), args: TALKS, cwd, env: { ...withEnv(cleanEnv(), env), ELECTRON_RUN_AS_NODE: "1" } }, wire = new Wire((hears) => spoken(piped(how), hears, true), () => {}, () => {});
    try {
        await wire.ask("connect", {}, ms);
        return Object.fromEntries(await Promise.all(methods.map(async (m) => [m, await wire.ask(m, {}, ms).catch((err) => { if (err instanceof Refused) return null; throw err; })]))) as Record<T, Json | null>;
    } finally { wire.leave(); }
}

// ---------- its options ----------

/** What cuts Agorable off from it, or makes it something else than a conversation. */
const OURS = new Set(["-p", "--prompt", "-i", "--interactive", "-r", "--resume", "--continue", "--session-id", "--connect", "--cloud", "--acp", "--server", "--headless", "--ui-server", "--stdio", "--port", "--output-format", "-s", "--silent", "-n", "--name", "-C", "--worktree", "--attachment", "--mode", "--autopilot", "--plan", "--fleet",
    "--decision", "--choice", "--share", "--share-gist", "--trust-folder", "--blind", "-v", "--version", "-h", "--help"]);
/** Those that are only about what its terminal looks like, or that are so already. */
const IDLE = new Set(["--no-color", "--banner", "--mouse", "--no-mouse", "--screen-reader", "--stream", "--no-ask-user", "--no-auto-update", "--disallow-temp-dir"]);
/** Those that it's started with. */
const KEPT = new Set(["--log-level", "--log-dir"]);
/** Those that are said when a conversation begins, and how: what's in there, or else what the option is given. ([]: each of those is one more) */
const SAYS: Record<string, [string, unknown?]> = {
    "--add-dir": ["additionalDirectories[]"], "--plugin-dir": ["pluginDirectories[]"], "--available-tools": ["availableTools[]"], "--excluded-tools": ["excludedTools[]"], "--disable-mcp-server": ["disabledMcpServers[]"], "--disable-builtin-mcps": ["disabledMcpServers[]", THEIRS],
    "--add-github-mcp-tool": ["githubMcpToolConfig.additionalTools[]"], "--add-github-mcp-toolset": ["githubMcpToolConfig.additionalToolsets[]"], "--enable-all-github-mcp-tools": ["githubMcpToolConfig.enableAllTools", true],
    "--agent": ["agent"], "--context": ["contextTier"], "--max-ai-credits": ["sessionLimits.maxAiCredits"], "--no-custom-instructions": ["skipCustomInstructions", true], "--experimental": ["isExperimentalMode", true], "--no-experimental": ["isExperimentalMode", false],
    "--sandbox": ["sandboxConfig.enabled", true], "--disable-client-telemetry": ["enableSessionTelemetry", false],
};
/** Those that are rules: whether it's a yes, and about what when that isn't what the option is given. */
const RULES: Record<string, ["may" | "not", "url"?, Rule?]> = { "--allow-tool": ["may"], "--deny-tool": ["not"], "--allow-url": ["may", "url"], "--deny-url": ["not", "url"], "--allow-all-urls": ["may", "url", { kind: "url", argument: null }], "--allow-all-paths": ["may", undefined, { kind: "read", argument: null }] };

/** Each of them with what it's given: after a "=", or what comes next. */
function named(options: string[]): [string, string[]][] {
    const all: [string, string[]][] = [];
    for (const o of options) {
        const [, name, value] = /^(--?[a-zA-Z][\w-]*)(?:=([\s\S]*))?$/.exec(o) ?? [];
        if (name) all.push([name, value === undefined ? [] : [value]]); else if (all.length) all.at(-1)![1].push(o); else all.push([o, []]);
    }
    return all;
}
function refuses(options: string[]): string | null {
    for (const [name] of named(options)) {
        if (/^(--allow-all|--yolo|--allow-all-tools|--assisted-approval)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
        if (/^--(model|reasoning-effort|effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
        if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with ${NAME}.`;
        if (!(name in SAYS) && !(name in RULES) && !IDLE.has(name) && !KEPT.has(name) && name !== "--additional-mcp-config") return `${NAME} only takes ${name} in its own terminal.`;
    }
    return null;
}
/** What those on its card come to. rest: what it's started with. may, not: its rules. reads: where it may look besides. asks: what's said when
 *  a conversation begins. servers: where it has more tools. */
interface Said { rest: string[]; may: Rule[]; not: Rule[]; reads: string[]; asks: Json; servers: Json }
function said(options: string[], { cwd, env }: Place): Said {
    const is: Said = { rest: [], may: [], not: [], reads: [], asks: {}, servers: {} };
    for (const [name, given] of named(options)) {
        // (several can be in one, with commas in between)
        const each = given.flatMap((v) => v.split(/,(?![^()]*\))/)).map((v) => v.trim()).filter(Boolean);
        if (KEPT.has(name)) is.rest.push(name, ...given);
        else if (RULES[name]) { const [to, kind, all] = RULES[name]; is[to].push(...(all ? [all] : each.map((v) => (kind ? { kind, argument: v } : asRule(v))))); } else if (SAYS[name]) {
            const [where, what] = SAYS[name], [first = "", ...rest] = where.split("."), last = (rest.at(-1) ?? first).replace("[]", ""), to = rest.length ? is.asks[first] = { ...obj(is.asks[first]) } : is.asks;
            const its = name.endsWith("-dir") ? given.map((d) => path.resolve(cwd, d)) : each;
            to[last] = where.endsWith("[]") ? [...list(to[last]), ...(what ? list(what) : its)] : what ?? (name === "--max-ai-credits" ? Number(its[0]) : its[0]);
            if (name === "--add-dir") is.reads.push(...its);
        } else if (name === "--additional-mcp-config") for (const v of given) {
            const text = v.startsWith("@") ? fs.readFileSync(path.resolve(cwd, v.slice(1).replace(/^~(?=[\\/])/, os.homedir())), "utf8") : v;
            // (a name of something in its environment stands for that, as in its own files)
            const all = obj(obj(JSON.parse(text, (_, v) => (typeof v === "string" ? v.replace(/\$\{(\w+)\}/g, (as, n: string) => env[n] ?? process.env[n] ?? as) : v))).mcpServers);
            for (const [name, server] of Object.entries(all)) is.servers[name] = { tools: ["*"], ...obj(server) };
        }
    }
    return is;
}

const homeOf = (env: NodeJS.ProcessEnv): string => env.COPILOT_HOME || process.env.COPILOT_HOME || path.join(os.homedir(), ".copilot");
/** What happened in one of its conversations, since it was summed up the last time. */
async function past(talk: string, { env }: Place): Promise<Past[] | null> {
    const file = path.join(homeOf(env), "session-state", talk, "events.jsonl"), story = new Story();
    if (!fs.existsSync(file)) return null;
    for (const { type, data, agentId } of await linesOf(file, { from: `"type":"session.compaction_complete"`, is: (e) => e.type === "session.compaction_complete" && obj(e.data).success === true })) {
        const d = obj(data);
        // (what a helper does isn't its own doing)
        if (agentId) continue;
        switch (type) {
            case "session.compaction_complete": if (d.success) story.sums(str(d.summaryContent)); break;
            case "user.message": story.says(d.source && d.source !== "user" ? "other" : "user", str(d.content)); break;
            case "system.notification": story.says("other", str(d.content)); break;
            case "assistant.message": story.says("it", str(d.content)); break;
            case "tool.execution_start": story.did(str(d.toolCallId), d.mcpServerName ? `${str(d.mcpServerName)}: ${str(d.mcpToolName)}` : str(d.toolName), d.arguments); break;
            case "tool.execution_complete": story.gave(str(d.toolCallId), str(obj(d.result).content) || str(obj(d.error).message)); break;
        }
    }
    return story.all;
}

export const copilot: Harness = {
    info: { id: "copilot", name: "GitHub Copilot", program: NAME, plan: "Your Copilot plan", site: "https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli", config: "COPILOT_HOME", models: [{ id: "auto", name: "Auto" }], usual: null },
    inside: { secret: ["config.json"], rules: ["config.json", "settings.json", "mcp-config.json", "permissions-config.json", "hooks"], usual: ".copilot", servers: ["mcp-config.json"] },

    async find(own) {
        program = locate("copilot", "AGORABLE_COPILOT", [], own);
        if (!program) return null;
        // (Amazon has a "copilot" too)
        const { ok, out } = await printed(program, ["--version"], own ?? {});
        return ok && /github copilot/i.test(out) ? /\d[\d.]*\d/.exec(out)?.[0] ?? "" : null;
    },
    async has(at) {
        const is = await learns(["auth.getStatus", "models.list", "user.settings.get"], at), who = is["auth.getStatus"]?.isAuthenticated, signed = typeof who === "boolean" ? who : null;
        // (what it has is only known when somebody's signed in)
        if (!is["models.list"]) return { models: [], usual: null, signed };
        const all = (is["models.list"].models ?? []) as { id: string; name: string; policy?: { state?: string } | null; supportedReasoningEfforts?: string[]; defaultReasoningEffort?: string; capabilities?: { limits?: { max_prompt_tokens?: number; max_context_window_tokens?: number } } }[];
        const set = (is["user.settings.get"]?.settings ?? {}) as Record<string, { value?: unknown } | undefined>, mine = str(set.model?.value), level = str(set.effortLevel?.value) || null;
        const models = all.filter((m) => m.id && (m.policy?.state ?? "enabled") === "enabled").map(({ id, name, supportedReasoningEfforts: can, defaultReasoningEffort: its, capabilities }): Model => {
            const efforts = inOrder(can ?? []), effort = level && efforts.includes(level) ? level : its, room = capabilities?.limits?.max_prompt_tokens ?? capabilities?.limits?.max_context_window_tokens;
            return { id, name: name || id, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}), ...(room ? { room } : {}) };
        });
        // (one that's chosen there may not be offered any more)
        if (mine && models.length && !models.some((m) => m.id === mine)) models.push({ id: mine, name: all.find((m) => m.id === mine)?.name || mine });
        return { models: models.length ? models : this.info.models, usual: mine ? { model: mine, effort: level } : null, signed };
    },
    ways: async (at) => ({ all: [signsIn(there(program, NAME), ["login"], at)] }),
    past,
    settles: ({ cwd, env }) => [path.join(homeOf(env), "settings.json"), ...["settings.local.json", "settings.json"].map((f) => path.join(cwd, ".github", "copilot", f))],

    asks: ["responses", "chat/completions"],
    launch(s) {
        const { options, env, lent, cwd } = s, no = refuses(options);
        // (one that was fine in its terminal may still be on its card)
        if (no) throw new Error(no);
        const file = there(program, NAME), its = said(options, s);
        // With a model on this computer, nobody else is told anything. Nobody has to be signed in then either. (It only starts like that when
        // it's told where that model is, and that's told again when the conversation begins)
        const how = { file, args: [...TALKS, ...its.rest], cwd, sized: true as const, env: { ...around(env, s), ...(lent?.here ? { COPILOT_OFFLINE: "true", COPILOT_PROVIDER_BASE_URL: `${lent.url}/v1`, COPILOT_MODEL: called(lent) } : {}) } };
        return { ...how, served: joined(how, (to) => join(to, s, its)) };
    },
    again: (was, at) => joined(at, (now) => again(now, was)),
    refuses,

    reads: ["AGENTS.md", ".github/copilot-instructions.md", "CLAUDE.md", ".claude/CLAUDE.md", "GEMINI.md"],
    once({ cwd, model, effort, lent, permissions, options, env, plain }) {
        // (Agorable isn't asked during a task: what it would have been asked about there is simply not allowed)
        const may = plain ? ["--available-tools=none", "--no-custom-instructions", "--disable-builtin-mcps"] : permissions === "auto" ? ["--assisted-approval"] : permissions === "never" ? ["--allow-all"]
            : permissions === "edits" ? [`--allow-tool=${written(rule("write", cwd, true))}`, ...about("write", setupIn(cwd)).map((r) => `--deny-tool=${written(r)}`)] : [];
        return {
            file: there(program, NAME), args: ["--output-format", "json", "--no-ask-user", ...may, ...(lent || model === "default" ? [] : ["--model", model]), ...(effort && !lent ? ["--reasoning-effort", effort] : []), ...options], cwd,
            env: { ...withEnv(cleanEnv(), env), ...(lent ? { ...(lent.here ? { COPILOT_OFFLINE: "true" } : {}), COPILOT_PROVIDER_BASE_URL: `${lent.url}/v1`, COPILOT_PROVIDER_TYPE: "openai", COPILOT_PROVIDER_WIRE_API: speech(lent), COPILOT_PROVIDER_API_KEY: lent.key, COPILOT_MODEL: called(lent) } : {}) },
            read(out) {
                let text = "", wrong = "";
                for (const line of out.split("\n")) {
                    let e: { type?: string; agentId?: string; data?: Json };
                    try { e = JSON.parse(line) as typeof e; } catch { continue; }
                    if (e.agentId) continue;
                    if (e.type === "assistant.message" && str(e.data?.content).trim()) { text = str(e.data?.content).trim(); wrong = ""; }
                    if (e.type === "session.error" && !isAside(obj(e.data))) wrong = failed(obj(e.data), !!lent).why;
                }
                return text && !wrong ? { text } : { wrong: wrong || short(out.split("\n").filter((l) => !l.startsWith("{")).join(" "), 400) || "It ended without an answer." };
            },
        };
    },

    // (there's no screen, it isn't heard through hooks, and all the rest is told)
    signIn: null, setup: () => false, out: () => false, report: () => ({ is: "nothing" }), gate: () => null, session: () => null, permissions: () => null, title: () => null, holds: () => false, busy: () => false, hurries: () => false,
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};
