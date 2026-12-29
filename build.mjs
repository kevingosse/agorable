// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Puts the app together in dist/: what runs in Electron, what runs in the window, and the process that holds the terminals.

import * as fs from "node:fs";
import { build } from "esbuild";

fs.rmSync("dist", { recursive: true, force: true });
const all = { bundle: true, logLevel: "warning", sourcemap: "linked", target: "es2024" };
// (import.meta.dirname isn't there in CommonJS, which Electron wants for a preload script and starts faster with)
const node = { ...all, platform: "node", format: "cjs", outExtension: { ".js": ".cjs" }, external: ["electron", "node-pty"], define: { "import.meta.dirname": "__dirname" } };
await Promise.all([
    build({ ...node, entryPoints: ["src/app/main.ts", "src/app/preload.ts"], outdir: "dist/app" }),
    build({ ...node, entryPoints: ["src/host/pty.ts"], outdir: "dist/host" }),
    build({ ...all, format: "esm", entryPoints: ["src/ui/main.ts", "src/ui/picture.ts"], splitting: true, outdir: "dist/ui", loader: { ".woff2": "file" }, assetNames: "[name]" }),
]);
for (const page of ["index.html", "picture.html"]) fs.copyFileSync(`src/ui/${page}`, `dist/ui/${page}`);
