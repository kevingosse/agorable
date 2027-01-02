// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Grok Build. The user's own, as it is, signed in by themselves. Agorable only starts it, and speaks with it on its input and its
// output, the way editors do: that's the Agent Client Protocol, and what it has in common with others there is in acp.ts.
//
// It has more to say there than that protocol has words for, and it does more by itself. That's what most of this file is about:
//
//   - it takes messages while it works, and reads them as soon as it has a moment for that. But not before its turn has begun: they'd
//     come before what that one is about. And when it has read one is only written in the log that it keeps of each conversation;
//   - when it's stopped, those that it hasn't read by then are lost. After a no, or when something went wrong, each of them is a
//     turn of its own;
//   - it begins some turns by itself: when something has ended in the background, or somebody who helped it is done;
//   - its turn is over after a no, and it waits to hear how to go on;
//   - it says what it has left going, and how full its context is.
//
// All that's Agorable's is in one file, a definition of an agent that's only used by the one it's given to, and in what's asked for
// when a conversation begins. So nothing is written where the assistant works, nor in the user's settings. Some of its options
// only count in its terminal, and nothing says so: those about its tools are in that file too, and the others can't be used.

import { randomUUID } from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inOrder } from "../shared/runs.ts";
import type { Model, Permissions } from "../shared/types.ts";
import { answers, decided, isOut, meet, notThere, onNow, pick, put, questions, Refused, served, servers, talkWith, WHY, Wire } from "./acp.ts";
import type { Around, Ears, Message } from "./acp.ts";
import { read, write } from "./files.ts";
import { linesOf, Story } from "./handover.ts";
import type { Behind, Harness, Joined, Link, Past, Place, Report, Start } from "./harness.ts";
import { all, around, asking, behind, besides, cleanEnv, doing, freeIn, freeOf, inShort, isFree, locate, mayHold, names, obj, printed, really, repository, settingsIn, setupIn, short, signsIn, str, strays, there, withEnv } from "./running.ts";
import type { Act, Json } from "./running.ts";

const NAME = "Grok Build";
let program: string | null = null;

/** (It has one that accepts changes too, and does nothing of the kind here. In "default" it asks about each of them, and Agorable
 *  knows which of those nobody has to be asked about: see asks) */
const MODES: Record<Permissions, string> = { auto: "auto", edits: "default", ask: "default", never: "bypassPermissions" };

const homeOf = (env: NodeJS.ProcessEnv): string => env.GROK_HOME || path.join(os.homedir(), ".grok");
/** A folder's name in the way it writes them. */
const plainly = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "workspace";
/** Where it keeps a session: with its name, in a folder for each one that it has worked in. */
function kept(home: string, id: string): string | null {
    const all = path.join(home, "sessions");
    try { return fs.readdirSync(all).map((d) => path.join(all, d, id)).find((d) => fs.existsSync(path.join(d, "summary.json"))) ?? null; } catch { return null; }
}
/** What comes from others, or happened by itself. All the rest that isn't the user's is only for its model. */
const OTHERS = new Set(["agent_message", "parent_agent_message", "task_completed", "subagent_completed", "notification_drain", "scheduler_fired"]);
/** What happened in one of its conversations. (Once it has summed that up, this file only has the summary, and what came after that) */
async function past(talk: string, { env }: Place): Promise<Past[] | null> {
    const at = kept(homeOf({ ...process.env, ...env }), talk), file = at && path.join(at, "chat_history.jsonl"), story = new Story();
    if (!file || !fs.existsSync(file)) return null;
    for (const d of await linesOf(file)) {
        const text = str(d.content) || all(d.content).map((c) => str(c.text) || (/image/.test(str(c.type)) ? "[a picture]" : "")).filter(Boolean).join("\n"), why = str(d.synthetic_reason);
        if (d.type === "assistant") {
            story.says("it", text);
            for (const c of all(d.tool_calls)) {
                let its = obj(c.arguments), name = str(c.name);
                try { its = obj(JSON.parse(str(c.arguments))); } catch { /* that's all there is */ }
                // (the tools of a server are all used with one of its own)
                if (name === "use_tool") { name = str(its.tool_name).replace(/__/, ": "); its = obj(its.tool_input); }
                story.did(str(c.id), name, its);
            }
        }
        if (d.type === "tool_result") story.gave(str(d.tool_call_id), text);
        if (d.type !== "user") continue;
        const said = [...text.matchAll(/<user_query>\n?([\s\S]*?)\n?<\/user_query>/g)].map((m) => m[1]!);
        if (why === "compaction_meta" && /^\s*This session is being continued/.test(text)) story.sums(text);
        else if (OTHERS.has(why)) story.says("other", said.join("\n\n") || text);
        else for (const t of said) story.says("user", t);
    }
    return story.all;
}
/** A session opens in the folder it began in, wherever it's started. So one that works somewhere else now takes it along: it has to
 *  be kept with those of that folder then, under the name that they'd have there. */
function along(home: string, was: string, cwd: string): string {
    const name = encodeURIComponent(cwd).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`), long = name.length > 255;
    const those = path.join(home, "sessions", long ? `${plainly(path.basename(cwd))}-${blake3(cwd).slice(0, 16)}` : name), to = path.join(those, path.basename(was));
    if (path.relative(to, was) === "") return was;
    fs.mkdirSync(those, { recursive: true });
    if (long) write(path.join(those, ".cwd"), cwd);
    try { fs.renameSync(was, to); } catch { throw new Error(`${NAME} still has the last conversation open, in another folder. Write again once that's closed.`); }
    return to;
}
/** A rule about a file, or about all that's in a folder. Some letters mean something else there: a "?" is any one of them. */
const rule = (kind: "Read" | "Edit", file: string, all = false): string => `${kind}(${file.replaceAll("\\", "/").replace(/[()[\]{}!*?]/g, "?")}${all ? "/**" : ""})`;
/** (It works in the place that a link leads to. What's denied is, by any name) */
const mayWrite = (dirs: string[]): string[] => names(dirs).flatMap((d) => ["--allow", rule("Edit", d, true)]);
const mayNot = (kind: "Read" | "Edit", files: string[]): string[] => files.flatMap((f) => ["--deny", rule(kind, f), ...(mayHold(f) ? ["--deny", rule(kind, f, true)] : [])]);

