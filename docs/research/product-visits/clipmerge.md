# Keeping the right passage after a correction

[Current contract](../../../apps/browser-extension/README.md#compare-saved-copies)

A field worker marked “The lamp flashed twice.” in the evening entry of
a May survey and wrote “Evening watch only.” The same URL in June has
a new afternoon entry and a corrected evening time. The sentence now
appears three times. Reusing the second occurrence puts a private
observation on the wrong shift. Searching for the first match is worse.

## What is already saved

I opened these fictional articles in Connect. An identical submission
went through the existing duplicate check on stored address, capture mode
and Markdown. The corrected text made a separate clip. Saved let me open
either one. Find text could find the phrase across both. The reader could
mark a new range, but checking the other version and retaining the note
required leaving the reader and recreating the decision from memory.

That gap matters even when the text is identical. A reused address can
carry a new attribution or a different edition. Capture can also discard
an ordinary page anchor. Neither address equality nor a successful text
search establishes that these are the same observation.

## What survives a change

I followed public documentation and the versioned implementations below.
These observations cover the described actions. I did not sign in, transfer
personal data, test interoperability or copy another client's code.

| Evidence | Action and result | Decision in Connect |
| --- | --- | --- |
| [Zotero, adding items](https://www.zotero.org/support/adding_items_to_zotero) | A web page can be saved with or without a snapshot. Opening an item can use its saved snapshot, while the URL opens the original site. | Compare the two retained texts offline. Identify the copies by capture time and clip ID, separately from the page address and publication date. |
| [Readwise Reader, parsing](https://docs.readwise.io/reader/docs/faqs/parsing) | Keeping the initial parse preserves the context for annotations. The FAQ warns that deleting and saving again to refresh content loses associated highlights and notes. | Make retaining both copies the default. Treat the correction as a destination for one deliberate copy operation. |
| [Hypothesis, orphaned annotations](https://web.hypothes.is/help/what-are-orphans-and-where-are-they/) | When the original text cannot be anchored, an orphan can still be found in activity. The annotation card indicates the lost anchor. | Keep the old words and note readable when no target remains. Offer a new wording choice without erasing the original evidence. |
| [Obsidian Web Clipper 0.11.7, range context](https://github.com/obsidianmd/obsidian-clipper/blob/0.11.7/src/utils/highlighter.ts#L377-L390) and [range comparison](https://github.com/obsidianmd/obsidian-clipper/blob/0.11.7/src/utils/highlighter.ts#L993-L1002) · [MIT](https://github.com/obsidianmd/obsidian-clipper/blob/0.11.7/LICENSE) | The highlighter records up to 20 characters around endpoints. Its comparison code uses element paths and passes context to text lookup. | The offline string has no live element tree. Show neighboring words, reading part and character for each exact match. Let the reader judge changes to neighboring text. |
| [wallabag 2.6.12, entry controller](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/CoreBundle/Controller/EntryController.php) and [annotation entity](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/AnnotationBundle/Entity/Annotation.php) · [MIT](https://github.com/wallabag/wallabag/blob/2.6.12/COPYING.md) | A duplicate check can return the existing entry. Reload fetches content separately. An annotation stores quote and ranges separately. | Distinguish capture identity from placement. These sources alone do not establish what happens to every range on reload. |

## Try to disprove the match

Open the June Harbor survey in **Connect → Web clipper → Corrected page**.
Choose **Compare copies** and limit the source list to marked copies. The
West station has a different saved route fragment. Only the May East
station copy appears. Inspect the inserted station, the change from
19:30 to 19:45 and the closing correction. The original evening highlight
began at character 69. The second match now starts at character 70. It is
only one character away and still wrong. Choose match three, character
116, and include the note. The reader opens on the evening occurrence.

Reverse the decision for “nine”. The revised ferry time is “ten”. Even
if the new page contains “nine” elsewhere, select the corrected wording
in the destination and review the passage. Leave the old reminder with
the old timetable unless it still applies. The retirement sentence
disappeared entirely. **Keep both** is a complete outcome there.

On a wide tab the two times and surrounding sentences fit beside each
other. Stacking them pushed the choice below the first screen. At panel
width, stacking keeps the complete lines readable. In the first design
I had to remember the new wording while choosing a replacement. The
destination text now opens beside the old context or directly below it.

## Boundaries

This comparison covers one pair of stored texts in one profile. A sparse
source search can traverse the library. Large rewrites use paged regions
instead of an unlimited word alignment. A region may contain unchanged
words. Searching repeated text is independent of this approximation.
Choosing an occurrence never implies consent to include its note.

For a team tracking a shared annotation as a live site evolves, an
activity view such as Hypothesis addresses a different need. Connect
retains independent local copies. It has no ongoing synchronization,
link between the two notes, inferred equivalence across addresses or
way to recover a fragment absent from the saved address.
