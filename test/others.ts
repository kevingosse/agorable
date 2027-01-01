// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What has to work on every program that isn't Claude Code, whichever way it's talked to. The tests of each of them run all of
// this on a stand-in for it, and then what's particular to that one.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { QUIET } from "../src/core/chats.ts";
import type { Harness, Report, Start } from "../src/core/harness.ts";
import type { Hears } from "../src/core/running.ts";
import { joined } from "../src/shared/mcp.ts";
import { chapterKey } from "../src/shared/types.ts";
import type { McpServer } from "../src/shared/types.ts";
import { agora, folder, until } from "./help.ts";
import { serves } from "./pretend-mcp.ts";

type Entry = Record<string, unknown>;
const pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Agorable with that program only. */
export async function begin(on: Harness, o: Parameters<typeof agora>[0] = {}) {
    const t = await agora({ on: [on], ...o });
    return { ...t, all: () => t.entries() as unknown as Entry[], hatch: (more: object = {}) => t.a.hatch({ name: "Boo", ...more }), chat: (text: string) => `chat:${t.a.begins(text, [], { harness: on.info.id })}`, [Symbol.asyncDispose]: () => t[Symbol.asyncDispose]() };
}

/** What it told or showed one day, as it was. */
const recorded = (id: string, file: string): string => fs.readFileSync(path.join(import.meta.dirname, "recorded", id, file), "utf8");
export const screenOf = (id: string, name: string): string => recorded(id, `${name}.txt`);
export const linesOf = <T = Record<string, unknown>>(id: string, name: string): T[] => recorded(id, `${name}.jsonl`).split("\n").filter(Boolean).map((l) => JSON.parse(l) as T);

export const standIn = (id: string): string => path.join(import.meta.dirname, `pretend-${id}.mjs`);

/** Its terminal, once there's something in it: some only start it when somebody looks. */
export async function shown(t: Awaited<ReturnType<typeof begin>>, id: string): Promise<void> { let there = false; t.a.watch(id, (d) => { there ||= /\w{3}/.test(d.replace(/\x1b(\[[\d;?]*[a-zA-Z]|\][^\x07]*\x07)/g, "")); }); await until(() => there); }

/** A server that's started here, and what the user says of one that they add. */
export const SERVER = path.join(import.meta.dirname, "pretend-mcp.ts"), RUNS = joined([process.execPath, SERVER]);
export const adds = (name: string, o: Partial<McpServer>): Parameters<Awaited<ReturnType<typeof agora>>["a"]["keepServer"]>[0] => ({ id: null, name, at: "", runs: "", with: {}, fresh: false, chats: false, ...o });
/** What the stand-ins heard from the servers that they were given. */
export const used = (t: { entries(): object[] }): unknown[] => (t.entries() as Entry[]).filter((e) => e.used).map((e) => [e.used, e.text ?? e.wrong]);

// ---------- one that's spoken with, and no program at all ----------

