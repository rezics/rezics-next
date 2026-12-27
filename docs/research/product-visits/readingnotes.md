# Can I keep a translation note after losing one of the passages?

[Current contract](../../../apps/web/src/library/continue/parallel-reading.md)

**Use Library for a private observation about two saved paragraphs on one browser.**
Keep an authorized translation workspace for line editing, shared review or a durable
copy of a source. [The first comparison](parallelreading.md) let a reader check a
discrepancy and return from either chapter. Closing the page lost both the choice
of passages and the reason to revisit them.

## Three decisions at the source

These are observations from public documentation and inspected source. They establish
the documented interactions, without a signed-in Reader or Hypothesis account or a
KOReader device.

**What did I write?** In [Readwise Reader](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes),
a note on the whole document goes in Notebook, accessible from the information control
on mobile. A note on a highlight has narrower scope. A desktop tag notebook lets the
reader move between highlights and inspect each parent in the sidebar. On mobile the
document action on a highlight returns to its location. A document note would lose which
two paragraphs prompted a correction. A shared tag could gather twenty highlights
without saying which two belong together or in what order.

**What changed?** [KOReader’s highlight editor](https://koreader.rocks/user_guide/#L2-editinghighlight)
lets a reader add a note or edit the displayed selection. Editing the selection changes
the exported wording, while the page still shows the original. In [v2025.10](https://github.com/koreader/koreader/blob/v2025.10/COPYING)
(AGPL v3), the [details view](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L1137-L1154)
displays the additional note and uses the saved position for the jump.
[Search](https://github.com/koreader/koreader/blob/v2025.10/frontend/apps/reader/modules/readerbookmark.lua#L1565-L1575)
can consider both highlighted text and notes. Library can offer the positional jump
and a search over the reader’s wording. An editable quotation could be mistaken for
evidence after the source disappeared.

**What remains when the text moves?** [Hypothesis](https://web.hypothes.is/help/what-are-unanchored-annotations/)
places annotations whose target text can no longer be found in Unanchored. Its card
can still display the old selection struck through. Reader likewise describes keeping
an extension highlight in Notebook when the position cannot be matched confidently.
My inference is that finding the thought and locating the source must succeed or fail
independently. Library can preserve the thought without keeping any passage text.
Another edition is never evidence that the original passage is still readable.

## Try the decision in Library

In the [local example](../../../apps/web/src/kernel/fake/library-passage-directory.ts),
two bookmarks on page two have the name *The key*. Inspect the second one, from
*The last boat*, and compare it with *La clé*. A numbers the stair. B refers to the
last one and omits the hint about the previous owner. Choose **Save both places**
and write “B loses the number and
a clue to who held it first.” A later reader needs the A and B order to make sense
of that sentence. Swapping the display must leave that record with its original pair.

Return to Account bookmarks on the first page. Search **Find a pair or note** for “clue”.
Selecting it restores both references without walking the publication directory.
On a phone the chapters follow each other, on a larger screen they share a row.
Each has its own source action. Open the translation and return to the pair.
Repeat with the [translation withdrawn](../../../apps/web/src/stories/library/shelf/library-page-states.stories.tsx).
The personal observation and English passage are still useful. The French side can
offer a retry, with no cached line and no jump into a different release.

Library already owns exact account bookmark resolution and the return from Reader.
Keeping a bounded [browser record](../../../apps/web/src/library/continue/comparison-notes.ts)
there avoids a second visibility decision in a publishable notebook. Finding one
observation among 128 needs no source read beyond account admission. Opening it
costs the same two checks as a new comparison. The trade is device loss. Clearing
site data removes the notes, even though the bookmarks remain in the account.

## When the recommendation reverses

A translator submits a corrected paragraph from a laptop. A reviewer on another device
must compare the submitted wording with the licensed French original after withdrawal.
Even a perfect match for “clue” on the laptop proves neither what the original said
nor what the reviewer received. The browser note cannot serve that job. Reconsider
when the workflow preserves authorized versions, identifies the intended reviewer
and verifies access to each source at review time.
