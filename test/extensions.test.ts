// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's added to Agorable: loaded as it's saved, on when the user says so, and doing no more than what they agreed to.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { reason } from "../src/core/running.ts";
import { chatting } from "../src/core/words.ts";
import { chatKey, inOrder, SPOTS } from "../src/shared/types.ts";
import { agora, extension, fromGuide, remove, until } from "./help.ts";

type T = Awaited<ReturnType<typeof agora>>;
const is = (t: T, id: string) => t.a.extensions.list().find((x) => x.id === id);
const ready = (t: T, id: string) => until(() => { const x = is(t, id); return x?.runs && x; });
const running = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };
/** A program that says what it gets, and does what it's told. */
const ECHO = `const a = require(process.env.AGORABLE_LIB), fs = require("node:fs"), path = require("node:path"), cp = require("node:child_process");
const note = (x) => fs.appendFileSync(path.join(a.data, "heard.txt"), JSON.stringify(x) + "\\n");
a.answers({ echo: (x) => x, slow: async (ms) => { await new Promise((r) => setTimeout(r, ms)); return "late"; }, fail: () => { throw new Error("no luck"); }, do: ({ what, args }) => a[what](...args), pid: () => process.pid,
    child: () => cp.spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore", env: { ...process.env, ELECTRON_RUN_AS_NODE: "1" } }).pid, crash: () => { process.exit(3); }, stubborn: () => { a.on("stop", () => new Promise(() => {})); } });
a.on("message", (m) => note({ message: m.text }));
a.on("said", (m) => note({ said: m.text, who: m.who, from: m.from, name: m.name }));
a.on("assistant", (x) => note({ assistant: x.name, status: x.status }));
a.on("stop", () => note({ stop: true }));`;
const heard = (t: T, id: string): any[] => { try { return fs.readFileSync(path.join(t.home, "extension-data", id, "heard.txt"), "utf8").trim().split("\n").map((l) => JSON.parse(l)); } catch { return []; } };

