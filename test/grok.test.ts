// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Grok Build: what a real one said when it was tried (1.0.122, on Windows, with a model that does what it's told), and all the rest on a
// stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { copilot } from "../src/core/copilot.ts";
import { blake3, grok } from "../src/core/grok.ts";
import type { Harness, Link, Report, Start } from "../src/core/harness.ts";
import type { Hears } from "../src/core/running.ts";
import { Server } from "../src/core/server.ts";
import type { Permissions } from "../src/shared/types.ts";
import { folder as anyFolder, until } from "./help.ts";
import { begin, linesOf, shown, standIn, works } from "./others.ts";

process.env.AGORABLE_GROK = standIn("grok");
/** (By the name it has in the end: on some systems, temporary folders are behind a link) */
const folder = (): string => fs.realpathSync.native(anyFolder()), slashes = (f: string): string => f.replaceAll("\\", "/"), pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
/** Two names for one folder, and in there a link that leads out of it, and one that leads nowhere yet. */
function linked(): { real: string; link: string } {
    const dir = folder(), real = path.join(dir, "real"), link = path.join(dir, "link"), other = path.join(dir, "other");
    for (const d of [real, other]) fs.mkdirSync(d);
    for (const [to, at] of [[real, link], [other, path.join(real, "out")], [path.join(dir, "nothing"), path.join(real, "nowhere")]] as const) fs.symlinkSync(to, at, "junction");
    return { real, link };
}

/** What it's started with, in folders of its own. */
function starting(o: Partial<Start> = {}): Start {
    const dir = folder(), [home, cwd, own, run] = ["home", "cake", "own", "run"].map((d) => path.join(dir, d)) as [string, string, string, string];
    for (const d of [home, cwd, own, run]) fs.mkdirSync(d);
    return { name: "Boo", model: "default", effort: null, chat: false, own, cwd, permissions: "ask", options: [], env: { GROK_HOME: home }, reads: [], ownMemory: false, guarded: [path.join(own, "allowed.json")], hidden: [path.join(own, "door.json")], run, trusted: true, keeps: path.join(dir, "keeps"), bin: path.join(dir, "bin"), resume: null, instructions: "Your name is Boo.", url: "http://127.0.0.1:1", key: "s3cret", tools: () => [], ...o };
}
type Said = Record<string, any>;
/** One that it's spoken with, without a program: wrote is what it was given and hears has it say something. open: what it has asked, and nobody has
 *  answered yet. */
async function alone(o: Partial<Start> = {}) {
    await grok.find();
    const start = starting(o), told: Report[] = [], wrote: Said[] = [], open: ((a: string | null) => void)[] = [];
    let line!: Hears["line"];
    const link = grok.launch(start).served!.join({} as unknown as string, {
        tell(r, gone) {
            told.push(r);
            return new Promise((done) => { if (r.is !== "asks") return done(null); const answer = (a: string | null): void => { if (open.includes(answer)) open.splice(open.indexOf(answer), 1); done(a); }; open.push(answer); gone!.addEventListener("abort", () => answer(null)); });
        },
        lost: () => {},
    }, (h) => { line = h.line; return { write: (l) => { wrote.push(JSON.parse(l) as Said); }, leave() {} }; });
    link.catch(() => {});
    return { start, told, wrote, open, link, hears: (m: object) => line(JSON.stringify(m), false), log: path.join(start.env.GROK_HOME!, "sessions", "cake") };
}
/** The same, once it's at something. its: what it tells about that. */
async function atWork(o: Partial<Start> = {}) {
    const t = await alone(o), sessionId = "a-talk", answers = async (result: object): Promise<void> => { const { id } = await until(() => t.wrote.shift()); t.hears({ id, result }); };
    await answers({ protocolVersion: 1, agentCapabilities: { sessionCapabilities: { resume: {} } }, authMethods: [] });
    await answers({ sessionId, models: {}, configOptions: [] });
    void (await t.link).say("Go on.");
    const { params: { _meta: { promptId } } } = await until(() => t.wrote.shift());
    t.hears({ method: "_x.ai/queue/changed", params: { sessionId, entries: [], runningPromptId: promptId, runningText: "Go on." } });
    t.told.length = 0;
    return { ...t, sessionId, its: (update: object) => t.hears({ method: "session/update", params: { sessionId, update } }) };
}
interface Line { part?: string; does?: [what: "say" | "push" | "stop" | "answers", text?: string]; over?: string; log?: object; from?: Said; to?: { id?: number; method?: string; promptId?: string; answer?: string | null } }
/** What a real one said that day, as if it did now: each of its lines comes once Agorable has done what it did then, and that has to be the
 *  same. What's told of it, by the parts of that. */
