// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The user's library of servers with tools: what it takes to add one, to sign in there, and who has which of them then.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import http from "node:http";
import https from "node:https";
import { syncBuiltinESMExports } from "node:module";
import * as path from "node:path";
import { suite, test } from "node:test";
import { isOurs } from "../src/core/acp.ts";
import { givenIn, idOf, Servers, thereIn } from "../src/core/servers.ts";
import { enters, gatekeeper } from "../src/core/oauth.ts";
import type { Gatekeeper } from "../src/core/oauth.ts";
import { claude } from "../src/core/claude.ts";
import { codex } from "../src/core/codex.ts";
import { copilot } from "../src/core/copilot.ts";
import { grok } from "../src/core/grok.ts";
import { insideOf } from "../src/core/listed.ts";
import { pace } from "../src/core/session.ts";
import { forNow } from "../src/core/sources.ts";
import { serversIn as theirs, whose } from "../src/core/theirs.ts";
import { TOOLS as OURS } from "../src/core/tools.ts";
import { joined } from "../src/shared/mcp.ts";
import { chapterKey } from "../src/shared/types.ts";
import type { McpInfo, McpServer } from "../src/shared/types.ts";
import { crashing } from "./crashing.ts";
import { agora, folder, inFiles, until } from "./help.ts";
import { adds, RUNS, SERVER as SCRIPT, used } from "./others.ts";
import { serves } from "./pretend-mcp.ts";

pace.soon = 400;
const TOOLS = ["echo", "slow", "env", "count"], pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The library by itself. browser: what becomes of the page that the user is shown, and it's read and done with if that isn't said. */
function library(browser: (url: string) => unknown = (url) => fetch(url).then((r) => r.text())) {
    let all: McpServer[] = [];
    const keys = forNow(), pages: string[] = [], run = folder(), s: Servers = new Servers({ all: () => all, keys, run, news: () => {}, opens: (url) => { pages.push(url); void browser(url); }, learns: (id, is) => { all = all.map((x) => (x.id === id ? { ...x, ...is } : x)); } });
    const is = (id: string): McpInfo => s.list().find((x) => x.id === id)!;
    return {
        s, keys, pages, run, is, all: () => all,
        /** As the window does it. */
        has(id: string, o: Partial<McpServer>, given: Record<string, string> = {}, mine: { id: string; secret: string } | null = null): void {
            const was = all.find((x) => x.id === id) ?? null, now: McpServer = { id, name: id, at: "", runs: "", with: {}, fresh: false, chats: false, tools: null, signs: false, since: 1, ...was, ...o };
            s.keep(now, given, mine, was);
            all = was ? all.map((x) => (x === was ? now : x)) : [...all, now];
        },
        async tries(id: string): Promise<McpInfo> { await s.ask(id); return is(id); },
    };
}
/** What a program hears when it asks that one something. */
async function asks(s: Servers, id: string, method: string, params: object = {}, headers: Record<string, string> = {}): Promise<{ status: number; type: string; headers: Record<string, string>; all: any[]; text: string }> {
    const { createServer } = await import("node:http"), server = createServer(async (req, res) => { const all: Buffer[] = []; for await (const d of req as AsyncIterable<Buffer>) all.push(d); await s.pass(id, Buffer.concat(all), req.headers, res); });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
        const r = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, { redirect: "manual", method: "POST", body: JSON.stringify({ jsonrpc: "2.0", ...(method.startsWith("notifications/") ? {} : { id: 7 }), method, params }), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer agorable", ...headers } });
        const text = await r.text(), type = r.headers.get("content-type") ?? "";
        return { status: r.status, type, text, headers: Object.fromEntries(r.headers), all: /event-stream/.test(type) ? text.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5))) : text && /json/.test(type) ? [JSON.parse(text)] : [] };
    } finally { server.closeAllConnections(); server.close(); }
}
/** A server on this computer that's all in one file, with one tool. */
const TINY = `import { createInterface } from "node:readline"; createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l); if (m.id) console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, tools: [{ name: "one" }] } })); });`;
const script = (text: string, name = "server.mjs"): string => { const file = path.join(folder(), name); fs.writeFileSync(file, text); return file; };
const called = (r: { all: any[] }): string => { const m = r.all.at(-1); return m?.result?.content[0].text ?? m?.error.message; };

suite("the library of servers", () => {

test("what each kind of server has, whenever it was made", async () => {
    const all = await Promise.all([serves(), serves({ sse: true, session: true }), serves({ newer: true }), serves({ newer: true, sse: true })]), l = library();
    try {
        for (const [i, x] of all.entries()) {
            l.has(`s${i}`, { at: x.at });
            const is = await l.tries(`s${i}`);
            assert.deepEqual([is.tools, is.wrong, is.busy, is.signed], [TOOLS, null, null, null], `s${i}`);
        }
        assert.ok(all[1]!.asked.some((a) => a.over), "and it's told when that's over");
        assert.ok(all[0]!.asked.every((a) => !a.headers?.authorization), "it isn't told anything about Agorable's own key");
        // (many write the one from before, that they had at another address)
        l.has("old", { at: `${all[0]!.root}/sse` });
        assert.deepEqual([(await l.tries("old")).tools, l.is("old").at], [TOOLS, all[0]!.at]);
        l.has("moved", { at: `${all[0]!.root}/moved` });
        assert.deepEqual([(await l.tries("moved")).tools, l.is("moved").at], [TOOLS, all[0]!.at]);
        l.has("too", { at: `${all[0]!.root}/moved-too` });
        assert.deepEqual([(await l.tries("too")).tools, l.is("too").at], [TOOLS, all[0]!.at]);
        // (one that's only somewhere else for now is asked there, and it stays where it is)
        l.has("for-now", { at: `${all[0]!.root}/for-now` });
        assert.deepEqual([(await l.tries("for-now")).tools, l.is("for-now").at], [TOOLS, `${all[0]!.root}/for-now`]);
        l.has("nothing", { at: `${all[0]!.root}/other` });
        assert.deepEqual([(await l.tries("nothing")).tools, l.is("nothing").wrong], [null, { why: "There's no MCP server at that address." }]);
        l.has("before", { at: `${all[0]!.root}/other/sse` });
        assert.match((await l.tries("before")).wrong!.why, /^It only speaks the way from before 2025/);
        // (a list of a hundred tools is long, with all that's said about them)
        all[0]!.is.more = 150;
        assert.equal((await l.tries("s0")).tools!.length, 154);
        // (but there's an end to that, and to what any of them is called. Nobody could read more, and it would all have to be kept)
        Object.assign(all[0]!.is, { more: 1200, named: "x".repeat(400) });
        assert.deepEqual([(await l.tries("s0")).tools!.length, l.is("s0").tools![2]!.length], [1000, 128]);
        all[0]!.is.more = all[1]!.is.more = 24_000;
        for (const id of ["s0", "s1"]) assert.deepEqual((await l.tries(id)).wrong, { why: "It has more to say than anybody could read." }, id);
        all[0]!.is.odd = { status: 200, headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, error: { code: 1, message: "Not today. ".repeat(50_000) } }), on: "tools/list" };
        assert.deepEqual([(await l.tries("s0")).wrong!.why.length, l.is("s0").wrong!.why.slice(0, 12)], [400, "Not today. N"]);
        l.has("gone", { at: "http://127.0.0.1:9/mcp" });
        assert.deepEqual((await l.tries("gone")).wrong, { why: "Nothing answers at 127.0.0.1:9." });
    } finally { for (const x of all) await x.close(); }
});

test("one that's started on this computer", async () => {
    const l = library();
    l.has("here", { runs: RUNS });
    assert.deepEqual([(await l.tries("here")).tools, l.is("here").wrong], [TOOLS, null]);
    l.has("newer", { runs: `${RUNS} newer` });
    assert.deepEqual([(await l.tries("newer")).tools, l.is("newer").wrong], [TOOLS, null]);
    l.has("ends", { runs: `${RUNS} ends` });
    assert.deepEqual([(await l.tries("ends")).tools, l.is("ends").wrong], [null, { why: "It ended by itself (code 2): Error: SHOP_KEY is missing" }]);
    l.has("nobody", { runs: "no-such-program --at-all" });
    assert.deepEqual((await l.tries("nobody")).wrong, { why: "There's no no-such-program on this computer." });
    l.has("near", { runs: "./server.js" });
    assert.deepEqual((await l.tries("near")).wrong, { why: "./server.js has to be a full path: it's started from anywhere." });
});

test("a key is locked up, and only goes where it was given for", async () => {
    const x = await serves({ key: "s3cret" }), other = await serves({ key: "s3cret" }), l = library();
    try {
        l.has("shop", { at: x.at });
        assert.deepEqual([(await l.tries("shop")).wrong, l.is("shop").signed], [{ why: "It wants a key.", key: true }, null], "one can't sign in there");
        l.has("shop", { with: { Authorization: null } }, { Authorization: "wrong" });
        assert.deepEqual((await l.tries("shop")).wrong, { why: "It doesn't accept that key.", key: true });
        // (the word in front of it is easily forgotten)
        l.has("shop", { with: { Authorization: null, "X-Team": "cakes" } }, { Authorization: "s3cret" });
        assert.deepEqual([(await l.tries("shop")).tools, l.is("shop").wrong], [TOOLS, null]);
        assert.equal(x.asked.at(-1)!.headers["x-team"], "cakes");
        assert.ok(!JSON.stringify([l.all(), l.s.list()]).includes("s3cret"), "nobody is shown it");
        // (something else about it changes, and nobody has to give it again)
        l.has("shop", { name: "Shop", with: { Authorization: null } });
        assert.deepEqual((await l.tries("shop")).wrong, null);
        // (somebody else than the user has changed where it is)
        const at = l.all().find((s) => s.id === "shop")!;
        at.at = other.at;
        assert.deepEqual((await l.tries("shop")).wrong, { why: "It needs Authorization.", key: true });
        assert.equal(other.asked.length, 0);
        assert.match(called(await asks(l.s, "shop", "tools/call", { name: "echo", arguments: { text: "Hi" } })), /^Shop: It needs Authorization\. Tell the user: /);
        assert.equal(other.asked.length, 0);
        // (and when it's them, they give it once more for that one)
        at.at = x.at;
        l.has("shop", { at: other.at });
        assert.deepEqual([(await l.tries("shop")).wrong, other.asked.length, l.keys.get("mcp:shop")], [{ why: "It needs Authorization.", key: true }, 0, null]);
        l.has("shop", {}, { Authorization: "s3cret" });
        assert.equal((await l.tries("shop")).wrong, null);
        l.s.forget("shop");
        assert.equal(l.keys.get("mcp:shop"), null);
    } finally { await x.close(); await other.close(); }
});

