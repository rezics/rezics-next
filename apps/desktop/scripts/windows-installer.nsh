!define REZICS_DESKTOP_PROTOCOL_KEY "Software\Classes\rezics-desktop"

!macro customInstall
  WriteRegStr SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}" "" "URL:REZICS Desktop Subject"
  WriteRegStr SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}" "URL Protocol" ""
  WriteRegStr SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}\DefaultIcon" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}",0'
  WriteRegStr SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"'
  System::Call 'shell32::SHChangeNotify(i, i, i, i) v (0x08000000, 0, 0, 0)'
!macroend

!macro customUnInstall
  # The existing handler stays usable if an upgrade rolls back.
  ${ifNot} ${isUpdated}
    Push $0
    ReadRegStr $0 SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}\shell\open\command" ""
    StrCmpS $0 '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" -- "%1"' 0 +2
    DeleteRegKey SHELL_CONTEXT "${REZICS_DESKTOP_PROTOCOL_KEY}"
    Pop $0
  ${endIf}
!macroend
