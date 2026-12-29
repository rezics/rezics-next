# Did the last memo arrive, and which day should I open?

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

A writer brings 1,024 short observations into Notes on a laptop. The connection drops during
a save. On a phone in another time zone the expected day looks empty. **Check the archive,
the individual save and the local date separately.** Repeating the import can create a second
copy even if the first is hard to find.

I visited the public manuals on 27 December 2026 and inspected the linked release sources.
The local observations below use synthetic data and the Web functions at REZICS `d09ffd07e7`
with Bun 1.5.0. I isolated unrelated session and ID dependencies and simulated account
responses. No accounts, uploads, running vendor clients or live database were involved.
The examples measure selection and comparison behavior. They give no throughput estimate.

## How small can an oversized export be?

[Memos](https://usememos.com/docs/usage/export-import) lets an administrator download an
account archive. Its destination uploads and validates the ZIP before preview. In 26.11.3 the
[archive reader](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/core/memoexport/reader.go#L20-L68)
allows up to a million directory entries, with separate expansion and record limits. That
ceiling says little about how many items another reader can open.

REZICS [previews locally](../../../apps/web/src/knowledge/memo-import-preview.ts).
I generated uncompressed ZIPs with Python `zipfile`, passed each as one `File` to
`previewMemoImport` and counted rows with bodies. Use a Memos 1.0 user manifest with counts,
then `memos/m0.json` and `memos/m0.md` onward. Give each normal private record the matching
UID and content path, creator `sample`, and creation and update time `2026-03-09T03:59:59Z`.
Write `Entry 0`, `Entry 1` and so on. For the controls add one-byte files named
`attachments/0.txt` and `attachments/1.txt` without referencing them.

| Memo pairs | Extra files | ZIP entries including manifest | Bytes in this run | Preview |
| ---: | ---: | ---: | ---: | --- |
| 1,023 | 0 | 2,047 | 431,447 | 1,023 bodies |
| 1,023 | 1 | 2,048 | 431,558 | 1,023 bodies |
| 1,023 | 2 | 2,049 | 431,669 | Limit before review |
| 1,024 | 0 | 2,049 | 431,876 | Limit before review |

The [ZIP index](../../../apps/web/src/studio/hosted-import-archive.ts) counts every name,
including ignored files. Even perfect compression leaves that count unchanged. For these
small records, extract the pairs and choose 64 complete pairs at a time. That meets the
128-file limit and takes 16 reviews for 1,024 memos. Saving every row takes seven page
actions per review and 1,024 separate creates if all succeed. Larger bodies can hit the
16 MiB expanded or retained budget sooner. Keep a list of completed groups and check
the first and last UID in each. A fresh review has no memory of the previous selection.
Choosing Markdown alone loses the source date.

## What can a second import recognize?

**Memos checks ownership.** The [26.11.3 importer](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/user_service_memo_import.go#L132-L212)
defaults to skipping an owned UID. Replacing and making another copy are explicit choices.
Failures can coexist with successful writes. There is a useful exception to the
[format's repeatability goal](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/docs/design/memos-export-format.md#L24-L28).
If another account already owns UID A, the first import creates B. A second import still
looks up A. While the collision persists, the same branch can create C even with the
default policy. This follows from the source, without running the service.

**flomo offers a choice.** [Export by tag and again by search](https://help.flomoapp.com/basic/storage.html)
and the same note can appear in both HTML exports. The page must stay open during preparation.
[Web Labs](https://help.flomoapp.com/basic/import.html) takes its own standard ZIP or a folder
in Chrome, restores text and lets the writer skip detected duplicates or proceed. The guide
leaves the comparator, archive ceiling and interrupted retry behavior unspecified. Two
identical lines recorded on successive days would distinguish some policies. Neither this
archive nor Joplin JEX is a [supported Notes input](../../../apps/web/src/knowledge/memo-import.md).

**Joplin separates backup from synchronization.** [JEX preserves notes and metadata](https://joplinapp.org/help/apps/import_export/).
In 3.7.27 [extraction](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/interop/InteropService_Importer_Jex.ts#L9-L30)
precedes [ID remapping and saves](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/interop/InteropService_Importer_Raw.ts#L18-L149).
Each run starts a fresh map, rewrites note links and saves new notes. A second run can create
another set even when tags are reused by title. A [sync conflict](https://joplinapp.org/help/apps/conflict/)
instead preserves the local version in a conflict notebook and installs the remote version
for comparison. Reimporting the backup cannot choose between those edits.

### One different example can hide an exact copy

The earlier [transfer study](../product-visits/transfernotes.md) found distinct endings
behind identical excerpts. Reverse the question. Can **Check full text** exclude a prior copy?

1. Use a file containing 160 lowercase `x` characters followed by `east`. Give two saved
   candidates the same capture second and excerpt. The higher ID ends in `west`, the lower
   in `east`. Whole seconds are normal in [Memos exports](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/docs/design/memos-export-format.md#L94-L98).
2. Feed the first candidate to [compareExcerpts](../../../apps/web/src/knowledge/memo-import-overlap.ts),
   check its body with `compareText`, then supply the second candidate on the last page.
   I used one summary per call to isolate the tie. The comparison ended with two examined,
   no continuation and **different**. Checking the second body directly returned **same**.
   The first candidate already matched the instant, so it kept the sole example slot.
3. Search for the distinctive ending before creating another copy. If the goal is exhaustive
   review, a way to inspect the next matching candidate would change the outcome. Keeping
   every matching body in the browser would make memory grow with the account.

I also sent three simulated writes through [MemoImportVisit](../../../apps/web/src/knowledge/memo-import-visit.ts).
Return an uncertain result, retry in place, then choose and save the same pair in a new visit.
The first two requests shared a key. The third had a fresh key. Retry the pending row on
the laptop while it remains open. After reload, compare saved copies before selecting again.
An edit on another device has its own [version check](../../../services/kernel/src/content/knowledge-contract.md#private-memo-operations).
On a stale edit keep the draft and reread the head. A second import cannot merge the edits.

## Which day contains the last line?

Memos [selects creation or update time](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/lib/calendar-utils.ts#L47-L76)
and its [monthly calendar](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/web/src/components/CalendarView/useMonthMemos.ts#L12-L55)
requests 500 rows at a time until all pages arrive. A busy month still accumulates every row.
[flomo](https://help.flomoapp.com/advance/search.html) exposes custom date ranges and tags on
phone and desktop without specifying time-zone rules. In [Joplin](https://joplinapp.org/help/apps/search/),
`created:20260308 -created:20260309` selects one local day. Its [query builder](https://github.com/laurent22/joplin/blob/80dea1733bce382728c1f665e3d7728395c257ad/packages/lib/services/search/queryBuilder.ts#L231-L338)
uses an inclusive lower bound and exclusive upper bound on user creation time.

In Notes choose **Use original dates**. With `process.env.TZ` set as below I called
[midnight](../../../apps/web/src/knowledge/memo-days.ts) with the day label and again with
the next-day flag. Calling `day` on the same instant gave different labels across devices.

| Device zone | Journal day | Start UTC | End UTC, excluded |
| --- | --- | --- | --- |
| America/New_York | 8 March 2026 | 8 March 05:00 | 9 March 04:00 |
| Asia/Shanghai | 9 March 2026 | 8 March 16:00 | 9 March 16:00 |
| America/New_York | 1 November 2026 | 1 November 04:00 | 2 November 05:00 |

At `2026-03-09T03:59:59.999Z` the laptop in New York shows 8 March and the phone in
Shanghai shows 9 March. One millisecond later both show 9 March. Adding 24 hours to the
first start includes an extra hour. Doing so in November drops the last hour. If the
original date was omitted, look on the local import day instead.

On the phone, [open Journal](../../products/personal/knowledge.md#revisit-a-day) or search
both dates with the same phrase. Start a fresh search on that device. To distinguish a missed
day from an unfinished [search](../../../services/kernel/src/content/memos/search.ts), place
128 short nonmatches ahead of the only match on that day. The first text window can be empty
with a continuation. Follow it to reach candidate 129. The 4 MiB text budget can end a window
earlier. Restart after a concurrent edit to an already examined row. Even a completed search
covers only current active writing. Check Trash and saved revisions separately.
