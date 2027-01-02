# Adding something to Agorable

This is for whoever adds something to Agorable, or changes what was added: most of the time, an assistant that the user has
asked for it. The user doesn't have to know any of this. (Agorable writes this file again each time it starts.)

What's added is an **extension**: one folder in here, next to this file. It's loaded as soon as it's saved, and loaded again
at each change. There's nothing to restart, and nothing else to touch.

It's off until the user turns it on. When it's ready, offer it from your terminal with `agorable offer <its folder>`: they
see what it is and what it wants, and decide. Once it's on, what you change in it is there at once. If you make it want more
than what they agreed to, it's off until they agree again.

## A first one

`tides/extension.json`:

```json
{
    "name": "Tides",
    "icon": "calendar",
    "what": "When the water's high today",
    "page": "page.html",
    "glance": "glance.html"
}
```

`tides/page.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<link rel="stylesheet" href="agorable.css">
<script src="agorable.js"></script>
<h1>Tides</h1>
<p class="row"><label>Port <input id="port"></label> <button class="btn main" id="save">Save</button></p>
<p class="dim" id="said"></p>
<script type="module">
    const port = document.getElementById("port"), said = document.getElementById("said");
    document.getElementById("save").onclick = async () => {
        await agorable.store.set("port", port.value);
        said.textContent = `Saved: ${port.value}`;
    };
    await agorable.ready;
    port.value = await agorable.store.get("port", "Brest");
</script>
```

`tides/glance.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<link rel="stylesheet" href="agorable.css">
<script src="agorable.js"></script>
<span>High at <b>16:12</b></span>
```

`agorable.js` and `agorable.css` are there for every page: you don't write them, and they aren't in your folder.

## extension.json

| | |
|---|---|
| `name` | What it's called: letters, digits and spaces |
| `icon` | One of: calendar, chart, gauge, book, bell, bolt, globe, heart, star, list, chat, folder, gear, search, puzzle, prompt, check, clock, warn |
| `what` | What it's for, in a few words. The user reads that before they say yes |
| `page` | A page of its own, in a tab at the top of the window. What's in it is 920 px wide at most, in the middle. For something that needs all the room, such as a board: `body { padding: 22px 26px }`. The user can have it in a window of its own, for another screen: from the menu of that tab, or you do it, with `change` and `{"window": true}`. It can be in a room as well, beside what's said there: from the same menu, or `{"rooms": ["garden"]}`. `agorable.me.place` is `view` there, `agorable.me.where` says which room, and it has 300 px or more |
| `glance` | Something small that's always there, at the right end of the tabs. It's 30 px high, and as wide as what's in it, 320 px at most |
| `panel` | Something beside a conversation, 300 px wide. The user opens it with a button above that conversation |
| `view` | Another way to see a room, next to Chat and Place, in all of them. What's said there stays beside it. `agorable.me.where` says which room |
| `line` | A line above the box of a conversation, for what's going on there. It's as high as what's in it, 160 px at most, and it isn't there while nothing is |
| `card` | A part of each assistant's card. `agorable.me.who` says whose. As high as what's in it, and not there when nothing is |
| `attach` | Something more to send along, behind the paperclip of the box: a page where the user picks it, 340 px wide |
| `clock` | An icon next to the clock (in the menu bar of a Mac), there when Agorable's window is closed too. That's the page that opens over it when it's clicked: 320 px wide, and as high as what's in it. `agorable.clock` says what the icon shows |
| `finds` | What it finds for what's typed in the search box: what's written above that, as in `"Recipes"`. Its program says what |
| `rows` | Rows of its own in the list at the left: what's written above them, as in `"Services"`. A program or a page says which ones there are |
| `mascots` | More bodies for assistants to have, a list of files: `["fox.json"]`. `MASCOTS.md`, next to this file, says how they're drawn |
| `places` | More places for rooms: `["clearing.json"]`. `PLACES.md` says how they're drawn |
| `style` | A style sheet for Agorable's own window. Its colours are variables (`--bg`, `--side`, `--t1`, `--a`...), on `[data-look="light"]` and `[data-look="dark"]`. It applies to everything there, and the user is told that before they turn it on: leave what an assistant asks (`.ask-card`, `.ask-bar`) easy to read |
| `program` | A program that runs as long as Agorable does: `["node", "program.js"]`, or anything else that's on this computer. Node is always there |
| `runsOn` | A program that assistants and chats can run on, besides those that Agorable knows: see "Something to run on", further down |
| `tools` | What it lets assistants do: a list of `{ "name", "description", "inputSchema" }`, as in MCP. Its program answers them. Assistants find a new one the next time they wake up, as `<folder>_<name>` |
| `needs` | What it uses of Agorable: a list of the words below |
| `sites` | The sites its pages may load something from: `["https://api.example.com"]`. Its program can go anywhere |

