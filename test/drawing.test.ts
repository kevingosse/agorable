// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What's drawn behind a room from a few words: the text it's made of, who writes it, and where it's kept.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { antigravity } from "../src/core/antigravity.ts";
import { claude } from "../src/core/claude.ts";
import { sketched, sketching } from "../src/core/drawing.ts";
import { FARS, KEPT, kept, PIECES, reads } from "../src/shared/scene.ts";
import type { Drawing } from "../src/shared/scene.ts";
import { agora, folder, until } from "./help.ts";

const POND = { name: "The pond", light: "night", where: "outside", air: ["fireflies"], far: [{ is: "forest", h: 40 }], ground: { is: "grass", flowers: true }, own: { frog: { w: 20, h: 14, art: [{ oval: [10, 8, 9, 6], c: "#5FA04A" }, { box: [5, 1, 3, 3], c: "#5FA04A", times: [2, 1], step: [7, 0] }] } }, things: [{ is: "frog", x: 0.2, y: 0.6 }, { is: "tree", x: 0.9, y: 0, h: 90 }] };
const pond = (more: object = {}): Drawing => reads({ ...POND, ...more })!;
/** Words that have that drawn. */
const words = (more: object = {}): string => `!draft ${JSON.stringify({ ...POND, ...more })}`;

type T = Awaited<ReturnType<typeof agora>>;
const uses = (t: T, id: string, tool: string, args: object): void => t.a.write(id, `!tool ${tool} ${JSON.stringify(args)}`);
const told = (t: T, tool: string, n = 1) => until(() => t.entries("Boo").filter((e) => e.tool === tool)[n - 1]);
const question = async (t: T, id: string) => (await until(() => t.a.live(id).ask))!;
const heard = (t: T, what: RegExp) => until(() => t.entries("Boo").some((e) => e.got && what.test(e.got)));

suite("drawings", { concurrency: 4 }, () => {

test("what a model wrote is read for what can be drawn: the rest is left out, and nothing is out of bounds", () => {
    const d = reads({
        name: "x".repeat(400), words: 12, light: "Noon", where: "INSIDE", air: ["rain", "rain", "ash", "snow", "leaves"], sky: ["#123", "red", "#ABCDEF"], sun: 9,
        wall: { is: "marble", color: "javascript:alert(1)", low: "#0a0b0c", windows: [{ x: -4, w: 9999, h: "nope" }, null, ...Array(20).fill({ x: 0.5 })] },
        far: ["hills", { is: "volcano" }, { is: "peak", h: 1e9, x: "0.25", snow: 1 }, ...Array(50).fill("city")], ground: "lava",
        own: { Robot: { w: 1e6, h: -3, art: [{ box: [0, 0, 1e9, 4], c: "#FFF" }, { box: [0, 0, 4], c: "#FFF" }, { oval: [5, 5, 5], c: "main" }, { box: [1, 1, 1, 1] }, { box: [1, 1, 1, 1], c: "#000", times: [500, 500], step: [1, 1] }, { shape: [0, 0, 5, 5, 5], c: "#000" }, { text: "<b>hi</b> and a lot more than fits", at: [0, 0], c: "#000", size: 99 }, "scribble"] }, empty: { w: 5, h: 5, art: [] }, __proto__: { w: 5 } },
        things: [{ is: "robot", x: 7, y: "x", w: 500 }, { is: "unicorn", x: 0.5 }, { is: "TREE ", h: 5, on: "moon", color: "blue" }, { is: "toString" }, { is: "lamp" }, ...Array(200).fill({ is: "bush", w: NaN })],
        script: "rm -rf", id: "../../etc",
    })!;
    assert.deepEqual([d.name.length, d.words, d.light, d.where, d.air, d.sky, d.sun], [28, "", "any", "inside", ["rain", "snow"], ["#112233", "#ABCDEF"], 1]);
    assert.deepEqual(d.wall, { is: "plain", color: "#C79A6C", low: "#0A0B0C", windows: [{ x: 0, w: 260, h: 48 }, ...Array(4).fill({ x: 0.5, w: 46, h: 48 })] });
    assert.deepEqual([d.far.length, d.far[0], d.far[1]], [9, { is: "hills" }, { is: "peak", h: 130, x: 0.25 }], "ten are looked at, and one of those isn't anything");
    assert.deepEqual(d.ground, { is: "boards" });
    assert.deepEqual(Object.keys(d.own), ["robot"]);
    assert.deepEqual([d.own.robot!.w, d.own.robot!.h], [200, 4]);
    assert.deepEqual(d.own.robot!.art, [{ box: [0, 0, 400, 4], c: "#FFFFFF" }, { oval: [5, 5, 5, 5], c: "main" }, { box: [1, 1, 1, 1], c: "#000000" }, { text: "<B>HI</B> AND A", at: [0, 0], c: "#000000", size: 4 }], "(3600 times the same is too many: it's there once)");
    assert.deepEqual(d.things.slice(0, 3), [{ is: "robot", x: 1, y: 0 }, { is: "tree", x: 0.5, y: 0, h: 50 }, { is: "lamp", x: 0.5, y: 0, on: "ceiling" }]);
    assert.equal(d.things.length, 46, "48 are looked at, and two of those aren't anything");
    assert.match(d.id, /^drawn-[a-z0-9]{4,16}$/);
    assert.deepEqual(Object.keys(d).filter((k) => !["id", "name", "words", "light", "where", "air", "sky", "sun", "wall", "far", "ground", "own", "things"].includes(k)), []);
    for (const nothing of [null, undefined, "a beach", 5, [], {}, { name: "A beach" }, { things: "all of them" }]) assert.equal(reads(nothing), null);
});

test("there's an end to it: a drawing that never stops is cut", () => {
    const d = reads({ where: "outside", own: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`thing ${i}`, { w: 40, h: 40, art: Array(500).fill({ box: [0, 0, 4, 4], c: "#FFF" }) }])) })!;
    assert.deepEqual([Object.keys(d.own).length, Object.values(d.own).reduce((n, o) => n + o.art.length, 0)], [8, 700]);
    assert.ok(JSON.stringify(reads({ ...POND, words: "word ".repeat(9000) })).length < 2000);
});