// ---------- what it does ----------

/** What it gives its tools, and that's either said already or changes nothing for anybody. */
const SAID = ["command", "description", "block_until_ms", "timeout_ms", "target_file", "target_directory", "offset", "limit", "pages", "format", "file_path", "old_string", "new_string", "content", "pattern", "path", "glob", "type", "-A", "-B", "-C", "-i", "head_limit", "multiline", "query", "url", "prompt", "subagent_type", "background", "is_background", "run_in_background", "variant"];
/** What only concerns itself. */
const QUIET = /^(agorable__.*|search_tool|todo_write|(kill|get|wait)_(command|commands)_or_subagents?(_output)?|(get|wait|kill)_tasks?(_output)?|scheduler_(list|delete)|(enter|exit)_plan_mode)$/;
/** Something that it does with one of its tools. by: the conversation of whoever helps it, when it's theirs. */
interface Call { name: string; input: Json; by: string }
/** The same, in Agorable's words. */
function act({ name, input }: Pick<Call, "name" | "input">): Act {
    // (what the tool of a server gets is one step further in, and so is its name when it's used through another one)
    const of = str(input.tool_name), tool = of || name, a = of ? obj(input.tool_input) : input, file = str(a.file_path), also = besides(a, SAID);
    if (QUIET.test(tool)) return { does: "nothing" };
    switch (tool) {
        case "run_terminal_command": case "run_terminal_cmd": case "monitor": return { does: "run", command: str(a.command), about: str(a.description), also };
        case "read_file": return { does: "read", file: str(a.target_file), also };
        case "list_dir": return { does: "read", file: str(a.target_directory), also };
        case "write": return { does: "write", file, whole: true, after: str(a.content), also };
        case "search_replace": return { does: "write", file, before: str(a.old_string), after: str(a.new_string), also };
        case "grep": return { does: "find", what: str(a.pattern), where: [str(a.path), str(a.glob)].filter(Boolean).join(", "), also };
        case "web_search": return { does: "search", what: str(a.query), also };
        case "web_fetch": return { does: "page", url: str(a.url), also };
        case "spawn_subagent": case "task": return { does: "help", about: str(a.description), told: str(a.prompt), also };
        // (what it doesn't use of one of its own tools is in there as well)
        default: return { does: "use", tool: tool.replace(/_+/g, " "), input: of ? a : Object.fromEntries(Object.entries(a).filter(([k, v]) => k !== "variant" && v !== false && v != null)) };
    }
}

/** Why a turn came to nothing. */
function wrong({ code, message, data }: Json, behind: Behind[]): Report {
    const { message: more, http_status: status } = obj(data), why = (str(more) || str(message)).replace(/^API error \(status [^)]*\): /i, "");
    if (code === -32000 || status === 401) return { is: "failed", why: `Not signed in to ${NAME}.`, out: true, behind };
    return { is: "failed", why: code === -32003 || status === 429 ? "Your plan's limit is reached for now, or Grok has too much to do. Try again later." : short(why, 240) || "Something went wrong.", behind };
}
/** Why it didn't get to do something, out of what its model is told: without what that should do now. */
const blockedBy = (said: string): string => {
    const why = /was not executed: ([\s\S]+)/.exec(said)?.[1]?.trim() ?? "", rule = /^Denied by permission policy: (?:deny )?rule on (.+)$/i.exec(why)?.[1], [judge, because] = /^Auto mode blocked this action(?: \(([\s\S]+?)\))?\./i.exec(why) ?? [];
    return !why ? "" : rule ? `One of its rules says no to that: ${short(rule, 200)}.` : judge ? `Its own judge didn't allow that${because ? `: ${short(because, 200)}` : "."}` : short(why, 300);
};

// ---------- its log ----------

/** What has come into that file since then, and where each line of it ends. */
function* since(file: string, from: number): Generator<{ line: Json; to: number }> {
    let all: Buffer;
    try {
        const f = fs.openSync(file, "r");
        try { all = Buffer.alloc(Math.max(0, fs.fstatSync(f).size - from)); all = all.subarray(0, fs.readSync(f, all, 0, all.length, from)); } finally { fs.closeSync(f); }
    } catch { return; }
    for (let at = 0, end; (end = all.indexOf(10, at)) >= 0; at = end + 1) {
        let line: Json = {};
        try { line = obj(JSON.parse(all.toString("utf8", at, end))); } catch { /* whatever that is */ }
        yield { line, to: from + end + 1 };
    }
}
const sizeOf = (file: string): number => { try { return fs.statSync(file).size; } catch { return 0; } };
/** How often that's looked at while something waits there, and for how long once a turn is over, in milliseconds. (A line is written once
 *  something comes after it: what it has read is there as soon as its model begins with the answer) */
const LOOKS = 150, MOMENT = 30, LATE = 2000;

// ---------- joining it ----------

