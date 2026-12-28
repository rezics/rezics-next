# Keep the first page before choosing a book

[Current contract](../../../apps/web/src/knowledge/writing.md#save-an-unfiled-page-as-a-memo)

The reading group has a meeting place and two tasks. Nobody has picked a book.
[Starting a private page](firstpage.md) already lets the writer compose before
choosing a Subject. Previously, keeping that page past the end of the visit
required a notebook or an [unencrypted file](unfinishedpage.md).

[Craft Quick Entry](https://support.craft.do/en/introduction/quick-entry)
separates writing from choosing a destination. A private account
[memo](../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations)
already has the right ownership and needs no Subject. The title can travel
as a heading. [ProseMirror’s document model](https://github.com/ProseMirror/prosemirror-model/blob/1.25.4/src/node.ts#L303-L346)
keeps marks and nested content in JSON. We compare the return conversion
against the whole page before offering Save. A plain text excerpt would lose
the checkboxes. A regular external link would lose its destination on return.

## One saved memo after a missing reply

In [Write from a memo → First Save](../../../apps/web/src/stories/content/knowledge/knowledge-memo-insert.stories.tsx),
I started in empty Notes. I named the page *Before the garden opens*, put
*south gate* in bold, added two tasks and checked the first. I chose **Save
as private memo** and confirmed the copy. The in-memory account accepted it
and withheld the reply. **Back to draft** kept both tasks. I reviewed
**Retry this save** and retried. **Open in Notes** encountered a failed read.
**Read current version again** opened the single saved memo with one task left.

Later I chose **Write in a notebook**, reviewed the memo, added it and
extended the second task. Only then did I choose *The Little Prince* and
create *Reading outside*. The saved page *The rose garden* kept the earlier
title as a heading. **Back to saved memo** showed the unchanged second task.

I also added *Bring an umbrella* while the reply was missing. Retry showed
only the original sentence. After confirmation the new text stayed in the
editor, and leaving required a decision. A custom page language prevented
saving a partial copy. Returning to the page kept that language.

The local Web visit used the installed editor at 390 and 1280 px with
synthetic account, catalogue and storage responses. No live account or
cross-device delivery was involved.
