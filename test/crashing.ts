// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Agorable in a process of its own, for the tests: so it can be ended in the middle of anything, as when it crashes.

import { fork } from "node:child_process";
import { agora, folder } from "./help.ts";

type Its = Awaited<ReturnType<typeof agora>>;
/** Does something in there: what's given has to stand for itself. */
export async function crashing(o: { home?: string; env?: Record<string, string>; stays?: number; on?: [] } = {}) {
    const home = o.home ?? folder(), child = fork(import.meta.filename, [JSON.stringify({ ...o, home })], { stdio: ["ignore", "inherit", "inherit", "ipc"] }), waits = new Map<number, { done(x: never): void; fail(err: Error): void }>();
    let n = 0, ready = (): void => {};
    const is = new Promise<void>((r) => { ready = r; });
    child.on("message", ({ n, r, wrong }: { n: number; r?: never; wrong?: string }) => { if (!n) return ready(); if (wrong) waits.get(n)?.fail(new Error(wrong)); else waits.get(n)?.done(r!); });
    await is;
    return {
        home,
        does: <T, A>(fn: (t: Its, arg: A) => T, arg?: A): Promise<Awaited<T>> => new Promise((done, fail) => { waits.set(++n, { done: done as (x: never) => void, fail }); child.send({ n, fn: String(fn), arg }); }),
        /** Without a word to anybody. */
        crash: () => new Promise<void>((done) => { child.on("exit", () => done()); child.kill("SIGKILL"); }),
    };
}

if (process.send && process.argv[1] === import.meta.filename) {
    const t = await agora(JSON.parse(process.argv[2]!) as object);
    process.on("message", ({ n, fn, arg }: { n: number; fn: string; arg: unknown }) => {
        void (async () => (new Function("t", "arg", `return (${fn})(t, arg)`) as (t: Its, arg: unknown) => unknown)(t, arg))().then((r) => process.send!({ n, r }), (err: Error) => process.send!({ n, wrong: err.stack ?? err.message }));
    });
    process.on("disconnect", () => process.exit());
    process.send({ n: 0 });
}