suite("Extensions", { concurrency: 4 }, () => {
    test("what went wrong is the error, not what's around it", () => {
        assert.equal(reason(["C:\\x\\p.js:3", "    throw new Error('no');", "    ^", "", "Error: no such column", "    at f (C:\\x\\p.js:3:7)", "    at Module._compile (node:internal/modules/cjs/loader:1:2)", "    at node:internal/main:33:47", "", "Node.js v24.24.0"]), "Error: no such column\n    at f (C:\\x\\p.js:3:7)");
        assert.equal(reason(["Traceback (most recent call last):", '  File "p.py", line 2', "KeyError: 'minutes'"]), "KeyError: 'minutes'");
        assert.equal(reason(["port 80 is taken"]), "port 80 is taken");
        assert.equal(reason([]), "");
        assert.equal(reason(["2027-01-01T01:22:51.055981Z  WARN it's late", "2027-01-01T01:22:52.1Z ERROR port 80 is taken"]), "port 80 is taken", "a log also says when that was, and what isn't that bad");
    });

    test("the example of the guide works: a list, a number on its tab, and a tool for assistants", async () => {
        await using t = await agora();
        fromGuide(t.home, "errands");
        const x = await until(() => is(t, "errands"));
        assert.deepEqual([x.name, x.on, x.wrong, x.wants], ["Errands", false, null, ["tool:add", "tool:show", "finds", "program"]]);
        await assert.rejects(t.a.extensionAsk("errands", "list", null), /isn't running/);
        t.turnOn("errands");
        await ready(t, "errands");
        assert.deepEqual(await t.a.extensionAsk("errands", "add", { what: "Eggs" }), ["Eggs"]);
        await until(() => is(t, "errands")!.count === 1);
        const boo = t.a.hatch({ name: "Boo" });
        await t.a.write(boo, '!tool errands_add {"what":"Milk"}');
        await until(() => t.entries("Boo").some((e) => e.tool === "errands_add" && e.text === "It's on the list."));
        assert.deepEqual(await t.a.extensionAsk("errands", "list", null), ["Eggs", "Milk (Boo)"]);
        assert.deepEqual((await t.a.finds("milk")).map((f) => [f.title, f.all.map((r) => r.text)]), [["On the shopping list", ["Milk (Boo)"]]]);
        assert.ok(t.news.some((n) => n.type === "extension-says" && n.what === "changed" && (n.data as string[]).length === 2));
        // and what there's to see is in the conversation of whoever asked for it
        await t.a.write(boo, "!tool errands_show {}");
        await until(() => t.lines(boo).some((l) => l.shown));
        const { from, text, shown } = t.lines(boo).find((l) => l.shown)!;
        assert.deepEqual([from, text, shown], [boo, "What there is to buy", { ext: "errands", name: "Errands", file: "list.html", data: ["Eggs", "Milk (Boo)"] }]);
        await until(() => t.entries("Boo").some((e) => e.tool === "errands_show" && /^Eggs, Milk \(Boo\) \(The user sees it/.test(e.text ?? "")));
    });

    test("a tool can draw its answer: only with a page of its own, and where there's somebody to see it", async () => {
        await using t = await agora();
        extension(t.home, "charts", { "extension.json": { name: "Charts", program: ["node", "program.js"], tools: [{ name: "draw", description: "Draws." }] }, "chart.html": "<h1>Chart</h1>",
            "program.js": 'const a = require(process.env.AGORABLE_LIB); a.tools({ draw: (x) => ({ text: "All of it", title: "  Spending\\n in May ", ...x, ...(x.long ? { data: "x".repeat(x.long) } : {}) }) });' });
        await until(() => is(t, "charts"));
        t.turnOn("charts");
        await ready(t, "charts");
        const draw = (args: object, id = "boo") => t.a.extensions.tool("charts_draw", args as Record<string, unknown>, { id, name: "Boo" })!, boo = t.a.hatch({ name: "Boo" }), drawn = (where: string) => t.lines(where).filter((l) => l.shown).length;
        assert.match(await draw({ show: "chart.html", data: { a: [1, 2] } }), /^All of it \(The user sees it/);
        assert.deepEqual(t.lines(boo).find((l) => l.shown), { ...t.lines(boo).find((l) => l.shown)!, text: "Spending in May", from: boo });
        for (const [args, why] of [[{ show: "other.html" }, /no file "other.html"/], [{ show: "../../agorable.json" }, /no file/], [{ show: path.join(t.home, "agorable.json") }, /no file/], [{ show: "chart.html", long: 200_001 }, /longer than 200000/]] as const) await assert.rejects(draw(args), why);
        assert.equal(await draw({ data: 1 }).then((r) => JSON.parse(r).data), 1, "without a page, it's only an answer");
        assert.match(await draw({ show: "chart.html", data: 7 }, "nobody"), /^All of it \(There's no conversation here/);
        assert.equal(drawn(boo), 1);
        // a chat has it too, between what it writes
        const chat = chatKey(t.a.begins("!text Here it is.\n!tool charts_draw {\"show\":\"chart.html\",\"data\":[3]}\n!text That was May.", [], {}));
        await until(() => t.lines(chat).some((l) => l.text === "That was May."));
        assert.deepEqual(inOrder(t.lines(chat)).filter((l) => l.from === "it").map((l) => [l.text, !!l.shown]), [["Here it is.", false], ["Spending in May", true], ["That was May.", false]]);
        assert.deepEqual((await t.a.search("spending")).map((x) => x.where).sort(), [boo, chat].sort(), "and it's found by what it is");
    });

    test("rows of its own in the list, and what's clicked there", async () => {
        await using t = await agora();
        const files = { "extension.json": { name: "Services", rows: "Services", program: ["node", "program.js"] }, "program.js": `const a = require(process.env.AGORABLE_LIB); let n = 1;
            const all = () => a.rows([{ id: "api", text: "  The\\n API ", note: "Slow", icon: "warn", count: n, busy: true }, { id: "site", text: "The site", go: "room:garden" }]);
            a.on("row", (id) => { if (id === "api") { n++; all(); } }); a.answers({ do: (x) => a.rows(x), log: () => 1 }); all();` };
        extension(t.home, "services", files);
        await until(() => is(t, "services"));
        assert.deepEqual([is(t, "services")!.rows, is(t, "services")!.wants], [{ title: "Services", all: [] }, ["program"]]);
        t.turnOn("services");
        const rows = () => is(t, "services")!.rows!.all;
        await until(() => rows().length === 2);
        assert.deepEqual(rows(), [{ id: "api", text: "The API", note: "Slow", icon: "warn", count: 1, busy: true, go: null }, { id: "site", text: "The site", note: "", icon: "", count: 0, busy: false, go: "room:garden" }]);
        t.a.extensionRow("services", "api");
        await until(() => rows()[0]!.count === 2);
        assert.ok(t.news.some((n) => n.type === "extension-says" && n.what === "row" && n.data === "api"), "its page hears it too");
        t.a.extensionRow("services", "nothing");
        // what can't be shown is said in its log, and what was there stays
        for (const wrong of [[{ id: "x" }], [{ id: "x", text: "1" }, { id: "x", text: "2" }], Array.from({ length: 41 }, (_, i) => ({ id: String(i), text: "x" })), "x"]) await t.a.extensionAsk("services", "do", wrong);
        await until(() => /two rows[^]*41 rows[^]*a list/.test(t.a.extensions.logged("services")) && /"id" and a "text"/.test(t.a.extensions.logged("services")));
        assert.equal(rows().length, 2);
        // the user has it where they like
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, '!tool change {"what":"settings","to":{"order":"services, chats"}}');
        await until(() => t.a.settings.order[0] === "x:services");
        assert.deepEqual(t.a.settings.order, ["x:services", "rooms", "assistants", "chats"]);
        t.a.write(boo, '!tool change {"what":"settings","to":{"order":"kitchen"}}');
        await until(() => t.entries("Boo").some((e) => e.failed && /no part called “kitchen”. It has: Rooms, Assistants, Chats, Services/.test(e.text ?? "")));
        t.a.turnExtension("services", false);
        assert.deepEqual(rows(), []);
        // and it needs somebody to say which ones there are
        extension(t.home, "services", { "extension.json": { name: "Services", rows: "Services", style: "s.css" }, "s.css": "" });
        await until(() => /it has none/.test(is(t, "services")?.wrong ?? ""));
        extension(t.home, "other", { "extension.json": { name: "Other", program: ["node", "program.js"] }, "program.js": files["program.js"] });
        await until(() => is(t, "other"));
        t.turnOn("other");
        await until(() => /takes "rows" in extension.json/.test(t.a.extensions.logged("other")));
    });

    test("what it finds for what's typed in the search box, and what's clicked there", async () => {
        await using t = await agora();
        extension(t.home, "recipes", { "extension.json": { name: "Recipes", finds: "  Recipes ", program: ["node", "program.js"] }, "program.js": `const a = require(process.env.AGORABLE_LIB), fs = require("node:fs"), path = require("node:path");
            a.on("row", (id) => fs.appendFileSync(path.join(a.data, "heard.txt"), JSON.stringify({ row: id }) + "\\n"));
            a.finds(async (words) => { if (words === "wrong") throw new Error("no such drawer"); if (words === "odd") return [{ id: "x" }]; if (words === "many") return Array.from({ length: 60 }, (_, i) => ({ id: String(i), text: "Soup " + i }));
                return ["Leek soup", "Onion soup"].filter((x) => x.toLowerCase().includes(words)).map((x) => ({ id: x, text: x, note: "20 minutes", icon: "book" })); });` });
        const x = await until(() => is(t, "recipes"));
        assert.deepEqual([x.finds, x.wants], ["Recipes", ["finds", "program"]]);
        assert.deepEqual(await t.a.finds("leek"), [], "nothing as long as it's off");
        t.turnOn("recipes");
        await ready(t, "recipes");
        const row = { note: "20 minutes", icon: "book", count: 0, busy: false, go: null };
        assert.deepEqual(await t.a.finds(" leek "), [{ id: "recipes", title: "Recipes", all: [{ id: "Leek soup", text: "Leek soup", ...row }] }]);
        assert.equal((await t.a.finds("many"))[0]!.all.length, 8);
        for (const none of ["", "  ", "bread", "wrong", "odd"]) assert.deepEqual(await t.a.finds(none), [], none);
        await until(() => /What it finds: no such drawer[^]*What it finds: Each row has an "id" and a "text"/.test(t.a.extensions.logged("recipes")));
        t.a.extensionRow("recipes", "Leek soup");
        t.a.extensionRow("recipes", "Something else");
        await until(() => heard(t, "recipes").some((h) => h.row === "Leek soup"));
        assert.equal(heard(t, "recipes").length, 1);
        assert.ok(t.news.some((n) => n.type === "extension-says" && n.what === "row" && n.data === "Leek soup"));
        // there has to be somebody to look
        extension(t.home, "recipes", { "extension.json": { name: "Recipes", finds: "Recipes", page: "page.html" }, "page.html": "" });
        await until(() => /what it "finds" is said by its "program"/.test(is(t, "recipes")?.wrong ?? ""));
    });

    test("all the places it can be in, and a room the way it shows it", async () => {
        await using t = await agora();
        const spots = Object.fromEntries(SPOTS.map((s) => [s, `${s}.html`])), garden = t.a.open({ name: "Garden" }), boo = t.a.hatch({ name: "Boo" }), view = () => t.a.allRooms()[0]!.view;
        extension(t.home, "board", { "extension.json": { name: "Board", ...spots }, ...Object.fromEntries(Object.values(spots).map((f) => [f, "<p>Hello</p>"])) });
        const x = await until(() => is(t, "board"));
        assert.equal(x.wrong, null);
        assert.deepEqual(Object.fromEntries(SPOTS.map((s) => [s, x[s]])), spots);
        assert.deepEqual(x.wants, [], "being somewhere isn't seeing anything");
        t.a.write(boo, '!tool change {"what":"Garden","to":{"view":"x:board"}}');
        await until(() => t.entries("Boo").some((e) => e.failed && /view: it's one of these: chat, place\./.test(e.text ?? "")));
        t.turnOn("board");
        t.a.write(boo, '!tool change {"what":"Garden","to":{"view":"x:board"}}');
        await until(() => view() === "x:board");
        t.a.write(boo, '!tool look_up {"what":"Garden"}');
        await until(() => t.entries("Boo").some((e) => e.tool === "look_up" && /- view \(.*place \(A place\), x:board \(Board\)\): "x:board"/.test(e.text ?? "")));
        t.a.changeRoom(garden, { view: "place" });
        assert.equal(view(), "place");
        // and one that adds nothing says what it could
        extension(t.home, "board", { "extension.json": { name: "Board" } });
        await until(() => /it adds nothing\. It has one of these: page, view, glance, panel, line, card, attach, clock, style, program, mascots, places, runsOn\./.test(is(t, "board")?.wrong ?? ""));
        extension(t.home, "board", { "extension.json": { name: "Board", line: "nowhere.html" } });
        await until(() => /"line" is "nowhere.html", and there's no such file/.test(is(t, "board")?.wrong ?? ""));
    });

    test("what it says next to the clock, from its program or from its page", async () => {
        await using t = await agora();
        extension(t.home, "days", { "extension.json": { name: "Days", clock: "days.html", program: ["node", "program.js"] }, "days.html": "<p>", "program.js": `const a = require(process.env.AGORABLE_LIB); a.clock({ text: 12, level: 0.4, tone: "warn", tip: "Twelve days\\nto go" }); a.on("said", () => {}); a.answers({ long: () => a.clock({ text: "too long" }) });` });
        extension(t.home, "other", { "extension.json": { name: "Other", page: "days.html" }, "days.html": "<p>" });
        await until(() => is(t, "days") && is(t, "other"));
        assert.equal(is(t, "days")!.shows, null);
        for (const id of ["days", "other"]) t.turnOn(id);
        await until(() => is(t, "days")!.shows);
        assert.deepEqual(is(t, "days")!.shows, { text: "12", level: 0.4, tone: "warn", tip: "Twelve days to go", image: "" });
        await t.a.extensionDoes("days", "clock", { level: 7 });
        assert.deepEqual(is(t, "days")!.shows, { text: "", level: 1, tone: "", tip: "", image: "" });
        const news = t.news.length;
        await t.a.extensionDoes("days", "clock", { level: 1 });
        assert.equal(t.news.length, news, "nobody is told twice");
        for (const [what, why] of [[{ text: "1234" }, /3 characters/], [{ level: "much" }, /from 0 to 1/], [{ tone: "red" }, /"good", "warn" or "bad"/], [{ image: "https://example.com/a.png" }, /data: address/]] as const) await assert.rejects(t.a.extensionDoes("days", "clock", what), why);
        await assert.rejects(t.a.extensionDoes("other", "clock", { text: "1" }), /"clock" in extension\.json/);
        await t.a.extensionAsk("days", "long", null);
        await until(() => /3 characters/.test(t.a.extensions.logged("days")));
        t.a.turnExtension("days", false);
        assert.equal(is(t, "days")!.shows, null);
    });

    test("its page has a window of its own when the user asks for that, and keeps it", async () => {
        const t = await agora();
        const boo = t.a.hatch({ name: "Boo" });
        extension(t.home, "maps", { "extension.json": { name: "Maps", page: "page.html" }, "page.html": "<p>" });
        extension(t.home, "looks", { "extension.json": { name: "Looks", style: "style.css" }, "style.css": "" });
        await until(() => t.a.extensions.has("maps") && t.a.extensions.has("looks"));
        t.turnOn("maps");
        assert.equal(is(t, "maps")!.apart, false);
        t.a.write(boo, '!tool look_up {"what":"maps"}');
        assert.match((await until(() => t.entries("Boo").find((e) => e.tool === "look_up"))).text!, /- window \(.*\): false/);
        // (nobody has to say yes to that: closing the window undoes it)
        t.a.write(boo, '!tool change {"what":"maps","to":{"window":true}}');
        await until(() => is(t, "maps")!.apart);
        assert.match((await until(() => t.entries("Boo").find((e) => e.tool === "change"))).text!, /in a window of its own, and back among the tabs when the user closes that\./);
        assert.throws(() => t.a.apartExtension("looks", true), /Looks has no page/);
        await using after = await t.again();
        assert.equal(is(after, "maps")!.apart, true);
        after.a.apartExtension("maps", false);
        assert.equal(is(after, "maps")!.apart, false);
    });

    test("its page is beside what's said in a room as well, once somebody has put it there", async () => {
        const t = await agora(), garden = t.a.open({ name: "Garden" }), pier = t.a.open({ name: "The pier" }), boo = t.a.hatch({ name: "Boo" }), view = (id = garden) => t.a.allRooms().find((r) => r.id === id)!.view, last = (tool: string) => t.entries("Boo").findLast((e) => e.tool === tool)?.text ?? "";
        extension(t.home, "maps", { "extension.json": { name: "Maps", page: "page.html" }, "page.html": "<p>" });
        extension(t.home, "board", { "extension.json": { name: "Board", page: "page.html", view: "view.html" }, "page.html": "<p>", "view.html": "<p>" });
        extension(t.home, "looks", { "extension.json": { name: "Looks", style: "style.css" }, "style.css": "" });
        await until(() => ["maps", "board", "looks"].every((x) => t.a.extensions.has(x)));
        for (const x of ["maps", "board", "looks"]) t.turnOn(x);
        t.a.pageInRoom("maps", garden, true);
        assert.deepEqual([is(t, "maps")!.rooms, view(), view(pier)], [[garden], "x:maps", "chat"]);
        t.a.changeRoom(garden, { view: "chat" });
        assert.deepEqual(is(t, "maps")!.rooms, [garden], "it's still one of the ways to see it");
        t.a.changeRoom(garden, { view: "x:maps" });
        t.a.pageInRoom("maps", garden, false);
        assert.deepEqual([is(t, "maps")!.rooms, view()], [[], "chat"]);
        assert.throws(() => t.a.pageInRoom("looks", garden, true), /Looks has no page/);
        assert.equal(view(), "chat");
        // one with a way of its own to show rooms is in all of them, and its page isn't needed there
        t.a.pageInRoom("board", garden, true);
        assert.deepEqual([is(t, "board")!.rooms, view()], [[], "x:board"]);
        // by asking, from either side, and without a question: it only changes what's seen
        t.a.write(boo, '!tool change {"what":"maps","to":{"rooms":["Garden","pier"]}}');
        await until(() => /There's no room called "pier"/.test(last("change")));
        t.a.write(boo, '!tool change {"what":"maps","to":{"rooms":["Garden","The pier"]}}');
        await until(() => /The page of Maps is in Garden and The pier, beside what's said there\./.test(last("change")));
        assert.deepEqual([is(t, "maps")!.rooms, view(), view(pier)], [[garden, pier], "x:maps", "x:maps"]);
        t.a.write(boo, '!tool look_up {"what":"maps"}');
        await until(() => last("look_up").includes(`beside what's said there: a list of ids): ${JSON.stringify([garden, pier])}`));
        t.a.write(boo, '!tool change {"what":"maps","to":{"rooms":["The pier"],"window":true}}');
        await until(() => /in a window of its own, and back among the tabs when the user closes that and not in Garden any more\./.test(last("change")));
        assert.deepEqual([is(t, "maps")!.apart, is(t, "maps")!.rooms, view()], [true, [pier], "chat"]);
        t.a.write(boo, '!tool change {"what":"Garden","to":{"view":"Maps"}}');
        await until(() => view() === "x:maps");
        assert.deepEqual(is(t, "maps")!.rooms, [pier, garden]);
        t.a.write(boo, '!tool change {"what":"board","to":{"rooms":["Garden"]}}');
        await until(() => /in all of them\. For one that's shown that way: change that room, with \{"view": "x:board"\}/.test(last("change")));
        assert.ok(!t.lines(boo).some((l) => l.asked && l.asked.answer !== "unasked"), "nobody had to say yes");
        // it's kept; and a room that's gone takes that with it: the next one with that name is another one
        await t.idle("boo");
        await using after = await t.again();
        assert.deepEqual([is(after, "maps")!.rooms, after.a.allRooms().find((r) => r.id === garden)!.view], [[pier, garden], "x:maps"]);
        await after.a.closeRoom(garden);
        assert.deepEqual(is(after, "maps")!.rooms, [pier]);
        // without its page, it isn't anywhere
        extension(t.home, "maps", { "extension.json": { name: "Maps", glance: "page.html" } });
        await until(() => is(after, "maps")?.glance);
        assert.deepEqual(is(after, "maps")!.rooms, []);
    });

    test("what one of its places keeps, the others are told", async () => {
        await using t = await agora();
        extension(t.home, "echo", { "program.js": `${ECHO}\na.answers({ keep: ([key, value]) => a.store.set(key, value) }); a.on("stored", note);`, "page.html": "<p>", "extension.json": { name: "Echo", page: "page.html", program: ["node", "program.js"] } });
        await until(() => is(t, "echo"));
        t.turnOn("echo");
        await ready(t, "echo");
        await t.a.extensionDoes("echo", "store.set", { key: "port", value: { is: "Brest" }, by: "one", hand: true });
        await t.a.extensionDoes("echo", "store.set", { key: "port", value: { is: "Brest" }, by: "two", hand: true });
        await t.a.extensionAsk("echo", "keep", ["port", { is: "Nantes" }]);
        await t.a.extensionDoes("echo", "store.set", { key: "port", by: "two" });
        assert.equal(await t.a.extensionDoes("echo", "store.get", { key: "port" }), null);
        assert.deepEqual(t.news.flatMap((n) => (n.type === "extension-says" ? [[n.what, n.data]] : [])), [
            ["stored", { key: "port", value: { is: "Brest" }, by: "one", hand: true }], ["stored", { key: "port", value: { is: "Nantes" }, by: null, hand: false }], ["stored", { key: "port", value: null, by: "two", hand: false }],
        ], "nobody is told what was so already");
        await until(() => heard(t, "echo").length === 2);
        assert.deepEqual(heard(t, "echo"), [{ key: "port", value: { is: "Brest" } }, { key: "port", value: null }], "and the program isn't told what it kept itself");
    });

    test("it does what it's allowed to, and nothing else", async () => {
        await using t = await agora();
        extension(t.home, "echo", { "program.js": ECHO, "extension.json": { name: "Echo", program: ["node", "program.js"], needs: ["post", "read"] } });
        const garden = t.a.open({ name: "Garden" });
        await until(() => is(t, "echo"));
        await assert.rejects(t.a.extensionDoes("echo", "post", { room: "garden", text: "Too early" }), /isn't on/);
        t.turnOn("echo");
        await ready(t, "echo");
        const does = (what: string, ...args: unknown[]): Promise<any> => t.a.extensionAsk("echo", "do", { what, args });
        await does("post", "garden", "All green", { as: "Somebody else" });
        assert.deepEqual(t.lines(`room:${garden}`).map((l) => [l.from, l.name, l.text]), [["program:echo", "Echo", "All green"]]);
        assert.equal((await does("read", "garden"))[0].text, "All green");
        t.a.speak(garden, "Good", null, []);
        await until(() => heard(t, "echo").some((h) => h.message === "Good"));
        assert.ok(!heard(t, "echo").some((h) => h.message === "All green"), "it isn't told what it said itself");
        for (const [what, ...args] of [["people"], ["send", "boo", "Hello"], ["wake", "boo"], ["room", "Attic"], ["notify", "Hello"], ["task", "Do it"]]) await assert.rejects(does(what!, ...args), /That takes "\w+" in "needs"/, what);
        await assert.rejects(t.a.extensionDoes("echo", "stopEverything"), /nothing called/);
        await assert.rejects(async () => t.a.extensionDoes("echo", "task", { text: "Do it", options: ["--x"] }), /Only its program/);
        await t.a.extensionDoes("echo", "store.set", { key: "a", value: { b: 1 } });
        assert.deepEqual(await t.a.extensionDoes("echo", "store.get", { key: "a" }), { b: 1 });
    });

    test("what's said in private is only for one that asked for it", async () => {
        await using t = await agora();
        for (const [id, needs] of [["echo", ["talks"]], ["deaf", ["read", "people"]]] as const) extension(t.home, id, { "program.js": ECHO, "extension.json": { name: id === "echo" ? "Echo" : "Deaf", program: ["node", "program.js"], needs } });
        await until(() => is(t, "echo") && is(t, "deaf"));
        for (const id of ["echo", "deaf"]) { t.turnOn(id); await ready(t, id); }
        const boo = t.a.hatch({ name: "Boo" });
        t.a.write(boo, "!say Fine, thanks.");
        await until(() => heard(t, "echo").some((h) => h.said === "Fine, thanks."));
        t.a.post(boo, { from: "program:post", name: "Post", text: "A parcel" });
        await until(() => heard(t, "echo").some((h) => h.said === "A parcel"));
        const all = [["boo", "you", "You"], ["boo", "boo", "Boo"], ["boo", "letter", "Post"]];
        assert.deepEqual(heard(t, "echo").filter((h) => h.said).map((h) => [h.who, h.from, h.name]), all, "and none of the notes in between");
        const read = await t.a.extensionAsk("echo", "do", { what: "talk", args: ["Boo", { last: 2 }] }) as { who: string; from: string; name: string }[];
        assert.deepEqual(read.map((m) => [m.who, m.from, m.name]), all.slice(1));
        assert.ok(!heard(t, "deaf").some((h) => h.said));
        await assert.rejects(t.a.extensionAsk("deaf", "do", { what: "talk", args: ["boo"] }), /That takes "talks"/);
        await assert.rejects(async () => t.a["programs"].do("talk", { who: "boo" }), /Only an extension/);
    });

    test("changes are there at once, and wanting more takes another yes", async () => {
        await using t = await agora();
        extension(t.home, "echo", { "program.js": ECHO, "extension.json": { name: "Echo", program: ["node", "program.js"] } });
        await until(() => is(t, "echo"));
        t.turnOn("echo");
        const { version } = await ready(t, "echo"), first = await t.a.extensionAsk("echo", "pid", null) as number;
        extension(t.home, "echo", { "program.js": `${ECHO}\na.answers({ echo: () => "new" });` });
        await until(() => is(t, "echo")!.version > version);
        assert.equal(await t.a.extensionAsk("echo", "echo", "old"), "new");
        assert.ok(!running(first), "the one before has ended");
        assert.ok(heard(t, "echo").some((h) => h.stop), "it was asked to finish first");
        extension(t.home, "echo", { "extension.json": { name: "Echo", program: ["node", "program.js"], needs: ["write"] } });
        const x = await until(() => { const e = is(t, "echo")!; return e.more.length && e; });
        assert.deepEqual([x.on, x.more], [false, ["write"]]);
        await until(() => !is(t, "echo")!.runs);
        // (somebody says yes to what they see, and it may have changed again since that was drawn)
        for (const shown of [undefined, [], ["program"], ["tell"]]) assert.throws(() => t.a.turnExtension("echo", true, shown), /Echo wants more now than what you were shown/);
        assert.deepEqual([is(t, "echo")!.on, is(t, "echo")!.more], [false, ["write"]]);
        t.a.turnExtension("echo", true, ["write"]);
        await ready(t, "echo");
        assert.deepEqual([is(t, "echo")!.on, is(t, "echo")!.more], [true, []]);
        // a mistake in its first file: it's still there, to say so
        extension(t.home, "echo", { "extension.json": '{ "name": "Echo", ' });
        const broken = await until(() => { const e = is(t, "echo")!; return e.wrong && e; });
        assert.deepEqual([broken.name, broken.on], ["Echo", true]);
        assert.match(broken.wrong!, /extension\.json can't be read/);
        extension(t.home, "echo", { "extension.json": { name: "Echo", program: ["node", "program.js"], needs: ["write"] } });
        await ready(t, "echo");
        assert.equal(is(t, "echo")!.wrong, null);
        // what they've agreed to once needs no other look
        t.a.turnExtension("echo", false);
        t.a.turnExtension("echo", true);
        await ready(t, "echo");
    });

    test("one that falls over is started again once, and all it started ends with it", async () => {
        await using t = await agora();
        extension(t.home, "echo", { "program.js": ECHO, "extension.json": { name: "Echo", program: ["node", "program.js"] } });
        await until(() => is(t, "echo"));
        t.turnOn("echo");
        await ready(t, "echo");
        const slow = t.a.extensionAsk("echo", "slow", 5000);
        assert.equal(await t.a.extensionAsk("echo", "echo", "x"), "x", "one that takes long doesn't hold the others up");
        await assert.rejects(t.a.extensionAsk("echo", "fail", null), /no luck/);
        const pid = await t.a.extensionAsk("echo", "pid", null);
        await Promise.all([assert.rejects(slow, /ended/), assert.rejects(t.a.extensionAsk("echo", "crash", null), /ended/)]);
        await until(() => is(t, "echo")!.runs);
        assert.notEqual(await t.a.extensionAsk("echo", "pid", null), pid);
        await assert.rejects(t.a.extensionAsk("echo", "crash", null), /ended/);
        assert.match((await until(() => { const e = is(t, "echo")!; return e.wrong && e; })).wrong!, /ended by itself/);
        assert.match(t.a.extensions.logged("echo"), /no luck[\s\S]*ended by itself/);
        // the user has it started again; it's stubborn, and then has a program of its own
        t.a.againExtension("echo");
        await ready(t, "echo");
        const child = await t.a.extensionAsk("echo", "child", null) as number;
        await t.a.extensionAsk("echo", "stubborn", null);
        assert.ok(running(child));
        t.a.turnExtension("echo", false);
        await until(() => !running(child), 9000);
    });

    test("turned on and off while the one before is finishing: one program at a time, and none is left behind", async () => {
        const t = await agora(), pids = (): number[] => { try { return fs.readFileSync(path.join(t.home, "extension-data/slow/pids.txt"), "utf8").trim().split("\n").map(Number); } catch { return []; } };
        try {
            const SLOW = `const a = require(process.env.AGORABLE_LIB), fs = require("node:fs"), path = require("node:path"), pids = path.join(a.data, "pids.txt");
fs.appendFileSync(pids, process.pid + "\\n");
a.answers({ pid: () => process.pid });
a.on("stop", async () => { await new Promise((r) => setTimeout(r, 700)); await a.store.set("last", process.pid); });`;
            extension(t.home, "slow", { "program.js": SLOW, "extension.json": { name: "Slow", program: ["node", "program.js"] } });
            await until(() => is(t, "slow"));
            t.turnOn("slow");
            const { version } = await ready(t, "slow"), first = await t.a.extensionAsk("slow", "pid", null);
            extension(t.home, "slow", { "program.js": `${SLOW}\n// changed` });
            await until(() => is(t, "slow")!.version > version);
            // (the first one is still finishing)
            t.turnOn("slow");
            t.a.turnExtension("slow", false);
            t.turnOn("slow");
            const second = await t.a.extensionAsk("slow", "pid", null);
            assert.equal(await t.a.extensions.does("slow", "store.get", { key: "last" }), first, "it had the time to save, before the next one began");
            await new Promise((r) => setTimeout(r, 1200));
            assert.deepEqual(pids(), [first, second], "nothing was started twice");
            assert.equal(await t.a.extensionAsk("slow", "pid", null), second);
            t.a.turnExtension("slow", false);
        } finally { await t.a.close(); }
        assert.deepEqual(pids().filter(running), [], "Agorable is closed, and so are they");
        await remove(t.home);
    });

    test("a task is done by somebody who's only there for that, and it counts as work", async () => {
        await using t = await agora();
        extension(t.home, "echo", { "program.js": ECHO, "extension.json": { name: "Echo", program: ["node", "program.js"], needs: ["tasks"] } });
        await until(() => is(t, "echo"));
        t.turnOn("echo");
        await ready(t, "echo");
        const does = (what: string, ...args: unknown[]): Promise<any> => t.a.extensionAsk("echo", "do", { what, args }), task = does("task", "!wait 600\nSum it up", { effort: "low" });
        await until(() => t.a.busy().includes("Echo"));
        assert.match(await task, /Sum it up/);
        assert.deepEqual(t.a.busy(), []);
        const e = t.entries().find((x) => x.args?.includes("--print"))!;
        assert.ok(e.args!.join(" ").includes("--effort low") && !e.args!.some((x) => x === "--mcp-config"), "with nothing of Agorable's");
        await assert.rejects(does("task", "x", { options: ["--effort", "low"] }), /--effort goes in "model" and "effort"\./);
        await assert.rejects(does("task", "x", { options: ["--permission-mode", "plan"] }), /--permission-mode is for the user to say, in the settings\./);
        await assert.rejects(does("task", "!broken"), /It broke/);
        void does("busy", "Reading");
        await until(() => t.a.busy().includes("Echo"));
        assert.deepEqual(t.a.people(), [], "nobody is added for that");
    });

    test("an assistant offers one, and what's wrong is said to whoever makes it", async () => {
        await using t = await agora();
        const boo = t.a.hatch({ name: "Boo" }), sh = async (command: string) => { const n = t.entries("Boo").filter((e) => e.sh).length; await t.a.write(boo, `!sh agorable ${command}`); return until(() => t.entries("Boo").filter((e) => e.sh)[n]); };
        extension(t.home, "tides", { "extension.json": { name: "Tides", page: "page.html" } });
        assert.match((await until(() => is(t, "tides"))).wrong!, /there's no such file/);
        const r = await sh("offer tides");
        assert.equal(r.code, 1);
        assert.match(r.err!, /page\.html/);
        extension(t.home, "tides", { "page.html": "<h1>Tides</h1>" });
        await until(() => !is(t, "tides")!.wrong);
        assert.equal((await sh("offer tides")).code, 0);
        assert.equal(t.lines(boo).findLast((l) => l.offer)!.offer, "tides");
        assert.equal(is(t, "tides")!.by, boo);
        t.a.turnExtension("tides", false);
        assert.equal(is(t, "tides")!.no, true);
        assert.match((await sh("extensions")).out!, /Tides \(tides\): off/);
        for (const [what, why] of [[{ name: "Boo", style: "a.css" }, /no such file/], [{ name: "Boo", page: "page.html" }, /an assistant is called/], [{ name: "You", page: "page.html" }, /somebody else/], [{ name: "T" }, /adds nothing/], [{ name: "T", page: "../../agorable.json" }, /in its own folder/], [{ name: "T", page: "page.html", needs: ["everything"] }, /"everything"/], [{ name: "T", page: "page.html", sites: ["example.com"] }, /looks like/], [{ name: "T", page: "page.html", tools: [{ name: "x", description: "x" }] }, /has none/]] as const) {
            extension(t.home, "tides", { "extension.json": what });
            await until(() => why.test(is(t, "tides")!.wrong ?? ""));
        }
        extension(t.home, "Bad Name", { "extension.json": { name: "T", page: "x" } });
        assert.match((await until(() => is(t, "Bad Name"))).wrong!, /small letters/);
    });

    test("a chat can make one too: it knows where the guide is, and the user is asked there", async () => {
        await using t = await agora();
        extension(t.home, "tides", { "extension.json": { name: "Tides", page: "page.html" }, "page.html": "<h1>Tides</h1>" });
        await until(() => is(t, "tides"));
        const where = chatKey(t.a.begins("!sh agorable offer tides"));
        const r = await until(() => t.entries("chat").find((e) => e.sh));
        assert.equal(r.code, 0, r.err);
        assert.match(chatting([], "D:/there/GUIDE.md"), /read D:\/there\/GUIDE\.md first/);
        assert.ok(fs.existsSync(path.join(t.home, "extensions", "GUIDE.md")));
        assert.equal(t.lines(where).findLast((l) => l.offer)!.offer, "tides");
        assert.equal(is(t, "tides")!.by, where);
    });

    test("it's still on after a restart, with what it kept; and gone when it's removed", async () => {
        const t = await agora();
        fromGuide(t.home, "errands");
        await until(() => is(t, "errands"));
        t.turnOn("errands");
        await ready(t, "errands");
        await t.a.extensionAsk("errands", "add", { what: "Eggs" });
        await using u = await t.again();
        await ready(u, "errands");
        assert.deepEqual(await u.a.extensionAsk("errands", "list", null), ["Eggs"]);
        await u.a.removeExtension("errands");
        assert.deepEqual([is(u, "errands"), fs.existsSync(path.join(u.home, "extensions/errands")), fs.existsSync(path.join(u.home, "extension-data/errands"))], [undefined, false, false]);
    });
});
