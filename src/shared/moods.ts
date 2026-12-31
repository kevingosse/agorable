// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/** What somebody can feel about what they say. It's on their face, next to it, and each of these can be told from the others there,
 *  however small that is. */
export const MOODS = ["happy", "laugh", "excited", "love", "proud", "smug", "wink", "thinking", "curious", "idea", "confused", "surprised", "concerned", "sad", "shy", "determined", "cool"] as const;
export type Mood = (typeof MOODS)[number];
export const moodOf = (x: unknown): Mood | undefined => MOODS.find((m) => m === String(x ?? "").trim().toLowerCase());
