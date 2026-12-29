// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Puts the app together in dist/: what runs in Electron, what runs in the window, and the process that holds the terminals.

import * as fs from "node:fs";
import { deflateSync, crc32 } from "node:zlib";
import { build } from "esbuild";
import { OWL, owlInk } from "./src/shared/owl.ts";

fs.rmSync("dist", { recursive: true, force: true });
const all = { bundle: true, logLevel: "warning", sourcemap: "linked", target: "es2024" };
// (import.meta.dirname isn't there in CommonJS, which Electron wants for a preload script and starts faster with)
const node = { ...all, platform: "node", format: "cjs", outExtension: { ".js": ".cjs" }, external: ["electron", "node-pty"], define: { "import.meta.dirname": "__dirname" } };
await Promise.all([
    build({ ...node, entryPoints: ["src/app/main.ts", "src/app/preload.ts"], outdir: "dist/app" }),
    build({ ...node, entryPoints: ["src/host/pty.ts"], outdir: "dist/host" }),
    build({ ...all, format: "esm", entryPoints: ["src/ui/main.ts", "src/ui/out.ts", "src/ui/small.ts", "src/ui/picture.ts"], splitting: true, outdir: "dist/ui", loader: { ".woff2": "file" }, assetNames: "[name]" }),
]);
for (const page of ["index.html", "out.html", "small.html", "picture.html"]) fs.copyFileSync(`src/ui/${page}`, `dist/ui/${page}`);
fs.writeFileSync("dist/icon.png", icon(1024));

/** The owl as a picture, for what the packages are made with: they want a file. */
function icon(size) {
    const ink = owlInk("gold"), rows = Buffer.alloc((size * 4 + 1) * size), k = size / 16;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const c = ink[OWL[Math.floor(y / k)][Math.floor(x / k)]];
        if (c) rows.writeUInt32BE((parseInt(c.slice(1), 16) * 256 + 255) >>> 0, y * (size * 4 + 1) + 1 + x * 4);
    }
    const part = (name, data) => { const all = Buffer.concat([Buffer.alloc(4), Buffer.from(name), data, Buffer.alloc(4)]); all.writeUInt32BE(data.length, 0); all.writeUInt32BE(crc32(all.subarray(4, -4)), all.length - 4); return all; };
    const head = Buffer.from([0, 0, 0, 0, 0, 0, 0, 0, 8, 6, 0, 0, 0]);
    head.writeUInt32BE(size, 0);
    head.writeUInt32BE(size, 4);
    return Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), part("IHDR", head), part("IDAT", deflateSync(rows)), part("IEND", Buffer.alloc(0))]);
}
