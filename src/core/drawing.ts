// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// A background for a room, from a few words. No image is made: whatever the user's assistants run on writes a short text that
// says what's where, and the window draws it in the mascots' own pixels (src/shared/scene.ts has what can be in there).

import { AIRS, GROUNDS, PIECES, reads, WALLS } from "../shared/scene.ts";
import type { Drawing } from "../shared/scene.ts";

/** What draws well, and in less than half a minute, by program. Where it isn't known, or isn't there any more: its usual model,
 *  that may think about it for two minutes. */
export const DRAWS_WITH: Record<string, string> = { claude: "sonnet", antigravity: "gemini-4-carbon-low" };

const size = (n: number | [number, number] | string): string => (Array.isArray(n) ? `${n[0]}-${n[1]}` : String(n));
const pieces = (): string => Object.entries(PIECES).map(([name, p]) => `- ${name}: ${p.is}, ${size(p.w)} × ${size(p.h)}${p.color ? `. color: ${p.color}` : ""}${p.on ? `. on: "${p.on}"` : ""}`).join("\n");
const any = (of: readonly string[]): string => of.map((x) => `"${x}"`).join(", ");

/** What goes into one, whoever draws it. */
const how = (): string => `No image is needed: you write a text in JSON, and the app draws it in pixels. It's a stage, seen from the front, about 300 pixels wide and 190 high; in some windows it's 180 wide, or 500. The upper 115 are the wall, or the sky and what's far away. The lower 75 are the floor, seen a little from above. An assistant is 45 pixels high. They stand in the middle of the floor, so whatever is high goes to the left, to the right, or to the back. The chat covers the top of the picture, so nothing that matters is in its first 50 pixels.

These are its keys. Those that aren't needed are left out.

- "name": what to call this place, in one to three words, in the language of what was asked.
- "light": "day", "sunset", "night" or "space". "any" if nothing says what time it is: then it's day or night, as the app is light or dark.
- "air": what falls, or floats about, if anything does: ${any(AIRS)}.
- "sky": its colours, from the top down to the horizon, two to five of them. Only when it isn't like a usual sky at that time.
- "sun": where the sun is, or the moon, from 0 at the left to 1 at the right. They're drawn already, whenever they'd be seen.
- "where": "outside", "inside", "greenhouse", "spaceship" (it has a wide window) or "underwater".
- "wall", only inside: {"is": ${any(WALLS)}, "color", "low": the colour of the wooden panels along its foot, if it has some, "windows": [{"x": its middle, "w": 14-260, "h": 14-90, "round": true if its top is}]}
- "far": what's far away, the farthest first. Inside, that's what's seen through the windows. Each is {"is", "h": its height, "color"}. All across: "hills" (h 8-40), "city" (30-90), "forest" (20-60), "bushes" (8-30), "clouds" (10-30), and "sea", which comes up to the ground. In one place, with "x", and with "w" for how wide: "peak" (a mountain, h 30-90, and "snow": true), "island", "mesa", "pyramid", "planet" (with "y": 0 at the top, 1 on the horizon) and "earth".
- "ground": {"is": ${any(GROUNDS)}, "color", "flowers": true in the grass, "craters": true}
- "own": what you draw yourself. It's explained below.
- "things": what's there, 6 to 16 of them, what matters most first. Each is {"is", "x", "y", "on", "w", "h", "color", "flip": true}. "is" is one of the list below, or one of your own. "x" is where its middle is, from 0 at the left to 1 at the right. "y" is where its foot is, from 0 at the back of the floor, against the wall, to 1 at the front. "on" is where it is when it isn't on the floor: "wall" for what's on the wall, or outside for what's far away or in the sky, and there "y" goes from 0 at the top of the picture to 1 where the floor begins (0.7 is a good height for something on a wall); "ceiling" for what hangs, down to "y" in the same way; "sea" for what's on the water, from 0, far, to 1, near. "w" and "h" only where the list has two numbers.

What's drawn already, with how wide and how high it is:
${pieces()}

What makes that place that place, and isn't in the list, you draw yourself: 2 to 6 things, under "own", by name: {"jukebox": {"w": 34, "h": 52, "art": [...]}}. From the front, standing on the bottom edge. x goes to the right and y goes down, from 0 at its upper left corner. Draw what's behind first. It has to be recognized at that size: the right outline, a few colours, one or two details, and the right height next to an assistant. Something that's usual but isn't in the list (a car, a piano, a fridge, a train) is better drawn than left out. "art" is a list of strokes:
- {"box": [x, y, width, height], "c": "#B5545C"}
- {"oval": [x and y of its middle, half its width, half its height], "c"}
- {"line": [x, y, x, y], "wide": 2, "c"}
- {"shape": [x, y, x, y, x, y, ...], "c"}: its corners, in order, for roofs and whatever leans
- {"text": "OPEN", "at": [x, y], "size": 1, "c"}: capitals of 3 by 5 pixels with 1 between them, twice as big with size 2
On any of them: "glow": true if it shines by itself (a screen, neon, a lamp, a lit window), and "times": [4, 2], "step": [6, 8] to have it 4 times across, 6 further each time, and twice down, 8 further. Each stroke gets its own light, from the upper left, and its own shadow: don't draw those. "flat": true is without them.

Colours are "#RRGGBB", as they'd be in full daylight: the light is added. "room" is the colour of the room itself, which its owner has chosen: good for one or two things, like a flag or a rug. In your own things, "main" is the "color" that's given in "things", so that the same thing can be there in several colours.

The assistants and their words have to stand out in front of it: the ground and the wall in quiet colours, and the strong ones for small things. No people and no animals, unless they were asked for. When it isn't clear what's meant, choose something and make it a place where one would like to be.

An example, for "a diner in the fifties, at night":
{"name":"The diner","light":"night","where":"inside","wall":{"is":"plain","color":"#A9CFC4","low":"#C65A5A","windows":[{"x":0.5,"w":110,"h":44}]},"far":[{"is":"city","h":40}],"ground":{"is":"tiles","color":"#D8D2C6"},"own":{"jukebox":{"w":34,"h":54,"art":[{"oval":[17,17,16,16],"c":"#C98A3C"},{"box":[1,16,32,38],"c":"#C98A3C"},{"oval":[17,18,11,11],"c":"#F7D774","glow":true},{"box":[7,20,20,10],"c":"#8A3B4A"},{"box":[9,22,3,6],"c":"#F5F0E1","times":[4,1],"step":[4,0]},{"box":[4,34,3,18],"c":"#E5728A","glow":true},{"box":[27,34,3,18],"c":"#6AC5D9","glow":true},{"box":[10,36,14,14],"c":"#7A5236"}]},"counter":{"w":96,"h":30,"art":[{"box":[2,4,92,26],"c":"#C65A5A"},{"box":[0,0,96,5],"c":"#E4E2EE"},{"box":[2,14,92,2],"c":"#E4E2EE","flat":true}]},"stool":{"w":14,"h":20,"art":[{"box":[6,4,2,14],"c":"#A9A6C4"},{"oval":[7,18,6,1],"c":"#A9A6C4"},{"box":[0,0,14,5],"c":"main"}]},"sign":{"w":62,"h":18,"art":[{"box":[0,0,62,18],"c":"#3A2A3C"},{"text":"DINER","at":[12,4],"size":2,"c":"#FF7A8A","glow":true}]}},"things":[{"is":"counter","x":0.5,"y":0},{"is":"jukebox","x":0.1,"y":0.08},{"is":"sign","x":0.15,"y":0.62,"on":"wall"},{"is":"stool","x":0.4,"y":0.12,"color":"#C65A5A"},{"is":"stool","x":0.5,"y":0.12,"color":"#C65A5A"},{"is":"stool","x":0.6,"y":0.12,"color":"#C65A5A"},{"is":"sofa","x":0.88,"y":0.1,"color":"#C65A5A"},{"is":"table","x":0.86,"y":0.4,"w":56},{"is":"lamp","x":0.35},{"is":"lamp","x":0.65}]}`;

