// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The terminal behind an assistant or a chat, with the program it runs on as it is, for those who want to know. And the one where the
// user signs in to a program.

import { FitAddon } from "@xterm/addon-fit";
import { WebLinksAddon } from "@xterm/addon-web-links";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { h } from "./dom.ts";
import { ask, bridge, chatAt, on, people } from "./state.ts";

/** As wide as those programs were tried. In less, what tells what one of them does, or asks, isn't all on one line of its screen, and
 *  nobody would hear that it needs something. */
const WIDE = 110;
const opens = (_: MouseEvent, url: string): void => { window.open(url, "_blank"); };

export class Shell {
    readonly el = h("div.shell");
    private id: string;
    private term = new Terminal({ fontFamily: 'ui-monospace, "SF Mono", "Cascadia Mono", "Cascadia Code", Consolas, Menlo, monospace', fontSize: 13, lineHeight: 1.15, scrollback: 5000, cursorBlink: true, theme: { background: "#1B1A20", foreground: "#DEDAE6", cursor: "#8BE28B", selectionBackground: "#5B4F7A" } });
    private fit = new FitAddon();
    private size: ResizeObserver;
    private off: () => void;
    private ends: (() => void) | null = null;
    private live = "";
    private least: { cols: number; rows: number };

    /** least: how big it is at least, whatever room there is for it. */
    constructor(id: string, least = { cols: WIDE, rows: 20 }) {
        this.id = id;
        this.least = least;
        this.term.loadAddon(this.fit);
        // (some say what's a link, and with the others it's what looks like an address)
        this.term.options.linkHandler = { activate: opens };
        this.term.loadAddon(new WebLinksAddon(opens));
        // What programs ask of a terminal was answered already, where it really runs (host/pty.ts). Twice would be typing.
        const deaf = (): boolean => true, p = this.term.parser;
        for (const x of [{ final: "c" }, { prefix: ">", final: "c" }, { prefix: "=", final: "c" }, { final: "n" }, { prefix: "?", final: "n" }, { intermediates: "$", final: "p" }, { prefix: "?", intermediates: "$", final: "p" }, { prefix: ">", final: "q" }, { prefix: "?", final: "u" }]) p.registerCsiHandler(x, deaf);
        p.registerDcsHandler({ intermediates: "$", final: "q" }, deaf);
        for (const n of [4, 10, 11, 12]) p.registerOscHandler(n, (d) => d.includes("?"));
        this.term.onData((d) => ask.input(this.id, d));
        this.term.attachCustomKeyEventHandler((e) => {
            // (Ctrl+C copies when something is selected, as in other terminals)
            if (e.type === "keydown" && e.ctrlKey && !e.shiftKey && !e.altKey && e.key === "c" && this.term.hasSelection()) { void navigator.clipboard.writeText(this.term.getSelection()); this.term.clearSelection(); return false; }
            return !(e.ctrlKey && e.key === "v");   // (that's a paste: the page does it)
        });
        this.size = new ResizeObserver(() => this.adjust());
        this.off = on("person", () => this.follow());
    }
    /** Once it's on the page: before that it has no size. */
    begin(): void { this.term.open(this.el); this.size.observe(this.el); this.adjust(); this.follow(); this.focus(); }
    focus(): void { this.term.focus(); }
    dispose(): void { this.off(); this.size.disconnect(); this.ends?.(); this.term.dispose(); this.el.remove(); }

    // (where there's no room for that many columns, its letters get smaller, and after that one goes sideways)
    private adjust(): void {
        const { cols, rows } = this.least;
        let size: { cols: number; rows: number } | undefined;
        if (this.el.clientWidth) for (let px = 13; px >= 10 && !(size && size.cols >= cols); px--) { this.term.options.fontSize = px; size = this.fit.proposeDimensions(); }
        if (!size?.cols) return;
        this.term.resize(Math.max(cols, size.cols), Math.max(rows, size.rows));
        ask.size(this.id, this.term.cols, this.term.rows);
    }
    // It ends and starts again with the assistant.
    private follow(): void {
        const p = people.get(this.id) ?? chatAt(this.id), now = !p || p.live.terminal ? "on" : "off";
        if (now === this.live) return;
        this.live = now;
        if (now !== "on") return;
        this.adjust();
        this.ends?.();
        this.ends = bridge.watch(this.id, (d, whole) => { if (whole) this.term.reset(); this.term.write(d); });
    }
}