export type Said = Record<string, any>;
/** (By the name it has in the end: on some systems, temporary folders are behind a link) */
export const realFolder = (): string => fs.realpathSync.native(folder());
/** Two names for one folder, and in there a link that leads out of it, and one that leads nowhere yet. */
export function linked(): { real: string; link: string } {
    const dir = realFolder(), real = path.join(dir, "real"), link = path.join(dir, "link"), other = path.join(dir, "other");
    for (const d of [real, other]) fs.mkdirSync(d);
    for (const [to, at] of [[real, link], [other, path.join(real, "out")], [path.join(dir, "nothing"), path.join(real, "nowhere")]] as const) fs.symlinkSync(to, at, "junction");
    return { real, link };
}
/** What one is started with, in folders of its own. config: what the folder with its settings is called in its environment. */
export function starting(config: string, o: Partial<Start> = {}): Start {
    const dir = realFolder(), [home, cwd, own, run] = ["home", "cake", "own", "run"].map((d) => path.join(dir, d)) as [string, string, string, string];
    for (const d of [home, cwd, own, run]) fs.mkdirSync(d);
    return { name: "Boo", model: "default", effort: null, chat: false, own, cwd, permissions: "ask", options: [], env: { [config]: home }, reads: [], ownMemory: false, guarded: [path.join(own, "allowed.json")], hidden: [path.join(own, "door.json")], run, trusted: true, keeps: path.join(dir, "keeps"), bin: path.join(dir, "bin"), resume: null, instructions: "Your name is Boo.", url: "http://127.0.0.1:1", key: "s3cret", tools: () => [], servers: [], there: () => [], ...o };
}
/** wrote is what it was given, and hears has it say something. open: what it has asked, and nobody has answered yet. */
export async function alone(on: Harness, start: Start) {
    await on.find();
    const told: Report[] = [], wrote: Said[] = [], open: ((a: string | null) => void)[] = [];
    let line!: Hears["line"];
    const link = on.launch(start).served!.join({} as unknown as string, {
        tell(r, gone) {
            told.push(r);
            return new Promise((done) => { if (r.is !== "asks") return done(null); const answer = (a: string | null): void => { if (open.includes(answer)) open.splice(open.indexOf(answer), 1); done(a); }; open.push(answer); gone!.addEventListener("abort", () => answer(null)); });
        },
        lost: () => {},
    }, (h) => { line = h.line; return { write: (l) => { wrote.push(JSON.parse(l) as Said); }, leave() {} }; });
    link.catch(() => {});
    return { start, told, wrote, open, link, hears: (m: object) => line(JSON.stringify(m), false) };
}
/** What was told, in short: without what the model said about each thing that it did, and without what's only numbers. */
export function inShort(all: Report[]): unknown[] {
    const out: unknown[] = [];
    let id = "";
    for (const r of all) {
        const last = out.at(-1);
        if (r.is === "writes") { if (r.id === id) out[out.length - 1] = `${String(last)}${r.text}`; else if (!/^Doing \w+\. $/.test(r.text)) out.push(`writes ${r.text}`); id = r.id; } else if (r.is === "read") out.push(`reads ${r.text.split("\n")[0]!.slice(0, 40)}`); else if (r.is === "tool") out.push(r.what); else if (r.is === "titled") out.push(`titled ${r.title}`);
        else if (r.is === "asks") out.push(["asks", r.what, r.detail, ...(r.change ? [`${r.change.before} → ${r.change.after}`] : []), ...(r.always ? [r.says ?? "always"] : []), ...(r.by ? [r.by] : [])]); else if (r.is === "blocked") out.push(["blocked", r.what, r.detail, r.why]);
        else if (r.is === "done") out.push(["done", r.last, ...(r.behind as { what: string }[]).map((b) => b.what)]); else if (r.is === "stopped") out.push(["stopped", ...(r.refused ? [r.refused] : []), ...(r.unread ? ["unread"] : [])]); else if (r.is === "failed") out.push(["failed", r.why]);
    }
    return out;
}

/** goesOn: whether it goes on by itself when it isn't allowed to do something. Those that don't are told. always: whether a yes can
 *  be meant for all that comes until it goes to sleep. (With some, it could only be meant for good) screen: whether it has a terminal.
 *  waits: it takes nothing while it works. judges: its own judge decides alone, and leaves nothing to the user. leaves: it tells what goes on in the background when its turn is over. start: how Agorable begins with it, when that isn't with this one only. */
