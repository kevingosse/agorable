// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// GitHub Copilot CLI: what a real one said when it was tried (1.0.129, on Windows, with a model that does what it's told), and all the
// rest on a stand-in.

import assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { test } from "node:test";
import { copilot, patched } from "../src/core/copilot.ts";
import type { Link, Report, Start } from "../src/core/harness.ts";
import { changing } from "../src/core/running.ts";
import type { Permissions } from "../src/shared/types.ts";
import { keeperWith, until } from "./help.ts";
import { alone as aloneWith, begin, inShort as short, linesOf, linked, realFolder as folder, shown, standIn, starting as startingWith, works } from "./others.ts";
import type { Said } from "./others.ts";

process.env.AGORABLE_COPILOT = standIn("copilot");
const slashes = (f: string): string => f.replaceAll("\\", "/"), pause = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const starting = (o: Partial<Start> = {}): Start => startingWith("COPILOT_HOME", o);
/** A model from somewhere else, on this computer. */
const LENT = { name: "cake:8b", url: "http://127.0.0.1:1/run", asks: "chat/completions", room: 128_000, here: true } as const;
const event = (type: string, data: object = {}, agentId?: string): object => ({ method: "session.event", params: { event: { type, data, ...(agentId ? { agentId } : {}) } } });

/** One that it's spoken with. answers: gives what it has asked for, or says what's wrong, and that's what it was. */
async function alone(o: Partial<Start> = {}) {
    const t = await aloneWith(copilot, starting(o));
    return { ...t, async answers(result: object | string): Promise<Said> { const m = await until(() => t.wrote.shift()); t.hears({ id: m.id, ...(typeof result === "string" ? { error: { code: -32603, message: result } } : { result }) }); return m; } };
}
/** The same, once it's begun: with what, and with which rules. */
async function begun(o: Partial<Start> = {}, is: object | string = { sessionId: "a-talk", modelState: {} }) {
    const t = await alone(o);
    await t.answers({ protocolVersion: 4 });
    if (!o.lent) await t.answers({ isAuthenticated: true });
    const { method, params } = await t.answers(is), { rules } = (await t.answers({ success: true })).params;
    return { ...t, method: method as string, params: params as Said, rules: rules as { approved: object[]; denied: object[] } };
}
/** The same, once it's at something. its: what it tells about that. */
async function atWork(o: Partial<Start> = {}) {
    const t = await begun(o), its = (...e: Parameters<typeof event>): void => t.hears(event(...e));
    void (await t.link).say("Go on.");
    await t.answers({ messageId: "m" });
    its("user.message", { content: "Go on.", messageId: "m" });
    t.told.length = 0;
    return { ...t, its };
}
interface Line { part?: string; does?: [what: "say" | "push" | "stop" | "answers", text?: string]; from?: Said; to?: { id: number; method?: string; says?: string | null; source?: string | null } }
/** What a real one said that day, as if it did now: each of its lines comes once Agorable has done what it did then, and that has to be the
 *  same. What's told of it, by the parts of that. */
async function played(name: string, o: Partial<Start>): Promise<{ parts: Record<string, Report[]>; wrong: string[] }> {
    const t = await alone(o), parts: Record<string, Report[]> = {}, wrong: string[] = [], { cwd, own, run } = t.start;
    const fill = <T>(what: T): T => JSON.parse(JSON.stringify(what).replaceAll("{cwd}", slashes(cwd)).replaceAll("{own}", slashes(own)).replaceAll("{run}", slashes(run)).replaceAll("{top}", slashes(path.dirname(cwd)))) as T;
    let link: Link | null = null, part = "";
    void t.link.then((l) => { link = l; });
    for (const l of linesOf<Line>("copilot", name)) {
        if (l.part) { parts[part] = t.told.splice(0); part = l.part; }
        if (l.to) {
            const { id, method, params: p, result: r } = await until(() => t.wrote.shift()), { to } = l;
            assert.deepEqual([id, method, method ? p.result?.kind : r.output?.permissionDecision ?? null, p?.source], [to.id, to.method, to.method ? to.says : to.says ?? null, to.source ?? undefined]);
        }
        if (l.from) t.hears(fill(l.from));
        if (l.does) {
            const [what, text = ""] = fill(l.does), it = await until(() => link);
            if (what === "answers") (await until(() => t.open[0]))(text); else if (what === "stop") it.stop(); else it[what](text).catch((err: Error) => wrong.push(err.message));
        }
        await new Promise(setImmediate);
    }
    parts[part] = t.told.splice(0);
    return { parts, wrong };
}

test("what a real one told: what it does, what it asks, and how each of its turns ends", async () => {
    const at = starting({ name: null, lent: LENT, permissions: "ask" }), guarded = path.join(at.own, "assistant.json"), { parts: all, wrong } = await played("talk", { ...at, guarded: [guarded], hidden: [at.run] }), is = (part: string): unknown[] => short(all[part]!), OURS = "That's one of the files that Agorable keeps for itself, or one that would tell every chat what to do. Nobody else writes there.";
    assert.deepEqual(is("what it does"), ["titled We bake a cake for Friday, and it's about plums. !write cak…", "reads We bake a cake for Friday, and it's abou",
        "Writing in cake.md", ["asks", "Write a file", "cake.md", " → eggs", "always"], "Writing in cake.md", "Writing in mine.md", "Reading cake.md", "Looking for `plums`", "Runs it", ["asks", "Run a command", "node -e 1", "Always allow node"], null, "writes It is done. ", ["done", "It is done. "]], "after “always” it isn't asked about those any more, and what Agorable's own tools do is seen anyway");
    const first = all["what it does"]!, over = first.filter((r) => r.is === "tool-over").map((r) => r.id), full = first.filter((r) => r.is === "context");
    assert.deepEqual(first.flatMap((r) => (r.is === "tool" ? [r.id] : [])), over, "all of that is over, and in that order");
    assert.ok(full.length > 1 && full.every((r, i) => r.size === 108_800 && r.used > 1000 && r.used !== full[i - 1]?.used), "how full its context is, when that has changed");
    assert.deepEqual(is("one that nobody writes in").slice(1), ["Writing in assistant.json", ["blocked", "Write a file", slashes(guarded), " → x", OURS].filter((x) => x !== " → x"), "writes two ", ["done", "two "]]);
    assert.deepEqual(is("a no"), ["reads !run node -e 2", "Runs it", ["asks", "Run a command", "node -e 2", "Always allow node"], "writes without that ", ["done", "without that "]], "it's told, and goes on");
    assert.deepEqual(is("what only looks at something").slice(1), ["Runs it", "Runs it", ["asks", "Run a command", "Get-Content ('..' + '/own/door.json')"], "writes seen ", ["done", "seen "]], "nobody is asked about the first one, and nobody could know what the second one is about");
    assert.deepEqual(is("always").slice(1), ["Runs it", ["asks", "Run a command", "npm --version", "Always allow npm --version"], "Runs it", "writes twice ", ["done", "twice "]]);
    assert.deepEqual(is("two put in"), ["reads !run Start-Sleep 1", "Runs it", "reads say two", "reads say three", "writes three ", ["done", "three ", "Runs it"]], "both have joined it, and the command goes on behind that");
    assert.deepEqual(is("stopped, with one put in").filter((x) => !String(x).startsWith("reads <")), ["reads !run node -e 3", "Runs it", ["asks", "Run a command", "node -e 3", "Always allow node"], ["stopped", "unread"]]);
    assert.deepEqual(is("left going behind"), ["reads !bg Start-Sleep 1", "Runs it behind", "writes it goes on ", ["done", "it goes on ", "Runs it behind"], "reads <system_notification>", null, "writes it goes on ", ["done", "it goes on "]], "and it begins again by itself once that's over");
    assert.deepEqual(is("somebody who helps, and a no to them").slice(1), ["Having somebody help: Count the plums", ["asks", "Run a command", "node -e 4", "Always allow node", "Count the plums"], "writes somebody has counted ", ["done", "somebody has counted "]]);
    assert.deepEqual(is("somebody who helps in the background").slice(1), ["Having somebody help: Count the plums", "writes somebody counts ", ["done", "somebody counts ", "Count the plums"], ["asks", "Run a command", "node -e 5", "Always allow node", "Count the plums"], "reads <system_notification>", null, "writes somebody counts ", ["done", "somebody counts "]]);
    assert.deepEqual(is("it goes wrong").slice(1), [["failed", "400 The pretend model says no"]]);
    const own = is("its own commands");
    assert.deepEqual([own.slice(0, 2), own.slice(4)], [["reads /context", "Running `/context`"], ["reads /bake the pie", "Running `/bake the pie`", "writes Bake the pie slowly ", ["done", "Bake the pie slowly "]]]);
    assert.match(String(own[2]), /^writes ```\nContext Usage\n[\s\S]*\n```$/);
    assert.deepEqual(wrong, ["/model is on its card already, under “Model”.", "/help only works in GitHub Copilot CLI's own terminal."]);
});

