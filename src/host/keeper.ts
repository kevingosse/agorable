// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The keeper: a process that holds the terminals, and the programs that have none, and that's still there when Agorable went away
// without having been quit, because a newer version takes its place or because it crashed. Whoever runs in here goes on, and doesn't
// notice. What they ask Agorable waits, and the next one finds them all here, with what the last one has noted about them. If none
// comes for a few minutes, they all end, as when Agorable is quit.
//
// That's also why programs only know this one's address: it's the same before and after.
//
// It may be of another version than the Agorable that it works with. So there's as little in here as possible, and it understands
// nothing of what it keeps or passes on. (Except for what a server is asked to do: see lost)

import * as fs from "node:fs";
import * as http from "node:http";
import * as net from "node:net";
import { write } from "../core/files.ts";
import { doorIn } from "../core/keeper.ts";
import { byLine } from "../core/running.ts";
import { SPEAKS } from "../core/terminals.ts";
import type { FromHost, Over, ToHost } from "../core/terminals.ts";
import { bare } from "./bare.ts";
import { host } from "./pty.ts";

/** file: where it's written down how to get in here. ms: how long it stays when nobody's there. */
const [file = "", ms = "300000"] = process.argv.slice(2);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const door = doorIn(file) ?? process.exit();

// ---------- the terminals, and those that have none ----------

/** Agorable, while it's there. */
let core: net.Socket | null = null, url = "", late: NodeJS.Timeout | undefined;
const titles = new Map<string, string>(), notes = new Map<string, string>(), troubles: string[] = [];
/** What has ended, for as long as there's a note about it: whoever was told may have crashed before that made a difference. */
const over = new Map<string, Over>();

const say = (m: FromHost): void => { core?.write(`${JSON.stringify(m)}\n`); };
const trouble = (text: string): void => { if (core) say({ t: "trouble", text }); else if (troubles.length < 20) troubles.push(text); };
// (what goes wrong with one terminal is no reason to lose them all: some of what's asked of one is only done later, and by then it
// may be gone)
process.on("uncaughtException", (err: unknown) => trouble(`Something went wrong with a terminal: ${err instanceof Error ? err.stack ?? err.message : String(err)}`));

const terminals = host((m) => {
    if (m.t === "title") titles.set(m.id, m.title);
    if (m.t === "exit") {
        const { t: _, id, ...how } = m;
        titles.delete(id);
        if (!core || notes.has(id)) over.set(id, how);
    }
    say(m);
}), others = bare(say);

/** Nobody's there. */
function alone(): void {
    core = at = null;
    for (const id of terminals.open()) terminals.tell({ t: "watch", id, on: false });
    others.alone();
    late = setTimeout(() => void ends(), Number(ms));
}
/** They all end, with a moment for it, and then this does. Whoever comes from now on is too late: there's nobody to go on with. */
async function ends(): Promise<void> {
    if (mine()) fs.rmSync(file, { force: true });
    ways.close();
    for (const id of terminals.open()) terminals.tell({ t: "kill", id });
    for (const { id } of others.all()) others.tell({ t: "kill", id });
    for (let left = 40; left && (terminals.open().length || others.all().length); left--) await wait(50);
    process.exit();
}
/** Somebody is. */
function here(s: net.Socket): void {
    const before = core;
    core = s;
    at = null;
    clearTimeout(late);
    before?.destroy();
    say({ t: "hello", speaks: SPEAKS, made: door.made, pid: process.pid, url, notes: Object.fromEntries(notes), open: [...terminals.open().map((id) => ({ id, title: titles.get(id) })), ...[...over].map(([id, how]) => ({ id, over: how })), ...others.all()], bare: true, sized: true });
    for (const id of over.keys()) if (!notes.has(id)) over.delete(id);
    for (const t of troubles.splice(0)) trouble(t);
}
function hear(m: ToHost): void {
    switch (m.t) {
        case "note":
            if (m.note === null) { notes.delete(m.id); over.delete(m.id); others.forget(m.id); } else notes.set(m.id, m.note);
            if (m.heard) others.heard(m.id, m.heard);
            break;
        case "sync": say({ t: "synced", q: m.q }); break;
        case "serve": at = m.at; if (at) for (const one of [...waiting].sort((a, b) => a.n - b.n)) { waiting.delete(one); pass(one); } break;
        case "close": void ends(); break;
        case "open": over.delete(m.id); terminals.tell(m); break;
        case "begin": others.tell(m); break;
        case "write": case "watch": case "kill": (others.has(m.id) ? others : terminals).tell(m); break;
        case "size": case "look": terminals.tell(m); break;
    }
}

// ---------- what programs ask ----------

const MOST = 100 * 1024 * 1024, TRIES = 5;
interface Asked { n: number; where: string; headers: http.IncomingHttpHeaders; body: Buffer; res: http.ServerResponse; tries: number }
/** Where Agorable answers, while it does. */
let at: string | null = null, n = 0;
const waiting = new Set<Asked>();

/** What's only about the way from one to the next. */
const ownWay = ({ connection, "keep-alive": _, "transfer-encoding": _t, "content-length": _l, expect, host: _h, ...headers }: http.IncomingHttpHeaders): http.IncomingHttpHeaders => headers;
/** What a program hears about what it asked one of the user's servers, when Agorable crashes in the middle of that. does: the server may have done it
 *  already, so it can't be asked again by itself. Null: that was something else. */
