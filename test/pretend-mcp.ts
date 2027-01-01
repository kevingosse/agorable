// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for a server with tools (MCP). Started by itself it's spoken to on its input and its output, and serves() makes one at
// an address. Its tools are
//
//   echo {text}          says that again
//   slow {ms, text}      the same, after that long
//   env {name}           what's in its environment under that name, for one that's started
//   count                how often echo and slow were used
//
// Started with "newer", it doesn't know how it's greeted by what's from before 2026-07-28. With "ends", it says what's wrong and ends.

import { createHash, randomUUID } from "node:crypto";
import * as http from "node:http";
import { createInterface } from "node:readline";
import { pathToFileURL } from "node:url";

type Json = Record<string, any>;
interface Signs { /** For how many seconds it's good. */ lasts?: number; /** false: it only knows the app "mine". */ register?: false; /** It doesn't give another one for that. */ refuses?: boolean; /** What the user says there. */ says?: "no"; /** Who it says it is, when it's somebody else. */ iss?: string;
    /** It has too much to do for that: to let an app make itself known, or to give what it's asked for. */ busy?: "register" | "token"; /** It's from before 2025-06-18, and names that one. */ older?: string; /** Where it says that more is to be read, there's nothing. */ lost?: boolean;
    /** What it has given is good for nothing. */ empty?: boolean; /** How long it takes to give another one, in ms. */ slow?: number; /** It gives nothing to get another one with. */ once?: boolean; /** Giving another one ends what it gave before. */ turns?: boolean; /** It doesn't say where it is that one signs in. */ silent?: boolean; /** How long it takes to say that, in ms. */ thinks?: number;
    /** It doesn't say how an app has to say which one it is, and only takes it like that. */ way?: "basic" | "post"; /** It doesn't say what it's called itself. */ nameless?: boolean; /** Who does that for it, when it's another one. */ by?: string; /** echo wants that too. */ more?: string }
/** newer: as in what "newer" says above. sse: it answers as it comes, and when that's "first", it begins before it has anything to say, and stops in the middle of a line. session: it
 *  wants to hear again which one that is. key: what it wants to be shown, or to find in its address. signs: the user signs in there. */
export interface Is { newer?: boolean; sse?: boolean | "first"; session?: boolean; key?: string; signs?: Signs; /** How often echo and slow were used. */ count?: number; /** How many more tools it has, that take long to read. */ more?: number; /** How long it takes for anything, in ms. */ waits?: number;
    /** It wants the key as it is, without a word in front. */ bare?: boolean; /** How long a no takes, in ms. */ late?: number; /** What it says whenever it's asked to do something (or for what's in on): a status, or all of it as it goes over the line. */ odd?: { status: number; body?: string; headers?: Record<string, string>; on?: string } | string; /** One more of its tools. */ named?: string }
/** What it was asked. */
export interface Asked { method?: string; /** What was in the address besides. */ q?: string; headers: http.IncomingHttpHeaders; params?: Json; isIn?: boolean; register?: Json; token?: Json; over?: string }

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms)), tool = (name: string, ...params: string[]): Json => ({ name, description: `It's ${name}.`, inputSchema: { type: "object", properties: Object.fromEntries(params.map((p) => [p, { type: p === "ms" ? "number" : "string" }])) } });
const TOOLS = [tool("echo", "text"), tool("slow", "ms", "text"), tool("env", "name"), tool("count")], VERSION = "io.modelcontextprotocol/protocolVersion";

/** What it answers to one that wants an answer. */
async function answers({ id, method, params = {} }: Json, is: Is): Promise<Json> {
    const result = (r: Json): Json => ({ jsonrpc: "2.0", id, result: r }), no = (code: number, message: string): Json => ({ jsonrpc: "2.0", id, error: { code, message } }), says = (text: string): Json => result({ content: [{ type: "text", text }] });
    if (is.newer ? method === "initialize" : !/^(initialize|ping|tools\/)/.test(method)) return no(-32601, "Method not found");
    if (is.newer && params._meta?.[VERSION] !== "2026-07-28") return no(-32602, "It doesn't say which version it speaks");
    if (method === "initialize") return result({ protocolVersion: "2025-06-18", capabilities: { tools: {} }, serverInfo: { name: "pretending", version: "1" } });
    // (on two pages)
    if (method === "tools/list") return result(params.cursor ? { tools: TOOLS.slice(2) } : { tools: [...TOOLS.slice(0, 2), ...(is.named ? [tool(is.named)] : []), ...Array.from({ length: is.more ?? 0 }, (_, i) => ({ ...tool(`more_${i}`, "text"), description: "It does one more thing. ".repeat(40) }))], nextCursor: "more" });
    if (method !== "tools/call") return result({});
    const { name, arguments: a = {} } = params;
    if (name === "echo" || name === "slow") { is.count = (is.count ?? 0) + 1; await wait(Number(a.ms) || 0); return says(`Echo: ${a.text}`); }
    return name === "env" ? says(process.env[a.name] ?? "nothing") : name === "count" ? says(String(is.count ?? 0)) : no(-32602, `Unknown tool: ${name}`);
}

