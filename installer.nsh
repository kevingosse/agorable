; This Source Code Form is subject to the terms of the Mozilla Public
; License, v. 2.0. If a copy of the MPL was not distributed with this
; file, You can obtain one at https://mozilla.org/MPL/2.0/.

; What the installer for Windows does besides what electron-builder has it do (see package.yml).

; (the template would bring these along, if it weren't for the macro after them)
!include "getProcessInfo.nsh"
Var pid

!macro customCheckAppRunning
  ; Whoever is awake goes on while Agorable is updated. A version that knows about that is asked to make way (see makeWay in
  ; src/app/main.ts). What still runs from here after that is ended, as always. (Then the newer version has the older one taken away)
  ${ifNot} ${isUpdated}
  ${andIf} ${FileExists} "$LOCALAPPDATA\agorable-keeper\*.*"
  ${andIf} ${FileExists} "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
    ; (what an assistant does meanwhile is no reason for a window to come up in front of the user)
    ${if} ${Silent}
      nsExec::Exec /TIMEOUT=30000 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --make-way --quietly'
    ${else}
      nsExec::Exec /TIMEOUT=30000 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --make-way'
    ${endIf}
    Pop $R0
  ${endIf}
  !insertmacro IS_POWERSHELL_AVAILABLE
  !insertmacro _CHECK_APP_RUNNING
!macroend

!macro customInstall
  ; (a copy of all of it, for updates that only bring what has changed. There's no such thing here)
  Delete "$LOCALAPPDATA\${APP_INSTALLER_STORE_FILE}"
  RMDir "$LOCALAPPDATA\agorable-updater"
!macroend

!macro customUnInstall
  ; (a newer version takes the older one away too, and then all of this has to stay)
  ${ifNot} ${isUpdated}
    ; Agorable takes back by itself what it has put elsewhere: see takenAway in src/app/main.ts
    nsExec::Exec /TIMEOUT=30000 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --taken-away'
    Pop $R0
  ${endIf}
!macroend
