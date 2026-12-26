# Realm readings and editorial Contexts

A Realm can publish a selected reading. Compare its choices with Global for the exact field before
explaining a difference. A community’s discussion, ratings and lists have separate audiences.

[Catalogue guide](README.md) · [Subject addresses](reading.md) · [Changes](changes.md) · [Reviews and discussion](community.md)

## Realm context

The same subject page is reachable from the general site and from a Realm or Zone. The facts come from the
selected Context, inheriting Global except where that Context accepts, replaces or suppresses a value. Current
Context selection and population labeling use the native contract below. Realm ratings, reviews, discussion and
lists require their own population bindings before a page can consume them; a label alone does not establish those
producers. Existing Global output must never be relabeled as Realm output.

### Native page request and response

`POST /v1/pages:read` accepts `{target:{subject:<id>,realm?:<RealmUUID>,view?:<existingView>},languages?}`.
Exactly one existing target family is required. Account and route targets reject `realm`. UUIDs, body types,
languages, views and unknown fields follow the existing API validation rules. Neither a raw Context id nor a Context
override is accepted. Realm choice belongs to this request, never to the persisted presentation profile. Existing
requests without Realm retain their response shape and behavior. Agents retain their canonical Global redirect or
Global subject read; selecting a Realm never creates an agent Realm page.

A successful subject response to a Realm request adds optional subject-page metadata:

```ts
context: {
  id: selectedContextUUID,
  population: { kind: 'global' } | { kind: 'realm', id: realmUUID, title: actualRealmViewTitle, address?: string }
}
```

The actual subject read's `subject.context` equals `context.id`. A Realm population uses the title returned by the
current native Realm view. Include an address only when the active claim points to this Realm and
matches its current revision. Check it on the existing connection, once per published selection observation
with an address, within the same deadline. Discard a change between opening and closing reads.
A fallback has exactly `{id:GlobalContextUUID,population:{kind:'global'}}`; it contains no
Realm id, title, label, reason or guessed publication status. This labels the current facts, not a Realm score,
review or thread producer. The product can offer a Global switch without disclosing why Realm publication was
unavailable.

