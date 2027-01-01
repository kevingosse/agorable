// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Signing in to a server with tools (MCP), in the user's browser. The server says who lets people in there, that one asks the user,
// and sends them back to an address on this computer with a code. Agorable gives that code back, and gets what it shows the
// server from then on. Nobody types a password here, and no assistant is ever in between.
//
// (OAuth 2.1, as the MCP specification of 2026-07-28 wants it, and what those before it had)

import { createHash, randomBytes } from "node:crypto";
import * as http from "node:http";
import * as https from "node:https";
import { isHere, outside, reason, whole } from "./sources.ts";
import { obj, str } from "./running.ts";
import type { Json } from "./running.ts";
import { BACK, backTo, PORT } from "../shared/mcp.ts";

/** Who lets people in, and how. */
export interface Gatekeeper {
    /** Where it was asked: that's who it is, whatever it calls itself. */
    by: string;
    issuer: string;
    authorize: string;
    token: string;
    /** Where an app makes itself known. Null: it only lets in those that it knows already. */
    register: string | null;
    /** It says who it is when it sends the user back. */
    says: boolean;
    /** How an app can say which one it is, when it gives the code back. */
    ways: string[];
    /** What it's for, as the server calls itself. */
    resource: string | null;
    /** What's asked for. Null: whatever it gives. */
    scope: string | null;
}
/** Agorable, as one of them knows it, and nobody else does. */
export interface Client { id: string; secret?: string; /** How it says which one it is. "": that isn't known yet. */ way: string; back: string }
/** What one of them gives when the user agrees. until: when it's time for another one, in ms. at: where there's more of it. */
export interface Grant { by: string; client: Client; token: string; refresh: string | null; until: number | null; scope: string | null; at: string; resource: string | null }

/** It only lets in the apps that it knows: the user has to make one there. */
export class Unknown extends Error {}
/** It doesn't let this one in any more: the user has to sign in again. */
export class Over extends Error {}

const SLOW = 20_000, LONG = 10 * 60_000;
/** What makes that one give something that lasts: it has a way of its own to be asked for it. */
const GOOGLE = { access_type: "offline", prompt: "consent" };

interface Said { status: number; body: unknown; text: string; headers: http.IncomingHttpHeaders }
/** Asks for a page, or sends a form or something else there. Null: nobody answers. */
function asks(at: string, { form, json, headers = {} }: { form?: Record<string, string>; json?: unknown; headers?: Record<string, string> } = {}, left = 3): Promise<Said | null> {
    return new Promise((done) => {
        // (without https, anybody on the way could read that)
        if (!URL.canParse(at) || !/^https:/i.test(at) && !isHere(at)) return done(null);
        let over = false;
        const to = new URL(at), secure = to.protocol === "https:", body = form ? new URLSearchParams(form).toString() : json === undefined ? null : JSON.stringify(json);
        const q = (secure ? https : http).request(to, { method: body === null ? "GET" : "POST", ...(secure ? { agent: outside } : {}), headers: { accept: "application/json", "user-agent": "Agorable", ...(body === null ? {} : { "content-type": form ? "application/x-www-form-urlencoded" : "application/json", "content-length": Buffer.byteLength(body) }), ...headers } }, (r) => {
            const status = r.statusCode ?? 0, next = r.headers.location && URL.canParse(r.headers.location, at) ? new URL(r.headers.location, at) : null;
            over = true;
            if (body === null && next && status >= 300 && status < 400 && left) { r.resume(); return void (secure && next.protocol !== "https:" ? done(null) : asks(next.href, { headers }, left - 1).then(done)); }
            void whole(r).then((text) => { let b: unknown = null; try { b = JSON.parse(text); } catch { /* it isn't what was looked for */ } done({ status, body: b, text, headers: r.headers }); });
        });
        q.setTimeout(SLOW, () => q.destroy());
        q.on("error", () => done(null));
        q.on("close", () => { if (!over) done(null); });
        q.end(body ?? undefined);
    });
}
const page = async (at: string): Promise<Json | null> => { const r = await asks(at); return r?.status === 200 && r.body && typeof r.body === "object" ? obj(r.body) : null; };
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x) => typeof x === "string") : []);

/** What a server says when it doesn't let somebody in: 'Bearer resource_metadata="https://…", scope="read"'. */
export const challenge = (said: string | undefined): Record<string, string> => Object.fromEntries([...(said ?? "").matchAll(/([\w-]+)\s*=\s*(?:"((?:[^"\\]|\\.)*)"|([^\s,"]+))/g)].map(([, k, q, w]) => [k!.toLowerCase(), q?.replace(/\\(.)/g, "$1") ?? w ?? ""]));