test("read again it's the same, and the same drawing has the same name", () => {
    const d = pond();
    assert.deepEqual(reads(JSON.parse(JSON.stringify(d))), d);
    assert.equal(pond().id, d.id);
    assert.notEqual(pond({ light: "day" }).id, d.id);
    assert.equal(reads({ ...d, id: "drawn-<script>" })!.id, d.id, "a name that isn't one isn't kept");
});

test("it's asked for with what there is, and the answer is found among what's said around it", () => {
    const asks = sketching("A pond, with frogs");
    assert.match(asks, /<asked>\nA pond, with frogs\n<\/asked>/);
    for (const name of Object.keys(PIECES)) assert.ok(asks.includes(`\n- ${name}: `), name);
    for (const name of FARS) assert.ok(asks.includes(`"${name}"`), name);
    assert.doesNotMatch(asks, /They've just seen/);
    // The example that's in there is one that can be drawn, with nothing left out.
    const example = JSON.parse(/at night":\n(\{.*\})\n/.exec(asks)![1]!) as Drawing, d = reads(example)!;
    assert.deepEqual([Object.keys(d.own), d.things.length, Object.values(d.own).map((o) => o.art.length)], [Object.keys(example.own), example.things.length, Object.values(example.own).map((o) => o.art.length)]);
    const again = sketching("the same by day", pond({ words: "A pond" }));
    assert.match(again, /asked for with "A pond"[\s\S]*<seen>\n\{"name":"The pond","light":"night"/);
    assert.doesNotMatch(again, /drawn-/);
    const answer = `Here it is:\n\`\`\`json\n${JSON.stringify({ ...POND, words: "something else", id: "drawn-mine" }, null, 2)}\n\`\`\`\nHave fun!`;
    assert.deepEqual(sketched(answer, "A pond"), pond({ words: "A pond" }));
    for (const nothing of ["", "I can't do that.", "{ not json }", "[]", "{}"]) assert.equal(sketched(nothing, "A pond"), null);
});

test("it's drawn by what's on this computer, that can do nothing else meanwhile", async () => {
    await using t = await agora();
    const d = await t.a.draw(`!draft ${JSON.stringify(POND)}`), task = t.entries("task")[0]!;
    assert.deepEqual([d.name, d.things.map((x) => x.is), d.words.slice(0, 6)], ["The pond", ["frog", "tree"], "!draft"]);
    assert.equal(task.args![task.args!.indexOf("--tools") + 1], "");
    assert.equal(task.args![task.args!.indexOf("--model") + 1], "sonnet");
    await assert.rejects(t.a.draw("   "), /Say what it looks like/);
    await assert.rejects(t.a.draw("a pond"), /can't be drawn. Try again/);
    // (what they've seen is told again, with what it was asked for with)
    await t.a.draw(`!draft ${JSON.stringify(POND)}`, d);
    assert.match(t.entries("task").at(-1)!.got!, /<seen>\n\{"name":"The pond"/);
});

test("it's drawn by the program that they've picked, on the model that this one runs on", async () => {
    // (it reads what the user has set for it, and that's nobody's business here)
    process.env.HOME = process.env.USERPROFILE = folder();
    process.env.AGORABLE_ANTIGRAVITY = path.join(import.meta.dirname, "pretend-antigravity.mjs");
    await using t = await agora({ on: [claude, antigravity] });
    t.a.set({ chatsOn: "antigravity" });
    // (all that this stand-in ever answers is that it's done)
    await assert.rejects(t.a.draw("A well under a tree"), /can't be drawn. Try again/);
    const { task, args, settings } = t.entries().at(-1) as unknown as { task: string; args: string[]; settings: { permissions: { allow: string[]; deny: string[] } } };
    assert.match(task, /A well under a tree/);
    assert.ok(args.includes("--input-format") && !args.includes("--model"), args.join(" "));
    assert.ok(!settings.permissions.allow.length && settings.permissions.deny.includes("command(*)"), "and it can do nothing else either");
});

test("an assistant has one drawn: the user sees it before it's behind their room", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), id = t.a.open({ name: "Garden", members: [boo] }), room = () => t.a.room(id);
    uses(t, boo, "change", { what: "Garden", to: { draw: words() } });
    assert.match((await told(t, "change")).text!, /^It's being drawn.*The user sees it then, and says whether it goes there\. You'll be told/);
    const q = await question(t, boo);
    assert.deepEqual([q.kind, q.what, q.detail, q.picture?.color, q.picture?.drawing.name, q.always], ["change", "Put this behind Garden", words(), room().color, "The pond", false]);
    assert.deepEqual([room().scene, room().drawn], ["square", []]);
    t.a.answer(boo, q.id, "no");
    await heard(t, /The user doesn't want what was drawn for the room "garden".*what they've seen is known/s);
    assert.deepEqual([room().scene, room().drawn], ["square", []]);
    // What should be different is about the one that they've just seen.
    uses(t, boo, "change", { what: "Garden", to: { draw: words({ name: "The pond by day", light: "day" }) } });
    const other = await question(t, boo);
    assert.match(t.entries("task").at(-1)!.got!, /<seen>\n\{"name":"The pond","light":"night"/);
    t.a.answer(boo, other.id, "yes");
    await heard(t, /The user agreed: what was drawn is now behind the room "garden"/);
    assert.deepEqual([room().scene, room().drawn.map((d) => d.name)], [other.picture!.drawing.id, ["The pond by day"]]);
    assert.deepEqual(t.lines(boo).filter((l) => l.asked).map((l) => [l.asked!.what, l.asked!.answer]), [["Put this behind Garden", "no"], ["Put this behind Garden", "yes"]]);
    // Those that were drawn for a room are among its pictures: that only changes how it looks.
    uses(t, boo, "change", { what: "Garden", to: { scene: "quay" } });
    await until(() => room().scene === "quay");
    uses(t, boo, "look_up", { what: "Garden" });
    assert.match((await told(t, "look_up")).text!, new RegExp(`- scene \\(.*${other.picture!.drawing.id} \\(The pond by day\\)\\): "quay"[\\s\\S]*- draw \\(`));
    uses(t, boo, "change", { what: "Garden", to: { scene: other.picture!.drawing.id } });
    await until(() => room().scene === other.picture!.drawing.id);
    assert.equal(t.lines(boo).at(-1)!.asked!.detail, "Picture: The pond by day");
    // What makes no sense is said to it at once, and what couldn't be drawn once that's known.
    for (const [n, to, says] of [[5, { draw: " " }, /Say in draw/], [6, { draw: "x", scene: "quay" }, /Either scene.*or draw/], [7, { draw: "nothing that can be drawn" }, /being drawn/]] as const) { uses(t, boo, "change", { what: "Garden", to }); assert.match((await told(t, "change", n)).text!, says); }
    await heard(t, /What you asked to have drawn for the room "garden" couldn't be: What came back can't be drawn/);
    assert.equal(t.a.live(boo).ask, null);
});

test("with nothing asked, or nobody to ask any more, and for a room that's made with it", async () => {
    await using t = await agora({ env: { PRETEND_THINKS: "700" } });
    const boo = t.a.hatch({ name: "Boo", permissions: "never" }), id = t.a.open({ name: "Garden" }), room = (of = id) => t.a.room(of);
    // (the user has accepted that it asks nothing: it goes there, and they can see in its conversation that it did)
    uses(t, boo, "change", { what: "Garden", to: { draw: words() } });
    t.a.answer(boo, (await question(t, boo)).id, "yes");
    assert.match((await told(t, "change")).text!, /It goes there by itself/);
    await heard(t, /What you asked to have drawn is behind the room "garden" now/);
    assert.deepEqual([room().drawn.map((d) => d.name), room().scene, t.lines(boo).at(-1)!.asked!.answer], [["The pond"], room().drawn[0]!.id, "unasked"]);
    // Asleep before it's drawn: it isn't lost.
    const pip = t.a.hatch({ name: "Pip" });
    uses(t, pip, "change", { what: "Garden", to: { draw: words({ name: "Another pond" }) } });
    await until(() => t.entries("Pip").some((e) => e.tool === "change"));
    t.a.stop(pip);
    await until(() => t.lines(pip).some((l) => /“Another pond” is drawn\. It's among the pictures of Garden, in its settings\./.test(l.text)));
    assert.deepEqual([room().drawn.map((d) => d.name), room().scene], [["The pond", "Another pond"], room().drawn[0]!.id]);
    // A room that comes with one: the user has read what it'll be, and has nothing more to say.
    const obol = t.a.hatch({ name: "Obol" });
    uses(t, obol, "make_room", { name: "Kitchen", members: ["obol"], more: { draw: words({ name: "The kitchen" }), view: "place" } });
    const q = await question(t, obol);
    assert.deepEqual([q.what, q.detail], ["Make a room, Kitchen", `With you and Obol\nWhat's behind it, once it's drawn: ${words({ name: "The kitchen" })}`]);
    t.a.answer(obol, q.id, "yes");
    await until(() => t.a.allRooms().length === 2);
    assert.deepEqual([room("kitchen").scene, room("kitchen").view], ["square", "place"]);
    await until(() => room("kitchen").scene === room("kitchen").drawn[0]?.id);
    assert.equal(t.a.live(obol).ask, null);
});

test("a room keeps what was drawn for it, and one from before has nothing", async () => {
    await using t = await agora();
    const id = t.a.open({ name: "Garden" }), file = path.join(t.home, "rooms", id, "room.json"), room = (a = t.a) => a.snapshot().rooms.find((r) => r.id === id)!, d = pond();
    assert.deepEqual(room().drawn, []);
    t.a.changeRoom(id, { scene: d.id, drawn: [d, { id: "drawn-zzzz", evil: true } as never] });
    assert.deepEqual([room().scene, room().drawn], [d.id, [d]]);
    await using after = await t.again();
    assert.deepEqual([room(after.a).scene, room(after.a).drawn], [d.id, [d]], "it's still there tomorrow");
    // The last ones are kept, and the one it has.
    const more = Array.from({ length: KEPT + 2 }, (_, i) => pond({ name: `Pond ${i}` }));
    after.a.changeRoom(id, { drawn: [d, ...more] });
    assert.deepEqual(room(after.a).drawn.map((x) => x.name), ["The pond", ...more.slice(-KEPT + 1).map((x) => x.name)]);
    assert.deepEqual(kept([d, ...more], "square").map((x) => x.name), more.slice(-KEPT).map((x) => x.name));
    // Somebody wrote in its file, or it's one from before there were any.
    const has = JSON.parse(fs.readFileSync(file, "utf8")) as Record<string, unknown>;
    fs.writeFileSync(file, JSON.stringify({ ...has, drawn: ["what?", { ...d, things: "none", far: 4 }, 7] }));
    await using odd = await after.again();
    assert.deepEqual(room(odd.a).drawn.map((x) => [x.name, x.things, x.far]), [["The pond", [], []]]);
    const { drawn: _, ...before } = has;
    fs.writeFileSync(file, JSON.stringify({ ...before, scene: "square" }));
    await using old = await odd.again();
    assert.deepEqual([room(old.a).drawn, room(old.a).scene], [[], "square"]);
});

});