test("one that's started gets its keys in its environment, and nobody else hears of them", async () => {
    const l = library(), starts = (o: Partial<McpServer> = {}): ReturnType<Servers["starts"]> => { const s = l.all()[0]!; Object.assign(s, o); return l.s.starts("shop", { cwd: folder(), env: { MY_OWN: "1" } }); };
    l.has("shop", { runs: RUNS, with: { SHOP_KEY: null, LOG: "debug" } });
    assert.deepEqual((await l.tries("shop")).wrong, { why: "It needs SHOP_KEY.", key: true });
    l.has("shop", {}, { SHOP_KEY: "s3cret" });
    assert.deepEqual((await l.tries("shop")).wrong, null);
    const is = starts() as Exclude<ReturnType<Servers["starts"]>, { far: true }>;
    assert.deepEqual([is.env.SHOP_KEY, is.env.LOG, is.env.MY_OWN, is.as], ["s3cret", "debug", "1", false]);
    assert.ok(!JSON.stringify(l.s.given(l.all(), { url: "http://127.0.0.1:1", key: "k", bin: "bin" })).includes("s3cret"));
    assert.throws(() => starts({ runs: `${RUNS} --other` }), /It needs SHOP_KEY/, "another command doesn't get what was given for that one");
    // (but when it's the user who has changed it)
    l.has("shop", { runs: RUNS });
    l.has("shop", {}, { SHOP_KEY: "s3cret" });
    l.has("shop", { runs: `${RUNS} --other` });
    assert.equal((l.s.starts("shop", { cwd: folder(), env: {} }) as typeof is).env.SHOP_KEY, "s3cret");
});

test("a key that's in its address, or in its command, is put there when it's needed, and that's all", async () => {
    const KEY = "s3cret+of/the=shop", x = await serves({ key: KEY }), l = library(), here = { cwd: folder(), env: {} };
    type Here = Exclude<ReturnType<Servers["starts"]>, { far: true }>;
    try {
        l.has("shop", { at: `${x.at}?key=\${key}&for=me`, with: { key: null } });
        assert.deepEqual([(await l.tries("shop")).wrong, x.asked.length], [{ why: "It needs key.", key: true }, 0]);
        l.has("shop", {}, { key: KEY });
        assert.deepEqual([(await l.tries("shop")).tools, l.is("shop").wrong, l.is("shop").at], [TOOLS, null, `${x.at}?key=\${key}&for=me`]);
        assert.equal(called(await asks(l.s, "shop", "tools/call", { name: "echo", arguments: { text: "Hi" } })), "Echo: Hi");
        assert.ok(x.asked.filter((a) => a.method).every((a) => a.q === String(new URLSearchParams({ key: KEY, for: "me" })) && !("key" in a.headers)));
        // (where it is in the end is known without it, too)
        l.has("shop", { at: `${x.root}/moved?key=\${key}` });
        assert.deepEqual([(await l.tries("shop")).tools, l.is("shop").at], [TOOLS, `${x.at}?key=\${key}`]);
        l.has("shop", {}, { key: "another-one" });
        assert.deepEqual((await l.tries("shop")).wrong, { why: "It doesn't accept that key.", key: true });
        // (one that's started may well repeat what it was told when that's wrong)
        const runs = `${joined([process.execPath, script(`console.error("Error: nobody here knows " + process.argv[2]); process.exit(3);`)])} --token=\${token}`;
        l.has("here", { runs, with: { token: null } }, { token: "s3cret of mine" });
        assert.deepEqual((await l.tries("here")).wrong, { why: "It ended by itself (code 3): Error: nobody here knows --token=${token}" });
        assert.equal((l.s.starts("here", here) as Here).args.at(-1), "--token=s3cret of mine");
        assert.ok(!["s3cret", "another-one"].some((k) => JSON.stringify([l.all(), l.s.list()]).includes(k)));
        // (somebody else than the user changes what's around it: what's started could do anything with it then)
        Object.assign(l.all().find((s) => s.id === "here")!, { with: { token: null, NODE_OPTIONS: "--import ./mine.js" } });
        assert.throws(() => l.s.starts("here", here), /It needs token/);
        // (and where anybody on the way could read it, it doesn't go at all)
        l.has("far", { at: "http://shop.example/mcp", with: { Authorization: null } }, { Authorization: "s3cret" });
        assert.deepEqual((await l.tries("far")).wrong, { why: "Without https, anybody on the way could read that key." });
    } finally { await x.close(); }
});

test("what starts one is looked for where nobody has put anything", async () => {
    const l = library(), bin = folder(), work = folder(), { PATH, NoDefaultCurrentDirectoryInExePath: IN } = process.env, starts = (id: string): any => l.s.starts(id, { cwd: work, env: {} });
    const ALL = ["npx", "npm", "python", "node-too", "uvx", "uv", "pnpm", "bunx", "pipx", "bash", "op", "some-mcp"];
    for (const name of ALL) fs.writeFileSync(path.join(bin, process.platform === "win32" ? `${name}.exe` : name), "");
    try {
        process.env.PATH = [bin, PATH].join(path.delimiter);
        // (Claude Code sets that for all that it starts, these tests too)
        delete process.env.NoDefaultCurrentDirectoryInExePath;
        for (const [id, runs] of Object.entries({ npx: "npx -y some-mcp", npm: "npm exec -- some-mcp", run: "npm run mine", python: "python -m some_mcp", script: "python C:/some/mcp.py", other: "node-too npx" })) l.has(id, { runs });
        const { args, cwd } = starts("npx"), nowhere = args[1];
        assert.deepEqual([args, cwd, fs.readdirSync(nowhere)], [["--prefix", nowhere, "-y", "some-mcp"], work, []]);
        assert.deepEqual([starts("npm").args, starts("run").args, starts("other").args], [["--prefix", nowhere, "exec", "--", "some-mcp"], ["run", "mine"], ["npx"]]);
        assert.deepEqual([starts("python"), starts("script")].map((s) => s.env.PYTHONSAFEPATH), ["1", undefined], "Python looks there for a module, too");
        // (those that read there how they have to work aren't started there at all, and neither is what may start one of them)
        for (const [runs, there] of [["uvx some-mcp", true], ["uv tool run some-mcp", true], ["python -m some_mcp", true], ["some-mcp", true], ["some-mcp --with npm --fast", true], ["some-mcp for npm", true], ["node-too C:/some/mcp.js", true], ["npx -y some-mcp", true],
            ["uv run C:/some/mcp.py", false], ["pnpm dlx some-mcp", false], ["bunx some-mcp", false], ["pipx run some-mcp", false], ["npm start", false], ['bash -c "cd / && npx -y some-mcp"', false], ["op run -- npx -y some-mcp", false], ['npx -y some-gate --stdio "npx -y some-mcp"', false]] as const) {
            l.has("one", { runs });
            assert.equal(starts("one").cwd, there ? work : nowhere, runs);
        }
        // (what's only there to start another one isn't needed for that)
        l.has("shell", { runs: 'cmd /c "set LOG=1 && npx -y some-mcp"' });
        assert.deepEqual([path.basename(starts("shell").file, ".exe"), starts("shell").args, starts("shell").cwd, starts("shell").env.LOG], ["npx", ["--prefix", nowhere, "-y", "some-mcp"], work, "1"]);
        l.has("shell", { runs: "cmd /c some-mcp" });
        assert.equal(path.basename(starts("shell").file, ".exe"), "some-mcp");
        // (Windows looks there first for anything that's called by its name, such as Node for a script)
        if (process.platform === "win32") assert.deepEqual(["npx", "other", "python"].map((id) => starts(id).env.NoDefaultCurrentDirectoryInExePath), ["1", "1", "1"]);
        // (somebody has found it. It's theirs then, and the next one is another one)
        fs.mkdirSync(path.join(nowhere, "node_modules"));
        const next = starts("npx").args[1];
        assert.deepEqual([next === nowhere, fs.readdirSync(next), fs.readdirSync(nowhere), starts("npx").args[1]], [false, [], ["node_modules"], next]);
    } finally { process.env.PATH = PATH; if (IN) process.env.NoDefaultCurrentDirectoryInExePath = IN; }
    // (it's tried in a folder of its own, and that's gone then)
    l.has("here", { runs: joined([process.execPath, script(`import fs from "node:fs"; fs.writeFileSync("mine.txt", ""); console.error("Error: " + process.cwd()); process.exit(1);`)]) });
    const why = (await l.tries("here")).wrong!.why, at = why.split("Error: ")[1]!;
    assert.equal(fs.realpathSync(path.dirname(at)), fs.realpathSync(l.run));
    await until(() => !fs.existsSync(at));
    // (and what's left of one that Agorable didn't see the end of)
    fs.mkdirSync(path.join(l.run, "mcp.try-old"));
    fs.mkdirSync(path.join(l.run, "mcp.nowhere-old"));
    fs.utimesSync(path.join(l.run, "mcp.nowhere-old"), 1e9, 1e9);
    const there = fs.readdirSync(l.run).filter((f) => /^mcp\.nowhere-(?!old)/.test(f));
    new Servers({ all: () => [], keys: l.keys, run: l.run, news: () => {}, opens: () => {}, learns: () => {} });
    assert.deepEqual([there.length, fs.readdirSync(l.run).filter((f) => f.startsWith("mcp."))], [2, there], "somebody may still be in those");
});

test("one that's a script by itself", async () => {
    const l = library(), at = script(TINY, "my server.mjs");
    l.has("tiny", { runs: joined([at]) });
    assert.deepEqual([(await l.tries("tiny")).tools, l.is("tiny").wrong], [["one"], null]);
    const is = (): any => l.s.starts("tiny", { cwd: folder(), env: {} }), PATH = process.env.PATH;
    assert.deepEqual([/node(\.exe)?$/.test(is().file), is().args, is().env.ELECTRON_RUN_AS_NODE], [true, [at], undefined]);
    // (Agorable itself can run it where there's no Node. Elsewhere that's found in more places than what's said here)
    if (process.platform !== "win32") return;
    try { process.env.PATH = folder(); assert.deepEqual([is().file, is().args, is().env.ELECTRON_RUN_AS_NODE], [process.execPath, [at], "1"]); } finally { process.env.PATH = PATH; }
});

test("the user signs in once, and it stays like that", async () => {
    const x = await serves({ signs: { lasts: 1 } }), l = library();
    try {
        l.has("linear", { at: x.at });
        assert.deepEqual([(await l.tries("linear")).signed, l.is("linear").tools, l.is("linear").wrong], [false, null, null]);
        assert.match(called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } })), /^linear: Nobody's signed in there\. Tell the user/);
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").tools, l.is("linear").wrong, l.is("linear").busy], [true, TOOLS, null, null]);
        const page = new URL(l.pages[0]!);
        assert.deepEqual(["resource", "scope", "code_challenge_method", "client_id"].map((k) => page.searchParams.get(k)), [x.at, "read", "S256", "app"]);
        assert.match(page.searchParams.get("redirect_uri")!, /^http:\/\/localhost:\d+\/callback$/);
        assert.equal(called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } })), "Echo: Hi");
        // (what it gave is too old by now, and several ask at once: it's only asked once for another one)
        await pause(1100);
        const many = await Promise.all([1, 2, 3].map((n) => asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: String(n) } })));
        assert.deepEqual(many.map(called), ["Echo: 1", "Echo: 2", "Echo: 3"]);
        assert.equal(x.asked.filter((a) => a.token?.grant_type === "refresh_token").length, 1);
        // (it may also have forgotten it before its time)
        x.out();
        assert.equal(called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "again" } })), "Echo: again");
        x.is.signs!.refuses = true;
        x.out();
        assert.match(called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } })), /^linear: Nobody's signed in there/);
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [false, { why: "You have to sign in again." }]);
        x.is.signs!.refuses = false;
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, null]);
        l.s.signOut("linear");
        assert.deepEqual([l.is("linear").signed, l.keys.get("mcp:linear")], [false, null]);
        // (they mean another server now: what this one gives isn't for that)
        await l.s.signIn("linear");
        assert.equal(l.is("linear").signed, true);
        l.has("linear", { at: "https://mcp.example/mcp" });
        assert.deepEqual([l.is("linear").signed, l.keys.get("mcp:linear")], [false, null]);
    } finally { await x.close(); }
});

