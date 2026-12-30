// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The only door between the window and the rest: these few functions, and nothing of Node.

import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { News } from "../shared/types.ts";

let watching: { id: string; fn: (data: string, whole: boolean) => void } | null = null;
ipcRenderer.on("terminal", (_, id: string, data: string, whole: boolean) => { if (watching?.id === id) watching.fn(data, whole); });

// An answer comes the same way as the news, and not as Electron's own answers do, which can overtake it: whatever was asked for
// is known here by the time that it's said to be done.
type Said = { value?: unknown; error?: string };
type Begun = { text: string; files: string[]; by: string | null };
const asked = new Map<number, (r: Said) => void>();
let last = 0;
ipcRenderer.on("answer", (_, n: number, r: Said) => { asked.get(n)?.(r); asked.delete(n); });

contextBridge.exposeInMainWorld("agorable", {
    platform: process.platform,
    region: process.argv.find((a) => a.startsWith("--region="))?.slice(9) ?? "",
    async call(method: string, ...args: unknown[]) {
        const { value, error } = await new Promise<Said>((done) => { const n = ++last; ipcRenderer.send("call", n, method, args); asked.set(n, done); });
        if (error !== undefined) throw new Error(error);
        return value;
    },
    news(fn: (n: News) => void) { ipcRenderer.on("news", (_, n: News) => fn(n)); },
    watch(id: string | null, fn?: (data: string, whole: boolean) => void) { watching = id && fn ? { id, fn } : null; void ipcRenderer.invoke("watch", id); },
    pickFolder: () => ipcRenderer.invoke("pick-folder"),
    pickFiles: () => ipcRenderer.invoke("pick-files"),
    pathOf: (file: File) => webUtils.getPathForFile(file),
    openPath(path: string) { void ipcRenderer.invoke("open-path", path); },
    go(fn: (where: string | null, draft?: Begun) => void) { ipcRenderer.on("go", (_, where: string | null, draft?: Begun) => fn(where, draft)); },
    problem(fn: (text: string) => void) { ipcRenderer.on("problem", (_, text: string) => fn(text)); },
    openFolder(which: string, id?: string) { void ipcRenderer.invoke("open-folder", which, id); },
    /** An extension's pages don't answer any more: what runs them is ended. And another window may have found that out. */
    endPages(id: string) { void ipcRenderer.invoke("end-pages", id); },
    onEnded(fn: (id: string) => void) { ipcRenderer.on("ended", (_, id: string) => fn(id)); },
    mayBegin: (id: string) => ipcRenderer.invoke("may-begin", id),
    within: (on?: boolean) => ipcRenderer.invoke("within", on),
    others: () => ipcRenderer.invoke("others"),
    another: (title: string, owl: string) => ipcRenderer.invoke("another", title, owl),
    openOther: (home: string) => ipcRenderer.invoke("open-other", home),
    starts: (on?: boolean) => ipcRenderer.invoke("starts", on),
    /** Between the window and the desktop: see app/desktop.ts. */
    desk(what: string, data?: unknown) { ipcRenderer.send("desk", what, data); },
    onDesk(fn: (what: string, data: unknown) => void) { ipcRenderer.on("desk", (_, what: string, data: unknown) => fn(what, data)); },
    keys: (suspend?: boolean) => ipcRenderer.invoke("keys", suspend),
    frame(dark: boolean) { void ipcRenderer.invoke("frame", dark); },
    /** Another window: the one that a page has for itself, or Agorable's own, on a conversation and with something in its box. */
    front(which: { page?: string; where?: string; text?: string; by?: string | null }) { void ipcRenderer.invoke("front", which); },
});
