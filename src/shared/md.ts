// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The Markdown that models write in, made into HTML: what they really use of it, and forgiving, because a piece of it may still
// be on its way. Everything is escaped, so a message can't bring markup of its own. Only web addresses and files of this
// computer become links, and only pictures that are here are shown: asking for one from somewhere else would tell that place
// what's being read, or worse, whatever was put in its address.

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

// Where a file is, written in full. (Not one of another computer: only looking for it would tell that computer who's here.)
const PATH = String.raw`(?:[A-Za-z]:[\\/]|/(?:Users|home|tmp|var|opt|etc|mnt|media|srv|Volumes|private)/)`;
export const isPath = (s: string): boolean => new RegExp(`^${PATH}[^\n<>"|?*]*$`).test(s);
const LOOSE = new RegExp(`(^|[\\s(])(${PATH}[^\\s<>"|?*]*[^\\s<>"|?*.,;:!)])`, "g");
const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
/** (with a line number, as in x.ts:12, that's still the file) */
const file = (s: string, shown: string, cls = "path"): string => `<a class="${cls}" role="button" tabindex="0" data-path="${esc(s.replace(/:\d+(?:[:-]\d+)?$/, ""))}" title="Open it">${shown}</a>`;
const site = (url: string, shown: string): string => `<a href="${esc(url)}" target="_blank">${shown}</a>`;
/** "file:///C:/x%20y.png" and "<C:\x y.png>" are ways to write a path too. */
const target = (s: string): string => {
    const at = s.trim().replace(/^<(.*)>$/, "$1").replace(/\s+"[^"]*"$/, ""), local = /^file:\/\/\/?(.+)$/i.exec(at)?.[1];
    if (!local) return at;
    try { const p = decodeURIComponent(local); return /^[A-Za-z]:/.test(p) ? p : `/${p.replace(/^\/+/, "")}`; } catch { return at; }
};
const TO = String.raw`\((<[^>\n]*>|[^()\n]*(?:\([^()\n]*\)[^()\n]*)*)\)`;

