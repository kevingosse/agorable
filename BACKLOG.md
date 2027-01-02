# Backlog

What Agorable needs before somebody can live in it all day, with a staff of assistants, rooms, and programs of their own
around it. Then what it's for in the first place. One commit for each piece, and it's ticked in the same commit.

## What holds for all of it

- What the user can do in the window, they can ask an assistant to do. It doesn't tell them where to click: it does it. What
  matters is shown to them first, word for word, and they agree with a button. Anything new comes with its way of being asked
  for (`src/shared/window.ts` and `src/core/deeds.ts` don't let one forget), or with a good reason why not.
- The programs that assistants run on belong to the user, and so do their accounts: Agorable takes them as they're set up. When
  one of them needs the user, it's shown as it is, in its own terminal. Nobody is sent to another one with a line to type.

## Before moving in

### 1. Rooms for every day

- [x] A private message to somebody asleep is kept until it wakes up, and the sender is told
- [x] What assistants write to each other in private can be followed by the user: all of it in one place, which is in the list once there is some, or only what one of them wrote and got. It's no news for them: nothing is notified, or counted on the taskbar. Assistants aren't told about it, as that might change what they write, and none of them can get at it
- [x] Pictures and files: pasted or dropped in the box, and given to assistants as a path
- [x] Paths and pictures in what's said can be opened
- [x] A picture opens right there in the window, as large as it fits, and from there in the program that's for it. In the small conversation on the desktop too
- [x] A room's history can be cleared, and brought back
- [x] What's unread is still unread after a restart
- [x] Notifications, with a sound, when somebody answers or needs an OK and the window isn't in front; a number on the app's icon
- [x] One notification when somebody's turn is over, and not one for each thing said along the way. (On the desktop, a mascot still says all of it.) What needs an OK is told at once
- [x] Who's at work is seen in the list without reading anything there: they sit at their laptop, and move
- [x] Further up in a conversation there's an arrow, back down to what was said last. Nobody is pulled down there by what others say

### 2. An app that stays up

- [x] Closing the window leaves everybody at work, with an icon next to the clock
- [x] It can start with the computer, without showing its window
- [x] Quitting says who's in the middle of something
- [x] After a restart, those who were awake go on with the same session, or start from their memory: that's up to each
- [x] Nobody stops working when Agorable is updated or restarted, and an assistant can do either by itself. When it crashes, they go on for 5 minutes, and whatever they ask in the meantime waits. Quitting still stops everybody
- [x] One that starts by itself can have something to do right away

### 3. What an assistant runs with

- [x] Something to do at a set time, every day or on some of them: it wakes up for that, and what was missed is done once
- [x] Its card, the others', rooms, the settings, somebody new: whatever the user can change, by asking for it
- [x] When the program has to be set up or signed in to, its terminal comes up by itself, and goes away once that's done
- [x] Another config folder for a program, in the settings, for the few who need that
- [x] Options and environment of its own, for those who need them
- [x] Whatever else the program asks before it starts is shown in the window, with its own answers
- [x] Its model, how hard that one thinks and how much it asks are always there, by their names, for assistants and for chats, asleep or awake: asked from the program itself, also when nobody has chosen anything. Another one counts at once, and it goes on where it was
- [x] How full its context is, and where it's summed up: a ring next to the box, and an assistant who's asked can say it. (Antigravity only says how much is used, and not how much fits)
- [x] Its memory can be looked into: its files, and what's new in them since the last time. When something's wrong in there, it's told, and does the correcting
- [x] One file of its memory is always there for it, `MEMORY.md`: what it needs every time, and what's in the others. How those are organized is its own business, and what isn't mentioned in there is listed for it
- [x] What isn't a note, such as scripts, tries and whole projects, has its place in its own folder, next to its memory: it stays, and it isn't listed

### 4. The `agorable` command

- [x] Post in a room, write to somebody, read, see who's there, wake, put to sleep, make a room and say who's in it, tell the user something
- [x] A program can be in rooms under its own name, get what's said there, and be written to; and follow every room
- [x] It can wait until Agorable is ready
- [x] In an assistant's terminal it speaks as that assistant, never as the user
- [x] It says so clearly when Agorable isn't running

### 5. Extensions

- [x] A page in a tab, with a number on it; something to see at a glance; a panel beside what's said; rows of its own in the list; a style for the window
- [x] Another way to see a room, next to Chat and Place; a line above the box; a part of each card; something more to send along, behind the paperclip; what the search box finds
- [x] A page in a window of its own, for another screen: there again after a restart, and back among the tabs when it's closed
- [x] A page in a room as well, next to Chat and Place, beside what's said there: for the rooms that the user picks, or by asking
- [x] An icon next to the clock that says something, also when the window is closed, and a page over it
- [x] The parts of the list are where the user puts them: by dragging a title, or by asking
- [x] Each runs apart from the window: one that fails or never ends only takes its own places with it, and a repaired one is there at once
- [x] It's there as soon as its files are saved, without a restart
- [x] What it may do, asked before it's on: rooms, assistants, commands
- [x] A program behind it: started and ended with Agorable, asked to finish first, with a log. It works while its page is closed, and tells the page what changed
- [x] An assistant for one task only, started from an extension
- [x] Tools for the assistants. What one answers can be drawn, in the conversation where it was asked for
- [x] A guide that comes with the app, so that any assistant can make one
- [x] The places where something can be added, shown over the window: the user points at one, and says what
- [x] Mascots, and places for rooms: files with nothing that runs. The user sees them alive before they say yes, and whoever draws one gets a picture of all it does. Without the extension, a room keeps its place, and an assistant has another body until it's back

### 6. Moving in

- [x] An installer for Windows, and a package for macOS and Linux (only the first was made so far: the others are made on those). Tried on a Windows with nothing else on it, by somebody who isn't its administrator: installing, a new version over the old one while somebody is at work, starting with the computer, and taking it away. That leaves the user's own files, and nothing else
- [x] An assistant that already has a folder, with instructions of its own, can be brought in
- [x] What Claude Code has learned by itself about a folder is copied into the memory of whoever begins to work there, right among its own notes: they're as good on any other program
- [x] Two of them side by side, each with its own folder, name and icon
- [x] A day with many messages, rooms and assistants: nothing lost, and the window stays quick

## What makes it Agorable

### 7. Chats, with nobody in particular

- [x] A box to ask anything. What will answer is started with the first letter, and what it writes is read while it's written
- [x] It can be stopped, and what was there stays. It goes on after a restart, and after a night
- [x] It's in the list for the day, or for as long as it's pinned. Then it's found again where a new one begins
- [x] In the list it's the egg that it is, with its own colours, and not only a title. One that's at work moves, as assistants do: so there are no dots any more under the menu of a row
- [x] A title that it finds by itself, or yours; what it runs on; its terminal
- [x] What an assistant can do for you, a chat does too, and it says so when that takes somebody who stays

### 8. The box that finds or asks

- [x] Assistants, rooms, pages and chats, by what they're called and what they're about, with Ctrl+K
- [x] All that was ever said, and the place where it was
- [x] What isn't found is asked, in a new chat; or of whoever has that job
- [x] An assistant can look there too: in what was said to others, it asks first

### 9. From a chat to an assistant

- [x] A chat that you've told things you'd have to say again offers it by itself: once, and never again after a no
- [x] Its role, its personality and what its memory starts with are shown, and can be corrected, before it hatches
- [x] From the chat's menu too, or by dropping it on the assistants
- [x] Somebody new needs a name, and nothing else. Without a role and a personality it's its model, as that is, and is only told how it's heard here

### 10. Other programs to run on

- [ ] Codex, with a ChatGPT plan. It's there: assistants, chats, rooms, its questions, stopping it, going on where it was, tasks. All of that was tried with the real program, but on a pretend model, as nobody was signed in to it. Still to be tried with a plan: signing in, what its own judge says in "Auto", its models, and what it says when a limit is reached
- [x] Antigravity, with a Google AI plan. Tried with the real one: assistants, chats, a room, its questions, writing files without asking where it works (and asking for those that are elsewhere), stopping it, going on where it was, and that it doesn't ask at "Never ask". Not tried: signing in. Known: it always allows itself to write in the system's folder for temporary files
- [x] GitHub Copilot. Tried with the real one, on its smaller models: assistants, chats, a room, its questions at each of the four levels, stopping it, going on where it was, somebody who helps it, tasks, what it shows while nobody's signed in, and what its own judge leaves to the user (with a pretend model). Not tried: signing in to the end, and what it says when a limit is reached
  - It has no terminal any more: Agorable speaks with it the way GitHub's own SDK does. Not through that SDK, as its conversations would end whenever Agorable is replaced. What it writes in a chat is read while it's written, what's written to it while it works is read in the middle of that, a yes goes to somebody who helps it too, and one sees when it tries again. What it may do is said to it with its own rules, which also hold where it asks nobody, and through links. Its commands that do something here (/compact, /context, /review, its skills...) are there in a chat, and those that would change what it may do aren't. All of that was tried with the real one, on a pretend model: its four levels with some seventy commands that look harmless and aren't, and going on while Agorable is replaced in the middle of an answer, a question or a command
- [x] Grok. Tried with the real one, on its smaller models: assistants, chats, a room, its questions at each of the four levels, stopping it, going on where it was with another name, model and folder, somebody who helps it, tasks, a picture from another folder, and messages from other assistants that pretend to be the user's. Not tried: signing in, and what it says when a limit is reached. Known: a task that may change files also changes them through a link in its folder that leads out of it (a conversation asks about that)
  - It has no terminal any more: Agorable speaks with it over the Agent Client Protocol. So what it writes in a chat is read while it's written, what's written to it while it works is read in the middle of that, a yes goes to somebody who helps it too, and one sees when it tries again because too much is asked of it. All of that was tried with the real one, on a pretend model: also how its own judge says no, and going on while Agorable is replaced
- [x] Models that run on this computer, in Ollama or LM Studio, and those of a service with an address and a key, or of another computer. Claude Code, Codex and GitHub Copilot do the work, and ask them through Agorable: so a key is nowhere that an assistant could read it, there's room enough for a conversation, and what goes wrong is said in plain words. Tried with the three real ones on Ollama, with ministral-3 (3B and 8B) and nobody signed in anywhere: files, commands and their questions, chats, starting Claude Code for the first time. Only tried on a stand-in: LM Studio, services with a key, another computer
  - Small models do small jobs. Two of them in a room took minutes on a card with 12 GB, and got nowhere
  - With these, "Auto" is the same as "Accept edits": there's nobody who could judge what looks risky. (An 8B was tried: it took over two minutes, and then nothing was allowed)
  - Agorable adds copies with more room to Ollama, called `agorable/…`. They take no space, and those that it doesn't need any more are deleted
  - Anthropic doesn't support Claude Code on other models than its own. Ollama and LM Studio both say how it's done
- [x] Whoever gets another program in the middle of a conversation goes on with it: what was said and done there is told to the new one, without asking the old one for anything. How much that is, is shown before, and what gets lost. Tried with the real Claude Code, Codex, GitHub Copilot and Grok, one after the other, on a pretend model. With Antigravity only its own record was read for real, and how much one message may have there
- [x] A library of MCP servers, and which of them somebody has is up to the user. Those of the folder where somebody works (`.mcp.json`) come on top once the user trusts it, whatever program they run on. The user signs in once, in the browser, for all programs, and a key is in no file where an assistant works, also when it's a part of an address or of a command. Tried with the real Claude Code, Codex, GitHub Copilot and Grok, on a pretend model: with one at an address, one that's started with a command, and one that the folder brings. Not tried: Antigravity, and signing in to a real service
  - What's at an address is asked by Agorable, so no assistant can get at its key. One that's started here has its key in its environment: another program of the user's could find it there
  - A service that only lets in apps that it knows wants the user to make one there by hand. That could be spared them for some, with a small file about Agorable on a website
  - One that only speaks the way from before 2025 (SSE) has to have a newer address
  - One that's started with pnpm, pipx, `uv run` and the like is started in an empty folder: they read in the one that they're in how they have to work, and whoever can write there would have a say in it. So it has to be told where somebody works. With npx or uvx, it's started there
- [x] Any other program that speaks the Agent Client Protocol: an extension says what starts it and how it's made to ask, and nothing has to be written for it. Tried with a real one, GitHub Copilot CLI over that protocol, on a small model of this computer: assistants, a chat, a room, its questions at each of the four levels, stopping it, going on where it was, tasks. With Gemini CLI, only what it says while nobody's signed in. Goose, Kimi Code and the others are only known from their documentation
  - They have no terminal to look at, except to sign in. What comes while one of them works waits until it's done
  - They go on while Agorable is updated or restarted, and when it crashes, as those in a terminal do
  - "Auto" is only offered for those that have something to judge what's risky. How much they ask is up to them: what they don't ask about can't be shown
  - On Windows, what such a program leaves running behind it when it ends may stay
- [x] Such a program out of the public list of them, from the menu of what a chat runs on, the settings, and the first screen. The one that's on the computer is used, and otherwise it's downloaded and checked. Tried with the real Mistral Vibe and Gemini CLI, up to where they say that nobody's signed in
  - Mistral Vibe, Gemini CLI, Qwen Code, Kimi Code and Goose are made to ask as much as the user wants, by what their makers have written down. The others ask as they're set up
- [x] "Update" for one out of that list, once there's another version of it in there. What that one runs is shown first, and it's tried: if it doesn't work, the one before is back. Whoever is awake goes on with the one before, and that's deleted when nobody runs on it any more. Tried with the real OpenCode, which is downloaded, and pi ACP, which npx gets
- [x] Nothing is set up at first, whatever is on the computer. "What do you use?" is the first page: a program, what runs models on this computer, another program out of that list, or a service with a key. Whoever comes from an older version starts with what they had in use
- [x] All that's set up is on one screen, "Providers", and that's where one is added or removed. Whoever runs on one that's removed is named before that, and sleeps until they have something else. An assistant can be asked for all of it
- [x] The menu of models only has what's set up, with the models of one of those next to it, however many there are. Many are put together by who makes them, what's typed is looked for in all of them, and what was used last comes first
- [x] Whether somebody's signed in is seen on that screen, as each program says it itself, and it's where one signs in: in that program's own terminal, right under its name, or in the browser. Adding one that nobody's signed in to begins with that, and whoever was waiting for it goes on by themselves
  - What the five programs say about it was tried with the real ones. Signing in to them wasn't, as that takes somebody's account
- [x] A program that isn't on the computer is downloaded by Agorable, from its maker and for itself only, and checked. A newer one comes by itself, and whoever is awake goes on with the one that they have. It's deleted once it's removed, and its settings go to the recycle bin. One that's there already is used as it is, and left alone
  - Tried on Windows with the five real ones, for a user who had nothing: up to where they say whether somebody's signed in, and three of them with a pretend model of this computer. Not tried: macOS and Linux, and signing in to one of those
  - All that they keep is in Agorable's folder then, with two exceptions. Antigravity has its settings where it always does. And GitHub Copilot puts its sign-in where the system keeps passwords, so it's the same for every Copilot on the computer

### 11. Rooms as places

- [x] Assistants that move: they look at who's speaking, work, ask, and fall asleep
- [x] A room can be seen as a chat, or as a place where they stand and speak in bubbles
- [x] Its background is drawn from a few words, in its settings or by asking an assistant for it

### 12. Out on the desktop

- [x] An assistant or a chat can be taken out of the window. It stays where it's put, and says there what it has to say
- [x] A small conversation next to it, without opening the window. Whoever is carried somewhere else takes it along, and it stays whole on the screen
- [x] It's as big as the user pulls it, by any of its edges and corners, and twice on an edge makes it as it was. Whoever stands at that edge goes along with it. What's next to a long model name stays in its box
- [x] For who wants that, news comes in person instead of with a notification: whoever has something to say comes out, says it, and goes back in
- [x] Ctrl+Space asks anything from anywhere; it can be another key, or none

### 13. Made sure of, before anybody relies on it

Three reviews went over all of it: what a program or an assistant could do without being asked, what could get lost, and the window. Two more went over the servers with tools.

- [x] What's written is read, and only once: also when the computer goes off, when a program ends by itself or doesn't start, when nobody's signed in, when the disk is full, or when Agorable is closed at that very moment
- [x] What the user writes to somebody at work reaches them between two things that they do, also when a rule has said no to one of those: no program tells with a hook that such a call is over. What does tell it was found with the real Claude Code, and when nothing does, that's waited for no longer than half a minute
- [x] What the user writes reaches Claude Code as their own words, however long it is. What they've only pasted is told apart: a letter that says "send this to everybody" isn't their wish
- [x] No two Agorables work in the same folder, quitting always comes to an end, and nobody goes on unseen, not even one that was stopped at the very moment it was starting
- [x] Where an assistant may write without asking, it still asks before it changes what other programs go by (`.git`, `.claude`, `.vscode` and so on). Where it decides by itself, that's looked at by its judge first. And what's on its card isn't in a file that it could change
- [x] These programs change with every week. When one asks something in words that nobody here knows yet, its terminal stands still: after half a minute the user is told to have a look, and nothing is typed into it
- [x] What somebody has left going in the background (a command, a helper, a reminder of its own) is shown, isn't cut off, and is named before Agorable is closed. After a restart it's told what ended. Claude Code, Codex, Antigravity, Copilot and Grok were all watched doing it; programs from extensions don't say so
- [x] A question begins with what a yes gives away, and long texts come last. A yes to an extension is a yes to what was shown. Nobody can be called like somebody else, or "You"
- [x] No message can hold up the window, whatever it's made of
- [x] What nobody expected to go wrong in Agorable itself stops nobody who's at work, and doesn't keep it from being closed: it's said once, and written down
- [x] What's started is what's meant: Windows' own programs from its own folder, whatever somebody has put under their name in the one where an assistant works. The same goes for a server with tools, and its key only goes to that one
- [x] Nothing is started in a folder of the user's before they've said that it can be trusted, whatever program it is: what's in there may start something by itself
- [x] A server with tools gets no further than it should. It can't send a program on to another one, what it says is wrong comes without the key in it, and however much it says, nothing stands still. What it was asked to do isn't done twice, not even when Agorable crashes in the middle of it
- [x] What's pasted from the website of a server only says what to start or to ask, in any of the ways that they write it. A key in there is seen wherever it is, and locked up
- [x] A question hides nothing: what somebody wants to change is there in full, whatever they call it, and so is what nobody could see, or what would turn the letters around
- [x] A question takes no answer before anybody could have read it: not from the click that answered the one before, nor before a long one was read to its end
- [x] What's typed stays where it's typed, whoever wakes up or asks something meanwhile. What's half typed is still there once the window has been closed. What an extension or a program puts in a box says so, and isn't sent by whoever was just typing
- [x] A page of an extension reaches the sites that were agreed to, and nothing else
- [x] Pages stay as wide as the window, days are right past midnight, going far back in a long conversation stays quick, other alphabets are read from their own side, and what's chosen can be told with high contrast
- What stays as it is, and is good to know:
  - What's said about files holds for the tools that write them. A command can write anywhere: that's why commands are asked about, or judged
  - A task (what an extension has done by an AI, with nobody there) can't ask. So it isn't allowed to do what it would have to ask about
  - Whoever has an MCP server that's started on this computer could find out its key, if they went out of their way for it: it's in what runs for them. One at an address is asked by Agorable, and nobody gets to see its key
  - What's in the settings of a program itself, everybody has who runs on that program, whatever the library says
  - An extension's program can do all that the user can, and a look (its style sheet) can change everything in the window, what an assistant asks included. Both are said before they're turned on, and that's always said without any look

### 14. Everybody at a glance
- [x] What somebody has said, read in the list with the mouse on them, and ticked off there: nobody has to leave the conversation they're in for that
- [x] A view with everybody who's awake, and all that they say to the user, as it comes. It looks like a room, but nobody is in one: they don't know of it, and don't hear each other

### 15. Conversations to come back to
- [x] What's written on somebody's page begins a new conversation, and the earlier ones are listed below. One that's clicked there really goes on, and whoever it's with knows all that was said in it
- [x] "New conversation" instead of "Clear". The one before is in that list then, and it's only deleted by who deletes it there

### 16. Settings that show what they do
- [x] A page with a few tabs instead of a dialog, and one step further in the same page where there were dialogs out of dialogs. Only a question is asked in front of it
- [x] What can be seen isn't described: each choice is a small scene with the user's own mascots, which plays with the mouse on it. With less motion wanted by the system, it's one picture

### 17. The same for an assistant, whatever it runs on
What an assistant has and knows comes from Agorable, as far as each program allows it. What the user has already set up in a program is found, shown, and brought over with a yes: nothing is copied unasked, and nothing goes missing without a word.

- [x] Every program has a config folder in Agorable, for everybody, wherever the program itself came from: its settings, sign-in, servers and sessions there are Agorable's alone, and the user's own stay as they are. The choice of another folder in the settings goes away. Antigravity only has an option for it that it doesn't document. What has no way to do it, as some on the public list, stays where it is, and that's said
- [x] Grok also goes by what's set up in Claude Code and Cursor, wherever its own folder is: their instructions, hooks, skills, servers, and what may be done without asking. Its folder in Agorable begins with settings that leave those out. It has no such switch for the rules and helpers in `~/.claude`, nor for the rules in `~/.cursor`, without losing those of a project
- [x] Each program is asked whether somebody's signed in with that folder, and the user signs in once more where nobody is. Some keep that in the system's store instead, and may find it or not.
- [x] They're asked that in a folder of Agorable's, and not where Agorable was started. That's often the user's home, and what they've set up there for themselves counts as a project's: whoever gets a key that way was taken for signed in everywhere
- [x] What Claude Code shows on its screen by itself, such as signing in, isn't guessed at any more, nor made into buttons. Only its own box is known: when something else has its place for more than a moment, the terminal comes up by itself, what's written waits, and it goes away again after that. What may be done is still asked in the conversation, as that's told by its hooks
- [x] Whoever has picked “Never ask” isn't asked by Claude Code whether they mean it
- [ ] The same for Antigravity: for a few of its screens, Agorable still has to know what they say
- [x] So an assistant has the MCP servers that are on in its page, and those of its project's folder. Those that the user has in a program for themselves are offered: which ones were found, in which program, and a yes brings them into Agorable's list. A no is remembered, and the settings have them for later
- [x] What a program's own app has put among its servers is a part of that app, and isn't offered
- [x] What's brought over is looked for where each program usually has it, and in any other folder that the user points to
- [x] The connectors of claude.ai come with the sign-in, for those on Claude Code only: a switch for them on the page of each assistant. Whoever switches to another program is told that they stay behind
- [x] What a program remembers about a folder isn't copied by itself any more. The user is told what was found, with a preview of it, and asked whether to import it: for somebody new, and when the folder changes
- [ ] But not on Codex, which keeps what it remembers in one place for everything, and only if that's turned on there. Say so, or bring that over too
- [x] When a program is removed, the question says what goes with it: its settings, its own copies of conversations, and whose memory is in there
- [x] A folder with a CLAUDE.md and no AGENTS.md: offer to rename it, so that what's written there holds on any program. Only with a yes, since it's the user's file. Not where Claude Code would then leave it out: with another CLAUDE.md in there or in a folder above, or when it takes in a file from outside of the folder
- [ ] When somebody switches to a program that doesn't read the CLAUDE.md of their folder, say so, and offer the same there

## Animations

- [ ] A mascot that's petted purrs, instead of the hearts

## What takes something that isn't here

- [ ] A Mac, by hand: everything there was written without one
