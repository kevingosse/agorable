// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What somebody pastes to add a server with tools: each website shows something else, and they're all the same.

import assert from "node:assert/strict";
import { test } from "node:test";
import { filled, fits, gaps, inAddress, isKey, joined, nameOf, settled, split } from "../src/shared/mcp.ts";
import { serversIn } from "../src/shared/pasted.ts";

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
    assert.deepEqual(one("docker run -i --rm \\\n  -e GITHUB_PERSONAL_ACCESS_TOKEN \\\n  ghcr.io/github/github-mcp-server"), runs("Github", "docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN ghcr.io/github/github-mcp-server", { GITHUB_PERSONAL_ACCESS_TOKEN: "" }));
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
    for (const all of [["npx", "-y", "a b"], ["a", 'say "hi" to', "it's"], ["--json", '{"a": "b c"}'], ["C:\\x y\\z.exe", "both \" and '"], ['"'], ["C:\\x y\\", "next one"], ['{\\"a\\":\\"b\\"}', "x"], ["it's \\", 'a\\"b'], ["/Users/me/My Folder/x", "C:/a\\b", "/a\\(b"], ["", "x"], ["<a", "b>", "c<d"], ["\\\\server\\share one\\", "y"]]) assert.deepEqual(split(joined(all)), all, joined(all));
    // (as it's typed on a Mac, where a space in a path has something in front of it. On Windows that's what's between two folders)
    assert.deepEqual([split("/Users/me/My\\ Folder/server --x"), split('"C:\\my tools\\" C:\\x\\ y')], [["/Users/me/My Folder/server", "--x"], ["C:\\my tools\\", "C:\\x\\", "y"]]);
});