export const works = (on: Pick<Harness, "info" | "keys">, { goesOn = false, always = true, screen = true, waits = false, judges = false, leaves = true, looks = false, start = () => begin(on as Harness) }: { goesOn?: boolean; always?: boolean; screen?: boolean; waits?: boolean; judges?: boolean; leaves?: boolean; /** It looks for servers in its folder by itself. */ looks?: boolean; start?: (on: Pick<Harness, "info" | "keys">) => ReturnType<typeof begin> } = {}): Promise<void> => suite(on.info.program, { concurrency: 8 }, () => {

test("an assistant gets the user's words as they are, and says something back in its first turn", async () => {
    await using t = await start(on);
    const boo = t.hatch();
    t.a.write(boo, "Hello!\n!say Hi there.");
    await until(() => t.lines(boo).some((l) => l.from === boo && l.text === "Hi there."));
    assert.equal(t.all().find((e) => e.got)!.got, "Hello!\n!say Hi there.");
    await t.idle(boo);
    assert.ok(!t.lines(boo).some((l) => l.quiet), "what it writes at the end isn't shown when it has said something");
});

test("what others wrote is framed: typed when it does nothing, and given to it while it works", async () => {
    await using t = await start(on);
    const boo = t.hatch(), room = t.a.open({ name: "Kitchen", members: [boo] });
    t.a.write(boo, "!busy 900\n!busy 100\n!say done");
    await until(() => t.a.live(boo).status === "working");
    t.a.note(boo, "The oven is on.");
    // (some get it along with what a tool says, and some read it as if it was typed)
    const given = await until(() => t.all().find((e) => /The oven is on/.test(String(e.given ?? ((waits || e.joined) && e.got) ?? ""))));
    assert.match(String(given.given ?? given.got), /from Agorable, the app you live in, NOT the user.*\(([0-9a-f]{8})\)[\s\S]*The oven is on\.[\s\S]*\(\1\)/);
    assert.equal(t.lines(boo).some((l) => l.text === "done"), waits, "it doesn't have to wait for the end of the turn, if it can take it before");
    await t.idle(boo);
    t.a.speak(room, "!post kitchen 1 here");
    await until(() => t.a.log("room:kitchen").lines.some((l) => l.from === boo && l.text === "here"));
    assert.match(String(t.all().findLast((e) => e.got)!.got), /Message 1 in the room "kitchen", from the user/);
});

test("what the user writes in the middle of a turn is read once", async () => {
    await using t = await start(on);
    const boo = t.hatch();
    t.a.write(boo, "!busy 700\n!busy 300\n!say one");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "!say two");
    await until(() => t.lines(boo).some((l) => l.text === "two"));
    await t.idle(boo);
    await pause(500);
    assert.equal(t.all().filter((e) => e.got === "!say two").length, 1);
    assert.deepEqual(t.a.live(boo).waiting, []);
});

test("what a rule says no to doesn't hold back what the user writes after that", { skip: waits && "It takes nothing while it works" }, async () => {
    await using t = await start(on);
    const boo = t.hatch();
    t.a.write(boo, "!denied cat secret\n!busy 700\n!busy 700");
    await until(() => t.a.live(boo).status === "working");
    t.a.write(boo, "!say two");
    assert.ok((await until(() => t.all().find((e) => e.comes === "!say two"))).during, "before the end of its turn");
    await until(() => t.lines(boo).some((l) => l.text === "two"));
    await t.idle(boo);
    assert.deepEqual([t.a.live(boo).waiting, t.a.live(boo).behind], [[], []]);
});

test("it asks in the window: yes, always, and no, which it's told about", async () => {
    await using t = await start(on);
    const boo = t.hatch({ permissions: "ask" }), asked = async () => until(() => t.a.live(boo).ask);
    t.a.write(boo, "!run echo one\n!run echo two\n!run echo two\n!write ../cake.txt yes\n!run echo three\n!say not that far");
    const one = await asked();
    assert.deepEqual([one.kind, one.what, one.detail, one.always], ["tool", "Run a command", "echo one", always]);
    t.a.answer(boo, one.id, "yes");
    const two = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== one.id && q; });
    assert.equal(two.detail, "echo two");
    t.a.answer(boo, two.id, always ? "always" : "yes");
    const again = always ? two : await until(() => { const q = t.a.live(boo).ask; return q && q.id !== two.id && q; });
    if (!always) { assert.equal(again.detail, "echo two"); t.a.answer(boo, again.id, "yes"); }
    const file = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== again.id && q; });
    assert.deepEqual([file.what, path.basename(file.detail), file.change?.after], ["Write a file", "cake.txt", "yes"]);
    t.a.answer(boo, file.id, "yes");
    const three = await until(() => { const q = t.a.live(boo).ask; return q && q.id !== file.id && q; });
    t.a.answer(boo, three.id, "no");
    if (goesOn) await until(() => t.lines(boo).some((l) => l.text === "not that far"));
    else assert.match(await until(() => t.all().map((e) => String(e.got ?? e.given ?? "")).find((g) => /The user said no to this/.test(g))), /Run a command: echo three/);
    assert.deepEqual(t.all().flatMap((e) => (e.ran ? [[e.ran, e.yes]] : [])), [["echo one", true], ["echo two", true], ...(always ? [] : [["echo two", true]]), ["../cake.txt", true], ["echo three", false]], "always was asked once");
    await t.idle(boo);
    assert.equal(t.lines(boo).some((l) => l.text === "not that far"), goesOn);
});