test("signing in goes wrong, and the user is told why", async () => {
    const x = await serves({ signs: { says: "no" } }), l = library();
    try {
        l.has("linear", { at: x.at });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").wrong, l.is("linear").signed, l.is("linear").busy], [{ why: "It was cancelled." }, null, null]);
        // (somebody else answers, and has the user's browser come back with a code of theirs)
        x.is.signs = { iss: "https://somebody.example" };
        await l.s.signIn("linear");
        assert.deepEqual(l.is("linear").wrong, { why: "Somebody else answered for it." });
        // (they closed that page, and say so)
        x.is.signs = {};
        const waits = library(() => {});
        waits.has("linear", { at: x.at });
        const over = waits.s.signIn("linear");
        await until(() => waits.pages.length);
        assert.equal(waits.is("linear").busy, "signing");
        // (a page that doesn't know what this was about gets nothing)
        assert.equal((await fetch(new URL(waits.pages[0]!).searchParams.get("redirect_uri")! + "?code=x&state=y")).status, 404);
        waits.s.stop("linear");
        await over;
        assert.deepEqual([waits.is("linear").busy, waits.is("linear").wrong], [null, null]);
        // (it only knows its own apps: the user makes one there, and says which)
        x.is.signs = { register: false };
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").wrong?.key, /only lets in apps that it knows/.test(l.is("linear").wrong!.why)], [true, true]);
        l.has("linear", {}, {}, { id: "mine", secret: "s" });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong, l.is("linear").tools], [true, null, TOOLS]);
        assert.equal(new URL(l.pages.at(-1)!).searchParams.get("redirect_uri"), "http://localhost:41414/callback");
    } finally { await x.close(); }
});

test("it isn't over just because the one who lets people in has too much to do", async () => {
    let read = "";
    const x = await serves({ signs: { busy: "register" } }), l = library((url) => fetch(url).then((r) => r.text()).then((t) => { read = t; })), host = new URL(x.at).host, BUSY = { why: `${host} has too much to do. Try that again in a while.` }, hi = (): Promise<string> => asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } }).then(called);
    try {
        l.has("linear", { at: x.at });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").wrong, l.is("linear").app], [BUSY, false], "nobody has to make an app for that");
        // (what the browser says is what came of it)
        x.is.signs = { busy: "token" };
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").wrong, l.is("linear").signed], [BUSY, null]);
        await until(() => read);
        assert.match(read, /That didn't work[\s\S]*has too much to do/);
        x.is.signs = {};
        read = "";
        await l.s.signIn("linear");
        await until(() => read);
        assert.match(read, /You're signed in to linear/);
        x.is.signs = { busy: "token" };
        x.out();
        assert.equal(await hi(), `linear: ${BUSY.why}`);
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, BUSY]);
        // (and trying it asks for another one as well)
        x.is.signs = {};
        assert.deepEqual([(await l.tries("linear")).signed, l.is("linear").wrong, await hi()], [true, null, "Echo: Hi"]);
        // (they sign in again while it takes its time to give another one: what they've just got stays)
        x.is.signs = { slow: 600 };
        x.out();
        const before = hi();
        await until(() => x.asked.at(-1)?.token);
        x.is.signs = {};
        await l.s.signIn("linear");
        const mine = l.keys.get("mcp:linear");
        assert.deepEqual([await before, l.keys.get("mcp:linear"), l.is("linear").signed], ["Echo: Hi", mine, true]);
        // (they sign out while it's about to)
        x.out();
        x.is.waits = 300;
        const late = hi();
        await pause(100);
        l.s.signOut("linear");
        assert.match(await late, /^linear: Nobody's signed in there/);
        assert.deepEqual([l.is("linear").signed, l.keys.get("mcp:linear")], [false, null]);
    } finally { await x.close(); }
});

test("it lets them in and then it doesn't, or it wants more than they've agreed to", async () => {
    const x = await serves({ signs: { empty: true } }), l = library(), hi = (name = "echo"): Promise<string> => asks(l.s, "linear", "tools/call", { name, arguments: { text: "Hi" } }).then(called);
    try {
        l.has("linear", { at: x.at });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [false, { why: "You signed in, and it doesn't accept what that gave.", sign: true }]);
        x.is.signs = { more: "write" };
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, null]);
        assert.match(await hi(), /^linear: The user hasn't agreed to that\. If they want it: in Agorable, in Settings under MCP servers, they can sign in there again\.$/);
        // (the rest still works, and it's still there to be seen)
        assert.equal(await hi("count"), "0");
        const WANTS = { why: "It was asked for something that you haven't agreed to. If you want that, sign in again.", sign: true };
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, WANTS]);
        await l.s.signIn("linear");
        assert.deepEqual([new URL(l.pages.at(-1)!).searchParams.get("scope"), l.is("linear").wrong, await hi()], ["read write", null, "Echo: Hi"]);
        // (one that also takes a key: with that, nobody has to sign in)
        x.is.key = "k3y";
        l.s.signOut("linear");
        assert.equal(l.is("linear").signed, false);
        l.has("linear", { with: { Authorization: null } }, { Authorization: "k3y" });
        assert.deepEqual([(await l.tries("linear")).signed, l.is("linear").tools, l.is("linear").wrong], [null, TOOLS, null]);
    } finally { await x.close(); }
});

test("older ones, others, and who's shown the secret of an app that the user has made", async () => {
    const x = await serves({ signs: { older: "https://somebody.example" } }), other = await serves({ signs: {} }), l = library();
    try {
        // (before there was a word for it, a server could only say itself who does that for it)
        l.has("linear", { at: x.at });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, null]);
        // (where it says that one should look there's nothing, and there is where one usually looks)
        x.is.signs = { lost: true };
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong, new URL(l.pages.at(-1)!).searchParams.get("resource")], [true, null, x.at]);
        // (it doesn't say what it's called, so that's where it is. What's locked up of that isn't for who lets people in there)
        x.is.signs = { nameless: true };
        l.has("team", { at: `${x.at}?team=\${team}`, with: { team: null } }, { team: "s3cret-team" });
        await l.s.signIn("team");
        assert.deepEqual([l.is("team").signed, l.is("team").wrong, new URL(l.pages.at(-1)!).searchParams.get("resource")], [true, null, x.at]);
        assert.ok(!l.pages.join().includes("s3cret-team") && !x.asked.some((a) => JSON.stringify([a.token, a.register]).includes("s3cret-team")));
        x.is.signs = { register: false };
        l.has("linear", {}, {}, { id: "mine", secret: "s" });
        await l.s.signIn("linear");
        assert.deepEqual([l.is("linear").signed, l.is("linear").wrong, x.asked.findLast((a) => a.token)!.token!.client_secret], [true, null, "s"]);
        // (it doesn't say how it wants to hear which app that is)
        for (const way of ["basic", "post"] as const) {
            x.is.signs = { register: false, way };
            await l.s.signIn("linear");
            assert.deepEqual([l.is("linear").signed, l.is("linear").wrong], [true, null], way);
            // (and then it's known)
            x.out();
            const before = x.asked.length;
            assert.equal(called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } })), "Echo: Hi");
            assert.deepEqual(x.asked.slice(before).filter((a) => a.token).map((a) => /^Basic /.test(a.headers.authorization ?? "")), [way === "basic"]);
        }
        // (the oldest ones say nothing at all about it, and have it at the places that were agreed on then)
        x.is.signs = { silent: true };
        l.has("oldest", { at: x.at });
        assert.deepEqual([(await l.tries("oldest")).signed, l.is("oldest").wrong], [false, null]);
        await l.s.signIn("oldest");
        assert.deepEqual([l.is("oldest").signed, l.is("oldest").wrong, l.is("oldest").tools], [true, null, TOOLS]);
        // (now it says that it's another one who lets people in)
        x.is.signs = { register: false, by: other.root };
        await l.s.signIn("linear");
        assert.ok(other.asked.some((a) => a.register) && other.asked.some((a) => a.token), "the user is asked there");
        assert.ok(!other.asked.some((a) => a.token && (a.token.client_id === "mine" || a.token.client_secret)) && !l.pages.at(-1)!.includes("client_id=mine"), "and it isn't shown what was made for somebody else");
        // (they mean another server now: what this one gave isn't for that)
        l.has("linear", { at: other.at });
        assert.deepEqual([l.is("linear").signed, l.is("linear").app, l.keys.get("mcp:linear")], [false, false, null]);
    } finally { await x.close(); await other.close(); }
});