async function played(name: string, permissions: Permissions): Promise<Record<string, Report[]>> {
    const t = await alone({ permissions }), parts: Record<string, Report[]> = {}, ids = new Map<string, string>();
    const fill = (o: object): string => { let s = JSON.stringify(o).replaceAll("{cwd}", slashes(t.start.cwd)).replaceAll("{own}", slashes(t.start.own)); for (const [was, is] of ids) s = s.replaceAll(was, is); return s; };
    let link: Link | null = null, part = "", ends = 0;
    void t.link.then((l) => { link = l; });
    for (const l of linesOf("grok", name) as Line[]) {
        if (l.part) { parts[part] = t.told.splice(0); part = l.part; ends = 0; }
        if (l.to) {
            const is = await until(() => t.wrote.shift());
            if (l.to.promptId) ids.set(l.to.promptId, is.params._meta.promptId as string);
            assert.deepEqual(is.method ? [is.id, is.method] : [is.id, is.result.outcome.optionId ?? null], l.to.method ? [l.to.id, l.to.method] : [l.to.id, l.to.answer]);
        }
        if (l.from) t.hears(JSON.parse(fill(l.from)) as object);
        // (where it keeps that is known by its name)
        if (l.from?.result?.sessionId) { t.log = path.join(t.log, l.from.result.sessionId as string); fs.mkdirSync(t.log, { recursive: true }); fs.writeFileSync(path.join(t.log, "summary.json"), "{}"); }
        if (l.log) fs.appendFileSync(path.join(t.log, "updates.jsonl"), `${fill(l.log)}\n`);
        if (l.over) { ends++; await until(() => t.told.filter((r) => ["done", "failed", "stopped"].includes(r.is)).length >= ends); }
        if (l.does) {
            const [what, text = ""] = JSON.parse(fill(l.does)) as NonNullable<Line["does"]>, it = await until(() => link);
            if (what === "answers") (await until(() => t.open[0]))(text); else if (what === "stop") it.stop(); else void it[what](text);
        }
        await new Promise(setImmediate);
    }
    parts[part] = t.told.splice(0);
    return parts;
}
/** That in short: without what the model said about each thing that it did, and without what's only numbers. */
const short = (all: Report[]): unknown[] => {
    const out: unknown[] = [];
    let id = "";
    for (const r of all) {
        const last = out.at(-1);
        if (r.is === "writes") { if (r.id === id) out[out.length - 1] = `${String(last)}${r.text}`; else if (!/^Doing \w+\. $/.test(r.text)) out.push(`writes ${r.text}`); id = r.id; } else if (r.is === "read") out.push(`reads ${r.text.split("\n")[0]!.slice(0, 40)}`); else if (r.is === "tool") out.push(r.what); else if (r.is === "titled") out.push(`titled ${r.title}`);
        else if (r.is === "asks") out.push(["asks", r.what, r.detail, ...(r.change ? [`${r.change.before} → ${r.change.after}`] : []), ...(r.always ? ["always"] : []), ...(r.by ? [r.by] : [])]); else if (r.is === "blocked") out.push(["blocked", r.what, r.detail, r.why]);
        else if (r.is === "done") out.push(["done", r.last, ...(r.behind as { what: string }[]).map((b) => b.what)]); else if (r.is === "stopped") out.push(["stopped", ...(r.refused ? [r.refused] : []), ...(r.unread ? ["unread"] : [])]); else if (r.is === "failed") out.push(["failed", r.why]);
    }
    return out;
};