test("what a real one told where its own judge decides", async () => {
    const at = starting({ lent: LENT, permissions: "auto" }), { parts: all } = await played("judged", { ...at, guarded: [path.join(at.own, "assistant.json")], hidden: [at.run] }), is = (part: string): unknown[] => short(all[part]!).slice(1);
    assert.deepEqual(is("it may"), ["Writing in a.md", "Reading a.md", "Runs it", "Writing in c.md", "writes one ", ["done", "one "]]);
    assert.deepEqual(is("what others go by"), ["Writing in h.json", ["asks", "Write a file", ".github/hooks/h.json", " → {}"], "writes two ", ["done", "two "]], "whatever its judge says");
    assert.deepEqual(is("it may not").map((x) => (Array.isArray(x) ? x.slice(0, 2) : x)), ["Writing in assistant.json", ["blocked", "Write a file"], "Reading x", ["blocked", "Read a file"], "writes three ", ["done", "three "]]);
    assert.deepEqual(is("its judge leaves that to the user"), ["Runs it", ["asks", "Run a command", "Remove-Item nothing.txt\nwhy: that is not what it was asked to do"], "writes four ", ["done", "four "]]);
});

// ---------- what it asks ----------

/** What the user is asked about something that it wants to do, or what it's answered by itself. is, shows: what its question says about that. */
async function asking(o: Partial<Start> = {}) {
    const t = await atWork(o);
    let n = 0;
    return { ...t, async asks(toolName: string, args: unknown, { is = {}, shows = {}, judge, says = "no", ...more }: { is?: object; shows?: object; judge?: object; says?: string } & Said = {}): Promise<unknown[]> {
        const toolCallId = `t${++n}`, was = t.told.length;
        t.its("tool.execution_start", { toolCallId, toolName, arguments: args, ...more });
        t.its("permission.requested", { requestId: `r${n}`, permissionRequest: { toolCallId, ...is }, promptRequest: { toolCallId, ...shows }, assistedApprovalAssessment: judge ?? { status: "not-run" } });
        await until(() => t.open.length || t.wrote.length);
        const q = t.open.length ? t.told.slice(was).find((r) => r.is === "asks")! : null;
        t.open[0]?.(says);
        const { requestId, result } = (await t.answers({ success: true })).params;
        assert.equal(requestId, `r${n}`);
        return [...(q ? [q.what, q.detail, ...(q.always ? [q.says ?? "always"] : [])] : []), result.kind];
    } };
}
const command = (fullCommandText: string, more: object = {}): { is: object; shows: object } => ({ is: { kind: "shell", fullCommandText, ...more }, shows: { kind: "commands", fullCommandText, commandIdentifiers: [fullCommandText.split(" ")[0]], ...more } });
const file = (kind: "write" | "read", f: string): { is: object; shows: object } => ({ is: { kind }, shows: { kind, ...(kind === "write" ? { fileName: f } : { path: f }) } });

