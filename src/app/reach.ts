// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The "agorable" command, within reach of any terminal. It's written in Agorable's own folder at each start, because it has to
// know where this program is; and the user can have that folder looked in for commands, or not.

import { execFile } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { inWindows, WINDOWS } from "../core/running.ts";

/** exe: this program, that can be used as Node. bin: where the command comes from. */
export function writeCommand(home: string, exe: string, bin: string): string {
    const dir = path.join(home, "bin"), script = path.join(bin, "agorable.cjs"), sh = (s: string): string => `'${s.replaceAll("'", `'\\''`)}'`;
    fs.mkdirSync(dir, { recursive: true });
    // (for Git Bash on Windows too)
    fs.writeFileSync(path.join(dir, "agorable"), `#!/bin/sh\n# Made by Agorable each time it starts.\nexport AGORABLE_HOME="\${AGORABLE_HOME:-${WINDOWS ? home.replaceAll("\\", "/") : home}}"\nELECTRON_RUN_AS_NODE=1 exec ${sh(exe)} ${sh(script)} "$@"\n`, { mode: 0o755 });
    if (WINDOWS) fs.writeFileSync(path.join(dir, "agorable.cmd"), `@echo off\r\nrem Made by Agorable each time it starts.\r\nsetlocal\r\nchcp 65001 >nul\r\nset ELECTRON_RUN_AS_NODE=1\r\nif not defined AGORABLE_HOME set "AGORABLE_HOME=${home.replaceAll("%", "%%")}"\r\n"${exe.replaceAll("%", "%%")}" "${script.replaceAll("%", "%%")}" %*\r\n`);
    return dir;
}

// The user's own PATH, as it's written: with its %variables% left as they are, and nothing else in it touched.
const PS = `
$k = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($env:AGORABLE_AT, $true)
$was = [string]$k.GetValue('Path', '', 'DoNotExpandEnvironmentNames')
$all = @($was -split ';' | Where-Object { $_ -ne '' })
$ours = @($env:AGORABLE_DIR -split ';')
$here = @($all | Where-Object { $ours -contains $_.TrimEnd('\\') }).Count -gt 0
if ($env:AGORABLE_DO -eq 'on' -and -not $here) { $k.SetValue('Path', (($all + $env:AGORABLE_DIR) -join ';'), 'ExpandString'); $here = $true; $changed = $true }
if ($env:AGORABLE_DO -eq 'off' -and $here) { $k.SetValue('Path', (@($all | Where-Object { $ours -notcontains $_.TrimEnd('\\') }) -join ';'), 'ExpandString'); $here = $false; $changed = $true }
if ($changed -and $env:AGORABLE_AT -eq 'Environment') { [Environment]::SetEnvironmentVariable('AGORABLE_NOTHING', $null, 'User') }
Write-Output $here`;
/** Whether terminals find it; or decides it. dir: on Windows, several with ; between them can be taken away at once. at: the registry
 *  key, another one for tests. */
export function within(dir: string, on?: boolean, at = "Environment"): Promise<boolean> {
    if (WINDOWS) return new Promise((done, fail) => execFile(inWindows("WindowsPowerShell", "v1.0", "powershell.exe"), ["-NoProfile", "-NonInteractive", "-Command", PS], { windowsHide: true, timeout: 20_000, env: { ...process.env, AGORABLE_DIR: dir, AGORABLE_DO: on === undefined ? "" : on ? "on" : "off", AGORABLE_AT: at } }, (err, out) => (err ? fail(err) : done(/true/i.test(out)))));
    // (elsewhere: a link in the usual place for one's own commands)
    const link = path.join(os.homedir(), ".local", "bin", "agorable"), mine = path.join(dir, "agorable"), here = (): boolean => { try { return fs.readlinkSync(link) === mine; } catch { return false; } };
    if (on && !here()) { fs.mkdirSync(path.dirname(link), { recursive: true }); fs.symlinkSync(mine, link); }
    if (on === false && here()) fs.rmSync(link);
    return Promise.resolve(here());
}