/** All that's known of one that runs. It's written down as JSON for the next Agorable, that may go on with it. */
interface It {
    /** Where it keeps its conversations. */
    home: string;
    s: Around;
    /** Empty: there's no conversation, because nobody's signed in. */
    talk: string;
    /** What it runs on, and how much goes into each of its models. */
    model: string;
    sizes: Record<string, number>;
    /** Whether it's at something, which turn that is for Agorable, and which part of it: what it writes after something else is
     *  another message. */
    busy: boolean;
    turn: number;
    part: number;
    /** The message that it's writing, and what's in it. */
    saying: string;
    last: string;
    /** It was told to stop. Or the user said no to that, and it stops by itself. */
    halted: boolean;
    refused: string;
    /** The turn that Agorable has asked for, and the number under which it's answered when that's over. And the one that runs now: it
     *  has some of its own. */
    mine: string | null;
    at: number | null;
    runs: string | null;
    /** What was written to it while it was at something. sent: it has that, and nobody knows yet whether it has read it. */
    put: { text: string; sent: boolean }[];
    /** This one doesn't take anything while it works. */
    alone: boolean;
    /** Its log of this conversation, and how far that has been read. */
    log: string;
    from: number;
    /** A turn that's over, until it's known what it has read. What's said after that waits. */
    over: { u: Json; kind: string } | null;
    held: Message[];
    /** What it does now, and what goes on in the background: commands, those who help it, by the conversation that each of them has, and what
     *  it has set for later. */
    calls: Record<string, Call>;
    /** What it has asked for didn't get there, and it tries again. */
    again: boolean;
    tasks: Json[];
    helpers: Record<string, { id: string; what: string }>;
    timers: Record<string, string>;
    asked: Message[];
}
/** start: starts it, or finds the one that has gone on. at: how it was started. */
interface Now { start(hear: (m: Message) => void): Wire; ears: Ears; at: Place }

/** The answer to what Agorable has asked for, among what's told. And what it's at while it tries something again. */
const ANSWER = "answer", AGAIN = "again";
/** A command of its own has to be all there is: in the middle of a turn, its model would only read it. */
const isCommand = (text: string): boolean => /^\/[\w:-]+(?=\s|$)/.test(text);
const same = (a: string, b: string): boolean => a.trim() === b.trim();
/** Who asks that, when it isn't this one itself. */
const helperOf = (m: Message, talk: string): string => { const who = str(obj(obj(m.params.toolCall)._meta)["x.ai/requestingSessionId"]); return who === talk ? "" : who; };