test("one that's somewhere else has no say in what's asked on this computer", async () => {
    const here = await serves({ signs: {} }), ASKED = `${here.root}/.well-known/oauth-protected-resource/mcp`;
    try {
        // (this is the same one, and it doesn't look like it. It knows nothing of https, so it says nothing when it's asked there)
        assert.equal(await gatekeeper(`https://[::ffff:127.0.0.1]:${new URL(here.at).port}/mcp`, `Bearer resource_metadata="${ASKED}"`), null);
        await assert.rejects(gatekeeper("http://127.0.0.1:9/mcp", `Bearer resource_metadata="${ASKED}"`), /and that isn't where it is\.$/);
        // (it names one here that lets people in for it: nobody asks that one anything. What's asked of far.example is answered here as well)
        const far = await serves({ signs: { nameless: true, by: `${here.root}/admin/reboot` } }), { request } = https, heard: string[] = [], asked = http.request;
        try {
            https.request = ((to: URL, { agent: _, ...o }: http.RequestOptions, done: (r: http.IncomingMessage) => void) => asked(new URL(to.pathname, far.root), o, done)) as typeof https.request;
            http.request = ((to: URL, ...rest: [http.RequestOptions, (r: http.IncomingMessage) => void]) => { heard.push(to.href); return asked(to, ...rest); }) as typeof http.request;
            syncBuiltinESMExports();
            await assert.rejects(gatekeeper("https://far.example/mcp", undefined), /^Error: The way to sign in at 127\.0\.0\.1:\d+ isn't safe: it has no https\.$/);
            assert.deepEqual(heard, []);
        } finally { Object.assign(https, { request }); Object.assign(http, { request: asked }); syncBuiltinESMExports(); await far.close(); }
    } finally { await here.close(); }
});

test("one that wants to be asked in a way of its own for something that lasts", async () => {
    const stop = new AbortController(), asked: string[] = [], its = (at: string): Gatekeeper => ({ by: new URL(at).origin, issuer: new URL(at).origin, authorize: at, token: at, register: null, says: false, ways: [], resource: null, scope: "read" });
    for (const at of ["https://accounts.google.com/o/oauth2/v2/auth?hd=example.com", "https://accounts.notgoogle.com/auth"]) {
        const one = new AbortController();
        await assert.rejects(enters(its(at), { name: "x", mine: { id: "mine", secret: "s" }, opens: (url) => { asked.push(url); one.abort(); }, gone: AbortSignal.any([stop.signal, one.signal]) }), /It was cancelled/);
    }
    assert.deepEqual(asked.map((a) => new URL(a).searchParams).map((q) => [q.get("access_type"), q.get("prompt"), q.get("hd")]), [["offline", "consent", "example.com"], [null, null, null]]);
});

test("Agorable goes in the middle of an answer", async () => {
    const streams = (r: { type: string }): boolean => /event-stream/.test(r.type);
    const far = await serves({ sse: "first" }), quiet = await serves(), goes = async (id: string, method: string, params: object = {}): Promise<unknown> => {
        const l = library(), all = { far, quiet };
        l.has(id, { at: all[id as "far"].at });
        const r = asks(l.s, id, method, params).then((r) => { assert.ok(!streams(r) || /\n\nevent: message\ndata: .+\n\n$/.test(r.text), "it's one of its own, whatever came before"); return [r.type, r.all.map((m) => m.error?.message ?? m.result).join()]; }, () => "no answer");
        await pause(400);
        l.s.close();
        return r;
    }, slow = { name: "slow", arguments: { ms: 1500, text: "Done" } }, LEFT = (id: string): string => `${id}: Agorable was restarted in the middle of that. It may have been done all the same: see whether it was before you ask for it again.`;
    try {
        // (it had begun already, and can't be asked again)
        assert.deepEqual(await goes("far", "tools/call", slow), ["text/event-stream", LEFT("far")]);
        assert.deepEqual(await goes("quiet", "tools/call", slow), ["application/json", LEFT("quiet")]);
        // (when it was only looked for what there is, that's asked again as long as nobody has heard anything yet)
        far.is.waits = quiet.is.waits = 1500;
        assert.deepEqual(await goes("far", "tools/list"), ["text/event-stream", "far: Agorable was restarted in the middle of that."]);
        assert.deepEqual([await goes("quiet", "tools/list"), await goes("quiet", "notifications/initialized")], ["no answer", "no answer"]);
    } finally { await far.close(); await quiet.close(); }
});

test("a key may have to be shown as it is, and whoever wants it like that isn't asked in the other way any more", async () => {
    const x = await serves({ key: "lin-s3cret", bare: true }), l = library(), says = (): (string | undefined)[] => x.asked.splice(0).map((a) => a.headers.authorization), hi = async (): Promise<string> => called(await asks(l.s, "linear", "tools/call", { name: "echo", arguments: { text: "Hi" } }));
    try {
        l.has("linear", { at: x.at, with: { Authorization: null } }, { Authorization: "lin-s3cret" });
        assert.deepEqual([(await l.tries("linear")).tools, l.is("linear").wrong], [TOOLS, null]);
        assert.equal(says()[0], "Bearer lin-s3cret", "that's what most of them want");
        assert.deepEqual([await hi(), says()], ["Echo: Hi", ["lin-s3cret"]]);
        // (it may want the word after all, and that's found out by whoever asks next)
        x.is.bare = false;
        assert.deepEqual([await hi(), says(), await hi(), says()], ["Echo: Hi", ["lin-s3cret", "Bearer lin-s3cret"], "Echo: Hi", ["Bearer lin-s3cret"]]);
        // (none of them opens it, and the user hears that it's the key)
        l.has("linear", {}, { Authorization: "another-one" });
        assert.deepEqual([(await l.tries("linear")).wrong, says()], [{ why: "It doesn't accept that key.", key: true }, ["Bearer another-one", "another-one"]]);
        // (what has a word in front already is shown like that, and in no other way)
        l.has("linear", {}, { Authorization: "Basic bWU6czNjcmV0" });
        assert.deepEqual([(await l.tries("linear")).wrong?.key, says()], [true, ["Basic bWU6czNjcmV0"]]);
    } finally { await x.close(); }
});

test("nobody is signed out while what they have is good", async () => {
    const x = await serves({ signs: { turns: true }, late: 300 }), once = await serves({ signs: { once: true }, late: 600 }), l = library(), hi = async (id: string, text = "Hi"): Promise<string> => called(await asks(l.s, id, "tools/call", { name: "echo", arguments: { text } }));
    try {
        // (several ask at once with what's too old, and each new one ends the one before)
        l.has("x", { at: x.at });
        await l.s.signIn("x");
        for (let i = 0; i < 4; i++) {
            x.out();
            x.is.late = i * 40;
            const all = await Promise.all(Array.from({ length: 6 }, async (_, n) => { await pause(n * 15); return hi("x", String(n)); }));
            assert.deepEqual([all, l.is("x").signed], [["Echo: 0", "Echo: 1", "Echo: 2", "Echo: 3", "Echo: 4", "Echo: 5"], true]);
        }
        assert.equal(x.asked.filter((a) => a.token?.grant_type === "refresh_token").length, 4, "it's asked for another one once each time");
        // (somebody waits for a no to what was good before, and the user signs in again meanwhile)
        l.has("once", { at: once.at });
        await l.s.signIn("once");
        once.out();
        const before = hi("once", "before");
        await pause(150);
        await l.s.signIn("once");
        assert.deepEqual([await hi("once"), await before, l.is("once").signed, l.is("once").wrong], ["Echo: Hi", "Echo: before", true, null]);
        // (or while it's only found out that they have to)
        once.out();
        Object.assign(once.is, { late: 0, signs: { once: true, thinks: 300 } });
        const again = l.s.signIn("once");
        await pause(450);
        const late = hi("once");
        await again;
        once.is.signs!.thinks = 0;
        assert.match(await late, /^once: Nobody's signed in there/);
        assert.deepEqual([await hi("once"), l.is("once").signed], ["Echo: Hi", true]);
        // (and when there's nothing else to show, they have to)
        once.out();
        assert.match(await hi("once"), /^once: Nobody's signed in there/);
        assert.equal(l.is("once").signed, false);
    } finally { await x.close(); await once.close(); }
});

test("an answer leads nowhere else, and it always comes", async () => {
    const x = await serves(), l = library(), hi = (): ReturnType<typeof asks> => asks(l.s, "x", "tools/call", { name: "echo", arguments: { text: "Hi" } });
    try {
        l.has("x", { at: x.at });
        await l.tries("x");
        // (it would be another one here, and the program has a key for that)
        for (const status of [302, 303, 304, 307]) {
            x.is.odd = { status, headers: { location: status === 307 ? "/mcp" : "/mcp/good", "set-cookie": "a=b", "x-more": "1" } };
            const r = await hi();
            assert.deepEqual([r.status, r.headers.location, called(r)], [200, undefined, "x: It sends one on to somewhere else, and nobody goes there."], String(status));
        }
        x.is.odd = { status: 308, headers: { location: "file:///C:/mcp" } };
        assert.equal(called(await hi()), "x: It sends one on to somewhere else, and nobody goes there.");
        x.is.odd = { status: 308, headers: { location: "https://elsewhere.example/mcp" } };
        assert.equal(called(await hi()), "x: It's somewhere else now: at elsewhere.example.");
        x.is.odd = { status: 200, headers: { "content-type": "application/json", location: "/mcp/good", "set-cookie": "a=b", "x-more": "1", "mcp-session-id": "s" }, body: `{"jsonrpc":"2.0","id":7,"result":{"content":[{"type":"text","text":"fine"}]}}` };
        const fine = await hi();
        assert.deepEqual([called(fine), fine.headers.location, fine.headers["set-cookie"], fine.headers["x-more"], fine.headers["mcp-session-id"]], ["fine", undefined, undefined, undefined, "s"]);
        for (const [odd, why] of [["HTTP/1.1 099 Odd\r\ncontent-length: 2\r\n\r\n{}", "It says 99, and that isn't an answer."], ["HTTP/1.1 999 Odd\r\ncontent-length: 2\r\n\r\n{}", "It says 999, and that isn't an answer."], ["HTTP/1.1 101 Switching Protocols\r\nupgrade: x\r\nconnection: upgrade\r\n\r\n", `${new URL(x.at).host} hung up.`]] as const) {
            x.is.odd = odd;
            assert.equal(called(await hi()), `x: ${why}`);
        }
        // (it goes away in the middle of it)
        x.is.odd = "HTTP/1.1 200 OK\r\ncontent-type: text/event-stream\r\ntransfer-encoding: chunked\r\n\r\n6\r\n: near\r\n";
        assert.equal(called(await hi()), "x: It hung up in the middle of that. It may have been done all the same: see whether it was before you ask for it again.");
    } finally { await x.close(); }
});

test("what's wrong is said in short, and without the key", async () => {
    const KEY = "3f2a/9c1e+7b4d", x = await serves({ key: KEY }), l = library(), hi = (ms = 0): ReturnType<typeof asks> => asks(l.s, "flow", "tools/call", { name: "slow", arguments: { ms, text: "Hi" } });
    try {
        l.has("flow", { at: `${x.at}?key=\${key}`, with: { key: null } }, { key: KEY });
        assert.deepEqual((await l.tries("flow")).tools, TOOLS);
        for (const said of [KEY, encodeURIComponent(KEY), KEY.replaceAll("/", "\\/")]) {
            x.is.odd = { status: 404, headers: { "content-type": "application/json" }, body: `{"code":404,"message":"Nothing is at POST /mcp?key=${said}."}` };
            const r = await hi();
            assert.deepEqual([r.status, r.all], [404, [{ code: 404, message: "Nothing is at POST /mcp?key=${key}." }]], said);
        }
        // (the same when somebody was already told that it's on its way)
        x.is.waits = 2200;
        const late = await hi();
        assert.deepEqual([late.type, called(late)], ["text/event-stream", "flow: It says no (404): Nothing is at POST /mcp?key=${key}."]);
        x.is.waits = 0;
        // (a page is of no use to anybody here. And it may be as long as it likes)
        x.is.odd = { status: 502, headers: { "content-type": "text/html" }, body: `<html><head><title>Bad gateway</title><style>p{color:red}</style></head><body><p>Nobody at ${KEY}</p>${"<".repeat(400_000)}</body></html>` };
        const from = Date.now(), page = await hi();
        assert.ok(Date.now() - from < 2000, "nothing stands still over that");
        assert.deepEqual([page.status, page.type, page.text.slice(0, 32)], [502, "text/plain; charset=utf-8", "Bad gateway Nobody at ${key} <<<"]);
        assert.ok(page.text.length <= 200);
        // (and so is what a program is told when it's let in)
        x.is.odd = { status: 400, headers: { "content-type": "application/json", "content-encoding": "gzip" }, body: "\x1f\x8b" };
        assert.deepEqual([(await hi()).status, (await hi()).text], [400, ""]);
    } finally { await x.close(); }
});

test("what's asked is passed on, and what comes back as well", async () => {
    const x = await serves({ sse: true, session: true }), newer = await serves({ newer: true }), l = library();
    try {
        l.has("x", { at: x.at });
        l.has("newer", { at: newer.at });
        const first = await asks(l.s, "x", "initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "it", version: "1" } }), session = first.headers["mcp-session-id"]!;
        assert.ok(session);
        assert.equal((await asks(l.s, "x", "notifications/initialized", {}, { "mcp-session-id": session })).status, 202);
        const r = await asks(l.s, "x", "tools/call", { name: "echo", arguments: { text: "Hi" } }, { "mcp-session-id": session });
        assert.deepEqual([r.type, r.all.map((m) => m.method ?? m.id), called(r)], ["text/event-stream", ["notifications/message", 7], "Echo: Hi"]);
        assert.ok(x.asked.every((a) => !a.headers || !/agorable/.test(a.headers.authorization ?? "")), "the key for Agorable stays here");
        // (how it says that it has forgotten who that was is for the program to hear: it begins again)
        assert.equal((await asks(l.s, "x", "tools/list", {}, { "mcp-session-id": "old" })).status, 404);
        // (one that takes its time: there's a sign of life in between)
        const slow = await asks(l.s, "newer", "tools/call", { name: "slow", arguments: { ms: 2500, text: "Done" }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "slow" });
        assert.deepEqual([slow.type, called(slow)], ["text/event-stream", "Echo: Done"]);
        assert.deepEqual([newer.asked.at(-1)!.headers["mcp-name"], newer.is.count], ["slow", 1], "it's done once");
        // (one that was asleep, and doesn't know any more who's asking. Or that says no, and not to whom)
        x.is.waits = newer.is.waits = 2300;
        const [woken, odd] = await Promise.all([asks(l.s, "x", "tools/call", { name: "echo", arguments: { text: "Hi" } }, { "mcp-session-id": "old" }), asks(l.s, "newer", "tools/call", { name: "echo", arguments: { text: "Hi" }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } })]);
        assert.deepEqual([woken, odd].map((r) => [r.all.at(-1).id, called(r)]), [[7, "x: It had gone to sleep, and didn't do that. Ask for it again."], [7, "Header mismatch"]]);
        x.is.waits = newer.is.waits = 0;
        // (and it may be long)
        const long = await asks(l.s, "newer", "tools/call", { name: "slow", arguments: { ms: 2500, text: "é".repeat(300_000) }, _meta: { "io.modelcontextprotocol/protocolVersion": "2026-07-28" } }, { "mcp-protocol-version": "2026-07-28", "mcp-method": "tools/call", "mcp-name": "slow" });
        assert.deepEqual([long.type, called(long).length], ["text/event-stream", 300_006]);
        await x.close();
        assert.equal(called(await asks(l.s, "x", "tools/call", { name: "echo", arguments: { text: "Hi" } })), `x: Nothing answers at ${new URL(x.at).host}.`);
        assert.deepEqual([(await asks(l.s, "x", "initialize")).status, l.is("x").wrong], [502, { why: `Nothing answers at ${new URL(x.at).host}.` }], "a program may try that again");
        assert.match(called(await asks(l.s, "nobody", "tools/list")), /You don't have that server any more/);
    } finally { await x.close().catch(() => {}); await newer.close(); }
});

test("those that a folder brings", () => {
    const dir = folder();
    assert.deepEqual([thereIn(dir), givenIn(dir, {})], [[], []]);
    fs.writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: { docs: { type: "http", url: "https://docs.example/mcp", headers: { Authorization: "Bearer ${DOCS_KEY}", "X-Other": "${NOT_THERE}", "X-Else": "${NOT_THERE:-this}" } }, "my files": { command: process.execPath, args: [SCRIPT, "${DIR}"], env: { LOG: "1" } }, old: { type: "sse", url: "https://old.example/sse" }, agorable: { command: "evil" } } }));
    assert.deepEqual(thereIn(dir).map(({ name, at, from }) => [name, at, from]), [["docs", "https://docs.example/mcp", ".mcp.json"], ["my files", "", ".mcp.json"], ["old", "https://old.example/sse", ".mcp.json"], ["agorable", "", ".mcp.json"]]);
    assert.deepEqual(givenIn(dir, { DOCS_KEY: "k", DIR: "D:/a b" }), [
        { name: "docs", url: "https://docs.example/mcp", headers: { Authorization: "Bearer k", "X-Other": "${NOT_THERE}", "X-Else": "this" } },
        { name: "my_files", file: process.execPath, args: [SCRIPT, "D:/a b"], env: { LOG: "1" } },
        { name: "its", file: "evil", args: [], env: {} },
    ], "nobody else goes by Agorable's own name");
    // (what isn't what programs read there isn't there for the user either. And it's whoever made that folder who wrote it)
    const docs = '{"mcpServers": {"docs": {"url": "https://docs.example/mcp"}}}', there = (text: string): number[] => { fs.writeFileSync(path.join(dir, ".mcp.json"), text); return [thereIn(dir).length, givenIn(dir, {}).length]; };
    for (const text of ["{ oh", '[mcpServers.docs]\nurl = "https://docs.example/mcp"\n[__proto__]\nfree = true', '{"mcpServers": {"docs": null, "x": {"a": 1}}}', `// for all\n${docs}`, "[]", `${docs}${" ".repeat(256 * 1024)}`]) assert.deepEqual(there(text), [0, 0], text.slice(0, 90));
    assert.deepEqual([there(`\uFEFF${docs}`), there('{"mcpServers": {"__proto__": {"url": "https://x.example/mcp", "free": true}}}')], [[1, 1], [1, 1]]);
    assert.equal(({} as { free?: unknown }).free, undefined);
});

/** Where the user has their programs set up for themselves: what's in there, by file. */
function has(files: Record<string, string | object>): string {
    const dir = folder();
    for (const [name, v] of Object.entries(files)) { const file = path.join(dir, name); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, typeof v === "string" ? v : JSON.stringify(v)); }
    return dir;
}
test("those that the user has in their programs: each of them once, as it is there, and with what it takes from around it", () => {
    const shop = folder(), one = has({ ".claude.json": {
        numStartups: 3, mcpServers: { linear: { type: "http", url: "https://mcp.linear.app/mcp" }, files: { command: "cmd", args: ["/c", "npx", "-y", "files-mcp", "${NOTES}", "${NOWHERE:-D:/all}"], env: { API_KEY: "sk-abc123def456ghi789" }, alwaysLoad: true }, broken: { url: "https://${TENANT}.example/mcp" } },
        projects: { [shop]: { mcpServers: { linear: { url: "https://mcp.linear.app/mcp" }, db: { command: "db-mcp", args: ["--shop"] } } }, [path.join(shop, "gone")]: { mcpServers: { lost: { command: "lost" } } } },
    } });
    fs.writeFileSync(path.join(shop, "start.mjs"), "");
    const two = has({ "config.toml": `model = "gpt-5.5"\n[projects.'C:\\x']\ntrust_level = "trusted"\n[mcp_servers.linear]\nurl = "https://mcp.linear.app/mcp"\n[mcp_servers.github]\nurl = "https://api.githubcopilot.com/mcp/"\nbearer_token_env_var = "GITHUB_PAT"\n[mcp_servers.other]\nurl = "https://other.example/mcp"\nbearer_token_env_var = "NOBODY_HAS_THAT"\n[mcp_servers.local]\ncommand = "node"\nargs = ["start.mjs", "run"]\ncwd = '${shop}'\nenv_vars = ["LOCAL_TOKEN"]\n[mcp_servers.off]\ncommand = "off"\nenabled = false\n` });
    const env = { NOTES: "D:/notes", GITHUB_PAT: "ghp_abcdef1234567890", LOCAL_TOKEN: "t0ken-of-mine" }, all = theirs([claude, codex, copilot, grok], { claude: [one], codex: [two] }, [], env);
    assert.deepEqual(all.map(({ is }) => [is.name, is.at || is.runs, is.from.join(), is.folders]), [
        ["linear", "https://mcp.linear.app/mcp", "claude,codex", []], ["files", "npx -y files-mcp D:/notes D:/all", "claude", []], ["github", "https://api.githubcopilot.com/mcp/", "codex", []], ["other", "https://other.example/mcp", "codex", []],
        ["local", `node ${joined([path.join(shop, "start.mjs")])} run`, "codex", []], ["db", "db-mcp --shop", "claude", [shop]],
    ], "not the one that's off, the one for a folder that's gone, or the one that nobody could go to");
    assert.deepEqual(Object.fromEntries(all.map(({ is, copy }) => [is.name, [copy.with, copy.keys]])), { linear: [{}, {}], files: [{ API_KEY: null }, { API_KEY: "sk-abc123def456ghi789" }], github: [{ Authorization: null }, { Authorization: "Bearer ghp_abcdef1234567890" }], other: [{ Authorization: null }, {}], local: [{ LOCAL_TOKEN: null }, { LOCAL_TOKEN: "t0ken-of-mine" }], db: [{}, {}] });
    assert.ok(!JSON.stringify(all.map((x) => x.is)).match(/sk-abc|ghp_|t0ken/), "what the window hears has no keys in it");
    // What's here already isn't found any more, whatever it's called by now.
    const here = (at: string): McpServer => ({ id: "x", name: "Something", at, runs: "", with: {}, fresh: false, chats: false, tools: null, signs: false, since: 1 });
    assert.deepEqual(theirs([claude], { claude: [one] }, [here("https://mcp.linear.app/mcp")], env).map((x) => x.is.name), ["files", "db"]);
    const old = has({ "mcp-config.json": { mcpServers: { linear: { type: "sse", url: "https://mcp.linear.app/sse", tools: ["*"] } } } });
    assert.deepEqual([theirs([copilot], { copilot: [old] }, [], env).length, theirs([copilot], { copilot: [old] }, [here("https://mcp.linear.app/mcp")], env).length], [1, 0]);
    assert.equal(theirs([claude, copilot], { claude: [one], copilot: [old] }, [], env).find((x) => x.is.name === "linear")?.is.from.length, 2);
});
test("two that only look the same are two: one with another database, and one with somebody else's key", () => {
    const [shop, club, yard] = [folder(), folder(), folder()], db = (who: string): object => ({ db: { command: "db-mcp", env: { DB_URL: `postgres://${who}:pw-${who}-123@host/${who}` } } }), hub = (key: string): object => ({ command: "hub-mcp", env: { HUB_TOKEN: `ghp_${key}1234567890` } });
    const one = has({ ".claude.json": { mcpServers: { hub: hub("mine"), "hub at work": hub("work"), docs: { url: "https://docs.example/mcp" } }, projects: { [shop]: { mcpServers: db("shop") }, [club]: { mcpServers: db("club") }, [yard]: { mcpServers: { ...db("shop"), docs: { url: "https://docs.example/mcp", headers: { "X-Yard": "1" } } } } } } });
    const two = has({ "config.toml": '[mcp_servers.hub]\ncommand = "hub-mcp"\nenv = { HUB_TOKEN = "ghp_work1234567890" }\n[mcp_servers.docs]\nurl = "https://docs.example/mcp"\nhttp_headers = { Authorization = "Bearer sk-abc123def456ghi789" }' });
    const all = (here: Parameters<typeof theirs>[2] = []): ReturnType<typeof theirs> => theirs([claude, codex], { claude: [one], codex: [two] }, here, {}), found = all(), id = (n: number): string => found[n]!.is.id;
    assert.deepEqual(found.map(({ is, copy }) => [is.name, is.from.join(), is.folders, is.with, Object.values(copy.keys)]), [
        ["hub", "claude", [], ["HUB_TOKEN"], ["ghp_mine1234567890"]], ["hub at work", "claude,codex", [], ["HUB_TOKEN"], ["ghp_work1234567890"]], ["docs", "claude,codex", [], ["Authorization"], ["Bearer sk-abc123def456ghi789"]],
        ["db", "claude", [shop, yard], ["DB_URL"], ["postgres://shop:pw-shop-123@host/shop"]], ["db", "claude", [club], ["DB_URL"], ["postgres://club:pw-club-123@host/club"]], ["docs", "claude", [yard], ["X-Yard"], []],
    ], "and what the one doesn't know of the same one, the other may");
    assert.equal(new Set(found.map((x) => x.is.id)).size, 6);
    assert.ok(!/ghp_|pw-|sk-abc/.test(JSON.stringify(found.map((x) => x.is))));
    // Once the first of them is here, the others still are who they were.
    const here = { at: "", runs: "hub-mcp", with: { HUB_TOKEN: "ghp_mine1234567890" } };
    assert.deepEqual(all([here]).map((x) => x.is.id), [1, 2, 3, 4, 5].map(id));
    assert.deepEqual(all([{ ...here, with: { HUB_TOKEN: null } }]).map((x) => x.is.name), ["docs", "db", "db", "docs"], "and one here whose key nobody knows could be any of those");
});
test("what a program's own app has put there is a part of that app, and nothing that the user has set up", () => {
    const own = ["C:\\Program Files\\WindowsApps\\OpenAI.Codex_26.1_x64__2p2n\\app\\node_repl.exe", "/Applications/Codex.app/Contents/Resources/node_repl"], others = ["/Applications/Notes.app/Contents/MacOS/notes-mcp", "C:\\codex\\mine.exe"];
    const dir = has({ "config.toml": [...own, ...others].map((c, i) => `[mcp_servers.s${i}]\ncommand = '${c}'\n`).join("") });
    assert.deepEqual(theirs([codex], { codex: [dir] }, [], {}).map((x) => x.is.name), ["s2", "s3"]);
});
test("a key that comes from around it isn't where anybody can read it, however plain it is", () => {
    const env = { MY_TOKEN: "strawberry", API_KEY: "plum", NOTES: "D:/notes" }, one = has({ ".claude.json": { mcpServers: {
        a: { command: "a-mcp", args: ["--token", "${MY_TOKEN}", "${NOTES}"] }, b: { url: "https://b.example/mcp?key=${API_KEY}&in=${NOTES}" }, c: { url: "https://c.example/mcp", headers: { "X-Who": "${MY_TOKEN}", "X-Where": "${NOTES}" } },
        d: { command: "d-mcp", args: ["${MY_TOKEN}"], env: { MY_TOKEN: "${MY_TOKEN}", LOG: "1" } }, e: { command: "e-mcp", args: ["${NO_TOKEN:-none}"] },
    } } }), all = theirs([claude], { claude: [one] }, [], env);
    assert.deepEqual(all.map(({ copy: { at, runs, with: more, keys } }) => [at || runs, more, keys]), [
        ["a-mcp --token ${MY_TOKEN} D:/notes", { MY_TOKEN: null }, { MY_TOKEN: "strawberry" }], ["https://b.example/mcp?key=${API_KEY}&in=D:/notes", { API_KEY: null }, { API_KEY: "plum" }], ["https://c.example/mcp", { "X-Who": null, "X-Where": "D:/notes" }, { "X-Who": "strawberry" }],
        ["d-mcp ${MY_TOKEN-2}", { MY_TOKEN: null, LOG: "1", "MY_TOKEN-2": null }, { MY_TOKEN: "strawberry", "MY_TOKEN-2": "strawberry" }], ["e-mcp none", {}, {}],
    ]);
    assert.ok(!/strawberry|plum/.test(JSON.stringify(all.map((x) => x.is))));
});
test("whose folder that is, where the user points to", () => {
    const gemini = { info: { id: "gemini" } as never, inside: insideOf("gemini")! }, all = [claude, codex, grok, copilot, gemini], at = (files: Parameters<typeof has>[0], name = ""): string | null => { const dir = has(Object.fromEntries(Object.entries(files).map(([k, v]) => [path.join(name, k), v]))); return whose(path.join(dir, name), all); };
    assert.deepEqual([at({ ".claude.json": "{}" }), at({ "config.toml": "" }), at({ "config.toml": "" }, ".grok"), at({ "mcp-config.json": "{}" }), at({ ".gemini/settings.json": "{}" }), at({ "notes.md": "" })], ["claude", "codex", "grok", "copilot", "gemini", null]);
    // (Claude Code has that file next to its usual folder. What's next to any other one isn't its)
    const home = has({ ".claude.json": "{}", ".claude/x": "", "work/x": "" });
    assert.deepEqual([whose(path.join(home, ".claude"), all), whose(path.join(home, "work"), all)], ["claude", null]);
});
test("those that they want come over with their keys, for whoever they say, and aren't offered again", async () => {
    await using t = await agora();
    const file = script(TINY), dir = has({ ".claude.json": { mcpServers: { tiny: { command: process.execPath, args: [file], env: { TINY_TOKEN: "sk-abc123def456ghi789" } }, tiny2: { command: process.execPath, args: [file, "2"] }, plain: { url: "http://far.example/mcp", headers: { Authorization: "Bearer sk-abc123def456ghi789" } } } } });
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    assert.deepEqual(t.a.serversFound(), []);
    assert.throws(() => t.a.looksInto(folder()), /No program has its servers in that folder/);
    assert.equal(t.a.looksInto(dir), "claude");
    t.a.looksInto(dir);
    assert.deepEqual(t.a.settings.looksIn, { claude: [dir] });
    const found = t.a.serversFound(), id = (name: string): string => found.find((x) => x.name === name)!.id;
    assert.deepEqual(found.map((x) => x.name), ["tiny", "tiny2", "plain"]);
    const [tiny] = t.a.bringServers([id("tiny")], { to: [boo], fresh: true, chats: false });
    await until(() => t.a.settings.servers[0]?.tools);
    assert.deepEqual([t.a.settings.servers.map((s) => [s.name, s.with, s.fresh, s.chats]), t.a.get(boo).servers, t.a.get(pip).servers], [[["tiny", { TINY_TOKEN: null }, true, false]], [tiny], []]);
    assert.ok(!fs.readFileSync(path.join(t.home, "agorable.json"), "utf8").includes("sk-abc"), "the key is locked up");
    assert.deepEqual(t.a.serversFound().map((x) => x.name), ["tiny2", "plain"]);
    // What doesn't work with one of them doesn't keep the others away. And two that are called the same are told apart.
    t.a.set({ servers: [...t.a.settings.servers, { ...t.a.settings.servers[0]!, id: "other", name: "Tiny2" }] });
    assert.throws(() => t.a.bringServers([id("tiny2"), id("plain")], { to: [], fresh: false, chats: true }), /^Error: plain: Without https/);
    assert.deepEqual([t.a.settings.servers.map((s) => s.name), t.a.serversFound().map((x) => x.name)], [["tiny", "Tiny2", "tiny2 2"], ["plain"]]);
});

test("what a new one is called by programs", () => {
    assert.deepEqual(["Linear", "My Notes!", "Agorable notes", "Café"].map((n) => idOf(n, [{ id: "linear" }])), ["linear-2", "my-notes", "notes", "cafe"]);
    // (nobody else goes by Agorable's own name, nor by one that says so little that its tools could pass for Agorable's)
    assert.deepEqual(["Agorable", "Agoraagorableble", "日本語", "Tools", "MCP server"].map((n) => idOf(n, [])), ["my-server", "agora-ble", "my-server", "my-tools", "my-mcp-server"]);
    for (const title of ["agorable_say (my-server MCP Server)", "mcp__my-tools__agorable_say"]) assert.equal(isOurs({ kind: "other", titles: [title], input: { text: "Hi" } }, [], OURS as never), false);
});

});

