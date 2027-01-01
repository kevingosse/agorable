// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Agorable's own server, on this computer only. Assistants find their tools there (MCP, over HTTP), and the programs they
// run on tell there what goes on (hooks). Each start of an assistant has its own key: that's how it's known who's calling.

import * as http from "node:http";
import type { AddressInfo } from "node:net";
import type { Speech } from "./sources.ts";

export interface Tool {
    name: string;
    description: string;
    inputSchema: { type: "object"; properties: Record<string, unknown>; required?: string[] };
}
export interface Result { text: string; /** The same, for programs. */ data?: unknown; failed?: boolean }

export interface Caller {
    tools: Tool[];
    call(tool: string, args: Record<string, unknown>): Result | Promise<Result>;
    /** What a hook says. gone: whoever asked doesn't wait for the answer any more. */
    hook?(event: string, body: Record<string, unknown>, gone: AbortSignal): unknown;
    /** What the "agorable" command asks for. */
    do(command: string, args: Record<string, unknown>): Result | Promise<Result>;
    /** The servers that it has from the user's library (see servers.ts). The body is as it was asked. */
    pass?(server: string, body: Buffer, headers: http.IncomingHttpHeaders, res: http.ServerResponse): Promise<void>;
    /** What the program around one of those asks, and tells. */
    helps?(server: string, what: string, body: Record<string, unknown>): unknown;
    /** What a program asks its model, when that one comes from somewhere else than its own plan (see sources.ts). */
    asks?(way: Speech, body: Record<string, unknown>, headers: http.IncomingHttpHeaders, res: http.ServerResponse): Promise<void>;
    /** Tells what happens as it happens, until whoever asked is gone. */
    follow?(args: Record<string, unknown>, hear: (event: unknown) => void, gone: AbortSignal): void;
}

const MOST = 20 * 1024 * 1024;

export class Server {
    url = "";
    /** How many are being answered now, besides those that go on for as long as somebody listens. */
    busy = 0;
    private http: http.Server;
    private who: (key: string) => Caller | null;

    constructor(who: (key: string) => Caller | null) {
        this.who = who;
        this.http = http.createServer((req, res) => { this.answer(req, res).catch((err) => { console.error(err); if (!res.headersSent) res.statusCode = 500; res.end(); }); });
        // (a question may wait for the user for hours)
        this.http.requestTimeout = 0;
    }

    listen(): Promise<void> {
        return new Promise((done, fail) => {
            this.http.once("error", fail).listen(0, "127.0.0.1", () => { this.url = `http://127.0.0.1:${(this.http.address() as AddressInfo).port}`; done(); });
        });
    }
    close(): void { this.http.close(); this.http.closeAllConnections(); }

    private async answer(req: http.IncomingMessage, res: http.ServerResponse): Promise<void> {
        const end = (status: number, body?: unknown): void => { res.statusCode = status; if (body === undefined) { res.end(); return; } res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(body)); };
        // (web pages have no business here, even with a key)
        if (req.headers.origin) return end(403);
        // (not every program can send a header with its hooks. Then the key is in the address, with whatever else it was given to say)
        const [url = "", query = ""] = (req.url ?? "").split("?"), { key = "", ...more } = Object.fromEntries(new URLSearchParams(query));
        const caller = this.who(/^Bearer (\S+)$/.exec(req.headers.authorization ?? "")?.[1] ?? (url.startsWith("/hook/") ? key : ""));
        if (!caller) return end(401);
        if (req.method !== "POST") return end(405);
        // (a conversation has all of its pictures in it, each time)
        const way = /^\/to\/v1\/(messages|responses|chat\/completions)$/.exec(url)?.[1] as Speech | undefined, most = way ? 5 * MOST : MOST;
        let size = 0;
        const pieces: Buffer[] = [];
        for await (const p of req as AsyncIterable<Buffer>) { size += p.length; if (size > most) return end(413); pieces.push(p); }
        const all = Buffer.concat(pieces), [, its, asks] = /^\/mcp\/([\w-]+)(?:\/(starts|ended))?$/.exec(url) ?? [];
        if (its && !asks && caller.pass) return caller.pass(its, all, req.headers, res);
        let body: Record<string, unknown>;
        try { body = JSON.parse(all.toString("utf8") || "{}") as Record<string, unknown>; } catch { return end(400); }

        if (way && caller.asks) return caller.asks(way, body, req.headers, res);
        if (its && asks && caller.helps) return end(200, caller.helps(its, asks, body) ?? {});
        if (url === "/follow" && caller.follow) {
            const gone = new AbortController(), hear = (event: unknown): void => { if (!gone.signal.aborted) res.write(`${JSON.stringify(event)}\n`); }, still = setInterval(() => res.write("\n"), 20_000);
            res.on("close", () => { clearInterval(still); gone.abort(); });
            res.setHeader("Content-Type", "application/x-ndjson");
            try { caller.follow(body, hear, gone.signal); } catch (err) { hear({ type: "error", text: err instanceof Error ? err.message : String(err) }); res.end(); }
            return;
        }
        this.busy++;
        try { await this.says(caller, url, body, more, res, end); } finally { this.busy--; }
    }
    /** more: what its address had to say. */
    private async says(caller: Caller, url: string, body: Record<string, unknown>, more: Record<string, string>, res: http.ServerResponse, end: (status: number, body?: unknown) => void): Promise<void> {
        const event = /^\/hook\/(\w+)$/.exec(url)?.[1];
        if (event) {
            const gone = new AbortController();
            res.on("close", () => { if (!res.writableEnded) gone.abort(); });
            const said = await caller.hook?.(event, { ...body, ...more }, gone.signal);
            return end(200, said ?? {});
        }
        const command = /^\/do\/([\w-]+)$/.exec(url)?.[1];
        if (command) {
            let r: Result;
            try { r = await caller.do(command, body); } catch (err) { r = { text: err instanceof Error ? err.message : String(err), failed: true }; }
            return end(200, r);
        }
        if (url !== "/mcp") return end(404);
        if (body.id === undefined) return end(202);   // (a notification: nothing to say to it)
        const params = (body.params ?? {}) as Record<string, unknown>, reply = (result: unknown): void => end(200, { jsonrpc: "2.0", id: body.id, result });
        switch (body.method) {
            case "initialize": return reply({ protocolVersion: params.protocolVersion ?? "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "agorable", version: "1" } });
            case "ping": return reply({});
            case "tools/list": return reply({ tools: caller.tools });
            case "tools/call": {
                let r: Result;
                try { r = await caller.call(String(params.name), (params.arguments ?? {}) as Record<string, unknown>); } catch (err) { r = { text: err instanceof Error ? err.message : String(err), failed: true }; }
                return reply({ content: [{ type: "text", text: r.text }], ...(r.failed ? { isError: true } : {}) });
            }
            default: return end(200, { jsonrpc: "2.0", id: body.id, error: { code: -32601, message: `Unknown method: ${String(body.method)}` } });
        }
    }
}
