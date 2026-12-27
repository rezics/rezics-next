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
