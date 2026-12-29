// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Bodies and places that extensions bring: how they're read, what's said when something's wrong with them, and what becomes of
// those who have one when it's gone.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { suite, test } from "node:test";
import { mascot, place } from "../src/core/mascots.ts";
import { guide } from "../src/core/drawing.ts";
import { BODIES, freshBody } from "../src/shared/looks.ts";
import { FARS, PIECES } from "../src/shared/scene.ts";
import { agora, extension, folder, fromGuide, remove, until } from "./help.ts";

type T = Awaited<ReturnType<typeof agora>>;
const is = (t: T, id: string) => t.a.extensions.list().find((x) => x.id === id);
const uses = (t: T, id: string, tool: string, args: object): void => t.a.write(id, `!tool ${tool} ${JSON.stringify(args)}`);
const told = (t: T, who: string, tool: string, n = 1) => until(() => t.entries(who).filter((e) => e.tool === tool)[n - 1]);
/** It's there, and the user has said yes. */
async function added(t: T, id: string): Promise<void> { fromGuide(t.home, id); const x = await until(() => is(t, id)); assert.equal(x.wrong, null); assert.deepEqual(x.wants, [], "there's nothing to agree to"); t.a.turnExtension(id, true); }
/** The smallest there is. */
const BLOB = { name: "Blob", colors: { B: "#6DB594" }, views: { front: { rows: [".BBBBBBBBBBBB.", ...Array.from({ length: 12 }, () => "BBBBBBBBBBBBBB"), ".BBBBBBBBBBBB."], eyes: [[4.5, 6], [9.5, 6]] } } };

