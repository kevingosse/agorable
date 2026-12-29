// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// For the program of an extension, when it's written for Node: const agorable = require(process.env.AGORABLE_LIB). It only
// reads and writes the lines of JSON that GUIDE.md describes, and another language does the same without it.
"use strict";

// (that's how Agorable runs this. What the program starts itself has nothing to do with it)
delete process.env.ELECTRON_RUN_AS_NODE;

// (what's written with console.log goes to its log: the output is for the messages)
const out = process.stdout.write.bind(process.stdout), send = (m) => { out(`${JSON.stringify(m)}\n`); };
console.log = console.info = (...all) => console.error(...all);

const answers = new Map(), tools = new Map(), ears = new Map(), waiting = new Map();
let n = 0, stopping = false, finds = null;
const call = (what, args = {}) => new Promise((done, fail) => { const id = `c${++n}`; waiting.set(id, { done, fail }); send({ call: what, args, id }); });
const say = (err) => (err && err.message) || String(err);

async function stop() {
    if (stopping) return;
    stopping = true;
    for (const fn of ears.get("stop") ?? []) try { await fn(); } catch (err) { console.error(err); }
    process.exit(0);
}
function got(m) {
    if (m.stop) return void stop();
    if (m.event) { for (const fn of ears.get(m.event) ?? []) try { fn(m.data); } catch (err) { console.error(err); } return; }
    if (m.ask !== undefined || m.tool !== undefined || m.find !== undefined) {
        const what = m.ask ?? m.tool ?? "find", [fn, ...args] = m.ask !== undefined ? [answers.get(what), m.data] : m.tool !== undefined ? [tools.get(what), m.args, m.who] : [finds, m.find];
        // (each on its own: one that takes a minute doesn't keep the others waiting)
        return void Promise.resolve().then(() => { if (!fn) throw new Error(`Nothing answers "${what}".`); return fn(...args); })
            .then((answer) => send({ id: m.id, answer: answer ?? null }), (err) => { console.error(err); send({ id: m.id, error: say(err) }); });
    }
    const w = waiting.get(m.id);
    if (!w) return;
    waiting.delete(m.id);
    if (m.error !== undefined) w.fail(new Error(m.error)); else w.done(m.answer);
}
let text = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => { text += d; const all = text.split("\n"); text = all.pop(); for (const l of all) if (l) got(JSON.parse(l)); });
process.stdin.on("end", () => void stop());   // (Agorable is gone, however that happened)

module.exports = {
    /** The folder for what it keeps. */
    data: process.env.AGORABLE_DATA,
    answers: (all) => { for (const [what, fn] of Object.entries(all)) answers.set(what, fn); },
    tools: (all) => { for (const [what, fn] of Object.entries(all)) tools.set(what, fn); },
    finds: (fn) => { finds = fn; },
    on: (event, fn) => { ears.set(event, [...(ears.get(event) ?? []), fn]); },
    tell: (what, data) => send({ tell: what, data }),
    count: (many) => send({ count: many }),
    rows: (all) => send({ rows: all }),
    clock: (what) => send({ clock: what }),
    busy: (what) => send({ busy: what || null }),
    store: { get: (key, otherwise = null) => call("store.get", { key }).then((v) => v ?? otherwise), set: (key, value) => call("store.set", { key, value }) },
    people: () => call("people"),
    rooms: () => call("rooms"),
    read: (room, more = {}) => call("read", { room, ...more }).then((r) => r.messages),
    talk: (who, more = {}) => call("talk", { who, ...more }).then((r) => r.messages),
    post: (room, words, more = {}) => call("post", { room, text: words, ...more }),
    send: (to, words, more = {}) => call("send", { to, text: words, ...more }),
    wake: (to, words) => call("wake", { to, text: words }),
    sleep: (to) => call("sleep", { to }),
    stop: (to) => call("stop", { to }),
    room: (name, more = {}) => call("room", { name, ...more }),
    notify: (words, more = {}) => call("notify", { text: words, ...more }),
    task: (words, more = {}) => call("task", { text: words, ...more }).then((r) => r.text),
};
