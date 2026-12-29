# Which estuary reports carry a correction?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A surveyor has half a memo in the editor. The earlier entries say “Recheck west
gate before high tide.” Two have the same excerpt and capture time. The names
`Estuary` and `Correction` occur only in their labels. Searching the prose misses
both. Replacing the site label with the second label brings in Harbor reports.

**Require both labels in Notes.** In the active timeline open **Filters**.
Choose `Estuary`, then reopen **Filters** and type `Correction` under **Also
tagged**. You can also type both before applying. Use the capture dates to
limit the season. The two chips remain visible beside the results. Check
the short identifiers when excerpts and dates tie. Filtering leaves the
unfinished memo in the composer.

| Saved labels | Keep the report? |
| --- | --- |
| Estuary, Correction/2025 | No. The slash belongs to the name. |
| Harbor, Correction | No. The site differs. |
| ESTUARY, correction | Yes. Case does not distinguish labels. |

The [label rules](../../../services/kernel/src/content/knowledge-contract.md#organize-and-find-a-private-memo)
also normalize width and repeated whitespace. Entering `Estuary` and `ＥＳＴＵＡＲＹ`
asks for the same tag twice. Change the second field or leave it empty.

## What other finders teach

- [Joplin search](https://joplinapp.org/help/apps/search/) requires both
  tags in `tag:office tag:important`. Its `any:1` switch allows either.
  The [3.7.27 query builder](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/search/queryBuilder.ts#L193-L215)
  separates required and excluded terms and looks up matching notes through
  the tag association table ([license](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/LICENSE),
  AGPL-3.0-or-later by default). Keep the required pair visible in two
  fields. The phrase box stays available for the writer's own words.
- [Memos Views](https://usememos.com/docs/usage/views) distinguishes
  membership in `tags` from the `tag` alias that includes descendants.
  The [26.11.3 Web filter builder](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/hooks/useMemoFilters.ts#L60-L90)
  emits the tree form for tag search and a separate condition for text
  ([MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE)).
  The older `Correction/2025` entries illustrate why exact membership
  matters here. A team that deliberately wants all years under one branch
  would have a better starting point in Memos.

## When the first group misses

The [reader](../../../apps/web/src/knowledge/memo-window.ts) sends the first
label with the usual phrase, date, checklist, pin and order criteria.
It checks the second label in the returned summaries before deciding to
stop. The extra field stays in the private visit. No body is needed for
that comparison.

Suppose eight pages each return twenty Estuary entries and none has the
second tag. If more remain, **Continue search** reaches the next group.
The first two rows there could be the twins. A failed page leaves the
search unfinished. Retry at that boundary. Remove **Also tagged** to
return to the previous Estuary page when the other criteria still match.
Clearing both tags can take you back to the original timeline page.

This works best when the first tag is selective. If only twelve entries
are corrections among thousands of Estuary reports, choose `Correction`
first and enter `Estuary` second. The result rule is symmetric. The
amount of reading depends on the first choice. The progress number counts
candidates checked in the group and cannot tell you how many matches
exist across the account.