suite("mascots", { concurrency: 4 }, () => {

test("the fox of the guide is worn when the user has said yes, and still theirs when it's off", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo", species: "inky", coat: "royal" });
    fromGuide(t.home, "woodland");
    await until(() => is(t, "woodland"));
    uses(t, boo, "change", { what: "you", to: { species: "Fox" } });
    assert.match((await told(t, "Boo", "change")).text!, /species.*(Cat|mochi)/s, "it isn't one of them yet");
    t.a.turnExtension("woodland", true);
    // by what it's called, as the user would say it, and it comes in the first of its colours
    uses(t, boo, "change", { what: "you", to: { species: "fox" } });
    await until(() => t.a.get(boo).species === "x:woodland:fox");
    assert.equal(t.a.get(boo).coat, "red");
    uses(t, boo, "change", { what: "you", to: { coat: "arctic" } });
    await until(() => t.a.get(boo).coat === "arctic");
    uses(t, boo, "look_up", { what: "you" });
    assert.match((await told(t, "Boo", "look_up")).text!, /Fox/);
    const pip = t.a.hatch({ name: "Pip", species: "x:woodland:fox", coat: "arctic" });
    // (its card says so for as long as it's theirs, whatever happens to the extension)
    t.a.turnExtension("woodland", false);
    t.a.change(pip, { job: "Dinner" });
    await using again = await t.again();
    assert.deepEqual([boo, pip].map((id) => [again.a.get(id).species, again.a.get(id).coat]), [["x:woodland:fox", "arctic"], ["x:woodland:fox", "arctic"]]);
    assert.equal(again.a.snapshot().looks[0]!.on, false);
    again.a.turnExtension("woodland", true);
    assert.deepEqual(again.a.snapshot().looks.map((l) => [l.of, l.on, l.mascots.map((m) => [m.id, m.name, Object.entries(m.coats).map(([k, c]) => [k, c.accent])])]), [["woodland", true, [["x:woodland:fox", "Fox", [["red", "#E07B39"], ["arctic", "#7F9BC0"]]]]]]);
});

test("a room keeps the place it has taken, whatever becomes of the extension", async () => {
    await using t = await agora();
    await added(t, "outdoors");
    const boo = t.a.hatch({ name: "Boo" }), garden = t.a.open({ name: "Garden", members: [boo] });
    uses(t, boo, "change", { what: "Garden", to: { scene: "The clearing" } });
    await until(() => t.a.room(garden).scene !== "square");
    const r = t.a.room(garden), was = structuredClone(r.drawn);
    assert.deepEqual([was.length, was[0]!.id, was[0]!.name, was[0]!.things.length, Object.keys(was[0]!.own)], [1, r.scene, "The clearing", 5, ["stump"]]);
    // changed: that's for whoever takes it from now on
    const file = path.join(t.home, "extensions/outdoors/clearing.json"), now = JSON.parse(fs.readFileSync(file, "utf8"));
    fs.writeFileSync(file, JSON.stringify({ ...now, light: "night" }));
    await until(() => t.a.extensions.places[0]!.light === "night");
    assert.deepEqual(t.a.room(garden).drawn, was);
    await remove(path.join(t.home, "extensions/outdoors"));
    await until(() => !is(t, "outdoors"));
    t.a.changeRoom(garden, { about: "Plants" });
    await using again = await t.again();
    assert.deepEqual([again.a.room(garden).scene, again.a.room(garden).drawn], [r.scene, was]);
});

test("all that's wrong with one is said at once, to whoever makes it", async () => {
    const dir = folder();
    try {
        const save = (name: string, what: unknown): string => { fs.writeFileSync(path.join(dir, name), typeof what === "string" ? what : JSON.stringify(what)); return name; }, tries = (read: () => unknown): string[] => { try { read(); } catch (e) { return (e as Error).message.split("\n"); } return []; };
        const wrong = (what: unknown, name = "blob.json") => tries(() => mascot(dir, "x", save(name, what))), front = BLOB.views.front;
        assert.deepEqual(wrong(BLOB), []);
        const m = mascot(dir, "x", "blob.json");
        assert.deepEqual([m.id, m.name, m.desk, m.coats], ["x:x:blob", "Blob", [0, 0], { usual: { accent: "#6DB594" } }]);
        const all = wrong({ ...BLOB, colors: { B: "green", Z: "#000000" }, desk: [100, 0], accent: "blue", views: { front: { ...front, rows: [...front.rows, "BBQ"], eyes: undefined } } });
        for (const what of [/colors\."B"/, /colors\."Z"/, /"desk"/, /"accent" is "blue"/, /"Q"/, /eyes is missing/]) assert.ok(all.some((l) => what.test(l)), `${what} in ${all.join("\n")}`);
        assert.ok(all.every((l) => l.startsWith("blob.json: ")), all.join("\n"));
        assert.match(wrong({ ...BLOB, coats: { red: { colors: { B: "red" } } } })[0]!, /^blob\.json: coats\."red": colors\."B"/);
        assert.match(wrong({ ...BLOB, coats: {} })[0]!, /"coats" are the colours it comes in/);
        assert.match(wrong({ ...BLOB, coats: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [`c${"abcdefghi"[i]}`, {}])) })[0]!, /8 at most/);
        assert.match(wrong(BLOB, "My Blob.json")[0]!, /small letters/);
        assert.match(wrong("{ not json")[0]!, /^blob\.json can't be read/);
        assert.match(wrong("[]")[0]!, /should be an object/);
        assert.match(wrong({ ...BLOB, description: "x".repeat(90_000) })[0]!, /characters long; at most/);
        assert.match(wrong({ ...BLOB, views: {} })[0]!, /front/);
        assert.match(tries(() => place(dir, save("nothing.json", { name: "Nothing" })))[0]!, /^nothing\.json: there's nothing in it/);
        assert.equal(place(dir, save("the-old_mill.json", { where: "outside", ground: { is: "grass" } })).drawing.name, "the old mill", "it's called as its file, when it doesn't say");
    } finally { await remove(dir); }
    // and in Agorable, where it's found out while it's being saved
    await using t = await agora();
    extension(t.home, "blobs", { "extension.json": { name: "Blobs", mascots: ["blob.json"] }, "blob.json": { ...BLOB, colors: {} } });
    assert.match((await until(() => is(t, "blobs"))).wrong!, /^blob\.json: colors\."B" is missing/);
    extension(t.home, "blobs", { "blob.json": BLOB });
    await until(() => !is(t, "blobs")!.wrong);
    for (const [what, why] of [[["../blob.json"], /in its own folder/], [["other.json"], /no such file/], ["blob.json", /is a list of texts/], [Array.from({ length: 25 }, (_, i) => `${i}.json`), /room for 24/], [[], /adds nothing/]] as const) {
        extension(t.home, "blobs", { "extension.json": { name: "Blobs", mascots: what } });
        await until(() => why.test(is(t, "blobs")!.wrong ?? ""));
    }
});

test("they're told when they change, and not each time something else does", async () => {
    await using t = await agora();
    const looks = (): number => t.news.filter((n) => n.type === "looks").length;
    await added(t, "woodland");
    const had = looks();
    assert.ok(had >= 2, "there, then on");
    // (what's said of it comes first: whoever hears that an extension is there can already see what it brings)
    const order = t.news.filter((n) => n.type === "looks" || (n.type === "extensions" && n.extensions.length)).map((n) => n.type);
    assert.equal(order[0], "looks");
    extension(t.home, "tides", { "extension.json": { name: "Tides", page: "page.html" }, "page.html": "<h1>Tides</h1>" });
    await until(() => is(t, "tides"));
    t.a.turnExtension("tides", true);
    assert.equal(looks(), had);
    const file = path.join(t.home, "extensions/woodland/fox.json");
    fs.writeFileSync(file, fs.readFileSync(file, "utf8").replace('"name": "Fox"', '"name": "Vixen"'));
    await until(() => looks() === had + 1);
    assert.equal(t.a.bodies["x:woodland:fox"]!.name, "Vixen");
    await remove(path.join(t.home, "extensions/woodland"));
    await until(() => looks() === had + 2);
    assert.deepEqual(t.a.snapshot().looks, []);
});

test("somebody new can get one that an extension brings, and one that's only for some is found by its name", async () => {
    await using t = await agora();
    await added(t, "woodland");
    // (all the others are taken)
    const taken = Object.entries(BODIES).flatMap(([species, b]) => b.coats.map((coat) => ({ species, coat })));
    assert.equal(freshBody("claude", taken, t.a.bodies).species, "x:woodland:fox");
    assert.notEqual(freshBody("claude", taken).species, "x:woodland:fox");
    // the one that's only Claude's is found by its name too, with the colour it comes in
    const boo = t.a.hatch({ name: "Boo", species: "inky" });
    uses(t, boo, "change", { what: "you", to: { species: "Clawd" } });
    await until(() => t.a.get(boo).species === "clawd");
    assert.equal(t.a.get(boo).coat, "terracotta");
});

test("the guides are there, next to the first one, and nobody takes them for an extension", async () => {
    await using t = await agora();
    const at = (f: string): string => path.join(t.home, "extensions", f), said = fs.readFileSync(at("GUIDE.md"), "utf8");
    for (const f of ["MASCOTS.md", "PLACES.md"]) { assert.ok(fs.existsSync(at(f)), f); assert.ok(said.includes(`\`${f}\``), `${f} is in the first one`); }
    // what can be drawn is all in there: it's the same text as for whatever draws one for the user
    for (const name of Object.keys(PIECES)) assert.ok(guide().includes(`\n- ${name}: `), name);
    for (const name of FARS) assert.ok(guide().includes(`"${name}"`), name);
    fs.appendFileSync(at("MASCOTS.md"), "\n");
    fs.appendFileSync(at("PLACES.md"), "\n");
    await new Promise((r) => setTimeout(r, 700));
    assert.deepEqual(t.a.extensions.list(), []);
});

});