test("all that a yes is about is shown, and what nobody has to be asked about isn't asked", async () => {
    const { real, link } = linked(), t = await asking({ cwd: real }), { own } = t.start;
    assert.deepEqual(await t.asks("powershell", { command: "npm publish", description: "Look at it", requestSandboxBypass: true }, command("npm publish")), ["Run a command outside of its sandbox", "npm publish", "reject"]);
    assert.deepEqual(await t.asks("bash", { command: "del *", detach: true }, command("del *")), ["Run a command", "del *\ndetach: true", "reject"]);
    assert.deepEqual(await t.asks("rg", { pattern: "KEY", paths: ["/me/.ssh", "/me/notes"], output_mode: "content" }, file("read", "/me/.ssh")), ["Look through files", "KEY in /me/.ssh, /me/notes", "reject"]);
    assert.deepEqual(await t.asks("web_fetch", { url: "https://example.com" }, { shows: { kind: "url", url: "https://example.com" } }), ["Read a web page", "https://example.com", "reject"]);
    assert.deepEqual(await t.asks("task", { description: "Clean up", prompt: "Delete what's in /old", agent_type: "general-purpose", model: "big" }, { shows: { kind: "hook", toolName: "task" } }), ["Have somebody help", "Clean up\nDelete what's in /old\nmodel: big", "reject"]);
    assert.deepEqual(await t.asks("mail-send_it", { to: "pip" }, { shows: { kind: "mcp", serverName: "mail", toolName: "send_it" }, mcpServerName: "mail", mcpToolName: "send_it", says: "always" }), ["Use mail: send it", '{"to":"pip"}', "always", "approve-for-session"]);
    assert.deepEqual(await t.asks("agorable-say", { text: "Hi" }, { shows: { kind: "mcp", serverName: "agorable", toolName: "say" }, mcpServerName: "agorable", mcpToolName: "say" }), ["approve-once"]);
    // (some of its models write a patch, which may be about more than one file)
    const patch = "*** Begin Patch\n*** Update File: b.txt\n@@ here\n-Friday\n+Monday\n rest\n*** Delete File: c.txt\n*** Update File: d.txt\n*** Move to: e.txt\n*** Add File: f.txt\n+yes\n+\n+no\n*** End Patch\n", at = (f: string): string => path.join(real, f);
    assert.deepEqual(await t.asks("apply_patch", patch, { shows: { kind: "write", fileName: at("b.txt") } }), ["Change 4 files", [at("b.txt"), at("c.txt"), at("d.txt"), `to ${at("e.txt")}`, at("f.txt")].join("\n"), "always", "reject"]);
    assert.deepEqual(changing(patched(patch, "/cake").slice(0, 1)).change, { before: "Friday\nrest", after: "Monday\nrest" });
    assert.deepEqual(changing(patched(patch, "/cake").slice(3)).change, { before: "", after: "yes\n\nno" });
    assert.deepEqual(await t.asks("apply_patch", `*** Begin Patch\n*** Add File: a.md\n+a\n*** Update File: ${t.start.guarded[0]}\n*** End Patch\n`, { shows: { kind: "write", fileName: at("a.md") } }), ["reject"], "all of them are looked at, whatever its question says");
    // where that really is, whatever links lead there
    const write = (f: string, says = "no"): Promise<unknown[]> => t.asks("create", { path: f, file_text: "yes" }, { ...file("write", path.resolve(real, f)), says }), read = (f: string): Promise<unknown[]> => t.asks("view", { path: f }, file("read", path.resolve(real, f)));
    assert.deepEqual([await write(path.join(own, "memory", "a.md")), await write(path.join(own, "allowed.json")), await read(path.join(own, "door.json")), await read("a.md")], [["approve-once"], ["reject"], ["reject"], ["approve-once"]]);
    for (const f of [path.join(real, "a"), path.join(link, "new", "a"), "a"]) assert.deepEqual(await write(f), ["Write a file", f, "always", "reject"]);
    for (const f of [path.join(real, "out", "a"), path.join("out", "a"), path.join(link, "nowhere", "a"), ".git/config", "../a"]) assert.deepEqual(await write(f), ["Write a file", f, "reject"], "“always” is for what's in its folder");
    assert.deepEqual(await read(path.join("out", "a")), ["Read a file", path.join("out", "a"), "reject"]);
    // (once the user has said that, it isn't asked about those any more, and it is about all the others)
    assert.deepEqual([await write("b", "always"), await write(path.join(link, "c")), await write(path.join(real, "out", "a"))], [["Write a file", "b", "always", "approve-once"], ["approve-once"], ["Write a file", path.join(real, "out", "a"), "reject"]], "what it calls “always” itself is for more than that");
});

test("one yes is for all that it asks about the same thing, but not for what somebody else's hook wants the user to say", async () => {
    const t = await asking(), q = (requestId: string, shows: object, more: object = {}): void => t.its("permission.requested", { requestId, permissionRequest: { toolCallId: "t1", ...more }, promptRequest: { toolCallId: "t1", ...shows } }), run = "curl https://example.com";
    t.its("tool.execution_start", { toolCallId: "t1", toolName: "bash", arguments: { command: run } });
    q("r1", { kind: "url", url: "https://example.com" });
    (await until(() => t.open[0]))("yes");
    await t.answers({ success: true });
    q("r2", { kind: "commands", fullCommandText: run, commandIdentifiers: ["curl"], canOfferSessionApproval: true });
    const { params } = await t.answers({ success: true });
    assert.deepEqual([params.requestId, params.result.kind, t.told.filter((r) => r.is === "asks").map((r) => [r.detail, r.always])], ["r2", "approve-once", [[run, false]]], "that's shown with all of it, and isn't for other addresses");
    q("r3", { kind: "hook", toolName: "bash", toolArgs: { command: run } });
    (await until(() => t.open[0]))("no");
    assert.equal((await t.answers({ success: true })).params.result.kind, "reject");
    // (and when whoever looks after this computer wants that)
    for (const permissions of ["never", "ask"] as const) { const u = await asking({ permissions }); assert.deepEqual(await u.asks("view", { path: "a.md" }, { is: { managedApprovalRequired: true }, shows: { kind: "read", path: "a.md" } }), ["Read a file", "a.md", "reject"]); }
    // one that's answered already, and one that nobody waits for any more
    const was = t.told.length;
    t.hears(event("permission.requested", { requestId: "r4", resolvedByHook: true, permissionRequest: {}, promptRequest: { kind: "read", path: "/x" } }));
    q("r5", { kind: "commands", fullCommandText: run });
    await until(() => t.open.length);
    t.its("permission.completed", { requestId: "r5" });
    await until(() => !t.open.length);
    assert.deepEqual([t.told.slice(was).filter((r) => r.is === "asks").length, t.wrote.length], [1, 0]);
    // (or not even while it's looked into)
    const deep = (requestId: string): void => t.its("permission.requested", { requestId, permissionRequest: { readOnly: true, commandSegments: [{ staticTokens: ["rg", "-L", "x"], workingDirectory: t.start.cwd }] }, promptRequest: { kind: "commands", fullCommandText: "rg -L x" } });
    deep("r6");
    t.its("permission.completed", { requestId: "r6" });
    deep("r7");
    assert.deepEqual([(await t.answers({ success: true })).params.requestId, t.told.slice(was).filter((r) => r.is === "asks").length, t.wrote.length], ["r7", 1, 0]);
});

