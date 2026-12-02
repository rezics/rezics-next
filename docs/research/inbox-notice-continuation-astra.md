# Keyboard continuation after reading a notification

December 2, 2026. From a filtered Inbox window, open one notification, mark it read and continue to its
destination. If the notification has no destination, can the reader get back to the same window? Losing the
active control on confirmation, repeating the write while pending, following a link automatically, or
overriding a reader who moved focus while waiting falsifies the corresponding part of the interaction.

## What the reference journeys show

| Source | Observation | Evidence boundary |
| --- | --- | --- |
| X2Post | Its desktop bell opens a five-item preview. On a phone the bell opens the notification centre directly. Its guide describes a single-item read action reachable with Tab on desktop and visible on mobile. | First-party guide. The authenticated inbox and focus after acknowledgement were unobserved. [Notification guide](https://x2post.com/guide/notifications) |
| GitHub | Read removes an item from an unread filter. Done removes an item from the inbox. Each operation has its own keyboard shortcut. | First-party documentation. Post-action focus is unspecified. [Inbox](https://docs.github.com/en/subscriptions-and-notifications/how-tos/viewing-and-triaging-notifications/managing-notifications-from-your-inbox) · [Keyboard shortcuts](https://docs.github.com/en/get-started/accessibility/keyboard-shortcuts#notifications) |
| Master UI | In the public demo, select Unread with the arrow key, Tab to the first read action, then press Enter. Four unread rows became three. The next row's action owned focus. Repeating until empty returned focus to the selected Unread radio. Both 390 px and 1280 px viewports matched the document width. | Exercised in Chromium with demo data. The pinned example also selects the previous row when removing the last one in a nonempty list. [Demo](https://ui.master.co/blocks/notification-inbox) · [Source](https://github.com/master-co/ui/blob/2e0d860b689ddd4207b372a1755387b7eaf4b1ff/site/examples/notification-inbox/main.js#L47-L56) · [MIT licence](https://github.com/master-co/ui/blob/2e0d860b689ddd4207b372a1755387b7eaf4b1ff/site/LICENSE) |

The demo shows how a list supplies a successor. A REZICS exact notice offers at most one destination.
Choosing another notification would require another read and might leave the originating filter.
The existing destination and Back links already express what this reader can do next.
[WAI guidance on focus persistence](https://www.w3.org/WAI/ARIA/apg/practices/keyboard-interface/#discernibleandpredictablekeyboardfocus)

## The ordinary REZICS route

At source base `678050f25331a`, the row links to `/inbox/notice` with the notice, selection, kind and cursor.
The detail checks the current account and reads that notice. Back reconstructs the original Inbox window.
The destination comes from the current response. Opening either link leaves acknowledgement to an explicit
command. While that command was pending the button became disabled. On success the page replaced it with a
status paragraph. Neither transition supplied a next focus target.
[Detail route](../../apps/web/src/inbox/inbox-notice-detail-page.tsx) · [Links](../../apps/web/src/inbox/inbox-notice-detail.tsx)

The reusable interaction is the handoff from a completed single-item action to a surviving link. It requires a
focused keyboard-origin activation, current authority and the same active button at the time of the response.
The owning view chooses the link. Here the destination can carry an exact post fragment and Back can carry an
opaque cursor. The shared Button already supports keeping a pending control focusable while suppressing activation.
[Inbox decision](../../apps/web/src/inbox/README.md#completing-an-exact-notice) · [Shared Button](../../packages/ui/src/shadcn/button.tsx)

## How to judge the result

The W33 receipt for `75cc9b078a14` covers mounted exact-notice reads, deliberate retry, retired responses and
return to the Unread Mention window. The saved Inbox triage story shows a signed-in list at 390 and 1280 px.
W33 indexed the Reply and Report Outcome detail stories. Its browser run stopped before completing their
interactions. The post-confirmation focus requires its own observation.

The four new mounted cases failed on the previous source at the pending control's disabled semantics.
With the change, all eleven exact-route tests passed, including 91 assertions. The cases hold a 204 response
open and observe the active element, write count, pointer activation, movement during the request and a
notice without an open action.

The existing native notification journey now uses two delivered mentions for the signed-in walkthrough.
Alice opens her mention in the 1280 px Inbox and Bob opens his in the 390 px Inbox. At each width, the witness
enters through the Unread Mention row, checks the filtered Back link and reads the exact notice from Kernel.
It holds the real response after the write, checks pending keyboard focus, attempts a second activation, and
releases the response. Enter on the focused destination must open the addressed post. The Kernel observation
must contain exactly one notification write with the selected identity, a successful status and an idempotency
key. Execute the witness when the native validation window opens.
[Mounted exact route](../../apps/web/tests/inbox-notice-detail.test.tsx) ·
[Native walkthrough](../../apps/web/tests/native/native-notifications-detail.ts) ·
[Notification suite](../../apps/web/tests/native/native-notifications.host.test.ts)