/** Everything that's said there, and heard, once it runs. */
function speaks(x: It, { start, ears, at }: Now): { wire: Wire; link: Link; waits(n: number, turn: string): void; /** All of its servers are there, or won't be. */ up: Promise<void>; goesOn(asked: Message[]): void } {
    const tell = (r: Report): void => { void ears.tell(r); }, { ask, drop } = questions(x, ears.tell), cancel = (): void => wire.tell("session/cancel", { sessionId: x.talk });
    const left = (): Behind[] => [...behind(x.tasks, Object.entries(x.timers).map(([id, schedule]) => ({ id, schedule }))), ...Object.values(x.helpers)];

    // ---------- what it's given ----------

    const begins = (): void => { Object.assign(x, { busy: true, turn: x.turn + 1, part: 0, saying: "", last: "", halted: false, refused: "", again: false }); };
    /** It has read that. False: nobody has put that in. */
    const hasRead = (text: string): boolean => {
        const at = x.put.findIndex((p) => p.sent && same(p.text, text)), [one] = at < 0 ? [] : x.put.splice(at, 1);
        if (one) tell({ is: "read", text: one.text });
        return !!one;
    };
    /** Gives it what waits, as far as it can take that now. */
    const sends = (): void => {
        for (const p of [...x.put]) {
            if (p.sent) continue;
            if (x.over || x.mine && x.runs !== x.mine || x.busy && (x.alone || isCommand(p.text))) return;
            if (!x.busy) {
                x.put = x.put.filter((q) => q !== p);
                begins();
                const mine = x.mine = randomUUID();
                tell({ is: "read", text: p.text });
                waits(wire.asks("session/prompt", { sessionId: x.talk, prompt: [{ type: "text", text: p.text }], _meta: { promptId: mine, requestId: mine } }), mine);
                continue;
            }
            if (!x.put.some((q) => q.sent)) { const dir = kept(x.home, x.talk); x.log = dir ? path.join(dir, "updates.jsonl") : ""; x.from = sizeOf(x.log); }
            p.sent = true;
            wire.ask("_x.ai/interject", { sessionId: x.talk, text: p.text }).catch(() => { if (wire.gone) return; p.sent = false; x.alone = true; sends(); });
            looks();
        }
    };
    const say = async (text: string): Promise<boolean> => { x.put.push({ text, sent: false }); sends(); return true; };
    /** Goes on in its log, and tells what it has read. turn: up to the end of that one. False: that isn't written down yet. */
    const follows = (turn = ""): boolean => {
        for (const { line, to } of since(x.log, x.from)) {
            const u = obj(obj(line.params).update), ends = u.sessionUpdate === "turn_completed" && u.prompt_id === (turn || x.runs);
            // (what comes after that is about the next one)
            if (ends && !turn) return false;
            x.from = to;
            if (u.sessionUpdate === "user_message_chunk" && obj(u._meta).interjection === true) hasRead(str(obj(obj(u.content)._meta).displayText));
            if (ends) return true;
        }
        return false;
    };
    let looking: NodeJS.Timeout | undefined;
    const looks = (): void => { looking ??= setInterval(() => { if (x.put.some((p) => p.sent) && !wire.gone) { if (!x.over) follows(); } else { clearInterval(looking); looking = undefined; } }, LOOKS).unref(); };

    // ---------- its turns ----------

    /** The turn that Agorable has asked for is over once that's answered, if nothing has said so before. */
    const waits = (n: number, turn: string): void => {
        x.at = n;
        const answer = (u: Json): void => { if (!wire.gone) hear({ method: ANSWER, params: { update: { prompt_id: turn, ...u } } }); };
        wire.awaits(n, (r) => answer({ stop_reason: r.stopReason }), (err) => answer({ stop_reason: "error", error: { message: err.message, ...(err instanceof Refused ? { code: err.code, data: err.data } : {}) } }));
    };
    /** That's the one that runs now. None: it's between two of them, or at rest. */
    const runs = (turn: string, text: string): void => {
        if (turn === (x.runs ?? "")) return;
        x.runs = turn || null;
        if (!turn) return;
        // (a stop is only about the one that runs then, and this one still waited)
        if (turn === x.mine && x.halted) return cancel();
        if (turn !== x.mine) {
            const first = !x.busy;
            if (first) begins();
            if (!hasRead(text) && first) tell({ is: "read", text });
        }
        sends();
    };
    const ends = (u: Json, kind: string): void => {
        // (the one that Agorable has asked for comes next. For whoever waits for that, it's all the same turn)
        if (x.mine && u.prompt_id !== x.mine) { x.part++; return; }
        if (!x.busy) return;
        x.over = { u, kind };
        settles();
    };
    /** It's over, and what it has read until then is told first. What it hasn't is a turn of its own, and that begins at once (unless it was
     *  stopped). When there's none, it has read everything, and doesn't say so where that was looked for. */
    const settles = (late = LATE): void => {
        if (wire.gone) return;
        const { u, kind } = x.over!, stopped = u.stop_reason === "cancelled", waits = (): boolean => x.put.some((p) => p.sent), next = x.held.some((m) => !!m.params.runningPromptId), answered = x.held.some((m) => m.method === ANSWER);
        if (waits()) {
            const whole = follows(str(u.prompt_id));
            if (waits() && !(whole && (stopped || next))) {
                if (late > 0 && !(whole && answered)) { setTimeout(() => settles(late - MOMENT), MOMENT); return; }
                if (!stopped && !next) for (const p of x.put.filter((p) => p.sent)) hasRead(p.text);
            }
        }
        x.over = null;
        over(u, kind);
        while (x.held.length && !x.over) means(x.held.shift()!);
        sends();
    };
    const over = ({ stop_reason: why, error }: Json, kind: string): void => {
        const { refused, halted } = x, behind = left();
        Object.assign(x, { busy: false, mine: null, at: null, runs: null, calls: Object.fromEntries(Object.entries(x.calls).filter(([, c]) => c.by)) });
        drop((m) => !helperOf(m, x.talk));
        if (why === "error") return tell(wrong(obj(error), behind));
        if (WHY[str(why)]) return tell({ is: "failed", why: WHY[str(why)]!, behind });
        if (why !== "cancelled") return tell({ is: "done", last: x.last, behind });
        if (refused && !halted) return tell({ is: "stopped", refused, behind });
        // (after a no, it still reads them)
        const lost = kind !== "PermissionRejected";
        if (lost) x.put = [];
        tell({ is: "stopped", behind, ...(lost ? { unread: true } : {}) });
    };

    // ---------- what it tells ----------

    let full = 0;
    const means = (m: Message): void => {
        const p = m.params, u = obj(p.update), by = p.sessionId === x.talk ? "" : str(p.sessionId), id = str(u.toolCallId), used = Number(obj(p._meta).totalTokens);
        if (m.method === "session/request_permission") { void asks(m); return; }
        if (m.id !== undefined) return wire.refuse(m.id);
        if (m.method === ANSWER) { if (u.prompt_id === x.mine) ends(u, ""); return; }
        if (m.method === "_x.ai/queue/changed") { if (!by) runs(str(p.runningPromptId), str(p.runningText)); return; }
        if (used && !by && used !== full) tell({ is: "context", used: full = used, size: x.sizes[x.model] ?? 0 });
        // (nothing says that it has worked this time, except for what comes then)
        if (!by && x.again && /^(agent_(message|thought)_chunk|tool_call)$/.test(str(u.sessionUpdate))) { x.again = false; tell({ is: "tool-over", id: AGAIN }); }
        switch (u.sessionUpdate) {
            case "agent_message_chunk": {
                const text = str(obj(u.content).text), is = `${x.turn}.${x.part}`;
                if (by || !text || !x.busy || x.halted) return;
                // (what it has read comes before what it says to that)
                if (is !== x.saying) { x.saying = is; x.last = ""; if (x.put.some((p) => p.sent)) follows(); }
                x.last += text;
                return tell({ is: "writes", id: is, text });
            }
            // (each answer of its model is a message, whether it has done something in between or has only read one more)
            case "response_completed": if (!by) x.part++; return;
            case "tool_call": {
                const c = x.calls[id] = { name: str(obj(obj(u._meta)["x.ai/tool"]).name) || str(u.title), input: obj(u.rawInput), by };
                if (by || !x.busy) return;
                x.part++;
                return tell({ is: "tool", id, what: doing(act(c)) });
            }
            case "tool_call_update": {
                const c = x.calls[id];
                if (!c) return;
                if (u.rawInput != null) c.input = obj(u.rawInput);
                if (u.status !== "completed" && u.status !== "failed") return;
                delete x.calls[id];
                const why = u.status === "failed" && !obj(u._meta).toolNotRun ? blockedBy(all(u.content).map((x) => str(obj(x.content).text)).join("\n")) : "", a = act(c);
                if (why) return tell({ is: "blocked", id, ...asking(a), why: isFor(a) === "no" ? notThere(a.does === "read") : why });
                return by ? undefined : tell({ is: "tool-over", id });
            }
            // (that can be up to fifty times, and it waits longer and longer in between)
            case "retry_state": if (!by && x.busy && !x.again && u.type === "retrying") { x.again = true; tell({ is: "tool", id: AGAIN, what: u.error_type === "http" ? "Trying to reach Grok again" : "Trying again, as Grok has too much to do" }); } return;
            case "turn_completed": if (!by) ends(u, str(obj(p._meta).cancellationCategory)); return;
            case "session_info_update": if (!by && str(u.title).trim()) tell({ is: "titled", title: short(str(u.title), 60) }); return;
            // (before it's joined, that's only what it was on the last time)
            case "model_changed": if (!by && x.model && u.model_id && u.model_id !== x.model) tell({ is: "runs", model: x.model = str(u.model_id) }); return;
            // (somebody who helped it with that isn't asked any more)
            case "interaction_resolved": return drop((m) => obj(m.params.toolCall).toolCallId === u.tool_call_id);
            case "background_tasks": {
                if (by) return;
                const was = left();
                x.tasks = all(u.tasks).filter((t) => t.status === "running").map((t) => ({ id: t.task_id, type: t.kind, description: t.description, command: t.command }));
                for (const b of was) if (!left().some((l) => l.id === b.id)) tell({ is: "tool-over", id: b.id });
                return;
            }
            case "subagent_spawned": x.helpers[str(u.child_session_id)] = { id: str(u.subagent_id), what: short(str(u.description)) || "Somebody who helps it" }; return;
            case "subagent_finished": {
                const who = str(u.child_session_id);
                delete x.helpers[who];
                drop((m) => helperOf(m, x.talk) === who);
                for (const [id, c] of Object.entries(x.calls)) if (c.by === who) delete x.calls[id];
                return tell({ is: "tool-over", id: str(u.subagent_id) });
            }
            case "scheduled_task_created": if (!by) x.timers[str(u.task_id)] = str(u.human_schedule); return;
            case "scheduled_task_deleted": delete x.timers[str(u.task_id)]; return tell({ is: "tool-over", id: str(u.task_id) });
        }
    };
    let isUp = (): void => {};
    const up = new Promise<void>((r) => { isUp = r; }), hear = (m: Message): void => { if (m.method === "_x.ai/mcp_initialized") isUp(); else if (x.over) x.held.push(m); else means(m); };

    // ---------- what it asks ----------

    /** What it's answered without asking the user, as far as it's about a file. */
    const isFor = (a: Act): "yes" | "no" | null => (a.does === "write" || a.does === "read" ? decided({ kind: a.does === "read" ? "read" : "edit", input: {}, files: [path.resolve(x.s.cwd, a.file)], diffs: [] }, x.s) : null);
    const asks = async (m: Message): Promise<void> => {
        const t = obj(m.params.toolCall), id = str(t.toolCallId), by = helperOf(m, x.talk), { permissions, cwd } = x.s, c = x.calls[id] ?? { name: str(obj(obj(t._meta)["x.ai/tool"]).name) || str(t.title), input: {}, by };
        const a = act({ ...c, ...(t.rawInput == null ? {} : { input: obj(t.rawInput) }) }), seen = asking(a), says = (yes: "yes" | "no"): void => wire.answer(m.id!, answers(pick(all(m.params.options), yes)));
        if (a.does === "nothing") return says("yes");
        if (!by && !x.busy) return wire.answer(m.id!, answers(undefined));
        const said = isFor(a), stops = (): void => { if (!by) x.refused = inShort(seen); };
        if (said === "no") { tell({ is: "blocked", id, ...seen, why: notThere(a.does === "read") }); stops(); return says("no"); }
        // (at the other levels it only asks about what the user, or Agorable, wants to be asked about)
        if (said && (permissions === "ask" || permissions === "edits")) return says("yes");
        const answer = await ask(m, { ...seen, always: permissions === "ask" && a.does === "write" && isFree(path.resolve(cwd, a.file), [cwd]), ...(by ? { by: x.helpers[by]?.what || "Somebody who helps it" } : {}) });
        // (its own answers for "always" are kept for good, or are about more than that)
        if (answer === "always") x.s.permissions = "edits";
        if (answer === "no") stops();
        if (answer) says(answer === "no" ? "no" : "yes"); else wire.answer(m.id!, answers(undefined));
    };

    const wire = start(hear), link: Link = {
        talk: x.talk, say, async push(text) { await say(text); },
        stop() { if (!x.busy || x.halted) return; x.halted = true; cancel(); drop(); },
        close: () => wire.leave(),
        // (it starts again after that)
        ways: () => [signsIn(there(program, NAME), ["login"], at)],
        ...(wire.stays ? { keeps: () => (x.talk ? { ...x, n: wire.n } : null) } : {}),
    };
    void wire.ended.then((why) => ears.lost(`${NAME} isn't there any more: ${why}`));
    return { wire, link, waits, up, goesOn(asked) { for (const m of asked) void asks(m); if (x.over) settles(); looks(); } };
}