/** One at an address. What it is can change as it goes. */
export async function serves(is: Is = {}, port = 0) {
    const asked: Asked[] = [], scopes = new Map<string | undefined, string>(), sessions = new Set<unknown>(), codes = new Map<string | undefined, Record<string, string>>(), good = new Set<string | undefined>(), again = new Set<string | undefined>();
    const server = http.createServer(async (req, res) => {
        let text = "";
        for await (const d of req.setEncoding("utf8")) text += d;
        const { signs } = is, { pathname, searchParams: q } = new URL(req.url!, at), { headers } = req, json = (status: number, body?: unknown, more: Record<string, string> = {}): void => { res.writeHead(status, { "content-type": "application/json", ...more }); res.end(body === undefined ? undefined : JSON.stringify(body)); };
        if (["/moved", "/for-now", "/moved-too"].includes(pathname)) { res.writeHead(pathname === "/moved" ? 308 : pathname === "/for-now" ? 307 : 301, { location: `/mcp${new URL(req.url!, at).search}` }); res.end(); return; }
        if (signs) {
            const form = Object.fromEntries(new URLSearchParams(text));
            if (pathname.startsWith("/.well-known/") && signs.thinks) await wait(signs.thinks);
            if (pathname.startsWith("/.well-known/") && signs.silent) return json(404);
            if (pathname === "/.well-known/oauth-protected-resource/mcp" && !signs.older) return json(200, { ...(signs.nameless ? {} : { resource: `${at}/mcp` }), authorization_servers: [signs.by ?? at], scopes_supported: ["read"] });
            if (pathname === "/.well-known/oauth-authorization-server") return json(200, { issuer: signs.older ?? at, authorization_endpoint: `${at}/authorize`, token_endpoint: `${at}/token`, ...(signs.register === false ? {} : { registration_endpoint: `${at}/register` }), code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: signs.way ? undefined : ["none", "client_secret_post"], authorization_response_iss_parameter_supported: true });
            if (pathname === `/${signs.busy}`) { asked.push({ headers, method: pathname }); return json(429, { error: "too_many_requests", message: "Too many requests" }); }
            if (pathname === "/register") { asked.push({ headers, register: JSON.parse(text) }); return json(201, { ...JSON.parse(text), client_id: "app" }); }
            if (pathname === "/authorize") {
                const code = randomUUID(), back = new URL(q.get("redirect_uri")!);
                codes.set(code, Object.fromEntries(q));
                for (const [k, v] of Object.entries({ ...(signs.says === "no" ? { error: "access_denied" } : { code }), state: q.get("state"), iss: signs.iss ?? signs.older ?? at })) back.searchParams.set(k, v!);
                res.writeHead(302, { location: back.href });
                res.end();
                return;
            }
            if (pathname === "/token") {
                asked.push({ headers, token: form });
                const basic = /^Basic (.+)$/.exec(headers.authorization ?? "")?.[1];
                if (basic) { const [id, secret] = Buffer.from(basic, "base64").toString().split(":"); Object.assign(form, { client_id: id, client_secret: secret }); }
                if (signs.way && !!basic !== (signs.way === "basic")) return json(401, { error: "invalid_client" });
                if (signs.slow && form.grant_type === "refresh_token") await wait(signs.slow);
                const was = codes.get(form.code), fine = form.grant_type === "refresh_token" ? !signs.refuses && again.delete(form.refresh_token)
                    : was && codes.delete(form.code) && was.redirect_uri === form.redirect_uri && was.client_id === form.client_id && was.resource === form.resource && createHash("sha256").update(form.code_verifier!).digest("base64url") === was.code_challenge && (form.client_id !== "mine" || form.client_secret === "s");
                if (!fine) return json(400, { error: "invalid_grant", error_description: "That isn't good any more" });
                const token = randomUUID(), more = randomUUID();
                if (signs.turns) good.clear();
                if (!signs.empty) good.add(token);
                if (was?.scope) scopes.set(token, was.scope);
                again.add(more);
                if (signs.lasts) setTimeout(() => good.delete(token), signs.lasts * 1000).unref();
                return json(200, { access_token: token, token_type: "Bearer", ...(signs.once ? {} : { refresh_token: more }), ...(signs.lasts ? { expires_in: signs.lasts } : {}) });
            }
        }
        if (pathname !== "/mcp") return json(404, { error: "Nothing here" });
        if (req.method === "DELETE") { asked.push({ headers, over: String(headers["mcp-session-id"]) }); sessions.delete(headers["mcp-session-id"]); return json(200); }
        if (req.method !== "POST") return json(405);
        let m: Json;
        try { m = JSON.parse(text) as Json; } catch { return json(400, { error: "That isn't JSON" }); }
        const shown = is.bare ? headers.authorization : /^Bearer (.+)$/.exec(headers.authorization ?? "")?.[1], isIn = signs && good.has(shown) || !signs && !is.key || !!is.key && ( shown === is.key || q.get("key") === is.key);
        asked.push({ method: m.method, headers, params: m.params, isIn, q: String(q) });
        if (is.sse === "first" && isIn && m.id !== undefined && m.method !== "initialize") res.writeHead(200, { "content-type": "text/event-stream" }).write(": here\n\n: near");
        if (is.waits) await wait(is.waits);
        if (!isIn && is.late && shown) await wait(is.late);
        if (!isIn) return json(401, { error: { message: "Who are you?" } }, signs ? { "www-authenticate": `Bearer error="invalid_token"${signs.older ? "" : `, resource_metadata="${at}/.well-known/${signs.lost ? "nothing" : "oauth-protected-resource/mcp"}"`}, scope="read"` } : {});
        if (signs?.more && m.params?.name === "echo" && !scopes.get(shown)?.split(" ").includes(signs.more)) return json(403, { error: { message: "Not that" } }, { "www-authenticate": `Bearer error="insufficient_scope", scope="${signs.more}"` });
        if (is.newer && m.method !== "initialize" && (headers["mcp-protocol-version"] !== "2026-07-28" || headers["mcp-method"] !== m.method)) return json(400, { jsonrpc: "2.0", id: null, error: { code: -32020, message: "Header mismatch" } });
        if (is.session && m.method !== "initialize" && !sessions.has(headers["mcp-session-id"])) return json(404, { jsonrpc: "2.0", id: null, error: { code: -32001, message: "Session not found" } });
        if (m.id === undefined) return json(202);
        if (is.odd && m.method === (typeof is.odd === "object" && is.odd.on || "tools/call")) { if (typeof is.odd === "string") res.socket!.end(is.odd); else res.writeHead(is.odd.status, is.odd.headers ?? {}).end(is.odd.body); return; }
        const r = await answers(m, is), session: Record<string, string> = is.session && m.method === "initialize" ? { "mcp-session-id": randomUUID() } : {};
        if (session["mcp-session-id"]) sessions.add(session["mcp-session-id"]);
        if (!is.sse || r.error) return json(r.error && is.newer ? 404 : 200, r, session);
        if (!res.headersSent) res.writeHead(200, { "content-type": "text/event-stream", ...session });
        res.write(`: here\n\nevent: message\ndata: ${JSON.stringify({ jsonrpc: "2.0", method: "notifications/message", params: { level: "info", data: "Nearly" } })}\n\n`);
        res.end(`event: message\r\ndata: ${JSON.stringify(r)}\r\n\r\n`);
    });
    await new Promise<void>((done) => server.listen(port, "127.0.0.1", done));
    const at = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
    const close = async (): Promise<void> => { server.closeAllConnections(); await new Promise((done) => server.close(done)); };
    return { at: `${at}/mcp`, root: at, is, asked, /** Nobody's in any more. */ out(): void { good.clear(); }, close, [Symbol.asyncDispose]: close };
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
    const is = { newer: process.argv.includes("newer") };
    if (process.argv.includes("ends")) { console.error("Starting…\nError: SHOP_KEY is missing"); process.exit(2); }
    console.error("It's here");
    createInterface({ input: process.stdin }).on("line", async (line) => { const m = JSON.parse(line) as Json; if (m.id !== undefined && m.method) console.log(JSON.stringify(await answers(m, is))); });
}
