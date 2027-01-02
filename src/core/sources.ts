// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Models that don't come with the plan of a program: those that run on this computer, in Ollama or LM Studio, and those of a
// service that's paid by the word, or of another computer. One of the programs still does the work (see Harness.asks): it only
// asks another model.
//
// It asks Agorable, and Agorable passes that on. So the key of a service is nowhere that an assistant could read it, nobody gets
// another model than the one on their card, there's enough room for a conversation, and what goes wrong is said in plain words.

import * as http from "node:http";
import * as https from "node:https";
import * as os from "node:os";
import * as path from "node:path";
import { isLocal, LOCAL, LOCALS } from "../shared/runs.ts";
import type { Local } from "../shared/runs.ts";
import { lentOf } from "../shared/types.ts";
import type { LentModel, Source, SourceInfo } from "../shared/types.ts";
import { locate, printed, short, str } from "./running.ts";

/** The ways to ask a model something over HTTP, by the end of the address: Anthropic's, and both of OpenAI's. Whatever runs models has at least one. */
export type Speech = "messages" | "responses" | "chat/completions";
export const SPEECHES: Speech[] = ["messages", "responses", "chat/completions"];

/** A model for a program that isn't on its own plan. */
export interface Lent {
    /** What the program calls it. Whatever it asks for, that's the one it gets. */
    name: string;
    /** Where it asks: at this address, with /v1 and the speech after that. Its key is the one it has for Agorable. */
    url: string;
    asks: Speech;
    /** How much of a conversation it can keep in mind, in tokens. */
    room: number;
    /** It runs on this computer. Then the program tells nobody else anything either. */
    here: boolean;
}
/** With less room than that, a program is told in few words what it has to know: as they come, they take a third of it before
 *  anybody has said anything, and a small model does worse the more there is to read. */
export const isSmall = (l: Lent): boolean => l.room < 100_000;

/** Where the keys of services are kept: only the app knows how to lock them up. */
export interface Keys { get(id: string): string | null; set(id: string, key: string | null): void }
/** Nowhere: they're gone once Agorable is closed. */
export const forNow = (): Keys => { const all = new Map<string, string>(); return { get: (id) => all.get(id) ?? null, set: (id, key) => { if (key === null) all.delete(id); else all.set(id, key); } }; };

/** It wants a key, and only the user should have that in their hands. */
export class Shut extends Error {}
/** It's on this computer, and doesn't run. */
class Off extends Error {}

type Json = Record<string, unknown>;
export interface Answer { status: number; body: unknown }
const ROOM = 32_768, FAR = 128_000, OUR = "agorable/";
/** The programs that can do the work, the best first. With small models, that made more of a difference than the model did. */
const BEST = ["claude", "copilot", "codex"];

export const isHere = (at: string): boolean => { try { return /^(localhost|127(\.\d+){3}|\[::1\]|0\.0\.0\.0)$/i.test(new URL(at).hostname); } catch { return false; } };
/** At home, or at work: on a network of the user's own, where things seldom have a certificate. */
export const isNear = (at: string): boolean => { try { const { hostname: h } = new URL(at); return isHere(at) || /^(10|192\.168|172\.(1[6-9]|2\d|3[01])|169\.254|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7]))\.[\d.]+$|^\[f[cde]|\.(local|lan|home|internal|home\.arpa|localhost)$/i.test(h) || !/[.:]/.test(h); } catch { return false; } };
/** Anybody on the way there could read what's sent. */
export const isOverheard = (at: string): boolean => /^http:/i.test(at) && !isNear(at);
/** Where a key may go: nowhere else than where it was given for. */
export const origin = (at: string): string => { try { return new URL(at).origin; } catch { return ""; } };
export const outside = new https.Agent({ keepAlive: true, proxyEnv: process.env } as https.AgentOptions);