/** How long the servers that it has may take to come up. One that takes longer is there later. */
const COMES_UP = 10_000;

/** told: what it's told about itself, in all that it was told when the conversation began. (Otherwise it would go on with that) */
async function join({ start, ears, at }: Now, home: string, told: string | null, s: Start): Promise<Link> {
    const { cwd, own, permissions, reads, guarded, hidden, resume } = s;
    const x: It = { home, s: { cwd, own, permissions, reads, guarded, hidden }, talk: resume ?? "", model: "", sizes: {}, busy: false, turn: 0, part: 0, saying: "", last: "", halted: false, refused: "", mine: null, at: null, runs: null, put: [], alone: false, log: "", from: 0, over: null, held: [], calls: {}, again: false, tasks: [], helpers: {}, timers: {}, asked: [] };
    const { wire, link, up } = speaks(x, { start, ears, at }), met = await meet(wire);
    try {
        // (those of its folder as well: it only looks for them there until the user has brought Claude Code's settings into Grok's)
        const has = servers(met, s, s.there()), talk = await talkWith(wire, met, resume, { cwd: really(cwd) || cwd, mcpServers: has, ...(told ? { _meta: { systemPromptOverride: told } } : {}) });
        x.talk = link.talk = talk.id;
        x.sizes = Object.fromEntries(all(talk.models.availableModels).map((m) => [str(m.modelId), Number(obj(m._meta).totalContextTokens) || 0]));
        if (s.model !== "default") await put(wire, talk, "model", s.model);
        if (s.effort) await put(wire, talk, "thought_level", s.effort).catch(() => { /* that model can't, and does it in its own way */ });
        const on = onNow(talk);
        if (on.model) { x.model = on.model; void ears.tell({ is: "runs", ...on }); }
        // (it doesn't wait for them by itself, and its model would be told that there are no such tools)
        if (has.length > 1) await Promise.race([up, wire.ended, new Promise((r) => { setTimeout(r, COMES_UP).unref(); })]);
    } catch (err) {
        if (isOut(err, met)) { x.talk = link.talk = ""; void ears.tell({ is: "account", out: true }); } else if (resume && !kept(home, resume)) throw new Error("it has no such conversation any more."); else throw err;
    }
    return link;
}
/** Goes on with one that has gone on by itself. What it has said meanwhile comes now, and what it had asked before that is asked again. */
async function again(now: Now, was: Joined): Promise<Link> {
    const { n, asked, ...rest } = was as unknown as It & { n: number }, x: It = { ...rest, asked: [] }, { wire, link, waits, goesOn } = speaks(x, now);
    // (the last one may have asked for something that isn't noted, and what's answered to that isn't for this one)
    wire.n = n + 1000;
    if (x.at !== null && x.mine) waits(x.at, x.mine);
    // (once it's joined)
    setImmediate(() => goesOn(asked));
    return link;
}
/** (What it says on the side is for whoever looks for what's wrong with it. What's wrong here isn't) */
const joined = (at: Place, joins: (now: Now) => Promise<Link>): ReturnType<typeof served> => served((hear, starts) => new Wire(starts, hear, (line) => { if (line.startsWith("Agorable")) console.error(line); }), (start, ears) => joins({ start, ears, at }));