/** Who lets people in at that server. said: what it answered to somebody who wasn't. as: its address as anybody may read it, when there's
 *  something else in it. Null: one can't sign in there, so it's a key that it wants. */
export async function gatekeeper(at: string, said: string | undefined, as = at): Promise<Gatekeeper | null> {
    const { resource_metadata: told, scope } = challenge(said), to = new URL(at), its = to.pathname.replace(/\/+$/, "");
    const known = (kind: string, issuer: URL, apart = false): string => { const p = issuer.pathname.replace(/\/+$/, ""); return apart ? `${issuer.origin}${p}/.well-known/${kind}` : `${issuer.origin}/.well-known/${kind}${p}`; };
    // (a server somewhere else has no say in what's asked on this computer)
    const closed = (u: string): boolean => /^https:/i.test(u) || isHere(at) && isHere(u);
    let about: Json | null = null;
    for (const where of [...(told && closed(told) ? [told] : []), ...(its ? [`${to.origin}/.well-known/oauth-protected-resource${its}${to.search}`] : []), `${to.origin}/.well-known/oauth-protected-resource`]) about ??= await page(where);
    // (it has to be about that server, or somebody else could have the user sign in there for them)
    const resource = str(about?.resource), same = !resource || URL.canParse(resource) && new URL(resource).origin === to.origin && `${to.pathname}/`.startsWith(`${new URL(resource).pathname.replace(/\/+$/, "")}/`);
    if (!same) throw new Error(`It says that it's ${resource}, and that isn't where it is.`);
    // (before 2025-06-18 nobody said who it is: it was the server itself)
    const issuer = strings(about?.authorization_servers)[0] ?? to.origin;
    if (!URL.canParse(issuer)) return null;
    const i = new URL(issuer), deep = i.pathname.replace(/\/+$/, "") !== "", UNSAFE = `The way to sign in at ${i.host} isn't safe: it has no https.`;
    if (!closed(issuer)) { if (about) throw new Error(UNSAFE); return null; }
    for (const where of [known("oauth-authorization-server", i), known("openid-configuration", i), ...(deep ? [known("openid-configuration", i, true)] : [])]) {
        const is = await page(where), says = str(is?.issuer);
        if (!is || !str(is.authorization_endpoint) || !str(is.token_endpoint)) continue;
        // (somebody could pass for another one otherwise. A slash at the end is all that may differ: many forget it, and it's the same one. But
        // where the server itself was asked, it may well name the one that does this for it)
        if (about && says.replace(/\/$/, "") !== issuer.replace(/\/$/, "")) throw new Error(`${i.host} says that it's ${says || "nobody"}.`);
        if (![str(is.authorization_endpoint), str(is.token_endpoint)].every(closed)) throw new Error(UNSAFE);
        // (one that says nothing about it is asked with PKCE all the same: some know it and don't say so, Microsoft's among them)
        const S256 = is.code_challenge_methods_supported;
        if (S256 !== undefined && !strings(S256).includes("S256")) throw new Error(`The way to sign in at ${i.host} isn't safe: it doesn't know PKCE.`);
        const wanted = scope ?? (strings(about?.scopes_supported).join(" ") || null), stays = strings(is.scopes_supported).includes("offline_access"), name = `${new URL(as).origin}${new URL(as).pathname}`;
        return {
            by: issuer, issuer: says || issuer, authorize: str(is.authorization_endpoint), token: str(is.token_endpoint), register: closed(str(is.registration_endpoint)) ? str(is.registration_endpoint) : null, says: is.authorization_response_iss_parameter_supported === true,
            ways: strings(is.token_endpoint_auth_methods_supported), resource: !about ? null : resource || (/[{}]|%7[bd]/i.test(name) ? null : name), scope: wanted && stays && !wanted.split(" ").includes("offline_access") ? `${wanted} offline_access` : wanted,
        };
    }
    if (about) throw new Error(`${i.host} doesn't say how to sign in there.`);
    // (before 2025-06-18 it didn't have to say where that is: then it's always at the same places. Whether there's anything of that kind shows when
    // it's asked for nothing at all)
    const all = await asks(`${to.origin}/token`, { form: {} });
    return all && [400, 401].includes(all.status) && /^(invalid_(request|client|grant|scope)|unauthorized_client|unsupported_grant_type)$/.test(str(obj(all.body).error))
        ? { by: to.origin, issuer: to.origin, authorize: `${to.origin}/authorize`, token: `${to.origin}/token`, register: `${to.origin}/register`, says: false, ways: [], resource: null, scope: scope ?? null } : null;
}