Only the name is always needed, and one thing to add. Ask for no more than what it uses: the user reads that list.

| `needs` | what it allows |
|---|---|
| `people` | see who's there, and what they're doing |
| `read` | read what's said in the rooms |
| `talks` | read what's said in private, between the user and their assistants |
| `post` | speak in the rooms, under its own name |
| `rooms` | make rooms, and change who's in them |
| `write` | write to assistants |
| `wake` | wake them up, and put them to sleep |
| `tasks` | have a task done by an assistant that's only there for that, on the user's plan, or on the model of their own that they have their chats on |
| `notify` | tell the user something when they're looking elsewhere |

## What a page can do

A page is a web page in a frame of its own. It can't see Agorable's window, the disk, nor other extensions. All it has is
`agorable`, and everything there answers later (`await`). When something isn't allowed, it throws an error that says what's
missing.

```js
await agorable.ready;                          // before anything's shown: it has its look, and `me`
agorable.me                                    // { id, name, place, look, where, who }
                                               // place: page, view, glance, panel, line, card, attach, clock, popover or answer
                                               // look: light or dark. who: whose card it's on
                                               // where: the conversation that's shown, "obol" or "room:garden".
                                               // Nothing in a window of its own, or next to the clock
agorable.on("look", (look) => {});             // the user went from light to dark. The style follows by itself
agorable.on("where", (where) => {});           // they opened another conversation

await agorable.store.set("port", "Brest");     // kept from one time to the next: anything that can be JSON
await agorable.store.get("port", "nothing yet");
agorable.on("stored", ({ key, value }) => {}); // something was kept, by your program or by another of your pages: maybe this same
                                               // one, that the user has in a room as well. A page that doesn't listen to that
                                               // is loaded again when the user has changed something in another one
await agorable.count(3);                       // the number on its tab. 0 takes it away
await agorable.rows([{ id: "api", text: "The API", note: "Slow since 14:02", icon: "warn", count: 2, busy: false }]);
                                               // all of its rows in the list, 40 at most. go: "room:garden" shows that conversation
                                               // when it's clicked. Without it, its page is shown
await agorable.clock({ text: "42", level: 0.42, tone: "warn", tip: "42 % of the week" });
                                               // its icon next to the clock: 3 characters at most, or a level from 0 to 1, or both.
                                               // tone: "good", "warn" or "bad". tip: what's said when the pointer is on it. Or
                                               // { image, tip }, with a small picture of your own, as canvas.toDataURL() makes one
agorable.on("row", (id) => {});                // one of them was clicked. agorable.me.row: the last one, for a page that only begins
agorable.open("https://example.com");          // in the user's browser. Links with target="_blank" do the same
await agorable.copy("some text");
agorable.go("room:garden");                    // shows a conversation
agorable.draft("obol", "Look at this");        // puts that in the box of a conversation, after what they were writing there, and
                                               // says who did. They read it, and send it or not. "new": a new chat
agorable.popover("more.html", { width: 420 }); // from a glance: another page of its own, under it
await agorable.attach({ text: "Look at this:", files: ["D:\\notes\\may.md", { name: "list.md", text: "- eggs" }] });
                                               // from attach: into the box, and it closes. What it has made itself is { name, text },
                                               // or { name, data } with data in base 64
agorable.log("something odd");                 // in its log

// with what it needs in "needs"
await agorable.people();                       // people: [{ id, name, job, status, line, rooms }]
agorable.on("assistant", (a) => {});           // people: somebody's status changed
await agorable.rooms();                        // read: [{ id, name, about, members, last }]
await agorable.read("garden", { last: 50 });   // read: [{ n, from, name, text, files, mood, at }]. Or { from: 120 }
agorable.on("message", (m) => {});             // read: something was said in a room
await agorable.talk("obol", { last: 50 });     // talks: [{ who, from, name, text, files, mood, at }]. from: "you" (the user), an assistant's id,
                                               // or "letter": somebody else wrote to it, and name says who
agorable.on("said", (m) => {});                // talks: something was said there. who: in whose conversation
await agorable.post("garden", "All green");    // post
await agorable.send("obol", "Can you look?");  // write. It reads that when it wakes up, if it's asleep
await agorable.wake("obol", "There's mail");   // wake. Nothing happens if it's awake already
await agorable.room("Garden", { members: ["obol"] });   // rooms: made, or changed
await agorable.notify("It's done");            // notify
await agorable.task("Sum up this page: ...", { folder: "D:\\notes", minutes: 20 });   // tasks: what was answered. It runs on what
                                               // that program is set up for, or say it: { model: "sonnet", effort: "low" }

// with a program
await agorable.ask("list", { of: "papers" });  // whatever its program answers
agorable.on("changed", (data) => {});          // whatever its program tells
```