test("a command that only looks at something isn't asked about, when it's sure what that is", async () => {
    const { real } = linked(), t = await asking({ cwd: real }), memory = path.join(t.start.own, "memory"), far = path.join(path.dirname(real), "other"), windows = process.platform === "win32";
    /** What a real one says about such a command: where each of its parts is run, and with which words. (None: it can't tell) */
    const looks = async (run: string, possiblePaths: string[], parts: (string[] | null)[], { at = real, ...more }: { at?: string } & Said = {}): Promise<boolean> => (await t.asks("powershell", { command: run }, command(run, { readOnly: true, possiblePaths, possibleUrls: [], hasWriteFileRedirection: false, hasParseErrors: false, commandSegments: parts.map((staticTokens) => ({ staticTokens, hasUnboundExecutableContent: false, workingDirectory: at })), ...more }))).length === 1;
    const one = (run: string, ...paths: string[]): [string, string[], string[][]] => [run, paths, [run.split(" ")]], secret = path.join(far, "x");
    for (const f of [secret, path.join(real, "near.txt")]) fs.writeFileSync(f, "");
    for (const [run, ...paths] of [["ls"], ["Get-Content near.txt", "near.txt"], ["git show HEAD:near.txt", "show"], ["git diff HEAD~1", "diff"], ["git log --format=%h", "log"], ["git remote -v", "remote"], ["gc near*", "near*"], ["gc */near.txt", "*/near.txt"], [`ls ${memory}`, memory], ["cd .", "."],
        // (what nobody has on this computer is no file: it's only what's looked for)
        ["rg /api/users near.txt", "near.txt"], ["git grep /api/users"], ["rg [a-z]+/(near|far).* near.txt", "near.txt"], ["rg -n near -g *.txt"], ["ls -Recurse -Depth 1"], ["git --no-pager log --oneline"], ["git -P diff"], ["git --version"], ["Write-Host hi"]] as const) assert.ok(await looks(...one(run, ...paths)), run);
    assert.ok(await looks("cd sub; ls", ["sub"], [["cd", "sub"], ["ls"]], { at: path.join(real, "sub") }));
    for (const [run, ...paths] of [["Get-Content ../x", "../x"], ["ls out", "out"], [`ls ${far}`, far], ["Get-Content env:PATH"], ["Get-ItemProperty HKCU:\\Software"], ["cat $HOME/x", "x"], ["cat ~/x", "~/x"], ["cat `x`", "x"], ["gc o*/x", "o*/x"], ["cat {a,/b}", "{a,/b}"], ["type %USERPROFILE%\\x", "%USERPROFILE%\\x"], ["cd"], ["cd -"], ["popd"], ["whoami"], ["nslookup secret.example.com"], ["git"], ["git -C . log", "."], ["git ls-remote ."], ["git remote show origin", "remote", "show", "origin"],
        // it doesn't say about all of them that they're files
        [`gc ${secret}`], ["gc ../other/x"], [`gc ${secret.replaceAll("\\", "/")}`], [`rg -f${secret} near.txt`, "near.txt"], [`rg --file=${secret} near.txt`, "near.txt"], ["gc near.txt,../other/x"], ...(windows ? [`gc //./${secret}`, `gc //?/${secret}`, `gc \\\\?\\${secret}`, `gc \\??\\${secret}`, "ls //server/share",
            // (and PowerShell takes all of these for a quote, a dash or a space)
            ...["\u2018out/x\u2019", "\u201cout/x\u201d", "near.txt\u00a0out/x", "near.txt\u0085out/x", "near.txt\u3000out/x", "@'\nout/x\n'@"].map((w) => `gc ${w}`), "ls \u2013Recurse \u2014Include *.txt"].map((c) => [c]) : []),
        // one of those that fit is a link, and that leads out of there
        ["ls o*", "o*"], ["ls *", "*"], ["sls near o??", "o??"], ["gc [o]ut/x", "[o]ut/x"],
        // some of what these can do isn't looking
        ["rg --pre near.txt near"], ["rg -nz near"], ["rg --hostname-bin near.txt near"], ["git grep -Onear.txt near"], ["git grep --open near"], ["git log --outp=near.txt"], ["git --no-pager push"], ["wc --files=near.txt"], ...(windows ? [] : ["sort --comp=sh near.txt", "sort -ro near.txt near.txt", "sort --files0=near.txt"].map((c) => [c]))] as [string, ...string[]][]) assert.ok(!await looks(...one(run, ...paths)), run);
    // these go wherever links lead, so it's looked up whether one leads out of there
    const deep = ["rg -L sub", "rg -nL near", "rg --follow near", "grep -R near .", "du -sL", "git grep --untracked near", "git grep --no-index near", "git --no-pager ls-files -mo", "git status -uall", "git diff . sub", ...(windows ? ["ls -Recurse -FollowSymlink", "ls -Recurse -Include *.txt", "ls -r *.txt", "ls -Depth 3 x", "ls -s -Name", "gci -Recurse -ea Ignore -Exclude *.md -Path ."] : ["ls -LR"])], all = (): Promise<string[]> => deep.reduce<Promise<string[]>>(async (was, run) => [...await was, ...(await looks(...one(run)) ? [] : [run])], Promise.resolve([]));
    for (const d of [memory, path.join(real, "sub", "down")]) fs.mkdirSync(d, { recursive: true });
    assert.deepEqual(await all(), deep);
    for (const f of ["out", "nowhere"]) fs.unlinkSync(path.join(real, f));
    for (const [to, f] of [[real, "up"], [memory, "memory"]] as const) fs.symlinkSync(to, path.join(real, "sub", f), "junction");
    assert.deepEqual(await all(), []);
    assert.ok(!await looks(...one("git grep --untracked near -- :/")) && await looks(...one("git grep near -- :/")), "that's all that it has, wherever that is");
    if (windows) assert.deepEqual([await looks(...one(`ls -Recurse ${far.slice(2)}/y`)), await looks(...one(`ls -Recurse -Filter *.txt ${real}`)), await looks(...one("ls -Recurse sub"))], [false, true, true], "it's looked for from there on, when there's nothing by that name");
    fs.symlinkSync(far, path.join(real, "sub", "down", "far"), "junction");
    assert.deepEqual(await all(), deep);
    const run = one("Get-Content near.txt", "near.txt");
    for (const more of [{ readOnly: undefined }, { hasParseErrors: true }, { hasWriteFileRedirection: true }, { possibleUrls: [{ url: "https://example.com" }] }, { commandSegments: [] }, { commandSegments: undefined }, { at: far }, { at: "" }]) assert.ok(!await looks(...run, more), JSON.stringify(more));
    assert.ok(!await looks("Get-Content ('..' + '/x')", [], [null]));
    // (what's in front of a "|" may make up a name)
    const piped = (run: string): Promise<boolean> => looks(run, [], run.split(/ \|+ /).map((p) => p.split(" ")));
    assert.deepEqual([await piped("ls | sort Length | select -First 3"), await piped("ls || cat"), await piped("Get-Location | Split-Path | ls"), await piped("git ls-files | cat"), await piped("git ls-files | cat near.txt")], [true, true, false, !windows, false]);
    assert.ok(!await looks(`cd ${memory}; cat ../door.json`, [memory, "../door.json"], [["cd", memory], ["cat", "../door.json"]], { at: memory }), "from there, that's something else");
    const hides = await asking({ cwd: real, hidden: [path.join(real, "secret")] });
    assert.equal((await hides.asks("bash", { command: "ls -R" }, command("ls -R", { readOnly: true, possiblePaths: [], commandSegments: [{ staticTokens: ["ls", "-R"], workingDirectory: real }] }))).length, 3, "there's something in there that nobody looks at");
});

test("where its own judge decides, it still asks before it writes what other programs go by, or through a link", async () => {
    const { real } = linked(), t = await atWork({ permissions: "auto", cwd: real });
    let n = 0;
    const says = async (toolName: string, toolArgs: unknown): Promise<unknown> => { const id = ++n; t.hears({ id, method: "hooks.invoke", params: { hookType: "preToolUse", input: { toolName, toolArgs } } }); const m = await until(() => { const at = t.wrote.findIndex((m) => m.id === id && !m.method); return at >= 0 && t.wrote.splice(at, 1)[0]; }); return m.result.output?.permissionDecision ?? null; };
    for (const [f, is] of [["a.md", null], ["../a", null], [".git/hooks/pre-commit", "ask"], [path.join("out", "a"), "ask"], [path.join(t.start.own, ".codex", "config.toml"), "ask"]] as const) assert.equal(await says("create", { path: f, file_text: "x" }), is, f);
    assert.deepEqual([await says("edit", { path: ".mcp.json" }), await says("view", { path: ".mcp.json" }), await says("apply_patch", "*** Begin Patch\n*** Add File: a.md\n+a\n*** Update File: b.md\n*** Move to: .husky/pre-commit\n*** End Patch\n")], ["ask", null, "ask"], "it never says yes: that would go past all the rules");
});