// ---------- its options ----------

/** What cuts Agorable off from it, or makes it something else than a conversation. */
const OURS = new Set(["-p", "--single", "--prompt-json", "--prompt-file", "-r", "--resume", "-c", "--continue", "-s", "--session-id", "--fork", "--fork-session", "--agent", "--agents", "--cwd", "-w", "--worktree", "--worktree-ref", "--restore-code", "--output-format", "--json-schema", "--include-partial-messages", "--system-prompt", "--system-prompt-file", "--system-prompt-override",
    "--append-system-prompt", "--max-turns", "--minimal", "--leader", "--leader-socket", "--memory-flush", "--oauth", "-v", "--version", "-h", "--help"]);

/** What it's told about itself is between these, so that it can be told something else the next time. */
const [FROM, TO] = ["<agorable>", "</agorable>"];

/** What only counts in its terminal. */
const THERE: Record<string, string> = { "--rules": "Write that in its instructions.", "--append-system-prompt": "Write that in its instructions.", "--add-dir": "It can still read files elsewhere, and it asks before it changes them." };
function refuses(options: string[]): string | null {
    for (const o of options) {
        const name = o.split("=")[0]!;
        if (/^(--permission-mode|--always-approve|--yolo)$/.test(name)) return `${name} is on its card already, under “Permissions”.`;
        if (/^(-m|--model|--reasoning-effort|--effort)$/.test(name)) return `${name} is on its card already, under “Model”.`;
        if (THERE[name]) return `${NAME} only takes ${name} in its terminal. ${THERE[name]}`;
        if (OURS.has(name)) return `Agorable uses ${name} itself, to talk with ${NAME}.`;
    }
    return null;
}
/** Those about its tools are written in its file, and not only in its options: see the top. */
function sorted(options: string[]): { only: string[]; without: string[]; rest: string[] } {
    const only: string[] = [], without = ["ask_user_question", "enter_plan_mode", "exit_plan_mode"], rest: string[] = [], list = (s = ""): string[] => s.split(/[,\s]+/).filter(Boolean);
    for (let i = 0; i < options.length; i++) {
        const [, name, value] = /^(--tools|--disallowed-tools|--disable-web-search)(?:=([\s\S]*))?$/.exec(options[i]!) ?? [];
        if (!name) rest.push(options[i]!);
        else if (name === "--disable-web-search") without.push("web_search", "web_fetch");
        else (name === "--tools" ? only : without).push(...list(value ?? options[++i]));
    }
    // (Agorable's own are used with these)
    return { only: only.length ? [...new Set([...only, "use_tool", "search_tool"])] : [], without, rest };
}

/** What its own folder in Agorable begins with. Without that it would also go by what the user has set up in Claude Code and in Cursor: their
 *  instructions, hooks, skills and servers, and what they allow there without being asked. What's in the folder that somebody works in counts
 *  as before, but for a CLAUDE.md in `.claude` and the hooks of other programs: that's the same switch. (Their rules are that too, and those a
 *  project has more often. The servers of its .mcp.json come from Agorable, and `imported` is what it notes once it has taken all that over) */
