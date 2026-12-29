# Drawing a mascot

Each assistant has a body, and the user chooses it: a cat, an owl, a ghost... An extension can bring more of them. Each is one
file with rows of pixels and a few numbers in it, and nothing that runs. (Agorable writes this file again each time it starts.
`GUIDE.md`, next to it, says what an extension is.)

You draw the body, and say where things are on it. All that moves it is there already: it breathes, blinks and looks around,
follows the pointer with its eyes, works at a laptop, waves, cheers, sleeps, walks, and dangles when it's carried. It has 23
moods, and there are small marks next to its head: `!`, hearts, zzz.

## A whole one

`woodland/extension.json`:

```json
{
    "name": "Woodland",
    "icon": "heart",
    "what": "A fox for your assistants",
    "mascots": ["fox.json"]
}
```

`woodland/fox.json`:

```json
{
    "name": "Fox",
    "colors": { "B": "#E07B39", "L": "#F2A065", "H": "#FAD0AC", "M": "#C05F26", "D": "#9A4719", "1": "#FFF4E6", "2": "#4A3440", "3": "#F0A896" },
    "coats": {
        "red": {},
        "arctic": { "accent": "#7F9BC0", "colors": { "B": "#E9EEF5", "L": "#F8FBFF", "H": "#FFFFFF", "M": "#BCC9DA", "D": "#93A3B8", "1": "#FFFFFF", "2": "#8C9BB2", "3": "#E8B6BE" } }
    },
    "arms": { "y": 16, "length": 3, "thickness": 3, "front": [[5, -1], [18, 1]], "side": [[14, 0]], "back": [[5, -1], [18, 1]] },
    "legs": { "width": 3, "height": 3, "front": [[7, 0], [14, 0]], "side": [[8, 1], [13, 0]], "back": [[7, 0], [14, 0]] },
    "views": {
        "front": {
            "rows": [
                "..22................22..",
                "..L22..............22M..",
                "..LBB2............2BBM..",
                "..LB33B..........B33BM..",
                "..LB333BLLLLLLLLB333BM..",
                "..LBB33BBBBBBBBBB33BBM..",
                "..LBBBBBBBBBBBBBBBBBBM..",
                ".LBHHBBBBBBBBBBBBBBBBBM.",
                ".LBHBBBBBBBBBBBBBBBBBBM.",
                "LBBBBBBBBBBBBBBBBBBBBBBM",
                "LBBBBBBBBBBBBBBBBBBBBBBM",
                "L1BBBBBBBB1ii1BBBBBBBB1M",
                ".1111BBBB111111BBBB1111.",
                "..11111111111111111111..",
                "....1111111111111111.11.",
                "......M1111111111M..111M",
                ".....LBB11111111BBM.LBBM",
                ".....LBB11111111BBM.LBBM",
                ".....LBBB111111BBBMLBBM.",
                "......MBBB1111BBBMMBBM..",
                ".......DMMMMMMMMDMMMD..."
            ],
            "eyes": [[7.5, 9], [16.5, 9]],
            "mouth": [12, 14],
            "blush": [[4, 12], [20, 12]]
        },
        "side": {
            "rows": [
                "..........2...2.........",
                ".........L22.22.........",
                ".........LB2LB2.........",
                "........LB3BLBBM........",
                ".......LBB3BBBBBM.......",
                "......LBBBBBBBBBBM......",
                ".....LBHHBBBBBBBBBM.....",
                ".....LBHBBBBBBBBBBBM....",
                ".....LBBBBBBBBBBBBBM....",
                ".....LBBBBBBBBBBBBBBM...",
                ".....LBBBBBBBBBBBBBBBMi.",
                ".....L11BBBBBBBBBB11111.",
                "......1111BBBBB1111111..",
                ".......1111111111111....",
                ".11....LBBBBBBB11M......",
                "1111...LBBBBBB111M......",
                "LBB1...LBBBBBB111M......",
                "LBBBM..LBBBBBB111M......",
                ".LBBBM.LBBBBBBB11M......",
                "..LBBBMMBBBBBBB1M.......",
                "...MMMMDMMMMMMMMD......."
            ],
            "eyes": [[16.5, 9]],
            "mouth": [19.5, 13],
            "blush": [[14, 12]]
        },
        "back": {
            "rows": [
                "..22................22..",
                "..L22..............22M..",
                "..LBB2............2BBM..",
                "..LBBBB..........BBBBM..",
                "..LBBBBBLLLLLLLLBBBBBM..",
                "..LBBBBBBBBBBBBBBBBBBM..",
                "..LBBBBBBBBBBBBBBBBBBM..",
                ".LBHHBBBBBBBBBBBBBBBBBM.",
                ".LBHBBBBBBBBBBBBBBBBBBM.",
                "LBBBBBBBBBBBBBBBBBBBBBBM",
                "LBBBBBBBBBBBBBBBBBBBBBBM",
                "L1BBBBBBBBBBBBBBBBBBBB1M",
                ".111BBBBBBBBBBBBBBBB111.",
                "...1BBBBBBBBBBBBBBBB1...",
                ".....MMBBBBBBBBBBMM.....",
                "......LBBBBBBBBBBM......",
                ".....LBBBBL11MBBBBM.....",
                ".....LBBBL1111MBBBM.....",
                ".....LBBBLBBBBMBBBM.....",
                "......MBBLBBBBMBBM......",
                ".......DMMLBBMMMD......."
            ]
        }
    }
}
```

