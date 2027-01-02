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
at most 512 missed messages and reloads its current view after a reset or a longer gap. A reader browsing older
history refreshes that range in place. Only the newest page can advance the viewer's private read marker
when its latest message becomes visible in the foreground.

The [active conversation](thread.tsx) uses its exact membership to show who is typing.
Direct conversations also show the peer’s disclosed online or recently active status.
Typing begins on a nonempty user edit and ends on clearing, sending, inactivity or a membership change.
Restoring a draft emits no activity. These indicators carry no message body and have no effect on
delivery or read markers. The sender controls sharing from [Privacy](../settings/privacy.md#online-status-and-activity).

### Cost of paging and reconnect

The conversation directory and message history each keep four native pages, at most 80 conversations
or 200 messages. Loading another page drops the newest retained page once the window is full. Each
step follows the last native cursor. A failed load leaves the current window intact for retry. The
reader keeps up to eight preceding page positions for **Newer page**. **Back to latest** opens the
first page from any depth. An invitation uses the same directory controls. A successful send returns
to the newest messages.

Ordinary delivery and fallback refresh reread at most four pages per active list from its current
position. Reconnect checks at most eleven forward pages of 50 messages, then refreshes up to four
pages from the head. Older messages remain reachable by the returned cursor. The reader rechecks
conversation membership separately. A closed or denied read retires the protected view.

The optional browser alert uses a generic Messaging title and starts disabled. Enabling the setting requests
permission from the browser. The workspace suppresses alerts for replayed messages and refreshes the shared
account preference across devices. After an interrupted save, discard any alert observation started
before the response settled. A fresh delivery read can confirm the requested setting without another write.

Play together inspects the current invitation on open and once more if an invitation change
loses its reply or conflicts. Inspection cannot join, disclose the server or send a message.
Retain matching build and mod details only with the same invitation. A rate limit stops recovery.

The [Kernel Messaging contract](../../../../services/kernel/src/messaging/README.md) owns API, membership and
message retention behavior. [Page stories](../../.storybook/coverage/community.md#messages) exercise
illustrative contract responses through the routed workspace. The previous REZICS conversation flow is recorded
in the Kernel contract.

## Choosing and returning to a conversation

Messages and the notification Inbox are independent destinations. A wide workspace keeps the directory beside
the reader. The focusable reader group uses the admitted conversation title. Only the scrollable message list
is a Message history region. Opening or filtering the directory never chooses a reader or advances a read marker.

A direct conversation shows the peer’s disclosed name and handle in the list and reader. The same rule
distinguishes message authors, group members and the account named in a decision. Missing peer data stays
unidentified. Never derive a handle from a title or use a private identifier as a substitute.

Directory search matches name, handle (with or without @) or group title in loaded rows. The query stays in
memory for this visit, outside the URL, requests and storage. Unread uses positive unread counts on active
memberships. To review shows incoming requests and group invitations. Sent requests remain in All. Closed
conversations follow open ones, with a read-only label where prior history is available. Each section retains
native ordering. Typing and changing filters only narrow the loaded rows. After Load more, follow the
native cursor while no new matching row appears and all prior pages fit within the four-page window.
Stop on an edit, a change of visit, a repeat or a failure. An empty first directory or invitation list
can follow the same path. Never open a conversation, request history or choose a group to fill the list.

Returning from a conversation keeps the query and filter and focuses the original link. If reading or resolving
a request removed the row, focus returns to the active filter, or to the heading in an unfiltered list.
The routed Find in Loaded Conversations and Phone Request Return stories illustrate both paging and return.

The [December 12 desktop review](../../../../ref/web/reference-structure.md#outside-references) found that GitHub
Discussions keeps the selection visible alongside its results. Here that association applies to the selected
conversation. Selecting a private conversation requires a deliberate visit because visibility can mark it read.

The directory uses at most 120 Unicode code points from the latest message already disclosed for an active,
open conversation. Pending requests show their direction and status. Only the request reader shows its first
message. A closed conversation with readable history has no composer. Leaving a direct conversation requires
confirmation. Only the reader reports an empty history. A deleted message without a sender or date has
a single deletion label. Consecutive messages from the same known sender on one day retain accessible
names and visible timestamps.

### Starting or resuming

New message submits an exact handle only on Find account. Verify that the admitted public account matches
the handle or profile account ID. The Web binding returns only conversation ID, membership and sending
availability from the direct lookup. The chooser names the next action for an open or closed conversation,
an incoming or sent request, or a new request. Opening an existing destination requires a separate action.
A profile’s Message link already expresses that choice. A failed lookup offers recovery without starting a request.

For a new request, show the selected account and explain who can read the first message before acceptance.
Changing the account with text in the field requires confirming its discard. After a lost acknowledgement,
keep the field read-only and offer an explicit retry with the same recipient, body and client message ID.
If an existing conversation won the race and the first message was not recorded, preserve the unsent text
and offer to open that conversation without replay. A confirmed first message opens the request reader.
Use Messages to return to the directory at either width. Leave conversation ends membership.

A profile invitation uses groups the viewer owns in the loaded directory. The picker keeps paging and retry
available. A successful invitation replaces its submit action until the group changes.

### Finding text in a conversation

Find in conversation counts literal, case-insensitive occurrences in the loaded message bodies. It skips deleted
messages, sender labels, pending attempts and drafts. Typing leaves the reader in place. Enter and Shift+Enter
move forward and backward through matches and wrap at the ends. Return to the latest message moves to the newest
available body. The existing foreground visibility rule still governs read markers.

The [sender choice](../../../../docs/research/product-visits/speakerfind.md) uses the reader and current
active members with a visible label and a loaded message body. Keep the displayed name and handle together.
Omit indistinguishable labels, including those that collide with the reader or generic choices. Anyone still
searches all disclosed bodies. An unknown sender has no individual filter. No directory or profile lookup runs.

Keep the finder just below the controls so Load older messages stays available during a search.
Load older messages moves the search into earlier pages. A selection follows its message ID and text
offset through prepends and clears when that occurrence disappears. If the last load removes the focused
button, return focus to the finder. Closing the finder or replacing the reader, membership or session discards
the phrase and sender. See Find by Speaker, Speaker No Longer Visible and Find in Loaded History in the
[routed examples](../stories/account/messaging/messaging.stories.tsx).

#### Search loaded history

The [typed operations](history-search.ts) consume the same admitted, oldest-first history as the reader.
Call `historySpeakers` with those messages, current members, viewer ID, self label and reserved labels.
Pass the fresh choices and one reviewed choice (or `null` for anyone) to `findLoadedHistory` with the
messages, literal text and current occurrence. Start with a null occurrence. Next and previous supply a
message ID and UTF-16 offsets. Recompute the position against the same selection after a prepend.
If the identity or label no longer matches, discard the old choice and occurrence. Pass `'lost'` until
a new choice is made. Never fall back to another namesake or broaden silently.

Neither operation performs I/O. A miss among the first 50 messages says nothing about message 51.
Each explicit load reads up to 50 earlier messages within the membership boundary. After a failed load
the previous window remains searchable. Retry with its cursor. Stop when the reader reports no older page.
Building choices scans loaded senders once and holds at most the current member set (32). Counting scans
the selected bodies and keeps neighboring occurrences without retaining a result per hit.

### Request decisions

The request reader shows the admitted direct preview or the group invitation and explains what acceptance opens.
A confirmed acceptance is visible only for the same membership. It grants no local history or sending authority.
After a confirmed decline or withdrawal the directory shows the outcome without a name, message or identifier.
The notice clears on entering another destination. Losing access alone never confirms a decision.

An unconfirmed response hides the preview and replaces decision controls with Check status. This refreshes
the existing membership and directory reads without replaying the command. Only a fresh read of the same
pending request restores the choices. A confirmed command stays locked while the reader catches up.

### Replies

Within one mounted visit, switching conversations keeps unsent replies and retry identities by conversation
and membership. Restore them only after history admission. An interrupted send needs a deliberate retry.
Leaving Messages, losing authority or replacing membership retires the corresponding local text. Enter inserts
a line break. Control or Command with Enter submits outside text composition, and Send returns focus to the field.
Check the routed Draft Return and Switch Readers stories at 390 and 1440 pixels, including a failed send and
cancelling departure. Check Read Only and No Membership for missing actions.

### Finding unfinished replies

Unfinished narrows the same loaded rows to writable conversations with a nonblank reply or a send awaiting
confirmation. Show both states if the writer started another reply. Keep the latest admitted preview and activity
time tied to the conversation. The directory receives only status flags for the exact active membership.
It never receives the local text, attempt ID or a retry action. Keep the filter available while selected even
when the last result disappears, so returning focus and clearing the filter still work.

A reply in the first conversation beyond the loaded page becomes discoverable through Load more. Preserve the
native cursor and order. Each directory pass remains linear in loaded conversations, with one visit-local map
lookup per status check. Refresh on status changes. Typing more text into an existing draft only checks the
current field for non-whitespace. Recompute delivery state when the pending array changes. No history reads,
storage writes or background directory walks are needed to find replies.

#### Reference decisions

- [Zulip's guide](https://zulip.com/help/view-and-edit-your-message-drafts) offers entry from the sidebar
  and the composer. The [Web implementation](https://github.com/zulip/zulip/blob/c34b9078a0acf58b65bf3f3dd500ac9004468251/web/src/drafts.ts)
  counts drafts and filters by recipient and compose context. A directory entry helps a writer who has
  forgotten the destination. Here each conversation already holds one draft, so a second draft list and bulk
  deletion would duplicate the selection and introduce another way to lose text.
- [Element Web's rich text composer](https://github.com/element-hq/element-web/blob/483f34012c0506e551b944bea85fb8b6656fe015/apps/web/src/components/views/rooms/MessageComposer.tsx#L170-L214)
  keys stored editor state by room and, for threads, the related event. Its [room list design](https://github.com/element-hq/element-web/issues/33727)
  describes default sections that appear when populated. Apply that conditional visibility to a filter
  alongside Unread. Preserve REZICS membership checks and visit lifetime. Room identity alone cannot distinguish
  a group rejoin, and browser storage would outlive the private visit.

## Play together

In an accepted direct chat, open **Play together** to check for or create a five-minute invitation.
Choose **Send** on the previewed reminder to notify your guest. That ordinary text message contains
no server details and preserves any separate message draft. The invitation itself lives only in
[Presence](../../../../services/kernel/src/presence/README.md#private-play-invitations).
Guests enter their own version and comma-separated mods. The dialog compares them before acceptance.
If they match, accept once to copy the address or room code into the game. Nothing runs or installs
automatically. Mark a full server promptly. Reported seats and installed mods are player-supplied.