/** What's asked, and what comes back. Null: nobody answers there. */
function ask(at: string, { body, key = null, ms = 4000 }: { body?: unknown; key?: string | null; ms?: number } = {}): Promise<Answer | null> {
    return new Promise((done) => {
        let to: URL;
        try { to = new URL(at); } catch { return done(null); }
        const said = body === undefined ? null : Buffer.from(JSON.stringify(body)), secure = to.protocol === "https:";
        const q = (secure ? https : http).request(to, { method: said ? "POST" : "GET", ...(secure ? { agent: outside } : {}), headers: { accept: "application/json", ...(said ? { "content-type": "application/json", "content-length": said.length } : {}), ...(key ? asWho(to.href, key) : {}) } }, (r) => {
            let out = "";
            r.setEncoding("utf8").on("data", (d: string) => { if (out.length < 32 * 1024 * 1024) out += d; }).on("end", () => { let b: unknown = null; try { b = JSON.parse(out); } catch { /* it isn't what was looked for */ } done({ status: r.statusCode ?? 0, body: b }); }).on("error", () => done(null));
        });
        q.setTimeout(ms, () => q.destroy());
        q.on("error", () => done(null));
        q.end(said ?? undefined);
    });
}
/** Most want it the same way. Anthropic's own keys go in a place of their own. */
const asWho = (at: string, key: string): Record<string, string> => (key.startsWith("sk-ant-") && at.includes("/messages") ? { "x-api-key": key } : { authorization: `Bearer ${key}` });

const number = (x: unknown): number | null => (typeof x === "number" && x > 0 ? x : null);
const list = (x: unknown): Json[] => (Array.isArray(x) ? x.filter((y): y is Json => !!y && typeof y === "object") : []);

/** What a service says about its models. They all have the same list, and each says something else in it. */
export function served(body: unknown): LentModel[] {
    return list((body as Json | null)?.data ?? (body as Json | null)?.models).flatMap((m) => {
        const id = str(m.id) || str(m.key), can = Array.isArray(m.supported_parameters) ? m.supported_parameters : null, cost = m.pricing as Json | undefined, price = [Number(cost?.prompt), Number(cost?.completion)].map((x) => x * 1e6);
        const room = number(m.context_length) ?? number(m.max_model_len) ?? number(m.max_context_length) ?? number(m.context_window) ?? number((m.meta as Json | undefined)?.n_ctx) ?? number((m.meta as Json | undefined)?.n_ctx_train);
        return id && !/embed/i.test(str(m.type)) ? [{ id, name: str(m.name) || str(m.display_name) || id, room, tools: can ? can.includes("tools") : (m.capabilities as Json | undefined)?.trained_for_tool_use !== false, ...(price.every((x) => x >= 0) ? { price: price as [number, number] } : {}) }] : [];
    });
}

/** Of one that has less room than it could have: the same, with more. Its name says which one that is. */
export const roomier = (id: string, room: number): string => { const [, name = id, tag = "latest"] = /^(.*?)(?::([^:/]+))?$/.exec(id) ?? []; return `${OUR}${name.toLowerCase().replace(/[^a-z0-9._-]+/g, "-")}:${tag.toLowerCase()}-${Math.round(room / 1024)}k`; };

/** Without what's only for whoever makes the program: whose session that is, and what no other model knows. Claude Code also says
 *  things of its own in the middle of a conversation, and most models can't make anything of that. So they get it along with
 *  what the user says. */
export function plain(body: Json, asks: Speech): Json {
    const { metadata: _, client_metadata: __, context_management: ___, output_config: ____, ...rest } = body;
    if (asks !== "messages" || !list(rest.messages).some((m) => m.role === "system")) return rest;
    const pieces = (c: unknown): Json[] => (typeof c === "string" ? [{ type: "text", text: c }] : list(c)), all: Json[] = [];
    for (const m of rest.messages as Json[]) {
        const aside = m.role === "system", role = aside ? "user" : m.role, last = all.at(-1);
        const content = pieces(m.content).map((p) => (aside && p.type === "text" ? { ...p, text: `<system-reminder>\n${str(p.text)}\n</system-reminder>` } : p));
        // (what a tool gave comes first in a message, or it isn't taken for the answer to that)
        if (last && last.role === role) last.content = [...last.content as Json[], ...content].sort((a, b) => Number(b.type === "tool_result") - Number(a.type === "tool_result")); else all.push({ ...m, role, content });
    }
    return { ...rest, messages: all };
}

