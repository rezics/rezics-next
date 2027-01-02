# Server-saved drafts consumer

This Web slice defines the bounded inventory and private inspection component. Lead each row with its title and group the destination and save time below. When both sources are available
to edit, name the choice above the two previews. The inventory keeps one native page of
metadata, indexes that page once, and requests one selected body only after an explicit selection. The [inventory reader](inventory.ts)
follows up to three more ready, empty windows per request. Each window admits its own viewer, epoch,
row index and continuation. Keep the resulting cursor and up to eight visible predecessors. Previous
and return from Studio read the exact retained coordinate. A first visible page can have a cursor.
Operational failure keeps the exact staged target for Retry, while a stale cursor requires the existing explicit
restart policy. Unknown and concealed selections share one message, and an operational body-read failure retains the
exact selection for retry. Returning from inspection restores focus to the opener on the same admitted page.
A concealed or changed selection drops its metadata, opener and action advice. Read the retained
coordinate again and preserve the query. Show the reason at the inventory heading. Never open a replacement draft.

While the private index is preparing, keep usable rows and check that coordinate after 2, 5, 12,
22 and 30 visible online seconds. A new incomplete response authorizes each interval. Stop, opening a
draft, moving pages or leaving retires the check. Only Resume can renew an exhausted turn in place.
[Studio](../../studio/README.md) uses the same reader for the creator list and a requested Book
picker. It skips windows without an eligible opening. Resolution never opens a document or replaces
the workspace an author is editing.

The typed `OwnDraftReader` binds the installed generated account drafts list and exact selected-read methods
through the existing authenticated server transport, with abort signals and private/no-store responses.

Studio composes that same bounded reader for its account inventory and exact selected resume. Its visit supplies a
separate scope and `/studio` address to the shared lifetime owner, so Studio and `/drafts` retire independently while
using the same installed list, resume, create and conditional revision operations. Studio does not infer workspace
membership from a row or maintain another account draft inventory. Its private creation operands and publication
review belong to Studio; the native account command adapter remains the only write boundary.

Decision: Keep browser and server writing as independent sources after every command acknowledgement. Require a
named body choice before opening the editor, retain the browser copy, and report a later current read separately.

The editor shows the source and its timestamp as the starting point. Local edits do not advance that
timestamp. When a save or publication is uncertain, show the request state beside the writing and distinguish
later edits from the submitted version. Retrying sends only the original. Keeping text in the editor does
not establish a saved browser copy or make it available on another device.

After losing a save or publication response, check the same post once when visible and online.
Do not start that check after a refusal or while subject to a server wait. Keep **Read current post**
for an unavailable check or an unresolved publication after a refused retry. Each read shows current
visibility and revision. Expand **View current text** to inspect the supplied body in its own visit. It cannot acknowledge
the request, replace either writing source or change the revision used for retry. Retrying the original command
or leaving the editor retires that reading. A publication refused with HTTP 412 stays refused even when the
separate request for comparison fails.

Keep the draft title, language, licence and writing in view. Opening the draft details requests public
labels for its attached Subjects in bounded batches. If a name is unavailable or shared, a short code
copies the exact Subject reference. Each Subject opens its localized canonical address in a new tab so
the private selection and both writing sources stay in the original tab. Revision, Post, thread and media
references remain available in details without requiring a label read.

Decision: Keep the selected revision in the private erase retry intent and use the existing typed DELETE command,
whose native contract accepts an idempotency key but no revision precondition.

The signed-in localized route, account navigation, composer choice, save/publish/erase controls, and current-post
readback are connected through typed Web actions. A signed-in visit can still list and inspect with a null CSRF
credential, but it receives no write or erase commands. The list always requests at most 20 metadata rows and the
exact selected read supplies the strong revision ETag. Account, post, thread, author, visibility and revision are
validated before selected bytes can enter the composer. Invalid or stale cursors require explicit restart;
operational failures retry the same cursor or selection. Explicit conflict replacement retires the selected context
and its advice before requesting a new inventory. Browser-local writing remains independent after replacement or
acknowledgement.

Account, authentication/caller epoch, locale, source, reader, local-writing reader, command adapter and active-state
replacements retire the private visit, including equal restoration and A/B/A changes. Each movement re-admits its
captured reader before the request and before commit or focus. Keyboard movement focuses the existing inventory
heading only while that action owns focus; user focus movement, failure and retirement cancel the handoff.

Native authorization, mounted producer recordings and physical 256/1024/4096 growth acceptance remain Content-owned
and deferred until executed; generated declarations and Web fixtures do not establish them.