/** Listens where the browser comes back to. Null: somebody else does already. */
async function listens(hear: (req: http.IncomingMessage, res: http.ServerResponse) => void, port: number): Promise<{ port: number; close(): void } | null> {
    // (nobody else can come in from then on, and whoever is there may still read their page)
    const all: http.Server[] = [], close = (): void => { for (const s of all) { s.close(); setTimeout(() => s.closeAllConnections(), 500).unref(); } };
    const on = (host: string, p: number): Promise<string | null> => new Promise((done) => { const s = http.createServer(hear); s.once("error", (err: NodeJS.ErrnoException) => done(err.code ?? "no")).listen(p, host, () => { all.push(s); done(null); }); });
    if (await on("127.0.0.1", port)) return null;
    // (some browsers look for it there first. Not every computer has that one)
    const at = (all[0]!.address() as { port: number }).port;
    if (await on("::1", at) === "EADDRINUSE") { close(); return null; }
    return { port: at, close };
}

/** What's wrong there for the moment, as far as that can be said. */
const passing = (host: string, r: Said | null): string => (!r || r.status >= 500 ? `${host} doesn't answer${r ? ` (${r.status})` : ""}.` : r.status === 429 ? `${host} has too much to do. Try that again in a while.` : `${host} says no (${r.status})${reason(r.text) ? `: ${reason(r.text)}` : "."}`);

/** Agorable makes itself known there. */
async function register(g: Gatekeeper, port: number): Promise<Client> {
    const way = !g.ways.length || g.ways.includes("none") ? "none" : ["client_secret_post", "client_secret_basic"].find((w) => g.ways.includes(w)) ?? "none";
    const r = g.register ? await asks(g.register, { json: { client_name: "Agorable", redirect_uris: [backTo(port)], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: way, application_type: "native", ...(g.scope ? { scope: g.scope } : {}) } }) : null, is = obj(r?.body), { host } = new URL(g.by);
    // (that it has too much to do, or that something in front of it lets nobody through, says nothing about which apps it knows)
    if (!g.register || r && (str(is.error) || [400, 401, 404, 405].includes(r.status)) && r.status !== 429 && r.status < 500) throw new Unknown(`${host} only lets in apps that it knows${r ? `: ${reason(r.text) || r.status}` : "."}`);
    if (!r || r.status >= 400 || !str(is.client_id)) throw new Error(passing(host, r));
    return { id: str(is.client_id), ...(str(is.client_secret) ? { secret: str(is.client_secret) } : {}), way: str(is.token_endpoint_auth_method) || (str(is.client_secret) ? "client_secret_basic" : "none"), back: backTo(port) };
}

/** Gives back what it was given, for what the server wants to see. */
async function trades({ at, by, client: c, resource, refresh, scope }: Omit<Grant, "token" | "until">, form: Record<string, string>): Promise<Grant> {
    const enc = (s: string): string => encodeURIComponent(s).replace(/%20/g, "+"), host = new URL(by).host, asked = (way: string): Promise<Said | null> => {
        const basic = c.secret && way === "client_secret_basic";
        return asks(at, { form: { ...form, ...(basic ? {} : { client_id: c.id }), ...(c.secret && !basic ? { client_secret: c.secret } : {}), ...(resource ? { resource } : {}) }, headers: basic ? { authorization: `Basic ${Buffer.from(`${enc(c.id)}:${enc(c.secret!)}`).toString("base64")}` } : {} });
    };
    // (one that doesn't say how it wants that should take the first of them, and not all do. It says so before it looks at anything else)
    const first = await asked(c.way || "client_secret_basic"), other = !c.way && str(obj(first?.body).error) === "invalid_client", r = other ? await asked("client_secret_post") : first, way = c.way || (other ? "client_secret_post" : "client_secret_basic"), is = obj(r?.body);
    if (!r || r.status >= 400 || !str(is.access_token)) {
        // (it's only over when it says so, and not when it has too much to do, or when something in front of it lets nobody through)
        const error = str(is.error), over = r && r.status < 500 && r.status !== 429 && (error ? !/^(temporarily_unavailable|slow_down|server_error)$/.test(error) : r.status === 400 || r.status === 401);
        throw over ? new Over(str(is.error_description) || reason(r.text) || `${host} says no (${r.status}).`) : new Error(passing(host, r));
    }
    const lasts = Number(is.expires_in);
    // (many give another one each time, and the one before is of no use then. Some say nothing, and it stays the same)
    return { at, by, client: { ...c, way }, resource, token: str(is.access_token), refresh: str(is.refresh_token) || refresh, until: lasts > 0 ? Date.now() + lasts * 1000 - Math.min(60_000, lasts * 200) : null, scope: str(is.scope) || scope };
}

