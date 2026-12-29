# Keep two drafts apart when the connection drops

[Current contract](../../capabilities/knowledge/objects.md#private-memos)

[Keep a copy when a memo won’t save](../../products/personal/knowledge.md#keep-a-copy-when-a-memo-wont-save)
describes how to rescue the current draft.

A field worker pins a reminder to carry a tide chart, adds a tag and
[sets it aside](memoreturn.md) to check a measurement. They write the
measurement in a second memo. The save loses its reply. The first retry
also fails. The train is about to enter a tunnel and the worker has one
last detail to add.

The most useful copy is the writing in front of the worker **now**.
Give each draft its own way out of the failed editor. Leave the question
of what actually reached the account to the original retry.

## Which copy can the writer trust?

These comparisons use public code and manuals. They describe the source
and documented interactions, without a vendor sign-in or a claim about
live delivery.

- **Memos**, [d45e355, MIT](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/LICENSE).
  The [editor](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/README.md)
  puts a new memo in an outbox and can show that it is still waiting to
  be sent. An edit to a saved memo goes directly to the server. The
  [draft cache](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/web/src/components/MemoEditor/edit/services/cacheService.ts)
  also makes a synchronous checkpoint while IndexedDB work is pending.
  That design has a real advantage if the device shuts down before the
  writer acts. It depends on keeping private content on the device.
- **Joplin** puts the local version in a separate notebook on a
  [conflict](https://joplinapp.org/help/apps/conflict/). The writer
  can read both versions and carry a change across by hand. For backups,
  its [JEX export](https://joplinapp.org/help/apps/import_export/)
  preserves metadata including tags and supports reimport. That is
  stronger when the task is restoring a collection. Here the first
  memo may never have entered a collection.
- **REZICS notebooks** have a [file of changes](../../../apps/web/src/knowledge/history-recovery.md#keep-unsaved-writing).
  The owner can take selected kinds of edits during an uncertain write
  and compare them against a known base later. A first memo may have
  no base. The [guest writer](../../../apps/web/src/knowledge/memo-visitor.tsx)
  already lets a person inspect plain text, download it or select it
  manually. Its confirmation also affects leaving the guest page. A
  signed-in writer still needs the original retry even after copying.

## The same visit in Notes

In the [signed-in editor](../../../apps/web/src/knowledge/memo-workspace.tsx)
the lost response locks switching and the archive controls. Full editing
access still allows later typing. With capture-only access the editor
itself can lock. Neither case should require a successful server read to
see a separate draft that was already set aside.

Under **Keep a copy**, choose **Paused draft** to inspect the chart
reminder with its pin and field notes tag. An unfinished tag search
appears separately. Close it, then choose **Current draft** to inspect
the bridge measurement. If the worker added “Read it at noon” after
saving, the copy must include those words. Review just one source at
a time. Use **Select all text** when automatic clipboard access or file
delivery fails.

The [plain-text projection](../../../apps/web/src/knowledge/memo-draft-copy.tsx)
takes one completed snapshot and its editor labels. It costs one pass
over that draft and a UTF-8 encoding for the reviewed file. There is no
timeline scan, link resolution, automatic upload or background archive.
The writer explicitly reveals spoilers. Typed URLs remain visible, while
link targets, formatting, account and revision identifiers, credentials
and retry data are outside the projection. Tags and pin state become
readable reminders. A text file cannot reconstruct the original memo or
prove who wrote it.

## Counterexample — the reply went missing after commit

The [blocked drafts fixture](../../../apps/web/src/stories/content/knowledge/knowledge-memos.stories.tsx)
stores the measurement before losing the reply. Creating another memo
from the copy would duplicate it. Retry the original save. Once it is
acknowledged, retry a failed read by itself. With no later typing the
measurement is now saved and only the paused draft needs a copy. With
later typing the extra sentence still needs its own revision.

If the account changes or access ends, the review must disappear along
with the editor. A file or clipboard entry the writer already took
remains outside the app. When the page has already closed, only saved
writing and copies the writer kept elsewhere are available.
