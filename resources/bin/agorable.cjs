// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The "agorable" command. In an assistant's terminal it speaks as that assistant: Agorable gave that terminal an address and
// a key. Anywhere else it finds the way in through a file that's there while Agorable runs, and speaks under the name it's
// given. It needs nothing but Node, and Agorable itself is one (ELECTRON_RUN_AS_NODE).
"use strict";

const fs = require("node:fs"), http = require("node:http"), os = require("node:os"), path = require("node:path");

const HELP = `agorable: talk with the assistants in Agorable, from a script or a terminal.

  people                         who's there, and who's awake
  rooms                          the rooms, who's in them, and the number of their last message
  read <room>                    the last messages. --from <number>, --last <how many>
  search <words>                 what was said with those words in it, in the rooms. --in <room>: only there. In an
                                 assistant's terminal: also with the user; and --all: everywhere, once the user agrees
  post <room> <text>             speaks in a room. --seen <number>: not if somebody spoke since that one
  send <who> <text>              writes to an assistant. --read [seconds]: waits until it has read it
  wake <who> [text]              wakes an assistant up, with that to read. If it's awake already, nothing happens
  sleep [who]                    lets it write down what matters and go to sleep. In its own terminal: itself
  stop <who>                     puts it to sleep at once
  room <name>                    makes a room, or changes it. --about <text>, --members a,b, --add a, --remove b
  follow                         what's said as it's said, one line of JSON for each. --rooms a,b (or all),
                                 --after <room>=<number> to begin with what was missed, --people for who does what
  notify <text>                  tells the user something. --title <text>, --to <room or assistant>
  open [who or which room] [text]   brings the window up, with that in the box for the user to send, or not
  extensions                     what was added to Agorable, and whether it's on
  look <extension>               takes a picture of it. --place page, view, glance, panel, line, card or attach, or the file
                                 of a mascot or a place that it brings, --dark, --width, --height
                                 --draws <its file> --data <JSON>: what an answer looks like, in a conversation
  log <extension>                what went wrong with it lately
  offer <extension>              only in an assistant's terminal: shows it to the user, who decides
  ready                          says whether Agorable runs
  restart                        starts it again. Whoever's awake goes on meanwhile
  say <text>                     only in an assistant's terminal: to the user, in their conversation

In an assistant's terminal, the user is asked before a room changes, somebody else is put to sleep, or it's restarted.

  --as <name>        who's speaking, outside of an assistant's terminal (or AGORABLE_AS)
  --file <path>      goes with what's said. More than once for several
  --mood <mood>      with say and post, in an assistant's terminal: what's on its face there. It's one of happy, laugh,
                     excited, love, proud, smug, wink, thinking, curious, idea, confused, surprised, concerned, sad, shy,
                     determined, cool
  --json             the answer as JSON
  --wait [seconds]   if Agorable doesn't run, waits until it does. With follow: also comes back after a restart
  --home <folder>    another Agorable than the usual one (or AGORABLE_HOME)
  -                  instead of a text: it's read from the standard input. For whatever a script didn't write itself
                     that's the only safe way: a terminal takes some signs in a text for commands of its own
  --                 what follows is text, even if it begins with a dash

It ends with 0 when that's done, 1 when it isn't, 2 when the command makes no sense, and 3 when Agorable doesn't run.`;