## What's in it

| | |
|---|---|
| `name` | What it's called where one chooses: "Fox" |
| `colors` | Its colours, by the letters of the rows. Only `B` is needed: the other shades are made from it |
| `coats` | The colours it comes in, 8 at most, by name. `{}` is as it's drawn. The others have `colors`, those that differ, and `accent`, the colour that the app uses for whoever wears it: made from their `B` when it isn't said |
| `views` | `front`, and `side` and `back` if you can: without a side it slides instead of walking, without a back it never turns round |
| `arms`, `legs` | Drawn and moved for you, see below. Leave them out for something without |
| `float` | How high it hovers over its shadow, 0 to 8 pixels, for something that flies. Usually without legs |
| `outline` | The colour of its outline, or `false` for none. It's dark ink when it isn't said, and it's drawn for you: **don't draw one** |
| `brows`, `eyeShapes`, `lids` | For a face of its own, see below |
| `desk` | How far from the middle of its feet its laptop goes, `[0, 0]`, when it isn't in front of it |

It's called as its file in `mascots`: small letters, digits and dashes. Don't change that later: it's how those who wear it are
known. A mascot made for Euterpe works here as it is.

### The rows

One character is one pixel. All the rows of a view are as long. At most 48 wide and 40 high, and 46 with its legs. The others
here are 20 to 26 wide and 17 to 22 high: about the same, or it looks like a giant.

| | |
|---|---|
| `.` | nothing |
| `B` | its main colour |
| `L` | where the light falls: along the top, and the left edge |
| `H` | one to three pixels that shine, near the top left |
| `M` | shade: the right edge, and underneath |
| `D` | deep shade: the last row, and its legs |
| `F` | what's behind it, like a leg on the far side. Darker than `D` when it isn't said |
| `0` to `9` | your own, from `colors`: `"1": "#FFF4E6"` |
| `i` `c` `b` `r` `R` `d` `y` `Y` `k` `K` `v` `g` `G` | always the same: ink, cream, blush, rose, red, dark red, ochre, yellow, sky, dark sky, violet, grey, dark grey |

Moods tint `B` `L` `H` `M` `D` `F`: pink for love, blue when it's sad, pale when it's worried. Your own colours and the last ones
stay as they are. That's for what doesn't blush: a nose, the inside of an ear, a white belly.