A page goes on when the user looks at something else, so what it has asked for still arrives. But it only begins when they
open it for the first time: what has to work all the time, or to keep the number on the tab right, goes in a program. Only the
page of an icon next to the clock is there from the start, out of sight: it can keep its icon right by itself, with a timer.
(Windows puts a new icon behind the little arrow. The user can drag it out of there.)

## A program

It's for what a page can't do: files, other programs, a site that needs a key, or anything that goes on while nobody looks.
It starts with Agorable, and ends with it.

`errands/extension.json`:

```json
{
    "name": "Errands",
    "icon": "list",
    "what": "What there is to buy, and assistants can add to it",
    "page": "page.html",
    "finds": "On the shopping list",
    "program": ["node", "program.js"],
    "tools": [
        {
            "name": "add",
            "description": "Adds something to the user's shopping list.",
            "inputSchema": { "type": "object", "properties": { "what": { "type": "string" } }, "required": ["what"] }
        },
        { "name": "show", "description": "Shows the user their shopping list, in your conversation with them." }
    ]
}
```

`errands/program.js`:

```js
const agorable = require(process.env.AGORABLE_LIB);

async function add(what) {
    const list = [...await agorable.store.get("list", []), what];
    await agorable.store.set("list", list);
    agorable.count(list.length);
    agorable.tell("changed", list);
    return list;
}
agorable.answers({
    list: () => agorable.store.get("list", []),
    add: ({ what }) => add(what),
});
agorable.tools({
    add: async ({ what }, who) => { await add(`${what} (${who.name})`); return "It's on the list."; },
    show: async () => {
        const list = await agorable.store.get("list", []);
        return { text: list.join(", ") || "Nothing.", show: "list.html", title: "What there is to buy", data: list };
    },
});
agorable.finds(async (words) => {
    const list = await agorable.store.get("list", []);
    return list.filter((x) => x.toLowerCase().includes(words.toLowerCase())).map((x) => ({ id: x, text: x }));
});
agorable.store.get("list", []).then((list) => agorable.count(list.length));
```