// ---------- how it begins ----------

test("how it begins: all of that is said to it, and nothing is written anywhere", async () => {
    const at = starting(), { cwd, run, env, guarded, hidden } = at, own = path.join(path.dirname(at.own), "own (1) [a]"), all = `${path.sep}**`, mine = path.join(path.dirname(own), "own ?1? ?a?"), given = path.join(path.dirname(own), "given");
    for (const d of [own, given, path.join(cwd, "secret")]) fs.mkdirSync(d);
    const start = { ...at, own, hidden: [...hidden, run] }, go = (o: Partial<Start> = {}): ReturnType<typeof begun> => begun({ ...start, ...o }), how = copilot.launch(start);
    assert.deepEqual([how.args, how.cwd, how.sized, how.env.AGORABLE_KEY, how.env.COPILOT_HOME], [["--headless", "--stdio", "--no-auto-update"], cwd, true, "s3cret", env.COPILOT_HOME]);
    const t = await go(), { params: p } = t, no = [{ kind: "write", argument: guarded[0] }, { kind: "read", argument: hidden[0] }, { kind: "read", argument: run }, { kind: "read", argument: run + all }];
    assert.deepEqual([t.method, p.workingDirectory, p.name, p.permissionMode, p.hooks, p.systemMessage, p.memory, p.excludedTools, p.model, p.providers], ["session.create", cwd, "Boo", "manual", undefined, { mode: "append", content: "Your name is Boo." }, { enabled: false }, ["store_memory", "vote_memory"], undefined, undefined]);
    assert.deepEqual(p.mcpServers, { agorable: { type: "http", url: "http://127.0.0.1:1/mcp", headers: { Authorization: "Bearer s3cret" }, tools: ["*"], deferTools: "never" } });
    assert.deepEqual(t.rules, { approved: [{ kind: "agorable", argument: null }], denied: no }, "where the user decides, Agorable is asked, and knows more about that");
    // how much it asks, and what it remembers
    for (const [permissions, mode] of [["edits", "manual"], ["never", "allow-all"]] as const) { const u = await go({ permissions }); assert.deepEqual([u.params.permissionMode, u.params.hooks, u.rules], [mode, undefined, t.rules]); }
    assert.deepEqual(((u) => [u.params.memory, u.params.excludedTools])(await go({ ownMemory: true })), [{ enabled: true }, []]);
    assert.deepEqual(((u) => [u.params.model, u.params.reasoningEffort, u.params.name])(await go({ model: "gpt-6-luna", effort: "low", name: null })), ["gpt-6-luna", "low", undefined]);
    // where its own judge decides, it may do some things without that. It may only write once Agorable's hook is known to be asked
    const judged = await go({ permissions: "auto", reads: [given], hidden: [...hidden, path.join(cwd, "secret")] }), may = (d: string, kind = "read"): object[] => [{ kind, argument: d }, { kind, argument: d + all }], first = [{ kind: "agorable", argument: null }, ...may(mine), ...may(given)];
    assert.deepEqual([judged.params.permissionMode, judged.params.hooks, judged.rules.approved], ["assisted", true, first], "it asks in a folder where there's something that nobody may look at");
    judged.hears({ id: 0, method: "hooks.invoke", params: { hookType: "sessionStart", input: {} } });
    assert.deepEqual([(await until(() => judged.wrote.shift())).params.rules.approved, (await until(() => judged.wrote.shift())).result], [[...first, { kind: "write", argument: mine + all }, { kind: "write", argument: cwd + all }], {}]);
    assert.deepEqual([fs.readdirSync(run), fs.readdirSync(cwd), fs.readdirSync(env.COPILOT_HOME!)], [[], ["secret"], []]);
});

test("a model from somewhere else: it's told where that is, and one with little room gets fewer tools", async () => {
    const at = starting(), { launch } = copilot, on = async (o: object): Promise<Said> => (await begun({ ...at, lent: { ...LENT, ...o } })).params, COPILOT = (o: object): string[] => Object.keys(launch({ ...at, lent: { ...LENT, ...o } }).env).filter((k) => /^COPILOT_(OFFLINE|PROVIDER|MODEL)/.test(k)).sort();
    const big = await on({}), small = await on({ room: 32_000, asks: "responses" });
    assert.deepEqual([big.model, big.reasoningEffort, big.providers, big.models], ["agorable/cake-8b", undefined, [{ name: "agorable", type: "openai", baseUrl: "http://127.0.0.1:1/run/v1", wireApi: "completions", apiKey: "s3cret" }], [{ id: "cake-8b", provider: "agorable", name: "cake:8b", maxPromptTokens: 108_800, maxOutputTokens: 16_000, maxContextWindowTokens: 128_000 }]]);
    assert.deepEqual([small.providers[0].wireApi, small.disabledMcpServers, small.excludedTools.includes("task"), big.disabledMcpServers, big.excludedTools.includes("task")], ["responses", ["github-mcp-server", "githubiq"], true, [], false]);
    assert.deepEqual([COPILOT({}), COPILOT({ here: false })], [["COPILOT_MODEL", "COPILOT_OFFLINE", "COPILOT_PROVIDER_BASE_URL"], []], "on this computer, nobody else is told anything");
});

test("one that goes on, and when it can't", async () => {
    const at = { ...starting(), resume: "abc" }, kinds = (t: { told: Report[] }): unknown[] => t.told.map((r) => (r.is === "runs" ? [r.model, r.effort] : r.is));
    const one = await begun(at, { sessionId: "abc", modelState: { modelId: "gpt-6-luna", reasoningEffort: "low" } });
    assert.deepEqual([one.method, one.params.sessionId, one.params.name, (await one.link).talk, kinds(one)], ["session.resume", "abc", undefined, "abc", [["gpt-6-luna", "low"]]]);
    // nothing was said in that one: it begins anew
    const two = await alone(at);
    await two.answers({ protocolVersion: 4 });
    await two.answers({ isAuthenticated: true });
    await two.answers("Request session.resume failed with message: Session abc has no saved events to resume");
    assert.equal((await two.answers({ sessionId: "def", modelState: {} })).method, "session.create");
    await two.answers({ success: true });
    assert.equal((await two.link).talk, "def");
    // its model was from somewhere else, and isn't there any more
    const three = await alone(at);
    for (const r of [{ protocolVersion: 4 }, { isAuthenticated: true }, { sessionId: "abc", modelState: { modelId: "agorable/cake-8b" } }, { success: true }]) await three.answers(r);
    const { method, params } = await three.answers({ modelId: "auto" });
    await three.link;
    assert.deepEqual([method, params.modelId, kinds(three)], ["session.model.switchTo", "auto", []]);
    // and what can't be helped
    for (const [answers, why] of [[[{ protocolVersion: 2 }], /^this one is too old\. Get a newer one\.$/], [[{ protocolVersion: 4 }, { isAuthenticated: true }, "Request session.resume failed with message: Failed to load session events: Session not found: abc"], /^it has no such conversation any more\.$/], [[{ protocolVersion: 4 }, { isAuthenticated: true }, "Request session.resume failed with message: The disk is full"], /^The disk is full$/]] as const) {
        const t = await alone(at);
        for (const a of answers) await t.answers(a);
        await assert.rejects(t.link, (err: Error) => why.test(err.message));
    }
});

