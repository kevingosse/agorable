// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The only door between the window and the rest: these few functions, and nothing of Node.

import { contextBridge, ipcRenderer } from "electron";
import type { News } from "../shared/types.ts";

let watching: { id: string; fn: (data: string, whole: boolean) => void } | null = null;
ipcRenderer.on("terminal", (_, id: string, data: string, whole: boolean) => { if (watching?.id === id) watching.fn(data, whole); });

contextBridge.exposeInMainWorld("agorable", {
    platform: process.platform,
    async call(method: string, ...args: unknown[]) {
        const { value, error } = await ipcRenderer.invoke("call", method, ...args) as { value?: unknown; error?: string };
        if (error !== undefined) throw new Error(error);
        return value;
    },
    news(fn: (n: News) => void) { ipcRenderer.on("news", (_, n: News) => fn(n)); },
    watch(id: string | null, fn?: (data: string, whole: boolean) => void) { watching = id && fn ? { id, fn } : null; void ipcRenderer.invoke("watch", id); },
    pickFolder: () => ipcRenderer.invoke("pick-folder"),
    openFolder(which: string, id?: string) { void ipcRenderer.invoke("open-folder", which, id); },
    frame(dark: boolean) { void ipcRenderer.invoke("frame", dark); },
});
