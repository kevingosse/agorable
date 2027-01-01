// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tools that every assistant has, whatever it runs on. They're the only way it has to be heard. A chat is read as it
// writes, so it only has those that do something in Agorable for the user.

import { MOODS } from "../shared/moods.ts";
import { DAYS } from "../shared/times.ts";
import type { Tool } from "./server.ts";

const text = { type: "string" }, tool = (name: string, description: string, properties: Record<string, unknown> = {}, required = Object.keys(properties)): Tool => ({ name, description, inputSchema: { type: "object", properties, required } });

const files = { type: "array", items: text, description: "Pictures or files to show with it: their full paths." };
const mood = { type: "string", enum: MOODS, description: "How you feel about what you say, if you do: it's on your face, next to it." };

export const TOOLS: Tool[] = [
    tool("say", "Say something to the user, in your own conversation with them. It's the only thing they hear from you there.", { text: { ...text, description: "What you say. Simple Markdown is fine." }, mood, files }, ["text"]),
    tool("post", "Post a message in one of your rooms, for everybody there, the user included. If somebody spoke since the last message you've read, it isn't posted, and you're shown what you missed.", {
        room: { ...text, description: "The id of the room." },
        last_seen: { type: "integer", description: "The number of the last message you've read in that room. 0 if nothing was ever said there." },
        text, mood, files,
    }, ["room", "last_seen", "text"]),
    tool("read_messages", "Read what was said in one of your rooms, for instance while you were asleep. What's said while you're awake is sent to you anyway.", {
        room: { ...text, description: 'The id of the room. Or "private", for what assistants have written to each other. That\'s only for the user, when they want to know: they\'re asked first.' },
        from: { type: "integer", description: "The number of the first message you want. Without it, you get the last ones." },
    }, ["room"]),
    tool("search", "Look for something that was said, by its words: in your conversation with the user and in your rooms. All the words have to be in the same message, in any order; put them between quotes if they come one after the other.", {
        words: { ...text, description: 'For instance: dentist, or "blue door".' },
        everywhere: { type: "boolean", description: "Also where you aren't: with the other assistants, in every room and in the user's chats. Only for the user, when they want that: they're asked first." },
    }, ["words"]),
    // (what isn't said here isn't thought of when it's picked, whatever the instructions say about rooms)
    tool("send", "Write to one other assistant, in private: nobody else gets it, but the user can read it. Not for what comes up in a room where you both are: that's asked and answered there, with post, so that the user and the others can follow. If it's asleep, it reads this when it wakes up.", { to: { ...text, description: "Its id or its name." }, text, files }, ["to", "text"]),
    tool("people", "Who's there: every assistant, whether it's awake, and which rooms you share."),
    tool("wake", "Wake another assistant up, with a first message that says what you need. If you aren't allowed to, the user is asked, and you're told what they said.", { who: { ...text, description: "Its id or its name." }, message: text }),
    tool("sleep", "Go to sleep, once this turn is over. Write down what you'll need first: you'll only remember what's in your memory.", {
        who: { ...text, description: "Another assistant's id, to put that one to sleep instead. The user is asked." },
        now: { type: "boolean", description: "For another one: at once, whatever it's doing." },
    }, []),
    // (what the user could change in the window: see deeds.ts)
    tool("look_up", "What can be changed in Agorable, and how it is now: an assistant's card (your own too), a room, an extension, or the settings. Without anything: what there is.", { what: { ...text, description: 'An id, "you", or "settings".' } }, []),
    tool("change", "Change a card (your own or another assistant's), a room, whether an extension is on, or Agorable's settings, when the user wants that. look_up says what each has, and which values.", {
        what: { ...text, description: 'An id, "you", or "settings".' },
        to: { type: "object", description: 'What changes, and into what. For instance {"personality": "Dry"}, {"out": true} to be out on the user\'s desktop, {"look": "dark"} or, for a room, {"add": ["boo"]}, or {"draw": "a beach at sunset"} to have a picture drawn behind it.', additionalProperties: true },
    }),
    tool("set_time", "Have something done at a set time, every day or on some of them: a reminder, a round in the morning. That wakes you up if you're asleep, and it's done late if the computer was off.", {
        what: { ...text, description: "What has to be done then, in a sentence, in the user's own words: they see it, and it's what you'll read then. Whatever else you'll need to know for it goes in your memory, now." },
        at: { ...text, description: 'By this computer\'s clock, as in "08:00" or "17:30".' },
        days: { type: "array", items: { type: "string", enum: DAYS }, description: "On those days. Without it: every day." },
        who: { ...text, description: "Another assistant's id, if it isn't for you." },
        id: { ...text, description: "To change one that's there already: its id. look_up has them." },
        remove: { type: "boolean", description: "Takes away the one with that id." },
    }, []),
    tool("hatch", "Make a new assistant for the user.", {
        name: { ...text, description: "18 characters at most." },
        job: { ...text, description: "What it's for, in a few words." },
        role: { ...text, description: "What it does, and what it never does: its instructions, written to it." },
        personality: text,
        folder: { ...text, description: "The folder it works on, as a full path. One where an assistant worked before Agorable goes here too, with the instructions it has there (CLAUDE.md, AGENTS.md…), and then ownMemory is true." },
        memory: { type: "array", items: text, description: "What it knows from the start: facts about the user, what they like, what was decided. Each in a sentence that makes sense on its own." },
        rooms: { type: "array", items: text, description: "The ids of the rooms it's in." },
        message: { ...text, description: "Wakes it up at once, with that from you to read." },
        more: { type: "object", description: "Anything else that's on a card. look_up with your own id has it all.", additionalProperties: true },
    }, ["name", "job", "role"]),
    tool("make_room", "Make a room for the user, with some of the assistants in it.", {
        name: text, about: { ...text, description: "What it's about, in a few words." }, members: { type: "array", items: text, description: "Their ids, yours too if you're in it." },
        more: { type: "object", description: "Its picture (scene, or draw to have one drawn from a few words), its colour, and how the user sees it (view): as a chat, as a place, or the way an extension shows it. look_up with a room's id has them all.", additionalProperties: true },
    }, ["name"]),
    tool("remove", "Let an assistant go, delete a room, remove an extension, or clear what was said. The user can still find it in the recycle bin.", {
        what: { ...text, description: 'Its id. Or "private", with only_messages: what assistants have written to each other.' }, only_messages: { type: "boolean", description: "Only what was said there, and nothing else." },
    }, ["what"]),
];

