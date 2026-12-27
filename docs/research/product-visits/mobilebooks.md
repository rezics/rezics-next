# What can I read when a chapter link fails offline?

[Current contract](../../../apps/mobile/README.md#recover-a-failed-chapter-load)

A passenger saved the first crossing in *Headland*. A classmate sends a link to a
later release of the same chapter, with the same title and a different ending.
The train loses coverage. **Try again** should recover the classmate’s passage.
**Downloaded chapters** should let the passenger choose something else to read
while they wait. These are separate decisions even with one book on the phone.

## How another reader gets to a second book

I read the public help pages and the tagged source below. They describe library
operations. They do not establish what an installed app shows after a failed deep link.

| Evidence | What the reader does | What transfers to Android |
| --- | --- | --- |
| [Kobo Books on iOS and Android](https://help.kobo.com/hc/en-us/articles/360017865353-Open-an-eBook-or-audiobook-on-the-Kobo-Books-app-iOS-Android) | From Home, choose the media section and a title. For a missing local item, the first tap starts a download and the next opens it. | Offer a recognizable way back to a set of titles. A shelf entry alone says too little about availability on this train. |
| [Amazon’s Kindle app help](https://digprjsurvey.amazon.co.uk/csad/help/node/GD2V96KJZJ6PL3FL) | Select a cover in Library on mobile, or double-click on a computer. A progress bar precedes opening. Select the same cover again if it fails to open. | Retain the target of a retry. Starting a transfer here would require both network access and a fresh retention offer. |
| [KOReader v2025.10 history](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/filemanager/filemanagerhistory.lua) · [AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING) | `fetchStatuses` distinguishes deleted files. History can filter those records. `onMenuChoice` switches the active document or opens the chosen file in the file manager. | Keep deliberate switching. Omit unusable files from a chooser whose sole job is reading now. A history of missing files would need a separate repair operation. |

## Decision for REZICS

The [packaged reader entry](../../../apps/web/src/books/reader/mobile-offline-entry.tsx)
can start with an inventory on Desktop through its host’s online retry operation.
Android admits a packaged document only for an exact retained chapter. Starting
the reader at Home or borrowing the first chapter to display the shelf would
change that contract. A native dialog lets the passenger choose before admission.

The [failure page](../../../apps/mobile/native-assets/index.html) can offer that
dialog after a miss. Android validates at most eight slots for this site in one
pass, including the requested one. The dialog can distinguish duplicate labels
by the differing parts of their exact addresses. Dismissing it preserves the
original link. Choosing a row starts its own visit. A later online request still
depends on the website. The chooser has no removal or position controls.

## When to choose a different product

For a passenger with two independently permitted chapters, this makes a second
local read possible. For a student who needs the **new ending**, the older copy
is useless even if it is the only choice. Reconnect and retry the citation.
If the requirement is to board with every book in a purchased library, prefer
a service that can download those books under its own terms. The ninth distinct
chapter already exceeds this Android library, and no shelf design supplies
missing rights or text.
