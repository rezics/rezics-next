# Private manuscript operations in Studio

The [browser port](manuscript-actions.ts) serves the author of an original Book. The opening uses the catalogue
ID as its document ID. A chapter has its own document ID within that catalogue. A save acknowledges one exact
revision. The author can recover a chapter from the chapter list even if placement failed. Updating a placement,
changing opening visibility and releasing chapters each require a separate decision.

## Current author

Each request carries the account and authorization epoch captured when the author opened the workspace.
The server function resolves the current Website session and compares both values with the account and epoch of
the credential it sends to Kernel. Kernel authenticates that credential and checks current authority on each call,
including retries. Writes also require the session's Origin and CSRF checks. Private responses use
`Cache-Control: private, no-store`. Callers retire reads with the visit's abort signal and recheck that the same
visit is active before displaying an answer.

An admitted server caller such as chapter import can use the [native port](manuscript-native.ts) with its own
freshly verified owner and authenticated client. Each caller retains its feature admission checks. Neither port
reads discussion data. Reader access goes through Book release membership and source disclosure.

## Reading and saving

- Opening the current document requires a strong ETag matching the returned head. Opening a historical revision
  requires that exact revision, even after another save. The port checks author, catalogue, document, route and
  canonical body digest before exposing the result. A caller resolving a placement also compares its pinned digest.
- Lists carry up to 20 headers. Continue with the returned opaque cursor in the same scope, including after an
  empty page with a continuation. The chapter list excludes the opening. The history list covers one document.
- Save and opening visibility commands use the expected **document** revision in `If-Match`. A stale head
  requires a fresh read and review. The author sees a working head. Published openings also carry
  `publishedRevisionId` and `openingChanged`. Load that exact public selection for update and discard
  reviews and check that the working head and public selection still match. Discard saves the selected
  fields privately. Only a visibility decision changes what readers see.
- The [conflict review](manuscript-editor-recovery.tsx) reads one current head for the same author,
  Book and document. Its decision expires on any further edit, cancellation or visit replacement.
  Keeping local edits changes only the expected revision for a future save. A later save still needs
  a fresh command key and a matching head. An erased opening title requires a separate review.
- Before hiding a Book, use the saved opening itself if it is the published revision. Otherwise read
  that exact revision. The owner read identifies the release at review time. A conflicting opening
  selection invalidates the review and a denied visit ends it. Optional detail requests have a five-second
  timeout so missing context still permits withdrawal. The release ID is descriptive. The existing
  visibility command uses the saved opening validator and applies across releases.
- Keep the same command, key, expected revision and bytes while a result is uncertain. A lost response or
  mismatched receipt leaves the outcome uncertain. Retry that exact command under the current author's
  session. A confirmed save returns only the catalogue, document, revision and digest.

## Export a private manuscript

In Studio (`/studio`), open your original Book. Save the opening and any chapter edits, then update the draft
outline to use the versions you want. Return to the Book or **Chapter drafts** and choose **Export .txt**.
Only placed chapters are included. The export never saves an editor buffer, changes visibility or publishes.

1. Add an optional byline. Keep each chapter’s default language or enter a code to require that exact language
   for every selected chapter. The saved opening keeps its own language.
2. Select the whole draft outline or an inclusive range by chapter number, starting at 1 in reading order.
   Parts do not consume numbers. Repeated placements each count. A range keeps its parent headings, the opening
   and the original numbers. A Book without chapters can still supply its opening.
3. Choose **Review text file**. Search by number or title and expand a chapter to check the text, version,
   language and licence. A newer save leaves the outline’s selected version intact. To include that save,
   update the placement and prepare a new copy.
4. Choose **Download .txt** and check the browser’s downloads. The UTF-8 file ends with the outline revision
   and a source note for each section. Spoilers are visible. Formatting, link destinations, Subject references
   and media files are omitted. Mentions become `@` and media positions are marked. Keep the file private.

An unavailable entry, a discussion source, a missing language, an invalid range or an unsupported body
(such as an interactive chapter) stops the copy. Correct the source or explicitly change the selection.
An interrupted read can resume in the open dialog. A changed outline or opening requires a fresh review.
Closing the dialog discards the prepared copy and progress. It cannot remove files already downloaded.

### Cost and authority

The [export job](manuscript-export-job.ts) checks the original Book and viewer on entry, on continuation,
before presenting the review and again before download. It walks pinned outline pages in preorder, including
unavailable positions. Chapter 21 can require another page. A range ending at chapter 521 walks through that
chapter even if the selection starts at 517. It reads only the selected manuscript bodies and the exact saved
opening. An alternate language can require one extra lookup per placement. The
[version reader](hosted-draft-point-version.ts) verifies the owner’s pinned document and digest without a
Post reader.

One read runs at a time with a 20-second deadline. After 200 outline pages or chapter steps combined, the
author continues from the same in-memory cursor or body. Work scales with the pages through the selection,
selected placements and their text. The [file writer](manuscript-export-text.ts) stops above 32 MiB or
8,192 selected outline entries including parts. Choose a smaller range to continue. No partial file is offered.

[Mounted examples](../stories/content/studio/studio-manuscript-export.stories.tsx) cover a private Book,
a later missing chapter, interruption, 521 chapters and a changed outline between review and download.

## Confirmed erasure

The [erasure command](manuscript-erase-action.ts) sends the reviewed document head as a quoted `If-Match`
and uses the caller’s original idempotency key. A chapter targets only that document. Targeting the opening
uses the catalogue ID as the document ID and covers the entire Book, including unplaced drafts. Editing,
withdrawing and publishing never send this command.

A stale head requires another review. Only a valid `securityRevision` acknowledges the command. A lost
response or malformed receipt leaves delivery uncertain. Retry only the same confirmed intent under the same
author session. The transport performs no automatic retry or document readback. A committed
[erasure](../../../../services/kernel/src/content/manuscript-protection.md#erasure-and-recovery) closes disclosure
immediately, including version history.

[Request and response shapes](manuscript-contract.ts) · [Session cases](manuscript-actions.test.ts) ·
[Transport and recovery cases](manuscript-native.test.ts)
