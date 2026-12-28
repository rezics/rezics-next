# Withdraw an annotation before a set leaves Connect

[Current contract](../../../apps/browser-extension/README.md#prepare-a-clip-export)

**Check the saved copies at the moment of export.** In a local exercise
I kept two captures of the same sound journal page. They had identical
titles, addresses and text. I selected the older copy's annotation for
a seminar note, then removed the annotation in another tab. The preview
was still open. Copy, download and share each handed the withdrawn words
to a simulated destination without a single new lookup. The existing
set backup would have checked the revisions. The Markdown path had
skipped that check.

## What the reader has approved

[Obsidian Web Clipper](https://help.obsidian.md/web-clipper/capture)
describes how a template, selection or highlights can shape what the
extension extracts on opening a page. That suits an active page.
Re-extracting that page here would lose the distinction between the two
captures. The inputs are the local copies in the reader's chosen order.

[Bitwarden's export guide](https://bitwarden.com/help/export-your-data/)
separates choosing the source from choosing a file format and confirming
the export. An individual export excludes shared data. This is useful
even for a much smaller scope. Checking a box for one annotation cannot
also approve its replacement. Connect has no vault unlock step and
the resulting Markdown is plain text. Neither guide establishes how the
other product handles a concurrent edit. These were public documentation
visits, without accounts.

I also read the MIT-licensed
[copy-to-clipboard 3.3.3 package](https://github.com/sudodoki/copy-to-clipboard/blob/v3.3.3/package.json)
and its [copy function](https://github.com/sudodoki/copy-to-clipboard/blob/v3.3.3/index.js).
It handles a supplied string, tries a copy command and ultimately offers
that string in a prompt if automatic copying fails. It cleans up the
temporary selection. This is reasonable for a fixed string. Here, time
spent waiting on a clipboard prompt gives another window time to edit
the string's source. Treat selecting the fallback as another release.

## Run the seminar review

1. In **Web clipper → Saved**, open the set. Compare capture dates and
   check the second clip's annotation. Leave the first unchecked.
   In another tab edit the second annotation and save.
2. Choose **Copy Markdown**. The output disappears and the explanation
   identifies the affected position. **Review current clips** reads those
   same IDs again. Focus returns to the changed row. Its new annotation
   starts unchecked. Existing choices for unaffected material survive.
3. Decide whether to include the new note. Check the preview and issue
   a new command. A retry after interrupted storage access also returns
   to review. No pending export follows the reader there.
4. Remove a clip instead. A gap stays at the original position. Retry
   or remove the row deliberately. An unrelated copy of the same page
   cannot fill it. A different saved set revision requires reopening
   the set from the library.

The [review](../../../apps/browser-extension/src/capture/sets.tsx)
reads only the 1–32 selected IDs in one transaction. An intact named set
also checks its saved revision. An unsaved arrangement uses the chosen
order. A second read after refusal checks exactly the text that would
be selected. The [preview](../../../apps/browser-extension/src/capture/export.tsx)
keeps selection offsets for partial keyboard copies. On a subsequent
manual copy gesture it checks again before forwarding the browser's
selection command. [MDN documents browser limits on this command](https://developer.mozilla.org/en-US/docs/Web/API/Document/execCommand).
It is deprecated. Where it fails, saving the full reviewed file remains
a separate choice. There is no background scan and no way to retract
text already sent.

## Where this would get in the way

A reader corrects an attribution in a single clip editor and wants to
copy that unsaved draft for discussion. Replacing the draft with the
last stored copy would quietly discard the correction. Keep the editor
as the authority there. For a deliberately frozen record, save the
reviewed file while the sources still match. Keep private files under
the same care as the library itself.