`errands/page.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<link rel="stylesheet" href="agorable.css">
<script src="agorable.js"></script>
<h1>Errands</h1>
<form class="row"><input class="grow" id="what" placeholder="Eggs"><button class="btn main">Add</button></form>
<ul id="list"></ul>
<script type="module">
    const show = (list) => document.getElementById("list").replaceChildren(...list.map((x) => Object.assign(document.createElement("li"), { textContent: x })));
    document.querySelector("form").onsubmit = (e) => {
        e.preventDefault();
        agorable.ask("add", { what: document.getElementById("what").value });
        e.target.reset();
    };
    agorable.on("changed", show);
    await agorable.ready;
    show(await agorable.ask("list"));
</script>
```

`errands/list.html`:

```html
<!DOCTYPE html>
<meta charset="utf-8">
<link rel="stylesheet" href="agorable.css">
<script src="agorable.js"></script>
<ul id="list"></ul>
<script type="module">
    await agorable.ready;
    document.getElementById("list").append(...agorable.me.data.map((x) => Object.assign(document.createElement("li"), { textContent: x })));
</script>
```

What `require(process.env.AGORABLE_LIB)` gives has everything a page has from `store` to `task`, `rows` too, and:

- `answers({ name: (data) => ... })`: what its pages ask. It can take up to ten minutes, and the others don't wait for it.
- `tools({ name: (args, who) => ... })`: what assistants call. The answer is a text, for them. who is `{ id, name }`.
  When there's more to see than to read, it's `{ text, show, title, data }`: `show` is one of its pages, that's drawn in their
  conversation with the user, and finds `data` in `agorable.me.data`. It's as high as what's in it, 640 px at most, and it's
  still there tomorrow: `data` has all it needs. `title` says what it is, in a few words, wherever it can't be drawn.
- `clock({ text, level, tone, tip })`: what its icon next to the clock shows, as a page says it.
- `finds((words) => [...])`: what it has for what's typed in the search box: rows, as in the list, 8 at most. The user is still
  typing: after 4 seconds, that's too late. When one is clicked, it's the same as for a row: `on("row", ...)`, then the
  conversation it leads to (`go`), or its page. Without either, it only does what its program does then.
- `tell(name, data)`: to its pages, all of them: the same one may be in its tab and in a room, so what was changed in one of them
  is told, and not only answered. When there's a lot that rarely changes, tell only what changed.
- `on("message" | "said" | "assistant" | "row" | "stored", fn)`: as in a page. `on("stop", fn)`: Agorable closes, or loads it again. It has 4 seconds.
- `busy("Reading 12 papers")`: Agorable says so before it quits. `busy(null)` when that's over.
- `data`: the folder for what it keeps. **Never write in your own folder**: each change there loads it again.

End what you started when it stops. What it prints, and its errors, go to its log. If it ends by itself, it's started again
once, and after that the user is told that it has stopped working.

In another language, it's lines of JSON. On its input: `{"id":"a1","ask":"list","data":...}`,
`{"id":"a2","tool":"add","args":{...},"who":{...}}`, `{"id":"a3","find":"eggs"}`, `{"event":"message","data":{...}}`,
`{"stop":true}`. On its output: `{"id":"a1","answer":...}` or `{"id":"a1","error":"..."}`, `{"tell":"changed","data":...}`,
`{"count":3}`, `{"rows":[...]}`, `{"clock":{...}}`, `{"busy":"..."}`, and
`{"id":"c1","call":"post","args":{"room":"garden","text":"..."}}`, that's answered with `{"id":"c1","answer":...}`. Its folders
are in `AGORABLE_DATA`, and the folder it starts in.

## Something to run on

