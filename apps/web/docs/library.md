# Personal Library requests

Start with [the Library interface](../src/library/README.md). These limits cover each loaded page and command.
The [Collection guide](collections.md) covers member pages, filters and editing.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

Subject page reads and public collections work without JavaScript; Library writes use JavaScript and stay disabled until the page hydrates.
Publishers can [add Save to REZICS](../save-to-rezics.md) using the public link generator at `/{locale}/save`.

## Personal library

- **Touches:** One session read and `GET /v1/libraryEntries?view=FULL` for one page of at most 100 entries. A state
  change is one `PUT /v1/libraryEntries/<subjectId>` or `DELETE /v1/libraryEntries/<subjectId>?revision=` after that
  session read.
- **Bound:** A view is 1 D, 1 K, 0 R and 0 A. A state change is 1 D and 1 K write, 0 R and 0 A. The list is one page of
  at most 100 entries. No per-entry reads.
- **Growth check:** `tests/library-entries-cost.test.ts`: `personal library view and state change stay within their bounds as entries grow`

## Review an agent task

On a signed-in shelf choose **Organize → Review agent task** to open a temporary
[task desk export](../../../examples/agents/task-desk.md#continue-in-my-library).
The [review](../src/library/shelf/task-review.tsx) reads one page locally. Only the desk can check the current
task and save a choice. The [file contract](../../../packages/client/src/agent/task-review.ts)
limits an export to 32 KiB, six Planned entries or 20 Collection changes and ten minutes.
An indexed saved page can be opened separately. A saved page identifies Subjects by ID
even when the same title now appears on a different entry.

The existing private export visit retires the open file on reader replacement. Keep it out
of route state, shared caches and persistent storage. No page data goes to a server.
The desk compares a returned position mask and checksum with its in-memory export, then
checks the actual preview and asks the owner to approve the local decision. A checksum
can detect a different file or a copying error. Anyone with the file can suggest a subset.

This adds no Kernel requests to the shelf. The trusted desk reads status and optionally one
indexed result before export. Returning a selection uses the ordinary local review with a
source check on both sides of owner approval. No memo read or write is needed.

## Continue watching

The [player](../src/library/video-positions.tsx) reads one IndexedDB key for the
current account, video and timeline. **Save position** samples the clock once.
A seek, time update or preview adds no Library writes. The [directory](../src/library/continue/continue-videos.tsx)
opens on demand. It searches the complete account selection locally, sorts by
save time and renders six rows per page. Paging and filtering add no requests.
Only opening a title asks the destination to resolve current availability.

The [adapter](../src/library/continue/video-position-sync.ts) reads at most 4,096
positions plus one overflow sentinel per account and validates 32 keys at a time.
A partial or invalid read cannot represent a deletion. The [native sync window](../../../services/kernel/src/application-data/README.md#private-video-positions)
reads up to 32 physical rows and writes up to 16 revisions per request.
The [saved cuts story](../src/stories/library/continue/video-positions.stories.tsx)
puts a second cut of the first title in row seven. Search must find both cuts
and clearing one must leave the other reachable.

## Resources

[Web Resources](../src/library/README.md#resources) use the current human account for personal
and team calls. Each browser request checks the session and sends one authenticated Kernel
request. Search terms, drafts and continuation tokens stay out of shared links.

- Opening the directory or moving one page reads up to 24 resources. Choosing a repository
  reads up to eight per page. Each window replaces its predecessor and keeps at most eight
  visited cursors. A filtered page can be empty while the next cursor still reaches a match.
  A stale cursor offers the first page with the same query and type.
- A direct link reads one resource with up to 64 destinations. Only the selected component
  needs a repository read. The editor fetches an existing repository name on expansion.
  The organization chooser reads one membership page per step. A selected team has one
  additional management read per visit for its name and role.
- Expanding **Used by** starts one search for up to eight distinct referring resources
  in the same scope. The same limit and repository ID apply on each continuation, filter
  change and return. The page already contains the matching components. No per-row calls
  or directory scans are needed. A visit keeps only the search, short cursor trail and
  stable source and selection IDs for return. The [caller test](../tests/library-resources.test.tsx)
  covers a sparse page, two components and the return to the original repository revision.
- A create, revision or removal is one conditional write. The destination reads the resource
  again or reloads the list after removal. Each explicit retry repeats the same bounded
  request. Standard navigation and optional public Catalogue reads are independent.

The [personal example](../src/stories/library/workspace/resources.stories.tsx) places a
matching repository after a full 24-record window. The reader can continue with only the
next cursor and can return from the result without retaining earlier record bodies.

## Library navigation

- **Touches:** One `GET /v1/libraryPins?limit=8` and one owner Collections first-page read per signed-in Library document, after hydration; each pin target comes in the pins response.
- **Bound:** One pins request and one Collections request, with at most 8 pins rendered and no per-Collection reads.
- **Growth check:** `tests/library-pins.test.ts` counts the pins and owner Collections reads with 0, 8 and 100 pins and no per-Collection read.

## Library type names

- **Touches:** After a collection, personal library, copies, reading progress, published log or following page is read,
  one definitions lookup (active digest cached for 60 s, release cached by digest without expiry) names each distinct
  subject type of that page in the reader's language chain
- **Bound:** 0 K, 0 D, 0 R and 0 A beyond the page's own reads; at most 1 definitions fetch when the digest is cold and
  none when warm; local work is one lookup per distinct type among at most 100 rows. A type with no name is left out
- **Growth check:** `tests/library-collection-cost.test.ts`: `collection page stays within its bound as its member page grows`

## Library pins

- **Touches:** One `GET /v1/libraryPins?limit=100` on All Collections or a Collection page.
- **Bound:** One request; at most 100 pins, the list's maximum.
- **Growth check:** `tests/library-pins.test.ts` counts one pins read on All Collections with 0, 8 and 100 pins.

## Tracked entries

- **Touches:** One `GET /v1/libraryEntries?view=FULL` page, optionally filtered by an exact profile state ID and cursor.
  A state change or removal sends one write with the current revision and, when present, entry incarnation.
- **Bound:** One request and at most 100 entries per page; no per-entry reads. A mutation is one write, with a bounded
  current-entry read only when resolving a conflict or stale incarnation.
- **Growth check:** `tests/library-entries-cost.test.ts`: `personal library view and state change stay within their bounds as entries grow`

## Copies

Private Copy notes use multiline entry and keep exact text through Stay and recoverable refusal. The existing write
adapter enforces the 1,000-Unicode-character note bound; browser UTF-16 length limits would reject valid text.

- **Touches:** One session read, then `GET /v1/copies?view=FULL` with `subjectId` when the URL names a subject,
  for one page of the viewer’s copies. The subject also pre-fills the Edition field in the add form. Adding, editing and
  deleting each send one write with an `Idempotency-Key`; an edit sends the revision in the body and a deletion sends
  `?revision=`.
- **Bound:** 1 D and 1 K for a view, which reads at most 100 copies, whatever the number of copies or subjects;
  1 D and 1 K for each change; 0 R and 0 A with a fresh credential.
- **Growth check:** `tests/library-copies-cost.test.ts`: `copies stay within their bound as the copy list grows`

## Loans

Library Loans are public at `library/loans-current.tsx`, `library/loans-query.ts` and `library/loans-actions.ts`. The `/library/loans` route imports those entries with Web `session/guard.ts`, `shell/head.ts` and `shell/head-context.ts`. Loans consume Web `kernel/exposure.ts`, `kernel/query.ts`, `kernel/platform-closed.ts`, `session/query.ts`, `shell/page-heading.tsx` and Search `features/pages/shared.tsx`.

## Progress route admission

- **Touches:** After `requireSignedIn`, the progress index and session routes call the existing anonymous
  `prepareExposure` prefetch. It reuses the platform exposure query and its per-isolate cache; it adds no viewer
  read or additional progress, session, changes, units, logs or suggestion request.
- **Bound:** At most one additional anonymous kernel read per isolate per 60 seconds across both routes. The
  pre-hydration form remains closed when public exposure is absent, unknown or unavailable; authenticated browser
  exposure continues to gate the hydrated controls.
- **Growth check:** `tests/progress-pages-layout.test.ts` checks the pre-hydration and hydrated Unit control and
  bounds anonymous exposure reads across the existing 10, 1,000 and 10,000 row fixtures.

## Reading progress

After a definitive index-row finish refusal, explicit review uses the existing viewer-bound index read at the same subject and cursor; only a matching returned row unlocks a separate new confirmation, while uncertain retries retain their original sender, credential, revision, action and key.

Active corrections and clearing use a confirmation showing exact captured operands. A clear sends
`{revision, clear: true}` to the existing record API, retaining session identity, lifecycle, accepted meaning,
captured total and history. Drafts survive closing the editor; retries retain the original revision, key and
operands. After a definite conflict, explicit latest-progress review retains the draft and creates a new intent.
Stay keeps the editor open with its exact fields; confirmed Discard closes it and drops only the unsent update.
Stay keeps the editor open with its exact fields; confirmed Discard closes it and drops only the unsent update.

- **Touches:** One session credential read, then GET session, one changes page and one completed-units page started
  together (`view=FULL`). A record is one POST `:record` after that credential read.
- **Bound:** Session view: 1 D and 3 K in parallel, 0 R, 0 A. Each history read is one page of at most 100. A record is
  1 D and 1 K carrying at most 100 unit ids. No per-unit or per-change reads.
- **Growth check:** `tests/library-progress-cost.test.ts`: `reading progress stays within its bound as its pages and unit batches grow`

Explicit empty or non-string Progress address operands are invalid; correcting one field retains every other requested field. Cursor admission uses the native 4096-character bound without decoding, and malformed addresses read no private history.

## Progress subject picker

- **Touches:** One `GET /v1/subjects:suggest` per settled keystroke (250 ms pause; a newer keystroke aborts the older
  read). The page's own reads are unchanged.
- **Bound:** At most one suggestion read in flight per picker, each answering a fixed number of suggestions,
  independent of the catalogue's size and the reader's sessions.
- **Growth check:** `tests/progress-pages-layout.test.ts`, 'both pages render without JavaScript and make the same kernel reads as on base, plus at most one suggestion read per settled keystroke in the picker'

## Published logs

The Progress correction editor and a non-whitespace publication note share one page-level departure choice. Stay
preserves the local drafts; when no command is unresolved, Discard clears them without submitting. A confirmed
publication follows its Read log destination without a stale draft warning.

- **Touches:** A public log page reads one `GET /v1/publishedLogs/<id>?view=FULL`. The owner's progress page reads one
  `GET /v1/publishedLogs?accountId=…&view=FULL&limit=100` page. Publishing and deleting each use one idempotent kernel
  write after the session credential read.
- **Bound:** A public log page is 1 K, 0 D, 0 R and 0 A; an owner's view adds 1 D. The owner list is 1 D and 1 K;
  publish and delete are each 1 D and 1 K. The list returns at most 100 logs, with no per-log reads; all operations use
  0 R and 0 A.
- **Growth check:** `tests/library-logs-cost.test.ts`: `published log reads and writes stay within their bound as an account log list grows`
