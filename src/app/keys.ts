// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The keys of services that models come from. The system locks them up, with something that only this user of this computer
// has: Windows does it with their account, macOS with the keychain. What's in the file is of no use anywhere else.

import { safeStorage } from "electron";
import { readJson, writeJson } from "../core/files.ts";
import type { Keys } from "../core/sources.ts";

export function locked(file: string): Keys {
    const all = (): Record<string, string> => readJson<Record<string, string>>(file) ?? {};
    return {
        // (one that came along from another computer can't be opened here: it has to be given again)
        get(id) { const is = all()[id]; try { return is ? safeStorage.decryptString(Buffer.from(is, "base64")) : null; } catch { return null; } },
        set(id, key) {
            if (key !== null && !safeStorage.isEncryptionAvailable()) throw new Error("There's nowhere on this computer to lock up a key.");
            const { [id]: _, ...others } = all();
            writeJson(file, key === null ? others : { ...others, [id]: safeStorage.encryptString(key).toString("base64") });
        },
    };
}
