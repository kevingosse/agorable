# Agorable

A desktop app where your AI assistants live, talk to you, and talk to each other. Each one has a job, a folder, a memory of
its own, and a face.

**This is a first version, for trying things out.** So far:

- It runs on what you choose, and nothing is set up before you do: [Claude Code](https://claude.com/claude-code) with a Claude plan, [Codex](https://learn.chatgpt.com/docs/codex/cli) with a ChatGPT plan, [Antigravity CLI](https://antigravity.google/docs/install?tab=cli) with a Google AI plan, [GitHub Copilot CLI](https://docs.github.com/en/copilot/how-tos/copilot-cli/set-up-copilot-cli/install-copilot-cli) with a Copilot plan, or [Grok Build](https://docs.x.ai/build/overview) with a Grok plan. The one that's on your computer is used, unmodified, and signed in by you. If it isn't there, Agorable downloads it from its maker and keeps it in its own folder, for itself only: it's kept up to date there, and deleted when you remove it. Each assistant and each chat can have another one, or another model.
- Or on a model of your own, with no plan at all: one that [Ollama](https://ollama.com) or [LM Studio](https://lmstudio.ai) runs on this computer, and then nothing that's said leaves it; or one of a service with an address and a key, such as [OpenRouter](https://openrouter.ai). Claude Code, Codex or GitHub Copilot CLI still does the work, and only asks that model. How far that goes depends on the model: one of 8 billion parameters does small jobs, and gets lost in bigger ones.
- Or on another program that speaks the [Agent Client Protocol](https://agentclientprotocol.com), such as Mistral Vibe, Goose, Kimi Code or Gemini CLI: pick it from the public list of them, right in Agorable, which is also where you update and remove it. What isn't in there, one of your assistants can add.
- Another model, or another program, in the middle of a conversation: it goes on with all that was said and done. What gets lost, and how much there is to read, is said before.
- Your MCP servers, in one place: paste what the website of one gives you, or bring over those that you have in Claude Code, Codex and the others. Sign in once, and say who has it. They keep it whatever program they run on, and no key is in a file where an assistant works. Those that a folder brings with it (`.mcp.json`) come on top.
- Chats, for what you ask in passing: a box, and what's answered is read while it's written (on Antigravity, a message at a time). They're in the list for the day, and found again after that.
- A chat that you've told things you'd have to say again the next time offers to go on as an assistant. You see what it would be and what it would remember, correct that, and it hatches.
- Assistants. Each one is awake or asleep, and starts from its memory when it wakes up. It stands on the box where you write to it, so you see what it's up to, and its face goes with what it says.
- Every conversation you've had with one is on its page. Click it and go on, also weeks later: it knows all that was said there. What you write on the page itself begins a new one.
- Rooms, where several of them talk, and you with them. Each one is seen as a chat, or as a place where they stand and speak in bubbles. What's behind them there can be drawn from a few words: "a greenhouse at night, with rain".
- The Agora, where all that they say to you comes together as it's said: as a chat, or as a place where those who are awake stand. And what's new from one of them is next to its name, when you point at it: there's no need to leave the conversation that you're in.
- What they write to each other in private is there for you to follow, all of it in one place.
- One box that finds or asks (Ctrl+K): an assistant, a room, a chat, or anything that was ever said, shown where it was said. What isn't found becomes a question.
- Out of the window, on your desktop: drag an assistant or a chat past the edge. It stays where you put it, and what it has to say is said over its head. Click it for a small conversation, drag it back to send it home. If you'd like that better than notifications, whoever has something to say comes out by itself, says it, and goes back in.
- Ctrl+Space asks anything, from any program. Other keys can do that, or none.
- What they ask permission for is asked in the window, and nothing is started in a folder of yours before you've said that you trust it. How much they ask is up to you, for all of them in the settings and for each on its card. By default, that's the auto mode of the program they run on: it decides by itself what's safe, and blocks the rest.
- Pictures and files, given to them or shown by them. A picture opens right there, as large as it fits, and from there in your own viewer.
- What you can do in the window, you can ask an assistant for: "tell me every weekday at half past seven which plants need water", "I'd like somebody for the taxes". What matters is shown to you first, and you say yes or no.
- Something to do at a set time, every morning or on Fridays: an assistant wakes up for it. If the computer was off by then, it's done once it's on again.
- Agorable stays next to the clock when its window is closed. Whoever is awake goes on while it's updated or restarted, and for a few minutes when it has crashed. Only quitting it stops them, and the next time they go on where they were.
- The `agorable` command, for your own scripts.
- Extensions: a page of your own in a tab, in its own window or beside what's said in a room, something to see at a glance, in the window or next to the clock, a panel beside a conversation, another way to see a room, a line above the box, rows in the list, more that the search finds, another look, new mascots and places for rooms, new things that assistants can do, answers that are drawn instead of told. You ask an assistant for it, it makes it, and nothing is on before you've seen what it wants and said yes.
- One that you had before, in a folder with instructions (a `CLAUDE.md`, an `AGENTS.md`) and a memory of its own, moves in. What Claude Code or Grok has learned about a folder comes along if you want that, for a new one too: you can look through it first.
- Several Agorables on one computer, each with its own folder, name and owl.
- The terminal behind each one that works in one (Claude Code and Antigravity do), in its "..." menu.

Codex still has to be tried with a real plan. [The backlog](BACKLOG.md) says what else was tried, and what wasn't.

## Try it

You need [Node](https://nodejs.org) 24 or later. The first thing it asks is what you use, of the programs above, and "Providers",
in the settings and in the menu of models, is where that's changed. If you don't have that program yet, it's downloaded. If nobody's
signed in there, that comes next, in the terminal of that program, right in the window.

```
npm install
npm start
```

`npm run package` makes an installer for Windows, or a package for macOS or Linux, in `release`. Each one is made on the system
that it's for. They aren't signed, so the system warns about them the first time.

On Windows, nobody has to stop working for a newer version: run its installer, and they go on meanwhile.
`Agorable-<version>-windows-x64.exe /S --force-run` does that without a word and opens Agorable again, so an assistant can do
it too (in Git Bash it's `//S`). If it was started with `npm start`, it's `npm run build` and then `agorable restart`.

It was only tried on Windows so far. It's meant to work on macOS and Linux too, but nobody has checked.

Everything is in one folder, `agorable`, in your home folder: plain files, laid out as `src/core/home.ts` says. It stays there
when you take Agorable off your computer. If something goes wrong in Agorable itself, `problems.txt` in there says what it was.

The settings can open another Agorable next to it, with a folder of its own. So does `AGORABLE_HOME`, or
`npm start -- --home=<folder>`, for a folder that's somewhere else.

## From a script

The settings have a switch for the `agorable` command. Once it's on, any terminal has it:

```
agorable post garden "The build is green" --as Build
agorable wake obol "The invoices are in" --as Post --read
agorable follow --rooms all --as Logbook
```

`agorable help` has the rest. A program speaks under a name of its own, and nobody takes it for you. In an assistant's own
terminal, the same command speaks as that assistant. What a script didn't write itself goes in through the standard input,
where no terminal takes part of it for a command: `git log -1 --format=%s | agorable post garden - --as Build`.

## Add something to it

Ask one of your assistants, or in a chat, in your own words: they know how it's done. "New extension", in the
settings under "Extensions", shows all the places where something can go. An extension is a folder in `extensions`, in
Agorable's own folder, with a small file that says what it adds and what it needs. It's loaded as soon as it's saved. Its
pages run apart from the window and from each other, and can only do what you agreed to; its program, if it has one, runs as
you do, and that's said too. [The guide](resources/extension/GUIDE.md) has everything, and [another one](resources/extension/MASCOTS.md)
says how a mascot is drawn: a fox, from its ears to its tail.

## Work on it

| | |
|---|---|
| `src/core` | Who's there, who's awake, what's said. It knows nothing about Electron, or about windows |
| `src/host` | The process that holds the terminals, and the programs without one. It's still there while Agorable is replaced |
| `src/app` | The Electron app: its window, and what that window may ask for |
| `src/ui` | What's in the window |
| `resources` | What comes with the app: the `agorable` command, and what extensions are made with |

```
npm run check          the types
npm test               the core, with stand-ins for the programs that assistants run on
npm run test:window    the whole app, with the same stand-ins
```

## License

[Mozilla Public License 2.0](LICENSE). The fonts in `src/ui/fonts` are under the SIL Open Font License. The way the mascots
move follows [ClaudeAnimationBase](https://github.com/JohnHeibel/ClaudeAnimationBase) by John Heibel (MIT).