/** An error, in the way that the program knows. It doesn't try again with this one. */
const no = (asks: Speech, text: string): string => JSON.stringify(asks === "messages" ? { type: "error", error: { type: "invalid_request_error", message: text } } : { error: { message: text, type: "invalid_request_error", code: null, param: null } });

export class Sources {
    private o: { added(): Source[]; /** What the user has set up, of what's looked for by itself. */ used(): string[]; room(): number; keys: Keys; can(): { id: string; asks: Speech[] }[] };
    private local = new Map<Local, { at: string; on: boolean; speaks: Speech[]; models: LentModel[]; program: string | null }>();
    /** What was learned about a model of Ollama's, by what's in it. */
    private known = new Map<string, LentModel | null>();
    private ready = new Map<string, { room: number; name: Promise<string> }>();

    constructor(o: Sources["o"]) { this.o = o; }

    // ---------- which there are ----------

    /** Those that the user has set up, or added. */
    all(): SourceInfo[] { return this.every().filter((s) => s.used); }
    /** And those on this computer that they haven't. */
    every(): SourceInfo[] {
        const can = this.o.can(), by = (speaks: string[]): string[] => can.filter((h) => h.asks.some((s) => speaks.includes(s))).map((h) => h.id).sort((a, b) => BEST.indexOf(a) - BEST.indexOf(b));
        return [
            // (what was there before is still on the disk. And one that was never asked can most likely be asked in each of those ways)
            ...LOCALS.flatMap((id): SourceInfo[] => { const x = this.local.get(id); return x && (x.on || x.program || x.models.length) ? [{ id, name: LOCAL[id].name, at: `${x.at}/v1`, is: id, speaks: x.speaks, models: x.models, here: true, added: false, used: this.o.used().includes(id), on: x.on, starts: !!x.program, key: false, by: by(x.speaks.length ? x.speaks : SPEECHES) }] : []; }),
            ...this.o.added().map((s): SourceInfo => ({ ...s, here: isHere(s.at), added: true, used: true, on: true, starts: false, key: !!this.key(s), by: by(s.speaks) })),
        ];
    }
    private key(s: Pick<Source, "id" | "at">): string | null {
        const [, to, key] = /^(\S+) (.+)$/s.exec(this.o.keys.get(s.id) ?? "") ?? [];
        return key && to === origin(s.at) ? key : null;
    }
    setKey(s: Pick<Source, "id" | "at">, key: string | null): void { this.o.keys.set(s.id, key ? `${origin(s.at)} ${key}` : null); }

