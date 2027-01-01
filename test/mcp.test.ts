// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody pastes to add a server with tools: each website shows something else, and they're all the same.

import assert from "node:assert/strict";
import { test } from "node:test";
import { fits, isKey, joined, nameOf, serversIn, split } from "../src/shared/mcp.ts";

const at = (name: string, at: string, with_: Record<string, string> = {}) => ({ name, at, runs: "", with: with_ }), runs = (name: string, runs: string, with_: Record<string, string> = {}) => ({ name, at: "", runs, with: with_ });
const one = (text: string) => { const all = serversIn(text); assert.equal(all.length, 1, text); return all[0]; };

test("an address", () => {
    assert.deepEqual(one("https://mcp.linear.app/mcp"), at("Linear", "https://mcp.linear.app/mcp"));
    assert.deepEqual(one("  mcp.notion.com/mcp \n"), at("Notion", "https://mcp.notion.com/mcp"));
    const names = (all: string[]): string[] => all.map((a) => nameOf({ at: a, runs: "" }));
    assert.deepEqual(names(["https://api.githubcopilot.com/mcp/", "https://learn.microsoft.com/api/mcp", "https://docs.mcp.cloudflare.com/mcp", "https://my-tools.someone.workers.dev/mcp", "http://localhost:3845/mcp", "http://127.0.0.1/", "https://mcp.example.co.uk/"]),
        ["GitHub", "Microsoft", "Cloudflare", "Someone", "Local 3845", "Local", "Example"]);
});

test("a command", () => {
    assert.deepEqual(one("npx -y @modelcontextprotocol/server-filesystem C:\\notes \"C:\\my files\""), runs("Filesystem", 'npx -y @modelcontextprotocol/server-filesystem C:\\notes "C:\\my files"'));
    assert.deepEqual(one("$ GITHUB_TOKEN=ghp_abcdefgh12345678 LOG=debug npx -y some-mcp"), runs("Some", "npx -y some-mcp", { GITHUB_TOKEN: "ghp_abcdefgh12345678", LOG: "debug" }));
    assert.deepEqual(one("docker run -i --rm \\\n  -e GITHUB_PERSONAL_ACCESS_TOKEN \\\n  ghcr.io/github/github-mcp-server"), runs("Github", "docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server"));
    const names = (all: string[]): string[] => all.map((r) => nameOf({ at: "", runs: r }));
    assert.deepEqual(names(["npx @playwright/mcp@latest", "npx -y @upstash/context7-mcp", "npx -y @notionhq/notion-mcp-server", "uvx mcp-server-git --repository C:\\x", "uv run --directory /tools/weather weather.py", "uvx --from git+https://github.com/x/serena serena start-mcp-server", "python -m mcp_server_time", "node E:\\tools\\my-memory\\dist\\index.js", "C:\\tools\\garden.exe", "bunx figma-developer-mcp --stdio"]),
        ["Playwright", "Context7", "Notion", "Git", "Weather", "Serena", "Time", "My memory", "Garden", "Figma developer"]);
    // (what only helps a program that can't go anywhere by itself isn't needed here)
    assert.deepEqual(one('npx -y mcp-remote@latest https://mcp.sentry.dev/mcp --header "X-Team: blue"'), at("Sentry", "https://mcp.sentry.dev/mcp", { "X-Team": "blue" }));
    assert.deepEqual(one("cmd /c npx -y @playwright/mcp"), runs("Playwright", "npx -y @playwright/mcp"));
});

test("settings, as JSON", () => {
    assert.deepEqual(serversIn(`{
        // as in an editor
        "mcpServers": {
            "github": { "command": "npx", "args": ["-y", "@modelcontextprotocol/server-github"], "env": { "GITHUB_PERSONAL_ACCESS_TOKEN": "<YOUR_TOKEN>", "GITHUB_HOST": "https://github.com" } },
            "linear": { "type": "http", "url": "https://mcp.linear.app/mcp", "headers": { "Authorization": "Bearer \${LINEAR_KEY}" } },
        },
    }`), [runs("github", "npx -y @modelcontextprotocol/server-github", { GITHUB_PERSONAL_ACCESS_TOKEN: "", GITHUB_HOST: "https://github.com" }), at("linear", "https://mcp.linear.app/mcp", { Authorization: "" })]);
    // (without what's around it, as many show it)
    assert.deepEqual(one('"files": {\n  "command": "npx",\n  "args": ["-y", "server-files", "C:\\\\my files"]\n},'), runs("files", 'npx -y server-files "C:\\my files"'));
    assert.deepEqual(one('{ "command": "uvx", "args": ["mcp-server-time"] }'), runs("Time", "uvx mcp-server-time"));
    // (the others call it something else)
    assert.deepEqual(one('{ "inputs": [{ "type": "promptString", "id": "key", "password": true }], "servers": { "ctx": { "type": "http", "url": "https://mcp.context7.com/mcp", "headers": { "X-Key": "${input:key}" } } } }'), at("ctx", "https://mcp.context7.com/mcp", { "X-Key": "" }));
    assert.deepEqual(one('{ "mcp": { "notes": { "type": "local", "command": ["bun", "x", "notes-mcp"], "environment": { "DIR": "/n" }, "enabled": true } } }'), runs("notes", "bun x notes-mcp", { DIR: "/n" }));
    assert.deepEqual(one('{ "mcpServers": { "far": { "serverUrl": "https://far.example/mcp" } } }'), at("far", "https://far.example/mcp"));
    assert.deepEqual(one('{ "name": "here", "command": "C:\\\\Program Files\\\\x\\\\y.exe" }'), runs("here", '"C:\\Program Files\\x\\y.exe"'));
    assert.deepEqual(one('{"mcpServers":{"w":{"command":"cmd","args":["/c","npx","-y","mcp-remote","https://w.example/sse"]}}}'), at("w", "https://w.example/sse"));
});

