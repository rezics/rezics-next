# Visiting the Library and recovering changes

A reader removes a title, loses the response and opens the shelf again. A refreshed page might
no longer show the row. Only the receipt tells the reader whether that exact request succeeded.
Keep page recovery and command recovery separate.

## Destinations and actions

[Library navigation](../../../apps/web/src/library/shelf/README.md#library-navigation) connects **Shelf**,
**Collections** and [Activity](../../../apps/web/src/library/activity/README.md#library-activity). Shelf holds
tracked entries and a separate Continue destination. The private tracked-entry list covers explicit
entries. [Everything](collections.md#built-in-membership) has a wider population, including works
with only a label, annotation or Copy. Find [Following and private counts](#following-and-private-counts)
in Feeds.

The desktop rail and phone selector keep the supplied order and localized links. Show a complete
wrapping label and visible current marker for each destination. Keep an unavailable target in its
place as a readable row with the supplied ID. The menu retains the page’s notice and its precedence.
Shortcuts and the selector need visible focus and 44px touch targets. Show a supplied state in
profile wording and keep it available as a filter. [Pinning](pins.md) promotes a Collection to
the ordered shortcuts. Pin, directory and member reads each have their own admission.

### Admission and page recovery

- A signed-in native `403` shows a private permission state without disclosing stale rows or targets
  in the DOM. Distinguish it from a genuine empty page, platform closure, missing resource,
  unsupported profile or kind, invalid or stale cursor, preparation and unavailable dependencies.
- Retain the admitted address. Offer an explicit bounded recovery at the requested address,
  preserving valid independent filters, language and display options. A malformed address never
  authorizes a new private read. Only the destination’s documented native cursor policy can
  restart automatically.
- When the viewer, credential, observation, admission, locale or visit changes, retire stale data,
  callbacks and pending focus. A later response must still match its exact originating visit.
- Subject controls, Copies, Labels, Following, private counts, Collection owner pages, saved rules,
  publication preview and review, private session details, changes, completed units and published
  log history allow authorized reads and read-only retries without a CSRF token. Writes require
  a current mutation credential. Token arrival triggers no command.

Under the [native persona contract](continue.md#native-authorization-boundary), suspension advances
the authentication floor before session revocation. A pre-suspension token receives `401`,
`invalid_credentials` and `WWW-Authenticate: Bearer error="invalid_token"`. Correct-password
sign-in returns `403 ACCOUNT_SUSPENDED` without a session. A valid suspended bearer cannot
reach Kernel’s defensive `403` in this flow. Protected reads require credentials. Invalid or
revoked credentials return `401` even on public or unlisted reads. Never silently switch to anonymous.
Insufficient scope retains its `403` and `insufficient_scope` challenge.

### Commands, retry and Undo

A read failure, navigation or renewed permission cannot settle a command whose response is uncertain.
Keep the original sender, credential, headers, operands and key. Retry that command explicitly under
the original viewer’s admission. A page refresh cannot rebase it. Only a native receipt settles the
change or supplies exact Undo.

Opening a [shelf record](../../../apps/web/src/library/shelf/README.md#inspect-a-shelf-record) uses the
admitted row itself, without an additional read or write. Local navigation between received records
keeps the shelf visit. A changed source or row identity retires the view. Command uncertainty stays
with the originating row.

Review the exact entry before clearing it. Loaded shelf entries seal the removal credential before
sending the document POST. Encode each logical request key once as a structured string. A definite
native refusal or recognized thrown failure keeps the row and displays its reason. Use a new key
for the next deliberate attempt. For an uncertain outcome, keep the exact removal operands and key.

Entry Undo captures a distinct restore key with the deletion receipt and preserves its sender,
headers and operands for retry. Cookie-backed credentials travel only in a session-bound encrypted
command field. [Bulk removal](bulk.md) can reopen one exact restoration at a time.
[Deletion and terminal erasure](lifecycle.md#lifecycle-and-terminal-erasure) owns eligibility and expiry.

## Tracked entries and Continue

The route reads one preference snapshot, then prepares shelf, [Continue](continue.md) and
navigation independently. Accept only matching viewer and credential origins. A single FULL
tracked page contains up to 20 entries in native order. Continue keeps six Subjects. Navigation
requests eight pins and one owner Collection page. Opening the Type chooser reads one bounded
Type page. A row bound alone supplies no independent response-byte ceiling or native growth proof.

Each opaque shelf cursor is limited to 2,048 characters. Invalid selections need explicit field
correction. A native stale or invalid chronological cursor allows one first-page retry. Clear only
the cursor on restart and preserve the other accepted choices. Continue owns its separate address,
stale or malformed recovery and historical Progress handoff.

Within one named route and QueryClient visit, retain at most eight accepted predecessor positions,
the current position and one staged target. Keep coordinates only. Next, Previous and First replace
the current page. Previous consumes one predecessor. First clears the cursor. A direct later-page
visit or exhausted trail offers First without inventing Previous.

The source identity includes locale, Type, state, order and direction. Layout alone preserves the
trail. Only the exact current read commits movement, including empty final or sparse nonfinal windows.
A failed read keeps the target for explicit retry without truncating accepted predecessors. A native
restart commits page one after admission. Viewer, credential or permission replacement, departure
or disposal clears positions and pending focus. Keyboard navigation can focus the new heading
unless a failure or intervening focus or input cancels it. Keep ordinary GET and browser history
behavior without replaying the chain.

### Personal shelf ordering

The tracked shelf has one order menu. Choosing a different field starts with newest dates, highest
personal scores, titles A–Z or priority rank 1 first. Use the direction choices to reverse that field.
Each change writes both `orderBy` and `direction` to the address and starts on the first page, retaining
State, Type and display choices. The same three date orders are available from wide table headers.
Changing the order leaves saved defaults intact. [Shelf presentation](../../../apps/web/src/library/shelf/README.md#resolve-saved-preferences)
owns the per-state defaults.

In the private shelf header, **Title contains** finds a remembered fragment anywhere in the selected
title across all pages of tracked entries. For example, `Cat` finds *I Am a Cat*. Choose **Title starts
with** for a prefix. Both use the current language selection. A miss keeps the term, matching rule and
filters visible and describes the scope checked. Unavailable or incomplete title data offers recovery.
Label assignments and assets have independent populations.

Keep state, Type, display and the current title direction. Changing the term, rule, state or Type starts
the first matching window. During a lookup the sort control reverses title order. Clearing the term
resumes normal shelf defaults within those filters. Browser Back retains the private address. Keep terms
out of global search, saved rules and sign-in or account-switch destinations. See the
[native title contract](../../../services/kernel/src/library/shelf-ordering.md#native-title-order).

The personal shelf reads one native FULL page of twenty entries. Priority and localized title orders use the native
sort and opaque continuation. Web preserves the returned row order and never derives title keys from displayed labels.
Title reads and preparation use the same native `Accept-Language` selection. Preparing title order exposes one explicit
bounded preparation step and its progress. Query, language, current-viewer and relevant Entry changes retire the prior
page under the existing address/current-viewer fence. Layout changes keep the same query. Unsupported saved sorts
retain their existing recovery, while an explicit supported URL sort is preserved.

The reader starts each title preparation step. A retry keeps the same idempotency key. Only the
next deliberately started step gets a new key. [Priority](records.md#private-rich-personal-entries)
shows the supplied rank beside each work only in priority order. Unranked stays last in either direction.

### Web personal-score availability

The saved `rating` order requests the native `personalScore` query. A successful FULL page uses each
entry’s own units and the supplied `scoreQuestion`. Liked uses the separate
[viewer facts](viewer-facts.md) projection. Neither needs per-row score requests, browser aggregation
or a local sort.

A `503 dependency_unavailable` naming preparation offers the bounded `libraryShelfScorePreparation`
step. An identity repair or ineligible voter standing instead offers date ordering. Keep empty,
final and expired-cursor outcomes distinct. Preserve the selected direction, state, Type, display
and opaque cursor when retrying. A new predicate retires the old results. The sort menu follows the
current address and returns focus only for the same viewer and the resulting visit.

Private rating readers decode the published `OwnVotesPage` before rendering. Content owns writes.
Uncertain saves retain optimistic units and the original command key. A stale review rolls back and
requires a fresh explicit save. A successful vote invalidates Library, Liked and own-vote reads.
[Personal score ordering](personal-score-order.md) owns the standard question, whole-owner checks,
preparation, native grant fixtures and cost evidence.

## Collection and Subject visits

An explicit [Collection disclosure](../../../apps/web/src/library/collections/README.md#expand-a-collection-in-the-library)
uses one current member window. Inspecting a member keeps the source visit and the item’s identity.
Each curated occurrence keeps its own note and position. Dynamic results identify Subjects. A
directory preview or pin is insufficient to identify either placement. The ordinary reader checks
access again when opened from that window. Keep private return coordinates out of
[public occurrence links](collections.md#share-a-public-occurrence).

[My Collections](../../../apps/web/src/library/collections/editor/README.md#my-collections-cursor-windows) accepts a
nonempty string cursor of up to 4,096 characters when supplied and a layout of rows or previews.
Omitted layout means rows. Malformed addresses retain bounded escaped context and perform no private
directory or pin read until an explicit GET correction or restart. Preserve a valid layout during
cursor recovery. Correcting layout starts on page one because the two page sizes differ.
Keep native stale-cursor recovery and its notice separate.

The [saved-query directory](../../../apps/web/src/library/collections/directory/saved-query-directory.md) uses the supplied
continuation in both layouts. Keep each result’s bounded directory origin. Edit rule returns to
that result and then the directory. A current owner opening the exact null-Collection address sees
a new rule once admitted. Released definitions remain usable when Label choices are separately
unavailable. Publication previews omit occurrence notes.

The [Subject Collection journey](../../../apps/web/src/library/subject-collection-journey.md) starts
with public lists containing the exact Subject. `GET /v1/subjects/{id}/collections` returns
`count:{value,exact:true}` and `next`. Keep the supplied exact count. A page length or invented zero
cannot replace it. Read the private chooser only when opened. Page 20 rows at a time and keep the
current page plus one previous cursor. Previous steps back once. Restart reads page one. Return to
the same reader and add only through the existing member command. Built-in and dynamic lists cannot
serve as curated destinations.

### Private Label assignment windows

A [Label](labels.md) shelf reads one native FULL page of up to 100 assignments. Bound the opaque
cursor to 2,048 characters. Within one Label and locale visit, keep at most eight accepted predecessor
positions, the current position and one staged target. Commit movement only on admission. Previous
rereads the retained cursor, First removes it and More uses only the native continuation. A short
page can continue. An empty final window keeps Previous and First. A direct later entry lacks Previous.

The trail stores no pages, selections, names, Undo data, receipts or credentials. Layout, size and
column changes preserve it. Label, locale, viewer, credential or access changes, departure or disposal
clear it and pending focus. Cursor links remain ordinary GETs. Browser navigation rereads the address
and reload invents no predecessors. Retry repeats a refused window exactly. A native catalogue
`400 invalid_cursor` preserves prefix and locale and offers a first-page link dropping only the
cursor. It performs no automatic read.

[Selected consolidation](label-consolidation.md) acts on supplied assignment identities.
Refresh the two shelves independently against their exact captured requests. The source retains
its cursor, the target starts at page one and omitted result or Undo parameters stay omitted.
Keep the supplied native Undo receipt only on a matching refresh. A mismatch cannot replay the
operation.

## Following and private counts

Following handles Subjects, Collections and Spaces. It implies neither membership nor permission
and offers no public follower total. [Following](../../../apps/web/src/library/following-reading/README.md)
keeps an opaque cursor of up to 2,048 characters. An empty, malformed or oversized supplied cursor
preserves the requested address and offers a first-page link without a directory read.

`GET /v1/follows?view=FULL` returns private, `no-store` Subject and Collection summaries and
current viewer actions. A Space needs a current active address or, when none is supplied, a readable
Realm. A stale non-null address cannot fall back. Never invent a Realm ID or path from a UUID.
Unavailable targets expose no destination or actions.

After a definite rejection, require an explicit current-edge or list review or preparation of an
independently permitted removal. An unavailable review preserves the rejection. An uncertain command
retains its identity through a denied and then readmitted visit. Only a currently admitted list can
reattach the control.

Retire displayed [private follow counts](private-follow-counts.md) with their session or exposure observation.
Renewal requires a fresh authorized read. Malformed target context offers GET correction for a Subject,
Collection or Space UUID. Clearing it returns to the account’s own count visit. Native authorization
still determines disclosure.

### Cost of a FULL Following page

For a page of `P <= 100`, the existing outgoing reader selects at most 100 follow rows and preserves its signed
`(updatedAt,targetId)` cursor. If `S <= P` rows are Spaces, a full projection adds one routed batch of those `S` exact
Space identities/heads and at most one released batch of the `D` non-null address claims. It creates `S + R <= 2P`
viewer-action references for `R` Realm fallback rows, packed into at most two calls of 100 with each fallback Space/Realm pair in
one call. Each call retains the generic producer's current caller/scope/action preparation, mounted exposure lookup,
per-resource batched native read, exact Access decisions, read-only repeatable-read transaction, commit or rollback,
connection cleanup and operational-time release. The final Space and Realm head/lifecycle/address checks run inside
that transaction. Check address claims on their separate anchor first and release that connection before
the final home transaction. Missing and denied rows count in the same batches and serialize as unavailable. The page
does no network calls, writes, command receipts or lock acquisition. Failure is an error, never an empty success.
Response bytes are bounded by 100 follow rows, labels up to the Space title limit, addresses up to 64 characters and
the finite mounted action/operation catalogue. Existing Subject and Collection FULL readers retain their current
four-worker behavior. Native acceptance and measured cost remain open.

## Web private entry and history visit

The signed-in Subject slot reads `libraryEntries({subjectId}).personal.get`. It sends field-local
set, clear or unchanged operations through `.annotations.put`. Correct source privacy through
`.sourceObservations.patch`, then reread the entry. Label source creation and update times separately
from native recording time. [Personal records](records.md) defines provider evidence and revisions.

After a Book overview state save, a matching receipt and the current released profile name the state.
A reader with list authority can open the first tracked page filtered to that state while the receipt
still matches the reader and Subject. The [status page](../../../apps/web/src/library/records.md#manage-one-subjects-status)
opens from the Subject menu or shelf row and owns the current state, [change history](entry-state-history.md#web-receiving),
individual [status export](portability.md#personal-portability) and confirmed removal.

### Sessions and diary

Use the loaded Subject and default mode and unit as the baseline for progress setup. Only changes to
Subject, version, mode, unit or the exact total text require a departure warning. Restoring the
original values clears it. A denied session list shows no session data or start controls.

`/library/history` reads a native diary page and consumption summary. Next replaces the page.
Leaving cancels continuation. The diary and period reads distinguish permission denial from
platform closure and retain no facts or Retry on either. Opening year occurrences requires agreement
between the admitted summary and page revisions. Other admitted regions stay visible.

The existing Progress detail owns [journal correction](occurrence-reflections.md), reopening and
[retirement](occurrence-correction.md). Acknowledged retirement refreshes the caller and returns to
the diary without withdrawing a public snapshot. Non-whitespace publication notes and changed
corrections share one Stay or Discard choice. Only an explicit Publish sends a log command.

### Published logs

A malformed saved position explains the problem and offers a localized GET to the newest
[log page](../../../apps/web/src/library/activity/README.md#my-logs-cursor-windows). Read only after the owner
opens that link. Corrections, publication and withdrawal require the mutation credential.

At `/library/logs`, the title opens that exact publication at `/logs/$id`. Keep the owner’s page position
out of public links. After withdrawal, the public route shows the same missing-page response as an unknown
log. The owner sees the withdrawal result and any available Undo. Successful restoration makes the same link
readable again. Neither action changes private history. Return to the original list entry when present or
the history heading when it has disappeared.

A visitor reading a published log can open the work and the credited reader independently. Link the reader
only through the current public handle supplied for the matching account. A deleted credit keeps its
anonymous label even if an account summary was also returned.