test("its options: what only counts in its terminal is said another way, or it's refused", async () => {
    const at = starting(), { cwd } = at, was = process.env.MAIL_KEY, all = async (...options: string[]): Promise<Awaited<ReturnType<typeof begun>> & { args: string[] }> => ({ ...await begun({ ...at, options, env: { ...at.env, MAIL_KEY: "k" } }), args: copilot.launch({ ...at, options }).args.slice(3) });
    fs.writeFileSync(path.join(cwd, "mcp.json"), JSON.stringify({ mcpServers: { mail: { type: "http", url: "https://example.com", headers: { Authorization: "${MAIL_KEY} ${NOBODY}" } } } }));
    assert.equal(was, undefined);
    const t = await all("--banner", "--add-dir", "../far", "--allow-tool", "shell(git:*), write", "shell(echo a, b)", "--deny-tool=shell(rm)", "--allow-url=example.com", "--deny-url", "http://a.example", "--allow-all-paths", "--excluded-tools=task,sql", "--available-tools", "view", "create", "--agent", "baker", "--context=long_context",
        "--disable-builtin-mcps", "--disable-mcp-server", "mail", "--add-github-mcp-toolset", "issues", "--add-github-mcp-tool=get_me", "--plugin-dir", "plug", "--max-ai-credits", "5", "--no-custom-instructions", "--sandbox", "--no-experimental", "--log-level", "debug", "--no-color", "--additional-mcp-config", "@mcp.json", '--additional-mcp-config={"mcpServers":{"shop":{"command":"shop","tools":["buy"]}}}'), far = path.resolve(cwd, "../far"), { params: p } = t;
    assert.deepEqual(t.rules.approved.slice(1), [{ kind: "shell", argument: "git:*" }, { kind: "write", argument: null }, { kind: "shell", argument: "echo a, b" }, { kind: "url", argument: "example.com" }, { kind: "read", argument: null }]);
    assert.deepEqual(t.rules.denied.slice(2), [{ kind: "shell", argument: "rm" }, { kind: "url", argument: "http://a.example" }]);
    assert.deepEqual([p.additionalDirectories, p.pluginDirectories, p.availableTools, p.excludedTools, p.agent, p.contextTier, p.disabledMcpServers, p.githubMcpToolConfig], [[far], [path.join(cwd, "plug")], ["view", "create", "agorable"], ["task", "sql", "store_memory", "vote_memory"], "baker", "long_context", ["github-mcp-server", "githubiq", "mail"], { additionalToolsets: ["issues"], additionalTools: ["get_me"] }]);
    assert.deepEqual([p.sessionLimits, p.skipCustomInstructions, p.sandboxConfig, p.isExperimentalMode], [{ maxAiCredits: 5 }, true, { enabled: true }, false]);
    assert.deepEqual([p.mcpServers.mail, p.mcpServers.shop, Object.keys(p.mcpServers)], [{ tools: ["*"], type: "http", url: "https://example.com", headers: { Authorization: "k ${NOBODY}" } }, { tools: ["buy"], command: "shop" }, ["mail", "shop", "agorable"]]);
    assert.deepEqual(t.args, ["--log-level", "debug"]);
    // (and it may look in there then, as in its terminal)
    const look = await asking({ ...at, options: ["--add-dir=../far"] });
    assert.deepEqual(await look.asks("view", { path: "../far/a.md" }, file("read", path.join(far, "a.md"))), ["approve-once"]);
    for (const [option, why] of [["--resume=abc", /Agorable uses --resume itself/], ["-p", /Agorable uses -p itself/], ["--yolo", /under “Permissions”/], ["--effort=low", /under “Model”/], ["--model", /under “Model”/], ["--secret-env-vars=A", /^GitHub Copilot CLI only takes --secret-env-vars in its own terminal\.$/]] as const) {
        assert.match(copilot.refuses([option])!, why);
        assert.throws(() => copilot.launch({ ...at, options: [option] }), (err: Error) => why.test(err.message));
    }
    assert.equal(copilot.refuses(["--banner", "--add-dir", "x", "--log-dir=y"]), null);
});

test("a task isn't asked about anything: it can't write what programs go by, and nothing at all where it would have to ask", () => {
    const cwd = path.resolve("/cake (1)"), how = (permissions: Permissions): string[] => copilot.once({ cwd, model: "default", permissions, options: [], env: {} }).args.filter((x) => /tool|allow|approval/.test(x)), its = path.resolve("/cake ?1?");
    assert.equal(how("edits")[0], `--allow-tool=write(${path.join(its, "**")})`);
    for (const f of [".git", ".claude", path.join(".github", "hooks")]) assert.ok(how("edits").includes(`--deny-tool=write(${path.join(its, f, "**")})`), f);
    assert.deepEqual([how("ask"), how("auto"), how("never")], [[], ["--assisted-approval"], ["--allow-all"]]);
});

// ---------- while it works ----------

test("it's seen when it tries again, until that has worked", async () => {
    const t = await atWork(), lent = await atWork({ lent: LENT }), what = (told: Report[]): unknown[] => told.map((r) => (r.is === "tool" ? r.what : r.is === "writes" ? r.text : r.is)), says = (deltaContent: string): void => t.its("assistant.message_delta", { messageId: deltaContent, deltaContent });
    t.its("assistant.turn_retry", { reason: "rate_limit" });
    t.its("assistant.turn_retry", { reason: "rate_limit" });
    says("One.");
    says("Two.");
    t.its("assistant.turn_retry", { reason: "api_error" });
    t.its("tool.execution_start", { toolCallId: "t", toolName: "view", arguments: { path: "a.md" } });
    assert.deepEqual(what(t.told), ["Trying again, as GitHub has too much to do", "tool-over", "One.", "Two.", "Trying to reach GitHub again", "tool-over", "Reading a.md"]);
    lent.its("assistant.turn_retry", { reason: "api_error" });
    assert.deepEqual(what(lent.told), ["Trying to reach its model again"]);
});

