// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The "agorable" command. For now it only has one use: the first hook of a session says hello with it, because that one
// can't be sent over HTTP. It brings the address of the session's inbox, that only its hooks know.
"use strict";

const { AGORABLE_URL: url, AGORABLE_KEY: key, CLAUDE_CODE_MESSAGING_SOCKET: inbox, CLAUDE_CODE_MESSAGING_TOKEN: token } = process.env;

if (process.argv[2] !== "hello" || !url || !key) {
    console.error("This command is for the assistants that run in Agorable.");
    process.exit(1);
}
let body = "";
process.stdin.on("data", (d) => { body += d; }).on("end", () => {
    let what = {};
    try { what = JSON.parse(body); } catch { /* the address is all that matters */ }
    const req = require("node:http").request(`${url}/hook/SessionStart`, { method: "POST", headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" } }, (res) => res.resume());
    // (whatever goes wrong here must not stop the session)
    req.on("error", () => {});
    req.end(JSON.stringify({ ...what, inbox, token }));
});