    /** Looks for what runs models on this computer. all: also when the user doesn't use it. */
    async look(all = false): Promise<void> {
        await Promise.all(LOCALS.filter((id) => all || this.o.used().includes(id)).map(async (id) => {
            const at = where(id), found = id === "ollama" ? await this.ollama(at) : await this.lmstudio(at);
            const was = this.local.get(id), speaks = !found ? was?.speaks ?? [] : was?.on && was.speaks.length ? was.speaks : spoken(await knock(`${at}/v1`, null));
            this.local.set(id, { at, on: !!found, speaks, models: found ?? was?.models ?? [], program: id === "ollama" ? locate("ollama", "AGORABLE_OLLAMA", OLLAMAS) : locate("lms", "AGORABLE_LMS", [path.join(os.homedir(), ".lmstudio", "bin")]) });
        }));
    }
    private async ollama(at: string): Promise<LentModel[] | null> {
        const tags = await ask(`${at}/api/tags`), all = (tags?.body as Json | null)?.models;
        if (tags?.status !== 200 || !Array.isArray(all)) return null;
        return (await Promise.all(list(all).filter((m) => m.name && !str(m.name).startsWith(OUR)).map(async (m) => {
            const id = str(m.name), what = `${id} ${str(m.digest)}`;
            if (!this.known.has(what)) {
                const is = (await ask(`${at}/api/show`, { body: { model: id }, ms: 10_000 }))?.body as Json | null, can = Array.isArray(is?.capabilities) ? is.capabilities : null, info = (is?.model_info ?? {}) as Json;
                // (some only turn words into numbers. And some are a door to its cloud, which looks just like the others)
                this.known.set(what, !can?.includes("completion") ? null : { id, name: id.replace(/^hf\.co\/[^/]+\//, ""), room: number(info[`${str(info["general.architecture"])}.context_length`]), tools: can.includes("tools"), ...(m.remote_host || m.remote_model || /[:-]cloud$/.test(id) ? { away: true as const } : { size: number(m.size) ?? undefined }) });
            }
            return this.known.get(what)!;
        }))).filter((m) => m !== null);
    }
    private async lmstudio(at: string): Promise<LentModel[] | null> {
        for (const way of ["v1", "v0"]) {
            const r = await ask(`${at}/api/${way}/models`), all = (r?.body as Json | null)?.[way === "v1" ? "models" : "data"];
            if (!r) return null;
            if (r.status === 200 && Array.isArray(all)) return served(r.body).map((m) => { const size = number(list(all).find((x) => (x.key ?? x.id) === m.id)?.size_bytes); return size ? { ...m, size } : m; });
        }
        return null;
    }
    /** Starts what runs them, the way that the user would. */
    async start(id: string): Promise<void> {
        const x = this.local.get(id as Local);
        if (!x?.program) throw new Error("There's nothing to start.");
        // (asked for a list, Ollama's own command starts its app first when that isn't running)
        await printed(x.program, id === "ollama" ? ["list"] : ["server", "start"], { ms: 60_000, cwd: os.homedir() });
        for (let left = 40; left; left--) { await this.look(true); if (this.local.get(id as Local)?.on) return; await new Promise((r) => setTimeout(r, 500)); }
        throw new Error(`${LOCAL[id as Local].name} was started, and doesn't answer yet.`);
    }

    /** What's at an address: how it can be asked something, and which models it says it has. What's wrong with it is thrown. was: the
     *  one in the settings that this is about. */
    async at(said: string, key: string | null, was: string | null = null): Promise<Pick<Source, "at" | "speaks" | "models" | "is">> {
        const s = said.trim().replace(/\/+$/, ""), full = /^[a-z]+:\/\//i.test(s) ? s : `${/^(localhost|[\d.]+|\[[\da-f:]+\])(:\d+)?(\/|$)/i.test(s) ? "http" : "https"}://${s}`;
        if (!/^https?:\/\/[^\s/]+/i.test(full) || !URL.canParse(full)) throw new Error("That isn't an address. It looks like https://openrouter.ai/api/v1.");
        if (key && !isHere(full) && /^http:/i.test(full)) throw new Error("Without https, anybody on the way could read that key.");
        const k = key || (was ? this.key({ id: was, at: full }) : null), base = full.replace(/\/(messages|responses|chat\/completions|models)$/, "");
        let there = false, closed = false;
        for (const at of /\/v\d+$/.test(base) ? [base] : [`${base}/v1`, base]) {
            const [models, all] = await Promise.all([ask(`${at}/models`, { key: k, ms: 15_000 }), knock(at, k)]), speaks = spoken(all), shut = [models, ...all].some((r) => r && [401, 403].includes(r.status));
            there ||= [models, ...all].some(Boolean);
            closed ||= shut;
            if (!speaks.length || shut && models?.status !== 200) continue;
            // (one that's on another computer needs the same as the one that's here: see roomy)
            const its = await this.ollama(new URL(at).origin);
            return its ? { at, speaks, models: its, is: "ollama" } : { at, speaks, models: served(models?.body) };
        }
        if (closed) throw new Shut(k ? "It doesn't accept that key." : "It wants a key.");
        throw new Error(there ? "Something answers there, but it doesn't run models." : `Nothing answers at ${full}.`);
    }

    // ---------- one of its models ----------

    /** For a program that asks in one of those ways. What's in the way is thrown. */
    lent(model: string, asks: Speech[], url: string): Lent | null {
        const m = lentOf(model);
        if (!m) return null;
        const s = this.all().find((x) => x.id === m.source), is = s?.models.find((x) => x.id === m.id), way = asks.find((x) => s?.speaks.includes(x));
        if (!s) throw new Error(isLocal(m.source) ? `${LOCAL[m.source].name} isn't ${this.o.used().includes(m.source) ? "on this computer any more" : "set up"}.` : `The model ${m.id} came from somewhere that isn't in the settings any more.`);
        // (while it doesn't run, nobody knows what it has. That's said when it's asked something)
        if (s.on && !is) throw new Error(`${s.name} has no model called ${m.id} any more.`);
        if (s.on && !way) throw new Error(s.speaks.length ? `This program can't ask the models of ${s.name}.` : `${s.name} hasn't answered yet: its key may be missing. That's in the settings.`);
        return { name: m.id, url: `${url}/to`, asks: way ?? asks[0]!, here: s.here && !is?.away, room: this.roomOf(s, is) };
    }
    /** (one that isn't on somebody's own computer has as much as it can take) */
    private roomOf(s: SourceInfo, is: LentModel | undefined): number { return !is?.away && (s.here || s.is) ? Math.min(is?.room ?? ROOM, this.o.room()) : is?.room ?? FAR; }

    /** What a program asks its model goes there, and what comes back goes to the program as it comes. trouble: what's wrong, in
     *  words, or null when it isn't any more; and what has to be started, when that's all. */
    async pass(model: string, asks: Speech, body: Json, headers: http.IncomingHttpHeaders, res: http.ServerResponse, trouble: (why: string | null, starts: string | null) => void): Promise<void> {
        const m = lentOf(model), s = this.all().find((x) => x.id === m?.source), wrong = (err: unknown): void => { const why = err instanceof Error ? err.message : String(err); trouble(why, err instanceof Off && s?.starts ? s.id : null); if (res.headersSent) { res.end(); return; } res.writeHead(400, { "content-type": "application/json" }); res.end(no(asks, why)); };
        if (!m || !s) return wrong("That model isn't in the settings any more.");
        const anthropic = origin(s.at) === "https://api.anthropic.com", said = anthropic ? body : plain(body, asks), gone = new AbortController(), key = this.key(s), to = `${s.at}/${asks}`;
        const also = Object.fromEntries(["anthropic-version", ...(anthropic ? ["anthropic-beta"] : [])].flatMap((h) => (headers[h] ? [[h, String(headers[h])]] : [])));
        res.on("close", () => { if (!res.writableEnded) gone.abort(); });
        for (let again = true; ; again = false) {
            let name: string;
            try { name = await this.roomy(s, m.id); } catch (err) { return wrong(err); }
            let r: http.IncomingMessage;
            try { r = await sent(to, { ...said, model: name }, { ...also, ...(key ? asWho(to, key) : {}), accept: str(headers.accept) || "*/*" }, gone.signal); } catch (err) { return gone.signal.aborted ? undefined : wrong(unreachable(s, err)); }
            const status = r.statusCode ?? 500;
            if (status < 400) {
                trouble(null, null);
                res.writeHead(status, { "content-type": r.headers["content-type"] ?? "application/json", "cache-control": "no-cache" });
                r.on("error", () => res.destroy());
                r.pipe(res);
                return;
            }
            const text = await whole(r), why = reason(text);
            // (somebody has taken away the one with more room: it's made again)
            if (again && status === 404 && name !== m.id) { this.ready.delete(model); continue; }
            const is = words(s, m.id, status, why);
            if (is.over) return wrong(is.text);
            trouble(is.text, null);
            res.writeHead(status, { "content-type": "application/json", ...(r.headers["retry-after"] ? { "retry-after": r.headers["retry-after"] } : {}) });
            res.end(text);
            return;
        }
    }

    /** Its name once there's enough room for a conversation. Most computers get 4,000 tokens from Ollama, whatever the model could
     *  take, and it forgets what doesn't fit without a word. That can't be asked for along with a question. So there's another
     *  one of the same, that only says how much: it takes no space, and it's there in a moment. */
    private roomy(s: SourceInfo, id: string): Promise<string> {
        const is = s.models.find((m) => m.id === id), model = `${id}@${s.id}`, was = this.ready.get(model), room = this.roomOf(s, is);
        if (!s.is || is?.away) return Promise.resolve(id);
        if (was?.room === room) return was.name;
        const name = s.is === "ollama" ? this.more(s, id, room) : this.load(s, id, room);
        this.ready.set(model, { room, name });
        name.catch(() => { if (this.ready.get(model)?.name === name) this.ready.delete(model); });
        return name;
    }
    private async more(s: SourceInfo, id: string, room: number): Promise<string> {
        const at = new URL(s.at).origin, name = roomier(id, room), r = await ask(`${at}/api/create`, { body: { model: name, from: id, parameters: { num_ctx: room }, stream: false }, ms: 60_000 });
        if (!r) throw unreachable(s, null);
        if (r.status !== 200) throw new Error(r.status === 404 ? `${s.name} has no model called ${id} any more.` : `${s.name}: ${reason(JSON.stringify(r.body)) || r.status}`);
        // (one that was made for more room, or for less, is of no use any more)
        const all = list(((await ask(`${at}/api/tags`))?.body as Json | null)?.models).map((m) => str(m.name)), same = name.replace(/\d+k$/, "");
        for (const old of all) if (old !== name && old.startsWith(same) && /^\d+k$/.test(old.slice(same.length))) await remove(`${at}/api/delete`, { model: old });
        return name;
    }
    /** (LM Studio loads one by itself when it's asked, with the room that it has for it) */
    private async load(s: SourceInfo, id: string, room: number): Promise<string> {
        const at = new URL(s.at).origin, is = list(((await ask(`${at}/api/v1/models`))?.body as Json | null)?.models).find((m) => m.key === id);
        if (is && !list(is.loaded_instances).length) await ask(`${at}/api/v1/models/load`, { body: { model: id, context_length: room }, ms: 10 * 60_000 });
        return id;
    }
}

// ---------- where they are, and what they say ----------

const OLLAMAS = process.platform === "win32" ? [path.join(process.env.LOCALAPPDATA ?? os.homedir(), "Programs", "Ollama")] : ["/Applications/Ollama.app/Contents/Resources"];
function where(id: Local): string {
    const said = process.env[id === "ollama" ? "AGORABLE_OLLAMA_AT" : "AGORABLE_LMSTUDIO_AT"];
    if (said || id === "lmstudio") return said || "http://127.0.0.1:1234";
    // (the user may have told it to listen somewhere else. "0.0.0.0" is all there is, and nobody can be asked there)
    const [, secure, host, port] = /^(?:(https?):\/\/)?(\[[^\]]+\]|[^:/]*)(?::(\d+))?\/?$/.exec(process.env.OLLAMA_HOST?.trim() ?? "") ?? [];
    return `${secure ?? "http"}://${!host || host === "0.0.0.0" || host === "[::]" ? "127.0.0.1" : host}:${port ?? 11434}`;
}
/** Asks it nothing, in each of the three ways. Whoever has one of them says what's missing, and whoever hasn't says that there's
 *  no such address. */
const knock = (at: string, key: string | null): Promise<(Answer | null)[]> => Promise.all(SPEECHES.map((s) => ask(`${at}/${s}`, { body: {}, key, ms: 15_000 })));
const spoken = (all: (Answer | null)[]): Speech[] => SPEECHES.filter((_, i) => { const r = all[i]; return !!r && r.body !== null && (r.status === 500 || r.status >= 400 && r.status < 500 && ![401, 403, 404, 405, 410].includes(r.status)); });

function sent(at: string, body: Json, headers: Record<string, string>, gone: AbortSignal): Promise<http.IncomingMessage> {
    const said = Buffer.from(JSON.stringify(body)), to = new URL(at), secure = to.protocol === "https:";
    // (a model that has to be loaded first, or a slow computer, may take minutes before the first word)
    const once = (): Promise<http.IncomingMessage> => new Promise((done, fail) => {
        let over = false;
        const q = (secure ? https : http).request(to, { method: "POST", signal: gone, ...(secure ? { agent: outside } : {}), headers: { ...headers, "content-type": "application/json", "content-length": said.length } }, (r) => { over = true; done(r); });
        // (a connection that was kept from before may have been closed there in the meantime. But one that breaks in the middle of an answer is no
        // reason to ask for another one: it would be paid for, and nobody would hear it)
        q.on("error", (err: NodeJS.ErrnoException) => (over ? undefined : q.reusedSocket && err.code === "ECONNRESET" && !gone.aborted ? once().then(done, fail) : fail(err))).end(said);
    });
    return once();
}
const remove = (at: string, body: unknown): Promise<void> => new Promise((done) => { const said = JSON.stringify(body); http.request(at, { method: "DELETE", headers: { "content-type": "application/json", "content-length": Buffer.byteLength(said) } }, (r) => { r.resume().on("end", () => done()).on("error", () => done()); }).on("error", () => done()).end(said); });
export const whole = (r: http.IncomingMessage, most = 65_536): Promise<string> => new Promise((done) => { let out = ""; r.setEncoding("utf8").on("data", (d: string) => { if (out.length < most) out += d; }).on("end", () => done(out)).on("error", () => done(out)); });

/** What it says is wrong. They all write that down in another way. */
export function reason(text: string): string {
    let b: unknown;
    // (a page may be very long, and what matters is at its beginning)
    try { b = JSON.parse(text); } catch { return short(text.slice(0, 20_000).replace(/<(script|style)[\s\S]*?<\/\1>|<[^<>]*>/gi, " "), 200); }
    const of = (x: unknown): string => (typeof x === "string" ? x : Array.isArray(x) ? of(x[0]) : x && typeof x === "object" ? of((x as Json).message ?? (x as Json).error ?? (x as Json).detail ?? "") : "");
    return short(of(b).slice(0, 20_000), 240);
}
/** over: trying again wouldn't help. */
function words(s: SourceInfo, id: string, status: number, why: string): { text: string; over: boolean } {
    const says = why ? `${s.name}: ${why}` : `${s.name} says no (${status}).`;
    if ([401, 403].includes(status)) return { text: s.key ? `${s.name} doesn't accept the key it was given. Another one goes in the settings.` : `${s.name} wants a key. It goes in the settings.`, over: true };
    if (status === 402) return { text: `There's no money left at ${s.name}${why ? `: ${why}` : "."}`, over: true };
    if (status === 404) return { text: `${s.name} has no model called ${id}${why ? ` (${why})` : "."}`, over: true };
    if (/does(n't| not) support tools/i.test(why)) return { text: `${id} can't use tools, and nobody can work here without.`, over: true };
    if (status === 429) return { text: why ? says : `${s.name} has too much to do. Try again in a moment.`, over: false };
    return { text: says, over: status < 500 && status !== 408 && status !== 409 };
}
function unreachable(s: SourceInfo, err: unknown): Error {
    const code = str((err as { code?: string } | null)?.code);
    if (s.here) return new Off(s.added ? `Nothing answers at ${s.at}.` : `${s.name} isn't running on this computer.`);
    return new Error(`${s.name} can't be reached${code ? ` (${code})` : ""}.`);
}
