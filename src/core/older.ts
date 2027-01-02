// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an older version of Agorable has left in its folder, and what has to be done about that before anything in there is read.

import * as fs from "node:fs";
import * as path from "node:path";
import { comesTo, exactly } from "../shared/runs.ts";
import type { Runs } from "../shared/runs.ts";
import { lentOf } from "../shared/types.ts";
import type { Assistant, Settings } from "../shared/types.ts";
import { Configs } from "./configs.ts";
import { read, readJson, writeJson } from "./files.ts";
import type { Harness } from "./harness.ts";
import type { Home } from "./home.ts";
import { within } from "./running.ts";

type Chosen = Pick<Runs, "harness" | "model" | "effort">;

/** Until 0.13, programs were started with the user's own settings, or with those in a folder that the user had picked. Each has its own in
 *  Agorable now (see configs.ts), and nobody should notice: what was said goes on where it is, and all stay on the model that they had, also
 *  those who only had whatever was set up there. And those folders are where the user may have something that they want here too. */
export function ownFolders(home: Home, harnesses: Harness[]): void {
    const file = path.join(home.root, "agorable.json"), had = readJson<Partial<Settings> & { configs?: Record<string, string> }>(file);
    if (!had || had.looksIn) return;
    const { configs = {}, ...kept } = had, models = home.models(), own = new Configs(home.root), runner = (id: string): Harness | undefined => harnesses.find((h) => h.info.id === id);
    // (programs that came from Agorable had one already, and some of those have more in it from the start by now)
    for (const h of harnesses) if (fs.existsSync(own.at(h.info.id))) own.fills(h);
    const was = (id: string): string | null => configs[id] ?? (fs.existsSync(own.at(id)) ? own.at(id) : null);
    const stays = <T extends Chosen>(k: T): T => {
        const on = models[k.harness], is = comesTo(on, k);
        return !is.model || lentOf(k.model) ? k : { ...k, model: k.model === "default" ? exactly(on!.usual!.model, is.model) : k.model, effort: is.effort };
    };
    // (what its card or its folder says about that goes on counting)
    const says = ({ harness, folder, env }: Assistant): boolean => {
        const h = runner(harness), its = folder ? h?.settles?.({ cwd: folder, env: {} }).filter((f) => within(f, folder)) ?? [] : [];
        return Object.keys(env).some((k) => k === h?.info.config || /model|effort/i.test(k)) || its.some((f) => /model|effort/i.test(read(f) ?? ""));
    };
    /** Somebody who remembers in its program's own way has done that in the user's folder until now. It's its own memory, so it comes along. */
    const remembers = ({ id, harness, folder, ownMemory, env }: Assistant, at: string | null): void => {
        const h = runner(harness), key = h?.info.config;
        if (!ownMemory || !folder || !h?.knows || !key) return;
        const from = h.knows(folder, { ...(at ? { [key]: at } : {}), ...env }), to = h.knows(folder, { [key]: own.at(harness), ...env }).dir;
        if (from.dir === to || !fs.existsSync(from.dir)) return;
        try {
            if (!fs.existsSync(to)) fs.cpSync(from.dir, to, { recursive: true, preserveTimestamps: true });
            home.learns(id, `${h.info.program}: ${from.about}`);
        } catch (err) { console.error(err); }
    };
    const looksIn: Settings["looksIn"] = Object.fromEntries(Object.entries(configs).map(([id, dir]) => [id, [dir]])), cards = home.configs(), all = home.assistants().map((a) => ({ a, at: cards[a.id] ?? was(a.harness) }));
    for (const { a } of all) {
        // (until 0.3, each card had a folder of its own)
        const dir = cards[a.id];
        if (dir && !looksIn[a.harness]?.includes(dir)) looksIn[a.harness] = [...(looksIn[a.harness] ?? []), dir];
        const now = says(a) ? a : stays(a);
        if (now.model !== a.model || now.effort !== a.effort || dir) home.saveAssistant(now);
    }
    for (const c of home.chats()) {
        const { from } = c;
        home.saveChat({ ...stays(c), ...(c.talk && c.config === undefined ? { config: was(c.harness) } : {}), ...(from?.talk && from.config === undefined ? { from: { ...from, config: was(from.harness) } } : {}) });
    }
    const on = kept.chatsOn || harnesses.find((h) => kept.providers?.includes(h.info.id))?.info.id, chats = on ? stays({ harness: on, model: kept.chatsModel ?? "default", effort: kept.chatsEffort ?? null }) : null;
    for (const { a, at } of all) remembers(a, at);
    writeJson(file, { ...kept, ...(chats && chats.model !== "default" ? { chatsOn: chats.harness, chatsModel: chats.model, chatsEffort: chats.effort } : {}), looksIn });
    // (and what each of them is set up for in there isn't known yet)
    home.saveModels(Object.fromEntries(Object.entries(models).map(([id, m]) => [id, { ...m, usual: null }])));
}
