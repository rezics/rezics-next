# Take private memos with you

Open **Import & export** in [Notes](README.md). Finish saving or resolving any edit first.
**Export this memo** starts with the open saved version. **Choose memos** starts empty.
Select up to ten across pages and filters, then choose **Preview**. Expand **Selected memos
and dates** to check the order and local times or remove a memo.

| File | What travels | [Import](memo-import.md) |
| --- | --- | --- |
| Plain text | UTF-8 text with line breaks. Multiple memos share one file with UTC save times in selection order. Formatting, list structure and ruby annotations are lost. | One text file becomes one new memo, subject to the 1 MiB input and document limits. |
| Notes JSON | One text snapshot per memo with formatting, dates, IDs, tags and pin state. | Review each body separately. Copies get new IDs. Choose whether to keep tags and pins and whether to keep original dates. |

For a copy with a reviewed date, **Original** shows when the source was captured and **Imported** shows
when this account created the copy. **Saved** identifies the revision going into the file. The list
and date filters use the original date in your local time zone. A memo without a reviewed date uses
its creation date. Plain text carries no import metadata.

Both formats omit Subject associations, inline link destinations and mention targets. Link text
and typed URLs remain. Mentions become `@`. Reveal spoilers explicitly to include a memo with
concealed text. Check the filename, size and contents before downloading. The browser can
accept a request without saving the file. If it does, try again or copy the complete contents
to a protected local file. A file or clipboard copy is outside the account. Keep it private and
respect the rights of other writers.

A changed or missing memo stops the whole file. Select its current version or remove it.
Retrying a failed read checks the selection again. Neither action writes to the originals.
For notebooks, use the separate [native backup and restore](restore-panel.tsx) controls.

## Keep a visitor's note

**Keep a copy** in the [visitor editor](memo-visitor.tsx) offers one unsaved note.
Use [REZICS document JSON](memo-text-file.ts) to keep the Text structure or
plain text to keep just words and breaks. The [two forecasts](../../../../docs/research/product-visits/visitorfile.md)
show why these choices can give different results. Neither file is encrypted.
Approve spoiler disclosure for the current snapshot before either preview.

The Web review lists eligible addresses as text. Opt in to include destinations.
Check the complete source with **View full file**. A blocked download or clipboard
write selects the contents for manual copying. Confirm delivery only after checking
the copy. Editing retires that review. Signing in leaves the draft behind. Open
[Import files](memo-import.md) separately to create a private copy.

The formatted file contains a single `rezics-document-v1` Text body. New unit IDs
replace editor IDs. There are no memo IDs, dates, ownership or filing fields.
Mentions become `@`. Only approved link addresses travel with labels. The review
decodes the emitted bytes using the import reader and checks the recovered tree
apart from the fresh unit IDs. If the file cannot round-trip, shorten the note
or choose plain text. The [visitor lifetime](README.md#keep-a-visitors-note) applies
to the choice, file bytes and delivery status together.

### Plain text selection

A trusted local host can call [`prepareVisitorMemoExport(select, signal)`](memo-visitor-export.ts)
without React, a DOM or generated messages. It reads no open page, clipboard or account and
writes no file. Supply a selector for one user-approved, immutable Text snapshot. It is called
at most once per request with the abort signal and returns `null` to decline or
`{ draft, revealSpoilers, current }`. Set `revealSpoilers` only with the writer's approval for
that revision. Abort on edit or departure and check `current()` again before delivery.

- `concealed` requires a new selection with explicit reveal approval. Like `cancelled` and
  `invalid`, it returns no contents.
- `ready` includes the reviewed text, exact UTF-8 bytes, filename and media type. The
  [import reader](memo-import-text.ts) must recover the same text including whitespace
  within 1 MiB of input, 10,000 lines and 2 MiB of serialized document data.
- `copy-only` preserves the complete reviewed text when the file would exceed a limit or
  change during import. Leave the choice of destination and confirmation to the writer.

## What the Web visit reads

[Selection](memo-export-panel.tsx) reuses the workspace list, its explicit continuation and
the same admitted owner operations. The eleventh selection leaves the first ten intact.
[Preparation](memo-export.ts) reads one active head at a time with link resolution off.
Each pass costs at most ten checked memo reads, independent of account size. The checks compare
the memo, version, revision and dates, including the original date when present. A change to a pin
alone can invalidate the selection. A later edit can still arrive after the corresponding check in a batch.

The [file contract](memo-portable-format.ts) limits each result to 8 MiB of UTF-8, including
separators and JSON fields. Each JSON entry keeps `createdAt` and `savedAt` as server times. It includes
`originalCapturedAt` only when the owner kept an original date. When importing the file again, review
that value or, if absent, the source memo's `createdAt`. The choice never modifies the saved body.
If either format overflows, it is unavailable in full. A preview
shows the first 2,000 code units with a control for the rest. Revealing concealed or complete
text, downloading and copying each require another pass and matching content. Closing invalidates
pending reads. The workspace retires the visit with the reader, session, admission or language.
There is no automatic retry, URL handoff or persistent selection.

[Mounted examples](../stories/content/knowledge/knowledge-memo-portability.stories.tsx)
cover cross-page selection, a version change during review, a failed read and concealed text.
