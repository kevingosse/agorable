; This Source Code Form is subject to the terms of the Mozilla Public
; License, v. 2.0. If a copy of the MPL was not distributed with this
; file, You can obtain one at https://mozilla.org/MPL/2.0/.

; What the installer for Windows does besides what electron-builder has it do (see package.yml).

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
