// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// What a page of an extension has to reach Agorable with: `agorable`. The page is in a frame of its own, and this only sends
// messages to the window around it, that knows what the user has agreed to. GUIDE.md says what each of these does.
"use strict";
window.agorable = (() => {
    const waiting = new Map(), ears = new Map(), root = document.documentElement, which = Math.random().toString(36).slice(2);
    let n = 0, typed = false;
    const post = (what) => parent.postMessage({ agorable: 1, ...what }, "app://agorable");
    const does = (what, args = {}) => new Promise((done, fail) => { const id = ++n; waiting.set(id, { done, fail }); post({ id, do: what, args }); });
    // Something was kept, by the program or by another page: maybe this same one, where it's shown as well. One that doesn't follow
    // that would go on showing what isn't so any more, and keep it again over what's new: once the user has changed something there,
    // it begins again. But not with something in it that they've typed, and that went nowhere yet.
    const stored = ({ by, hand, ...data }) => { if (by === which) return; if (ears.get("stored")?.size) emit("stored", data); else if (hand && !typed) location.reload(); };
    addEventListener("input", (e) => { if (e.isTrusted) typed = true; }, true);
    const emit = (event, data) => { for (const fn of [...(ears.get(event) ?? [])]) try { fn(data); } catch (err) { wrong(err); } };
    const wrong = (err) => { console.error(err); post({ do: "log", args: { text: `${api.me.place}: ${(err && (err.stack || err.message)) || err}` } }); };

    const api = {
        /** id, name, place (page, view, glance, panel, line, card, attach, clock, popover, answer), look (light, dark), where: the conversation
         *  that's shown, who: whose card it's on, row: the one of its rows that was clicked last, in the list or in the search, and
         *  data: what an answer is drawn from. */
        me: { id: location.host, name: "", place: "", look: "light", where: null, who: null, row: null, data: null },
        ready: null,
        on(event, fn) { if (!ears.has(event)) ears.set(event, new Set()); ears.get(event).add(fn); return () => ears.get(event).delete(fn); },
        /** Asks its own program. */
        ask: (what, data) => { typed = false; return does("ask", { what, data }); },
        store: { get: (key, otherwise = null) => does("store.get", { key }).then((v) => v ?? otherwise), set: (key, value) => { typed = false; return does("store.set", { key, value, by: which, hand: !!navigator.userActivation?.isActive }); } },
        people: () => does("people"),
        rooms: () => does("rooms"),
        read: (room, more = {}) => does("read", { room, ...more }).then((r) => r.messages),
        talk: (who, more = {}) => does("talk", { who, ...more }).then((r) => r.messages),
        post: (room, text, more = {}) => does("post", { room, text, ...more }),
        send: (to, text, more = {}) => does("send", { to, text, ...more }),
        wake: (to, text) => does("wake", { to, text }),
        sleep: (to) => does("sleep", { to }),
        stop: (to) => does("stop", { to }),
        room: (name, more = {}) => does("room", { name, ...more }),
        notify: (text, more = {}) => does("notify", { text, ...more }),
        task: (text, more = {}) => does("task", { text, ...more }).then((r) => r.text),
        count: (many) => does("count", { n: many }),
        rows: (all) => does("rows", { all }),
        clock: (what) => does("clock", what),
        log: (text) => does("log", { text: String(text) }),
        copy: (text) => does("copy", { text }),
        open: (url) => does("open", { url: String(url) }),
        go: (where) => does("go", { where }),
        draft: (to, text) => does("draft", { to, text }),
        popover: (file, size = {}) => does("popover", { file, ...size }),
        attach: (what) => does("attach", what),
        close: () => does("close"),
    };

    addEventListener("message", (e) => {
        const m = e.data;
        if (e.source !== parent || !m || m.agorable !== 1) return;
        if (m.ping) return post({ pong: m.ping });
        if (m.event) {
            if (m.event === "look") { api.me.look = m.data; root.dataset.look = m.data; }
            if (m.event === "where") api.me.where = m.data;
            if (m.event === "row") api.me.row = m.data;
            if (m.event === "stored") return stored(m.data);
            return emit(m.event, m.data);
        }
        const w = waiting.get(m.id);
        if (!w) return;
        waiting.delete(m.id);
        if (m.error !== undefined) w.fail(new Error(m.error)); else w.done(m.answer);
    });
    // (a frame can't open a window: whoever's around it does)
    addEventListener("click", (e) => { const a = e.target.closest?.('a[target="_blank"]'); if (a && !e.defaultPrevented) { e.preventDefault(); void api.open(a.href); } });
    addEventListener("keydown", (e) => { if (e.key === "Escape" && ["popover", "attach", "clock"].includes(api.me.place)) void api.close(); });
    // (the window's own keys go on working in here, unless the page has something else to do with them)
    addEventListener("keydown", (e) => { const key = (/^Key[A-Z]$/.test(e.code) && !/^[ -~]$/.test(e.key) ? e.code.slice(3) : e.key).toLowerCase(); if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && !e.defaultPrevented && ["k", "n", "b"].includes(key)) { e.preventDefault(); post({ do: "key", args: { key } }); } });
    addEventListener("error", (e) => wrong(e.error ?? e.message));
    addEventListener("unhandledrejection", (e) => wrong(e.reason));

    // (a small one is as large as what's in it)
    const fits = () => {
        const b = document.body;
        let was = "", later = 0;
        const size = () => { const r = b.getBoundingClientRect(); return { width: Math.ceil(Math.max(r.width, b.scrollWidth)), height: Math.ceil(Math.max(r.height, b.scrollHeight)) }; };
        const fit = (args = size()) => { was = JSON.stringify(args); post({ do: "fit", args }); };
        new ResizeObserver(() => fit()).observe(b);
        // (nobody tells a page that's out of sight that it has grown. It would come up as small as it was with nothing in it, and
        // everything around it would jump)
        const soon = () => { later ||= setTimeout(() => { later = 0; const now = size(); if (JSON.stringify(now) !== was) fit(now); }, 50); };
        new MutationObserver(soon).observe(b, { childList: true, subtree: true, attributes: true, characterData: true });
        document.addEventListener("load", soon, true);
        fit();
    };
    api.ready = does("hello").then((me) => {
        Object.assign(api.me, me);
        root.dataset.look = me.look;
        root.dataset.place = me.place;
        if (["glance", "line", "card", "attach", "clock", "popover", "answer"].includes(me.place)) { if (document.body) fits(); else addEventListener("DOMContentLoaded", fits); }
        return api.me;
    });
    return api;
})();