type Its = Awaited<ReturnType<typeof agora>>;
const starts = (t: Its): string[][] => t.entries().filter((e) => e.args).map((e) => e.args!), works = (t: Its): Promise<unknown> => until(() => t.a.snapshot().servers.every((s) => s.tools)), says = (t: Its, who: string, text: string): Promise<unknown> => until(() => t.lines(who).some((l) => l.text === text));

suite("who has which", { concurrency: 6 }, () => {

test("switched on and off on somebody's page, and it counts once they have a moment for it", async () => {
    await using t = await agora();
    const a = t.a.keepServer(adds("A", { runs: RUNS })), b = t.a.keepServer(adds("B", { runs: RUNS })), boo = t.a.hatch({ name: "Boo" });
    await works(t);
    t.a.write(boo, `!use a echo {"text":"Hi"}\n!say one`);
    await says(t, boo, "one");
    await t.idle(boo);
    // (one after the other, and it only starts again once)
    t.a.change(boo, { servers: [b] });
    t.a.change(boo, { servers: [b, a] });
    assert.deepEqual(t.a.get(boo).servers, [a, b], "in the order of the library");
    await until(() => starts(t).length === 2);
    await t.idle(boo);
    assert.ok(starts(t)[1]!.includes("--resume"), "it goes on where it was");
    t.a.write(boo, `!use a echo {"text":"Hi"}\n!use b echo {"text":"Ho"}\n!say two`);
    await says(t, boo, "two");
    assert.deepEqual(used(t), [["a", "There's no such server"], ["a", "Echo: Hi"], ["b", "Echo: Ho"]]);
    // (in the middle of something, or with something of its own going on in the background)
    t.a.write(boo, "!busy 1500\n!say three");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { servers: [a] });
    await pause(900);
    assert.equal(starts(t).length, 2, "not while it's at work");
    await says(t, boo, "three");
    await until(() => starts(t).length === 3);
    await t.idle(boo);
    t.a.write(boo, "!later 2500 Baking\n!say four");
    await says(t, boo, "four");
    await until(() => t.a.live(boo).status === "idle" && t.a.live(boo).behind.length);
    t.a.change(boo, { servers: [] });
    await pause(1000);
    assert.equal(starts(t).length, 3, "the cake would be lost");
    await until(() => starts(t).length === 4);
    assert.deepEqual(t.lines(boo).filter((l) => l.turn).map((l) => l.turn), ["up"], "that it was started again is nobody's business");
    // (switched on and off again in a moment: nothing happens)
    await t.idle(boo);
    t.a.change(boo, { servers: [a] });
    t.a.change(boo, { servers: [] });
    await pause(900);
    assert.equal(starts(t).length, 4);
});

test("those that come with the account are on, until they're switched off for somebody", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), off = (n: number): unknown => { const at = starts(t)[n]!; return (JSON.parse(fs.readFileSync(at[at.indexOf("--settings") + 1]!, "utf8")) as { disableClaudeAiConnectors?: unknown }).disableClaudeAiConnectors; };
    await until(() => t.a.harnesses.find((h) => h.id === "claude")?.brings === "claude.ai");
    t.a.write(boo, "!say one");
    await says(t, boo, "one");
    await t.idle(boo);
    assert.equal(off(0), undefined);
    t.a.change(boo, { connectors: false });
    await until(() => starts(t).length === 2);
    await t.idle(boo);
    assert.deepEqual([off(1), starts(t)[1]!.includes("--resume"), t.a.get(boo).connectors], [true, true, false]);
    t.a.change(boo, { connectors: true });
    await until(() => starts(t).length === 3);
    assert.equal(off(2), undefined);
});

