// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The user's library of servers with tools: what it takes to add one, to sign in there, and who has which of them then.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { givenIn, idOf, Servers, thereIn } from "../src/core/servers.ts";
import { pace } from "../src/core/session.ts";
import { forNow } from "../src/core/sources.ts";
import type { McpInfo, McpServer } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";
import { adds, RUNS, SERVER as SCRIPT, used } from "./others.ts";
import { serves } from "./pretend-mcp.ts";

pace.soon = 400;
const TOOLS = ["echo", "slow", "env", "count"], pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The library by itself. browser: what becomes of the page that the user is shown, and it's read and done with if that isn't said. */
function library(browser: (url: string) => unknown = (url) => fetch(url).then((r) => r.text())) {
    let all: McpServer[] = [];
    const keys = forNow(), pages: string[] = [], s: Servers = new Servers({ all: () => all, keys, scratch: folder(), news: () => {}, opens: (url) => { pages.push(url); void browser(url); }, learns: (id, is) => { all = all.map((x) => (x.id === id ? { ...x, ...is } : x)); } });
    const is = (id: string): McpInfo => s.list().find((x) => x.id === id)!;
    return {
        s, keys, pages, is, all: () => all,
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
async function asks(s: Servers, id: string, method: string, params: object = {}, headers: Record<string, string> = {}): Promise<{ status: number; type: string; headers: Record<string, string>; all: any[] }> {
    const { createServer } = await import("node:http"), server = createServer(async (req, res) => { const all: Buffer[] = []; for await (const d of req as AsyncIterable<Buffer>) all.push(d); await s.pass(id, Buffer.concat(all), req.headers, res); });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    try {
        const r = await fetch(`http://127.0.0.1:${(server.address() as { port: number }).port}/`, { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", ...(method.startsWith("notifications/") ? {} : { id: 7 }), method, params }), headers: { "content-type": "application/json", accept: "application/json, text/event-stream", authorization: "Bearer agorable", ...headers } });
        const text = await r.text(), type = r.headers.get("content-type") ?? "";
        return { status: r.status, type, headers: Object.fromEntries(r.headers), all: /event-stream/.test(type) ? text.split(/\r?\n/).filter((l) => l.startsWith("data:")).map((l) => JSON.parse(l.slice(5))) : text ? [JSON.parse(text)] : [] };
    } finally { server.closeAllConnections(); server.close(); }
}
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
        l.has("nothing", { at: `${all[0]!.root}/other` });
        assert.deepEqual([(await l.tries("nothing")).tools, l.is("nothing").wrong], [null, { why: "There's no MCP server at that address." }]);
        l.has("before", { at: `${all[0]!.root}/other/sse` });
        assert.match((await l.tries("before")).wrong!.why, /^It only speaks the way from before 2025/);
        // (a list of a hundred tools is long, with all that's said about them)
        all[0]!.is.more = 150;
        assert.equal((await l.tries("s0")).tools!.length, 154);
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
    fs.writeFileSync(path.join(dir, ".mcp.json"), "{ oh");
    assert.deepEqual([thereIn(dir), givenIn(dir, {})], [[], []]);
});

test("what a new one is called by programs", () => {
    assert.deepEqual(["Linear", "My Notes!", "Agorable", "Agorable notes", "Café", "日本語"].map((n) => idOf(n, [{ id: "linear" }])), ["linear-2", "my-notes", "server", "notes", "cafe", "server"]);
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
    const all = fs.readdirSync(t.home, { recursive: true, withFileTypes: true }).filter((f) => f.isFile() && !f.name.startsWith("journal")).map((f) => fs.readFileSync(path.join(f.parentPath, f.name), "latin1")).join("\n");
    assert.ok(!all.includes("k3y"), "it's in no file, where no keychain is there for it");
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
        // (a key in an address, or in the words of a command, stays between the user and that server)
        t.a.keepServer({ ...adds("Open", { at: `${open.at}?key=abc123` }), id: "open" });
        await until(() => t.a.snapshot().servers.find((s) => s.id === "open")?.tools);
        uses("look_up", { what: "settings" });
        const all = await said(1);
        assert.ok(all.includes(`"open":{"name":"Open","at":"${new URL(open.at).host}","is":"works, 4 tools","chats":false,"fresh":false}`) && !all.includes("abc123"), all);
        await t.idle(boo);
        for (const [to, why] of [[{ Shop: { with: { API_KEY: "sk-1234567890abcdef" } } }, /API_KEY looks like a key\. Put its name in needs/], [{ New: {} }, /what's New\? It has an address/], [{ New: { at: "linear" } }, /where is New\? Its address/]] as const) {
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
        uses("change", { what: "settings", to: { servers: { Shop: null, Tracker: { at: signs.at } } } });
        const last = await until(() => t.a.live(boo).ask);
        assert.equal(last.change!.before, "MCP servers: Shop; Open");
        t.a.answer(boo, last.id, "yes");
        await heard(/Tracker wants the user to sign in, and they're shown where they do that\./);
        assert.deepEqual(t.a.settings.servers.map((s) => s.id), ["open", "tracker"]);
    } finally { await far.close(); await open.close(); await signs.close(); }
});

});