test("how a turn goes wrong, and what isn't about that", async () => {
    const ends = async (o: Partial<Start>, ...errors: object[]): Promise<Report> => { const t = await atWork(o); for (const e of errors) t.its("session.error", e); t.its("assistant.idle"); await t.answers({ tasks: [] }); return until(() => t.told.find((r) => r.is === "failed" || r.is === "done")); };
    assert.deepEqual(await ends({}, { errorType: "authentication", message: "x" }), { is: "failed", why: "Not signed in to GitHub Copilot CLI.", out: true, behind: [] });
    assert.deepEqual(await ends({ lent: LENT }, { errorType: "authentication", message: "The key is wrong" }), { is: "failed", why: "The key is wrong", behind: [] }, "that's about the model, and not about who's signed in");
    assert.deepEqual(await ends({}, { errorType: "quota", message: "x" }), { is: "failed", why: "Your plan's limit is reached for now.", behind: [] });
    assert.deepEqual(await ends({}, { errorType: "query", message: "Failed to get response from the AI model; retried 5 times (total retry wait time: 16.01 seconds) Last error: 500 It rains" }), { is: "failed", why: "500 It rains", behind: [] });
    assert.deepEqual(await ends({}, { errorType: "folder_trust", message: "Folder trusted, but plugin reload failed" }), { is: "done", last: "", behind: [] });
});

test("what's written while it works is read in the middle of that, whoever it's from, and none of it is lost when it's stopped", async () => {
    await using t = await begin(copilot);
    const chat = t.chat("!busy 700\n!busy 700\n!text One."), heard = (): unknown[] => t.all().flatMap((e) => (e.got ? [[String(e.got).split("\n")[0], !!e.joined]] : []));
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Two.");
    await until(() => t.a.live(chat).waiting.length);
    await until(() => !t.a.live(chat).waiting.length);
    assert.notEqual(t.a.live(chat).status, "idle", "it's known before the end of its turn");
    await t.idle(chat);
    assert.deepEqual([heard(), t.lines(chat).filter((l) => l.from === "it").map((l) => l.text)], [[["!busy 700", false], ["!text Two.", true]], ["One.", "Two."]]);
    t.a.write(chat, "!busy 60000");
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Three.");
    await until(() => t.all().some((e) => e.comes === "!text Three." && e.during));
    t.a.interrupt(chat);
    await until(() => t.lines(chat).some((l) => l.text === "Three." && l.from === "it"));
    assert.deepEqual([t.all().filter((e) => e.lost).map((e) => e.lost), t.a.live(chat).waiting, t.lines(chat).filter((l) => l.text === "Stopped").length], [[["!text Three."]], [], 1]);
});

test("one of its own commands waits until it's done, and what comes after that waits for it", async () => {
    await using t = await begin(copilot);
    const chat = t.chat("!busy 500\n!text One."), its = (): string[] => t.lines(chat).filter((l) => l.from === "it").map((l) => l.text), order = (): unknown[] => t.all().flatMap((e) => (e.command ? [`/${String(e.command)}`] : e.got ? [String(e.got).split("\n")[0]] : []));
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "/compact keep the recipe");
    t.a.write(chat, "/usr/bin is a folder");
    await until(() => its().includes("You said: /usr/bin is a folder"));
    await t.idle(chat);
    assert.deepEqual([order(), its(), t.all().find((e) => e.command)!.input], [["!busy 500", "/compact", "/usr/bin is a folder"], ["One.", "Compacted the conversation.", "You said: /usr/bin is a folder"], "keep the recipe"]);
    // one that only says what its model has to do, one with something to show, and one that goes wrong
    t.a.write(chat, "/bake the pie");
    await until(() => its().includes("Baked the pie."));
    await t.idle(chat);
    t.a.write(chat, "/context");
    await until(() => its().includes("```\nContext\n\n1k of 200k\n```"));
    await t.idle(chat);
    t.a.write(chat, "/rubber-duck");
    await until(() => t.a.live(chat).status === "failed");
    assert.equal(t.a.live(chat).line, "/rubber-duck is unavailable in this session.");
    assert.deepEqual([t.lines(chat).filter((l) => l.from === "you").length, t.a.live(chat).waiting], [6, []]);
    // and those that aren't for here
    for (const [name, why] of [["/models", "/models is on its card already, under “Model”."], ["/yolo", "/yolo is on its card already, under “Permissions”."], ["/plan a cake", "/plan only works in GitHub Copilot CLI's own terminal."], ["/login", "/login only works in GitHub Copilot CLI's own terminal."]] as const) {
        t.a.write(chat, name);
        await until(() => t.lines(chat).some((l) => l.from === "app" && l.text === why));
    }
    assert.ok(!t.all().some((e) => /model|yolo|allow|plan|login/.test(String(e.command ?? e.got ?? ""))), "nothing of that gets there");
    // it can be stopped while it's at one
    t.a.write(chat, "/compact");
    await until(() => t.a.live(chat).status === "working");
    t.a.interrupt(chat);
    await until(() => t.lines(chat).some((l) => l.text === "Stopped"));
    t.a.write(chat, "!text Still here.");
    await until(() => its().includes("Still here."));
});

test("somebody who helps it asks, also when it does nothing itself, and it goes on by itself once they're done", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ permissions: "ask" }), asked = (not = ""): Promise<{ id: string; what: string; detail: string }> => until(() => { const q = t.a.live(boo).ask; return q && q.id !== not && q; });
    t.a.write(boo, "!helper echo plums\n!say somebody counts");
    const one = await asked();
    await until(() => t.lines(boo).some((l) => l.text === "somebody counts"));
    await until(() => t.a.live(boo).behind.length);
    assert.deepEqual([one.what, one.detail, t.a.live(boo).behind, t.a.live(boo).ask?.id], ["Run a command", "echo plums", ["Count the plums"], one.id], "its turn is over, and they're still asked");
    t.a.answer(boo, one.id, "yes");
    const counted = (): number => t.all().filter((e) => e.got === "!text The plums are counted.").length;
    await until(() => counted() === 1);
    await t.idle(boo);
    t.a.write(boo, "!helper echo eggs");
    t.a.answer(boo, (await asked(one.id)).id, "no");
    await until(() => counted() === 2);
    await t.idle(boo);
    assert.deepEqual([t.a.live(boo).behind, t.all().filter((e) => e.by === "helper").map((e) => e.yes)], [[], [true, false]]);
    assert.ok(t.all().some((e) => /^Don't try it again/.test(String(e.because))), "they're told what a no means");
});

test("it's stopped while somebody who helps it asks: nobody waits for an answer any more", async () => {
    await using t = await begin(copilot);
    const chat = `chat:${t.a.begins("!helper echo plums\n!busy 60000", [], { harness: "copilot", permissions: "ask" })}`;
    await until(() => t.a.live(chat).ask);
    t.a.interrupt(chat);
    await until(() => !t.a.live(chat).ask && t.a.live(chat).status === "idle");
});

test("what it may do in its folder, what it may never do, and what its judge says", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ permissions: "auto" }), own = t.a.home.folderOf(boo), ran = (): unknown[] => t.all().flatMap((e) => (e.ran ? [[String(e.ran).replace(own, ""), e.yes]] : [])), told = (): unknown[] => t.lines(boo).flatMap((l) => (l.asked ? [[l.asked.answer, l.asked.what, l.asked.detail]] : []));
    t.a.write(boo, `!write a.md yes\n!write ${path.join(own, "assistant.json")} no\n!run curl https://example.com\n!say done`);
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail], ["Run a command", "curl https://example.com\nwhy: it goes to the internet"]);
    t.a.answer(boo, q.id, "no");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(ran(), [[`${path.sep}assistant.json`, false], ["curl https://example.com", false]], "nobody was asked about the first one");
    assert.deepEqual(told().map((x) => (x as string[]).slice(0, 2)), [["blocked", "Write a file"], ["no", "Run a command"]]);
});