const say = (text) => { fs.writeSync(1, `${text}\n`); };
const end = (code, text) => { if (text) try { fs.writeSync(code ? 2 : 1, `${text}\n`); } catch { /* nobody listens */ } process.exit(code); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- the command line ----------

const TAKES = ["as", "home", "from", "last", "seen", "mood", "about", "members", "add", "remove", "rooms", "title", "to", "place", "width", "height", "draws", "data", "in"], MANY = ["file", "after"], MAYBE = ["wait", "read"], ALONE = ["json", "people", "help", "dark", "all"];
function parse(args) {
    const words = [], o = { file: [], after: [] };
    for (let i = 0; i < args.length; i++) {
        const [, name, inline] = /^--([a-z]+)(?:=([\s\S]*))?$/.exec(args[i]) ?? [];
        if (args[i] === "--") { words.push(...args.slice(i + 1)); break; }
        if (args[i] === "-h") o.help = true;
        else if (!args[i].startsWith("--")) words.push(args[i]);
        else if (ALONE.includes(name)) o[name] = true;
        else if (MAYBE.includes(name)) o[name] = inline ?? (/^\d+$/.test(args[i + 1] ?? "") ? args[++i] : "");
        else if (TAKES.includes(name) || MANY.includes(name)) {
            const value = inline ?? args[++i];
            if (value === undefined) end(2, `--${name} needs something after it.`);
            if (MANY.includes(name)) o[name].push(value); else o[name] = value;
        } else end(2, `There's no option ${args[i]}. "agorable help" has them all.`);
    }
    return { words, o };
}

// ---------- the way in ----------

const { AGORABLE_URL, AGORABLE_KEY } = process.env, assistant = !!(AGORABLE_URL && AGORABLE_KEY);
function door(home) {
    if (assistant) return { url: AGORABLE_URL, key: AGORABLE_KEY };
    try { return JSON.parse(fs.readFileSync(path.join(home, "door.json"), "utf8")); } catch { return null; }
}
/** hear: gets each line as it comes. ms: how long it may take to say something. */
function ask(at, where, body, { hear, ms = 0 } = {}) {
    return new Promise((done, fail) => {
        const req = http.request(at.url + where, { method: "POST", headers: { Authorization: `Bearer ${at.key}`, "Content-Type": "application/json" } }, (res) => {
            let text = "";
            res.setEncoding("utf8");
            res.on("data", (d) => { text += d; if (hear) for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1)) if (i) hear(JSON.parse(text.slice(0, i))); });
            res.on("end", () => done({ status: res.statusCode, text })).on("error", fail);
        });
        if (ms) req.setTimeout(ms, () => req.destroy(new Error("it takes too long")));
        req.on("error", fail);
        req.end(JSON.stringify(body));
    });
}

// ---------- what it does ----------

async function hello() {
    // The first hook of a session, that can't be sent over HTTP. It brings the address of the session's inbox, that only its
    // hooks know. Whatever goes wrong here must not stop the session.
    let body = "", what = {};
    for await (const d of process.stdin) body += d;
    try { what = JSON.parse(body); } catch { /* the address is all that matters */ }
    if (assistant) await ask({ url: AGORABLE_URL, key: AGORABLE_KEY }, "/hook/SessionStart", { ...what, inbox: process.env.CLAUDE_CODE_MESSAGING_SOCKET, token: process.env.CLAUDE_CODE_MESSAGING_TOKEN }).catch(() => {});
}

async function hook(event) {
    // The same for the programs whose hooks are all commands. What's answered there goes back to them. If that goes wrong, they
    // go on as if nobody had said anything.
    let body = "", said = "{}";
    process.stdin.setEncoding("utf8");
    for await (const d of process.stdin) body += d;
    try { const r = await ask({ url: AGORABLE_URL, key: AGORABLE_KEY }, `/hook/${event}`, JSON.parse(body || "{}")); if (r.status === 200) said = r.text; } catch { /* as if there were none */ }
    process.stdout.write(said);
}

