@echo off
rem This Source Code Form is subject to the terms of the Mozilla Public
rem License, v. 2.0. If a copy of the MPL was not distributed with this
rem file, You can obtain one at https://mozilla.org/MPL/2.0/.

rem Agorable's own program, used as Node: nothing else has to be on this computer.
setlocal
set ELECTRON_RUN_AS_NODE=1
"%AGORABLE_NODE%" "%~dp0agorable.cjs" %*