test("it asks in the window at each level where it asks, also what its own judge leaves to the user", async () => {
    await using t = await start(on);
    const all = (["auto", "edits", "ask"] as const).slice(judges ? 1 : 0).map((permissions, i) => t.hatch({ name: ["Boo", "Pip", "Moss"][i]!, permissions }));
    for (const id of all) t.a.write(id, `!run echo ${id}\n!say done`);
    await Promise.all(all.map(async (id) => {
        const ask = await until(() => t.a.live(id).ask);
        assert.deepEqual([ask.what, ask.detail], ["Run a command", `echo ${id}`]);
        t.a.answer(id, ask.id, "yes");
        await until(() => t.lines(id).some((l) => l.from === id && l.text === "done"));
    }));
    assert.deepEqual(t.all().flatMap((e) => (e.ran ? [e.yes] : [])), all.map(() => true));
});

test("two questions that look the same are two questions, and two at once each say what they're about", async () => {
    await using t = await start(on);
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!run echo same\n!run echo same\n!both ls first && ls second\n!say all done");
    const seen: string[] = [];
    let last = "";
    while (!t.lines(boo).some((l) => l.text === "all done")) {
        const q = await until(() => { const x = t.a.live(boo).ask; return t.lines(boo).some((l) => l.text === "all done") ? "over" as const : x && x.id !== last && x; });
        if (q === "over") break;
        last = q.id;
        seen.push(q.detail);
        await pause(700);
        assert.equal(t.a.live(boo).ask?.id, q.id, "nobody answers for the user");
        t.a.answer(boo, q.id, "yes");
    }
    assert.deepEqual(seen, ["echo same", "echo same", "ls first", "ls second"]);
});

test("when Agorable is replaced, it goes on, and what it did or asked meanwhile is known then", async () => {
    const t = await start(on), boo = t.hatch({ permissions: "ask" }), pip = t.hatch({ name: "Pip" }), chat = t.chat("!busy 900\n!text One.");
    t.a.write(boo, "!say Here.\n!busy 900\n!run echo one\n!say Baked.");
    t.a.write(pip, "!say Here.");
    await until(() => [boo, chat].every((id) => t.a.live(id).status === "working") && t.lines(boo).at(-1)!.text === "Here.");
    await t.idle(pip);
    await using u = await t.next(() => pause(1800));
    const ask = await until(() => u.a.live(boo).ask);
    assert.deepEqual([ask.what, ask.detail], ["Run a command", "echo one"]);
    u.a.answer(boo, ask.id, "yes");
    await until(() => u.lines(boo).at(-1)!.text === "Baked.");
    for (const id of [boo, pip]) { await u.idle(id); u.a.write(id, "!say Still here."); }
    await until(() => [boo, pip].every((id) => u.lines(id).at(-1)!.text === "Still here."));
    await u.idle(chat);
    u.a.write(chat, "!text Two.");
    await until(() => u.lines(chat).at(-1)!.text === "Two.");
    assert.deepEqual(u.lines(chat).filter((l) => l.from === "it").map((l) => l.text), ["One.", "Two."]);
    assert.deepEqual([boo, pip].map((id) => u.lines(id).filter((l) => l.from === id).map((l) => l.text)), [["Here.", "Baked.", "Still here."], ["Here.", "Still here."]]);
    assert.equal((u.entries() as unknown as Entry[]).filter((e) => e.started).length, 3, "each was only started once");
});