`front` looks at the user. `side` looks to the **right** (it's mirrored for the left). `back` has no face. It stands on the ground
under the middle of its rows, with its legs below: `"ground": [x, y]` in a view moves that point.

### The face

**Don't draw its eyes nor its mouth**: they change with each mood. Say where they are, from the upper left corner of the rows.
`7.5` is the middle of the pixel in column 7, and `12` the line between columns 11 and 12: the middle, when it's 24 wide.

- `eyes`: `[[7.5, 9], [16.5, 9]]`. One in a side view. An eye at rest is 3 wide and 6 high, from 3 above that point to 3 below.
  Leave plain body around them, about 5 pixels between them, and 3 to the edge.
- `mouth`: `[12, 14]`, about 5 below the eyes. It isn't there at rest, and up to 6 by 6 when it is. Leave it out for something
  without one.
- `blush`: `[[4, 12], [20, 12]]`, its cheeks: 4 wide, 2 or 3 below the eyes, and further out.

They're drawn in dark ink. If its body is dark, they need a light patch behind them.

### Arms and legs

- `arms`: `y` is the row of its shoulders, `length` 2 to 12, `thickness` 1 to 4. In each view, `[column, side]`: the column is on the
  edge of its body, the side is -1 for the one at the left of the picture, 1 at the right, and 0 in a side view. They're behind
  its body: one that's raised is only seen where it's longer than what's in front of it. 3 to 5 is right for something small.
- `legs`: `width` 1 to 6, `height` 1 to 10. In each view, `[its first column, far]`, with 1 for one that's behind, in a side view.

### A face of its own

- `brows`: `true`, or `{ "above": 6, "width": 5, "color": "#5A5068" }`. They go up in surprise, and down when it's angry. For one
  without a mouth, they speak.
- `eyeShapes`: your own drawings of its eyes, rows as above, 11 by 11 at most: `{ "normal": ["cii", "iii", "iii"] }`. Those there
  are: `normal`, `wide`, `narrow`, `sad`, `determined`, `shine`, `happy`, `closed`, `sleepy`, `squeeze`, `heart`, `spark`,
  `swirl`, `x`, `dot`, `blank`, `angry`, `blink`, `squint`, `shades`. The ones you leave out stay the usual ones. Draw the left one:
  the right one is its mirror image. Not with the shades of its body (`B` to `F`).
- `lids`: what's over an open eye, in the same way: `rest`, `happy`, `up`, `low`, `worried`, `angry`, and `shut`, for the whole of it.
- For big round eyes, draw the whites in the rows, and make `eyeShapes` the pupils.

## Drawing it well

- **The outline first.** At this size, that's what one recognizes: ears, a tail, a hem, a beak. Get it right in `B`, then shade.
- **One or two things that make it that one**, larger than they'd really be. The rest is left out.
- The front has the same left and right, but for one thing that isn't: a tail, a leaf, a crest.
- Its face is on plain body. A pattern under it makes it hard to read.
- Quiet colours for the large parts, a strong one for something small. It has to be seen on white and on nearly black.
- Write the rows one above the other and count them: they're all as long, in all of a view.

## Before you offer it

`agorable look woodland --place fox.json` takes a picture: each side of it, what it does all day, and all its coats. `--dark` too. If
something's wrong with it, `agorable extensions` says what, all of it at once. **Look at the picture**, and correct what's off:
that takes three or four times, as for anyone who draws. Then:

- Is it what was asked for, at first sight, and in the small one too?
- Does its face stay on its body in each mood? Nothing touches an edge?
- Does the side look to the right, and is it as tall as the front?
- Do its legs begin under its body, and its arms at its edge?

Then `agorable offer woodland`. The user sees it alive, and once they've said yes it's among the others: on the card of each
assistant, and when they make a new one. If they asked for it for somebody, dress them with it: `change`, with
`{"species": "Fox", "coat": "arctic"}`.