test("what a real one told: what it does, what it asks, and how each of its turns ends", async () => {
    const all = await played("talk", "ask"), is = (part: string): unknown[] => short(all[part]!).filter((x) => part === "what it does" || !String(x).startsWith("titled")), C = "node -e 1", OURS = "That's one of the files that Agorable keeps for itself, or one that would tell every chat what to do. Nobody else writes there.";
    assert.deepEqual(all[""]!.filter((r) => r.is !== "context"), [{ is: "runs", model: "pretend", effort: null }]);
    assert.deepEqual(is("what it does"), ["reads We bake a cake for Friday, and it's abou", "titled We bake a cake for Friday, and it's about plums.",
        "Writing in cake.md", ["asks", "Write a file", "cake.md", " → eggs", "always"], "Writing in cake.md", "Writing in mine.md", "Reading cake.md", "Reading .", "Looking for `plums`", "Runs it", ["asks", "Run a command", C], "Runs it", null, null, "writes It is done. ", ["done", "It is done. "]], "after “always” it isn't asked about those any more, and what Agorable's own tools do is seen anyway");
    const first = all["what it does"]!, over = first.filter((r) => r.is === "tool-over").map((r) => r.id), full = first.filter((r) => r.is === "context");
    assert.deepEqual(first.flatMap((r) => (r.is === "tool" ? [r.id] : [])), over, "all of that is over, and in that order");
    assert.ok(full.length > 1 && full.every((r, i) => r.size === 128_000 && r.used > 1000 && r.used !== full[i - 1]?.used), "how full its context is, when that has changed");
    assert.deepEqual(is("one that nobody writes in").slice(1), ["Writing in allowed.json", ["blocked", "Write a file", (all["one that nobody writes in"]!.find((r) => r.is === "blocked") as { detail: string }).detail, OURS], "writes two ", ["done", "two "]]);
    assert.deepEqual(is("a no, with something put in"), ["reads !run node -e 2", "Runs it", ["asks", "Run a command", "node -e 2"], ["stopped", "Run a command: node -e 2"], "reads say after that", "writes after that ", ["done", "after that "]], "what was put in is a turn of its own then");
    assert.deepEqual(is("two put in").slice(3), ["reads !wait 500", "writes three ", "reads !wait 500", ["done", "three "]].sort((a, b) => Number(Array.isArray(a)) - Number(Array.isArray(b))), "both have joined it");
    assert.deepEqual(is("stopped, with one put in").slice(2), [["asks", "Run a command", 'node -e "setTimeout(()=>console.log(1),9000)"'], ["stopped", "unread"]]);
    assert.deepEqual(is("left going behind"), ['reads !bg node -e "setTimeout(()=>console.log(', "Runs it behind", ["asks", "Run a command", `node -e "setTimeout(()=>console.log('over'),1200)"`], "writes it goes on ", ["done", "it goes on ", "Runs it behind"], "reads <system-reminder>", "writes it goes on ", ["done", "it goes on "]], "and it begins again by itself once that's over");
    assert.deepEqual(is("somebody who helps, and a no to them"), ['reads !tool spawn_subagent {"description":"Cou', "Having somebody help: Count the plums", ["asks", "Have somebody help", "Count the plums\n!run node -e 3\nsay counted"], "writes somebody counts ", ["done", "somebody counts ", "Count the plums"], ["asks", "Run a command", "node -e 3", "Count the plums"]]);
    assert.equal(all["somebody who helps, and a no to them"]!.at(-1)!.is, "tool-over", "they're gone after that");
    assert.deepEqual(is("it goes wrong").slice(1), [["failed", "x: The pretend model says no"]]);
    assert.deepEqual(is("a timer").slice(1), ["Using scheduler create", ["asks", "Use scheduler create", '{"interval":"1m","prompt":"say it is time","recurring":true}'], "writes four ", ["done", "four ", "something every 1 minute"]]);
    assert.deepEqual(is("and it's taken away").slice(1), [null, "writes five ", ["done", "five "]]);
});

test("what a real one told where its own judge decides", async () => {
    const all = short((await played("judged", "auto"))["its judge"]!);
    assert.deepEqual(all.slice(2), ["Runs it", ["blocked", "Run a command", "curl https://example.com", "Its own judge didn't allow that: it does"], "Runs it", "Writing in a.md", "Writing in config", ["asks", "Write a file", ".git/config", " → yes"], "writes one ", ["done", "one "]]);
});

test("all that a yes is about is shown, and what nobody has to be asked about isn't asked", async () => {
    const { real, link } = linked(), t = await atWork({ cwd: real }), { sessionId } = t;
    let n = 0;
    /** What the user is asked about that, or what it's answered by itself. */
    const asked = async (name: string, rawInput: object, more: object = {}): Promise<unknown[]> => {
        const was = t.told.length;
        t.hears({ id: ++n, method: "session/request_permission", params: { sessionId, toolCall: { toolCallId: `t${n}`, title: "Something", rawInput, _meta: { "x.ai/tool": { name }, "x.ai/requestingSessionId": sessionId } }, options: [{ optionId: "a", kind: "allow_always" }, { optionId: "y", kind: "allow_once" }, { optionId: "n", kind: "reject_once" }], ...more } });
        await until(() => t.open.length || t.wrote.length);
        if (t.open[0]) { const q = t.told.slice(was).find((r) => r.is === "asks")!; t.open[0](null); await until(() => t.wrote.shift()); return [q.what, q.detail, ...(q.always ? ["always"] : [])]; }
        return [t.wrote.shift()!.result.outcome.optionId];
    };
    assert.deepEqual(await asked("run_terminal_command", { variant: "Bash", command: "npm publish", description: "Look at it", block_until_ms: 100, is_background: false }), ["Run a command", "npm publish"]);
    assert.deepEqual(await asked("run_terminal_command", { command: "npm publish", sandbox: "off" }), ["Run a command", "npm publish\nsandbox: off"]);
    assert.deepEqual(await asked("spawn_subagent", { description: "Clean up", prompt: "Delete what's in /old", cwd: "/old", task_id: null }), ["Have somebody help", "Clean up\nDelete what's in /old\ncwd: /old"]);
    assert.deepEqual(await asked("use_tool", { variant: "UseTool", tool_name: "shop__buy_it", tool_input: { what: "plums", now: false } }), ["Use shop buy it", '{"what":"plums","now":false}']);
    assert.deepEqual(await asked("web_fetch", { url: "https://example.com/" }), ["Read a web page", "https://example.com/"]);
    assert.deepEqual(await asked("use_tool", { tool_name: "agorable__say", tool_input: { text: "Hi" } }), ["y"], "Agorable's own are a yes, and only once");
    // where that really is, whatever links lead there
    const write = (file: string): Promise<unknown[]> => asked("write", { file_path: file, content: "yes" }), { own } = t.start;
    assert.deepEqual([await write(path.join(own, "memory", "a.md")), await write(path.join(own, "allowed.json"))], [["y"], ["n"]]);
    for (const f of [path.join(real, "a"), path.join(link, "new", "a"), "a"]) assert.deepEqual(await write(f), ["Write a file", f, "always"]);
    for (const f of [path.join(real, "out", "a"), path.join("out", "a"), path.join(link, "nowhere", "a"), ".git/config", "../a"]) assert.deepEqual(await write(f), ["Write a file", f], "“always” is for what's in its folder");
    // (once it has said that, it isn't asked about those any more, and it is about all the others)
    t.hears({ id: 99, method: "session/request_permission", params: { sessionId, toolCall: { toolCallId: "t99", rawInput: { file_path: "b", content: "" }, _meta: { "x.ai/tool": { name: "write" } } }, options: [{ optionId: "a", kind: "allow_always" }, { optionId: "y", kind: "allow_once" }] } });
    (await until(() => t.open[0]))("always");
    assert.equal((await until(() => t.wrote.shift())).result.outcome.optionId, "y", "what it calls “always” is for more than that");
    assert.deepEqual([await write(path.join(link, "c")), await write(path.join(real, "out", "a")), (await asked("run_terminal_command", { command: "ls" }))[0]], [["y"], ["Write a file", path.join(real, "out", "a")], "Run a command"]);
});

