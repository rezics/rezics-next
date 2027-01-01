# Realm readings and editorial Contexts

Two reading clubs publish the same novel through one [editorial Context](relationship-model.md#what-changes-with-context). Both pages show
**hard science fiction**. The genre could come from Global even if neither club’s editors
ever reviewed it. Follow the page back to the statement before attributing the choice.

[Catalogue guide](README.md) · [Subject addresses](reading.md) · [Changes](changes.md) · [Reviews and discussion](community.md)

## Realm context

Community records [which Context the Realm uses](../../../services/kernel/src/community/docs/settings.md#realm-commands-and-reads)
and [whether it publishes this Book](../../../services/kernel/src/community/docs/publications.md#realm-home-shelf).
Semantic resolves the statements in the Context the page actually returned. Withdrawing the Book
from one club’s shelf leaves the other club’s publication and the shared reading intact.

For the genre, find the [exact candidate and slot](relationships.md#current-relationship-authority).
Compare the [Context’s decision](#context-review) with Global for that same Book and Concept.

| Evidence in the Context | What the reader can conclude |
| --- | --- |
| Acceptance | The Context approves this assertion. Check the selection separately to see whether it appears. |
| Inheritance | The slot follows Global, subject to local rejections. A Global correction can change both clubs’ pages. |
| Replacement | The Context chose the candidates and ranks for this slot. Even if it chose the same statement as Global, a later change to Global’s selection leaves this choice intact. |
| Suppression | Both clubs omit this genre while they use this Context. Other genres keep their own selections. |

An explicit slot choice takes precedence over the Context’s property default. A slot with no
explicit choice inherits unless the property default suppresses it. A missing label alone
cannot distinguish suppression, a disputed value, a partial list or lost access.

Publishing a reading establishes no separate Realm verdict on a statement.
[Independent recognition by a club](relationship-model.md#who-speaks-for-a-group) would need its own decision.
[Reader ballots](scores.md#classification-assessment-on-pages) assess eligible Global Concept
associations. They neither select a genre nor establish how the club’s members voted.

### Native page request and response

`POST /v1/pages:read` accepts `{target:{subject:<id>,realm?:<RealmUUID>,view?:<existingView>},languages?}`.
Exactly one existing target family is required. Account and route targets reject `realm`. UUIDs, body types,
languages, views and unknown fields follow the existing API validation rules. Neither a raw Context id nor a Context
override is accepted. Realm choice belongs to this request, never to the persisted presentation profile. Existing
requests without Realm retain their response shape and behavior. Agents retain their canonical Global redirect or
Global subject read; selecting a Realm never creates an agent Realm page.

A successful Subject response to a Realm request includes the selected reading.

```ts
context: {
  id: selectedContextUUID,
  population: { kind: 'global' } | { kind: 'realm', id: realmUUID, title: actualRealmViewTitle, address?: string }
}
```

The actual Subject read’s `subject.context` equals `context.id`. An active publication retains its
Realm population even when the Realm explicitly chose Global. Use the title returned by the
current native Realm view. Include an address only when the active claim points to this Realm and
matches its current revision. Check it on the existing connection, once per published selection observation
with an address, within the same deadline. Discard a change between opening and closing reads.
A fallback has exactly `{id:GlobalContextUUID,population:{kind:'global'}}`. Omit the Realm ID, title,
reason and publication status. Scores, reviews, discussions and lists each need their
[own population evidence](#native-acceptance-and-ownership).

For a non-Global reading, `subject.statementSelections` can associate a current scalar statement ID with
`replace` (selected here) or `inherit` (from Global). Show the choice beside that exact value and
its citations. The map covers only disclosed scalar statements. For relations, a property-level
`resolution` of `suppressed` cannot identify which genre was omitted. Inspect the exact slot.
See the [slot reader](../../../services/kernel/src/semantic/docs/subject-reading.md#context-slot-reads).

### Current authority and dispatch

Use [`readPagePublication`](../../../services/kernel/src/community/publication.ts) for both opening and closing selection.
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

A publication pointer and a Realm grant do not authorize the Context. [Selected pages](../../../services/kernel/src/presentation/selected-page.ts)
use [`readPageContext` and `publicContextEligibility`](../../../services/kernel/src/semantic/context.ts)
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

Keep the public statement audience with [`withPublicStatementReader`](../../../services/kernel/src/semantic/statement-disclosure.ts)
through the Subject probe and planned [read dispatch](../../../services/kernel/src/presentation/reads.ts).
This excludes publisher-private candidates and related IDs from the page. It preserves the caller's
Realm and Context permissions and leaves later authorized standalone reads independent.
See the [aggregate authority cases](../../../services/kernel/test/presentation/aggregate-authority-user-cases.test.ts).

### Native acceptance and ownership

The [native Realm cases](../../../services/kernel/test/presentation/realm-context-user-cases.md)
compare the composed page with standalone Subject and links reads. Use the
[during-read schedules](../../../services/kernel/test/presentation/realm-context-user-cases.md#during-read-authority-schedules)
to distinguish a changed publication or Realm binding from a loss of authority. Check both occupied
and empty slots. A rename, a ban or removal followed by restoration can leave the publication ID intact.

| Decision | Source of authority |
| --- | --- |
| Which facts and links can the page show? | Trace the [native page response](../../../services/kernel/test/presentation/realm-context-user-cases.md#trace-a-published-page) and the Context it actually returned. |
| Can the owner remove or restore this Context? | Semantic exposes [deletion and restoration](../../../services/kernel/src/semantic/docs/lifecycle.md) for community Contexts. The [native routes](../../../services/kernel/src/semantic/http/contexts.ts) apply the current grants. |
| Which statements are public? | `statement-disclosure.ts` fixes the audience for the observation. `presentation/reads.ts` applies it to the probe and planned dispatch. |
| Whose ratings are these? | Use the [rating question and population](scores.md) with a separately authorized Realm label. |
| Where was a review or discussion published? | Content selects [Subject threads by publication place](../../../services/kernel/src/content/discussions-contract.md#realm-subject-discussion) and returns current entry advice. Keep the [mixed feed](../../../services/kernel/src/content/discussions-contract.md#subject-community-feed) separate. |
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

The [editor](../../../apps/web/src/features/catalogue/context-curation.ts) compares candidates by property
for descriptive fields. A relation link also needs a target or an unresolved `sameAs` IRI. With a
target, include the declared qualifier `key` when present. Keep that address through candidate listing
and adoption. Never offer a relation as a scalar field when the address is incomplete.
The comparison names the selected field and shows anonymous Global values first, then the authenticated Context
reading, each with its supplied related summaries. The two readings sit side by side on wide screens and stack
in the same order on phones. Changing fields hides the previous comparison until the new read arrives.

Review two decisions independently. Each has its own permission and current version.

- [Accept or reject](../../../services/kernel/src/semantic/candidate-decision.ts) addresses one candidate
  in this Context (`context:accept`). A local rejection filters that candidate out of an inherited
  selection. Rejecting every candidate in a nonempty inherited selection leaves the effective slot
  unresolved. Deprecated history can still be visible. To reject a candidate in a local replacement,
  first change the selection to remove it.
- [Adopt](../../../services/kernel/src/semantic/candidate-adoption.ts) addresses one slot in this Context
  (`context:adopt`). Global supports `replace` only. Each replacement candidate needs acceptance at
  adoption. Semantic uses the local verdict when present and checks Global only if the community
  Context has no verdict. Respect the released cardinality and select normal or preferred ranks.
  Community review also offers `inherit` and `suppress` with an empty selection. Switching modes
  retains the replacement draft.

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
no page claims cascade deletion or completed cleanup.
On conflict, read current lifecycle and permissions once and show the refusal with that result.
A failed creation keeps its draft editable after a definite refusal. Recheck creation permission
where still admitted. Denial and disappearance withdraw the old labels and controls.
If delivery is uncertain, check only the already opened Context. An uncertain creation has no
confirmed address. Show the unknown outcome separately. A current reading cannot confirm a command.
Keep its exact payload, key and session for deliberate retry. Never resubmit automatically.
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

Before dispatch, reread the active release and refresh the preview. Require another Create only if
the selected policy’s ID or defaults changed. After acknowledgement the workspace shows the returned
`{settings.id,settings.release,defaults}`. If these differ from the preview, keep the actual Context
without resubmitting or rewriting it.
Unknown delivery retries the identical labels, settings ID and key. A known create records the returned UUID once
and later failures retry only that read. Captured historical labels resolve against that Context's immutable
release; a later activation does not mutate existing defaults. Subject comparison uses the existing context-review
route and [slot outcomes](#context-review). A suppress default can leave the field empty.
Live review stays on the create form with one Create action.

### Compare and curate one explicit Context slot

One viewer-action batch covers the exact Context and Subject. The `semantic.context` reference
reports candidate decision and adoption permissions separately. If the read fails, keep the comparison
visible, disable the write controls and offer a reload. Commands recheck authority and the relevant
candidate or slot head.

- Touches: one exact Context, its Subject reading, the separate Global reading, the current release, one 20-candidate page and one viewer-action batch for the Context and Subject.
- Bound: retain the exact property/slot/candidate and existing session; do not enumerate Contexts or candidate/grant history, or hydrate actions per row.
- Growth check: with the chosen Subject, slot and page fixed, unrelated Contexts, candidates and grants leave the two action references and bounded native reads fixed; existing Context, candidate and viewer-action growth suites own the indexed work bounds.

Both creation surfaces read the mounted create operation on its fixed Global Context parent; lifecycle
controls use current action availability and exact Context retention state.

## Editorial Context workspace

`/{locale}/my/contexts` is the signed-in **Editorial Contexts** directory in the existing Web shell. It lists
current readable Contexts. Search, active/deleted selection and cursor navigation follow the bounded
[Context directory](../search/filtered-lists.md#context-directory-consumer) contract. An unavailable producer
shows unavailable. `/{locale}/my/contexts/new` accepts multilingual names and,
optionally, one currently released settings ID through
the generated native Context creation method. No-setting creation remains the default. A chosen policy is captured
by native create as `{id,release}` plus the released inherit/suppress defaults; the returned Context DTO is not an
Item.

The mounted header searches the Active or Deleted directory by prefix. Keep a local form until the scoped
field mounts. A new query keeps the selected list and starts on its first page. Recover an expired cursor
with First page while keeping both query and list. Each row opens the named Context and identifies Global or
community scope. Deleted rows show the supplied purge date when disclosed. Follow empty continuations automatically. At the read limit keep
page-local copy and the available continuation. Exhausted later pages offer restart with the same search and filter. Clearing an empty search
keeps the selected filter and drops the cursor. Only an exhausted first page can report an empty directory.

An active Context leads with Subject review. Wide layouts place the picker beside the saved policy.
Phones put the picker first. Deletion and restoration stay separate from Subject review. Personal pages
link back to Editorial Contexts. Catalogue entries with a validated Subject and slug also offer a return to
that Subject. Neither path transfers permission.

An admitted Subject review can return to the same tab’s original Context picker and then to the selected
directory page. The handoff keeps the latest route coordinates, bounded
[visited positions](../search/filtered-lists.md#context-directory-consumer), row offset and keyboard intent in memory.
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
a failed reread never resurrects cached labels or grants. Use the same refusal and recovery rules
as the editorial workspace. On conflicts, expiry and holds, bring the current reading forward
before offering a fresh action. Each new action still needs explicit review. Deleted metadata can be displayed only from the lifecycle read, including
a directly opened deleted Context. Server-supplied purge dates are informational: no browser clock grants restore
eligibility or promises success. Context deletion makes its editorial source unavailable and normally allows a
30-day restore period subject to current native permission and retention checks. This workspace changes no
Realm binding, fallback, grant or ownership.

Existing Context deletion and restoration protect route departure and browser unload while sent or unavailable:
Stay retains exact recovery; Leave retires local callbacks without cancelling native work. Ordinary reads and
confirmed commands permit departure even when the subsequent read fails.

Private query keys include actor, locale, directory query/filter/cursor or resource identity. Private data is
removed on actor retirement, logout and denial, and hidden during current rereads.

The [workspace examples](../../../apps/web/src/stories/catalogue/editorial-workspace/context-workspace.stories.tsx)
use locale, theme and viewport globals. At 390 and 1280 pixels cover the eight launch locales,
directory and return, translated search, empty and deleted results, loading and stale cursors,
creation and refusal, Global and read-only access, withdrawn permission, expiry and retention holds,
deletion, restoration, conflict, uncertain delivery and failure to reread after confirmation.
These examples exercise the interface. Native authorization needs its own evidence.
