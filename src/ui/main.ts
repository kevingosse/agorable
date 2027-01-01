// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import "./css/base.css";
import "./css/app.css";
import "./css/extensions.css";
import "./css/settings.css";
import { begin } from "./state.ts";
import { build } from "./home.ts";

await begin();
build(document.body);
