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