test("what the user writes while it asks is read as soon as that's answered, also when its turn is over at once", async () => {
    await using t = await start(on);
    const boo = t.hatch({ permissions: "ask" });
    for (const [says, word] of [["yes", "one"], ["no", "two"], ["yes", "three"]] as const) {
        t.a.write(boo, `!run echo ${word}`);
        const ask = await until(() => t.a.live(boo).ask);
        t.a.write(boo, `!say ${word}`);
        t.a.answer(boo, ask.id, says);
        await until(() => t.lines(boo).some((l) => l.from === boo && l.text === word), 12_000);
        await t.idle(boo);
    }
});

if (screen) test("a question can be answered in its terminal too", async () => {
    await using t = await start(on);
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!run echo hello\n!say after");
    await until(() => t.a.live(boo).ask);
    await shown(t, boo);
    t.a.input(boo, on.keys.enter);
    await until(() => t.lines(boo).some((l) => l.text === "after"));
    assert.equal(t.a.live(boo).ask, null);
});

test("it's stopped halfway, and stays there", async () => {
    await using t = await start(on);
    const chat = t.chat("!half It was a dark night");
    await until(() => t.a.live(chat).status === "thinking");
    await pause(600);
    t.a.interrupt(chat);
    await until(() => t.lines(chat).some((l) => l.text === "Stopped"));
    await t.idle(chat);
    t.a.write(chat, "!text And then?");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "And then?"));
    const stops = (): number => t.lines(chat).filter((l) => l.text === "Stopped").length;
    assert.equal(stops(), 1);
    await t.idle(chat);
    t.a.write(chat, "!busy 60000");
    await until(() => t.a.live(chat).status === "working");
    t.a.interrupt(chat);
    await until(() => stops() === 2);
    await t.idle(chat);
});

if (screen) test("a key that only closed something in its terminal didn't stop it, and what's open there isn't a question", async () => {
    await using t = await start(on);
    const chat = t.chat("!busy 1500\n!calm 1500\n!text One.");
    await until(() => t.a.live(chat).status === "working");
    await shown(t, chat);
    t.a.input(chat, "/");
    await pause(900);
    assert.equal(t.a.live(chat).ask, null);
    t.a.input(chat, on.keys.stop);
    t.a.input(chat, "\x7f");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "One."));
    await t.idle(chat);
    assert.ok(!t.lines(chat).some((l) => l.text === "Stopped"));
});

test("a chat shows what it writes, on the way and at the end, and goes on after its program ended", async () => {
    await using t = await start(on);
    const chat = t.chat("!text I'll look.\n!busy 300\n!text It's **plum**.");
    await until(() => t.lines(chat).some((l) => l.from === "it" && l.text === "It's **plum**."));
    await t.idle(chat);
    assert.deepEqual(t.lines(chat).filter((l) => l.from === "it").map((l) => [l.text, !!l.onTheWay]), [["I'll look.", true], ["It's **plum**.", false]]);
    t.a.awake.get(chat)!.stop();
    await until(() => !t.a.awake.has(chat));
    t.a.write(chat, "And now?");
    await until(() => t.lines(chat).some((l) => l.text === "You said: And now?"));
    const starts = t.all().filter((e) => e.started).map((e) => (e.args as string[]).join(" "));
    assert.equal(starts.length, 2);
    assert.notEqual(starts[0], starts[1], "the second one goes on with the first");
});

test("an error ends the turn, and says why", async () => {
    await using t = await start(on);
    const boo = t.hatch();
    t.a.write(boo, "!fail The kitchen is closed");
    await until(() => t.a.live(boo).status === "failed");
    assert.match(t.a.live(boo).line, /The kitchen is closed/);
    t.a.write(boo, "!say better");
    await until(() => t.lines(boo).some((l) => l.text === "better"));
});

