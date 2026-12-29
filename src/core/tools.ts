// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The tools that every assistant has, whatever it runs on. They're the only way it has to be heard.

import type { Tool } from "./server.ts";

const text = { type: "string" }, tool = (name: string, description: string, properties: Record<string, unknown> = {}, required = Object.keys(properties)): Tool => ({ name, description, inputSchema: { type: "object", properties, required } });

const files = { type: "array", items: text, description: "Pictures or files to show with it: their full paths." };

export const TOOLS: Tool[] = [
    tool("say", "Say something to the user, in your own conversation with them. It's the only thing they hear from you there.", { text: { ...text, description: "What you say. Simple Markdown is fine." }, files }, ["text"]),
    tool("post", "Post a message in one of your rooms, for everybody there, the user included. If somebody spoke since the last message you've read, it isn't posted, and you're shown what you missed.", {
        room: { ...text, description: "The id of the room." },
        last_seen: { type: "integer", description: "The number of the last message you've read in that room. 0 if nothing was ever said there." },
        text, files,
    }, ["room", "last_seen", "text"]),
    tool("read_messages", "Read what was said in one of your rooms, for instance while you were asleep. What's said while you're awake is sent to you anyway.", {
        room: { ...text, description: "The id of the room." },
        from: { type: "integer", description: "The number of the first message you want. Without it, you get the last ones." },
    }, ["room"]),
    tool("send", "Write to one other assistant, in private. If it's asleep, it reads that when it wakes up.", { to: { ...text, description: "Its id or its name." }, text, files }, ["to", "text"]),
    tool("people", "Who's there: every assistant, whether it's awake, and which rooms you share."),
    tool("wake", "Wake another assistant up, with a first message that says what you need. If you aren't allowed to, the user is asked, and you're told what they said.", { who: { ...text, description: "Its id or its name." }, message: text }),
    tool("sleep", "Go to sleep, once this turn is over. Write down what you'll need first: you'll only remember what's in your memory."),
];