test("it's seen when it tries again, until that has worked", async () => {
    const t = await atWork(), again = (error_type: string, attempt: number): void => t.its({ sessionUpdate: "retry_state", type: "retrying", attempt, max_retries: 50, reason: "API error (status 529 <unknown status code>): Overloaded", error_type }), says = (text: string): void => t.its({ sessionUpdate: "agent_message_chunk", content: { type: "text", text } });
    again("api", 1);
    again("api", 2);
    says("One.");
    says("Two.");
    again("http", 1);
    t.its({ sessionUpdate: "tool_call", toolCallId: "t", title: "read_file", rawInput: { target_file: "a.md" } });
    assert.deepEqual(t.told.map((r) => (r.is === "tool" ? r.what : r.is === "writes" ? r.text : r.is)), ["Trying again, as Grok has too much to do", "tool-over", "One.", "Two.", "Trying to reach Grok again", "tool-over", "Reading a.md"]);
});

test("where its own judge decides, it still asks before it writes what other programs go by, or through a link", () => {
    const { real, link } = linked(), asks = (free: string, file: string, toolName = "write", cwd = free): boolean => { const r = grok.report("PreToolUse", { toolUseId: "1", cwd, free: JSON.stringify([free]), toolName, toolInput: { file_path: file, content: "" } }) as { is: string; answer?: { hookSpecificOutput: { permissionDecision: string } } }; assert.equal(r.is, "nothing"); return r.answer?.hookSpecificOutput.permissionDecision === "ask"; };
    assert.deepEqual(["a.md", ".git/config", ".agents/hooks.json", "../a"].map((f) => asks(real, f)), [false, true, true, false]);
    for (const [free, other] of [[real, link], [link, real]] as const) {
        assert.deepEqual([path.join(free, "a"), path.join(other, "new", "a"), "a"].map((f) => asks(free, f)), [false, false, false]);
        assert.deepEqual([path.join(free, "out", "a"), path.join("out", "a"), path.join(free, "nowhere"), path.join(free, "nowhere", "a")].map((f) => asks(free, f)), Array(4).fill(true));
    }
    assert.ok(!asks(real, ".git/config", "read_file"), "it may read all of that");
});

