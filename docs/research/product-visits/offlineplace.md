# Which downloaded chapter takes me back to my place?

[Current contract](../../../apps/web/src/books/reader/offline.md#switch-downloads-and-return-to-a-passage)

A reader looking at *Headland* wants to check the French text and get back to
the paragraph about the copper lantern. Four of eight downloads say *The crossing*.
One belongs to another release. Two English chapters in the same release use
that title at different points in the book. A saved paragraph in one of those
chapters cannot tell us where it belongs in the other three.

## What a return means in other readers

I read the documentation and tagged source below. These are descriptions of
specific operations, without an installed-device comparison.

| Reference | What identifies the destination | Useful boundary |
| --- | --- | --- |
| [Libby’s recent places](https://help.libbyapp.com/en-us/6285.htm) | After a detour the reader can jump back from the timeline or choose a recent location. Closing the title clears these places. | A way back after following a note need not change lasting progress. A reader who routinely checks several notes would have more return choices here. |
| [KOReader v2025.10 link navigation](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerlink.lua) · [AGPL v3](https://github.com/koreader/koreader/blob/v2025.10/COPYING) | The link handler keeps previous and forward locations. After the last return, the swipe handler can consume a further gesture before letting it turn a page. | Going back through visited places and turning a page have different meanings. An empty stack cannot tell us which chapter follows. |
| [Readium Kotlin 3.2.0 navigation guide](https://readium.org/kotlin-toolkit/3.2.0/guides/navigator/navigator/) and [Navigator interface](https://github.com/readium/kotlin-toolkit/blob/3.2.0/readium/navigator/src/main/java/org/readium/r2/navigator/Navigator.kt) · [BSD 3-Clause](https://github.com/readium/kotlin-toolkit/blob/3.2.0/LICENSE) | A publication supplies reading order and links. A locator can identify a position. The host decides whether to retain that location and can pass it back when creating the navigator. | A complete publication can support continuous reading. The app still owns whose place to restore and when. |

## Take the detour in REZICS

The [Android fallback](mobilebooks.md) can get someone into a retained chapter
after a failed link. Inside the book, the [local source](../../../apps/web/src/books/reader/offline-source.ts)
can answer for one exact chapter. Neither a later file update nor a larger
occurrence ID proves what comes next. Even a position update from another
reader on Android can affect file order.

On a phone, open **Downloaded chapters**. Use the open row, language and
version to find the French copy in the same release. When names still match,
compare the chapter references. Choosing a link opens only its exact text.
The wider packaged reader uses the same choices. A standalone list has no
open chapter to promote. Asking for the list requires one bounded metadata
request and no private position reads.

Return to the original English occurrence. With a current signed-in reader
and a position on this device, choose **Go to saved place**. The visible block
must still exist. A new account, missing block or failed lookup cannot supply a
different passage. A cold start without a verified viewer can still open
eligible public text. It cannot recover a private position from file order.

## What would change the recommendation?

Suppose the class needs to read chapters 4, 5 and 6 in sequence. Only 4 and 6
are on the phone. A **Next** action based on the downloads would silently skip
5. Prefer a complete offline publication with a reading order for this job.
If an authorized offline edition later supplies that order, the reader could
identify 5 as the missing chapter and explain why 6 requires a separate choice.
Until then, choose a known download or reconnect for Contents.
