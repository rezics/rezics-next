# Which volunteer logs should move to fieldwork?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A river group has a hundred private notes. Two seasons share a prefix.
The boardwalk repair and the inlet survey belong in `fieldwork`. The
training walk from the same year still belongs in `trip/2025`. One survey
already has both names. The afternoon's unfinished report is still open.

**Use Notes for a correction to selected memos.** Start in the results,
choose **Tag memos**, and carry the selection across pages. Add a label
when both ways of finding a memo matter. Replace one exact label when
the old search should stop finding just those records. Keep the open
memo in the editor. Review its own labels there.

## What does each action mean?

I read these public manuals and source files. I did not sign in to the
other products or measure their performance. The choices for Notes are
my interpretation of the differences.

- **[Apple Notes on iPhone and iPad](https://support.apple.com/en-us/102288)**
  starts a group addition from the folder list. Select notes, tap Tags,
  pick the names and confirm. The tag browser can find the resulting
  notes. The [iPhone guide](https://support.apple.com/en-euro/guide/iphone/iphedddbfdf9/ios)
  starts rename from the tag itself. Keep the distinction between
  selecting notes and acting on a name. In Notes here, the review shows
  both the dated openings and the labels being replaced. A tag with a
  slash is a literal name in this product. Apple's single-word rules
  would make a poor validator for our existing labels.
- **[flomo](https://help.flomoapp.com/basic/tag.html)** puts rename in the
  tag's menu on both desktop and phone. A slash can move a label under a
  parent. The deletion choice distinguishes stripping a label from
  sending related notes to the bin. That distinction matters even for a
  rename. If a memo already has both names, keep its existing destination
  spelling and remove only the old membership. No memo goes to Trash.
- **[Memos](https://usememos.com/docs/usage/tags)** extracts tags from
  Markdown and documents ancestor membership. In the
  [MIT implementation](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE),
  [tree construction](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/TagTree.tsx#L51-L84)
  creates nodes for segments. The [row controls](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/TagTree.tsx#L133-L179)
  distinguish opening a branch from choosing a label. Retain the full
  path at confirmation. Replacing text in the report could change a
  quoted hashtag and still leave the saved REZICS label untouched.
- **Joplin** guards [adding a note](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/models/Tag.ts#L74-L102)
  against an existing association. [Setting all titles](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/models/Tag.ts#L197-L232)
  deduplicates lowercase NFC titles, then removes previous associations
  outside the resulting set ([AGPL-3.0-or-later by default](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/LICENSE)).
  A single shared replacement array for a whole selection would erase
  unrelated tags. Compute each result independently using the
  [native normalization and version rule](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo).

**When would the answer change?** Suppose every future walk under
`trip/2025`, `trip/2026` or `trip/2027` must appear under `trip`.
Even five perfectly reviewed groups of twenty cannot include tomorrow's
first 2027 capture. Prefer Memos for the inherited relationship or
flomo for moving a branch by name. In Notes a prefix
[finds choices](tagdesk.md). It conveys no authority to edit descendants.

## What survives a partial save?

Use the [synthetic Web visit](../../../apps/web/src/stories/content/knowledge/knowledge-memo-tags.stories.tsx).
Leave a line in the composer. Select logs 1–5, 7 and 8, then 22 on the
next page. Choose `trip/2025` and the existing `Fieldwork` spelling.
Log 2 already carries both. Log 3 belongs to 2026. Log 4 has twelve
labels, so replacing one fits, while adding one would require a separate
choice about which to give up.

Log 5 changes elsewhere and gains `Water quality`. Log 7 refuses a save.
Log 8 saves but loses the reply. **Issues** takes you to 8 first. Retry
the identical request.
Review the current versions of 5 and 7 and check the new proposal before
saving the remaining three. Search the destination again. The corrected
text and additional label on 5 matter as much as the new label. Reopen
1 for its import date, pin and linked material. Add a fresh label to 3
and 4. Replace one site label on 4. Visit Research table, return to Notes
and reopen 4. All eleven other labels should remain. Reversing the whole
group would also remove pre-existing memberships such as the one on 2.

The twenty-first memo forces another list read. The selection stays at
twenty summaries regardless of archive size. A hundred changes require
at least five confirmations and one conditional command per changed
memo. Each command updates at most twelve memberships in each direction.
Only an explicit recovery read needs a full memo here. Independent saves
can take time, so the writer can stop between commands. These bounds
describe the [caller](../../../apps/web/src/knowledge/memo-tag-batch.tsx)
and [Kernel writes](../../../services/kernel/src/content/memos/commands.ts).
The fixture establishes neither a database timing nor atomic group updates.
