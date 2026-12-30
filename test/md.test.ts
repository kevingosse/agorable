// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What models write, as it's shown.

import assert from "node:assert/strict";
import { test } from "node:test";
import { line, md, plain } from "../src/shared/md.ts";

const is = (from: string, to: string): void => assert.equal(md(from), to);

test("paragraphs, titles, and what's in a line", () => {
    is("One\ntwo\n\nThree", "<p>One<br>two</p><p>Three</p>");
    is("# Big #\ntext\n### Small\n---\nend", '<p class="title t1"><b>Big</b></p><p>text</p><p class="title t3"><b>Small</b></p><hr><p>end</p>');
    is("**bold**, *it*, _it_, ***both***, ~~no~~, `a*b*`", "<p><b>bold</b>, <i>it</i>, <i>it</i>, <b><i>both</i></b>, <s>no</s>, <code>a*b*</code></p>");
    is("snake_case_name, 2 * 3 * 4, __init__.py, \\*not\\*", "<p>snake_case_name, 2 * 3 * 4, <b>init</b>.py, *not*</p>");
    is("**a [b](https://x.org/_c_)**", '<p><b>a <a href="https://x.org/_c_" target="_blank">b</a></b></p>');
    is("> quoted\n> - one\n\nafter", "<blockquote><p>quoted</p><ul><li>one</li></ul></blockquote><p>after</p>");
});

test("lists, with whatever is in them", () => {
    is("- a\n- b\n  goes on\n- c", "<ul><li>a</li><li>b<br>goes on</li><li>c</li></ul>");
    is("1. a\n   - x\n   - y\n2. b", "<ol><li>a<ul><li>x</li><li>y</li></ul></li><li>b</li></ol>");
    is("- a\n    - deep\n        - deeper\n- b", "<ul><li>a<ul><li>deep<ul><li>deeper</li></ul></li></ul></li><li>b</li></ul>");
    is("3. c\n\n4. d", '<ol start="3"><li>c</li><li>d</li></ol>');
    is("1. a\n\n   ```js\n   x();\n   ```\n2. b", '<ol><li>a<pre data-lang="js"><button class="copy" type="button">Copy</button><code>x();</code></pre></li><li>b</li></ol>');
    is("- [ ] to do\n- [x] done", "<ul><li>☐ to do</li><li>☑ done</li></ul>");
    is("Words:\n- a\n\nafter", "<p>Words:</p><ul><li>a</li></ul><p>after</p>");
    is("- a\n1. b", "<ul><li>a</li></ul><ol><li>b</li></ol>");
});

test("tables", () => {
    is("| Sea | Salt |\n|:--|--:|\n| Red | 41 `a|b` |\n| Dead |\n\nend", '<div class="table"><table><thead><tr><th>Sea</th><th class="right">Salt</th></tr></thead><tbody><tr><td>Red</td><td class="right">41 <code>a|b</code></td></tr><tr><td>Dead</td><td></td></tr></tbody></table></div><p>end</p>');
    is("a | b\n--- | ---\n1 | 2", '<div class="table"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td>2</td></tr></tbody></table></div>');
    is("this | that", "<p>this | that</p>");
});

test("code, also while it's still on its way", () => {
    is("```ts\nconst a = `<b>`;\n\n- x\n```\nend", '<pre data-lang="ts"><button class="copy" type="button">Copy</button><code>const a = `&lt;b&gt;`;\n\n- x</code></pre><p>end</p>');
    is("```\nhalf", '<pre><button class="copy" type="button">Copy</button><code>half</code></pre>');
    is("````\n```\nin\n```\n````", '<pre><button class="copy" type="button">Copy</button><code>```\nin\n```</code></pre>');
});

test("files of this computer can be opened, and pictures are only shown from there", () => {
    const at = (p: string, shown = p, cls = "path"): string => `<a class="${cls}" role="button" tabindex="0" data-path="${p}" title="Open it">${shown}</a>`;
    assert.equal(line("It's in C:\\work\\.config\\_x_\\a.txt, and `/home/me/b c.md`."), `It&#39;s in ${at(String.raw`C:\work\.config\_x_\a.txt`)}, and <code>${at("/home/me/b c.md")}</code>.`);
    assert.equal(line("[here](file:///C:/a%20b.txt) and [x.ts](src/x.ts)"), `${at("C:/a b.txt", "here")} and <span title="src/x.ts">x.ts</span>`);
    assert.equal(line(String.raw`![A goat](C:\pics\goat (2).png)`), at(String.raw`C:\pics\goat (2).png`, `<img src="/picture?path=${encodeURIComponent(String.raw`C:\pics\goat (2).png`)}" alt="A goat" draggable="false">`, "path picture"));
    assert.equal(line("![x](https://evil.example/?all=secrets)"), '<a href="https://evil.example/?all=secrets" target="_blank">x</a>');
    assert.equal(line(String.raw`\\elsewhere\share\x.png ![x](\\elsewhere\x.png)`).includes("data-path"), false);
});

