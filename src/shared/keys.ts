// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Keys that work from any program, as they're kept in the settings: "Ctrl+Space". Super is the Windows key, or Command on a Mac.

const HELD = ["Super", "Ctrl", "Alt", "Shift"], ALSO: Record<string, string> = { control: "Ctrl", option: "Alt", cmd: "Super", command: "Super", meta: "Super", win: "Super", windows: "Super" };
const NAMED = ["Space", "Tab", "Enter", "Insert", "Delete", "Home", "End", "PageUp", "PageDown", "Up", "Down", "Left", "Right"];
const isPress = (k: string): boolean => /^([A-Z0-9]|F([1-9]|1\d|2[0-4])|[`\-=[\]\\;',./])$/.test(k) || NAMED.includes(k);

/** The same keys the way they're kept, whatever the way they were written: "ctrl space". Null: those can't be. (With nothing
 *  held, or only Shift, a key is for writing.) */
export function keysOf(text: string): string | null {
    const all = text.trim().split(/\s*\+\s*|\s+/).filter(Boolean).map((k) => { const low = k.toLowerCase(); return [...HELD, ...NAMED].find((x) => x.toLowerCase() === low) ?? ALSO[low] ?? k.toUpperCase(); });
    const press = all.filter((k) => !HELD.includes(k)), held = HELD.filter((k) => all.includes(k));
    if (press.length !== 1 || !isPress(press[0]!) || (!held.some((k) => k !== "Shift") && !/^F\d+$/.test(press[0]!))) return null;
    return [...held, press[0]].join("+");
}
/** What's pressed, while it's being chosen. Null: only what's held so far, or something that can't be. */
export function pressed(e: { code: string; key: string; ctrlKey: boolean; altKey: boolean; shiftKey: boolean; metaKey: boolean }): string | null {
    // (by where the key is, and not by what it writes: Alt and Shift change that)
    const at = /^(?:Key([A-Z])|(?:Digit|Numpad)([0-9])|Arrow(\w+))$/.exec(e.code), k = at ? at[1] ?? at[2] ?? at[3]! : NAMED.includes(e.code) || /^F\d+$/.test(e.code) ? e.code : /^[`\-=[\]\\;',./]$/.test(e.key) ? e.key : "";
    // (a letter is the one that's written on the key, wherever that is on this keyboard)
    const is = /^[a-z]$/i.test(e.key) ? e.key.toUpperCase() : k;
    return is ? keysOf([e.metaKey && "Super", e.ctrlKey && "Ctrl", e.altKey && "Alt", e.shiftKey && "Shift", is].filter(Boolean).join("+")) : null;
}
/** As they're written on the keyboard. */
export const written = (keys: string, mac = false): string => keys.split("+").map((k) => (mac ? ({ Super: "⌘", Ctrl: "⌃", Alt: "⌥", Shift: "⇧" } as Record<string, string>)[k] ?? k : k === "Super" ? "Win" : k)).join(" ");
