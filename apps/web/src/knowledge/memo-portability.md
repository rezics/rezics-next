# Take private memos with you

Finish saving or resolving any edit in [Notes](README.md). Open **Import & export**
under **More** on a phone. **Export this memo** starts with the open saved version.
**Choose memos** starts empty.

## Choose the files

1. Pick individual memos or choose **Select on this page** to add the remaining
   visible results in order. The selection can span filters and pages, up to 100
   different memos. To undo a whole page, use **Deselect page** when all its rows
   are selected. Expand **Selected memos and dates** to check or remove entries.
2. Choose **Preview** for one file. A larger selection opens **Files**. A file
   holds up to ten memos in selection order. Expand a date range to check its
   members and local times. Choose **Preview** on the file you want to read.
3. Choose a format and check what will travel. Download or copy each file separately.
   Return to **Files** to see the suggested filenames and which requests you made.
   **Previewed** can refer to just the opening of a long file. For a download
   request, check the actual file on your device before moving on.
4. **Edit selection** returns to the same list page and filters. Editing a part
   clears its status. Other parts keep their numbers and requests. If a file
   exceeds 8 MiB, **Split into two files** keeps all entries and divides its number
   too. For example, 2 becomes 2.1 and 2.2. Review each separately.

Leaving the export picker or closing the dialog clears this record. Import one
JSON file at a time. See [the second week of a field survey](../../../../docs/research/product-visits/memoarchive.md)
for a worked example.

## Choose a format

| File | What travels | [Import](memo-import.md) |
| --- | --- | --- |
| Plain text | UTF-8 text with line breaks. Multiple memos share one file with UTC save times in selection order. Formatting, list structure and ruby annotations are lost. | One text file becomes one new memo, subject to the 1 MiB input and document limits. |
| Notes JSON | One text snapshot per memo with formatting, dates, IDs, tags and pin state. | Review each body separately. Copies get new IDs. Choose whether to keep tags and pins and whether to keep original dates. |

For a copy with a reviewed date, **Original** shows when the source was captured and **Imported** shows
when this account created the copy. **Saved** identifies the revision going into the file. The list
and date filters use the original date in your local time zone. A memo without a reviewed date uses
its creation date. Plain text carries no import metadata.

Both formats omit Subject associations, connections between memos, inline link destinations and mention targets. Link text
and typed URLs remain. Mentions become `@`. Reveal spoilers explicitly to include a memo with
concealed text. Check the filename, size and contents before downloading. The browser can
accept a request without saving the file. If it does, try again or copy the complete contents
to a protected local file. A file or clipboard copy is outside the account. Keep it private and
respect the rights of other writers.

A changed or missing memo stops its file. Remove the stale selection, then pick
the latest version if you still need it. Retrying a failed read checks that file again.
Neither action writes to the originals.
For notebooks, use the separate [native backup and restore](restore-panel.tsx) controls.

## Browser memos

Each new [visitor memo](memo-visitor.tsx) starts in memory. Keeping one opens
[IndexedDB](memo-device-store.ts) on this origin after explicit confirmation.
The site can hold 128 memos, 1 MiB each and 8 MiB in total. Keep one validated
Text snapshot, a random ID and version and the last write time per memo.
The visitor file reader rejects mentions and unsupported destinations. A failed
validation or write leaves the editor and the last saved version intact.
Never fall back to localStorage or upload a failed save.

The [writer](memo-device-draft.ts) serializes automatic saves of the active
memo. Check the previous version and replace or delete in one transaction.
Use Blob sizes for the aggregate limit. Opening [This browser](memo-device-list.tsx)
reads at most 128 local snapshots to find visible text across the whole list.
Search excludes concealed runs and pages results ten at a time.

On sign-in nothing is selected. The [review](memo-device-import.tsx) prepares
at most ten private creates. Check the displayed account against the binding
and recheck each local version before sending. Link labels travel by default.
Keep retry credentials only in the active visit. A lost reply stops the batch.
When a retry cannot verify the same local version, send the original intent and key
with `receiptOnly=true`. Only a confirmed receipt advances the batch. Later retries
for this item remain receipt checks even if storage becomes available again.
After acknowledgement, removing one original still requires an exact version
and separate confirmation.

[Standard Notes](https://standardnotes.com/help/59/can-i-use-standard-notes-totally-offline)
offers offline writing and a passcode. Here a returning visitor needs the site
and the same browser profile. Browser storage is readable by others using it.
[Memos import](https://github.com/usememos/memos/blob/d45e355dfd0b7c292b8e25dfdbf005816b562613/server/api/test/memo_export_test.go)
can distinguish replacing and skipping by existing identities. A browser memo
has no account identity. Copying it again can create a duplicate.

## Keep a visitor's note

**Keep a copy** in the [visitor editor](memo-visitor.tsx) offers the current memo.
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
the same admitted owner operations. Listing and reading are both required for the
picker. Filtering also needs search. The open saved version only needs read permission.
The [file list](memo-export-parts.tsx) groups summaries without reading bodies. It
keeps at most 100 selected identities with dates and excerpts, plus a suggested name
for each requested or copied format per part. A new pick never extends a part with
a recorded delivery request. Only the open preview holds file contents.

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
For multiple files, open the [volunteer logs](../stories/content/knowledge/knowledge-memo-tags.stories.tsx)
and filter by `trip/2025` from October 29, 2026 in New York.
