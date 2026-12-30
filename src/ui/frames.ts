// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A page of an extension, in a frame of its own. It runs in another process, with an address of its own, and all it can do
// is send messages: resources/extension/agorable.js is the other end. What's about the window is answered here. Everything
// else goes on to core/extensions.ts, that knows what the user has agreed to.

import { dark, h } from "./dom.ts";
import { bridge, extensions, on, says } from "./state.ts";
import type { ExtensionInfo, Row, Spot } from "../shared/types.ts";

export type Place = Spot | "popover" | "answer";
/** file: another one than the one its manifest has for that place. data: what it draws. who: whose card it's on. */
interface Of { file?: string; data?: unknown; who?: string }
/** What a page brings for the box: words, and files. Those are somewhere already, or that's what is in them (data: in base 64). */
export interface Brings { text?: unknown; files?: unknown }

/** What the pages can ask of the window around them. home.ts says how. */
export const around = {
    where: (): string | null => null,
    go(_where: string): void {},
    /** by: the extension whose page does that, when it isn't the user. */
    draft(_to: string, _text: string, _by: string | null = null): void {},
    popover(_from: Frame, _file: string, _width: number): void {},
    /** One of the window's own keys, with Ctrl or ⌘, that was pressed in there. */
    key(_key: string): void {},
};

/** The row of each one that was clicked last: its page may only begin with that. */
export const picked = new Map<string, string>();

const all = new Set<Frame>(), EVERY = 4000, LOADS = 20_000;
/** Another conversation is shown. */
export function moved(): void { for (const f of all) f.event("where", around.where()); }

export class Frame {
    readonly el: HTMLElement;
    readonly id: string;
    readonly place: Place;
    readonly version: number;
    /** It's there, and knows where it is. */
    readonly ready: Promise<void>;
    /** As large as what's in it, for those that are. */
    onfit: ((width: number, height: number) => void) | null = null;
    /** It doesn't answer any more. */
    onstuck: (() => void) | null = null;
    onclose: (() => void) | null = null;
    /** It was opened from a box, and this is for there. */
    onattach: ((what: Brings) => Promise<void>) | null = null;
    private frame: HTMLIFrameElement;
    private data: unknown;
    private who: string | null;
    private isReady = (): void => {};
    private hello = false;
    private loaded = false;
    private owed = 0;
    private begun = Date.now();
    private timer: ReturnType<typeof setInterval>;

    constructor(id: string, place: Place, { file, data = null, who }: Of = {}) {
        const x = this.of(id)!;
        this.data = data;
        this.who = who ?? null;
        this.id = id;
        this.place = place;
        this.version = x.version;
        this.ready = new Promise((r) => { this.isReady = r; });
        const src = `extension://${id}/${(file ?? x[place as "page"] ?? "").split(/[\\/]/).map(encodeURIComponent).join("/")}?v=${x.version}`;
        const f = this.frame = h("iframe", { title: x.name, sandbox: "allow-scripts allow-same-origin allow-forms" }) as HTMLIFrameElement;
        void bridge.mayBegin(id).then(() => { f.onload = () => { this.loaded = true; }; f.src = src; });
        this.el = h(`div.x-frame.x-${place}`, { data: { ext: id } }, this.frame);
        all.add(this);
        this.timer = setInterval(() => this.check(), EVERY);
    }
    private of(id = this.id): ExtensionInfo | null { return extensions.find((x) => x.id === id) ?? null; }
    get window(): Window | null { return this.frame.contentWindow; }
    dispose(): void { all.delete(this); clearInterval(this.timer); this.el.remove(); }

    private post(what: Record<string, unknown>): void { if (this.hello) this.window?.postMessage({ agorable: 1, ...what }, `extension://${this.id}`); }
    event(event: string, data: unknown): void { this.post({ event, data }); }

    // One that's in an endless loop can't say so: it's asked from time to time whether it's still there.
    private check(): void {
        if (document.hidden) { this.owed = 0; this.begun = Date.now(); return; }
        if (!this.hello) { if (!this.loaded && this.el.isConnected && Date.now() - this.begun > LOADS) this.stuck(); return; }
        if (this.owed >= 2) return this.stuck();
        this.owed++;
        this.post({ ping: 1 });
    }
    private stuck(): void {
        bridge.endPages(this.id);
        void bridge.call("extensionDoes", this.id, "log", { text: `Its ${this.place} didn't answer any more, and was ended.` }).catch(() => {});
        Frame.gone(this.id);
    }
    /** All that an extension shows goes at once, in every window: one process runs it. */
    static gone(id: string): void { for (const f of [...all]) if (f.id === id) { clearInterval(f.timer); f.onstuck?.(); } }

    async heard(m: Record<string, unknown>): Promise<void> {
        if (m.pong) { this.owed = 0; return; }
        if (typeof m.do !== "string") return;
        const args = (m.args ?? {}) as Record<string, unknown>;
        try { const answer = await this.does(m.do, args); if (m.id !== undefined) this.post({ id: m.id, answer: answer ?? null }); } catch (err) { if (m.id !== undefined) this.post({ id: m.id, error: err instanceof Error ? err.message : String(err) }); }
    }
    private async does(what: string, args: Record<string, unknown>): Promise<unknown> {
        switch (what) {
            case "hello": this.hello = true; setTimeout(this.isReady); return { id: this.id, name: this.of()?.name ?? this.id, place: this.place, look: dark() ? "dark" : "light", where: around.where(), who: this.who, row: picked.get(this.id) ?? null, data: this.data };
            case "fit": this.onfit?.(Number(args.width) || 0, Number(args.height) || 0); return null;
            case "close": this.onclose?.(); return null;
            case "ask": return bridge.call("extensionAsk", this.id, String(args.what), args.data);
            case "copy": await this.clicked(); await navigator.clipboard.writeText(String(args.text)); return null;
            case "open": await this.clicked(); if (!/^https?:\/\//i.test(String(args.url))) throw new Error("Only an address that begins with http:// or https:// can be opened."); window.open(String(args.url), "_blank"); return null;
            case "go": await this.clicked(); around.go(String(args.where)); return null;
            case "draft": await this.clicked(); around.draft(String(args.to), String(args.text ?? ""), this.of()?.name ?? this.id); return null;
            case "key": await this.clicked(); around.key(String(args.key)); return null;
            case "attach": if (!this.onattach) throw new Error("That's for the page that was opened from the box."); await this.onattach(args); return null;
            case "popover": await this.clicked(); around.popover(this, String(args.file), Number(args.width) || 0); return null;
            default: return bridge.call("extensionDoes", this.id, what, args);
        }
    }
    /** What changes what's in front of the user is only for when they've just asked for it. */
    private async clicked(): Promise<void> {
        if (!this.of()?.on) throw new Error(`"${this.id}" isn't on.`);
        // (a click anywhere in the window counts as one, also on its own tab: so it has to be in this frame that the keyboard
        // is. And the click itself may get here a little later than what it led to)
        for (let left = 10; left; left--) { if (navigator.userActivation.isActive && document.activeElement === this.frame) return; await new Promise((r) => setTimeout(r, 20)); }
        throw new Error("That's only for right after the user has clicked something there.");
    }
}

window.addEventListener("message", (e) => {
    const m = e.data as Record<string, unknown> | null;
    if (!m || m.agorable !== 1) return;
    for (const f of all) if (f.window === e.source && e.origin === `extension://${f.id}`) void f.heard(m);
});
says.add((id, what, data) => { for (const f of all) if (f.id === id) f.event(what, data); });
on("look", (look) => { for (const f of all) f.event("look", look); });
bridge.onEnded(Frame.gone);
