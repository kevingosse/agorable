// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// All that the window can ask for. What the user can do there, they can also ask an assistant for: so each of those says
// which tool an assistant has for it, or why it's only in the window. Something new has to say one or the other.

export interface Way {
    /** The tool that an assistant does the same with. */
    by?: string;
    /** Why it has none. */
    only?: string;
    /** The window gets an answer to that. */
    tells?: true;
}

export const WINDOW: Record<string, Way> = {
    // who's there
    hatch: { by: "hatch", tells: true },
    movesIn: { by: "hatch", tells: true },
    change: { by: "change" },
    handover: { by: "change", tells: true },
    letGo: { by: "remove" },
    memory: { only: "It reads and writes its memory by itself.", tells: true },
    leaves: { only: "It reads and writes its memory by itself, and can be asked what's in there.", tells: true },
    leaf: { only: "It reads and writes its memory by itself, and can be asked what's in there.", tells: true },
    foundFor: { by: "look_up", tells: true },
    bringNotes: { by: "change", tells: true },
    notesThere: { only: "An assistant can read what's in a folder by itself.", tells: true },
    noteThere: { only: "An assistant can read what's in a folder by itself.", tells: true },
    rename: { only: "An assistant can give a file another name by itself." },
    // rooms
    open: { by: "make_room", tells: true },
    changeRoom: { by: "change" },
    join: { by: "change" },
    leave: { by: "change" },
    closeRoom: { by: "remove" },
    draw: { by: "change", tells: true },
    // out on the desktop
    takeOut: { by: "change" },
    callBack: { by: "change" },
    // chats
    begins: { only: "Those are the user's words, to somebody new each time.", tells: true },
    getReady: { only: "The window says that so that a chat answers sooner." },
    changeChat: { by: "change" },
    dropChat: { by: "remove" },
    draft: { by: "hatch", tells: true },
    // the conversations of somebody
    chaptersOf: { by: "look_up", tells: true },
    renameChapter: { by: "change" },
    dropChapter: { by: "remove" },
    // what's said
    write: { only: "Those are the user's words. An assistant has its own: say, send." },
    speak: { only: "Those are the user's words. An assistant has its own: post." },
    clear: { by: "remove" },
    bringBack: { by: "change" },
    dropCleared: { by: "remove" },
    earlier: { by: "read_messages", tells: true },
    search: { by: "search", tells: true },
    part: { by: "search", tells: true },
    suits: { only: "It's for a line under the box, that says who has that job. An assistant knows who does what.", tells: true },
    finds: { only: "It's what extensions add to the search box. For an assistant they have tools.", tells: true },
    read: { only: "Only the user knows what they've read." },
    keepFile: { only: "An assistant has files already.", tells: true },
    // awake and asleep
    wake: { by: "wake" },
    callIn: { by: "wake" },
    rest: { by: "sleep" },
    stop: { by: "sleep" },
    interrupt: { only: "It stops a turn halfway. What an assistant can do is put another one to sleep." },
    again: { only: "It's about a message that didn't arrive: the user sees that, and nobody else." },
    // the user's part
    answer: { only: "An assistant can't say yes to itself." },
    signIn: { only: "Signing in is between the user and the program." },
    signsIn: { only: "Signing in is between the user and the program." },
    stopsSigning: { only: "Signing in is between the user and the program." },
    input: { only: "The terminal is shown to the user, and typed in by them." },
    size: { only: "It's the window that has a size." },
    snapshot: { by: "look_up", tells: true },
    // Agorable itself
    set: { by: "change" },
    look: { by: "look_up", tells: true },
    lookAround: { by: "look_up", tells: true },
    addProvider: { by: "change", tells: true },
    getProgram: { by: "change", tells: true },
    stopsGetting: { only: "It's about a download that the user is waiting for." },
    dropProvider: { by: "remove" },
    sourceAt: { only: "It's asked with the user's key, and that's for nobody else.", tells: true },
    keepSource: { by: "change", tells: true },
    dropSource: { by: "change" },
    startSource: { only: "An assistant can start a program by itself.", tells: true },
    keepServer: { by: "change", tells: true },
    dropServer: { by: "change" },
    askServer: { only: "An assistant hears how it went when it has added one, or changed something about it." },
    signInServer: { only: "Signing in is between the user and that server." },
    signOutServer: { only: "Signing in is between the user and that server." },
    stopServer: { only: "It's about something that the user is waiting for." },
    serversThere: { only: "An assistant can read what's in a folder by itself.", tells: true },
    serversFound: { by: "look_up", tells: true },
    bringServers: { by: "change", tells: true },
    looksInto: { by: "change", tells: true },
    listed: { by: "look_up", tells: true },
    addListed: { by: "change", tells: true },
    stopListed: { only: "It's about a download that the user is waiting for." },
    turnExtension: { by: "change" },
    againExtension: { by: "change" },
    apartExtension: { by: "change" },
    pageInRoom: { by: "change" },
    removeExtension: { by: "remove" },
    extensionDoes: { only: "That's how the page of an extension talks with it.", tells: true },
    extensionRow: { only: "It's a click on something that an extension shows." },
    extensionAsk: { only: "That's how the page of an extension talks with it.", tells: true },
};
