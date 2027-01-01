// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A stand-in for what runs models: Ollama, LM Studio, and a service that's paid by the word. As with the real ones: each lists
// its models in a way of its own, says 400 to an empty question where there's such an address and 404 where there isn't, and
// answers a piece at a time. What it was asked is kept, so that a test can look at it.
//
// A model says who it is, and what it was told last.

import * as http from "node:http";
import type { AddressInfo } from "node:net";

export interface Asked { way: string; model: string; words: string; body: Record<string, any>; headers: http.IncomingHttpHeaders; /** Whoever asked has gone before the end. */ gone?: boolean }
interface Has { room?: number; tools?: boolean; price?: [string, string]; name?: string; cloud?: boolean; words?: boolean; loaded?: boolean }

export async function models(kind: "ollama" | "lmstudio" | "paid", has: Record<string, Has>, { key = null, ways = ["messages", "responses", "chat/completions"] }: { key?: string | null; ways?: string[] } = {}) {
    const it = {
        kind, has, key, ways, asked: [] as Asked[], /** What was asked of it besides, as "POST /api/create", and with what. */ did: [] as { what: string; body: Record<string, any> }[],
        /** Not running: whoever knocks gets no answer. */
        off: false,
        /** What it says instead of an answer, until that's null again. */
        no: null as { status: number; body: unknown } | null,
        /** It takes that long before the last piece of an answer, in ms. */
        slow: 0, /** The connection breaks after the first piece of an answer. */ breaks: false, at: "",
        close: (): Promise<void> => new Promise((done) => { server.closeAllConnections(); server.close(() => done()); }),
        [Symbol.asyncDispose]: (): Promise<void> => it.close(),
    };
    const server = http.createServer((req, res) => void (async () => {
        const url = (req.url ?? "").replace(/\?.*$/, "");
        if (url === "/on") { it.off = false; return void res.end("{}"); }
        if (it.off) return void req.socket.destroy();
        let text = "";
        for await (const d of req.setEncoding("utf8")) text += d;
        const body = JSON.parse(text || "{}"), say = (what: unknown, status = 200): void => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(what)); }, own = Object.entries(it.has);
        if (kind === "ollama") {
            if (url === "/api/tags") return say({ models: own.map(([name, m]) => ({ name, model: name, size: 5e9, digest: `${name}-1`, ...(m.cloud ? { remote_host: "https://ollama.com", remote_model: name } : {}) })) });
            if (url.startsWith("/api/")) it.did.push({ what: `${req.method} ${url}`, body });
            const m = it.has[body.model];
            if (url === "/api/show") return m ? say({ capabilities: m.words ? ["embedding"] : ["completion", ...(m.tools === false ? [] : ["tools"])], model_info: { "general.architecture": "cake", "cake.context_length": m.room ?? 131_072 } }) : say({ error: `model '${body.model}' not found` }, 404);
            if (url === "/api/create") { const from = it.has[body.from]; if (!from) return say({ error: "no such model" }, 404); it.has[body.model] = { ...from }; return say({ status: "success" }); }
            if (url === "/api/delete") { delete it.has[body.model]; return say({}); }
        }
        if (kind === "lmstudio") {
            if (url === "/api/v1/models") return say({ models: own.map(([id, m]) => ({ type: m.words ? "embedding" : "llm", key: id, display_name: m.name ?? id, size_bytes: 5e9, max_context_length: m.room ?? 131_072, capabilities: { trained_for_tool_use: m.tools !== false }, loaded_instances: m.loaded ? [{ id, config: { context_length: 8192 } }] : [] })) });
            if (url === "/api/v1/models/load") { it.did.push({ what: `${req.method} ${url}`, body }); it.has[body.model]!.loaded = true; return say({ status: "loaded" }); }
        }
        const base = kind === "paid" ? "/api/v1" : "/v1", way = url.startsWith(`${base}/`) ? url.slice(base.length + 1) : "";
        if (way === "models" && req.method === "GET") return say({ data: own.map(([id, m]) => ({ id, name: m.name ?? id, context_length: m.room ?? 131_072, supported_parameters: m.tools === false ? ["temperature"] : ["temperature", "tools"], ...(m.price ? { pricing: { prompt: m.price[0], completion: m.price[1] } } : {}) })) });
        if (!it.ways.includes(way) || req.method !== "POST") return say({ error: { message: "Not found" } }, 404);
        if (it.key && req.headers.authorization !== `Bearer ${it.key}`) return say({ error: { message: "No auth credentials found", code: 401 } }, 401);
        if (!body.model) return say({ error: { message: "model is required" } }, 400);
        const last = (body.messages ?? body.input).at(-1).content, words = typeof last === "string" ? last : last.map((p: { text?: string }) => p.text ?? "").join("\n"), one: Asked = { way, model: body.model, words, body, headers: req.headers };
        it.asked.push(one);
        res.on("close", () => { if (!res.writableEnded) one.gone = true; });
        if (it.no) return say(it.no.body, it.no.status);
        if (!it.has[body.model]) return say({ error: { message: `model '${body.model}' not found` } }, 404);
        res.writeHead(200, { "content-type": "text/event-stream" });
        const pieces = [`I'm ${body.model}. `, `You said: ${words}`], tell = (x: Record<string, unknown>): void => { res.write(way === "chat/completions" ? `data: ${JSON.stringify(x)}\n\n` : `event: ${x.type}\ndata: ${JSON.stringify(x)}\n\n`); };
        for (const [i, p] of pieces.entries()) {
            if (i && it.slow) await new Promise((r) => setTimeout(r, it.slow));
            if (i && it.breaks) return void setTimeout(() => req.socket.resetAndDestroy(), 50);
            tell(way === "messages" ? { type: "content_block_delta", index: 0, delta: { type: "text_delta", text: p } } : way === "responses" ? { type: "response.output_text.delta", delta: p } : { choices: [{ index: 0, delta: { content: p } }] });
        }
        res.end(way === "chat/completions" ? "data: [DONE]\n\n" : "");
    })().catch(() => res.destroy()));
    await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
    it.at = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    return it;
}