Agorable knows Claude Code, Codex, Antigravity, GitHub Copilot and Grok. Any other program can be added if it speaks the
[Agent Client Protocol](https://agentclientprotocol.com), and many do. Those in the public list are there with one word: `look_up`
with "programs" has them, and `change` with `{"what":"settings","to":{"program":"Goose"}}` adds one, once the user has agreed. For
any other, there's nothing to write but this:

`goose/extension.json`:

```json
{
    "name": "Goose",
    "icon": "prompt",
    "what": "Assistants and chats can run on Goose",
    "runsOn": {
        "command": ["goose", "acp"],
        "plan": "What you've set up in Goose",
        "site": "https://goose-docs.ai",
        "levels": {
            "ask": { "env": { "GOOSE_MODE": "approve" } },
            "auto": { "env": { "GOOSE_MODE": "smart_approve" } },
            "never": { "env": { "GOOSE_MODE": "auto" } }
        }
    }
}
```

| | |
|---|---|
| `command` | What starts it so that it speaks that on its input and output. First a name that's looked for on this computer, a full path, a file of yours (`"./adapter.js"`), or `"node"`, that's always there. `["npx", "-y", "its-package", "--acp"]` works for whoever has Node. [This list](https://cdn.agentclientprotocol.com/registry/v1/latest/registry.json) has it for many of them |
| `site` | Where to get it. The user is sent there when it isn't on this computer |
| `plan` | What the user has for it, as they'd say it: "Your Kimi plan". 40 letters at most |
| `levels` | What makes it ask as much as the user wants, see below |
| `env` | Variables that it's always started with |
| `config` | The name of the variable that says where its settings are, if there's one. Agorable gives it a folder of its own there. Without that, it has the user's own settings |
| `reads` | The files with instructions that it reads by itself in the folder where it works: `["AGENTS.md"]` |

**Look up how it asks, and don't guess.** Many of these don't ask about anything unless they're told to, and what isn't asked can't
be shown to the user. `levels` has one for each of the user's choices: `ask` (before it changes a file or runs a command),
`edits` (the same, except for files in its folder), `auto` (it decides by itself what's safe) and `never`. Each has any of these:

- `args`: more on its command line. `env`: more variables.
- `set`: something that's set once the conversation is there, as in `{ "mode": "plan" }`: the id of one of its settings, or `mode`,
  and one of the values that it has, by its id or its name.

Without `edits`, it's started as for `ask`, and Agorable says yes to those files. Without `auto`, that isn't offered: only give it
to a program that has something to judge what's risky. If it can only be told in its own settings, don't change those: say so to
the user.

This says what it has, with a full path in the place of `D:/some/folder`. The first answer has the ways to sign in
(`authMethods`), the second one its settings (`configOptions`, or `modes`):

```sh
(echo '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":1,"clientCapabilities":{}}}'; sleep 5
echo '{"jsonrpc":"2.0","id":2,"method":"session/new","params":{"cwd":"D:/some/folder","mcpServers":[]}}'; sleep 9) | goose acp
```

Once the user has turned it on, Agorable starts it for a moment, for its models and to see whether it works. `agorable extensions`
says if it doesn't, and `agorable log goose` what else looks wrong. Then have somebody run on it, and ask them for something that
it should ask about: that's the only way to know that it does.

## Before you offer it

- **Look at it**, if there's something to see. `agorable look <folder>` takes a picture of it, says where that is, and gives the
  end of its log. `--place glance`, `--place line` and so on for the others, `--place fox.json` for a mascot or a place that it
  brings, `--draws list.html --data '["Eggs"]'` for what a tool shows, `--dark`, and `--width 700`. As long as it's off, all it
  asks for is refused: have it show something sensible then. Once it's on, look again.
- Look at it in light and in dark, wide and narrow, with nothing to show and with a lot.
- `agorable log <folder>` has what went wrong. `agorable extensions` says which ones there are, and what's wrong with them.
- What isn't yours is only text: `textContent`, never `innerHTML`.
- Set what a button or a form does before the page waits for anything, or somebody quick loses what they've just typed.
- Write its words the way the user would say them. Say in `what` what it's for, not how it's made.
- If something that's there already does what they want, tell them. If another extension is close to it, offer to change that
  one, and read it first.
