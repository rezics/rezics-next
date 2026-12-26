# Keyboard continuation after reading a notification

[Current contract](../../../apps/web/src/inbox/README.md#completing-an-exact-notice)

From a filtered Inbox window, open one notification, mark it read and continue to its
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
