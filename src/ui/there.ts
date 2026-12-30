// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a conversation asks of the window it's in. There are two of those: Agorable's own (home.ts), and the small one next to
// somebody who's out on the desktop (small.ts). What can't be done in that one is left out here, and isn't offered.

import type { Who } from "./bodies.ts";
import type { Box } from "./composer.ts";
import type { Items, Where } from "./dom.ts";
import type { Run } from "./runs.ts";
import type { Person } from "./state.ts";
import type { ExtensionInfo, Line, RoomInfo, SourceInfo } from "../shared/types.ts";

/** Something of its own at the end of a conversation, or in the middle of it. */
export interface Part { el: HTMLElement; refresh(): void; dispose(): void }
export interface There {
    /** Which conversation is shown. */
    view(): string;
    show(where: string): void;
    terminal(id: string): void;
    card?(): void;
    personMenu?(p: Person): Items;
    /** Its picture can be picked up there: see drag.ts. */
    lifts?(el: HTMLElement, what: string, who: () => Who): void;
    /** What a room is, and who's in it. */
    room?(r: RoomInfo): void;
    /** What it runs on, to be changed. */
    modelChip?(d: Run, change: (x: Run) => void): HTMLElement;
    /** Somewhere else that models can come from: to be added, or changed. */
    source?(s: SourceInfo | null): void;
    /** Another program to run on, that somebody is asked to add. at: where the menu for that goes. */
    program?(at: Where): void;
    /** One that's off, to be turned on: the user sees what it wants first. */
    turnsOn?(x: ExtensionInfo): void;
    /** An extension that somebody made, to be turned on. */
    offer?(id: string): Part & { id: string };
    /** Something that an extension has drawn. grows: as above. */
    drawn?(l: Line, grows: (change: () => void) => void): Part;
    /** What extensions say above the box. */
    above?(grows: (change: () => void) => void): Part;
    /** What they have to send along, for a menu. at: where that's asked for. */
    brings?(at: HTMLElement, box: Box): Items;
    /** A room, the way an extension shows it: what makes that. Null: that isn't how it's shown. */
    shown?(room: RoomInfo): (() => Part) | null;
    /** What a chat could become. grows: does what makes it longer, and keeps the end in sight. */
    end?(chat: string, grows: (change: () => void) => void): Part;
}
export const there = {} as There;
/** Said once, by the window. */
export const is = (how: There): void => { Object.assign(there, how); };