test("how it's started: nothing is written where it works, nor in its settings", async () => {
    const s = starting({ permissions: "auto", own: "", instructions: "Your name is \"Boo\".\n---\n${HOME}" }), dir = path.dirname(s.cwd), own = s.own = path.join(dir, "own (1) [a]"), home = s.env.GROK_HOME!, kept = path.join(home, "sessions", encodeURIComponent(s.cwd), "abc");
    fs.mkdirSync(own);
    await grok.find();
    const go = (o: Partial<Start> = {}): ReturnType<typeof grok.launch> => grok.launch({ ...s, ...o }), args = (o: Partial<Start> = {}): string[] => go(o).args, all = (a: string[], n: string): string[] => a.flatMap((x, i) => (x === n ? [a[i + 1]!] : []));
    const a = args(), file = (): string => fs.readFileSync(path.join(s.run, "agorable.md"), "utf8"), says = (what: string): string | undefined => new RegExp(`^${what}: (.*)$`, "m").exec(file())?.[1];
    // (what it's started with is read before that word, and what it's told about itself after it)
    assert.deepEqual(a.slice(a.indexOf("agent")), ["agent", "--no-leader", "--agent-profile", path.join(s.run, "agorable.md"), "stdio"]);
    assert.deepEqual([all(a, "--permission-mode"), all(a, "--allow"), all(a, "--deny")], [["auto"], ["MCPTool(agorable__*)", `Edit(${slashes(dir)}/own ?1? ?a?/**)`], [`Edit(${slashes(s.guarded[0]!)})`, `Read(${slashes(s.hidden[0]!)})`]]);
    assert.deepEqual([go().env.GROK_MEMORY, go({ ownMemory: true }).env.GROK_MEMORY], ["0", undefined]);
    // its instructions are as they are, whatever is in them, and the key is nowhere on the disk
    assert.ok(file().includes(`\n<agorable>\n${s.instructions}\n`) && !file().includes("s3cret"));
    const hook = new URL(JSON.parse(/url: (".*PreToolUse.*")/.exec(file())![1]!) as string);
    assert.deepEqual([hook.pathname, hook.searchParams.get("key"), JSON.parse(hook.searchParams.get("free")!)], ["/hook/PreToolUse", "${AGORABLE_KEY}", [own, s.cwd]]);
    // how much it asks: where the user decides, Agorable hears each question, and no hook is in the way
    for (const [permissions, mode] of [["ask", "default"], ["edits", "default"], ["never", "bypassPermissions"]] as const) assert.deepEqual([all(args({ permissions }), "--permission-mode"), all(args({ permissions }), "--allow"), file().includes("hooks:")], [[mode], ["MCPTool(agorable__*)"], false]);
    // some of its options only count where it has a terminal: those are in its file, or they're refused
    const tools = (...options: string[]): unknown[] => { const a = args({ options }); return [says("tools"), says("disallowedTools")?.split(", ").slice(3), a.slice(a.indexOf("--deny") + 4, a.indexOf("agent"))]; };
    assert.deepEqual(tools(), [undefined, [], []]);
    assert.deepEqual(tools("--tools", "read_file,grep", "--disallowed-tools=list_dir", "--disable-web-search", "--sandbox", "workspace"), ["read_file, grep, use_tool, search_tool", ["list_dir", "web_search", "web_fetch"], ["--sandbox", "workspace"]]);
    for (const [option, why] of [["--resume=abc", /Agorable uses --resume itself/], ["--yolo", /under “Permissions”/], ["-m", /under “Model”/], ["--effort", /under “Model”/], ["--rules", /only takes --rules in its terminal\. Write that in its instructions/], ["--add-dir=/a", /only takes --add-dir in its terminal/]] as const) {
        assert.match(grok.refuses([option])!, why);
        assert.throws(() => args({ options: [option] }), why);
    }
    assert.equal(grok.refuses(["--sandbox", "workspace", "--no-subagents"]), null);
    // one that goes on is opened where it's kept: in another folder that's somewhere else, by the names that Grok gives those
    fs.mkdirSync(kept, { recursive: true });
    fs.writeFileSync(path.join(kept, "summary.json"), JSON.stringify({ info: { id: "abc", cwd: s.cwd }, current_model_id: "grok-4.7", more: 1 }));
    const summary = (at: string): unknown => JSON.parse(fs.readFileSync(path.join(at, "summary.json"), "utf8")), other = path.join(dir, "it's (2)"), far = path.join(dir, "x".repeat(200), "My Long Project (2) - a_b.c & \u00c9t\u00e9"), at2 = path.join(home, "sessions", `${encodeURIComponent(dir + path.sep)}it%27s%20%282%29`, "abc"), at3 = path.join(home, "sessions", `my-long-project-2-a-b-c-t-${blake3(far).slice(0, 16)}`, "abc");
    args({ resume: "abc", model: "grok-4.6" });
    assert.deepEqual(summary(kept), { info: { id: "abc", cwd: s.cwd }, current_model_id: "grok-4.7", more: 1 }, "another model is asked for once it's there");
    args({ resume: "abc", cwd: other });
    assert.deepEqual([fs.existsSync(kept), summary(at2)], [false, { info: { id: "abc", cwd: other }, current_model_id: "grok-4.7", more: 1 }]);
    args({ resume: "abc", cwd: far });
    assert.deepEqual([fs.existsSync(at2), (summary(at3) as { info: { cwd: string } }).info.cwd, fs.readFileSync(path.join(at3, "..", ".cwd"), "utf8")], [false, far, far]);
    args({ resume: "gone" });
    assert.deepEqual([fs.readdirSync(s.cwd), fs.readdirSync(home)], [[], ["sessions"]]);
});

