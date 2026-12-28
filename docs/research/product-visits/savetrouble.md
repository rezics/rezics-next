# Which change will let a draft save?

[Current contract](../../products/applications/scripts.md#correct-a-rejected-save)

**Take the author to the field they can correct.** When two different files
share a release key, reloading the same catalogue cannot make that key
available. When the catalogue changed during editing, the author first
needs to know which file is there now. Keep both decisions in the editor.

## Two kinds of rejection

The installed npm CLI 11.19.1 ([Artistic License 2.0](https://github.com/npm/cli/blob/v11.19.1/LICENSE))
provides a useful distinction. Its [publish command](https://github.com/npm/cli/blob/v11.19.1/lib/commands/publish.js#L172-L181)
checks a reused version separately from applying the latest tag to an older
version. Its [conflict formatter](https://github.com/npm/cli/blob/v11.19.1/lib/utils/error-message.js#L199-L205)
points to the version field and a new attempt. The [publish manual](https://github.com/npm/cli/blob/v11.19.1/docs/content/commands/npm-publish.md#L59-L61)
also rules out reuse after removal. Scripts can learn from the field-level
advice. Its catalogue is local and accepts another review of identical text
under the same key.

For a changed original, the installed VS Code 1.151.1 save messages identify
the file and editor copies separately and offer comparison or overwrite.
The [previous comparison](localcompare.md) traces the decision to the
[Code OSS handler](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/src/vs/workbench/contrib/files/browser/editors/textFileSaveErrorHandler.ts#L114-L137)
([MIT](https://github.com/microsoft/vscode/blob/cf7f2fc413db5784bb4b103ada8fa7b27cc3fbfb/LICENSE.txt)).
Use source labels here. An overwrite would break the identity of an existing
release. These observations use local documentation, code, message resources
and the cited earlier source review. No registry or live document was used.

## A correction with two saved versions

In a narrow Scripts manager, editing the final comment of version 1.9.0
then saving used to offer **Refresh access**. That action read the catalogue
again, cleared the error and left the draft on 1.9.0. An invalid 1.09 had
the same action. Neither problem involved a host permission.

In the [comment-only stories](../../../apps/browser-scripts/src/stories/manager-preview.tsx),
1.10.0 already exists. The conflict is with 1.9.0, while 1.10.0 is the
number to check before choosing the next update. Show both. From the failed
save, pressing Enter focuses the version value. Type 1.10.1, then Tab and
Enter to save and inspect the new release. The catalogue still has both
earlier versions. The editor never chooses the next number for the author.

A selection alone can mislead. With a hundred lines of comments below the
header, Chromium selected the right number but left a second mention of
`@version` in view at the bottom. Limit the search to the header and use
the wrapped height of the preceding text to bring the selected line into
view. This measurement is needed only when the author asks to edit a field.

**Reverse the decision when the original changed.** In a second visit, the
saved description changed from archive articles to longer articles before
the save reached the catalogue. Guessing a higher version immediately
would carry the old description forward. Reload the catalogue, compare
**Saved** and **Your draft**, then decide which description to keep. The
same review can reveal that the original disappeared. Reloading makes no
second save attempt.

The local Chromium visits used synthetic in-memory releases and inert
comments. The comparison is limited to two parsed headers. A matching
header says nothing about the rest of the file. Open the saved release for
that reading and return via **Draft**. A failed save adds no automatic
merge, persistent backup, permission change or installation.