function lost({ where, body }: Asked): { does: boolean; says: string } | null {
    if (!where.startsWith("/mcp/")) return null;
    try {
        const { id, method } = JSON.parse(body.toString("utf8")) as { id?: unknown; method?: unknown }, does = method === "tools/call";
        return id === undefined ? null : { does, says: JSON.stringify({ jsonrpc: "2.0", id, error: { code: -32000, message: `Agorable ended in the middle of that.${does ? " It may have been done all the same: see whether it was before you ask for it again." : ""}` } }) };
    } catch { return null; }
}
function pass(one: Asked): void {
    const { res, body } = one, to = at;
    if (res.destroyed) return;
    if (!to) { waiting.add(one); return; }
    one.tries++;
    let there = false;
    const asks = http.request(to + one.where, { method: "POST", agent: false, headers: { ...ownWay(one.headers), "content-length": body.length } }, (said) => {
        res.writeHead(said.statusCode ?? 502, ownWay(said.headers));
        res.flushHeaders();
        said.on("error", () => {
            const is = /text\/event-stream/.test(said.headers["content-type"] ?? "") && !res.destroyed ? lost(one) : null;
            said.unpipe(res);
            // (many would wait for the rest of it forever. And it may have stopped in the middle of a line)
            if (is) res.end(`\n\nevent: message\ndata: ${is.says}\n\n`); else res.destroy();
        }).pipe(res);
    });
    asks.on("socket", (s) => s.on("connect", () => { there = true; }));
    // (whoever asked doesn't wait for the answer any more)
    const left = (): void => { asks.destroy(); };
    res.on("close", left);
    asks.on("error", () => {
        res.off("close", left);
        // (what was answered in part can't be asked again, and its answer hears of that itself. The rest can: Agorable is gone, and that's only
        // known in a moment)
        if (res.destroyed || res.headersSent) return;
        const is = there ? lost(one) : null;
        if (is?.does) { res.writeHead(200, { "content-type": "application/json" }); res.end(is.says); return; }
        if (one.tries >= TRIES) { res.statusCode = 502; res.end(); return; }
        waiting.add(one);
        if (at !== to) { if (at && waiting.delete(one)) pass(one); return; }
        setTimeout(() => { if (at && waiting.delete(one)) pass(one); }, 1000);
    });
    asks.end(body);
}
const server = http.createServer(async (req, res) => {
    const no = (status: number): void => { res.statusCode = status; res.end(); };
    // (Agorable would say the same, and web pages have no business here)
    if (req.headers.origin) return no(403);
    if (req.method !== "POST") return no(405);
    const pieces: Buffer[] = [];
    let size = 0;
    try { for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > MOST) return no(413); pieces.push(p); } } catch { return; /* it's gone */ }
    const one: Asked = { n: n++, where: req.url ?? "/", headers: req.headers, body: Buffer.concat(pieces), res, tries: 0 };
    res.on("close", () => waiting.delete(one));
    pass(one);
});
// (a question may wait for the user for hours. And it's never this end that closes a connection because nothing comes: a program that
// stood still for a while wouldn't know, and what it asks next would get to nobody)
server.requestTimeout = server.keepAliveTimeout = 0;

// ---------- the way in ----------

const mine = (): boolean => doorIn(file)?.at === door.at;
process.on("exit", () => {
    try { if (mine()) fs.rmSync(file, { force: true }); if (process.platform !== "win32") fs.rmSync(door.at, { force: true }); } catch { /* the next one finds that nobody's here */ }
    // (on Windows, a thread reads what each terminal says. It would be waited for now, and it may be waiting until this one has read
    // that: then neither would ever end)
    if (process.platform === "win32") process.kill(process.pid, "SIGKILL");
});

const ways = net.createServer((s) => {
    let known = false;
    s.on("error", () => {}).on("close", () => { if (s === core) alone(); });
    setTimeout(() => { if (!known) s.destroy(); }, 10_000).unref();
    byLine(s, (line) => {
        if (known) { if (s === core) hear(JSON.parse(line) as ToHost); return; }
        const m = ((): Partial<Extract<ToHost, { t: "hello" }>> | null => { try { return JSON.parse(line); } catch { return null; } })();
        // (that's nobody we know)
        if (m?.t !== "hello" || m.secret !== door.secret) { s.destroy(); return; }
        known = true;
        here(s);
    // (so did Agorable)
    }, () => {});
});

const listen = (port: number): Promise<void> => new Promise((done, fail) => { server.once("error", fail).listen(port, "127.0.0.1", () => { server.off("error", fail); done(); }); });
void (async () => {
    // (whoever had that port before may be known by it)
    await listen(door.port ?? 0).catch(() => listen(0));
    const { port } = server.address() as net.AddressInfo;
    url = `http://127.0.0.1:${port}`;
    await new Promise<void>((done, fail) => { ways.once("error", fail).listen(door.at, done); });
    if (!mine()) process.exit();
    write(file, JSON.stringify({ ...door, port, pid: process.pid }), 0o600);
    if (!core) alone();
})().catch(() => process.exit(1));