function tools(where = "/mcp") {
    // Agorable's tools, or those of a server that's somewhere else, for a program that only knows servers that it starts itself, and
    // that it speaks to on their input and output. Each line goes there, and what's answered comes back.
    const out = (text) => process.stdout.write(`${text.replace(/\r?\n/g, " ")}\n`), no = (id, message, code = -32000) => out(JSON.stringify({ jsonrpc: "2.0", id, error: { code, message } }));
    // (what it has to be told again each time. Newer ones want to read in there what's asked, as well)
    const again = {}, about = ({ method, params }) => { const v = params?._meta?.["io.modelcontextprotocol/protocolVersion"], name = params?.name ?? params?.uri; return v ? { "MCP-Protocol-Version": v, "Mcp-Method": method, ...(name && /^[\x21-\x7e]+$/.test(name) ? { "Mcp-Name": name } : {}) } : again; };
    const post = (line, m) => new Promise((done) => {
        let told = m.id === undefined || !m.method;
        const over = (why) => { if (!told) no(m.id, why); told = true; done(); };
        const req = http.request(AGORABLE_URL + where, { method: "POST", headers: { Authorization: `Bearer ${AGORABLE_KEY}`, "Content-Type": "application/json", Accept: "application/json, text/event-stream", ...about(m) } }, (res) => {
            const says = (text) => { let r; try { r = JSON.parse(text); } catch { return; } if (r.id === m.id && !r.method) told = true; if (m.method === "initialize" && r.result?.protocolVersion) again["MCP-Protocol-Version"] = r.result.protocolVersion; out(text); };
            let text = "", data = [];
            if (res.headers["mcp-session-id"]) again["Mcp-Session-Id"] = res.headers["mcp-session-id"];
            res.setEncoding("utf8");
            const comes = /text\/event-stream/.test(res.headers["content-type"] ?? ""), line = (l) => { if (!l) { if (data.length) says(data.join("\n")); data = []; } else if (l.startsWith("data:")) data.push(l.slice(5).replace(/^ /, "")); };
            res.on("data", (d) => { text += d; if (comes) for (let i; (i = text.indexOf("\n")) >= 0; text = text.slice(i + 1)) line(text.slice(0, i).replace(/\r$/, "")); });
            res.on("end", () => { if (comes) { line(text); line(""); } else if (text && res.statusCode !== 202) says(text); over([401, 404].includes(res.statusCode) ? "This session is over." : `It says no (${res.statusCode}).`); }).on("error", () => over("It stopped in the middle of its answer."));
        });
        req.on("error", (err) => over(err.message));
        req.end(line);
    });
    let before = Promise.resolve();
    require("node:readline").createInterface({ input: process.stdin }).on("line", (line) => {
        if (!line.trim()) return;
        let m;
        try { m = JSON.parse(line); } catch { return no(null, "That isn't JSON.", -32700); }
        // (what it only tells has to be there before what it asks next. Nothing else waits for anything)
        before = before.then(() => { const p = post(line, m); return m.id === undefined ? p : undefined; });
    }).on("close", () => { setTimeout(() => process.exit(0), 1000).unref(); });
}

async function server(id) {
    // One of the servers in the user's library, for the program that has it. It's started here, with the keys that only Agorable has: so
    // they're in none of that program's files. That program speaks to it, and nobody listens in between.
    const at = { url: AGORABLE_URL, key: AGORABLE_KEY }, where = `/mcp/${id}`, r = await ask(at, `${where}/starts`, {}), { wrong, far, file, args, as, env, cwd } = r.status === 200 ? JSON.parse(r.text) : { wrong: "This session is over." };
    if (wrong) end(1, wrong);
    if (far) return tools(where);
    const began = Date.now(), last = [], child = require("node:child_process").spawn(file, args, { cwd, env, stdio: ["inherit", "inherit", "pipe"], windowsHide: true, windowsVerbatimArguments: as });
    let isOver = false;
    const over = async (code, why) => { if (isOver) return; isOver = true; if (why) last.push(why); if ((code || why) && Date.now() - began < 60_000) await ask(at, `${where}/ended`, { code, last }, { ms: 2000 }).catch(() => {}); process.exit(code ?? 1); };
    child.stderr.on("data", (d) => { try { fs.writeSync(2, d); } catch { /* nobody listens */ } last.push(...String(d).split(/\r?\n/).filter((l) => l.trim())); last.splice(0, last.length - 40); });
    child.on("error", (err) => over(1, `It can't be started: ${err.message}`)).on("close", (code) => over(code))
        // (something that it has started may be there still, and then what it says never ends)
        .on("exit", (code) => setTimeout(over, 200, code));
    for (const s of ["SIGINT", "SIGTERM", "SIGHUP"]) process.on(s, () => child.kill(s));
}