For a non-Global reading, `subject.statementSelections` can associate a current scalar statement ID with
`replace` (selected here) or `inherit` (from Global). Show the choice beside that same admitted value and
its citations. A replacement can select exactly the same candidate as Global. Missing evidence says
nothing about inheritance. Only an explicit `resolution` of `suppressed` indicates an omitted slot.
One suppressed relation does not describe the whole property. See the [slot reader](../../services/kernel/src/semantic/docs/subject-reading.md#context-slot-reads).

### Current authority and dispatch

Use [`readPagePublication`](../../services/kernel/src/community/publication.ts) for both opening and closing selection.
First obtain an authorized Realm anchor through the ordinary Realm eligibility and protected-ban
check. An unknown, denied or unconfigured Realm conceals the page with 404 before any publication
lookup. A protected ban takes precedence over an independent grant. A Realm with a null
`contextId` can still discuss a Subject.

Read the publication for the exact Realm and Subject. An occupied slot requires current Realm and
Subject authority in its snapshot. After releasing that snapshot, recheck Realm visibility, bans,
the Context, lifecycle version, revision and publication binding. Use the title from this last
authorized Realm read. An empty slot needs this final check too. Only a verified empty slot on a
configured readable Realm can select Global. The ordinary nullable publication lookup cannot
distinguish that case from lost authority. Authorize Global independently and keep all Realm
metadata out of the fallback.

A publication pointer and a Realm grant do not authorize the Context. [Selected pages](../../services/kernel/src/presentation/selected-page.ts)
use [`readPageContext` and `publicContextEligibility`](../../services/kernel/src/semantic/context.ts)
with native Context lifecycle authority. Current Subject deletion, hiding,
candidate moderation and Context deletion remain effective. Apply the selected Context's existing
inherit, replace and suppress semantics.

Repeat selection and Context authority after the Subject and links reads. Compare the exact Realm,
Subject, Context, Realm revision, lifecycle version and publication identity across both observations.
Removal followed by restoration can leave the revision unchanged. Keep this evidence internal.
Discard all page data on a change. A denial conceals the whole page with standard 404 and no private
reason, even if the publication disappeared. On a conflicting binding use typed 503 with Retry-After.
After a withdrawal or rejection a fresh eligible visit can select Global. Preserve native deadline
and unavailability failures. Charge the final checks to the same request budget and include them
at every geometric scale.

Internal subject and links descriptors carry only the server-resolved current Context. That Context participates
in actual probe reuse, descriptor deduplication, dispatched requests and session binding. Subject and links must
use the same selection. Keep the caller's bearer, Actor, Auth, Access and session throughout. No anonymous
substitution, special permission header, second client request or profile/cache permission is allowed. Keep the
existing 16 distinct reads, 128 read-cost slots, concurrency and request deadline bounds; charge actual Realm,
publication and Context points as well as subject and links work within those bounds.

Keep the public statement audience with [`withPublicStatementReader`](../../services/kernel/src/semantic/statement-disclosure.ts)
through the Subject probe and planned [read dispatch](../../services/kernel/src/presentation/reads.ts).
This excludes publisher-private candidates and related IDs from the page. It preserves the caller's
Realm and Context permissions and leaves later authorized standalone reads independent.
See the [aggregate authority cases](../../services/kernel/test/presentation/aggregate-authority-user-cases.test.ts).

### Native acceptance and ownership

The [native Realm cases](../../services/kernel/test/presentation/realm-context-user-cases.md)
compare the composed page with standalone Subject and links reads. Use the
[during-read schedules](../../services/kernel/test/presentation/realm-context-user-cases.md#during-read-authority-schedules)
to distinguish a changed publication or Realm binding from a loss of authority. Check both occupied
and empty slots. A rename, a ban or removal followed by restoration can leave the publication ID intact.

| Decision | Source of authority |
| --- | --- |
| Which facts and links can the page show? | Trace the [native page response](../../services/kernel/test/presentation/realm-context-user-cases.md#trace-a-published-page) and the Context it actually returned. |
| Can the owner remove or restore this Context? | Semantic exposes [deletion and restoration](../../services/kernel/src/semantic/docs/lifecycle.md) for community Contexts. The [native routes](../../services/kernel/src/semantic/http/contexts.ts) apply the current grants. |
| Which statements are public? | `statement-disclosure.ts` fixes the audience for the observation. `presentation/reads.ts` applies it to the probe and planned dispatch. |
| Whose ratings are these? | Use the [rating question and population](scores.md) with a separately authorized Realm label. |
| Where was a review or discussion published? | Content selects [Subject threads by publication place](../../services/kernel/src/content/discussions-contract.md#realm-subject-discussion) and returns current entry advice. Keep the [mixed feed](../../services/kernel/src/content/discussions-contract.md#subject-community-feed) separate. |
| Is this list scoped to the Realm? | Require an explicit [Library](../library/README.md) population. A Global list cannot answer that question. |

Global thread and review previews retain their own Content and Search admission.
These native cases establish only the boundaries they exercise. Deployment and identity
acknowledgment need their own evidence.

## Context review

An actual subject reading links its native Context to
`/{locale}/subjects/{id}/{slug}/context-review?context={contextId}`. This companion editor retains the public
canonical subject frame. It verifies the explicit Context with native `GET /v1/contexts/{id}` after session
preparation and explicit opening. An unqualified review address is temporarily redirected to the Context carried by
the admitted native Subject reading, retaining its Realm and exact-slot search. The redirected address makes that
Context explicit before the private editor opens. Its label and Global/community scope come from that response. A Realm name
never supplies editorial scope, and this route does not change the selected Realm reader or its publication.

The editor reuses candidate comparison for descriptive fields. Existing exact-slot links may additionally supply
`property`, `target` or `sameAs`, and an admitted qualifier `key`. Those addresses travel intact through native
candidate listing and adoption; a relation property without its exact address is not offered as a scalar field.
The comparison names the selected field and shows anonymous Global values first, then the authenticated Context
reading, each with its supplied related summaries. The two readings sit side by side on wide screens and stack
in the same order on phones. Changing fields hides the previous comparison until the new read arrives.
Native adoption and resolution distinguish inherited, replaced, suppressed and unresolved
readings. Relation resolution is field-wide, so the editor labels its disclosed exact-slot preview accordingly
instead of assigning a field diagnostic to one relation or picking a winning candidate.

Global supports replacement only. Community review additionally offers inherit and suppress with an empty command
selection; switching modes retains the replacement draft. Replacement uses normal/preferred ranks and emitted
cardinality. Candidate acceptance/rejection and slot adoption retain their separate observed heads and native
`context:accept` / `context:adopt` checks. Reading or preparing the Context grants neither write permission.

The private no-store session BFF preserves current identity, CSRF, session continuity and idempotency. A stale
comparison keeps the draft and mode, requires reload, then a new explicit confirmation and key. An uncertain
request freezes its exact payload and key for retry. Confirmed writes re-read the actual Context, subject and slot;
a failed reread remains unconfirmed. A local adoption never claims whole-Context publication. A separate link
opens the ordinary public Global subject. When the review route carries a validated Realm, the return link uses
that reading’s canonical slug and Realm alone. Editorial Context and slot parameters stay in the review.
Candidate data never enters public SSR or its dehydrated cache.

### Named editorial Context lifecycle

The Context review workspace links to `/{locale}/contexts/new`, retaining the exact subject and canonical slug
for its review link. `/{locale}/contexts/{id}` opens the same private lifecycle workspace. Both routes are
noindex; Context content loads only after session preparation through the private no-store BFF. A named Context
uses generated `POST /v1/contexts` with its data-language label and existing native creation authority. Success
retains the returned identity and rereads `GET /v1/contexts/{id}` before offering the existing subject review link.
Creating a Context does not publish a catalogue or website or change the Realm reader's selected Context.

With a supplied Subject and slug, the public return remains available even when the Context cannot be read.
The review link uses that Subject and the current readable Context. It disappears during an unresolved command,
on a failed read and for a retained tombstone. A missing lifecycle response leaves the current reading available
without an Active label. Review permissions and lifecycle actions are evaluated independently.

A readable community Context offers an explicit deletion request and confirmation; it does not assert ownership.
Global is communal and offers no deletion. Generated `DELETE /v1/contexts/{id}` and
`POST /v1/contexts/{id}:restore` recheck native current resource-owner grants, independently of creation history.
The selected native `GET /v1/contexts/{id}/lifecycle` read supplies current retained lifecycle metadata;
`GET /v1/contexts?deleted=true` discovers only currently readable tombstones with native restore authority.
The ordinary directory defaults to active authorized Contexts and supports prefix selection with an opaque cursor.
An unknown or nonvisible 404 supplies no tombstone or inferred Global Context. No owner flag or browser
deadline decides restoration eligibility.
Denial, revoked or transferred authority, conflicts and expired native restoration remain refused outcomes.

Confirmed deletion unmounts private candidate comparisons and drops cached Context labels before rereading the
actual native state. A concealed or unavailable reread displays no old private payload. Confirmed restoration is
separate from successful current reading. Ordinary subjects, contributions and Global selections remain independent;
no page claims cascade deletion or completed cleanup. A failed request keeps its draft, exact action and key.
An uncertain request remains sealed for exact retry; a definite refusal allows explicit review of a new request.
Lifecycle controls admit only their current observed draft, target, action and confirmation; a retained
retry may replay only its still-unresolved command with its original payload, key and session.
Current keyboard commands keep a surviving opener or focus their local result/recovery summary after
settlement, including confirmed success with an unavailable reread; pointer use, focus movement and retired
workspace intent stay quiet.
All actions preserve current session identity, CSRF, native response/session headers and current authority through
the existing BFF. Lifecycle command responses carry identity and state; the lifecycle metadata read supplies the native deadline.

## Configured editorial Context

Personal `/{locale}/my/contexts/new` and catalogue `/{locale}/contexts/new` create a named Context through the
existing native `POST /v1/contexts` body `{labels, settings?}`. No-setting creation remains the explicit default.
A released policy is chosen from the current active definition only: one owned immutable release snapshot, at most
256 setting IDs and 64 defaults each. Both pickers filter the full snapshot in release order and offer direct
numbered jumps among pages of eight choices. Filtering starts at page one. Keep the selected ID visible even
outside the current page or filter. The create body sends a settings ID, never a
release digest. Review shows the exact names, chosen ID, previewed release and each inherit/suppress default with
its property label or stable ID. A Context interpretation does not replace the global selection, publish a source
fact, confer moderator grants or turn a suppressed inherited value into a deleted statement.

If the active release changes the selected policy's meaning before dispatch, the preview refreshes and Create must
be used again. After acknowledgement the workspace shows the returned `{settings.id,settings.release,defaults}`; a
mismatch with the reviewed preview keeps the actual native Context and never retries POST or rewrites the result.
Unknown delivery retries the identical labels, settings ID and key. A known create records the returned UUID once
and later failures retry only that read. Captured historical labels resolve against that Context's immutable
release; a later activation does not mutate existing defaults. Subject comparison uses the existing context-review
route and native inherited/suppressed/replaced/unresolved outcomes, including a suppress default's no-value
result. Explicit Context curation reads the chosen Context and separate Global Subject readings, then uses one
bounded viewer-action batch for the exact Context and Subject. The Context action resource independently projects
candidate decision and adoption availability; a failed action read stays unavailable, keeps comparison readable and
offers a reload. Commands reauthorize and retain the exact candidate, slot, Context and head. Acceptance does not
select a candidate, and Context selection does not change Global. Live review stays on the create form with
one Create action; a pre-submit active-release reread requires another Create only when the selected policy's id and
defaults change.

Explicit Context decision and adoption controls use separate native operation pairs on the exact selected
`semantic.context` viewerActions reference; action-read failure leaves comparison visible and write controls unavailable.

### Compare and curate one explicit Context slot

- Touches: one exact Context, its Subject reading, the separate Global reading, the current release, one 20-candidate page and one viewer-action batch for the Context and Subject.
- Bound: retain the exact property/slot/candidate and existing session; do not enumerate Contexts or candidate/grant history, or hydrate actions per row.
- Growth check: with the chosen Subject, slot and page fixed, unrelated Contexts, candidates and grants leave the two action references and bounded native reads fixed; existing Context, candidate and viewer-action growth suites own the indexed work bounds.

Both creation surfaces read the mounted create operation on its fixed Global Context parent; lifecycle
controls use current action availability and exact Context retention state.

## Editorial Context workspace

`/{locale}/my/contexts` is the signed-in **Editorial Contexts** directory in the existing Web shell. It lists
current readable Contexts, not Contexts owned by the reader. Search, active/deleted selection and cursor navigation
consume one bounded native directory page; an unavailable producer renders unavailable rather than scanning a
catalogue or substituting sample rows. `/{locale}/my/contexts/new` accepts multilingual names and,
optionally, one currently released settings ID through
the generated native Context creation method. No-setting creation remains the default. A chosen policy is captured
by native create as `{id,release}` plus the released inherit/suppress defaults; the returned Context DTO is not an
Item.

The mounted header searches the Active or Deleted directory by prefix. Keep a local form until the scoped
field mounts. A new query keeps the selected list and starts on its first page. Recover an expired cursor
with First page while keeping both query and list. Each row opens the named Context and identifies Global or
community scope. Deleted rows show the supplied purge date when disclosed. Empty pages with continuation use
page-local copy. Exhausted later pages offer restart with the same search and filter. Clearing an empty search
keeps the selected filter and drops the cursor. Only an exhausted first page can report an empty directory.

An active Context leads with Subject review. Wide layouts place the picker beside the saved policy.
Phones put the picker first. Deletion and restoration stay separate from Subject review. Personal pages
link back to Editorial Contexts. Catalogue entries with a validated Subject and slug also offer a return to
that Subject. Neither path transfers permission.

An admitted Subject review can return to the same tab’s original Context picker and then to the selected
directory page. The handoff keeps the latest route coordinates, bounded
[visited positions](../filtered-lists.md#context-directory-consumer), row offset and keyboard intent in memory.
Restore the named row in view and return keyboard focus there, falling back to the heading if it disappeared. After
the same session rereads the active Context, the picker makes one private, authenticated Subject read with
that Context. Only a matching Subject and Context with a current label restore the selection. A direct visit,
changed session, failed read or redirect leaves the picker empty. Typing or choosing another Subject takes
precedence over a late response. No previous label, suggestion list or permission is reused.

Both creation entries explain the private review and unchanged Global selection before submission.
The standalone workspace identifies the reread Context in its page heading after creation.
Names, policy selection and review share one creation draft across widths. The form shows pending or denied
creation access before the name fields. A confirmed response uses the returned name when available and
offers an explicit link to the Context before the captured policy. Opening it checks current access again.
Filtering policies keeps the selected option available even outside the matching page. Enter in that filter
never creates a Context. If the chosen policy disappears, withhold its preview and require a new selection or
an explicit return to built-in defaults.

`/{locale}/my/contexts/{id}` reads the native Context and read-only settings/defaults. A disclosed subject picker
links to the existing subject Context review with the selected Context; reading grants no acceptance or adoption.
Creation is offered only from native `viewerActions` on the Global `semantic.context` parent. Community deletion
and restoration use current native actions for that exact resource, never creator history, website scopes or a
copied authorizer. Global has neither lifecycle action. A missing resolver leaves changes disabled.

The generated `GET /v1/contexts` and `GET /v1/contexts/{id}/lifecycle` methods bind the signed-in workspace
directory and lifecycle reads. Each directory entry is exactly
`{id,kind,labels,state,deletedAt,purgeAfter}`; labels and lifecycle dates come only from the current authorized
server response. Create, read, delete and restore remain the existing generated methods. Production
`/my/contexts` reuses the community twenty-row directory parser and native viewerActions/restore deadlines; it
does not infer ownership.

Each mutation seals one payload and idempotency key. Unknown outcomes permit only exact replay while retaining the
draft. Confirmed writes reread native current Context, lifecycle and actions with returned session continuity;
a failed reread never resurrects cached labels or grants. Conflicts, expiry and holds require current rereading
and explicit review before a new intent. Deleted metadata can be displayed only from the lifecycle read, including
a directly opened deleted Context. Server-supplied purge dates are informational: no browser clock grants restore
eligibility or promises success. Context deletion makes its editorial source unavailable and normally allows a
30-day restore period subject to current native permission and retention checks. This workspace changes no
Realm/Space binding, fallback, grant or ownership.

Existing Context deletion and restoration protect route departure and browser unload while sent or unavailable:
Stay retains exact recovery; Leave retires local callbacks without cancelling native work. Ordinary reads and
confirmed commands permit departure even when the subsequent read fails.

Private query keys include actor, locale, directory query/filter/cursor or resource identity. Private data is
removed on actor retirement, logout and denial, and hidden during current rereads.

The [workspace examples](../../apps/web/src/stories/catalogue/editorial-workspace/context-workspace.stories.tsx)
use locale, theme and viewport globals. At 390 and 1280 pixels cover the eight launch locales,
directory and return, translated search, empty and deleted results, loading and stale cursors,
creation and refusal, Global and read-only access, withdrawn permission, expiry and retention holds,
deletion, restoration, conflict, uncertain delivery and failure to reread after confirmation.
These examples exercise the interface. Native authorization needs its own evidence.
