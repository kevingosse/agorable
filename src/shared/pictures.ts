// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The pictures that go with a text, and where in it they were pasted: "[Image 2]" is the second one of them.

export const PICTURE = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;
export const pictures = (files: string[]): string[] => files.filter((f) => PICTURE.test(f));

export const mark = (n: number): string => `[Image ${n}]`;
export const MARK = /\[Image (\d{1,3})\]/g;
/** How many there are, if the text says where at least one of them was pasted. Otherwise nobody needs their numbers: 0. */
export function counted(text: string, files: string[]): number {
    const all = pictures(files).length;
    return [...text.matchAll(MARK)].some((m) => +m[1]! >= 1 && +m[1]! <= all) ? all : 0;
}
/** One of them was taken out: its mark goes too, and those after it move up. all: how many there were. */
export function without(text: string, n: number, all: number): string {
    return text.replace(/( ?)\[Image (\d{1,3})\]( ?)/g, (is, before: string, k: string, after: string) => (+k === n ? before && after : +k > n && +k <= all ? `${before}${mark(+k - 1)}${after}` : is));
}
/** The same text, after another one that has so many pictures already. */
export const later = (text: string, by: number, files: string[]): string => { const all = pictures(files).length; return by ? text.replace(MARK, (is, k: string) => (+k >= 1 && +k <= all ? mark(+k + by) : is)) : text; };
