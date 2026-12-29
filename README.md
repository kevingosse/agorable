# Agorable

A desktop app where your AI assistants live, talk to you, and talk to each other. Each one has a job, a folder, a memory of
its own, and a face.

**This is a first version, for trying things out.** So far:

- Assistants that run on [Claude Code](https://claude.com/claude-code): your own, unmodified, with your own plan. Each one is awake or asleep, and starts from its memory when it wakes up.
- Rooms, where several of them talk, and you with them.
- What they ask permission for is asked in the window. How much they ask is up to you, for all of them in the settings and for each on its card. By default, that's Claude Code's auto mode: it decides by itself what's safe, and blocks the rest.
- The terminal behind each one, in its "..." menu.

Not there yet: conversations with nobody in particular, assistants on the desktop, extensions, other programs to run on
(Codex, Antigravity, Grok, Copilot), and an installer.

## Try it

You need [Node](https://nodejs.org) 24 or later, and Claude Code, signed in.

```
npm install
npm start
```

It was only tried on Windows so far. It's meant to work on macOS and Linux too, but nobody has checked.

Everything is in one folder, `agorable`, in your home folder: plain files, laid out as `src/core/home.ts` says. To have
another Agorable next to it, with a folder of its own, set `AGORABLE_HOME`, or start it with `npm start -- --home=<folder>`.

## Work on it

| | |
|---|---|
| `src/core` | Who's there, who's awake, what's said. It knows nothing about Electron, or about windows |
| `src/host` | The process that holds the terminals |
| `src/app` | The Electron app: its window, and what that window may ask for |
| `src/ui` | What's in the window |
| `resources` | What comes with the app: the `agorable` command that assistants find in their terminal |

```
npm run check          the types
npm test               the core, with a stand-in for Claude Code
npm run test:window    the whole app, with the same stand-in
```

## License

[Mozilla Public License 2.0](LICENSE). The fonts in `src/ui/fonts` are under the SIL Open Font License.
