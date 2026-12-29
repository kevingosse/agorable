// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A conversation, kept in a file: one line of JSON for each message, only ever added at the end. Plain enough for an
// assistant to search in it. Its end is kept in memory, and the rest is read when somebody goes back that far.

import * as fs from "node:fs";
import * as path from "node:path";
import type { Line } from "../shared/types.ts";

const PIECE = 128 * 1024, KEPT = 400;

export class Log {
    readonly file: string;
    /** The end of it, oldest first. */
    lines: Line[] = [];
    /** Where the first of those begins in the file. */
    private start = 0;
    private end = 0;
    private sizes: number[] = [];

    constructor(file: string) {
        this.file = file;
        let size = 0;
        try { size = fs.statSync(file).size; } catch { /* nothing was said yet */ }
        this.start = this.end = size;
        if (!size) return;
        // (cut short by a crash: what comes next begins on a line of its own)
        if (this.bytes(size - 1, size).toString() !== "\n") { fs.appendFileSync(file, "\n"); this.start = this.end = size + 1; }
        this.earlier();
    }

    add(line: Line): Line {
        const text = `${JSON.stringify(line)}\n`, size = Buffer.byteLength(text);
        if (!this.end) fs.mkdirSync(path.dirname(this.file), { recursive: true });
        fs.appendFileSync(this.file, text);
        this.end += size;
        this.lines.push(line);
        this.sizes.push(size);
        while (this.lines.length > KEPT * 2) { this.lines.shift(); this.start += this.sizes.shift() ?? 0; }
        return line;
    }

    get whole(): boolean { return this.start === 0; }

    /** Reads what comes before, and says whether there was any. */
    earlier(): boolean {
        if (this.whole) return false;
        let from = this.start, piece = Buffer.alloc(0);
        // (at least one whole line, however long it is)
        do { const to = from; from = Math.max(0, from - PIECE); piece = Buffer.concat([this.bytes(from, to), piece]); } while (from > 0 && piece.indexOf(10) >= piece.length - 1);
        const first = from > 0 ? piece.indexOf(10) + 1 : 0, lines: Line[] = [], sizes: number[] = [];
        let loose = 0;
        for (let at = first; at < piece.length;) {
            const next = piece.indexOf(10, at) + 1 || piece.length;
            // (a damaged line is passed over, and its bytes go with the one after)
            loose += next - at;
            try { lines.push(JSON.parse(piece.toString("utf8", at, next)) as Line); sizes.push(loose); loose = 0; } catch { /* passed over */ }
            at = next;
        }
        this.lines.unshift(...lines);
        this.sizes.unshift(...sizes);
        this.start = from + first;
        return true;
    }

    /** The last one that has a number. */
    get last(): number {
        for (;;) {
            for (let i = this.lines.length - 1; i >= 0; i--) { const { n, cleared } = this.lines[i]!; if (n || cleared !== undefined) return n || cleared!; }
            if (!this.earlier()) return 0;
        }
    }

    /** The numbered ones from there on. */
    from(n: number): Line[] {
        while (!this.lines.some((l) => l.n && l.n <= n) && this.earlier()) { /* further back */ }
        return this.lines.filter((l) => l.n && l.n >= n);
    }

    private bytes(from: number, to: number): Buffer {
        const fd = fs.openSync(this.file, "r"), out = Buffer.alloc(to - from);
        try { let at = 0; while (at < out.length) { const n = fs.readSync(fd, out, at, out.length - at, from + at); if (!n) break; at += n; } return out.subarray(0, at); } finally { fs.closeSync(fd); }
    }
}
