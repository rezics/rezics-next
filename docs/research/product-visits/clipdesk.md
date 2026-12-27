# Can Connect take a reader back to the right sentence?

[Web clipper and Read later](../../../apps/browser-extension/README.md#highlights)

**Use Connect for private close reading of a saved copy in one browser profile.**
Imagine a field recording transcribed as “Two knocks, then silence.” Three takes
have that caption. Only the last was made with the cable disconnected. A search
that opens the right article at the first occurrence still gives the reader
the wrong evidence.

This visit covers clipping (04) and reading later (06). It starts after the
reader has chosen which page material to keep. The unit of return is one
highlight in one saved copy. A citation without text cannot support this visit.

## What the public references show

I read the linked public guides, specification and source. I did not sign in,
capture a live article or test paid features. The decisions in the last column
are interpretations for Connect.

| Reference and operation | Documented behavior or source observation | Decision for this visit |
| --- | --- | --- |
| [Raindrop.io Highlights](https://help.raindrop.io/highlights) | Select text, save a highlight, optionally add a paid note. A sidebar filter finds highlighted bookmarks. Restoring highlights on visited sites needs site access. | Make marked words searchable separately from whole articles. Open the exact local occurrence. Installing an overlay on visited sites would change the permission decision. |
| [Reader on the keyboard](https://docs.readwise.io/reader/docs/faqs/highlights-tags-notes) | Paragraph focus, highlighting and note commands work from the keyboard. Notes can occupy a wide margin. Automatic highlighting on selection is optional. | Use the margin to compare takes. Let a phone reader jump to the list. Keep an explicit save step so selecting words for copying leaves no mark. |
| [Reader offline](https://docs.readwise.io/reader/docs/faqs) | An already open web reader can work offline and sync highlights on reconnection. | Reopen local text and notes after a restart. A second profile gets no implicit copy or later edits. |
| [Hypothesis orphans](https://web.hypothes.is/help/what-are-orphans-and-where-are-they/) | If source changes prevent a match, the annotation remains available with the old text and an unresolved state. | Preserve the evidence independently of live page changes. Never promise a live match from a local position. |
| [wallabag 2.6.12 Annotation](https://github.com/wallabag/wallabag/blob/2.6.12/src/Wallabag/AnnotationBundle/Entity/Annotation.php) · [MIT](https://github.com/wallabag/wallabag/blob/2.6.12/COPYING.md) | The entity separates annotation text, quotation and ranges. Its entry relation specifies cascading deletion. This describes data ownership, without proving how the UI resolves ties. | Tie marks to the copy's lifetime. Recover the quote from the immutable text and store only its range and note. Removing a queue entry leaves that copy available. |

The [W3C Text Quote Selector](https://www.w3.org/TR/annotation-model/#text-quote-selector)
allows multiple matches even with context. The [Text Position Selector](https://www.w3.org/TR/annotation-model/#text-position-selector)
depends on the representation staying stable. Connect can guarantee that property
inside a saved string. It cannot guarantee it for the live site. Local offsets use
the browser's string units and are private implementation details. They are never
published as W3C selectors.

## Walk the same evidence through Connect

| Reader's question | Entry, result and way back |
| --- | --- |
| Which version did I keep? | In New clip choose Article and inspect the preview and source. Save on device. Later, open the copy through All clips or resume a queued item in Read later. A capture of the same page at another time can be independent. |
| Can I mark two identical takes? | In the [reader](../../../apps/browser-extension/src/capture/reader.tsx), select a range or choose a line, check the quoted words and save an optional note. Mark the later take independently. The list gives each a position. Open either mark in the text to correct its note or remove it. |
| Where did I write “without the cable”? | Search Highlights across saved copies. Compare address, quote, position and note. Open the match and the reader focuses the marked range. Back keeps the query and page. A concurrent edit requires a refresh. A removed mark cannot redirect to another occurrence. |
| Can I send the quote without the observation? | In [Copy highlights](../../../apps/browser-extension/src/capture/highlight-copy.tsx), select just that take. Inspect the citation and words. Add its private note and source address only if wanted. Save Markdown or copy it. Back returns to the passage. A separate passage file carries reading progress and excludes annotations. |

On the local synthetic sound walk, putting all highlights below the text left
the other take outside the first desktop viewport. The margin kept both visible.
At panel width a separate column would force short lines. A count above the
text jumps to the list below it. These are Connect fixture observations, separate
from the reference evidence.

## When the recommendation changes

Suppose the sound journal inserts another identical caption and deletes the
last take. A collaborator on a different computer needs a discussion attached
to the *current* recording. Opening the last saved occurrence would silently
answer a different question. Connect can supply an excerpt for comparison.
It has no shared annotation identity, group discussion, synchronized position
or review of unmatched remote annotations. Keep a collaborative annotation
system for that workflow. For a saved selection, the existing
[Find passage](../../../packages/web-clipper/README.md#capture-and-return)
operation can attempt a live match on request. A tie stays unresolved.

A replacement for that second workflow would have to carry version and audience
across devices, expose ambiguous matches for human review and prove that revoking
access affects later reads. A Markdown file alone cannot provide those properties.
