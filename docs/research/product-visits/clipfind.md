# Finding one sentence across offline copies

[Current contract](../../../apps/browser-extension/README.md#find-text)

**Choose Connect when the evidence is in a saved copy on this device.**
A field team kept three versions of a channel log at the same address.
“The bell reached the jetty” appears three times in the oldest version.
Only the last mention follows dusk. The observer's note about the final
signal belongs to that mention. Returning to the article, the first match
or yesterday's reading place would each leave the question open.

## Where the search breaks down

I used original fictional material in Connect's local library. The library
contained those three copies, a citation and 213 other observations. The
long copy held 185,177 characters in 157 reading parts.

Before this change, searching All clips for “bell reached” found the three
Channel logs. The rows showed dates and no matching words. The long copy
opened at the beginning and offered a saved place in part 1. Two hits were
in part 157. “Final signal” found nothing in All clips. Highlights found it
but missed “before dawn” in the same copy's clip annotation. Combining
searches in the reader's head still left two identical sentences in one
part to distinguish.

## What other tools teach

These are observations from public documentation and source. I did not
sign in or measure the other products' search speed or ranking.

| Source | Operation described | Decision for Connect |
| --- | --- | --- |
| [Readwise Reader search](https://docs.readwise.io/reader/docs/faqs/searching) | Library search covers text and metadata. Server search can cover more documents than the offline fallback. Within a document the reader can run Find again. | Carry the phrase into a dedicated local view. Opening a result already knows the occurrence. The searchable boundary is the material saved in this profile. |
| [Raindrop.io search](https://help.raindrop.io/search) | Search can include highlights, annotations and archived content. Opening a collection gives a choice of scope. Full text can take time to index. | Offer a named set alongside the field choice. Check current membership before opening. A saved copy can participate immediately. |
| [Zotero search](https://www.zotero.org/support/searching) | Quick search works within a library or collection. A reader can include notes, extend to indexed attachment text and save conditions for a changing result set. | Separate the question “what did I write?” from “where did the author say it?” A Connect set keeps an explicit order chosen by the reader. |
| [Zotero 7.0.15 search implementation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/data/search.js) · [AGPL v3 or later](https://github.com/zotero/zotero/blob/7.0.15/COPYING) | The code distinguishes annotationText and annotationComment, collectionID, fulltextContent and fulltextWord. These conditions describe the search model, without establishing where the UI scrolls. | Count marked words once as saved text. Treat a highlight comment as its own text with a link back to the marked range. Keep a citation's note searchable even when there is no article. |

## Follow the last signal

In **Web clipper → Saved → Find text**, search for “bell reached”. Three
rows in the device library now show counts of one, one and three. Choose
the Jetty survey set. It omits one of the logs and puts the oldest first.
Open that copy. Move twice to reach part 157, character 954. The ferry
has already gone. Results returns focus to that row with the last excerpt.
Reopen it to compare the preceding occurrence.

Change to **My notes**. The same phrase has no hits. Search for “keeper”
to find the Ship register citation as well as the log. In the log, move
from the clip annotation to the highlight note. **Read in context** follows
the stored range to the last sentence. Editing a query does not add the
citation to an export or mark the article read.

I used the local Chromium extension renderer with IndexedDB and a smaller
catalogue example at 320 and 1280 pixels. The wide margin kept nearby
matches visible alongside the text. Stacking the list below the same long
text pushed those choices out of view. The narrow panel has a jump to the
list and keeps the arrows at the top. On both widths, returning to Review
still showed the North pier clip checked before searching.

A second query reached occurrence 1,870 of 1,880 by number. Moving between
parts and returning from a second results page preserved the copy's revision,
place, highlight and draft. Changing a copy in between required a refresh.
Changing the set required choosing its latest membership. A missing member
kept its numbered position. These visits used synthetic data without an
installed host, live page or account.

## When to choose another tool

A new student joins the team each month. They need a standing search that
automatically adds any newly indexed PDF containing “jetty” in their shared
research collection. A hand-picked set of 32 clips would silently miss the
next attachment. Start with Zotero's indexed attachments and saved searches
for that job. Connect searches a literal phrase in retained words or notes.
A sparse query may read every local copy. It creates no background index,
has no knowledge of unsaved sources and keeps the last result only during
the visit.
