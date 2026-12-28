# Which copy am I about to remove?

[Current contract](../../../apps/web/src/books/reader/offline.md#review-one-removal)

Eight downloads fill the library. Four chapters of *Headland* are called *The
crossing*. One is French. Another is from an earlier release. Two English
chapters in the same release have different passages. The reader wants room
for a field guide and is halfway through one of those passages. What should
they see before giving up the French copy?

## What the other readers put at the decision

These observations come from published instructions and tagged source code.
I did not run the other readers.

- [Kobo Books on Android](https://help.kobo.com/hc/en-us/articles/360017864813-Remove-eBooks-or-audiobooks-from-the-Kobo-Books-app-for-Android)
  starts from the cover, then asks for confirmation after **Remove**. Kobo
  describes getting that purchase back from its cloud by tapping the cover.
  We can keep the second decision. A publisher's offer here can lapse, so
  the chapter might never be available for download again.
- [Apple Books on iPhone](https://support.apple.com/guide/iphone/organize-books-iphab219b91/ios)
  distinguishes removing local content and associated data from hiding the
  title. The reader can choose according to their goal. Here the only relevant
  operation frees one slot. The important distinction is whose data goes with it.
- In [KOReader v2025.10](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/filemanager/filemanager.lua)
  ([AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING)),
  `FileManager:showDeleteFileDialog` resolves the path, handles a missing
  file and names the file before deletion. It warns about associated data
  for a book that has been opened. This is useful on a personal filesystem.
  Looking for another reader's activity to decide whether to warn would
  disclose information on a shared device.

## Keep the same chapter in view

In **Downloaded chapters**, [compare the choices](offlineplace.md) and open
**More actions** on the French row. **Remove download** opens the same
review as the menu above an open chapter. Read the publication, chapter,
language and version. Matching labels can require an additional chapter
reference. Cancel returns to the action. The English passage stays open if
the reader confirms removal of the French copy.

[Android](../../../apps/mobile/android/app/src/main/java/com/rezics/mobile/OfflineChapterStore.java)
keeps private positions inside the shared chapter file. Warn about all
positions for this copy without counting them. [Desktop](../../../apps/desktop/src/offline-book-store.ts)
keeps a separate library for each site and account, including a signed-out
library. Its review names the current library. Neither action changes online
progress.

If a different record occupies the old row, the name and row number cannot
authorize removal. Recheck the original exact address and titles before
dispatch. An unreadable list needs a fresh review. A missing or changed
target needs a new selection. The host does not issue a removal revision,
so a second download with identical public metadata cannot be distinguished
from the first.

## When a shorter path would be better

Suppose each chapter were a recoverable cache entry, a replacement were
guaranteed and all personal positions were stored independently. Removing a
finished chapter could then use a single action with undo. On a shared
Android phone today one reader could erase another's only saved passage
while making room. Downloading the text again would not recover that place.