async function main() {
    const { words: [command, ...words], o } = parse(process.argv.slice(2));
    if (command === "hello") return hello();
    if (command === "hook") return hook(words[0]);
    if (command === "mcp" && assistant) return words[0] ? server(words[0]) : tools();
    if (!command || command === "help" || o.help) return say(HELP);
    const home = path.resolve(o.home ?? process.env.AGORABLE_HOME ?? path.join(os.homedir(), "agorable"));
    if (assistant && (o.as || o.home)) end(1, "In an assistant's terminal, it's that assistant who speaks, and nobody else.");

    // what it's about
    const args = { as: o.as ?? process.env.AGORABLE_AS, files: o.file.map((f) => path.resolve(f)) };
    const first = { read: "room", post: "room", send: "to", wake: "to", start: "to", sleep: "to", stop: "to", room: "name", open: "to", look: "id", log: "id", offer: "id" }[command];
    if (first && words.length) args[first] = words.shift();
    if (first && args[first] === undefined && !["open", "sleep"].includes(command)) end(2, `agorable ${command} needs to know ${first === "room" ? "which room" : first === "name" ? "what it's called" : first === "id" ? "which extension" : "who"}.`);
    if (words.length === 1 && words[0] === "-") { let text = ""; process.stdin.setEncoding("utf8"); for await (const d of process.stdin) text += d; args.text = text; } else if (words.length) args.text = words.join(" ");
    for (const k of ["from", "last", "seen", "mood", "about", "members", "add", "remove", "title", "read", "place", "width", "height", "dark", "draws", "data"]) if (o[k] !== undefined) args[k] = o[k];
    if (o.to !== undefined && args.to === undefined) args.to = o.to;
    if (command === "search") { if (!args.text) end(2, "agorable search needs to know which words."); if (o.in !== undefined) args.room = o.in; if (o.all) args.all = true; }
    for (const k of ["from", "last", "seen", "width", "height"]) if (args[k] !== undefined && !/^\d+$/.test(args[k])) end(2, `--${k} takes a number.`);

    // whether it runs, or until it does. (When it's being replaced, or has crashed, there's still somebody who takes what's asked,
    // for the next one to answer. That may take a while, and only an assistant is sure to be waited for)
    const until = o.wait === undefined ? 0 : o.wait === "" ? Infinity : Date.now() + Number(o.wait) * 1000;
    const reach = async () => {
        for (;;) {
            const at = door(home);
            if (at) try { const r = await ask(at, "/do/ready", {}, { ms: assistant || until === Infinity ? 0 : until ? Math.max(1000, until - Date.now()) : 10_000 }); if (r.status === 200) return at; if (assistant) end(3, "This session is over."); } catch { /* it isn't there any more */ }
            if (Date.now() >= until) end(3, `Agorable isn't running${o.home || process.env.AGORABLE_HOME ? ` in ${home}` : ""}.`);
            await wait(400);
        }
    };
    let at = await reach();

    if (command === "follow") {
        const after = Object.fromEntries(o.after.map((x) => { const [, room, n] = /^(.+)=(\d+)$/.exec(x) ?? []; if (!room) end(2, "--after takes a room and a number: garden=120"); return [room, Number(n)]; }));
        for (;;) {
            let wrong = null;
            await ask(at, "/follow", { as: args.as, rooms: o.rooms === "all" ? "all" : (o.rooms ?? "").split(",").filter(Boolean), after, people: !!o.people }, { hear: (event) => {
                if (event.type === "error") { wrong = event.text; return; }
                // (what was read, to go on from there after a restart)
                if (event.type === "message") after[event.room] = event.n;
                if (event.type === "ready") for (const [room, n] of Object.entries(event.last)) after[room] ??= n;
                say(JSON.stringify(event));
            } }).then((r) => { if (r.status === 404) wrong = "An assistant hears what's said already."; }, () => {});
            if (wrong) end(1, wrong);
            if (o.wait === undefined) end(3, "Agorable was closed.");
            at = await reach();
        }
    }

    const r = await ask(at, `/do/${command === "start" ? "wake" : command}`, args).catch((err) => end(3, `Agorable didn't answer: ${err.message}`));
    if (r.status !== 200) end(1, `Agorable refused that (${r.status}).`);
    const { text, data, failed } = JSON.parse(r.text);
    if (o.json) { say(JSON.stringify({ ok: !failed, text, ...(data === undefined ? {} : { data }) })); process.exit(failed ? 1 : 0); }
    end(failed ? 1 : 0, text);
}
process.stdout.on("error", () => process.exit(0));   // (whoever was reading has enough)
main().catch((err) => end(1, err && err.message || String(err)));
