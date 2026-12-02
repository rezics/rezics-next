# Web messaging

Messages opens from the shared site header and from another person's public profile. The profile can open an
existing direct conversation, start a message request, or carry the profile's account into a group invitation.
The same routed Web interface serves browsers, Electron and Capacitor.

The mounted private route requires a current session and affirmative Messaging platform exposure. Its server
functions use the shared session and generated Kernel SDK. Each call passes the current session's subject and CSRF
header to the Web binding. Kernel rechecks the exact grant and conversation authority. The browser uses no
persistent messaging storage. A changed session, platform denial or replaced membership retires private view state.
An outgoing message and its retry use the captured membership ID, body and client message ID.

One private Web visit opens the native change feed and keeps its own applied cursor. Committed message, membership
and read changes refresh the corresponding inbox, membership and loaded history through their native readers.
Reconnect resumes from the applied cursor. The open conversation follows its last loaded message forward through
at most 512 missed messages and reloads its current view after a reset or a longer gap. Background
reconciliation paces fallback reads with the size of the loaded window. The newest message advances the viewer's
private read marker when it becomes visible in the foreground.

The optional browser alert uses a generic Messaging title and starts disabled. Enabling the setting requests
permission from the browser. The workspace suppresses alerts for replayed messages and refreshes the shared
account preference across devices.

The [Kernel Messaging contract](../../../../services/kernel/src/messaging/README.md) owns API, membership and
message retention behavior. [Page stories](../../../../docs/development/page-stories.md#appswebsrcroutesmessagestsx) exercise
illustrative contract responses through the routed workspace. The previous REZICS conversation flow is recorded
in the Kernel contract.