const shown = (title: string, text: string): string => `<!DOCTYPE html><html lang="en"><meta charset="utf-8"><title>Agorable</title><meta name="viewport" content="width=device-width"><style>:root{color-scheme:light dark}body{font:16px/1.5 system-ui,sans-serif;display:grid;place-content:center;min-height:90vh;margin:0;padding:0 24px;text-align:center}h1{font-size:22px;margin:0 0 4px}p{margin:0;opacity:.75}</style><h1>${title}</h1><p>${text}</p></html>`;
const safe = (s: string): string => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

/** The user signs in, in their browser. name: what the server is called. mine: an app that they've made there by hand. Over once they have,
 *  or once gone says that they won't. */
export async function enters(g: Gatekeeper, { name, mine, opens, gone }: { name: string; mine: { id: string; secret: string } | null; opens(url: string): void; gone: AbortSignal }): Promise<Grant> {
    const verifier = randomBytes(48).toString("base64url"), state = randomBytes(24).toString("base64url");
    let hears: (q: URLSearchParams) => Promise<string> | string = () => "", ends: (wrong: string) => void = () => {}, late: NodeJS.Timeout | undefined;
    const ended = new Promise<string>((done) => { ends = done; }), hear = async (req: http.IncomingMessage, res: http.ServerResponse): Promise<void> => {
        const at = new URL(req.url ?? "/", "http://localhost"), q = at.searchParams;
        if (at.pathname !== "/callback" || q.get("state") !== state) { res.statusCode = 404; res.end(); return; }
        // (they only read that it went well once it did)
        const wrong = await hears(q);
        res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "referrer-policy": "no-referrer", connection: "close" });
        res.end(wrong ? shown("That didn't work", safe(wrong)) : shown(`You're signed in to ${safe(name)}`, "You can close this page."));
    };
    const on = (req: http.IncomingMessage, res: http.ServerResponse): void => void hear(req, res), here = await listens(on, PORT) ?? (mine ? null : await listens(on, 0));
    if (!here) throw new Error(mine ? `Something else on this computer uses ${BACK}, where the browser comes back to.` : "The browser can't come back here: no port is free.");
    try {
        // (Agorable makes itself known each time: many forget an app that they haven't seen for a while, and only tell the user)
        const client: Client = mine ? { id: mine.id, ...(mine.secret ? { secret: mine.secret } : {}), way: !mine.secret ? "none" : !g.ways.length ? "" : g.ways.includes("client_secret_post") ? "client_secret_post" : "client_secret_basic", back: BACK } : await register(g, here.port), to = new URL(g.authorize);
        for (const [k, v] of Object.entries({ response_type: "code", client_id: client.id, redirect_uri: client.back, state, code_challenge: createHash("sha256").update(verifier).digest("base64url"), code_challenge_method: "S256", ...(g.scope ? { scope: g.scope } : {}), ...(g.resource ? { resource: g.resource } : {}), ...(g.scope?.split(" ").includes("offline_access") ? { prompt: "consent" } : {}), ...(/(^|\.)google\.com$/i.test(to.hostname) ? GOOGLE : {}) })) to.searchParams.set(k, v);
        const code = await new Promise<string>((done, fail) => {
            const no = (why: string): string => { fail(new Error(why)); return why; };
            hears = (q) => {
                // (what somebody else says isn't even shown)
                const iss = q.get("iss"), error = q.get("error"), c = q.get("code");
                if (iss === null ? g.says : iss !== g.issuer) return no("Somebody else answered for it.");
                if (error) return no(error === "access_denied" ? "It was cancelled." : q.get("error_description") || error);
                if (!c) return no("It sent no code.");
                done(c);
                return ended;
            };
            gone.addEventListener("abort", () => no("It was cancelled."), { once: true });
            late = setTimeout(() => no("Nobody signed in."), LONG);
            if (gone.aborted) no("It was cancelled."); else opens(to.href);
        });
        const grant = await trades({ at: g.token, by: g.by, client, resource: g.resource, refresh: null, scope: g.scope }, { grant_type: "authorization_code", code, redirect_uri: client.back, code_verifier: verifier });
        ends("");
        return grant;
    } catch (err) { ends(err instanceof Error ? err.message : String(err)); throw err; } finally { clearTimeout(late); here.close(); }
}

/** What it gave isn't good any more, or won't be in a moment: it gives something else for that, if it still wants to. */
export const renewed = (g: Grant): Promise<Grant> => (g.refresh ? trades(g, { grant_type: "refresh_token", refresh_token: g.refresh }) : Promise.reject(new Over("It only lasted for a while.")));
