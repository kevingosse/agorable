// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// How full the context of a conversation is, in words: for the window, and for an assistant who's asked.

import type { Context } from "./types.ts";

export const tokens = (n: number): string => (n >= 999_500 ? `${Number((n / 1e6).toFixed(1))}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : String(Math.round(n)));
/** How much of the way there it is, from 0 to 1: to where it's summed up, or else to its end. */
export const share = ({ used, size, sums }: Context): number => Math.min(1, used / (sums ?? size));
export const inWords = ({ used, size, sums }: Context): string[] => [`${tokens(used)} of ${tokens(size)} tokens`, ...(sums ? [`Summed up at about ${tokens(sums)}`] : [])];