test("a folder of the user's is asked about once", async () => {
    const work = folder();
    await using t = await start(on);
    const boo = t.hatch({ folder: work });
    t.a.write(boo, "!say one");
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.kind, q.detail], ["trust", work]);
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.stop(boo);
    await until(() => !t.a.awake.has(boo));
    t.a.write(boo, "!say two");
    await until(() => t.lines(boo).some((l) => l.text === "two" || l.asked === undefined && t.a.live(boo).ask));
    assert.ok(t.lines(boo).some((l) => l.text === "two"));
    assert.deepEqual(t.a.chapters.ids(boo).map((c) => t.a.log(chapterKey(boo, c)).lines.filter((l) => l.asked).length), [1, 0], "nor in the next conversation");
});

test("it has the servers that the user has given it, and those that come with its folder", async () => {
    const work = folder(), far = await serves({ key: "s3cret", session: true });
    fs.writeFileSync(path.join(work, ".mcp.json"), JSON.stringify({ mcpServers: { its: { command: process.execPath, args: [SERVER] } } }));
    try {
        await using t = await start(on);
        const shop = t.a.keepServer(adds("Shop", { at: far.at, with: { Authorization: null } }), { Authorization: "s3cret" }), files = t.a.keepServer(adds("My files", { runs: RUNS, with: { FILES_KEY: null } }), { FILES_KEY: "k3y" });
        t.a.keepServer(adds("Other", { runs: RUNS }));
        await until(() => t.a.snapshot().servers.every((s) => s.tools));
        const boo = t.hatch({ folder: work, servers: [files, shop] });
        t.a.write(boo, `!use shop echo {"text":"Hi"}\n!use my-files env {"name":"FILES_KEY"}\n!use other echo {"text":"Hi"}\n!use its echo {"text":"There"}\n!say done`);
        t.a.answer(boo, (await until(() => t.a.live(boo).ask)).id, "yes");
        await until(() => t.lines(boo).some((l) => l.text === "done"));
        const none = "There's no such server";
        assert.deepEqual(used(t), [["shop", "Echo: Hi"], ["my-files", "k3y"], ["other", none], ["its", looks ? none : "Echo: There"]]);
        assert.ok(far.asked.every((a) => a.headers.authorization === "Bearer s3cret"), "it only ever hears its own key");
    } finally { await far.close(); }
});

test("whatever it was woken up for waits until its folder can be trusted, and is read once", async () => {
    const work = folder();
    await using t = await start(on);
    const boo = t.hatch({ folder: work, first: "!say Good morning." }), pip = t.hatch({ name: "Pip" }), room = t.a.open({ name: "Kitchen", members: [boo] });
    t.a.write(pip, `!tool send {"to":"${boo}","text":"The key is under the pot."}`);
    await until(() => t.all().some((e) => e.tool === "send"));
    t.a.wake(boo);
    const q = await until(() => t.a.live(boo).ask);
    assert.equal(q.kind, "trust");
    t.a.speak(room, "!post kitchen 1 here");
    t.a.note(boo, "The oven is on.");
    t.a.write(boo, "!say And hello.");
    t.a.answer(boo, q.id, "yes");
    await until(() => t.lines(boo).some((l) => l.text === "And hello."));
    await until(() => t.a.log("room:kitchen").lines.some((l) => l.from === boo && l.text === "here"));
    await t.idle(boo);
    const got = t.all().map((e) => String(e.got ?? e.given ?? ""));
    for (const what of ["!say Good morning.", "!post kitchen 1 here", "The oven is on.", "!say And hello.", "under the pot."]) assert.equal(got.filter((g) => g.includes(what) && !g.startsWith("!tool")).length, 1, what);
    assert.deepEqual(t.lines(boo).filter((l) => l.turn).map((l) => l.turn), ["up"], "that it was started again is nobody's business");
});

