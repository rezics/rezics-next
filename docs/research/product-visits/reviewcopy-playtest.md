# Can I retry a playtest report without losing the observation?

[Current contract](../../../apps/web/src/studio/book-structure.md#draft-trials-and-route-inspection)

Keep the report review open through the file request. The player knows whether the note still
explains this route. The download host knows whether a file was actually written. Studio can
help the player check the result and request another copy without guessing what happened.

## A report and its destination

- [Playwright's reporter guide](https://playwright.dev/docs/test-reporters#json-reporter)
  separates inspecting a run from choosing a JSON file for its results. An HTML report can
  be [reopened](https://playwright.dev/docs/test-reporters#html-reporter). Its
  [JSON reporter in v1.54.2](https://github.com/microsoft/playwright/blob/v1.54.2/packages/playwright/src/reporters/json.ts#L236-L249)
  awaits a file write when given an output path. It can also include
  [standard output and attachments](https://github.com/microsoft/playwright/blob/v1.54.2/packages/playwright/src/reporters/json.ts#L202-L221).
  The [Apache 2.0 source](https://github.com/microsoft/playwright/blob/v1.54.2/LICENSE)
  illustrates how much the report producer may know when it owns the file. A writer sharing a
  single path needs a much smaller record. Keep the choices and observation together, leave
  manuscript text and hidden branches out and use the existing replay reader to verify the copy.
- [Chrome's download help](https://support.google.com/chrome/answer/95759?hl=en) includes
  cancellation in the download manager. The [HTML anchor download property](https://developer.mozilla.org/en-US/docs/Web/API/HTMLAnchorElement/download)
  expresses intent and proposes a filename. Studio's [download helper](../../../apps/web/src/shell/local-download.ts)
  issues this request and releases the temporary URL. A return from that call supplies no
  evidence about a later cancellation or file write.
- [Electron's DownloadItem](https://www.electronjs.org/docs/latest/api/download-item#event-done)
  distinguishes completion, cancellation and interruption. REZICS Desktop
  [admits the report name](../../../apps/desktop/src/export-download.ts) and
  [configures a native save dialog](../../../apps/desktop/src/main.ts) for qualifying requests.
  The host releases its pending slot when the download ends. The report view receives no
  completion receipt. Adding a second save system or storing the note in writing history
  would exceed the scope of a private playtest.

These comparisons use public documentation and source. The cancellation observed here was in
a local Chromium visit with a denied download. The native save dialog was traced in source.

## From a cancelled file to a verified copy

In the signal desk story, lend the lamp, request the bell, wait twice and throw the switch.
Add a two-line observation at the ending. In the earlier flow, the five decisions remained
playable after a denied download but reopening the report showed an empty note. The loss
happened when the review closed, before the browser's response could matter.

Now choose **Save playtest report** and **Download JSON**. Check for `playtest.json` before
leaving. If you cancelled, **Download again** uses the open review and rechecks the visited
placements. Editing the note returns to **Download JSON**. Each attempt uses the same bounded
[report format](../../../apps/web/src/studio/narrata-report.ts). There is no automatic retry.
Choose **Back to trial** to leave the review and clear the note. Rewind and take the quay
instead. That path deserves its own observation. To verify the first file, open it in the
same book and language in another authorized visit, inspect the note and replay the two waits.

## When the decision changes

A test runner writing to its own directory can report a failed write directly. A host that
reports the result of a particular save could likewise offer more precise feedback. Without
that signal a success label can lead someone to discard their only observation. An author who
needs to carry it across an editor restart must verify the file before leaving. A new grant,
a saved draft or a background queue would require different privacy and retention decisions.
