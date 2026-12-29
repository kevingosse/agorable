// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What an assistant can be: ideas to start from, for whoever doesn't know yet what they'd need one for. Each says what it
// would remember, because that's what a chat doesn't do.

import { h } from "./dom.ts";
import { still } from "./look.ts";
import { people } from "./state.ts";

export const WHAT = "An assistant has one job, and remembers what goes with it from one time to the next.";

export const TONES = {
    short: { name: "To the point", text: "Short answers, no small talk." },
    warm: { name: "Warm", text: "Kind and patient. Asks how it went." },
    dry: { name: "Dry", text: "A little irony, never at my expense." },
    blunt: { name: "Blunt", text: "Says so when something's a bad idea." },
};

export interface Idea {
    job: string;
    body: [species: string, coat: string];
    tone: keyof typeof TONES;
    keeps: string;
    brief: string;
    always?: boolean;
    /** Only once there are others. */
    several?: boolean;
    /** It works on a folder of yours, to be picked first. */
    project?: boolean;
}
const IDEAS: Idea[] = [
    { job: "A project", body: ["inky", "royal"], tone: "short", project: true, keeps: "what was decided, and why", brief: "Works on it with me. Says what it's going to do before doing it." },
    { job: "Taxes and papers", body: ["obol", "taupe"], tone: "dry", keeps: "what's due, what's been filed, and where the receipts are", brief: "Knows what has to be filed, and when. Asks for receipts while they're still easy to find." },
    { job: "What's for dinner", body: ["boo", "mint"], tone: "warm", keeps: "who's allergic to what, and what nobody finished", brief: "Finds something to cook, with what's in the fridge and the time there is." },
    { job: "Reads what you write", body: ["piper", "cream"], tone: "blunt", keeps: "how you sound, and what you always cut", brief: "Says what works, what doesn't, and why. Never rewrites a sentence for me." },
    { job: "The next trip", body: ["obol", "snow"], tone: "warm", keeps: "who's coming, what's booked, and who doesn't eat fish", brief: "Plans it with me, a day at a time, and keeps track of what's booked." },
    { job: "Learning a language", body: ["piper", "dusk"], tone: "warm", keeps: "the words you always forget", brief: "Ten minutes a day, in the language, starting with what I got wrong the day before." },
    { job: "A pet's health", body: ["mochi", "vanilla"], tone: "warm", keeps: "what's normal for it, and what the vet said", brief: "Knows what's normal for it. Says when to wait, and when to call the vet." },
    { job: "Getting back in shape", body: ["inky", "crimson"], tone: "blunt", keeps: "your bad knee, and last week's excuse", brief: "Makes a plan for the week that I can stick to, and asks about it." },
    { job: "Keeps the others going", body: ["boo", "lavender"], tone: "short", always: true, several: true, keeps: "who does what, and what's still open", brief: "Knows who's doing what. Wakes whoever is needed, and lets them go back to sleep afterwards." },
];
/** Those that nobody does yet. */
export const ideas = (): Idea[] => { const all = [...people.values()]; return IDEAS.filter((x) => (!x.several || all.length > 1) && !all.some((a) => a.job === x.job)); };
export const ideaTile = (x: Idea, pick: (x: Idea) => void): HTMLElement => h("button.idea", { type: "button", onclick: () => pick(x) }, h("img.face", { src: still(...x.body).url, alt: "", width: "38", height: "38" }), h("span", h("b", x.job), h("small", `Remembers ${x.keeps}`)));