/** What's inside of a line. */
export function line(text: string): string {
    // (what's done is put aside, so that nothing that comes later finds something to change in it)
    const done: string[] = [], keep = (html: string): string => `\uE000${done.push(html) - 1}\uE001`;
    const s = text.replace(/[\uE000\uE001]/g, "")
        .replace(/(`+)(?!`)(.*?[^`])\1(?!`)/g, (_, __, c: string) => { const code = / .* /.test(c) && /^ .*[^ ].* $/.test(c) ? c.slice(1, -1) : c; return keep(`<code>${isPath(code) ? file(code, esc(code)) : esc(code)}</code>`); })
        .replace(new RegExp(`!\\[([^\\]\n]*)\\]${TO}`, "g"), (_, alt: string, to: string) => {
            const at = target(to);
            if (isPath(at) && PICTURE.test(at)) return keep(file(at, `<img src="/picture?path=${encodeURIComponent(at)}" alt="${esc(alt)}" draggable="false">`, "path picture"));
            return isPath(at) ? keep(file(at, esc(alt || at))) : /^https?:\/\//i.test(at) ? keep(site(at, esc(alt || at))) : alt;
        })
        .replace(new RegExp(`\\[([^\\]\n]+)\\]${TO}`, "g"), (whole, name: string, to: string) => {
            const at = target(to), shown = line(name);
            if (/^https?:\/\/\S+$/i.test(at)) return keep(site(at, shown));
            if (isPath(at)) return keep(file(at, shown));
            // (a file next to others, that only the one who wrote it could find)
            return /^[\w./#-]+$/.test(at) ? keep(`<span title="${esc(at)}">${shown}</span>`) : whole;
        })
        .replace(/<(https?:\/\/[^\s<>]+)>/g, (_, url: string) => keep(site(url, esc(url))))
        .replace(/(^|[\s(])(https?:\/\/[^\s<]*[^\s<.,;:!?)*_])/g, (_, before: string, url: string) => before + keep(site(url, esc(url))))
        .replace(LOOSE, (_, before: string, at: string) => before + keep(file(at, esc(at))))
        .replace(/\\([\\`*_{}[\]()#+.!|>~-])/g, (_, c: string) => keep(esc(c)));
    return esc(s)
        .replace(/\*\*\*(?=\S)(.+?)(?<=\S)\*\*\*/g, "<b><i>$1</i></b>")
        .replace(/\*\*(?=\S)(.+?)(?<=\S)\*\*/g, "<b>$1</b>")
        .replace(/(^|[^\p{L}\p{N}_])__(?=\S)(.+?)(?<=\S)__(?![\p{L}\p{N}_])/gu, "$1<b>$2</b>")
        .replace(/(^|[^\p{L}\p{N}*])\*(?=[^\s*])([^*]*[^\s*])\*(?![\p{L}\p{N}*])/gu, "$1<i>$2</i>")
        .replace(/(^|[^\p{L}\p{N}_])_(?=[^\s_])([^_]*[^\s_])_(?![\p{L}\p{N}_])/gu, "$1<i>$2</i>")
        .replace(/~~(?=\S)(.+?)(?<=\S)~~/g, "<s>$1</s>")
        .replace(/\uE000(\d+)\uE001/g, (_, i: string) => done[Number(i)]!);
}

const FENCE = /^( *)(`{3,}|~{3,}) *([^\s`]*)[^`]*$/, TITLE = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/, RULE = /^ {0,3}([-*_])(?: *\1){2,} *$/, QUOTE = /^ {0,3}> ?/;
const ITEM = /^( *)([-*+•]|\d{1,9}[.)])(?: +(.*))?$/, DIVIDER = /^ *\|?(?: *:?-+:? *\|)+(?: *:?-+:?)? *\|? *$/;
const indent = (l: string): number => l.search(/\S/);
const begins = (l: string): boolean => FENCE.test(l) || TITLE.test(l) || RULE.test(l) || QUOTE.test(l) || ITEM.test(l);

/** The cells of a row. A | in some code, or after a backslash, is only a |. */
function cells(row: string): string[] {
    const all: string[] = [""], s = row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    for (let i = 0, code = false; i < s.length; i++) {
        if (s[i] === "\\" && s[i + 1] === "|") { all[all.length - 1] += "|"; i++; } else if (s[i] === "|" && !code) all.push("");
        else { if (s[i] === "`") code = !code; all[all.length - 1] += s[i]!; }
    }
    return all.map((c) => c.trim());
}

function blocks(all: string[]): string[] {
    const out: string[] = [];
    for (let i = 0; i < all.length;) {
        const l = all[i]!;
        let m: RegExpExecArray | null;
        if (!l.trim()) i++;
        else if ((m = FENCE.exec(l))) {
            const [, pad = "", mark = "", lang = ""] = m, end = new RegExp(`^ *\\${mark.charAt(0)}{${mark.length},} *$`), over = all.findIndex((x, j) => j > i && end.test(x)), body = all.slice(i + 1, over < 0 ? undefined : over).map((x) => (x.slice(0, pad.length).trim() ? x.trimStart() : x.slice(pad.length)));
            out.push(`<pre${lang ? ` data-lang="${esc(lang)}"` : ""}><button class="copy" type="button">Copy</button><code>${esc(body.join("\n"))}</code></pre>`);
            i = over < 0 ? all.length : over + 1;
        } else if ((m = TITLE.exec(l))) { out.push(`<p class="title t${Math.min(4, m[1]!.length)}"><b>${line(m[2]!)}</b></p>`); i++; }
        else if (RULE.test(l)) { out.push("<hr>"); i++; }
        else if (QUOTE.test(l)) {
            const inside: string[] = [];
            for (; i < all.length && all[i]!.trim() && (QUOTE.test(all[i]!) || !begins(all[i]!)); i++) inside.push(all[i]!.replace(QUOTE, ""));
            out.push(`<blockquote>${blocks(inside).join("")}</blockquote>`);
        } else if ((m = ITEM.exec(l)) && m[3] !== undefined) i = list(all, i, out);
        else if (l.includes("|") && DIVIDER.test(all[i + 1] ?? "") && cells(l).length === cells(all[i + 1]!).length) {
            const head = cells(l), side = cells(all[i + 1]!).map((c) => (/^:-+:$/.test(c) ? "center" : /-:$/.test(c) ? "right" : "")), row = (r: string[], tag: string): string => `<tr>${head.map((_, c) => `<${tag}${side[c] ? ` class="${side[c]}"` : ""}>${line(r[c] ?? "")}</${tag}>`).join("")}</tr>`, rows: string[] = [];
            for (i += 2; i < all.length && all[i]!.includes("|") && all[i]!.trim(); i++) rows.push(row(cells(all[i]!), "td"));
            out.push(`<div class="table"><table><thead>${row(head, "th")}</thead><tbody>${rows.join("")}</tbody></table></div>`);
        } else {
            const para = [l];
            for (i++; i < all.length && all[i]!.trim() && !begins(all[i]!) && !(all[i]!.includes("|") && DIVIDER.test(all[i + 1] ?? "")); i++) para.push(all[i]!);
            out.push(`<p>${para.map((x) => line(x.trim())).join("<br>")}</p>`);
        }
    }
    return out;
}

/** A list, and those that are in it. Models put two, three or four spaces before what's inside of an item: all of those will do. */
function list(all: string[], from: number, out: string[]): number {
    const first = ITEM.exec(all[from]!)!, at = first[1]!.length, number = /\d/.test(first[2]!), items: string[] = [];
    let i = from;
    while (i < all.length) {
        const m = ITEM.exec(all[i]!);
        if (!m || m[3] === undefined || m[1]!.length > at + 1 || m[1]!.length < at - 1 || /\d/.test(m[2]!) !== number || RULE.test(all[i]!)) break;
        const inside: string[] = [];
        for (i++; i < all.length; i++) {
            const l = all[i]!;
            if (!l.trim()) {
                // (an empty line only goes with it when something of it comes after)
                let next = i;
                while (next < all.length && !all[next]!.trim()) next++;
                if (next < all.length && indent(all[next]!) > at + 1) { inside.push(""); continue; }
                break;
            }
            if (indent(l) > at + 1 || (!begins(l) && inside.at(-1) !== "" && all[i - 1]!.trim())) inside.push(l); else break;
        }
        const pad = Math.min(...inside.filter((l) => l.trim() && indent(l) > at + 1).map(indent)), task = /^\[([ xX])\] +(.*)$/.exec(m[3]);
        const html = blocks([task ? `${task[1] === " " ? "☐" : "☑"} ${task[2]!}` : m[3], ...inside.map((l) => (indent(l) >= pad ? l.slice(pad) : l.trimStart()))]);
        items.push(`<li>${html.join("").replace(/^<p>([\s\S]*?)<\/p>/, "$1")}</li>`);
        // (and between two items)
        let next = i;
        while (next < all.length && !all[next]!.trim()) next++;
        const more = next < all.length ? ITEM.exec(all[next]!) : null;
        if (more && more[3] !== undefined && Math.abs(more[1]!.length - at) <= 1 && /\d/.test(more[2]!) === number) i = next;
    }
    const start = number ? parseInt(first[2]!, 10) : 1;
    out.push(`<${number ? "ol" : "ul"}${start !== 1 ? ` start="${start}"` : ""}>${items.join("")}</${number ? "ol" : "ul"}>`);
    return i;
}

export const md = (text: string): string => blocks(text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").split("\n")).join("");
/** What somebody is doing, where a command in it can't be drawn as one. Its stars are its own. */
export const uncoded = (line: string): string => line.replaceAll("`", "");
/** The same after a name and a colon. A file or a command in it stays as it's written. */
export const afterwards = (line: string): string => { const s = uncoded(line); return s.charAt(0).toLowerCase() + s.slice(1); };
/** Its words only, on one line. */
export const plain = (text: string): string => text.replace(/```[^\n]*\n?/g, "").replace(/^\s*#{1,6}\s+/gm, "").replace(/!?\[([^\]\n]*)\]\([^()\s]*\)/g, "$1").replace(/[`*]/g, "").replace(/\s+/g, " ").trim();
