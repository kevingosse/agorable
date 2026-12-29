// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The only door between the window and the rest: these few functions, and nothing of Node.

import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { News } from "../shared/types.ts";

let watching: { id: string; fn: (data: string, whole: boolean) => void } | null = null;
ipcRenderer.on("terminal", (_, id: string, data: string, whole: boolean) => { if (watching?.id === id) watching.fn(data, whole); });

contextBridge.exposeInMainWorld("agorable", {
    platform: process.platform,
    region: process.argv.find((a) => a.startsWith("--region="))?.slice(9) ?? "",
    async call(method: string, ...args: unknown[]) {
        const { value, error } = await ipcRenderer.invoke("call", method, ...args) as { value?: unknown; error?: string };
        if (error !== undefined) throw new Error(error);
        return value;
    },
    news(fn: (n: News) => void) { ipcRenderer.on("news", (_, n: News) => fn(n)); },
    watch(id: string | null, fn?: (data: string, whole: boolean) => void) { watching = id && fn ? { id, fn } : null; void ipcRenderer.invoke("watch", id); },
    pickFolder: () => ipcRenderer.invoke("pick-folder"),
    pickFiles: () => ipcRenderer.invoke("pick-files"),
    pathOf: (file: File) => webUtils.getPathForFile(file),
    openPath(path: string) { void ipcRenderer.invoke("open-path", path); },
    go(fn: (where: string | null, draft?: { text: string; files: string[] }) => void) { ipcRenderer.on("go", (_, where: string | null, draft?: { text: string; files: string[] }) => fn(where, draft)); },
    problem(fn: (text: string) => void) { ipcRenderer.on("problem", (_, text: string) => fn(text)); },
    openFolder(which: string, id?: string) { void ipcRenderer.invoke("open-folder", which, id); },
    /** An extension's pages don't answer any more: what runs them is ended. */
    endFrames: (id: string) => ipcRenderer.invoke("end-frames", id),
    within: (on?: boolean) => ipcRenderer.invoke("within", on),
    others: () => ipcRenderer.invoke("others"),
    another: (title: string, owl: string) => ipcRenderer.invoke("another", title, owl),
    openOther: (home: string) => ipcRenderer.invoke("open-other", home),
    starts: (on?: boolean) => ipcRenderer.invoke("starts", on),
    frame(dark: boolean) { void ipcRenderer.invoke("frame", dark); },
});