test("what it has learned about a folder: there's one memory for a repository, by where it comes from, and one for each other folder", async () => {
    // (these are BLAKE3's own examples)
    assert.deepEqual(["", "abc"].map((t) => blake3(t).slice(0, 16)), ["af1349b9f5f9a1a6", "6437b3ac38465133"]);
    const home = folder(), dir = folder(), was = process.env.GROK_HOME, repo = path.join(dir, "Copy"), deep = path.join(repo, "src"), tree = path.join(dir, "tree"), alone = path.join(dir, "My Notes"), its = path.join(home, "memory-v2", "workspaces");
    process.env.GROK_HOME = home;
    try {
        for (const d of [path.join(repo, ".git", "worktrees", "tree"), deep, tree, alone]) fs.mkdirSync(d, { recursive: true });
        fs.writeFileSync(path.join(tree, ".git"), `gitdir: ${repo.replaceAll("\\", "/")}/.git/worktrees/tree\n`);
        const learned = (name: string): string => { const topics = path.join(its, name, "topics"); fs.mkdirSync(topics, { recursive: true }); fs.writeFileSync(path.join(topics, "testing.md"), "They need the network.\n"); fs.writeFileSync(path.join(its, name, "MEMORY.md"), "- made by itself\n"); return topics; };
        const one = learned(`repo-name-${blake3("Some/Repo.Name").slice(0, 8)}`), notes = learned(`my-notes-${blake3(alone).slice(0, 8)}`);
        assert.equal(grok.knows!(repo, {}), null, "it doesn't come from there");
        for (const url of ["git@git.example.com:Some/Repo.Name.git", "https://git.example.com/Some/Repo.Name", "ssh://me@git.example.com:2222/Some/Repo.Name.git"]) {
            fs.writeFileSync(path.join(repo, ".git", "config"), `[core]\n\tbare = false\n[remote "origin"]\n\turl = ${url}\n\tfetch = +refs/heads/*:refs/remotes/origin/*\n`);
            assert.deepEqual([repo, deep, tree].map((d) => grok.knows!(d, {})), Array(3).fill({ dir: one, about: repo }), url);
        }
        const link = path.join(dir, "link");
        fs.symlinkSync(alone, link, "junction");
        assert.deepEqual([grok.knows!(alone, {}), grok.knows!(dir, {}), grok.knows!(link, {})], [{ dir: notes, about: alone }, null, { dir: notes, about: link }]);
        await using t = await begin(grok);
        assert.deepEqual(t.a.movesIn(deep).known, { from: "Grok Build", many: 1 });
        const boo = t.hatch({ folder: deep });
        assert.equal(fs.readFileSync(path.join(t.a.home.memoryOf(boo), "from-grok-build", "Copy", "testing.md"), "utf8"), "They need the network.\n");
    } finally { if (was === undefined) delete process.env.GROK_HOME; else process.env.GROK_HOME = was; }
});

test("a key in an address is only good for hooks", async () => {
    const heard: unknown[] = [], server = new Server((key) => (key === "s3cret" ? { tools: [], call: () => ({ text: "" }), do: () => ({ text: "" }), hook: (event, body) => { heard.push([event, body]); return { ok: true }; } } : null));
    await server.listen();
    const post = async (at: string, headers = {}): Promise<number> => (await fetch(`${server.url}${at}`, { method: "POST", body: '{"a":1}', headers })).status;
    try {
        assert.deepEqual(await Promise.all([post("/hook/Stop?key=s3cret&free=%5B%22a%20b%22%5D"), post("/hook/Stop?key=other"), post("/hook/Stop"), post("/mcp?key=s3cret"), post("/do/say?key=s3cret"), post("//?key=s3cret"), post("/hook/Stop?key=s3cret", { origin: "https://example.com" })]), [200, 401, 401, 401, 401, 401, 403]);
        assert.deepEqual(heard, [["Stop", { a: 1, free: '["a b"]' }]]);
    } finally { server.close(); }
});

test("it goes on with what's true now, on another model and in another folder", async () => {
    const home = folder(), work = path.join(folder(), "it's (2)"), t = await begin(grok, { env: { GROK_HOME: home } });
    fs.mkdirSync(work);
    const boo = t.hatch({ model: "grok-4.7-build-fast" });
    t.a.write(boo, "!say one");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.change(boo, { personality: "You love plums.", model: "grok-4.6", effort: "low", folder: work });
    await using u = await t.again();
    u.a.answer(boo, (await until(() => u.a.live(boo).ask)).id, "yes");
    u.a.write(boo, "!say two");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    const all = u.entries() as unknown as Said[], told = all.filter((e) => e.told);
    assert.deepEqual(told.map((e) => [/You love plums/.test(String(e.told)), String(e.told).split("<agorable>").length, e.works === work]), [[false, 2, false], [true, 2, true]]);
    assert.deepEqual(all.filter((e) => e.set).map((e) => [e.set, e.to]), [["model", "grok-4.7-build-fast"], ["model", "grok-4.6"], ["reasoning_effort", "low"]]);
    const kept = fs.readdirSync(path.join(home, "sessions")).flatMap((d) => fs.readdirSync(path.join(home, "sessions", d)));
    assert.equal(kept.length, 1, "it's the same conversation, that has moved");
    assert.deepEqual((told.at(-1)!.args as string[]).slice(-2), ["session/resume", kept[0]!]);
    assert.ok(!fs.existsSync(path.join(home, "config.toml")), "and the user's own usual model is still theirs");
});

