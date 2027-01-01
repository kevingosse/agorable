// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What the stand-ins have in common for the programs that ask their questions on their screen, and tell nobody but the user.
// Each has a small file of its own (pretend-antigravity.mjs…) with what's particular to it: how it's started, how its hooks
// talk, and what its screen looks like. They do what the messages say, one order per line:
//
//   !say <text>             !post <room> <last_seen> <text>      !tool <name> <json>
//   !use <server> <tool> <json>   a tool of another server that it was given
//   !run <command>          asks first, on its screen
//   !both <a> && <b>        two commands at once: it asks about one, then about the other
//   !denied <command>       a rule says no to that, and no hook tells that it's over
//   !write <file> <text>    asks too
//   !two {file, text, run}  that and a command at once: it asks about the file first
//   !busy <ms>              a tool that takes that long, and that it doesn't ask about
//   !later <ms> <command>   leaves that going in the background when its turn is over, and hears of its end (0: it has none)
//   !text <text>            writes that (\n is a new line), and goes on
//   !half <text>            writes that, and doesn't come to the end of it until it's stopped
//   !calm <ms>              for that long, its screen looks as if it was done
//   !fail <why>             the turn ends with an error
//   !title <text>           what it calls this, in the title of its terminal
//   !ask <text>             asks its model that, when it was told where that is, and writes what it says
//   !die <ms>               it ends by itself, after that long
//
// At the end of its turn it writes what it was told, unless it has written something else. PRETEND_SIGNED is "out" when nobody's
// signed in ("out:codex": only to that one), and "fresh" when it was never started before. With PRETEND_ENDS, it ends as it begins. In its terminal, a slash opens a list, and the key that stops it only
// closes that then. What it got goes to the file PRETEND_JOURNAL.
//
// Each has a command to sign in with, too: see signsIn. From then on somebody is, in all that's started after that.

import { spawn } from "node:child_process";
import * as fs from "node:fs";
import { randomUUID } from "node:crypto";

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const args = process.argv.slice(2);
export const option = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
export const options = (n) => args.flatMap((a, i) => (a === n ? [args[i + 1]] : []));
const known = (s) => s.replace(/\$\{?(\w+)\}?/g, (_, n) => process.env[n] ?? ""), all = (o) => Object.fromEntries(Object.entries(o ?? {}).map(([k, v]) => [k, known(v)]));
/** PRETEND_SLOW: for how long after it has started Enter does nothing, in ms. */
const listens = Date.now() + Number(process.env.PRETEND_SLOW ?? 0);
export const journal = (what) => { if (process.env.PRETEND_JOURNAL) fs.appendFileSync(process.env.PRETEND_JOURNAL, `${JSON.stringify(what)}\n`); };
/** What's new in that: what happened before, on another program, asks nothing of it. */
export const news = (text) => text.replace(/--- What happened before\b.*?\(([0-9a-f]{8})\)[\s\S]*?\n--- End of the message \(\1\) ---\s*/g, "").replace(/\s*<pasted_content [^>]*>\s*<\/pasted_content [^>]*>\s*/g, "");
/** The file that's there once somebody has signed in, and whether anybody is. */
export const signedIn = `${process.env.PRETEND_JOURNAL}.signed`;
const [is, only = ""] = (process.env.PRETEND_SIGNED ?? "in").split(":"), wasOut = ["out", "fresh"].includes(is) && process.argv[1].includes(`pretend-${only}`);
export const isSigned = () => !wasOut || fs.existsSync(signedIn);
/** Its command to sign in: it opens the user's browser, says where that is in case it didn't, and takes the code from there. It's done
 *  with "1234", and it goes wrong with any other. "wait" is done in the browser, and it's still there afterwards, as some are. */
export async function signsIn(name) {
    journal({ login: args, pid: process.pid });
    console.log(`Opening your browser to sign in to ${name}...\n\nIf it didn't open, go to:\nhttps://example.com/sign-in?for=${"0123456789".repeat(9)}&end=1\n\nPaste the code here:`);
    for await (const d of process.stdin.setEncoding("utf8")) {
        const code = d.trim();
        if (!code) continue;
        journal({ code });
        if (["1234", "wait"].includes(code)) fs.writeFileSync(signedIn, "");
        if (code === "wait") { console.log("Go back to your browser"); continue; }
        console.log(code === "1234" ? "Signed in." : `That code is too old, or it's for somebody else. Sign in once more, and paste the one that you're given then.\nSee https://example.com/why`);
        process.exit(code === "1234" ? 0 : 1);
    }
}
export async function input() { let text = ""; for await (const d of process.stdin.setEncoding("utf8")) text += d; return text; }