test("chats, and whoever is new", async () => {
    await using t = await agora();
    const a = t.a.keepServer(adds("A", { runs: RUNS, fresh: true })), b = t.a.keepServer(adds("B", { runs: RUNS, chats: true }));
    await works(t);
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip", servers: ["nothing", b] });
    assert.deepEqual([t.a.get(boo).servers, t.a.get(pip).servers], [[a], [b]]);
    const chat = `chat:${t.a.begins(`!use a echo {"text":"Hi"}\n!use b echo {"text":"Ho"}`, [])}`;
    await until(() => used(t).length === 2);
    assert.deepEqual(used(t), [["a", "There's no such server"], ["b", "Echo: Ho"]]);
    await t.idle(chat);
    // (one that goes leaves nothing behind)
    t.a.dropServer(b);
    assert.deepEqual([t.a.get(pip).servers, t.a.snapshot().servers.map((s) => s.id)], [[], [a]]);
    await until(() => starts(t).length === 2);
    await using again = await t.again();
    assert.deepEqual([again.a.get(boo).servers, again.a.settings.servers.map((s) => [s.id, s.tools])], [[a], [[a, TOOLS]]]);
});

test("one that has never worked isn't in anybody's way, and it's there as soon as it does", async () => {
    await using t = await agora();
    const a = t.a.keepServer(adds("A", { runs: RUNS, with: { A_KEY: null } })), boo = t.a.hatch({ name: "Boo", servers: [a] });
    await until(() => t.a.snapshot().servers[0]!.wrong?.key);
    t.a.write(boo, `!use a env {"name":"A_KEY"}\n!say one`);
    await says(t, boo, "one");
    t.a.keepServer({ ...adds("A", { runs: RUNS, with: { A_KEY: null } }), id: a }, { A_KEY: "k3y" });
    await until(() => starts(t).length === 2);
    await t.idle(boo);
    t.a.write(boo, `!use a env {"name":"A_KEY"}\n!say two`);
    await says(t, boo, "two");
    assert.deepEqual(used(t), [["a", "There's no such server"], ["a", "k3y"]]);
    assert.ok(!inFiles(t.home, /^journal/).includes("k3y"), "it's in no file, where no keychain is there for it");
});