/** What they write to each other, as one of them would call it: no room, and nobody's conversation. */
export const isPrivate = (x: unknown): boolean => /^"?private( messages)?"?$/i.test(String(x ?? "").trim());

const FOR_CHATS = ["send", "search", "people", "wake", "look_up", "change", "set_time", "hatch", "make_room", "remove"];
/** Said by a chat, about itself. */
export const OFFER = tool("offer_to_stay", "Offers the user to go on with an assistant: it has a role and a personality, and it remembers what you were told here. It's shown under your answer, with a button, and it can only be said once in a chat.", {
    told: { ...text, description: "What they've told you that they'd have to say again. In English, to go after \"You've told me\": who's allergic to what, and how long you have in the evening." },
    next: { ...text, description: "When they'd need it again. In English, to go after \"the next time\": you wonder what's for dinner. Both are short: 20 words at most." },
});
export const CHAT_TOOLS: Tool[] = TOOLS.filter((t) => FOR_CHATS.includes(t.name)).map((t) => {
    if (t.name === "set_time") return { ...t, description: "Have an assistant do something at a set time, every day or on some of them: a reminder, a round in the morning. That wakes it up if it's asleep. With no assistant for it yet, hatch one first.", inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, who: { ...text, description: "The assistant that does it: its id." } }, required: ["who"] } };
    if (t.name === "search") return { ...t, description: "Look for something that the user or somebody else said, by its words. All the words have to be in the same message, in any order; put them between quotes if they come one after the other.", inputSchema: { ...t.inputSchema, properties: { ...t.inputSchema.properties, everywhere: { type: "boolean", description: "Not only in this chat: with the assistants, in the rooms and in the other chats too. The user is asked first." } } } };
    if (t.name === "send") return { ...t, description: "Write to an assistant. If it's asleep, it reads that when it wakes up." };
    if (t.name === "wake") return { ...t, description: "Wake an assistant up, with a first message that says what you need. The user is asked, and you're told what they said." };
    if (t.name === "look_up") return { ...t, description: "What can be changed in Agorable, and how it is now: an assistant's card, a room, an extension, this chat (\"you\"), the other chats (\"chats\"), or the settings. Without anything: what there is." };
    return t;
});