test("nothing in a message is markup", () => {
    is('<img src=x onerror="a()"> <b>', "<p>&lt;img src=x onerror=&quot;a()&quot;&gt; &lt;b&gt;</p>");
    is("[a](javascript:alert(1)) [b](data:text/html,x)", "<p>[a](javascript:alert(1)) [b](data:text/html,x)</p>");
    is('[a"b](https://x.org/"onclick="y) ```x"y', '<p><a href="https://x.org/&quot;onclick=&quot;y" target="_blank">a&quot;b</a> ```x&quot;y</p>');
    is('```"><script>\nx\n```', '<pre data-lang="&quot;&gt;&lt;script&gt;"><button class="copy" type="button">Copy</button><code>x</code></pre>');
    is("\uE0000\uE001 **\uE0005\uE001**", "<p>0 <b>5</b></p>");
    assert.equal(plain("## Title\n**It** is [here](https://x.org) `now`\n```js\na\n```"), "Title It is here now a");
});

test("marks are read as they're meant, and one that isn't closed is only a mark", () => {
    assert.equal(line("**a** and **b, __c__ d__e__ ~~f~~ ***g*** 2 ** 3"), "<b>a</b> and **b, <b>c</b> d__e__ <s>f</s> <b><i>g</i></b> 2 ** 3");
    assert.equal(line("[ and [1] and [a [b](https://x.org)"), '[ and [1] and [a <a href="https://x.org" target="_blank">b</a>');
    assert.equal(line("`` a`b `` and ` a ` and `x"), "<code>a`b</code> and <code>a</code> and `x");
    is("# Title ##", '<p class="title t1"><b>Title</b></p>');
    is("## C#", '<p class="title t2"><b>C#</b></p>');
    is("## # ", '<p class="title t2"><b></b></p>');
});

test("no message can stop the window, whatever it's made of", () => {
    const n = 100_000, rep = (s: string): string => s.repeat(Math.ceil(n / s.length)), rows = Math.sqrt(n) | 0;
    const odd: Record<string, string> = {
        quotes: rep("> "), brackets: rep("["), pictures: rep("!["), links: rep("[a]("), "links in <": rep("[a](<"), "a link and spaces": `[a](x${rep(" ")}y)`, "code of all lengths": Array.from({ length: rows }, (_, i) => "`".repeat(i + 1)).join(" "), "a long code": `\` a ${rep("b")}\``,
        bold: rep("**a "), "bold and italic": rep("***a "), underlined: rep("__a "), struck: rep("~~a "), italic: rep(" *a"), "a title of spaces": `# a${rep(" ")}b`, titles: rep("# a #\n"),
        fences: rep("```\na\n```\n"), "a wide table": `${"|a".repeat(5000)}|\n${"|-".repeat(5000)}|\n${rep("|\n")}`, "a long table": `${"|a".repeat(40)}|\n${"|-".repeat(40)}|\n${rep("|\n")}`,
        "a list with nothing in it": `- a\n${rep("\n")}    b`, "lists in lists": `${rep("- ")}a`, "a deep list": Array.from({ length: rows }, (_, i) => `${" ".repeat(i * 2)}- a`).join("\n"), "a long item": `- a\n${rep("  b\n").repeat(5)}`, mixed: rep("*_`[(<~|>#-"), "mixed lines": rep("> - *a* __b `c | d\n"),
    };
    for (const [name, s] of Object.entries(odd)) {
        const at = performance.now(), html = md(s), took = performance.now() - at;
        assert.ok(took < 1500, `${name}: ${took.toFixed(0)} ms`);
        assert.ok(html.length < 25 * s.length, `${name}: ${html.length} characters out of ${s.length}`);
        assert.ok(!html.startsWith("<pre><code>"), `${name}: gave up`);
    }
    // (deeper than anybody reads, the words are there still)
    assert.match(md(`${"> ".repeat(40)}deep`), /(&gt; )+deep/);
    const table = (wide: number): string => md(`${"|a".repeat(wide)}|\n${"|-".repeat(wide)}|`);
    assert.deepEqual([table(40).includes("<table>"), table(41).includes("<table>")], [true, false]);
});