/** Asks its model something, at the address that it was told: at ends with /v1. What it says, or what's wrong. */
export async function model({ at, key, way, name, words, signal }) {
    const body = way === "messages" ? { max_tokens: 1000, system: "You help.", messages: [{ role: "user", content: [{ type: "text", text: words }] }], metadata: { user_id: "somebody" } }
        : way === "responses" ? { instructions: "You help.", input: [{ type: "message", role: "user", content: [{ type: "input_text", text: words }] }], client_metadata: { session: "somebody" } } : { messages: [{ role: "system", content: "You help." }, { role: "user", content: words }] };
    const r = await fetch(`${at}/${way}`, { method: "POST", signal, headers: { "content-type": "application/json", authorization: `Bearer ${key}`, ...(way === "messages" ? { "anthropic-version": "2023-06-01", "anthropic-beta": "something-new" } : {}) }, body: JSON.stringify({ model: name, stream: true, ...body }) }).catch((err) => ({ status: 0, ok: false, text: async () => String(err) }));
    const text = await r.text().catch(String);
    if (!r.ok) return { status: r.status, wrong: text };
    return { status: r.status, text: text.split("\n").filter((l) => l.startsWith("data: {")).map((l) => JSON.parse(l.slice(6))).map((e) => e.choices?.[0].delta.content ?? e.delta?.text ?? e.delta ?? "").join("") };
}

/** A server that it was given besides Agorable's, { url, headers } or { command, args, env }, as it's greeted and asked by a program that
 *  knows nothing about who's behind it. What comes back asks that one: its answer, or what's wrong. */
function reaches({ url, headers, command, args: with_, env }) {
    let n = 0, session, version;
    const waits = new Map(), child = url ? null : spawn(command, with_, { stdio: ["pipe", "pipe", "ignore"], env: { ...process.env, ...all(env) } });
    let text = "";
    child?.stdout.setEncoding("utf8").on("data", (d) => { text += d; for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1)) { const m = JSON.parse(text.slice(0, i)); waits.get(m.id)?.(m); } });
    child?.on("exit", (code) => { for (const done of waits.values()) done({ error: { message: `It ended (${code})` } }); }).on("error", () => {});
    child?.stdin.on("error", () => {});
    const ask = async (method, params, tells = false) => {
        const id = tells ? undefined : ++n, body = JSON.stringify({ jsonrpc: "2.0", id, method, params });
        if (child) { if (tells) { child.stdin.write(`${body}\n`); return; } return new Promise((done) => { waits.set(id, done); child.stdin.write(`${body}\n`); }); }
        const r = await fetch(url, { method: "POST", body, headers: { "content-type": "application/json", accept: "application/json, text/event-stream", ...all(headers), ...(session ? { "mcp-session-id": session } : {}), ...(version ? { "mcp-protocol-version": version } : {}) } }).catch((err) => ({ wrong: String(err) }));
        if (r.wrong) return { error: { message: r.wrong } };
        session ??= r.headers.get("mcp-session-id");
        const said = await r.text(), ms = /event-stream/.test(r.headers.get("content-type") ?? "") ? said.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5))) : said ? [JSON.parse(said)] : [];
        return ms.find((m) => m.id === id) ?? { error: { message: `No answer (${r.status})` } };
    };
    const begun = (async () => { const r = await ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "pretending", version: "1" } }); version = r.result?.protocolVersion; if (r.result) await ask("notifications/initialized", {}, true); return r.error; })();
    return async (method, params) => { const error = await begun; return error ? { error } : ask(method, params); };
}
const met = new Map();
/** Uses a tool of one of them, and notes what that said. others: all that it was given, by name. */
export async function uses(others, server, name, input) {
    if (!others[server]) { journal({ used: server, tool: name, wrong: "There's no such server" }); return; }
    if (!met.has(server)) met.set(server, reaches(others[server]));
    const { result, error } = await met.get(server)("tools/call", { name, arguments: input });
    journal({ used: server, tool: name, input, ...(error ? { wrong: error.message } : { text: result.content[0].text }) });
}
/** Greets them ahead, all at once: isUp hears of each that's there. */
export const greets = (others, isUp) => Promise.all(Object.entries(others).map(async ([name, s]) => { const it = reaches(s); met.set(name, it); if ((await it("tools/list", {})).result) isUp(name); }));
/** As they're written in most programs' settings. */
export const besides = ({ agorable: _, ...others }) => Object.fromEntries(Object.entries(others).map(([name, s]) => [name, { ...s, url: s.url ?? s.serverUrl }]));

