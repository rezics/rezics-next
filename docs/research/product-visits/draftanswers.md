# Which answer did I use in this memo?

[Current contract](../../products/personal/conversations.md#check-a-saved-reply-from-notes)

A writer wants to check one answer against the question while revising a private
memo. The question contains details that should stay out of the memo. Use the
temporary shortcut when both the writing and the draft are still at the versions
the writer reviewed.

## A position belongs to a source

[Zotero’s note guide](https://www.zotero.org/support/pdf_reader#adding_annotations_to_notes)
describes bringing selected annotations into a note with links to the source
page. That makes it possible to check context without copying the whole page.
In [Zotero 7.0.15](https://github.com/zotero/zotero/blob/7.0.15/COPYING),
the [note editor records](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L1443-L1449)
an attachment URI, annotation key and position alongside the page label.
[Opening the annotation](https://github.com/zotero/zotero/blob/7.0.15/chrome/content/zotero/xpcom/editorInstance.js#L486-L501)
uses the attachment and position. A visible page label alone would be ambiguous.
The comparison comes from the published manual and AGPL-3.0-or-later source.

In Dialogue, the [memo projection](dialoguewriting.md) deliberately leaves
identifiers out of the writing. An answer number has the same weakness as a page
label. The [shortcut](../../../apps/web/src/conversations/draft-answer.ts)
keeps one position in memory separately from the memo. Only an acknowledged save
binds it to a memo. It follows the same short lifetime as the
[Notes return](../../../apps/web/src/knowledge/memo-return.ts). A writer can
remove it without revising either document.

## Two copies of the same question

In the [saved draft example](../../../apps/web/src/stories/content/dialogue.stories.tsx),
messages 38 and 40 ask the same question about a signal. Both follow message 37.
Answer 39 mentions a replacement lens. Answer 44 describes two lights. Numbers
41 and 44 even share a model label.

1. Compare the replies under 40 and choose 44. Leave the question unchecked in
   memo review. The saved heading identifies 44 and marks the parent as omitted.
2. In Notes, inspect 44. Previous in branch leads to 40 and then 37. A text
   search could have found 38 first. Counting backwards would have led to 43.
3. Close the reading and continue writing. If the source changed, even an
   identical title and message ID cannot establish which answer was saved.

The [reader](../../../apps/web/src/conversations/draft-answer-return.tsx) checks
the current memo version and revision, then reads one private draft under the
current account. It checks draft revision, position, message ID and parent before
showing visible text. Earlier messages follow the parent chain. A directed reply
can refer elsewhere without changing the path. No extra reads occur when stepping
through this branch.

For a paper that needs a checkable source next month, use a citation to an
accessible published turn when one exists. This shortcut cannot establish lasting
provenance or give a collaborator access. Keep private material private if
publication would disclose more than the writer can share.