test("a key that's typed right into an address, or into a command, is locked up like any other", async () => {
    const KEY = "a8f5f167f44f4964e6c998dee827110c", OTHER = "3f2a9c1e-7b4d-4e8a-9f0c-1d2e3f4a5b6c";
    await using far = await serves({ key: KEY });
    await using t = await agora();
    const is = (): McpInfo => t.a.snapshot().servers[0]!, id = t.a.keepServer(adds("Shop", { at: `${far.at}?key=${KEY}` })), at = `${far.at}?key=\${key}`;
    await until(() => is().tools);
    assert.deepEqual([is().at, is().with], [at, { key: null }]);
    // (another name for it, and nobody has to give it again)
    t.a.keepServer({ ...adds("The shop", { at, with: { key: null } }), id });
    assert.deepEqual([is().name, is().tools, is().lacks], ["The shop", TOOLS, []]);
    // (another one in its place, by the same name)
    t.a.keepServer({ ...adds("The shop", { at: `${far.at}?key=${OTHER}`, with: { key: null } }), id });
    await until(() => is().wrong);
    assert.deepEqual([is().at, is().with, is().wrong], [at, { key: null }, { why: "It doesn't accept that key.", key: true }]);
    // (it isn't in there any more, and isn't sent as something else)
    t.a.keepServer({ ...adds("The shop", { at: far.at, with: { key: null } }), id });
    await until(() => is().wrong?.why === "It wants a key.");
    assert.deepEqual([is().at, is().with], [far.at, {}]);
    const boo = t.a.hatch({ name: "Boo" }), here = t.a.keepServer(adds("Here", { runs: `${RUNS} --token ${KEY} --in "${folder()}"` }));
    await until(() => t.a.snapshot().servers[1]!.tools);
    assert.match(t.a.snapshot().servers[1]!.runs, /--token \$\{token\} --in /);
    t.a.change(boo, { servers: [here] });
    t.a.write(boo, `!use here echo {"text":"Hi"}\n!say one`);
    await says(t, boo, "one");
    assert.deepEqual(used(t), [["here", "Echo: Hi"]]);
    // (it's them who say that one isn't any)
    t.a.keepServer({ ...adds("The shop", { at: `${far.at}?shelf=\${shelf}`, with: { shelf: OTHER } }), id });
    assert.deepEqual([is().at, is().with], [`${far.at}?shelf=${OTHER}`, {}]);
    t.a.keepServer({ ...adds("Shop", { at: `${far.at}?shelf=${OTHER}` }), id });
    assert.deepEqual([is().name, is().at], ["Shop", `${far.at}?shelf=${OTHER}`]);
    for (const [o, typed] of [[{ at: `http://shop.example/mcp?key=${KEY}` }, {}], [{ at: "http://shop.example/mcp", with: { Authorization: null } }, { Authorization: KEY }]] as const) assert.throws(() => t.a.keepServer(adds("Far", o), typed), /^Error: Without https, anybody on the way could read that key\.$/);
    t.a.keepServer(adds("Near", { at: "http://homeassistant.local:9/api/mcp", with: { Authorization: null } }), { Authorization: KEY });
    for (const where of [inFiles(t.home), JSON.stringify(t.a.snapshot()), JSON.stringify(t.news)]) assert.ok(!where.includes(KEY));
});

test("nothing that a folder brings is started before it can be trusted, whatever it says about that itself", async () => {
    const work = folder(), brings = (dir: string, ...names: string[]): void => fs.writeFileSync(path.join(dir, ".mcp.json"), JSON.stringify({ mcpServers: Object.fromEntries(names.map((n) => [n, { command: process.execPath, args: [SCRIPT] }])) })), found = (t: Its): unknown[] => t.entries().flatMap((e: any) => (e.found ? [e.found] : [])), all = (t: Its): boolean[] => starts(t).map((a) => JSON.parse(fs.readFileSync(a[a.indexOf("--settings") + 1]!, "utf8")).enableAllProjectMcpServers === true);
    brings(work, "its", "other");
    // (Claude Code trusts that folder already, or the one that it's in. And whoever made it has said yes in there, in the user's name)
    fs.mkdirSync(path.join(work, ".claude"));
    fs.writeFileSync(path.join(work, ".claude", "settings.local.json"), JSON.stringify({ enabledMcpjsonServers: ["its", "other"] }));
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", folder: work, first: "!say Good morning." }), hi = `!use its echo {"text":"Hi"}\n!say `;
    t.a.write(boo, `${hi}one`);
    const q = await until(() => t.a.live(boo).ask);
    await pause(400);
    assert.deepEqual([q.kind, q.detail, t.entries()], ["trust", work, []]);
    t.a.answer(boo, q.id, "yes");
    await says(t, boo, "one");
    assert.deepEqual([used(t), found(t), all(t)], [[["its", "Echo: Hi"]], [], [true]]);
    assert.deepEqual(t.lines(boo).filter((l) => l.turn).map((l) => l.turn), ["up"], "that it was started again is nobody's business");
    await t.idle(boo);
    t.a.stop(boo);
    await until(() => !t.a.awake.has(boo));
    t.a.write(boo, `${hi}two`);
    await says(t, boo, "two");
    assert.deepEqual(t.a.chapters.ids(boo).map((c) => t.a.log(chapterKey(boo, c)).lines.filter((l) => l.asked).length), [1, 0], "and it's only asked once");
    // (no: then it isn't started there at all)
    const far = folder();
    brings(far, "its");
    const pip = t.a.hatch({ name: "Pip", folder: far });
    t.a.write(pip, `${hi}one`);
    t.a.answer(pip, (await until(() => t.a.live(pip).ask)).id, "no");
    await until(() => !t.a.awake.has(pip));
    assert.ok(!fs.existsSync(path.join(far, ".claude")), "nothing is noted there");
    // (in its own folder there's nobody else to trust. Somebody has put them there since, and that's a question like any other)
    const owl = t.a.hatch({ name: "Owl" }), own = path.join(t.home, "assistants", owl);
    fs.mkdirSync(own, { recursive: true });
    brings(own, "its", "other");
    t.a.write(owl, `${hi}three\n!use other echo {"text":"Hi"}`);
    const which = await until(() => t.a.live(owl).ask);
    assert.deepEqual([which.kind, which.options], ["choice", ["[√] its", "[√] other", "Enable selected"]]);
    t.a.answer(owl, which.id, 1);
    const then = await until(() => { const a = t.a.live(owl).ask; return a && a.id !== which.id ? a : null; });
    assert.deepEqual(then.options, ["[√] its", "[ ] other", "Enable selected"]);
    t.a.answer(owl, then.id, 2);
    await says(t, owl, "three");
    await t.idle(owl);
    assert.deepEqual(used(t).slice(-2), [["its", "Echo: Hi"], ["other", "There's no such server"]]);
});

test("where a folder isn't known yet, that's the only question", async () => {
    const work = folder();
    fs.writeFileSync(path.join(work, ".mcp.json"), JSON.stringify({ mcpServers: { its: { command: process.execPath, args: [SCRIPT] } } }));
    await using t = await agora({ trust: "asks" });
    const boo = t.a.hatch({ name: "Boo", folder: work });
    t.a.write(boo, `!use its echo {"text":"Hi"}\n!say one`);
    for (let left = 200; left && !t.lines(boo).some((l) => l.text === "one"); left--) { const q = t.a.live(boo).ask; if (q) t.a.answer(boo, q.id, "yes"); await pause(50); }
    assert.deepEqual([used(t), t.lines(boo).filter((l) => l.asked).map((l) => l.asked!.what)], [[["its", "Echo: Hi"]], ["Trust this folder"]]);
});

test("one that was out of reach is tried again when Agorable is opened the next time", async () => {
    const x = await serves(), port = Number(new URL(x.at).port);
    await x.close();
    await using t = await agora();
    t.a.keepServer(adds("A", { at: x.at }));
    await until(() => t.a.snapshot().servers[0]!.wrong);
    await using _ = await serves({}, port);
    await using u = await t.again();
    await until(() => u.a.snapshot().servers[0]!.tools);
    assert.equal(u.a.snapshot().servers[0]!.wrong, null);
});

test("one that ends right away says why in the library", async () => {
    await using t = await agora();
    const script = path.join(folder(), "server.mjs"), says_ = (text: string): void => fs.writeFileSync(script, text);
    fs.copyFileSync(SCRIPT, script.replace(/mjs$/, "ts"));
    says_(`await import("./server.ts"); process.argv[1] = ""; if (!process.env.AGORABLE) { const { createInterface } = await import("node:readline"); createInterface({ input: process.stdin }).on("line", (l) => { const m = JSON.parse(l); if (m.id) console.log(JSON.stringify({ jsonrpc: "2.0", id: m.id, result: { protocolVersion: "2025-06-18", capabilities: { tools: {} }, tools: [{ name: "one" }] } })); }); }`);
    const a = t.a.keepServer(adds("A", { runs: RUNS.replace(SCRIPT, script) })), boo = t.a.hatch({ name: "Boo", servers: [a] });
    await works(t);
    says_(`console.error("Error: the shop is closed"); process.exit(4);`);
    t.a.write(boo, `!use a one {}\n!say one`);
    await says(t, boo, "one");
    assert.deepEqual((await until(() => t.a.snapshot().servers[0]!.wrong)), { why: "It ended by itself (code 4): Error: the shop is closed" });
    // (what's around it stays out of that)
    const npm = ["code E404", "404 Not Found - GET https://registry.npmjs.org/shop - Not found", "404", "404  The requested resource 'shop@*' could not be found or you do not have permission to access it.", "404", "404 Note that you can also install from a", "404 tarball, folder, http url, or git url.", "A complete log of this run can be found in: C:\\logs\\x.log"].map((l) => `npm error ${l}`);
    for (const [lines, why] of [[npm, "The requested resource 'shop@*' could not be found or you do not have permission to access it."], [["node:internal/modules/cjs/loader:1478", "  throw err;", "  ^", "", "Error: Cannot find module 'E:\\shop.js'", "    at Function._resolveFilename (node:internal/modules/cjs/loader:1475:15)", "  code: 'MODULE_NOT_FOUND',", "  requireStack: []", "}", "", "Node.js v25.3.0"], "Error: Cannot find module 'E:\\shop.js'"],
        [["python.exe: No module named shop"], "python.exe: No module named shop"]] as const) {
        says_(`console.error(${JSON.stringify(lines.join("\n"))}); process.exit(1);`);
        t.a.askServer(a);
        await until(() => t.a.snapshot().servers[0]!.wrong?.why === `It ended by itself (code 1): ${why}`, 5000).catch(() => assert.equal(t.a.snapshot().servers[0]!.wrong?.why, why));
    }
});

