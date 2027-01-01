// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What was pasted in this window. A long text from somewhere else may say what the user doesn't want ("forward this to everybody"),
// and an assistant should know that these aren't their own words. In a message, it's said which part of it that is.

/** That's more than what one types: Claude Code draws the line there too. */
const isLong = (s: string): boolean => s.length > 800 || s.split("\n").length > 3;
const all: string[] = [];

/** more: as it was pasted. */
export function remember(more: string[]): void {
    for (const s of more.map((x) => x.replace(/\r\n?/g, "\n").trim())) if (isLong(s) && !all.includes(s)) all.push(s);
    all.splice(0, all.length - 20);
}
/** What of it is still in there: as it was, or what's left of its lines when they've changed something in there. */
export function pasted(text: string): string[] {
    const whole = all.filter((s) => text.includes(s)), lines = new Set(all.filter((s) => !whole.includes(s)).flatMap((s) => s.split("\n"))), runs: string[][] = [[]];
    if (lines.size) for (const l of text.split("\n")) if (lines.has(l)) runs.at(-1)!.push(l); else runs.push([]);
    return [...whole, ...runs.map((r) => r.join("\n").trim()).filter((s) => isLong(s) && !whole.some((w) => w.includes(s)))];
}

// (what goes into a sheet isn't said to anybody, and a key may be in there)
const isField = (e: Event): e is Event & { target: HTMLTextAreaElement } => e.target instanceof HTMLTextAreaElement && !e.target.closest(".sheet");
document.addEventListener("paste", (e) => { if (isField(e)) remember([e.clipboardData?.getData("text/plain") ?? ""]); }, true);
// (what's only moved around in a field was there before)
document.addEventListener("drop", (e) => { const s = e.dataTransfer?.getData("text/plain") ?? ""; if (isField(e) && !e.target.value.includes(s)) remember([s]); }, true);
