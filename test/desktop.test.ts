// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Who's out on the desktop, by hand or by asking; and the keys that ask something from any program.

import assert from "node:assert/strict";
import { suite, test } from "node:test";
import { beside, onScreen, over, roomFor } from "../src/app/room.ts";
import { keysOf, pressed, written } from "../src/shared/keys.ts";
import { agora, until } from "./help.ts";

suite("desktop", { concurrency: 4 }, () => {

test("somebody goes out, stays where it's put, and is still there the next day", async () => {
    const before = await agora(), boo = before.a.hatch({ name: "Boo" }), pip = before.a.hatch({ name: "Pip" }), heard: unknown[] = [];
    before.a.on((n) => { if (n.type === "out") heard.push(n.out); });
    const where = `chat:${before.a.begins("What's the time in Lima?")}`;
    before.a.takeOut(boo);
    before.a.takeOut(boo, { x: 100.4, y: 200.6 });
    // (it's there already: without a place, that changes nothing)
    before.a.takeOut(boo);
    before.a.takeOut(where, { x: -300, y: 50 });
    before.a.takeOut(pip);
    before.a.callBack(pip);
    before.a.callBack(pip);
    assert.deepEqual(heard, [{ boo: null }, { boo: { x: 100, y: 201 } }, { boo: { x: 100, y: 201 }, [where]: { x: -300, y: 50 } }, { boo: { x: 100, y: 201 }, [where]: { x: -300, y: 50 }, pip: null }, { boo: { x: 100, y: 201 }, [where]: { x: -300, y: 50 } }]);
    assert.throws(() => before.a.takeOut("nobody"), /nobody/);
    assert.throws(() => before.a.takeOut("room:square"));
    await until(() => before.lines(where).some((l) => l.from === "it" && !l.onTheWay));
    await using t = await before.again();
    assert.deepEqual(t.a.snapshot().out, { boo: { x: 100, y: 201 }, [where]: { x: -300, y: 50 } });
    // whoever is gone isn't out there either
    await t.a.letGo("boo");
    await t.a.dropChat(where.slice(5));
    assert.deepEqual(t.a.out, {});
});

test("one that only comes to say something isn't out there for good, unless it's told to stay", async () => {
    const before = await agora(), boo = before.a.hatch({ name: "Boo" }), pip = before.a.hatch({ name: "Pip" });
    before.a.takeOut(boo, { x: 10, y: 20 }, true);
    before.a.takeOut(pip, { x: 90, y: 20 }, true);
    assert.deepEqual(before.a.out, { boo: { x: 10, y: 20, visit: true }, pip: { x: 90, y: 20, visit: true } });
    before.a.takeOut(pip);
    assert.deepEqual(before.a.out.pip, { x: 90, y: 20 }, "where it is");
    before.a.takeOut(boo, { x: 50, y: 20 }, true);
    await using t = await before.again();
    assert.deepEqual(t.a.out, { pip: { x: 90, y: 20 } });
});

test("an assistant comes out when it's asked to, and goes home", async () => {
    await using t = await agora();
    const boo = t.a.hatch({ name: "Boo" }), pip = t.a.hatch({ name: "Pip" });
    t.a.write(boo, '!tool change {"what":"you","to":{"out":true}}');
    await until(() => boo in t.a.out);
    t.a.write(boo, '!tool look_up {"what":"you"}');
    assert.match((await until(() => t.entries("Boo").find((e) => e.tool === "look_up"))).text!, /- out \(whether it's out on the user's desktop.*\): true/);
    // (nobody has to be asked, not for somebody else either; and it's said in the conversation)
    t.a.write(boo, '!tool change {"what":"pip","to":{"out":"true"}}');
    await until(() => pip in t.a.out);
    t.a.write(boo, '!tool change {"what":"you","to":{"out":false}}');
    await until(() => !(boo in t.a.out));
    assert.deepEqual(t.lines(boo).filter((l) => l.asked).map((l) => [l.asked!.what, l.asked!.answer]), [["Take Boo out on the desktop", "unasked"], ["Take Pip out on the desktop", "unasked"], ["Call Boo back into the window", "unasked"]]);
    // with something else that has to be asked, all of it waits for the answer
    t.a.write(boo, '!tool change {"what":"pip","to":{"out":false,"job":"Plants"}}');
    const q = (await until(() => t.a.live(boo).ask))!;
    assert.deepEqual([q.what, q.change], ["Change Pip's card", { before: "Job: nothing\nWhere it is: on the desktop", after: "Job: Plants\nWhere it is: in the window" }]);
    assert.ok(pip in t.a.out);
    t.a.answer(boo, q.id, "yes");
    await until(() => !(pip in t.a.out) && t.a.get(pip).job === "Plants");
});

test("the keys that ask from anywhere can be changed, by asking too", async () => {
    await using t = await agora();
    assert.deepEqual([t.a.settings.askKeys, t.a.settings.size], ["Ctrl+Space", 3]);
    const boo = t.a.hatch({ name: "Boo" });
    t.a.write(boo, '!tool change {"what":"settings","to":{"size":4}}');
    await until(() => t.a.settings.size === 4);
    t.a.write(boo, '!tool change {"what":"settings","to":{"askKeys":"alt space"}}');
    const q = (await until(() => t.a.live(boo).ask))!;
    assert.deepEqual(q.change, { before: "Ask from anywhere: Ctrl Space", after: "Ask from anywhere: Alt Space" });
    t.a.answer(boo, q.id, "yes");
    await until(() => t.a.settings.askKeys === "Alt+Space");
    t.a.write(boo, '!tool change {"what":"settings","to":{"askKeys":"q"}}');
    assert.match((await until(() => t.entries("Boo").filter((e) => e.tool === "change")[2])).text!, /askKeys: it's a key with Ctrl, Alt or Super held/);
});

test("room for one more, and for a conversation next to it", () => {
    const screen = { x: 0, y: 0, width: 1920, height: 1040 }, me = { half: 36, tall: 90 }, stands = (p: { x: number; y: number }) => ({ ...me, ...p });
    const first = roomFor(screen, me, []), second = roomFor(screen, me, [stands(first)]), third = roomFor(screen, me, [stands(first), stands(second)]);
    // (along the bottom, from the right, and each with room to speak)
    assert.ok(first.x > 1840 && first.y > 1020);
    for (const [a, b] of [[first, second], [second, third]] as const) assert.ok(a.x - b.x >= 200 && Math.abs(a.y - b.y) < 30, JSON.stringify([a, b]));
    // not over the window, as long as there's room beside it
    const window = { x: 700, y: 100, width: 1220, height: 940 }, away = roomFor(screen, me, [], window);
    assert.ok(away.x < 700, JSON.stringify(away));
    // near where the last one was put
    assert.deepEqual(roomFor(screen, me, [], null, { x: 400, y: 500 }).y, 500);
    // (also when that was right at the top)
    for (const top of [100, 160]) { const p = roomFor(screen, me, [stands({ x: 900, y: top })], null, { x: 900, y: top }); assert.ok(Math.abs(p.x - 900) > 2 * me.half || Math.abs(p.y - top) > me.tall, JSON.stringify(p)); }
    // on a screen that's still there, and whole
    assert.deepEqual(onScreen([screen, { x: 1920, y: 0, width: 1280, height: 1000 }], { x: 5000, y: -40 }, me), { x: 1920 + 1280 - 36, y: 94 });
    assert.deepEqual(onScreen([screen], { x: 700, y: 500 }, me), { x: 700, y: 500 });
    const size = { width: 400, height: 480 };
    assert.deepEqual(beside(screen, stands({ x: 900, y: 1000 }), size), { x: 700, y: 1000 - 90 - 14 - 480, ...size, grows: "up" });
    assert.deepEqual(beside(screen, stands({ x: 1880, y: 1000 }), size), { x: 1920 - 408, y: 416, ...size, grows: "up" });
    assert.deepEqual(beside(screen, stands({ x: 900, y: 200 }), size), { x: 952, y: 110, ...size, grows: "down" });
    for (let x = 40; x < 1900; x += 60) for (let y = 100; y < 1040; y += 60) { const r = beside(screen, stands({ x, y }), size); assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.width <= 1920 && r.y + r.height <= 1040 && (r.x + r.width <= x - 36 || r.x >= x + 36 || r.y + r.height <= y - 90), JSON.stringify([x, y, r])); }
});

test("what opens over an icon next to the clock is on the screen, wherever the bar is", () => {
    const size = { width: 320, height: 420 }, at = (x: number, y: number) => ({ x, y, width: 24, height: 24 });
    // under everything, over everything, and at the right: the bar isn't a part of the area
    assert.deepEqual(over({ x: 0, y: 0, width: 1920, height: 1032 }, at(1700, 1044), size), { x: 1552, y: 604, ...size });
    assert.deepEqual(over({ x: 0, y: 0, width: 1920, height: 1032 }, at(1890, 1044), size), { x: 1592, y: 604, ...size });
    assert.deepEqual(over({ x: 0, y: 24, width: 1440, height: 876 }, at(1100, 0), size), { x: 952, y: 32, ...size });
    assert.deepEqual(over({ x: 1920, y: 0, width: 1858, height: 1080 }, at(3800, 900), size), { x: 3450, y: 472, ...size });
});

test("keys, however they're written, and as they're pressed", () => {
    assert.deepEqual(["ctrl+space", "Space + CONTROL", "shift alt k", "cmd+shift+p", "F9", "Win+Alt+E", "ctrl+,"].map(keysOf), ["Ctrl+Space", "Ctrl+Space", "Alt+Shift+K", "Super+Shift+P", "F9", "Super+Alt+E", "Ctrl+,"]);
    for (const not of ["", "k", "Shift+K", "ctrl", "ctrl+alt", "ctrl+a+b", "ctrl+banana", "Enter"]) assert.equal(keysOf(not), null, not);
    const held = { ctrlKey: false, altKey: false, shiftKey: false, metaKey: false };
    assert.equal(pressed({ ...held, code: "Space", key: " ", ctrlKey: true }), "Ctrl+Space");
    assert.equal(pressed({ ...held, code: "ControlLeft", key: "Control", ctrlKey: true }), null);
    assert.equal(pressed({ ...held, code: "KeyQ", key: "a", ctrlKey: true, altKey: true }), "Ctrl+Alt+A");
    assert.equal(pressed({ ...held, code: "Digit5", key: "%", ctrlKey: true, shiftKey: true }), "Ctrl+Shift+5");
    assert.equal(pressed({ ...held, code: "KeyK", key: "k" }), null);
    assert.deepEqual([written("Super+Shift+K"), written("Ctrl+Space", true), written("")], ["Win Shift K", "⌃ Space", ""]);
});

});