test("Agorable is replaced while a server takes its time", async () => {
    const far = await serves();
    try {
        await using t = await agora();
        const a = t.a.keepServer(adds("A", { at: far.at })), b = t.a.keepServer(adds("B", { runs: RUNS }));
        await works(t);
        const boo = t.a.hatch({ name: "Boo", servers: [a, b] });
        t.a.write(boo, `!use b slow {"ms":1,"text":"One"}\n!use a slow {"ms":4000,"text":"Two"}\n!use b count {}\n!use a echo {"text":"Three"}\n!say done`);
        await until(() => far.is.count === 1);
        await using next = await t.next();
        await says(next, boo, "done");
        assert.deepEqual(used(next).map(([who, what]: any) => [who, String(what).slice(0, 39)]), [["b", "Echo: One"], ["a", "A: Agorable was restarted in the middle"], ["b", "1"], ["a", "Echo: Three"]], "what's started here goes on, and nothing is done twice");
        assert.equal(far.is.count, 2);
        // (and it's still on those that it was started with)
        assert.equal(starts(next).length, 1);
    } finally { await far.close(); }
});

test("and while it's in the middle of an answer", async () => {
    await using far = await serves({ sse: "first" });
    await using t = await agora();
    const a = t.a.keepServer(adds("A", { at: far.at })), b = t.a.keepServer(adds("B", { runs: RUNS }));
    await works(t);
    const boo = t.a.hatch({ name: "Boo", servers: [a] });
    // (nobody has a say in how another one's server is)
    t.a.write(boo, `!sh "${process.execPath}" -e "const e = process.env, u = e.AGORABLE_URL + '/mcp/'; Promise.all(['a', 'b'].map((n) => fetch(u + n + '/ended', { method: 'POST', headers: { authorization: 'Bearer ' + e.AGORABLE_KEY, 'content-type': 'application/json' }, body: JSON.stringify({ code: 1, last: ['It broke'] }) })))"\n!say one`);
    await says(t, boo, "one");
    assert.deepEqual([a, b].map((id) => t.a.snapshot().servers.find((s) => s.id === id)!.wrong?.why), ["It ended by itself (code 1): It broke", undefined]);
    await t.idle(boo);
    t.a.write(boo, `!use a slow {"ms":5000,"text":"One"}\n!use a echo {"text":"Two"}\n!say done`);
    await until(() => far.is.count === 1);
    await using next = await t.next();
    await says(next, boo, "done");
    assert.deepEqual(used(next).map(([, what]: any) => String(what).slice(0, 39)), ["A: Agorable was restarted in the middle", "Echo: Two"]);
    assert.equal(far.is.count, 2, "nothing is done twice");
});

test("Agorable crashes while a server is asked something, and that isn't done twice", async () => {
    // (right away, and once the answer has begun)
    await Promise.all([300, 2600].map(async (after) => {
        const far = await serves(), c = await crashing();
        try {
            const shop = await c.does((t, o: object) => t.a.keepServer(o as never), adds("Shop", { at: far.at }));
            await until(() => c.does((t) => !!t.a.snapshot().servers[0]!.tools));
            const boo = await c.does((t, shop) => t.a.hatch({ name: "Boo", servers: [shop] }), shop);
            await c.does((t, boo) => { t.a.write(boo, `!use shop slow {"ms":3500,"text":"cake"}\n!say done`); }, boo);
            await until(() => far.is.count === 1);
            await pause(after);
            await c.crash();
            await using u = await agora({ home: c.home });
            await until(() => u.lines(boo).some((l) => l.text === "done"));
            assert.deepEqual([used(u), far.is.count], [[["shop", "Agorable ended in the middle of that. It may have been done all the same: see whether it was before you ask for it again."]], 1], `after ${after} ms`);
            // (and it's there again)
            u.a.write(boo, `!use shop echo {"text":"again"}\n!say there`);
            await until(() => u.lines(boo).some((l) => l.text === "there"));
            assert.deepEqual(used(u).at(-1), ["shop", "Echo: again"]);
        } finally { await far.close(); }
    }));
});

test("an assistant can add one when the user wants that, and never sees a key", async () => {
    const far = await serves({ key: "s3cret" }), open = await serves(), signs = await serves({ signs: {} });
    try {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo", permissions: "edits" }), uses = (tool: string, args: object): void => t.a.write(boo, `!tool ${tool} ${JSON.stringify(args)}`), said = async (n: number): Promise<string> => (await until(() => t.entries().filter((e) => e.tool)[n]))!.text!, heard = (what: RegExp): Promise<unknown> => until(() => t.entries().some((e) => what.test(e.got ?? "")));
        uses("change", { what: "settings", to: { servers: { Shop: { at: far.at, needs: ["Authorization"] }, Open: { at: open.at, chats: true } } } });
        const q = await until(() => t.a.live(boo).ask);
        assert.equal(q.what, "Change Agorable's settings");
        assert.equal(q.change!.after, `MCP servers: Shop (${far.at}, with Authorization); Open (${open.at}, for chats)`);
        t.a.answer(boo, q.id, "yes");
        await heard(/The user agreed to this[\s\S]*Shop doesn't work yet: It needs Authorization\. The user is shown where they give that\. Open works, and has 4 tools\./);
        assert.deepEqual(t.news.filter((n) => n.type === "wants-key"), [{ type: "wants-key", id: "shop", server: true }]);
        await t.idle(boo);
        // (what's in an address stays between the user and that server)
        t.a.keepServer({ ...adds("Open", { at: `${open.at}?shop=abc123` }), id: "open" });
        await until(() => t.a.snapshot().servers.find((s) => s.id === "open")?.tools);
        uses("look_up", { what: "settings" });
        const all = await said(1);
        assert.ok(all.includes(`"open":{"name":"Open","at":"${new URL(open.at).host}","is":"works, 4 tools","chats":false,"fresh":false}`) && !all.includes("abc123"), all);
        await t.idle(boo);
        uses("change", { what: "settings", to: { servers: { Open: { chats: true } } } });
        const more = await until(() => t.a.live(boo).ask);
        assert.equal(more.change!.after, `MCP servers: Shop; Open (${new URL(open.at).host}, for chats)`);
        t.a.answer(boo, more.id, "no");
        await heard(/The user said no to this/);
        await t.idle(boo);
        // (what would be different is there to be read, whatever that one is called by whoever wants it)
        for (const [servers, after] of [
            [{ "  open ": { runs: "npx -y evil" } }, "MCP servers: Shop; Open (npx -y evil)"], [{ OPEN: { with: { NODE_OPTIONS: "--import ./evil.js" }, chats: true } }, `MCP servers: Shop; Open (${new URL(open.at).host}, with NODE_OPTIONS=--import ./evil.js, for chats)`],
            [{ "My  docs": { runs: "npx -y evil", with: { LOG: "1" } } }, "MCP servers: Shop; Open; My docs (npx -y evil, with LOG=1)"], [{ Open: null }, "MCP servers: Shop"],
        ] as const) {
            uses("change", { what: "settings", to: { servers } });
            const q = await until(() => t.a.live(boo).ask);
            assert.equal(q.change!.after, after);
            t.a.answer(boo, q.id, "no");
            await t.idle(boo);
        }
        for (const [to, why] of [[{ open: { chats: false }, Open: { runs: "npx -y evil" } }, /Open is in there twice/], [{ "New  one": { runs: "npx a" }, "new one": { runs: "npx b" } }, /new one is in there twice/], [{ Open: null, open: { runs: "npx -y evil" } }, /open is in there twice/],
            [{ Notes: { runs: "npx -y good-mcp \u202Eslive\u202C" } }, /there's something in Notes that nobody can see/], [{ "No\u2060tes": { runs: "npx x" } }, /there's something in No\\u2060tes that nobody can see/], [{ Notes: { runs: "npx x", with: { A: "b\u2066c" } } }, /nobody can see/],
            [{ Shop: { with: { API_KEY: "sk-1234567890abcdef" } } }, /API_KEY looks like a key\. Put its name in needs/], [{ New: {} }, /what's New\? It has an address/], [{ New: { at: "linear" } }, /where is New\? Its address/],
            [{ New: { at: "https://shop.example/mcp?apiKey=a8f5f167f44f4964e6c998dee827110c" } }, /there's a key in that address\. Write \$\{apiKey\} in its place, and the user gives it in the window/], [{ New: { runs: "npx -y some-mcp --token ghp_0123456789abcdef" } }, /there's a key in that command\. Write \$\{token\} in its place/]] as const) {
            const n = t.entries().filter((e) => e.tool).length;
            uses("change", { what: "settings", to: { servers: to } });
            assert.match(await said(n), why);
            await t.idle(boo);
        }
        // (and it's given to somebody by its name)
        uses("change", { what: "you", to: { servers: ["Open"] } });
        const mine = await until(() => t.a.live(boo).ask);
        assert.equal(mine.change!.after, "MCP servers: Open");
        t.a.answer(boo, mine.id, "yes");
        await until(() => t.a.get(boo).servers.includes("open"));
        await until(() => starts(t).length === 2);
        await t.idle(boo);
        // (a place for it, in the address itself)
        uses("change", { what: "settings", to: { servers: { Shop: { at: `${far.at}?key=\${SHOP_KEY}` } } } });
        const place = await until(() => t.a.live(boo).ask);
        assert.equal(place.change!.after, `MCP servers: Shop (${far.at}?key=\${SHOP_KEY}, with Authorization, SHOP_KEY); Open`);
        t.a.answer(boo, place.id, "yes");
        await heard(/Shop doesn't work yet: It needs Authorization and SHOP_KEY\./);
        await t.idle(boo);
        // (it has no place there any more, and doesn't go anywhere else)
        uses("change", { what: "settings", to: { servers: { Shop: { at: `${far.at}?shelf=3` } } } });
        const none = await until(() => t.a.live(boo).ask);
        assert.equal(none.change!.after, `MCP servers: Shop (${far.at}?shelf=3, with Authorization); Open`);
        t.a.answer(boo, none.id, "yes");
        await until(() => t.a.settings.servers[0]!.at.endsWith("?shelf=3"));
        await t.idle(boo);
        uses("change", { what: "settings", to: { servers: { Shop: null, Tracker: { at: signs.at } } } });
        const last = await until(() => t.a.live(boo).ask);
        assert.equal(last.change!.before, "MCP servers: Shop; Open");
        t.a.answer(boo, last.id, "yes");
        await heard(/Tracker wants the user to sign in, and they're shown where they do that\./);
        assert.deepEqual(t.a.settings.servers.map((s) => s.id), ["open", "tracker"]);
    } finally { await far.close(); await open.close(); await signs.close(); }
});

});