const APART = `# In Agorable, Grok goes by what's in this folder, and not by what you've set up in Claude Code or Cursor.
[claude_compat]
imported = true

[compat.claude]
agents = false
hooks = false
mcps = false

[compat.cursor]
hooks = false
mcps = false

[skills]
ignore = ["~/.claude/skills", "~/.claude/commands", "~/.cursor/skills", "~/.cursor/commands"]
`;

export const grok: Harness = {
    info: { id: "grok", name: "Grok", program: NAME, plan: "Your Grok plan", site: "https://docs.x.ai/build/overview", config: "GROK_HOME", models: [], usual: null },
    inside: { secret: ["auth.json"], rules: ["config.toml", "hooks"], begins: () => ({ "config.toml": APART }), usual: ".grok", servers: ["config.toml"] },

    async find(own) {
        program = locate("grok", "AGORABLE_GROK", [path.join(os.homedir(), ".grok", "bin")], own);
        if (!program) return null;
        // (there are others with that name)
        const { ok, out } = await printed(program, ["--version"], own ?? {});
        return ok ? /^grok (\d[\w.-]*) \(/m.exec(out)?.[1] ?? null : null;
    },
    async has({ cwd, env }) {
        const { out } = program ? await printed(program, ["models"], { ms: 30_000, cwd, env }) : { out: "" }, home = homeOf({ ...process.env, ...env });
        const known = (settingsIn(path.join(home, "models_cache.json")).models ?? {}) as Record<string, { info?: { name?: string; reasoning_effort?: string | null; reasoning_efforts?: { value?: string }[]; context_window?: number } }>;
        const level = settingOf(read(path.join(home, "config.toml")) ?? "", "models", "default_reasoning_effort"), usual = /^default model: ([\w.:/-]+)/im.exec(out)?.[1];
        const models = [...out.matchAll(/^\s+[*-] ([\w.:/-]+)/gm)].map(([, id]): Model => {
            const is = known[id!]?.info, efforts = inOrder((is?.reasoning_efforts ?? []).map((e) => str(e.value)).filter(Boolean)), effort = level && id === usual && efforts.includes(level) ? level : is?.reasoning_effort;
            return { id: id!, name: is?.name || id!, ...(efforts.length ? { efforts, ...(effort ? { effort } : {}) } : {}), ...(is?.context_window ? { room: is.context_window } : {}) };
        });
        return { models, usual: usual ? { model: usual, effort: models.find((m) => m.id === usual)?.effort ?? null } : null, signed: /^you are logged in\b/im.test(out) ? true : /^you are not (authenticated|logged in)\b/im.test(out) ? false : null };
    },
    ways: async (at) => ({ all: [signsIn(there(program, NAME), ["login"], at)] }),
    settles: ({ env }) => [path.join(homeOf({ ...process.env, ...env }), "config.toml")],
    past,
    // (what's longer goes in a file, that its model is told to read)
    takes: { most: 90_000 },

    // (it has one memory for all the copies of a repository, called as that is where they come from, and one for each other folder)
    knows(folder, env) {
        const at = path.resolve(folder), whole = repository(at), url = /^\[remote "origin"\][^[]*?^\s*url\s*=\s*(\S+)/m.exec(read(path.join(whole, ".git", "config")) ?? "")?.[1] ?? "";
        const from = /^(?:\w+:\/\/)?(?:[^@/]+@)?[^/:]+(?::\d+)?[:/](.+?)(?:\.git)?\/?$/.exec(url)?.[1], of = from ?? (really(at) || at);
        const dir = path.join(homeOf({ ...process.env, ...env }), "memory-v2", "workspaces", `${plainly(path.basename(of))}-${blake3(of).slice(0, 8)}`, "topics");
        return { dir, about: from ? whole : at };
    },

    launch(s) {
        const { permissions, options, env, ownMemory, guarded, hidden, own, cwd, run, bin, resume, instructions, url, key } = s, no = refuses(options), { only, without, rest } = sorted(options);
        // (one that was fine in its terminal may still be on its card)
        if (no) throw new Error(no);
        const file = there(program, NAME), agent = path.join(run, "agorable.md"), all = around(env, { bin, url, key });
        const words = `${FROM}
${instructions.trim()}

You work in ${cwd}.
The tools of the "agorable" server are used with use_tool, by names such as agorable__say. What each of them takes is in what search_tool says about "agorable": look for that once, before the first one.
${TO}`;
        // Where its own judge decides, it still has to ask before it writes through a link, or what other programs go by. That's what this
        // hook is for. (It can't have a header, but the key is filled in there)
        const hook = `${url}/hook/PreToolUse?key=\${AGORABLE_KEY}&${freeIn([own, cwd])}`;
        write(agent, `---
name: agorable
description: Somebody who lives in Agorable
promptMode: extend
${only.length ? `tools: ${only.join(", ")}\n` : ""}disallowedTools: ${without.join(", ")}
${permissions === "auto" ? `hooks:\n  PreToolUse:\n    - hooks:\n        - type: http\n          url: ${JSON.stringify(hook)}\n` : ""}---

${words}
`);
        // A conversation that goes on keeps the folder it had, and what it was told when it began: its name, its memory, who else is there.
        const home = homeOf({ ...process.env, ...all }), at = really(cwd) || cwd, was = resume ? kept(home, resume) : null, before = was && along(home, was, at), told = before && read(path.join(before, "system_prompt.txt"));
        if (before && before !== was) { const file = path.join(before, "summary.json"), s = settingsIn(file); write(file, JSON.stringify({ ...s, info: { ...obj(s.info), cwd: at } }, null, 2)); }
        const now = told && told.includes(FROM) && told.includes(TO) ? told.slice(0, told.indexOf(FROM)) + words + told.slice(told.lastIndexOf(TO) + TO.length) : null;
        const how = {
            file, cwd,
            args: ["--trust", "--permission-mode", MODES[permissions], "--allow", "MCPTool(agorable__*)", ...(permissions === "auto" ? mayWrite([own]) : []), ...mayNot("Edit", guarded), ...mayNot("Read", hidden), ...rest, "agent", "--no-leader", "--agent-profile", agent, "stdio"],
            // (it can have one process for all of its windows, and then that file wouldn't count)
            env: { ...all, GROK_SHARED_DAEMON: "0", ...(ownMemory ? {} : { GROK_MEMORY: "0" }) },
        };
        return { ...how, served: joined(how, (to) => join(to, home, now, s)) };
    },
    again: (was, at) => joined(at, (now) => again(now, was)),

    refuses,
    reads: ["AGENTS.md", "AGENT.md", "CLAUDE.md"],
    once({ cwd, model, effort, permissions, options, env, plain }) {
        // (nobody can be asked then: whatever it would have to ask about is a no, whoever would decide otherwise)
        const no = (...tools: string[]): string[] => tools.flatMap((t) => ["--deny", t]);
        const may = plain ? ["--no-memory", "--tools", "todo_write", "--disallowed-tools", "search_tool,use_tool"]
            : ["--permission-mode", MODES[permissions], ...(permissions === "edits" ? [...mayWrite([cwd]), ...mayNot("Edit", setupIn(cwd)), ...no("Bash", "WebFetch", "MCPTool")] : permissions === "ask" ? no("Edit", "Bash", "WebFetch", "MCPTool") : [])];
        return {
            file: there(program, NAME), args: ["--output-format", "json", ...may, ...(model === "default" ? [] : ["--model", model]), ...(effort ? ["--reasoning-effort", effort] : []), ...options, "--single", "-"], cwd, env: withEnv(cleanEnv(), { ...env, GROK_SHARED_DAEMON: "0" }),
            read(out) {
                const said = settingsOf(out.slice(out.search(/^\{/m), out.lastIndexOf("}") + 1)), text = str(said.text).trim();
                return text && said.type !== "error" ? { text } : { wrong: short(str(said.message) || out, 400) || "It ended without an answer." };
            },
        };
    },

    // (only where its own judge decides: see launch)
    report(event, body): Report {
        const a = act({ name: str(body.toolName), input: obj(body.toolInput) });
        return { is: "nothing", ...(a.does === "write" && strays(path.resolve(str(body.cwd), a.file), freeOf(body)) ? { answer: { hookSpecificOutput: { hookEventName: event, permissionDecision: "ask", permissionDecisionReason: "In Agorable, it asks first." } } } : {}) };
    },
    // (there's no screen, and all the rest is told)
    signIn: null, setup: () => false, out: () => false, gate: () => null, session: () => null, permissions: () => null, title: () => null, holds: () => false, busy: () => false, hurries: () => false,
    keys: { down: "\x1b[B", up: "\x1b[A", enter: "\r", stop: "\x1b" },
};

/** The name it gives a folder's things: BLAKE3, for no more than a kilobyte. (Node doesn't have that one) */
export function blake3(text: string): string {
    const bytes = Buffer.from(text), start = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19], blocks = Math.max(1, Math.ceil(bytes.length / 64)), turn = (x: number, n: number): number => (x >>> n) | (x << (32 - n));
    if (bytes.length > 1024) return "";
    let own = start;
    for (let b = 0; b < blocks; b++) {
        const block = Buffer.alloc(64), size = bytes.copy(block, 0, b * 64), v = [...own, ...start.slice(0, 4), 0, 0, size, (b ? 0 : 1) | (b === blocks - 1 ? 10 : 0)];
        let m = Array.from({ length: 16 }, (_, i) => block.readUInt32LE(i * 4));
        const mix = (a: number, b: number, c: number, d: number, x: number, y: number): void => {
            for (const [n, r, s] of [[x, 16, 12], [y, 8, 7]] as const) { v[a] = (v[a]! + v[b]! + m[n]!) | 0; v[d] = turn(v[d]! ^ v[a]!, r); v[c] = (v[c]! + v[d]!) | 0; v[b] = turn(v[b]! ^ v[c]!, s); }
        };
        for (let round = 0; round < 7; round++) {
            for (let i = 0; i < 4; i++) mix(i, 4 + i, 8 + i, 12 + i, 2 * i, 2 * i + 1);
            for (let i = 0; i < 4; i++) mix(i, 4 + ((i + 1) % 4), 8 + ((i + 2) % 4), 12 + ((i + 3) % 4), 8 + 2 * i, 9 + 2 * i);
            m = [2, 6, 3, 10, 7, 0, 4, 13, 1, 11, 12, 5, 9, 14, 15, 8].map((i) => m[i]!);
        }
        own = own.map((_, i) => (v[i]! ^ v[i + 8]!) >>> 0);
    }
    return own.map((w) => Buffer.from(Uint32Array.of(w).buffer).toString("hex")).join("");
}
/** One of its settings, as it writes them itself: on a line of its own, in its part of the file. */
function settingOf(toml: string, part: string, key: string): string | null {
    let at = "";
    for (const line of toml.split(/\r?\n/)) {
        at = /^\s*\[([^\[\]]+)\]/.exec(line)?.[1]?.trim() ?? at;
        const [, k, v] = /^\s*([\w.]+)\s*=\s*["']([^"']*)["']/.exec(line) ?? [];
        if (k && (at ? `${at}.${k}` : k) === `${part}.${key}`) return v!;
    }
    return null;
}
/** Settings in one piece, as somebody has written them, or nothing. */
function settingsOf(text: string | undefined): Json {
    try { return (JSON.parse(text || "{}") ?? {}) as Json; } catch { return {}; }
}
