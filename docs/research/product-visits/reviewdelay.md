# What if Save never opens?

[Current contract](../../products/community/reviews.md#take-a-copy)

The same delay can affect a [reading report](../../capabilities/library/passage-notebook.md#reading-report).
Both actions use [Desktop text exports](../../products/applications/desktop.md#save-a-text-file).

A reader chooses **Download .txt** for a private rating and a review. Checking
the saved answer and review text takes several seconds. The writer still has
the preview, but there is no file and no Save dialog. Repeating the same
request on the same connection could leave them here again.

**Keep the preview and point to the exact selection action.** Check downloads
first. If the file is missing, **Select all text** includes every chosen entry,
including the part below the scroll area. **Select full report** does the same
for a reading report, including collapsed references. Both choices check access
again. The reader decides whether to copy the selection.

## Which alternative preserves the result?

- [Google Docs download help](https://support.google.com/docs/answer/49114?hl=en)
  offers Chrome’s print dialog as another way to save a large document as PDF.
  That fits a reader who needs page layout. Printing a REZICS dialog would mix
  controls into the writing and could miss references. For editing in a private
  note, preserve the file’s plain text. [Google’s copying guidance](https://support.google.com/docs/answer/161768?hl=en)
  also distinguishes a user's Copy command from an application's menu access
  to the clipboard. Keep that decision with the reader.
- [FileSaver.js v2.0.4](https://github.com/eligrey/FileSaver.js/blob/v2.0.4/README.md#ios)
  documents timing limits for its iOS path. Its [implementation](https://github.com/eligrey/FileSaver.js/blob/v2.0.4/src/FileSaver.js#L100-L136)
  ([MIT](https://github.com/eligrey/FileSaver.js/blob/v2.0.4/LICENSE.md)) distinguishes a
  blob link from a separate window for a fallback read. Here a review can
  disappear during that read. Keeping a single preview gives the writer one
  place to handle the change without opening another window for private text.

These are documented alternatives and source observations. No Google account
or iOS device was used.

## What the browser can confirm

[Transient activation](https://developer.mozilla.org/en-US/docs/Web/API/UserActivation/isActive)
describes the window at the time of the check. The [Desktop listener](../../../apps/desktop/src/main.ts)
also checks the gesture on the actual download and the focused page.
[Electron](https://www.electronjs.org/docs/latest/api/download-item#downloaditemhasusergesture)
distinguishes that gesture from the eventual download state. Web only requests
a [local link](../../../apps/web/src/shell/local-download.ts). Even an immediate
request can be cancelled.

In the two Web fixtures a delayed read took 5.6 seconds. Chromium reported active
input at the trusted click and inactive input by the time the file was requested.
Declining that request in the fixture reproduced the missing file. The activation
window can vary.

On the same delayed ratings visit, Chrome without the simulated refusal
delivered a file identical to the manually selected text. Blocking every
request after a timeout would have cost that reader a working download.
[Both previews](../../../apps/web/src/shell/reviewed-text.ts)
make one request and emphasize manual selection when activation has expired
or the browser cannot start the download. They never repeat an attempt automatically.

If the source check itself fails, retry the review. An earlier selection cannot
establish current access. A changed rating needs reselection, a changed report
needs review and loss of access ends the transfer.
