# Did the progress file arrive?

[Current contract](../../../apps/desktop/README.md#save-a-web-export)

A reader has matched the second of two films with the same title and skipped
the first. Before leaving [Activity history](../../../apps/web/src/library/activity/private-diary/film-transfer/resume.tsx),
they ask for a copy. The browser accepts the click. Without a file, closing the
review loses the choices.

## Look for a file before leaving

[Firefox downloads](https://support.mozilla.org/en-US/kb/where-find-and-manage-downloaded-files-firefox)
distinguishes a request in progress, a finished file you can locate, and an
interrupted transfer you can retry. Here a private working file may contain
notes, precise positions or unannounced changes. Preserve that distinction
without keeping a second list of filenames, titles or destinations. Let the
owner review the choices again and request a new file.

[Electron’s download item](https://www.electronjs.org/docs/latest/api/download-item)
allows the main process to suggest a name and report a final state. The
[open implementation](https://github.com/electron/electron/blob/main/shell/browser/electron_download_manager_delegate.cc)
uses a native chooser when a destination is needed. Supply dialog options,
leave the path to the reader and free that window after cancellation. Check
the visible page and the gesture at handoff. An old tab or an expired gesture
cannot ask the reader where to put a new page-specific file.

## Reopen the two decisions

1. Request **Download progress** from a private Letterboxd review. Cancel the
   chooser. The request alone leaves the review in place.
2. Try again. Save `rezics-film-progress.json` in a private folder and check
   that it arrived before discarding any work. Keep the CSV separately.
3. Resume on the original account. The first film stays skipped. The second
   has a suggested match and viewing date. Confirm the match before recording a viewing.

In an isolated Linux visit, a controlled History page used the Web download
helper and the Desktop listener. The first offer was cancelled. The next
wrote the 576 bytes produced by the [film progress writer](../../../apps/web/src/library/activity/private-diary/film-transfer/progress-file.ts).
Reopening those bytes recovered the two choices for the synthetic reader and
refused a different one. No live account or packaged application was involved.

The same issue affects a [split memo selection](../../../apps/web/src/knowledge/memo-export-parts.tsx).
The second half of part 1 can start with `part-1.2-`. A rule for numbered
parts such as `part-02-` alone loses that half. Offer each piece on the memo
page, keeping the research table separate. For slow checks, keep the original
review open until the file is present. Where offered, use the full selectable
copy if the chooser never appears.