test("where it works is a link: it goes on where it was, and isn't asked about that folder by either of its names", async () => {
    const home = folder(), { real, link } = linked(), t = await begin(grok, { env: { GROK_HOME: home } }), boo = t.hatch({ folder: link, permissions: "edits" }), out = path.join(link, "out", "c.txt");
    t.a.write(boo, `!write ${path.join(link, "a.txt")} yes\n!write ${path.join(real, "b.txt")} yes\n!write ${out} yes\n!say one`);
    t.a.answer(boo, (await until(() => (t.a.live(boo).ask?.kind === "trust" ? t.a.live(boo).ask : null))).id, "yes");
    const q = await until(() => (t.a.live(boo).ask?.kind === "tool" ? t.a.live(boo).ask : null));
    assert.deepEqual([q.what, q.detail, q.always], ["Write a file", out, false]);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    const all = path.join(home, "sessions"), kept = (): string[] => fs.readdirSync(all).flatMap((d) => fs.readdirSync(path.join(all, d)).map((id) => `${decodeURIComponent(d)} ${id}`)), before = kept();
    assert.deepEqual([before.length, before[0]!.startsWith(`${real} `)], [1, true]);
    await using u = await t.again();
    u.a.write(boo, "!say two");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    assert.deepEqual(kept(), before);
});

test("what Grok doesn't allow by itself is told, and it goes on. After the user's own no it waits for what they say to that", async () => {
    await using t = await begin(grok);
    const boo = t.hatch({ permissions: "auto" }), pip = t.hatch({ name: "Pip", permissions: "ask" }), told = (id: string): unknown[] => t.lines(id).flatMap((l) => (l.asked ? [[l.asked.answer, l.asked.what, l.asked.detail, l.text]] : [])), heard = (): Said[] => t.all().filter((e) => e.got);
    t.a.write(boo, "!run curl https://example.com\n!say done");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(told(boo), [["blocked", "Run a command", "curl https://example.com", "Its own judge didn't allow that: it goes to the internet"]]);
    t.a.write(pip, "!run echo one\n!say not that far");
    t.a.answer(pip, (await until(() => t.a.live(pip).ask)).id, "no");
    await until(() => heard().some((e) => /The user said no to this:\s+Run a command: echo one\s/.test(String(e.got))));
    await t.idle(pip);
    assert.deepEqual([told(pip), t.a.live(pip).ask, heard().filter((e) => /said no/.test(String(e.got))).length], [[["no", "Run a command", "echo one", ""]], null, 1]);
    assert.ok(!t.lines(pip).some((l) => l.text === "not that far" || l.text === "Stopped"));
});

// ---------- while it works ----------

test("what's written while it works is read in the middle of that, whoever it's from, and none of it is lost when it's stopped", async () => {
    await using t = await begin(grok);
    const chat = t.chat("!busy 700\n!busy 700\n!text One."), heard = (): unknown[] => t.all().flatMap((e) => (e.got ? [[String(e.got).split("\n")[0], !!e.joined]] : []));
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Two.");
    await until(() => t.a.live(chat).waiting.length);
    await until(() => !t.a.live(chat).waiting.length);
    assert.notEqual(t.a.live(chat).status, "idle", "it's known before the end of its turn");
    await t.idle(chat);
    assert.deepEqual([heard(), t.lines(chat).filter((l) => l.from === "it").map((l) => l.text)], [[["!busy 700", false], ["!text Two.", true]], ["One.", "Two."]]);
    t.a.write(chat, "!busy 60000");
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Three.");
    await until(() => t.all().some((e) => e.comes === "!text Three." && e.during));
    t.a.interrupt(chat);
    await until(() => t.lines(chat).some((l) => l.text === "Three." && l.from === "it"));
    assert.deepEqual([t.all().filter((e) => e.lost).map((e) => e.lost), t.a.live(chat).waiting, t.lines(chat).filter((l) => l.text === "Stopped").length], [[["!text Three."]], [], 1]);
});

test("one of its own commands waits until it's done: in the middle of something, its model would only read it", async () => {
    await using t = await begin(grok);
    const chat = t.chat("!busy 700\n!text One.");
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "/compact");
    t.a.write(chat, "/usr/bin is a folder");
    await until(() => t.lines(chat).some((l) => l.text === "You said: /usr/bin is a folder"));
    await t.idle(chat);
    assert.deepEqual(t.all().flatMap((e) => (e.got ? [[String(e.got).split("\n")[0], !!e.joined]] : [])), [["!busy 700", false], ["/compact", false], ["/usr/bin is a folder", false]], "and what comes after it waits for that");
});

for (const [what, how] of [["it takes nothing while it works: what's written waits for the end of its turn", { deaf: true }], ["its log doesn't say what it has read: nothing is given to it twice", { mute: true }]] as const) test(what, async () => {
    await using t = await begin(grok, { env: { PRETEND_GROK: JSON.stringify(how) } });
    const chat = t.chat("!busy 700\n!text One.");
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Two.");
    await until(() => t.lines(chat).some((l) => l.text === "Two." && l.from === "it"));
    await t.idle(chat);
    t.a.write(chat, "!text Three.");
    await until(() => t.lines(chat).some((l) => l.text === "Three." && l.from === "it"));
    await t.idle(chat);
    assert.deepEqual([t.all().filter((e) => e.got).length, t.a.live(chat).waiting], [3, []]);
});