test("somebody has turned its hooks off: where its judge decides, it writes nothing without that", async () => {
    await using t = await begin(copilot, { env: { PRETEND_COPILOT: JSON.stringify({ quiet: true }) } });
    const boo = t.hatch({ permissions: "auto" });
    t.a.write(boo, "!write .git/config yes\n!say done");
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail], ["Write a file", ".git/config"]);
    t.a.answer(boo, q.id, "no");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.ok(!t.all().some((e) => (e.rules as { approved: { kind: string }[] } | undefined)?.approved.some((r) => r.kind === "write")));
});

test("“always” is for that command, until it goes to sleep", async () => {
    await using t = await begin(copilot);
    const boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!run npm test\n!run npm test\n!say done");
    const q = await until(() => t.a.live(boo).ask);
    assert.deepEqual([q.always, q.says], [true, "Always allow npm"]);
    t.a.answer(boo, q.id, "always");
    await until(() => t.lines(boo).some((l) => l.text === "done"));
    assert.deepEqual(t.all().filter((e) => e.always).map((e) => e.always), [{ kind: "commands", commandIdentifiers: ["npm"] }]);
});

// ---------- signing in, and going on ----------

test("nobody's signed in: what's written waits until somebody is, and none of it is lost", async () => {
    await using t = await begin(copilot, { env: { PRETEND_SIGNED: "out" } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.a.live(boo).needs === "sign-in");
    t.a.note(boo, "The oven is on.");
    await until(() => t.a.live(boo).waiting.length === 2);
    assert.ok(!t.a.live(boo).terminal && !t.all().some((e) => e.terminal));
    t.a.signIn(boo);
    await until(() => t.a.live(boo).needs === "terminal" && t.a.live(boo).terminal);
    await shown(t, boo);
    t.a.input(boo, "1234\r");
    await until(() => t.lines(boo).some((l) => l.text === "Hello."));
    await until(() => t.all().some((e) => /The oven is on/.test(String(e.got ?? ""))));
    assert.deepEqual([t.a.live(boo).needs, t.a.live(boo).terminal], [null, false]);
});

test("one that's too old says so", async () => {
    await using t = await begin(copilot, { env: { PRETEND_COPILOT: JSON.stringify({ old: true }) } });
    const boo = t.hatch();
    t.a.write(boo, "!say Hello.");
    await until(() => t.lines(boo).some((l) => l.from === "app" && /this one is too old\. Get a newer one\./.test(l.text)));
});

test("it goes on with what's true now, on another model and in another folder", async () => {
    const home = folder(), work = folder(), t = await begin(copilot, { env: { COPILOT_HOME: home } }), boo = t.hatch({ model: "auto" });
    t.a.write(boo, "!say one");
    await until(() => t.lines(boo).some((l) => l.text === "one"));
    await t.idle(boo);
    t.a.change(boo, { personality: "You love plums.", model: "gpt-6-luna", effort: "low", folder: work });
    await using u = await t.again();
    u.a.answer(boo, (await until(() => u.a.live(boo).ask)).id, "yes");
    u.a.write(boo, "!say two");
    await until(() => u.lines(boo).some((l) => l.text === "two"));
    const all = (u.entries() as unknown as Said[]).filter((e) => e.told), kept = fs.readdirSync(path.join(home, "session-state"));
    assert.deepEqual(all.map((e) => [/You love plums/.test(e.told as string), e.cwd === work, e.with.model, e.with.reasoningEffort]), [[false, false, "auto", undefined], [true, true, "gpt-6-luna", "low"]]);
    assert.deepEqual([kept.length, (all.at(-1)!.args as string[]).slice(-2)], [1, ["session.resume", kept[0]!]], "it's the same conversation");
    assert.ok(!fs.existsSync(path.join(home, "settings.json")), "and the user's own usual model is still theirs");
});

test("what was written to it while it works, one of its commands, and a helper's question, are still there when Agorable is replaced", async () => {
    const t = await begin(copilot), chat = t.chat("!busy 1200\n!text One."), other = t.chat("!text Hi."), boo = t.hatch({ permissions: "ask" });
    t.a.write(boo, "!helper echo plums\n!say somebody counts");
    await until(() => t.a.live(boo).ask && t.a.live(boo).behind.length);
    await t.idle(other);
    await until(() => t.a.live(chat).status === "working");
    t.a.write(chat, "!text Two.");
    await until(() => t.all().some((e) => e.comes === "!text Two."));
    t.a.write(other, "/compact");
    await until(() => t.all().some((e) => e.command));
    await using u = await t.next(() => pause(1500));
    await until(() => u.lines(chat).some((l) => l.text === "Two." && l.from === "it"));
    await u.idle(chat);
    assert.deepEqual([u.lines(chat).filter((l) => l.from === "it").map((l) => l.text), u.a.live(chat).waiting, u.entries().filter((e) => e.got === "!text Two.").length], [["One.", "Two."], [], 1]);
    await until(() => u.lines(other).some((l) => l.text === "Compacted the conversation."));
    await u.idle(other);
    const q = await until(() => u.a.live(boo).ask);
    assert.deepEqual([q.what, q.detail, u.a.live(boo).behind], ["Run a command", "echo plums", ["Count the plums"]]);
    u.a.answer(boo, q.id, "yes");
    await until(() => (u.entries() as unknown as Said[]).some((e) => e.by === "helper" && e.yes));
    await until(() => !u.a.live(boo).behind.length);
    assert.equal((u.entries() as unknown as Said[]).filter((e) => e.started).length, 3, "each was only started once");
});

test("an older process that holds the programs, but none that says how long its messages are: it ends with Agorable, and goes on where it was", async () => {
    const t = await begin(copilot, { keeper: { script: keeperWith(", sized: true });", " });") } }), boo = t.hatch(), asked = (all: unknown): unknown[] => (all as Said[]).filter((e) => e.started).map((e) => e.args.find((a: string) => a.startsWith("session.")));
    t.a.write(boo, "!say Here.");
    await until(() => t.lines(boo).some((l) => l.text === "Here."));
    await t.idle(boo);
    t.a.write(boo, "!busy 2000");
    await until(() => t.a.live(boo).status === "working");
    assert.deepEqual(t.a.cut(), ["Boo"], "it's known before that it will");
    await using u = await t.next();
    await u.idle(boo);
    u.a.write(boo, "!say Back.");
    await until(() => u.lines(boo).some((l) => l.text === "Back."));
    assert.deepEqual(asked(u.entries()), ["session.create", "session.resume"]);
});

void works(copilot, { goesOn: true, always: false, screen: false, looks: true, start: () => begin(copilot, { env: { COPILOT_HOME: folder() } }) });
