# Which sighting did I already save?

[Current contract](../../../apps/web/src/knowledge/memo-import.md)

A walker records “Finches at dawn” at 08:05 on June 1 and again on June 2.
They save the first observation and deliberately skip the second. The save
reply is lost. In the open review, retrying the same request recovers the
first copy. After leaving and opening the same flomo file, both entries
used to look new. A comparison can find the words in Notes. It cannot
recover the walker's decision about June 2.

## What survives a move?

[Zotero's transfer guide](https://www.zotero.org/support/kb/transferring_a_library)
recommends syncing the same library or moving its data directory. An export
can break links from a word processor and lead to duplicates on later sync.
Choose that native route if preserving a library's identity matters.

[Memos](https://usememos.com/docs/usage/export-import) lets a destination account
preview a ZIP, see matching IDs and decide how to handle them. Its
[importer](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/server/api/user_service_memo_import.go#L132-L212)
([MIT](https://github.com/usememos/memos/blob/09a874553a767d0b627c430b896809cf4cf8c3e6/LICENSE))
checks ownership before skipping or replacing a matching UID. Choosing
copies repeatedly can create more copies. Keep the original archive for that
richer transfer. Web Notes creates private memos with new identities. Even
an exact copy of yesterday's text cannot authorize an update.

[flomo](https://help.flomoapp.com/basic/storage.html) can export all entries
or a subset by tag or search as HTML. Filtering tomorrow might move June 2
to position one. The [Goodreads review](../../../apps/web/src/library/personal-goodreads-import/progress-file.ts)
can relocate a unique book using bibliographic fields. A memo has no equivalent
key. Trying to manufacture one would also put the writer's words in the
progress file. The [folder transfer](../../../apps/web/src/knowledge/folder-record.ts)
uses fingerprints, a destination and addresses for later reads. Here the
destination is one account and the source is one ordered file. Bind a position
to the exact file and name, including bytes outside the text. This deliberately
refuses a fresh export or a repacked ZIP, even with identical writing.

## Come back with evidence

During a pause, download a private file. Reopen the source, load the file
and inspect the proposed counts before resuming. A writer with the earlier
lost-reply file sees an issue and can compare the existing copy before deciding.
The file downloaded after retry holds a recorded copy at position one and a
skip at two. No command, writing or selection travels. A digest catches the
wrong input. Anyone able to edit a local file can change its decisions. Treat
each recorded address as a suggestion to check with current read permission.
Swapping two real addresses in my example still produced a plausible count.
Checking item one rejected the second item's text despite the current version
IDs. The original record passed the same check.

I tried the same operation with a 1,024-entry Memos ZIP. After saving one
item and skipping the next, I opened the saved memo in Recent and added
“on the estuary”. Reopening the ZIP and resuming showed one recorded
copy, one skip, 1,022 unresolved and zero newly saved. Verification flagged
the change. Even though its new text no longer matched the source, the next
group of 100 started at item three. Text matching alone would have offered
the first item again.

## Does a divider start a new note?

[Obsidian's Google Keep import](https://help.obsidian.md/import/google-keep)
offers a template preview before conversion and distinguishes the source
title from the imported one. Templates make sense for varied types of note.
The [Browser backup](../../../apps/browser/src/workspace/note-files.ts)
has just a title and body per position. A preview with one choice about
the first line answers the question a writer has when moving to untitled memos.

Two notes called “Count” had different bodies. The first included the
[reading export's divider](../../../browser/docs/notes.md#take-notes-to-another-workspace)
between paragraphs. A third consisted of the title “South bank”. The reading
file came through as one memo. Splitting on the divider would have yielded
four. The JSON backup previously failed at the picker. Now the same review
shows three entries. I kept the first title, saved the second body alone
and kept the third title as the entire memo. Recent showed three distinct
copies. On repeat, all three openings matched and each full-text check
explained the match. None started selected.

## Limits of the visit

I used the installed Web route in the [lost-response example](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
with synthetic files and in-memory operations at desktop and phone widths.
The external comparisons come from public documentation and source inspection.
No live account migration, cross-device download or service failure was simulated
outside that fixture. A stale file can miss a later save. Inspect current copies
and keep the latest record. If a destination gains a durable account-scoped
source identifier and a way to reconcile interrupted writes, revisit the
exact-file restriction and per-copy checks.