/** was: the one that they've just seen, when they want it changed, or another one. */
export function sketching(words: string, was: Drawing | null = null): string {
    const { id: _, words: before = "", ...seen } = was ?? {} as Partial<Drawing>;
    return `Somebody talks with their AI assistants in an app. The assistants are small animals and the like, drawn in pixels. They stand in a place, and speak in bubbles. You draw that place: what's behind them. This is what was asked for:

<asked>
${words}
</asked>
${was ? `
They've just seen this one, which was asked for with "${before}":

<seen>
${JSON.stringify(seen)}
</seen>

If what they ask for now corrects that one, or adds to it, keep all that they don't mention. If it's something else, begin again. If it's the same words, they want another idea of the same place.
` : ""}
${how()}

Answer with that JSON and nothing else.`;
}

const CLEARING = `{
    "name": "The clearing",
    "light": "any",
    "where": "outside",
    "far": [{ "is": "forest", "h": 48 }, { "is": "bushes", "h": 16 }],
    "ground": { "is": "grass", "flowers": true },
    "own": {
        "stump": { "w": 34, "h": 20, "art": [
            { "box": [3, 6, 28, 14], "c": "#8A6242" },
            { "oval": [17, 6, 15, 5], "c": "#D9B889", "flat": true },
            { "oval": [17, 6, 9, 3], "c": "#B98F5E", "flat": true }
        ] }
    },
    "things": [
        { "is": "tree", "x": 0.1, "y": 0.1, "h": 104 },
        { "is": "pine", "x": 0.88, "y": 0.05, "w": 52, "h": 96 },
        { "is": "stump", "x": 0.74, "y": 0.35 },
        { "is": "mushrooms", "x": 0.22, "y": 0.7 },
        { "is": "rocks", "x": 0.93, "y": 0.75 }
    ]
}`;
/** For those who make an extension of some: PLACES.md, next to GUIDE.md. */
export const guide = (): string => `# Drawing a place

A room can be shown as a place: its assistants stand in it, and speak in bubbles. An extension can bring more places, for any
room. Each is one file, and nothing in it runs. (Agorable writes this file again each time it starts. \`GUIDE.md\`, next to it,
says what an extension is.)

If it's for one room only, no extension is needed: \`change\` that room, with \`{"draw": "a clearing in the woods"}\`.

\`outdoors/extension.json\`:

\`\`\`json
{
    "name": "Outdoors",
    "icon": "globe",
    "what": "A clearing for your rooms",
    "places": ["clearing.json"]
}
\`\`\`

\`outdoors/clearing.json\`:

\`\`\`json
${CLEARING}
\`\`\`

A room that has it keeps it as it is, also when the extension is gone. What you change in the file is for those who choose it after
that.

## What's in it

${how()}

## Before you offer it

\`agorable look outdoors --place clearing.json\` takes a picture of it, with two assistants in it. \`--dark\` is for when
the app is dark: with the light "any", it's at night then. \`--width 360\` and \`--width 1000\` are a narrow window and a wide one.
**Look at the picture**, and correct what's off: is that place recognized at first sight? Do the two stand out, and is there room
for more of them? What isn't known or is out of bounds is left out without a word, so check that everything's there.

Then \`agorable offer outdoors\`. Once the user has said yes, it's among the pictures in each room's settings, and you can put it
there yourself: \`change\`, with \`{"scene": "The clearing"}\`.
`;

/** What it answered, as something that can be drawn. Null: it can't be. */
export function sketched(answer: string, words: string): Drawing | null {
    let x: unknown;
    try { x = JSON.parse(answer.slice(answer.indexOf("{"), answer.lastIndexOf("}") + 1)); } catch { return null; }
    // (it's what the user asked for that's kept, and not what the answer says about that)
    return x && typeof x === "object" ? reads({ ...x, id: null, words }) : null;
}