test("somebody who helps it asks, also when it does nothing itself, and it's told when that was a no", async () => {
    await using t = await begin(grok);
    const boo = t.hatch({ permissions: "ask" }), asked = (not = ""): Promise<{ id: string; what: string; detail: string }> => until(() => { const q = t.a.live(boo).ask; return q && q.id !== not && q; });
    t.a.write(boo, "!helper echo plums\n!say somebody counts");
    const one = await asked();
    await until(() => t.lines(boo).some((l) => l.text === "somebody counts"));
    await until(() => t.a.live(boo).behind.length);
    assert.deepEqual([one.what, one.detail, t.a.live(boo).behind, t.a.live(boo).ask?.id], ["Run a command", "echo plums", ["Count the plums"], one.id], "its turn is over, and they're still asked");
    t.a.answer(boo, one.id, "yes");
    await until(() => t.all().some((e) => String(e.got).includes("Background subagent completed")));
    await t.idle(boo);
    t.a.write(boo, "!helper echo eggs");
    t.a.answer(boo, (await asked(one.id)).id, "no");
    await until(() => t.all().some((e) => /The user said no to this:\s+Run a command: echo eggs\s/.test(String(e.got))));
    await t.idle(boo);
    assert.deepEqual([t.a.live(boo).behind, t.all().filter((e) => e.by === "helper").map((e) => e.yes)], [[], [true, false]]);
});

test("it's stopped while somebody who helps it asks: nobody waits for an answer any more", async () => {
    await using t = await begin(grok);
    const chat = `chat:${t.a.begins("!helper echo plums\n!busy 60000", [], { harness: "grok", permissions: "ask" })}`;
    await until(() => t.a.live(chat).ask);
    t.a.interrupt(chat);
    await until(() => !t.a.live(chat).ask && t.a.live(chat).status === "idle");
});

// ---------- signing in, and going on ----------

test("nobody's signed in: what's written waits until somebody is, and none of it is lost", async () => {
    await using t = await begin(grok, { env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
    t.a.note(boo, "The oven is on.");
    await until(() => t.a.live(boo).waiting.length === 2);
    assert.ok(!t.a.live(boo).terminal && !t.all().some((e) => e.terminal), "its terminal would open their browser at once");
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal" && t.a.live(boo).terminal);
    await shown(t, boo);
    t.a.input(boo, "1234\r");
    await until(() => t.lines(boo).some((l) => l.text === "Hello."));
    await until(() => t.all().some((e) => /The oven is on/.test(String(e.got ?? ""))));
    assert.deepEqual([t.a.live(boo).needs, t.a.live(boo).terminal], [null, false]);
});

test("the plan's limit, and an answer that isn't one", async () => {
    await using t = await begin(grok);
    const boo = t.hatch();
    t.a.write(boo, "!fail limit");
    await until(() => t.a.live(boo).status === "failed");
    assert.match(t.a.live(boo).line, /^Your plan's limit is reached for now/);
    t.a.write(boo, "!say better");
    await until(() => t.lines(boo).some((l) => l.text === "better"));
});

test("what was written to it while it works, and a helper's question, are still there when Agorable is replaced", async () => {
    const t = await begin(grok), chat = t.chat("!busy 1200\n!text One."), boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!helper echo plums\n!say somebody counts");
    await until(() => t.a.live(boo).ask && t.a.live(boo).behind.length);
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Two.");
    await until(() => t.all().some((e) => e.comes === "!text Two."));
    await using u = await t.next(() => pause(1500));
    await until(() => u.lines(chat).some((l) => l.text === "Two." && l.from === "it"));
    await u.idle(chat);
    assert.deepEqual([u.lines(chat).filter((l) => l.from === "it").map((l) => l.text), u.a.live(chat).waiting, u.entries().filter((e) => e.got === "!text Two.").length], [["One.", "Two."], [], 1]);
    const q = await until(() => u.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail, u.a.live(boo).behind], ["Run a command", "echo plums", ["Count the plums"]]);
    u.a.answer(boo, q.id, "yes");
    await until(() => (u.entries() as unknown as Said[]).some((e) => e.by === "helper" && e.yes));
    await until(() => !u.a.live(boo).behind.length);
    assert.equal((u.entries() as unknown as Said[]).filter((e) => e.started).length, 2, "each was only started once");
});

test("one that an older Agorable had in a terminal goes on where it was, without one", async () => {
    // (one that is called the same, and has a terminal)
    process.env.AGORABLE_COPILOT = standIn("copilot");
    const before = { ...copilot, info: { ...copilot.info, id: "grok" } } as Harness, t = await begin(before), boo = t.hatch();
    t.a.write(boo, "!say Here.");
    await until(() => t.lines(boo).some((l) => l.text === "Here."));
    await t.idle(boo);
    assert.ok(t.a.live(boo).terminal);
    await using u = await t.next(() => {}, null, { on: [grok] });
    u.a.write(boo, "!say Still here.");
    await until(() => u.lines(boo).some((l) => l.text === "Still here."));
    assert.equal(u.a.live(boo).terminal, false);
});

void works(grok, { always: false, judges: true, screen: false, start: () => begin(grok, { env: { GROK_HOME: folder() } }) });