test("settings, as TOML", () => {
    assert.deepEqual(serversIn(`# ~/.codex/config.toml
[mcp_servers.context7]
command = "npx"
args = [
    "-y",
    "@upstash/context7-mcp", # the newest
]
startup_timeout_sec = 20.0

[mcp_servers.context7.env]
CONTEXT7_API_KEY = "YOUR_API_KEY"
DIR = 'C:\\notes'

[mcp_servers."figma"]
url = "https://mcp.figma.com/mcp"
bearer_token_env_var = "FIGMA_OAUTH_TOKEN"
http_headers = { "X-Figma-Region" = "us-east-1" }
`), [runs("context7", "npx -y @upstash/context7-mcp", { CONTEXT7_API_KEY: "", DIR: "C:\\notes" }), at("figma", "https://mcp.figma.com/mcp", { "X-Figma-Region": "us-east-1", Authorization: "" })]);
});

test("a command that adds it to another program", () => {
    assert.deepEqual(one("claude mcp add --transport http sentry https://mcp.sentry.dev/mcp"), at("sentry", "https://mcp.sentry.dev/mcp"));
    assert.deepEqual(one('claude mcp add -s user -t http secure https://api.example.com/mcp -H "Authorization: Bearer your-token" -H "X-Team: blue"'), at("secure", "https://api.example.com/mcp", { Authorization: "", "X-Team": "blue" }));
    assert.deepEqual(one("claude mcp add airtable --env AIRTABLE_API_KEY=YOUR_KEY -- npx -y airtable-mcp-server"), runs("airtable", "npx -y airtable-mcp-server", { AIRTABLE_API_KEY: "" }));
    assert.deepEqual(one("claude mcp add -e A=1 B=2 both -- node both.js --port 3"), runs("both", "node both.js --port 3", { A: "1", B: "2" }));
    assert.deepEqual(one(`claude mcp add-json -s user weather '{"type":"http","url":"https://weather.example/mcp"}'`), at("weather", "https://weather.example/mcp"));
    assert.deepEqual(one("codex mcp add linear --url https://mcp.linear.app/mcp --bearer-token-env-var LINEAR"), at("linear", "https://mcp.linear.app/mcp", { Authorization: "" }));
    assert.deepEqual(one("codex mcp add ctx -- npx -y @upstash/context7-mcp"), runs("ctx", "npx -y @upstash/context7-mcp"));
});

test("what's none of that says so", () => {
    for (const [text, why] of [["", /nothing in there/], ["{ \"a\": 1 }", /no MCP server/], ["{ \"mcpServers\": { \"a\": { \"command\"", /can't be read/], ["claude mcp add linear", /doesn't say where/], ["First do this.\nThen do that.", /isn't one command/]] as const) assert.throws(() => serversIn(text), why, text);
});

test("what's typed comes back as it was", () => {
    for (const all of [["npx", "-y", "a b"], ["a", 'say "hi" to', "it's"], ["--json", '{"a": "b c"}'], ["C:\\x y\\z.exe", "both \" and '"], ['"']]) assert.deepEqual(split(joined(all)), all, joined(all));
});

test("what goes along with one can be sent", () => {
    assert.deepEqual([fits("Authorization", " Bearer a\u200Bb\n", true), fits("API_KEY", "één\ntwo", false), fits("X-Café".replace("é", "e"), "é", true)], ["Bearer ab", "één\ntwo", "é"]);
    // (as when a website only shows dots)
    assert.throws(() => fits("Authorization", "Bearer sk-••••", true), /^Error: There's a “•” in Authorization, and that can't be sent\. Is it all of it\?$/);
    assert.throws(() => fits("Authorization", "Bearer a\nb", true), /a line break in Authorization/);
    for (const [name, far] of [["My key", true], ["Clé", true], ["", true], ["MY KEY", false], ["A=B", false], ["", false]] as const) assert.throws(() => fits(name, "x", far), /can't be a name for that/, name);
});

test("what's locked up", () => {
    for (const [k, v] of [["GITHUB_TOKEN", ""], ["Authorization", "Bearer x"], ["X-Api-Key", "1"], ["GITLAB_PAT", ""], ["DB", "postgres://me:secret@db.example/x"], ["WHO", "ghp_0123456789abcdef"], ["X", "a8f5f167f44f4964e6c998dee827110c"]] as const) assert.equal(isKey(k, v), true, `${k}=${v}`);
    for (const [k, v] of [["LOG_LEVEL", "debug"], ["ROOT", "C:\\notes\\of\\mine\\and\\others\\1"], ["PORT", "3000"], ["URL", "https://github.com/some/long/path/that/is/public"], ["PATTERN", "x"]] as const) assert.equal(isKey(k, v), false, `${k}=${v}`);
});