test("what goes along with one can be sent", () => {
    assert.deepEqual([fits("Authorization", " Bearer a\u200Bb\n", true), fits("API_KEY", "één\ntwo", false), fits("X-Café".replace("é", "e"), "é", true)], ["Bearer ab", "één\ntwo", "é"]);
    // (as when a website only shows dots)
    assert.throws(() => fits("Authorization", "Bearer sk-••••", true), /^Error: There's a “•” in Authorization, and that can't be sent\. Is it all of it\?$/);
    assert.throws(() => fits("Authorization", "Bearer a\nb", true), /a line break in Authorization/);
    for (const [name, far] of [["My key", true], ["Clé", true], ["", true], ["MY KEY", false], ["A=B", false], ["", false]] as const) assert.throws(() => fits(name, "x", far), /can't be a name for that/, name);
});

test("what's locked up", () => {
    for (const [k, v] of [["GITHUB_TOKEN", ""], ["Authorization", "Bearer x"], ["X-Api-Key", "1"], ["GITLAB_PAT", ""], ["DB", "postgres://me:secret@db.example/x"], ["WHO", "ghp_0123456789abcdef"], ["X", "a8f5f167f44f4964e6c998dee827110c"], ["HOOK", "https://hooks.example/T02/B02/Abcdef123456ghij78"], ["PASSWORD", "1234"]] as const) assert.equal(isKey(k, v), true, `${k}=${v}`);
    for (const [k, v] of [["LOG_LEVEL", "debug"], ["MAX_TOKENS", "4096"], ["AUTH_TYPE", "bearer"], ["AUTH_URL", "https://auth.example/login"], ["GOOGLE_APPLICATION_CREDENTIALS", "C:\\me\\creds.json"], ["AUTHOR", "me"], ["KEYBOARD", "us"], ["ROOT", "C:\\notes\\of\\mine\\and\\others\\1"], ["PORT", "3000"], ["URL", "https://github.com/some/long/path/that/is/public"], ["PATTERN", "x"]] as const) assert.equal(isKey(k, v), false, `${k}=${v}`);
});

const UUID = "3f2a9c1e-7b4d-4e8a-9f0c-1d2e3f4a5b6c", HEX = "a8f5f167f44f4964e6c998dee827110c";
/** What becomes of it when it's pasted: where it is then, or what starts it, and what was taken out of that. */
const sorted = (text: string): unknown[] => serversIn(text).flatMap(({ at, runs, with: more }) => [at || runs, more]);

test("a key that's in an address is taken out of it", () => {
    for (const [text, at, more] of [
        [`https://mcp.exa.ai/mcp?exaApiKey=${UUID}`, "https://mcp.exa.ai/mcp?exaApiKey=${exaApiKey}", { exaApiKey: UUID }],
        // (what stands there on the website, for what only they have)
        ["https://mcp.exa.ai/mcp?exaApiKey=your-exa-api-key", "https://mcp.exa.ai/mcp?exaApiKey=${exaApiKey}", { exaApiKey: "" }],
        ["https://mcp.exa.ai/mcp?exaApiKey=${EXA_KEY}&tools=crawling", "https://mcp.exa.ai/mcp?exaApiKey=${EXA_KEY}&tools=crawling", { EXA_KEY: "" }],
        ["https://x.example.com/<tenant>/mcp", "https://x.example.com/${tenant}/mcp", { tenant: "" }],
        [`https://mcp.tavily.com/mcp/?tavilyApiKey=tvly-dev-${HEX}`, "https://mcp.tavily.com/mcp/?tavilyApiKey=${tavilyApiKey}", { tavilyApiKey: `tvly-dev-${HEX}` }],
        ["https://mcp.zapier.com/api/mcp/s/NjM4ZjA5YmQtOTk3Yi00==/mcp", "https://mcp.zapier.com/api/mcp/s/${key}/mcp", { key: "NjM4ZjA5YmQtOTk3Yi00==" }],
        [`https://x.app.n8n.cloud/mcp/${UUID}/sse`, "https://x.app.n8n.cloud/mcp/${key}/sse", { key: UUID }],
        [`https://server.smithery.ai/@x/y/mcp?api_key=${UUID}&profile=nice-cat-9x2k1a`, "https://server.smithery.ai/@x/y/mcp?api_key=${api_key}&profile=nice-cat-9x2k1a", { api_key: UUID }],
        ["https://me:hunter2@example.com/mcp", "https://me:${password}@example.com/mcp", { password: "hunter2" }],
        [`https://a.example/mcp?key=${HEX}&api%20key=b%20c1`, "https://a.example/mcp?key=${key}&api%20key=${api-key}", { key: HEX, "api-key": "b c1" }],
    ] as const) assert.deepEqual(sorted(text), [at, more], text);
    // (and nothing else is)
    for (const at of ["https://mcp.exa.ai/mcp?tools=web_search_exa,crawling", "https://api.supabase.com/mcp?project_ref=abcdefghijklmnopqrst&read_only=true", "https://api.githubcopilot.com/mcp/x/repos/readonly", "https://learn.microsoft.com/api/mcp?maxTokenBudget=2000", "https://gitmcp.io/some-owner/some-long-repository-name-v2"]) assert.deepEqual(sorted(at), [at, {}]);
    assert.throws(() => serversIn("https://<tenant>.example.com/mcp"), /That address isn't complete/);
});

test("and so is one that's in a command", () => {
    for (const [text, runs, more] of [
        [`npx -y tavily-mcp --api-key ${HEX}`, "npx -y tavily-mcp --api-key ${api-key}", { "api-key": HEX }],
        [`npx -y some-mcp --api-key=${HEX} --port 3000`, "npx -y some-mcp --api-key=${api-key} --port 3000", { "api-key": HEX }],
        ["npx -y some-mcp --token <your-token> --max-tokens 4096 --auth none", "npx -y some-mcp --token ${token} --max-tokens 4096 --auth none", { token: "" }],
        ["npx -y figma-developer-mcp --figma-api-key=YOUR-KEY --stdio", "npx -y figma-developer-mcp --figma-api-key=${figma-api-key} --stdio", { "figma-api-key": "" }],
        ["npx -y some-mcp --folder <path to your folder>", "npx -y some-mcp --folder ${folder}", { folder: "" }],
        ["npx -y @modelcontextprotocol/server-postgres postgresql://me:s3cr3t@localhost:5432/db", "npx -y @modelcontextprotocol/server-postgres postgresql://me:${password}@localhost:5432/db", { password: "s3cr3t" }],
        ["docker run -i --rm -e GITHUB_TOKEN=ghp_abcdefgh12345678 -e LOG=debug ghcr.io/github/github-mcp-server", "docker run -i --rm -e GITHUB_TOKEN=${GITHUB_TOKEN} -e LOG=debug ghcr.io/github/github-mcp-server", { GITHUB_TOKEN: "ghp_abcdefgh12345678" }],
        ["docker run -v <folder>:/data -e TOKEN=<your token> mcp/x", "docker run -v ${folder}:/data -e TOKEN=${TOKEN} mcp/x", { folder: "", TOKEN: "" }],
        [`npx -y supergateway --streamableHttp https://x.example/mcp --header "Authorization: Bearer ${HEX}"`, 'npx -y supergateway --streamableHttp https://x.example/mcp --header "Authorization: Bearer ${Authorization}"', { Authorization: HEX }],
        [`npx -y @smithery/cli@latest run @x/y --key ${UUID} --config "{\\"apiKey\\":\\"abc123\\",\\"mode\\":\\"fast\\"}"`, `npx -y @smithery/cli@latest run @x/y --key \${key} --config '{"apiKey":"\${apiKey}","mode":"fast"}'`, { key: UUID, apiKey: "abc123" }],
        ["npx -y airtable-mcp-server patAbCd1234567890.0a1b2c3d4e5f60718293a4b5c6d7e8f9", "npx -y airtable-mcp-server ${key}", { key: "patAbCd1234567890.0a1b2c3d4e5f60718293a4b5c6d7e8f9" }],
        // (an editor asks for it, or has it from somewhere else)
        ['{"servers":{"gh":{"command":"docker","args":["run","-i","-e","GITHUB_TOKEN=${input:github_token}","mcp/x"]}}}', "docker run -i -e GITHUB_TOKEN=${github_token} mcp/x", { github_token: "" }],
        [`{"mcpServers":{"a":{"command":"npx","args":["mcp-remote","https://a.example/mcp","--header","Authorization:\${AUTH}"],"env":{"AUTH":"Bearer ${HEX}"}}}}`, "https://a.example/mcp", { Authorization: `Bearer ${HEX}` }],
        ['{"mcpServers":{"b":{"url":"${BASE:-https://b.example}/mcp?key=${B_KEY}"}}}', "https://b.example/mcp?key=${B_KEY}", { B_KEY: "" }],
    ] as const) assert.deepEqual(sorted(text), [runs, more], text);
    for (const runs of ["docker run -i --rm -e LOG ghcr.io/github/github-mcp-server", "uvx mcp-server-git --repository C:\\code\\my-project-2026", "npx -y mcp-server-kubernetes-tools-v2 --namespace prod-eu-west-1", "node /opt/a/b.js --key-file /etc/keys/one.pem", "npx chrome-devtools-mcp@latest --browser-url=http://127.0.0.1:9222", "uvx --from git+https://github.com/oraios/serena@a1b2c3d4e5f6a7b8c9d0 serena start-mcp-server", "java -jar C:/tools/server-1.2.3-SNAPSHOT.jar"]) assert.deepEqual(sorted(runs), [runs, {}]);
});

test("where it goes, it's put back, and what anybody may read is written there", () => {
    const all = { k: "a+b/c==", p: "/Users/me/My Folder", LOG: "1" };
    assert.equal(filled("https://x.example/a?k=${k}&z=${z}", all, inAddress), "https://x.example/a?k=a%2Bb%2Fc==&z=${z}");
    assert.deepEqual(split("npx some-mcp --in=${p} ${z}").map((w) => filled(w, all)), ["npx", "some-mcp", "--in=/Users/me/My Folder", "${z}"]);
    assert.deepEqual([gaps({ at: "https://x.example/${a}?b=${b}&c=${a}", runs: "" }), gaps({ at: "", runs: "npx x ${c}" })], [["a", "b"], ["c"]]);
    assert.deepEqual(settled({ at: "", runs: "npx some-mcp ${p} ${z}", with: { ...all, z: null } }), { at: "", runs: 'npx some-mcp "/Users/me/My Folder" ${z}', with: { k: "a+b/c==", LOG: "1", z: null } });
    assert.deepEqual(settled({ at: "https://x.example/a?k=${k}&z=${z}", runs: "", with: { k: "a b&c", "X-A": "1" } }), { at: "https://x.example/a?k=a%20b%26c&z=${z}", runs: "", with: { "X-A": "1", z: null } });
});

// ---------- what's seen on real websites ----------

const FC = `fc-${HEX}`, GH = "ghp_abcdefgh12345678ABCDEFGH", CALLED = "ghcr.io/github/github-mcp-server", PAT = "GITHUB_PERSONAL_ACCESS_TOKEN";
/** What it comes to: what it's called, where it is (or what starts it, word by word), and what goes with that. "~" is what they still have to give. */
type Comes = [name: string, where: string | string[], with_?: Record<string, string>];
function comes(text: string, all: Comes[]): void {
    const is = serversIn(text);
    assert.deepEqual(is.map((s) => {
        const has = Object.fromEntries(Object.entries(s.with).map(([k, v]) => [k, v || "~"])), its = gaps(s);
        return [s.name, s.at ? filled(s.at, has, inAddress) : split(s.runs).map((w) => filled(w, has)), Object.fromEntries(Object.entries(has).filter(([k]) => !its.includes(k)).sort())];
    }), all.map(([name, where, with_ = {}]) => [name, typeof where === "string" && !/^https?:/.test(where) ? where.split(" ") : where, Object.fromEntries(Object.entries(with_).sort())]), text);
    // (and no key is where anybody may read it)
    const seen = JSON.stringify(is.map((s) => [s.name, s.at, s.runs, Object.entries(s.with).filter(([k, v]) => !isKey(k, v))]));
    for (const key of [HEX, UUID, GH, "pa55", "secretsecret1"]) assert.ok(!seen.includes(key), `${key} is there to be read: ${seen}`);
}
const json = (o: object): string => JSON.stringify({ mcpServers: { x: o } });

test("commands that add one to a program, as websites have them", () => {
    for (const [text, ...is] of [
        ["claude mcp add --transport sse asana https://mcp.asana.com/sse", "asana", "https://mcp.asana.com/sse"],
        ["claude mcp add linear-server --transport http https://mcp.linear.app/mcp", "linear-server", "https://mcp.linear.app/mcp"],
        [`claude mcp add exa "https://mcp.exa.ai/mcp?exaApiKey=${UUID}" -t http`, "exa", `https://mcp.exa.ai/mcp?exaApiKey=${UUID}`],
        [`claude mcp add --transport http --header "Authorization: Bearer ${HEX}" firecrawl https://mcp.firecrawl.dev/v2/mcp`, "firecrawl", "https://mcp.firecrawl.dev/v2/mcp", { Authorization: `Bearer ${HEX}` }],
        [`claude mcp add --transport=http ctx https://mcp.context7.com/mcp --header="CONTEXT7_API_KEY: ctx7sk-${UUID}"`, "ctx", "https://mcp.context7.com/mcp", { CONTEXT7_API_KEY: `ctx7sk-${UUID}` }],
        ["claude mcp add playwright npx @playwright/mcp@latest", "playwright", "npx @playwright/mcp@latest"],
        ["claude mcp add fs npx -y @modelcontextprotocol/server-filesystem C:\\notes", "fs", "npx -y @modelcontextprotocol/server-filesystem C:\\notes"],
        [`claude mcp add firecrawl -e FIRECRAWL_API_KEY=${FC} -- npx -y firecrawl-mcp`, "firecrawl", "npx -y firecrawl-mcp", { FIRECRAWL_API_KEY: FC }],
        [`claude mcp add --env FIRECRAWL_API_KEY=${FC} --transport stdio firecrawl -- npx -y firecrawl-mcp`, "firecrawl", "npx -y firecrawl-mcp", { FIRECRAWL_API_KEY: FC }],
        [`claude mcp add supabase -s local -e SUPABASE_ACCESS_TOKEN=sbp_${HEX} -- npx -y @supabase/mcp-server-supabase@latest --read-only --project-ref=abcdefghijklmnopqrst`, "supabase", "npx -y @supabase/mcp-server-supabase@latest --read-only --project-ref=abcdefghijklmnopqrst", { SUPABASE_ACCESS_TOKEN: `sbp_${HEX}` }],
        [`claude mcp add github -e ${PAT}=${GH} -- docker run -i --rm -e ${PAT} ${CALLED}`, "github", `docker run -i --rm -e ${PAT} ${CALLED}`, { [PAT]: GH }],
        ["claude mcp add ctx -- cmd /c npx -y @upstash/context7-mcp", "ctx", "npx -y @upstash/context7-mcp"],
        [`claude mcp add-json github '{"type":"http","url":"https://api.githubcopilot.com/mcp","headers":{"Authorization":"Bearer ${GH}"}}'`, "github", "https://api.githubcopilot.com/mcp", { Authorization: `Bearer ${GH}` }],
        ['claude mcp add-json github "{\\"type\\":\\"http\\",\\"url\\":\\"https://api.githubcopilot.com/mcp\\"}"', "github", "https://api.githubcopilot.com/mcp"],
        [`claude mcp add-json weather '{"type":"stdio","command":"/path/to/weather-cli","args":["--api-key","abc123"],"env":{"CACHE_DIR":"/tmp"}}' --scope user`, "weather", "/path/to/weather-cli --api-key abc123", { CACHE_DIR: "/tmp" }],
        // (a terminal would have got those from somewhere. Here only the user can)
        [`claude mcp add-json github '{"type":"http","url":"https://api.githubcopilot.com/mcp","headers":{"Authorization":"Bearer '"$(grep GITHUB_PAT .env | cut -d '=' -f2)"'"}}'`, "github", "https://api.githubcopilot.com/mcp", { Authorization: "~" }],
        [`claude mcp add github -e ${PAT}=$(grep GITHUB_PAT .env | cut -d '=' -f2) -- docker run -i --rm -e ${PAT} ${CALLED}`, "github", `docker run -i --rm -e ${PAT} ${CALLED}`, { [PAT]: "~" }],
        ['claude mcp add serena -- uvx --from git+https://github.com/oraios/serena serena start-mcp-server --context ide-assistant --project "$(pwd)"', "serena", "uvx --from git+https://github.com/oraios/serena serena start-mcp-server --context ide-assistant --project ~"],
        ['claude mcp add --transport http x https://mcp.example.com/mcp --header "Authorization: Bearer $MY_TOKEN"', "x", "https://mcp.example.com/mcp", { Authorization: "~" }],
        ["claude mcp add sentry \\\n  --transport http \\\n  https://mcp.sentry.dev/mcp", "sentry", "https://mcp.sentry.dev/mcp"],
        ["claude mcp add sentry `\n  --transport http `\n  https://mcp.sentry.dev/mcp", "sentry", "https://mcp.sentry.dev/mcp"],
        ["claude mcp add sentry\n  --transport http\n  --scope user https://mcp.sentry.dev/mcp", "sentry", "https://mcp.sentry.dev/mcp"],
        ["# Basic syntax\nclaude mcp add --transport http sentry https://mcp.sentry.dev/mcp\n\n# then /mcp to sign in", "sentry", "https://mcp.sentry.dev/mcp"],
        ["claude mcp add --transport http sentry https://mcp.sentry.dev/mcp # to sign in: /mcp", "sentry", "https://mcp.sentry.dev/mcp"],
        ["claude mcp add --transport http --client-id your-client-id --client-secret --callback-port 8080 slack https://mcp.slack.com/mcp", "slack", "https://mcp.slack.com/mcp"],
        [`claude mcp add --transport http dd https://mcp.datadoghq.com/api/mcp -H "DD-API-KEY: ${HEX}" -H "DD-APPLICATION-KEY: ${HEX}9"`, "dd", "https://mcp.datadoghq.com/api/mcp", { "DD-API-KEY": HEX, "DD-APPLICATION-KEY": `${HEX}9` }],
        ["claude mcp add --scope=user atlassian -- npx -y mcp-remote https://mcp.atlassian.com/v1/sse", "atlassian", "https://mcp.atlassian.com/v1/sse"],
        ["npx @anthropic-ai/claude-code mcp add x -- npx -y some-mcp", "x", "npx -y some-mcp"],
        [`code --add-mcp '{"name":"playwright","command":"npx","args":["@playwright/mcp@latest"]}'`, "playwright", "npx @playwright/mcp@latest"],
        ['code --add-mcp "{\\"name\\":\\"linear\\",\\"type\\":\\"http\\",\\"url\\":\\"https://mcp.linear.app/mcp\\"}"', "linear", "https://mcp.linear.app/mcp"],
        [`gemini mcp add --transport http --header "Authorization: Bearer ${HEX}" x https://mcp.example.com/mcp`, "x", "https://mcp.example.com/mcp", { Authorization: `Bearer ${HEX}` }],
        [`gemini mcp add -e API_KEY=${HEX} x npx -y some-mcp --flag`, "x", "npx -y some-mcp --flag", { API_KEY: HEX }],
        [`codex mcp add ctx --env API_KEY=${HEX} -- npx -y some-mcp`, "ctx", "npx -y some-mcp", { API_KEY: HEX }],
        ["npx add-mcp https://mcp.neon.tech/mcp", "Neon", "https://mcp.neon.tech/mcp"],
        ["npx install-mcp @some/notes-mcp --client cursor", "Notes", "npx -y @some/notes-mcp"],
    ] as [string, ...Comes][]) comes(text, [is]);
    assert.throws(() => serversIn("npx -y @smithery/cli install @x/notes --client claude"), /sets it up in another program/);
});

test("settings of other programs, as websites have them", () => {
    for (const [text, ...is] of [
        [json({ command: "npx", args: ["-y", "@modelcontextprotocol/server-filesystem", "C:\\Users\\me\\Desktop", "C:\\My Docs\\"] }), "x", ["npx", "-y", "@modelcontextprotocol/server-filesystem", "C:\\Users\\me\\Desktop", "C:\\My Docs\\"]],
        [json({ command: "uv", args: ["--directory", "/ABSOLUTE/PATH/TO/PARENT/FOLDER/weather", "run", "weather.py"] }), "x", "uv --directory /ABSOLUTE/PATH/TO/PARENT/FOLDER/weather run weather.py"],
        [json({ command: "npx", args: ["notion"], env: { OPENAPI_MCP_HEADERS: `{"Authorization": "Bearer ${HEX}", "Notion-Version": "2022-06-28" }` } }), "x", "npx notion", { OPENAPI_MCP_HEADERS: `{"Authorization": "Bearer ${HEX}", "Notion-Version": "2022-06-28" }` }],
        [json({ command: "npx", args: ["notion"], env: { OPENAPI_MCP_HEADERS: '{"Authorization": "Bearer ntn_****", "Notion-Version": "2022-06-28" }' } }), "x", "npx notion", { OPENAPI_MCP_HEADERS: "~" }],
        [json({ command: "npx", args: ["slack"], env: { SLACK_BOT_TOKEN: "xoxb-123456789012-abcdef", SLACK_TEAM_ID: "T01234567", SLACK_CHANNEL_IDS: "C01234567, C76543210" } }), "x", "npx slack", { SLACK_BOT_TOKEN: "xoxb-123456789012-abcdef", SLACK_TEAM_ID: "T01234567", SLACK_CHANNEL_IDS: "C01234567, C76543210" }],
        [json({ command: "npx", args: ["mongodb-mcp-server", "--connectionString", "mongodb+srv://me:pa55@cluster0.abc12.mongodb.net/shop?retryWrites=true&w=majority", "--readOnly"] }), "x", "npx mongodb-mcp-server --connectionString mongodb+srv://me:pa55@cluster0.abc12.mongodb.net/shop?retryWrites=true&w=majority --readOnly"],
        [json({ command: "npx", args: ["-y", "@twilio-alpha/mcp", `AC${HEX}/SK${HEX}:secretsecret1`] }), "x", `npx -y @twilio-alpha/mcp AC${HEX}/SK${HEX}:secretsecret1`],
        [json({ command: "npx", args: ["-y", "@twilio-alpha/mcp", "YOUR_ACCOUNT_SID/YOUR_API_KEY:YOUR_API_SECRET"] }), "x", "npx -y @twilio-alpha/mcp ~/~:~"],
        [json({ command: "docker", args: ["run", "-i", "--rm", "--mount", "type=bind,src=/path/to/file.txt,dst=/projects/file.txt", "mcp/filesystem", "/projects"] }), "x", "docker run -i --rm --mount type=bind,src=/path/to/file.txt,dst=/projects/file.txt mcp/filesystem /projects"],
        // (what goes with it may be said in its environment, and only be put in a header from there)
        [json({ command: "npx", args: ["mcp-remote", "https://remote.example/sse", "--header", "Authorization: Bearer ${AUTH_TOKEN}"], env: { AUTH_TOKEN: HEX } }), "x", "https://remote.example/sse", { Authorization: `Bearer ${HEX}` }],
        // (a cmd that only starts something else isn't needed, and one that does more is)
        [json({ command: "cmd", args: ["/c", `set FIRECRAWL_API_KEY=${FC} && npx -y firecrawl-mcp`] }), "x", "npx -y firecrawl-mcp", { FIRECRAWL_API_KEY: FC }],
        [json({ command: "cmd", args: ["/c", "C:\\tools\\start.bat"] }), "x", "C:\\tools\\start.bat"],
        [json({ command: "cmd.exe", args: ["/c", "cd /d C:\\tools && node server.js"] }), "x", ["cmd.exe", "/c", "cd /d C:\\tools && node server.js"]],
        [json({ command: "cmd", args: ["/c", "npx", "-y", "some-mcp", ">", "log.txt"] }), "x", "cmd /c npx -y some-mcp > log.txt"],
        [json({ command: "pwsh", args: ["-NoProfile", "-Command", `$env:API_KEY='${HEX}'; npx -y some-mcp`] }), "x", "npx -y some-mcp", { API_KEY: HEX }],
        [json({ command: "bash", args: ["-c", "source ~/.env && npx -y some-mcp --url https://x.example/mcp"] }), "x", ["bash", "-c", "source ~/.env && npx -y some-mcp --url https://x.example/mcp"]],
        [json({ command: "bash", args: ["-c", `API_KEY=${HEX} npx -y some-mcp`] }), "x", ["bash", "-c", `API_KEY=${HEX} npx -y some-mcp`]],
        [json({ command: "wsl.exe", args: ["bash", "-c", "cd ~/x && ./run.sh --flag 'a b'"] }), "x", ["wsl.exe", "bash", "-c", "cd ~/x && ./run.sh --flag 'a b'"]],
        // (each program says it in its own way)
        ['{"mcpServers":{"x":{"url":"https://mcp.example.com/mcp","headers":{"Authorization":"Bearer ${env:MY_TOKEN}","X-Team":"${TEAM:-blue}"}}}}', "x", "https://mcp.example.com/mcp", { Authorization: "~", "X-Team": "blue" }],
        ['{"inputs":[{"type":"command","id":"tok","command":"shellCommand.execute","args":{"command":"op read x"}}],"servers":{"x":{"url":"https://mcp.example.com/mcp","headers":{"Authorization":"Bearer ${input:tok}"}}}}', "x", "https://mcp.example.com/mcp", { Authorization: "~" }],
        ['{"servers":{"fs":{"command":"npx","args":["-y","@modelcontextprotocol/server-filesystem","${workspaceFolder}"]}}}', "fs", "npx -y @modelcontextprotocol/server-filesystem ~"],
        ['{"$schema":"https://opencode.ai/config.json","mcp":{"x":{"type":"remote","url":"https://mcp.example.com/mcp","enabled":true,"headers":{"Authorization":"Bearer {env:MY_KEY}"}}}}', "x", "https://mcp.example.com/mcp", { Authorization: "~" }],
        [`{"mcpServers":{"x":{"httpUrl":"https://mcp.example.com/mcp","headers":{"X-Goog-Api-Key":"AIza${HEX}"},"timeout":5000}}}`, "x", "https://mcp.example.com/mcp", { "X-Goog-Api-Key": `AIza${HEX}` }],
        ['{"context_servers":{"x":{"command":{"path":"npx","args":["-y","some-mcp"],"env":{"LOG":"1"}},"settings":{}}}}', "x", "npx -y some-mcp", { LOG: "1" }],
        ['{"mcpServers":{"x":{"command":"npx -y some-mcp --port","args":"3000 --fast"}}}', "x", "npx -y some-mcp --port 3000 --fast"],
        ['{"mcpServers":{"x":{"command":"npx","args":["some-mcp","--port",3000],"env":{"DEBUG":true,"PORT":8080,"LOG_LEVEL":"${LOG_LEVEL:-info}"}}}}', "x", "npx some-mcp --port 3000", { DEBUG: "true", PORT: "8080", LOG_LEVEL: "info" }],
        // (Codex)
        [`[mcp_servers.context7]\ncommand = "npx"\nargs = ["-y", "@upstash/context7-mcp", "--api-key", "${HEX}"]\nstartup_timeout_ms = 20_000`, "context7", `npx -y @upstash/context7-mcp --api-key ${HEX}`],
        [`[mcp_servers.x]\ncommand = "npx"\nargs = ["-y", "some-mcp"]\nenv = { API_KEY = "${HEX}", "LOG" = "debug" }`, "x", "npx -y some-mcp", { API_KEY: HEX, LOG: "debug" }],
        ['experimental_use_rmcp_client = true\n\n[features]\nrmcp_client = true\n\n[mcp_servers.linear]\nurl = "https://mcp.linear.app/mcp"', "linear", "https://mcp.linear.app/mcp"],
        ["[mcp_servers.x]\ncommand = 'C:\\Program Files\\nodejs\\npx.cmd'\nargs = ['-y', 'some-mcp']\nenv = { SystemRoot='C:\\WINDOWS' }", "x", ["C:\\Program Files\\nodejs\\npx.cmd", "-y", "some-mcp"], { SystemRoot: "C:\\WINDOWS" }],
        ['[mcp_servers.x]\ncommand = """npx"""\nargs = ["some-mcp"]\nenv_vars = ["API_KEY", { name = "OTHER_KEY", source = "remote" }]', "x", "npx some-mcp", { API_KEY: "~", OTHER_KEY: "~" }],
        ['[mcp_servers.x]\nurl = "https://mcp.example.com/mcp"\nenv_http_headers = { "X-Key" = "MY_KEY" }', "x", "https://mcp.example.com/mcp", { "X-Key": "~" }],
    ] as [string, ...Comes][]) comes(text, [is]);
    comes('{"mcpServers":{"a":{"command":"uvx","args":["mcp-server-time","--local-timezone=Europe/Paris"]},"b":{"command":"uvx","args":["mcp-server-fetch"]}}}', [["a", "uvx mcp-server-time --local-timezone=Europe/Paris"], ["b", "uvx mcp-server-fetch"]]);
});

test("commands, as they're typed in each terminal", () => {
    for (const [text, ...is] of [
        [`npx -y @smithery/cli@latest run @smithery-ai/github --key ${UUID} --profile nice-cat-9x2k1a`, "Github", `npx -y @smithery/cli@latest run @smithery-ai/github --key ${UUID} --profile nice-cat-9x2k1a`],
        [`docker run -i --rm -e JIRA_URL=https://shop.atlassian.net -e JIRA_USERNAME=me@shop.example -e JIRA_API_TOKEN=ATATT3xFfGF0${HEX} ghcr.io/sooperset/mcp-atlassian:latest`, "Atlassian", `docker run -i --rm -e JIRA_URL=https://shop.atlassian.net -e JIRA_USERNAME=me@shop.example -e JIRA_API_TOKEN=ATATT3xFfGF0${HEX} ghcr.io/sooperset/mcp-atlassian:latest`],
        ['docker run --rm -i -v "C:\\My Docs:/data" -v /var/run/docker.sock:/var/run/docker.sock mcp/x', "X", ["docker", "run", "--rm", "-i", "-v", "C:\\My Docs:/data", "-v", "/var/run/docker.sock:/var/run/docker.sock", "mcp/x"]],
        ...[`env FIRECRAWL_API_KEY=${FC} npx -y firecrawl-mcp`, `FIRECRAWL_API_KEY=${FC} npx -y firecrawl-mcp`, `cmd /c "set FIRECRAWL_API_KEY=${FC} && npx -y firecrawl-mcp"`, `set FIRECRAWL_API_KEY=${FC}&& npx -y firecrawl-mcp`, `set "FIRECRAWL_API_KEY=${FC}" && npx -y firecrawl-mcp`, `$env:FIRECRAWL_API_KEY="${FC}"; npx -y firecrawl-mcp`, `PS C:\\me> $env:FIRECRAWL_API_KEY = '${FC}'\nPS C:\\me> npx -y firecrawl-mcp`, `$ export FIRECRAWL_API_KEY=${FC}\n$ npx -y firecrawl-mcp`]
            .map((text) => [text, "Firecrawl", "npx -y firecrawl-mcp", { FIRECRAWL_API_KEY: FC }]),
        ["uvx --from mcp-alchemy==2025.8.15.91819 --with psycopg2-binary --refresh-package mcp-alchemy mcp-alchemy", "Alchemy", "uvx --from mcp-alchemy==2025.8.15.91819 --with psycopg2-binary --refresh-package mcp-alchemy mcp-alchemy"],
        // (what a text editor makes of it)
        ["npx —yes some-mcp –p 1 ––name “my notes”", "Some", ["npx", "--yes", "some-mcp", "-p", "1", "--name", "my notes"]],
    ] as [string, ...Comes][]) comes(text, [is]);
    // (a version and a commit are no keys)
    for (const runs of [`docker run -i --rm mcp/fetch@sha256:${HEX}${HEX}`, "go run github.com/x/some-mcp@v0.0.0-20250101120000-a1b2c3d4e5f6", "npx -y github:x/some-mcp#a1b2c3d4e5f6a7b8c9d0", "deno run -A jsr:@openai/gpt-oss-mcp --name x"]) assert.deepEqual(sorted(runs), [runs, {}]);
    for (const [text, why] of [["npm install -g some-mcp", /only installs it/], ["brew install some-mcp", /only installs it/], ["npx a-mcp\nnpx b-mcp", /isn't one command/], ["npx a-mcp | tee log", /isn't one command/]] as const) assert.throws(() => serversIn(text), why, text);
});

test("addresses, as they're written somewhere", () => {
    for (const [text, name, at] of [
        [`https://mcp.zapier.com/api/mcp/s/NjM4ZjA5YmQtOTk3Yi00OTk3LWJmYjktZGM3ZGVhM2Q3ODMw/mcp`, "Zapier"], [`https://backend.composio.dev/v3/mcp/${UUID}/mcp?user_id=me@shop.example&include_composio_helper_actions=true`, "Composio"], ["https://mcp.vercel.com/my-team/my-project", "Vercel"], ["https://huggingface.co/mcp?login", "Huggingface"], ["https://gitmcp.io/microsoft/TypeScript", "Gitmcp"],
        ["localhost:3845/mcp", "Local 3845", "http://localhost:3845/mcp"], ["127.0.0.1:3845/mcp", "Local 3845", "http://127.0.0.1:3845/mcp"], ["nas:8080/mcp", "Nas", "http://nas:8080/mcp"],
        ["https://mcp.example.com/mcp?apiKey={API_KEY}", "Example", "https://mcp.example.com/mcp?apiKey=~"], ["https://gitmcp.io/{owner}/{repo}", "Gitmcp", "https://gitmcp.io/~/~"], ["https://api.example.com/:tenant/mcp", "Example", "https://api.example.com/~/mcp"],
        // (what's after a # isn't sent to anybody, so it's of no use there)
        [`https://mcp.example.com/mcp#key=${HEX}`, "Example", "https://mcp.example.com/mcp"],
        ["<https://mcp.linear.app/mcp>", "Linear", "https://mcp.linear.app/mcp"], ["`https://mcp.linear.app/mcp`", "Linear", "https://mcp.linear.app/mcp"], ['"https://mcp.linear.app/mcp"', "Linear", "https://mcp.linear.app/mcp"], ["**https://mcp.linear.app/mcp**", "Linear", "https://mcp.linear.app/mcp"], ["[Linear's](https://mcp.linear.app/mcp)", "Linear", "https://mcp.linear.app/mcp"],
        ...["Server URL: https://mcp.linear.app/mcp", "Server URL\nhttps://mcp.linear.app/mcp\nSign in when it asks.", "The address is https://mcp.linear.app/mcp.", "mcp_servers:\n  linear:\n    url: https://mcp.linear.app/mcp"].map((text): [string, string, string] => [text, "Linear", "https://mcp.linear.app/mcp"]),
        // (a name that only looks like something to fill in)
        ["https://mcp.yourstory.com/mcp", "Yourstory"], ["https://todo.example.com/mcp", "Example"],
    ] as [string, string, string?][]) comes(text, [[name, at ?? text]]);
    for (const at of ["https://${TENANT}.example.com/mcp", "https://<your-instance>.example.com/mcp", "https://YOUR_INSTANCE.example.com/mcp", "https://{subdomain}.example.com/mcp", "https://[your-domain]/mcp", "https://your-domain.atlassian.net/mcp", "https://example.com:${PORT}/mcp", json({ url: "${BASE_URL}/mcp" })]) assert.throws(() => serversIn(at), /^Error: That address isn't complete: put your own in place of “[^”]*(TENANT|instance|INSTANCE|subdomain|your-domain|PORT|BASE_URL)[^”]*”\.$/, at);
    assert.throws(() => serversIn("https://example.com:PORT/mcp"), /isn't an address/);
    comes("https://mcp.one.example/mcp\nhttps://mcp.two.example/mcp", [["One", "https://mcp.one.example/mcp"], ["Two", "https://mcp.two.example/mcp"]]);
    for (const text of ["ws://x.example/mcp", "file:///C:/x/server.js", "--api-key x", "TOKEN=abc"]) assert.throws(() => serversIn(text), /doesn't look like a server/, text);
    assert.throws(() => serversIn("git clone https://github.com/x/some-mcp\ncd some-mcp\nnpm install"), /isn't one command/);
});

test("what's around it on a page", () => {
    const x = '{"mcpServers":{"x":{"url":"https://mcp.example.com/mcp"}}}', is: Comes = ["x", "https://mcp.example.com/mcp"];
    for (const text of [`\`\`\`json\n${x}\n\`\`\``, `Add this to your settings:\n\n\`\`\`json\n${x}\n\`\`\`\n\nThen restart.`, `~~~\n${x}`, `// claude_desktop_config.json\n${x}`, `claude_desktop_config.json:\n${x}`, `Add this to your settings:\n\n${x}\n\nThen restart it.`, `\uFEFF${x.replaceAll(":{", ":\r\n{")}`, x.replaceAll('"', "“"), x.replaceAll('":', '":\u00A0'), x.replaceAll('"', '\\"'), x.replace("mcp.example", "mcp\u200B.example"), x.slice(1, -1), `${x},`, x.slice(0, -1).replace("{", "")]) comes(text, [is]);
    comes("`npx -y some-mcp`", [["Some", "npx -y some-mcp"]]);
    comes("```\nnpx -y some-mcp\n```", [["Some", "npx -y some-mcp"]]);
    // (buttons for editors have it all in their address)
    const linear = { url: "https://mcp.linear.app/mcp" }, packed = btoa(JSON.stringify(linear)), named = encodeURIComponent(JSON.stringify({ name: "linear", ...linear }));
    for (const text of [`cursor://anysphere.cursor-deeplink/mcp/install?name=linear&config=${packed}`, `https://cursor.com/en/install-mcp?name=linear&config=${encodeURIComponent(packed)}`, `vscode:mcp/install?${named}`, `https://insiders.vscode.dev/redirect?url=${encodeURIComponent(`vscode:mcp/install?${named}`)}`, `https://vscode.dev/redirect/mcp/install?name=linear&config=${encodeURIComponent(JSON.stringify(linear))}`]) comes(text, [["linear", linear.url]]);
});

test("it's never called like its key", () => {
    const called = (text: string): string => serversIn(text)[0]!.name;
    assert.deepEqual([`garden-mcp --api-key sk-ant-api03-${HEX}`, `C:\\tools\\garden.exe --token ${GH}`, `github-mcp-server --token ${GH} stdio`, "postgres-mcp postgresql://me:hunter2@localhost/shop", "postgres-mcp postgresql://me:hunter2@localhost", `garden-mcp ${HEX}`, "garden-mcp --password hunter2", `{"command":"garden-mcp","args":["--api-key","${HEX}"]}`, `https://${HEX}.mcp.example.com/mcp`, `bash -c "API_KEY=${HEX} npx -y garden-mcp"`].map(called),
        ["Garden", "Garden", "Github", "Postgres", "Postgres", "Garden", "Garden", "Garden", "Example", "Garden"]);
    // (and what only begins like one is a name)
    for (const [runs, name] of [["npx skyscanner-mcp", "Skyscanner"], ["uvx sketch-context-mcp", "Sketch context"], ["npx skill-seekers-mcp", "Skill seekers"], ["npx -y pkg-config-mcp", "Pkg config"], ["npx -y sk-learn-mcp", "Sk learn"], ["npx token-counter-mcp", "Token counter"], ["npx password-generator-mcp", "Password generator"], ["npx -y @org/your-tool-mcp", "Your tool"]] as const) comes(runs, [[name, runs]]);
});

test("a key is seen wherever it is", () => {
    const KEY = "hunter2!", env = (env: Record<string, string>): string => json({ command: "npx", args: ["x"], env }), head = (headers: Record<string, string>): string => json({ url: "https://mcp.example.com/mcp", headers });
    for (const [text, key = KEY] of [
        [env({ MYSQL_PASS: KEY })], [env({ DB_PASS: "correct horse battery" }), "correct horse"], [env({ ACCESS_PIN: "482915" }), "482915"], [env({ SSH_PASSPHRASE: "correct horse" }), "correct horse"], [env({ MNEMONIC: "legal winner thank year" }), "legal winner"],
        [env({ OPENAPI_MCP_HEADERS: `{"Authorization": "Bearer ${KEY}", "Notion-Version": "2022-06-28" }` })], [env({ ACCOUNTS: `[{"name":"work","apiKey":"${KEY}"}]` })], [env({ MSSQL_CONNECTION_STRING: `Server=tcp:db.example,1433;Database=shop;User Id=sa;Password=${KEY};Encrypt=true` })], [env({ AZURE_STORAGE: "AccountName=shop;AccountKey=Zm9vYmFyYmF6cXV4MTIzNA==;EndpointSuffix=core.windows.net" }), "Zm9vYmFyYmF6cXV4MTIzNA"],
        [env({ DATABASE_URI: "postgresql://me:p@ssw0rd@localhost:5432/db" }), "ssw0rd"], [env({ DATABASE_URI: `postgresql://me:${KEY}@localhost:5432/db` })], [env({ JDBC: `jdbc:postgresql://db/shop?user=me&password=${KEY}` })], [env({ WEBHOOK: `https://discord.com/api/webhooks/123456789012345678/${HEX}` }), HEX],
        [head({ "X-Access": KEY })], [head({ "X-Session": "hunter2hunter2!" })],
        [`npx x --user me --pass ${KEY}`], [`npx x --password ${KEY}`], [`npx x --connection-string "Server=db;User Id=sa;Password=${KEY}"`], ["npx x --header Authorization:plainword", "plainword"], ['npx x "--header=Authorization: Bearer plainword"', "plainword"], ['npx x --header "Authorization=Bearer plainword"', "plainword"], ['npx x --header "Authorization: Basic bWU6c2VjcmV0"', "bWU6c2VjcmV0"],
        [`docker run -i --env=DB_PASSWORD=${KEY} mcp/x`], [`docker run -i --env DB_PASSWORD=${KEY} mcp/x`], [`docker run -i -eDB_PASSWORD=${KEY} mcp/x`], [`docker run -i -e 'HEADERS={"Authorization":"Bearer ${KEY}"}' mcp/x`],
        ["npx x postgresql://me:p@ssw0rd@localhost:5432/db", "ssw0rd"], [`uvx x --url redis://:${KEY}@localhost:6379/0`], [`java -jar C:/x.jar --url "jdbc:mysql://db/shop?user=me&password=${KEY}"`],
        [`npx x --config '{"apiKey": "${KEY}", "mode": "fast"}'`], [`npx x --config '{"db":{"pass":"${KEY}"}}'`], [`npx x --config '{"pin":1234567890}'`, "1234567890"], [`bash -c "API_KEY=${KEY} npx -y x"`],
        ["https://mcp.example.com/s/qWErtzUIOpasDFghjklYXcvBNm/mcp", "qWErtzUIOpasDFghjklYXcvBNm"], ...["code", "sig", "k", "pw", "pass"].map((k) => [`https://mcp.example.com/mcp?${k}=${KEY}`]),
    ] as [string, string?][]) {
        const [s] = serversIn(text), read = JSON.stringify([s!.name, s!.at, s!.runs, Object.entries(s!.with).filter(([k, v]) => !isKey(k, v))]);
        assert.ok(!read.includes(key) && JSON.stringify(s!.with).includes(key), `${text}: ${read}`);
    }
});

test("what's only there until somebody fills it in, and what's meant as it is", () => {
    const has = (k: string, v: string): string => serversIn(json({ command: "npx", args: ["some-mcp"], env: { [k]: v } }))[0]!.with[k]!, header = (v: string): string => serversIn(json({ url: "https://mcp.example.com/mcp", headers: { Authorization: `Bearer ${v}` } }))[0]!.with.Authorization!;
    for (const v of ["API_KEY_HERE", "sk-...", "fc-YOUR_API_KEY", "ghp_...", "xxx", "YOUR-API-KEY", "your_key", "<token>", "[YOUR_TOKEN]", "{{API_KEY}}", "{API_KEY}", "{env:LINEAR_API_KEY}", "ntn_****", "REPLACE_ME", "secret_xxx", "sk-xxxxxxxx", "key-goes-here", "ENTER KEY", "...", "LINEAR_API_KEY", "$LINEAR_API_KEY", "$(cat key.txt)", "%LINEAR_API_KEY%", "your-linear-api-key", "YourApiKey", "my_token", "token-here", "api-key", "API_KEY", "TOKEN", "xoxb-your-bot-token", "ghp_xxxxxxxxxxxxxxxxxxxx", "pat_XXXX", "0000000000", "••••••••", "redacted", "[REDACTED]"]) assert.deepEqual([has("API_KEY", v), header(v)], ["", ""], v);
    for (const [k, v] of [["GIT_AUTHOR", "Ann Lee <ann@shop.example>"], ["PROJECT", "my-app-id"], ["DB_NAME", "my_db_url"], ["ROOT", "C:\\work\\my value"], ["SEP", "..."], ["MASK", "xxxx"], ["QUERY", "a < b and c > d"], ["TEMPLATE", "Hi ${name}!"], ["USER_AGENT", "my-app/1.0 (id here)"], ["GREETING", "Loading…"], ["GOOGLE_APPLICATION_CREDENTIALS", "C:\\keys\\my-project-key.json"], ["API_KEY", "none"]] as const) assert.equal(has(k, v), v);
    for (const args of [["--project", "my-app-id"], ["--dir", "C:\\work\\my-value"], ["--from", "Ann <ann@shop.example>"], ["--filter", "a<b && c>d"], ["/home/me/my-id/data"], ["--glob", "..."], ["-H", "X-Team: my-id"], ["--key-file", "/home/me/.ssh/my-key.pem"], ["--auth", "/data", "--no-auth"]]) comes(json({ command: "npx", args: ["some-mcp", ...args] }), [["x", ["npx", "some-mcp", ...args]]]);
});

test("nothing that's pasted gets further than it should, or takes long", () => {
    // (a name like any other)
    for (const text of ["[__proto__]\nfree = true", "__proto__.free = true", "[constructor.prototype]\nfree = true", "a = { __proto__ = { free = true } }", '{"__proto__": {"free": true}}', '{"mcpServers": {"__proto__": {"url": "https://x.example/mcp"}}}']) try { serversIn(text); } catch { /* there's none in there */ }
    assert.equal(({} as { free?: unknown }).free, undefined);
    assert.equal(filled("https://x.example/${toString}?key=${key}", { key: "s3cret" }), "https://x.example/${toString}?key=s3cret");
    const from = performance.now(), many = (s: string): string => s.repeat(Math.floor(190_000 / s.length)), all = (v: string): string => json({ command: "npx", args: ["some-mcp", v], env: { X: v, API_KEY: v } });
    for (const text of ["<", "my ", "/*", "'\"\\", '"\\', `,${" ".repeat(40_000)}`, "{", "[", "[a.", "a<", "`", "```\n", "$(", "${", "\\\n", "x=", "-e ", "a:b;", "\u201C", "- "].flatMap((s) => [many(s), all(many(s).slice(0, 60_000)), `npx some-mcp ${many(s)}`])) try { serversIn(text); } catch { /* most of it says nothing */ }
    assert.ok(performance.now() - from < 8000, `it took ${Math.round(performance.now() - from)} ms`);
    assert.throws(() => serversIn("x".repeat(200_001)), /too much/);
});