## From a draft or a posting place to the editor

The [December 12 reference review](../../../../../ref/web/reference-structure.md#outside-references) found
that Goodreads kept the Book beside its question entry and GitHub Discussions kept the chosen category visible.
The composer names the kind, place and required Subject before the title. Name the return link after
the originating Subject or Realm when it leads there. Preserve the original view and anchor. When the
return goes to a listing, link the Subject separately. Keep a distinct community visible. Each route
out of the composer respects the same unsaved writing decision. Show available rules beside writing on desktop and in flow
on a phone. Omit the rules panel when there are no rules. Show a failed community or rules read inline.
Optional Subjects, polls and review citations follow the body. The preview shows the destination and
the supplied writing without committing to a delivery choice. Return restores the editor
selection when the same writing is still current.

Choose **Save private draft** beside Publish to save a discussion or Subject question in the account. It needs a title
and body. This choice and an attached poll are mutually exclusive, including an unfinished poll. A review
does not offer this choice. Saving binds the draft visibility to the original request and retry. Only an
acknowledged draft matching the author, place, writing and references leads to the private drafts list.
Draft titles stay out of thread addresses and the shared slug cache. Publishing requires a separate author
action. Acknowledgement restores the inventory at its retained position. For the selected save or publication,
automatically check the same post once. Present this separately from the submitted revision details. Offer an
exact thread link only when that current read shows a published post. Let the thread reader resolve its title.
An acknowledged removal links to the private Trash panel. Concealment cannot confirm removal.
For an eligible Realm opening, [classification](../authoring.md#classify-a-realm-discussion) applies
only to Publish. Reopen the selected draft to read the current Realm policy. Keep Save changes
available even when a required field is empty or the form is unavailable. A title edit and a
body-only promotion send the same classification with the pinned revision. An uncertain publication
locks the picker and reuses the original choices, policy revision and command key on retry.
A fresh policy refusal keeps the editor and the pinned draft revision while the author reviews
the current form. A refusal on a retry leaves the original publication uncertain. **Read current
post** remains available and cannot release that command.

Keep the language and licence with the selected draft. Show reference groups only for attached Subjects
or media. Keep the exact revision available even without attachments. Explain readback limits alongside
the recovery action when a save or publish outcome is uncertain.

New discussions, questions and reviews default to automatic [browser recovery](../writing-recovery.md#browser-only-writing-recovery).
Its storage key includes the account, explicit place, post kind, required Subject and up to 16 sorted, distinct
additional Subject IDs. New publications have a separate identity from a selected native draft or reply. The
existing 16-slot store and byte limits apply. More references leave the editor and export available without
browser saving. Recovery covers the title and body. Recreate polls, citations and attachments separately.
A competing revision in another tab pauses saving. Retry reads the exact current context and keeps the live
editor intact. An unfinished poll or a snapshot that cannot be validated still requires the departure decision.
A pending or unknown submission locks the original options while preserving access to the exact retry. Only
the native command can publish.

On `/drafts` choose a title to inspect the draft in place. Group the destination, kind and save time
below. The [same comparison](choices.tsx) in Studio distinguishes otherwise identical choices by the
exact save time and a short Post reference for ties. Select an age to inspect the UTC instant.
Keep the server order of newest creation first, with ties by post ID. Save time can differ from creation
time. Register the private list search in the header for an admitted inventory with rows or a retained filter.
Use the local finder when the shell has no mounted list search. Match words against titles
and destinations in this browser. Keep terms out of storage, the address and requests. A miss
checks up to three more metadata windows after input settles. Stop, typing again, moving or
leaving cancels pending work. Resume starts another bounded turn. A failed search retries the exact
coordinate. Never read bodies or browser copies. Keep the current page until a match arrives.
An edited term can reach earlier titles again from its starting coordinate. Enter focuses the
first inspectable match only while the author has kept focus. Escape restores the committed
header query or clears the local finder. Inspection retains the query for return to its opener.

**Refresh this page** requests fresh metadata at the same cursor and keeps the predecessor path.
Keep the committed filter through an exact retry, a return from inspection and movement to later
matches. A miss reports the number of drafts checked. An empty page with a predecessor or
continuation says only that this page is empty. Keep previous and first-page navigation available
to leave a filtered search. Stale cursors, failed viewer or epoch checks, denial and retirement
drop the query.

**Open in Studio** is a separate link and gives the current browser session one
in-memory return to this exact history entry. Back requests fresh metadata for the same bounded
page and viewer epoch. Restore the committed query only if the same Studio opener still matches.
Restore focus only while the user has not moved it. The handoff keeps the bounded cursor path and
opener ID without retaining a row, body or command. A session change invalidates it.

An unavailable inspection focuses its exact retry with the reason attached. When a changed or concealed
selection returns to the inventory, restore the heading only while inspection still owns focus. A replacement reader can restore focus only to that heading, and only if inspection held
focus. A late response leaves focus outside inspection alone.

Keep the current page visible during movement, suspend selection until admission and withdraw it immediately on
denial. A valid resume action opens
the private comparison. Only an admitted discussion opening offers a native Studio link. Its localized address
carries the Post ID and current page cursor. Studio rechecks the current head against the account selection.
A browser copy cannot supply this link or replace the server selection.

For a writable discussion opening on `/drafts`, the selected Post and strong revision also gate one authenticated
Thread read. The inventory truncates titles and groups questions with discussions. Title editing requires an
available, non-question draft Thread whose author, opening Post, parentless position, current revision and full
title match the selection. Only the title crosses back from that additional read. Studio and read-only visits
request no extra Thread. Failed title admission leaves the original body controls intact.

The shared editor accepts title changes with a Blocks body. Choosing browser writing supplies only the body.
Save sends a changed title with the body and the same revision precondition, retaining draft visibility and the
stored licence. Only explicit Publish requests publication. Unchanged titles are omitted, and retry retains the
submitted title and original key even if the editor has changed.

Escape closes the writing preview
and restores the editor before an edit can be discarded. On phones a shortcut
moves focus past a long server body to the independent browser source. Read-only visits can inspect both.
The explicit source choice focuses the selected source, Cancel returns to its chooser and leaving returns to
the original row. An acknowledgement retires old rows and offers a fresh read without claiming a request failed.

Check the routed **Composition Destination** and **Server-saved Drafts** stories at 390 and 1366 pixels.
In **Refresh Filtered Page**, search across an empty page, inspect the match and return. Refresh keeps the search and Previous
available without opening a body. Follow the Studio link by keyboard, check the selected title and body, then
return to the metadata-only list.
Start a thread from the Realm, choose Stay on its named return link, then use it again and leave.
Exercise a Subject question through preview and return, a review without a poll, a partial poll through Stay,
and an edited server draft through Stay and Leave. Check that a changed viewer loses the entire row and
that the private preview never becomes a published read or a second submission.

## Installed consumer handoff

The typed seam remains the sole native list/selection boundary; native action paths never become browser fetch URLs
and browser-local text never becomes a server draft. The earlier handoff withheld native list and selection until
generated methods arrived; the installed generated methods described above now supply that boundary. Source and
mounted 1/10/20-row checks cover one-body selection, sparse replacement, delayed results and keyboard return focus.
They do not complete the signed-in `/drafts` route/navigation, existing-composer resume, save/publish/erase readback,
browser-local recovery choice and command-state acceptance against the installed client. Those composed outcomes
remain separate verifier obligations.

When a resumed editor is open, Return to drafts uses the same departure decision as the editor. Staying keeps the
chosen server or browser body and its retry state; deliberate departure returns focus to the inventory opener.

Decision: Render the supplied structured server, browser and readback bodies through a private `PostReadingBody`
caller with separate source/visit identities, heading anchors, disclosure and wide-inspector lifetimes. A browser
text fallback is explicitly labelled and cannot resume without its structured body. Supplied block language remains
intact; unknown browser/readback document language stays unknown rather than inheriting the interface locale.
Rendering a body makes no reference, attachment or media lookup. Browser repair and unknown-submission notices stay beside its
explicit choice; an unknown browser copy remains inspectable but cannot resume. Acknowledgement retains the
submitted title, source, source revision and saved time separately from the later current read; browser submission
also names the selected server revision used by the native command.

## Footnote prerequisite

[Document ownership](../../../../../packages/document/README.md) must define the public snapshot representation and
shared reading disclosure port before consumer integration. That independent outcome includes profile validation and
public schema artifacts, preservation through editor changes and Markdown import, accessible reading disclosure and
retirement of its state when the supplied document or reading visit changes. Its focused acceptance belongs in:

- [Document behaviour](../../../../../packages/document/tests/document.test.ts) and
  [public contract](../../../../../packages/document/tests/contract.test.ts).
- [Editor extensions](../../../../../packages/editor/tests/document-extensions.test.ts),
  [reading output](../../../../../packages/editor/tests/document-body.test.ts) and
  [disclosure lifetime](../../../../../packages/editor/tests/document-disclosure-lifetime.test.tsx).

Decision: Bind the consumer dependency to the delivered snapshot format and public reading disclosure port implementation
change in `packages/document` and `packages/ui`, confirmed through their public entries and a linked integration brief
at the actual implementation revision. Prerequisite-only or unrelated integrated changes do not establish producer
delivery. The integration brief must identify the public snapshot representation, runtime profiles and schema artifacts,
editor and Markdown preservation, shared accessible disclosure controls and required messages, document and reading-visit
retirement including equal bytes, and named story states before consumer fixtures and stories are written.
The [producer integration contract](../../../../../packages/document/FOOTNOTES.md) identifies the delivered Document
and UI implementation revisions, the public controls and messages, and the existing story states to extend.

Decision: Own drafts retains those delivered producer APIs and sends each supplied snapshot unchanged through its
existing private `PostReadingBody`; the Web wrapper localizes footnote controls, source-plus-visit keys retire
disclosure state, and explicit server or browser choices preserve the selected footnotes through editing and submission
while later current reads keep their own returned snapshot.

Own drafts does not invent footnote payloads or controls. Consumer changes cover the page/body preview, existing resume,
command and native suites, shared Web messages/wrapper, and producer-named stories together.

The integration preserves separate server, browser and current-readback source and visit identities:

| Source                   | Required acceptance                                                                                                                                                     |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Selected server revision | Inspect its supplied footnotes before choosing the server body; the explicit choice retains them in the editor and command submission.                                  |
| Browser writing revision | Inspect its independent footnotes before choosing the browser body; the explicit choice retains them in the editor and submission against the selected server revision. |
| Later current read       | Inspect only its returned footnotes under the readback identity; acknowledgement continues to describe the submitted source and revision independently.                 |

A disclosure in one preview cannot reveal another preview; source, revision or visit replacement retires its state,
including replacement by equal bytes. Supported structured nodes, authored language, spoiler disclosure, heading
anchors and wide inspection retain their existing behaviour.

Extend the existing [resume](../../../tests/own-drafts-resume.test.tsx) and
[command](../../../tests/own-drafts-commands.test.tsx) suites for the adopted format: inspect supplied footnotes in each
source, retain them through the explicit body choice and command submission, and keep acknowledged submitted bytes
separate from the later current read. Keep the independent reader, command and native assertions whose behaviour does
not change. New fixtures and stories use the producer's public snapshot format rather than a caller-defined payload.
Execution, rich-document keyboard interaction and visual review belong to the separate verifier.

## Cost

### Own-draft inventory and inspection

- Touches: one explicit page operation; one exact selected-body operation after row selection. No body is requested
  while listing or opening another page.
- Bound: At most 20 metadata rows in one page index, nine cursor coordinates (current plus eight predecessors), one
  staged target and one selected native body. Lookup is O(1) after one O(N) map build. Each deliberate movement makes
  one list request; no predecessor rows, refill, polling or accumulated body list is retained.
- Growth check: `apps/web/tests/own-drafts-page.test.tsx` checks the 20-row bound, duplicate identities and
  identity/cursor keying. Mounted `own-drafts-resume.test.tsx` checks 1/10/20-row pages, one explicitly selected body,
  sparse replacement, focus restoration and late-response retirement. `own-drafts-navigation.test.tsx` checks fresh
  Previous/First reads, filtered refresh and retry across changed metadata, account replacement, finite coordinate
  history, movement retirement and focus handoff.
  `own-drafts-visit.test.tsx` exercises the mounted route composition, learned authentication epoch, read-only
  admission, synchronous session/exposure retirement, A/B/A replacement, exact retained credentials, and late
  page/body/readback suppression. `own-drafts-native.test.tsx` checks native HTTP viewer and epoch mismatches alongside
  the existing retry, revision, conflict, and keyboard behavior.
  `own-drafts-commands.test.tsx` pins exact account/resource/revision action advice, including malformed and absolute
  paths. Native 256/1024/4096 history and partition growth remain Content acceptance.

Decision: Retain one unresolved erase episode under the active private reader, independently of inventory and
inspection; show its original title/revision and exact retry on either surface, block replacement writes until it
settles, and retain its receipt across navigation. If another draft is already open, keep it open and
place the receipt below that inspection. Refresh affected metadata on return. Review alone remains cancellable.

Decision: Bind `/drafts` reads to the shared browser observation and one irreversible address lease; each command
intent keeps its first owned CSRF credential, while retired leases suppress later dispatch and late effects.