test("one that goes on where it was still does, when its new folder has to be trusted first", async () => {
    const work = folder(), t = await start(on), boo = t.hatch();
    t.a.write(boo, "!say Here.");
    await t.idle(boo);
    t.a.write(boo, "!busy 60000");
    await until(() => t.a.live(boo).status === "working");
    t.a.change(boo, { folder: work });
    await using u = await t.again();
    const q = await until(() => u.a.live(boo).ask);
    assert.deepEqual([q.kind, q.detail], ["trust", work]);
    u.a.answer(boo, q.id, "yes");
    await until(() => u.entries().some((e) => /Agorable was restarted while you were in the middle/.test(e.got ?? "")));
    const starts = (u.entries() as unknown as Entry[]).filter((e) => e.started).map((e) => (e.args as string[]).join(" ")), it = /[0-9a-f]{8}-[0-9a-f-]{27}/.exec(starts.at(-1)!)?.[0];
    assert.ok(it && fs.readFileSync(path.join(u.home, "journal.jsonl"), "utf8").includes(it), "it's started with the session it had");
    assert.equal(u.entries().filter((e) => e.got?.includes("!busy 60000")).length, 1);
});

if (leaves) test("what it has left going in the background isn't cut off, and it's told when that had to be", async () => {
    const t = await start(on), one = t.chat("!later 0 count the cakes\n!text I'll tell you."), two = t.chat("!later 6000 bake\n!text It bakes."), left = (id: string): string[] => t.a.live(id).behind;
    // (that one's is over soon: it may be before the other one has said what it had to)
    await until(() => left(two).length);
    await until(() => left(one).length && t.a.live(one).status === "idle");
    assert.match(left(one).join(), /^`count the cakes`$|^a command$/);
    await until(() => !left(two).length && t.a.live(two).status === "idle");
    t.a.clock(Date.now() + QUIET + 5000);
    await until(() => t.a.live(two).status === "asleep");
    assert.equal(t.a.live(one).status, "idle", "somebody still waits for that");
    await using u = await t.again();
    await until(() => (u.entries() as unknown as Entry[]).some((e) => /What you had left going in the background has ended with it: (`count the cakes`|a command)\. Go on/.test(String(e.got))));
    assert.equal(u.a.live(two).status, "asleep");
});

test("one task, and something to read and to answer", async () => {
    await using t = await start(on);
    assert.deepEqual(await t.a.task({ id: "x", name: "X" }, { text: "Count the eggs" }), { text: "Done: Count the eggs" });
    assert.equal(await t.a.think("Read this", { harness: on.info.id, model: "default", cwd: path.join(t.home, "scratch") }), "Done: Read this");
    await assert.rejects(t.a.task({ id: "x", name: "X" }, { text: "!broken" }), /It broke/);
});

test("the models it can run on come from the program itself, and so does what it runs on", async () => {
    await using t = await start(on);
    const { models, usual } = await until(() => { const h = t.a.harnesses[0]!; return h.models.length > 1 && h; }), boo = t.hatch({ permissions: "edits" });
    const is = (): unknown[] => { const { model, effort, permissions } = t.a.live(boo); return [model?.id, effort, permissions]; };
    assert.ok(!models.some((m) => m.id === "default"));
    if (usual) assert.deepEqual(is(), [usual.model, usual.effort, "edits"], "it's shown before it wakes up");
    // (some only say it in their first turn)
    t.a.write(boo, "!say Hi.");
    await until(() => is()[0]);
    await until(() => t.lines(boo).some((l) => l.text === "Hi."));
    await t.idle(boo);
    // another one, and another effort
    const other = models.find((m) => (m.efforts?.length ?? 0) > 1)!, effort = other.efforts!.find((e) => e !== other.effort)!;
    t.a.change(boo, { model: other.id, effort });
    assert.deepEqual(is(), [other.id, effort, "edits"], "at once");
    t.a.write(boo, "!say Hello.");
    await until(() => t.lines(boo).some((l) => l.text === "Hello."));
    await t.idle(boo);
    assert.deepEqual([is(), t.a.get(boo).model, t.a.get(boo).effort], [[other.id, effort, "edits"], other.id, effort], "and that's what it says it runs on");
});

});