/** And as they're given to those that ACP is spoken with. */
export const listed = (all) => { const pairs = (l) => Object.fromEntries((l ?? []).map((x) => [x.name, x.value])); return Object.fromEntries(all.map((s) => [s.name, { ...s, headers: pairs(s.headers), env: pairs(s.env) }])); };

/** One of its hooks: a command that gets it on its input and prints the answer, or an address. */
export async function call(hook, body) {
    try {
        if (hook.url) { const r = await fetch(known(hook.url), { method: "POST", body: JSON.stringify(body), headers: Object.fromEntries(Object.entries(hook.headers ?? {}).map(([k, v]) => [k, known(v)])) }); return r.ok ? await r.json() : (journal({ hook: hook.url, status: r.status }), {}); }
        const [file, ...rest] = process.platform === "win32" ? ["cmd.exe", "/d", "/c", hook.command] : ["/bin/sh", "-c", hook.command];
        const out = await new Promise((done, fail) => { let out = ""; const p = spawn(file, rest, { stdio: ["pipe", "pipe", "inherit"] }); p.stdout.setEncoding("utf8").on("data", (d) => { out += d; }); p.on("close", () => done(out)).on("error", fail); p.stdin.end(JSON.stringify(body)); });
        return JSON.parse(out);
    } catch (err) { journal({ hook: hook.command ?? hook.url, wrong: String(err) }); return {}; }
}

/**
 * its.server          { url, headers } of its tools, and its.others those of the other servers that it was given, by name
 * its.model()         where it asks its model, when it was told that: { at, key, way, name }
 * its.hook(event, x)  tells one of these, and resolves to what others wrote in the meantime (a list): "start" (only when its hooks say
 *                     so) "message" {text} "step" "tool" {id, name, input} "tool-over" {id, name, input} "tool-refused" the same
 *                     "done" {last, left: what goes on in the background} "failed" {why} "stopped"
 * its.wrote(what)     writes that down: { text, more } what it wrote, { user } what it got, { denied } what a rule said no to, { halted } what it was writing when it was stopped (null: a tool),
 *                     { half } what it's writing, before it's stopped, { title }
 * its.draw(state)     its whole screen: { said, typed, list, busy, waiting, question, page, left }
 * its.questions       what it asks: { run(command), write(file, text) } → { title, options, at, yes, always }. Or false: it just does
 *                     that. Or "no": it isn't allowed to, and nobody's asked
 * its.open            when a tool that it leaves going is over: true, only at its end. Otherwise as soon as it runs
 * its.deafened        nobody tells it when that has ended
 * its.joins           what was typed while it works is read before its turn is over. "between": as soon as there's a moment for it, before
 *                     it does the next thing
 * its.stopKey         what stops it, and its.refusing: whether its turn is over when it isn't allowed to do something
 * its.asks(question)  for one that has no screen and no keyboard: asks that somewhere else, and resolves to what was chosen
 * its.calls(name, x)  for one that doesn't reach its tools at an address: uses one, and resolves to the whole answer
 * its.orders          orders of its own, by their names: what's done with the rest of the line
 *
 * What comes back is for that one: got(text) gives it a message, stop() stops it, and s is what's going on.
 */
export async function pretend(its) {
    const s = { said: [], typed: "", list: false, busy: false, waiting: [], question: null, page: null, left: [] };
    let drawn = "";
    const draw = () => { if (its.asks) return; const now = its.draw(s); if (now !== drawn) { drawn = now; process.stdout.write(`\x1b[2J\x1b[H${now.replaceAll("\n", "\r\n")}`); } };
    const title = (t) => process.stdout.write(`\x1b]0;${t}\x07`);

    // ---------- the keyboard ----------
    let keys = "", key = null;
    if (!its.asks) process.stdin.setRawMode?.(true);
    if (!its.asks) process.stdin.setEncoding("utf8").on("data", (d) => {
        keys += d;
        for (;;) {
            const paste = /^\x1b\[200~([\s\S]*?)\x1b\[201~/.exec(keys);
            if (paste) { keys = keys.slice(paste[0].length); if (s.question || s.page) journal({ typedInDialog: paste[1] }); else s.typed += paste[1]; draw(); continue; }
            if (keys.startsWith("\x1b[200~")) return;
            const k = /^(\x1b\[(?:[A-D]|\d~)|[\s\S])/.exec(keys)?.[0];
            if (!k) return;
            if (k === "\x1b" && keys[1] === "[") return;
            keys = keys.slice(k.length);
            if (key) key(k);
            else if (k === "\x15") s.typed = "";
            else if (k === "\r" && Date.now() < listens) { /* its box is there already, and doesn't hear that yet */ }
            else if (k === "\r") { const text = s.typed.replaceAll("\r", "\n"); s.typed = ""; s.list = false; if (text.trim()) got(text); }
            else if (k === its.stopKey) { if (s.list) s.list = false; else if (turn) turn.stop = true; }
            else if (k === "\x7f") { s.typed = s.typed.slice(0, -1); s.list &&= !!s.typed; }
            else if (k >= " ") { s.list ||= k === "/" && !s.typed; s.typed += k; }
            draw();
        }
    });
    async function choose(q) {
        s.question = { ...q };
        draw();
        const chose = await new Promise((done) => {
            key = (k) => {
                if (k === "\x1b[A") s.question.at = Math.max(0, s.question.at - 1);
                else if (k === "\x1b[B") s.question.at = Math.min(q.options.length - 1, s.question.at + 1);
                else if (k === "\r") { key = null; done(s.question.at); }
                draw();
            };
        });
        s.question = null;
        draw();
        await wait(60);
        return chose;
    }
    /** A page of its own that waits for Enter, or for another key, with whatever is typed there until then. */
    async function page(text, until = "\r") {
        s.page = text;
        draw();
        const typed = await new Promise((done) => { let typed = ""; key = (k) => { if (k === until) { key = null; done(typed); } else typed += k; }; });
        s.page = null;
        draw();
        return typed;
    }

    // ---------- turns ----------
    let turn = null, calls = 0;
    const allowed = new Set();
    function got(text) { if (its.command?.(text, { page, s, draw, journal })) return; journal({ comes: text, during: !!turn }); s.waiting.push(text); if (!turn) void run(); }
    async function mcp(name, input) {
        if (its.connected && !turn.tools) { journal({ tool: name, input, without: true }); return; }
        const r = its.calls ? { json: () => its.calls(name, input) } : await fetch(its.server.url, { method: "POST", headers: { "Content-Type": "application/json", ...Object.fromEntries(Object.entries(its.server.headers).map(([k, v]) => [k, known(v)])) }, body: JSON.stringify({ jsonrpc: "2.0", id: ++calls, method: "tools/call", params: { name, arguments: input } }) }), { result } = await r.json();
        journal({ tool: name, input, failed: !!result.isError, text: result.content[0].text });
    }
    // (it thinks for a moment about what a tool has said, before it writes)
    let ran = 0;
    async function tool(about, act) {
        const id = randomUUID();
        await its.hook("tool", { id, ...about });
        const went = await act(id);
        // (nothing comes about one that was stopped, nor with most of them about one that it wasn't allowed to use)
        if (turn.stop) { its.wrote({ halted: null }); return false; }
        ran = Date.now();
        take(await its.hook(went === false ? "tool-refused" : "tool-over", { id, ...about }));
        return went;
    }
    /** What others wrote, as it comes with the answer to a hook. */
    function take(texts) { for (const text of texts ?? []) { journal({ given: text }); turn.orders.push(...news(text).split("\n")); } }
    async function asks(q, what) {
        if (!q || allowed.has(what)) return true;
        if (q === "no") { journal({ ran: what, yes: false }); return false; }
        journal({ asks: what });
        const chose = await (its.asks ?? choose)(q), yes = q.yes.includes(chose);
        if (chose === q.always) allowed.add(what);
        journal({ ran: what, yes });
        if (!yes && its.refusing) turn.refused = true;
        return yes;
    }
    async function run() {
        const first = s.waiting.shift();
        turn = { orders: news(first).split("\n"), tools: its.connected?.() ?? true };
        s.busy = true;
        s.said.push(first);
        draw();
        its.wrote({ user: first });
        const given = await its.hook("message", { text: first });
        journal({ got: first });
        if (Array.isArray(given)) take(given);
        let last = "", failed = null;
        const over = () => turn.stop || turn.refused || failed;
        while (!over()) {
            if (!turn.orders.length || its.joins === "between" && s.waiting.length) {
                // (what was typed in the meantime is read as soon as there's a moment for it)
                if (!s.waiting.length || !its.joins) break;
                const text = s.waiting.shift();
                its.wrote({ user: text });
                journal({ got: text, joined: true });
                turn.orders.push(...text.split("\n"));
                continue;
            }
            const [, order, rest = ""] = /^!(\w+) ?(.*)$/.exec(turn.orders.shift().trim()) ?? [], [a, b, ...more] = rest.split(" ");
            if (!order) continue;
            if (order === "say") await tool({ name: "say", input: { text: rest }, ours: true }, () => mcp("say", { text: rest }));
            if (order === "post") await tool({ name: "post", input: {}, ours: true }, () => mcp("post", { room: a, last_seen: Number(b), text: more.join(" ") }));
            if (order === "tool") await tool({ name: a, input: {}, ours: true }, () => mcp(a, JSON.parse([b, ...more].join(" ") || "{}")));
            if (order === "use") await uses(its.others ?? {}, a, b, JSON.parse(more.join(" ") || "{}"));
            if (order === "run") await tool({ run: rest }, (id) => asks(its.questions.run(rest, id), rest));
            if (order === "denied") { const x = { id: randomUUID(), run: rest }; await its.hook("tool", x); its.wrote({ denied: x }); }
            if (order === "both") {
                const two = rest.split(" && ").map((c) => ({ c, id: randomUUID() }));
                for (const { c, id } of two) await its.hook("tool", { id, run: c });
                const one = async ({ c, id }) => { if (!over() && await asks(its.questions.run(c, id), c)) take(await its.hook("tool-over", { id, run: c })); };
                if (its.together) await Promise.all(two.map(one)); else for (const x of two) await one(x);
            }
            if (order === "two") {
                const { file, text, run } = JSON.parse(rest), f = { id: randomUUID(), write: file, text }, r = { id: randomUUID(), run };
                await its.hook("tool", f); await its.hook("tool", r);
                if (await asks(its.questions.write(file, text, f.id), file)) take(await its.hook("tool-over", f));
                if (!over() && await asks(its.questions.run(run, r.id), run)) take(await its.hook("tool-over", r));
            }
            if (order === "write") await tool({ write: a, text: [b, ...more].join(" ") }, (id) => asks(its.questions.write(a, [b, ...more].join(" "), id), a));
            if (order === "busy") await tool({ run: "sleep" }, async () => { for (let t = +a; t > 0 && !turn.stop; t -= 50) await wait(50); });
            if (order === "later") {
                const x = { id: randomUUID(), run: [b, ...more].join(" ") };
                await its.hook("tool", x);
                s.left.push(x);
                if (!its.open) take(await its.hook("tool-over", x));
                if (+a) setTimeout(async () => { s.left = s.left.filter((o) => o !== x); draw(); if (its.open) await its.hook("tool-over", x); if (!its.deafened) got(`It's done: ${x.run}`); }, +a);
            }
            if (order === "text") { await wait(Math.max(0, ran + 350 - Date.now())); last = rest.replaceAll("\\n", "\n"); s.said.push(last); its.wrote({ text: last, more: turn.orders.some((o) => o.startsWith("!")) }); }
            if (order === "half") { s.said.push(rest); its.wrote({ half: rest }); draw(); while (!turn.stop) await wait(30); its.wrote({ halted: rest }); }
            if (order === "calm") { s.busy = false; draw(); for (let t = +a; t > 0 && !turn.stop; t -= 50) await wait(50); s.busy = true; }
            if (order === "title") { if (its.asks) its.wrote({ title: rest }); else title(its.title(rest)); }
            if (order === "ask") { const r = await model({ ...its.model(), words: rest }); journal({ asked: rest, ...r }); if (r.wrong) failed = r.wrong; else { last = r.text; s.said.push(last); its.wrote({ text: last, more: turn.orders.some((o) => o.startsWith("!")) }); } }
            if (its.orders?.[order]) await its.orders[order](rest);
            if (order === "fail") failed = rest;
            if (order === "die") { await wait(+a); process.exit(3); }
            if (!over()) take(await its.hook("step"));
            draw();
        }
        const { stop, refused } = turn;
        if (!over() && !last) { last = its.chat ? `You said: ${news(first)}` : "."; s.said.push(last); its.wrote({ text: last }); }
        if (stop || refused) s.said.push(its.interrupted);
        s.busy = false;
        turn = null;
        draw();
        if (stop) await its.hook("stopped"); else if (refused) await its.hook("refused"); else if (failed !== null) await its.hook("failed", { why: failed }); else await its.hook("done", { last, left: s.left });
        if (s.waiting.length) void run();
    }

    // ---------- the beginning ----------
    if (its.asks) return { s, got, stop() { if (turn) turn.stop = true; } };
    if (process.env.PRETEND_ENDS) process.exit(3);
    await its.begin?.({ page, choose, journal });
    title(its.title(""));
    journal({ args, cwd: process.cwd(), started: true, env: Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(MY_|COPILOT_|GROK_|CODEX_|AGORABLE_|AGY_|PRETEND_IS$)/.test(k))) });
    draw();
    await its.hook("start");
}
