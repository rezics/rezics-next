# Set up and publish a Realm

Start with [Realm access](realm-access.md) for participation and claims.
Follow [Realm app links](../src/community/realm-management/README.md) for configured shortcuts.
A saved Context, selected Subject or displayed image never grants publication or management authority.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Discussion classification

[Manage discussion fields](../src/community/realm-management/discussion-fields/README.md) in the
existing Realm workspace. One policy read covers the whole editor, including available Subject names.
The same owner describes the request limits, retries and removal review.

## Realm app selection

[App selection](../src/community/realm-management/README.md) uses the current Realm revision.
Home and About show shortcuts only during a current, readable visit. Each mounted selection makes one
bounded, credential-free directory request for at most four app IDs. No selection means no request.
The five-second lookup accepts up to 48 KiB, preserves order and rejects foreign or malformed listings.
A directory outage leaves the Realm readable. Reopening a restored page rechecks the listings. Auth
rechecks a single app again when a reader opens its details. Neither lookup sends Realm or reader data
to a third-party service. [Directory transport cases](../tests/realm-app-directory.test.ts)

## Realm setup

Use [the setup page](../src/community/realm-setup-page.tsx) at `/realms/new` to create a Realm with
a name and an access preset. The summary and encyclopedia catalogue are optional. Show the current signed-in
account before Create. It receives the initial owner role. Joining remains a separate choice.

The receipt links to the new Realm and the Settings section of `/realms/$id/manage`.
Read the Realm and current viewer actions before showing the editor. A bookmarked editor URL cannot
bypass an orphan's read-only state. Keep the settings and address commands independent, each with the
current head, CSRF token and its own request key. See [setup lifetime](../src/community/realm-setup-lifetime.md)
for session changes, unsaved work, current-head review and retries.

### Choose how people find, read and join a Realm

Start with a preset and expand Customize access for the three independent settings.
Public and private describe who can read the content. Listed, unlisted and hidden control discovery.
Open, approval required, invitation only and membership paused control entry. The API still calls private
content `protected`. A public Realm can be unlisted and can require membership approval while keeping
its discussions public. A private Realm cannot allow open joining. Hidden Realms require private content
and allow invitations or paused membership. Direct addition by an authorized manager remains separate.

For a searchable private Realm, choose Private · Approval required and write an optional public introduction.
For a private application link, choose Private · Apply by link. Private · Invitation only lists the
introduction. Hidden · Invitation only removes it. A private summary never supplies a missing introduction.
Expanding the audience requires an explicit confirmation tied to the reviewed draft and current head.
Changing any of the three policies expires outstanding applications and invitations. See
[admission and introductions](realm-access.md#introductions-and-admission) and
[manager review](../src/community/members/README.md#requests-and-invitations).

### Choose an encyclopedia catalogue

The [Context field](../src/community/setup-context-picker-field.tsx) can remain closed. When untouched it
adds no directory or point request and sends no `contextId`. A new Realm then starts without a Context.
An existing Realm keeps its saved choice even if it cannot currently be read.

- Open the field to resolve an existing choice. A search changes no saved pointer. Compare the saved
  choice with the proposed replacement using admitted names and distinct reference abbreviations.
- Select a result or enter a reference to start a separate draft. Resolve that exact ID before saving,
  including Global and explicit reselection. If lookup fails or the input is cleared, resolve a new
  choice or deliberately discard the draft. Closing the disclosure preserves the draft.
- Save only changed metadata and an explicitly selected Context. The native service rechecks the current
  Context, Realm head and write authority. Choosing a catalogue grants no publication rights.
- Keep the original operands, key and expected head on uncertain retry. On conflict refresh the current
  Realm, adopt untouched fields and retain local edits for review. A failed confirmation read retries
  the read without repeating the accepted command.

### Directory requests and cancellation

[The shared directory reader](../src/kernel/context-directory.ts) uses `kernelClient().contexts.get` with the
current session credential. `GET /v1/contexts` accepts an optional prefix query, `limit` (1–100, default 20),
`cursor` and `deleted` (default false). Web requests 20 with `deleted=false`, omits a blank query and
preserves the exact opaque cursor including an empty string. Validate `{ contexts, next }` and each entry's
`id`, `kind` (`global` or `community`), `labels`, `state` (`active` or `deleted`), `deletedAt` and `purgeAfter`.
Reject extra fields and pages over 20. Only active, readable entries become choices. A restored active entry
can retain its completed deletion window. Use `pickText` for the reader's locale and fall back to the exact ID.

[The picker](../src/community/setup-context-picker.ts) waits 250 ms before a search. A query, Next, retry
or restart makes one directory request. A sparse page keeps its continuation. Restart drops only the cursor.
Cancel previous work on a query, selection or viewer change and ignore stale replies. Resolve one saved ID
per pointer or head change or explicit recheck, and one exact ID per selection. No per-row hydration, refill,
membership check, catalogue scan or automatic page walking. The picker issues no lifecycle read or write.
A denied or unavailable read conceals previous results. Malformed, preparing and 500/503 responses cannot
establish an empty page.

### Setup review examples

Use viewport, theme and locale globals for the same entries at 390 and 1280 pixels in light and dark.

- [Setup stories](../src/stories/community/spaces/space-setup.stories.tsx) open
  `pages-community-space-setup--new-community`. Related entries cover discussion only, protected creation,
  address changes, a bookmarked orphan and catalogue replacement.
- [Setup interactions](../src/stories/community/spaces/space-setup-workflow.stories.tsx) include
  `patterns-community-space-setup--rest`, `--configured-realm`, `--retry-preserves-work`, `--configure-later`,
  `--unreadable-saved-context` and `--catalogue-conflict`.
- [Context review](../src/stories/community/spaces/space-setup-context.stories.tsx) includes
  `pages-community-space-setup-context--unavailable-search` and `--current-context-denied`.
  The [interaction examples](../src/stories/community/spaces/space-setup-context-workflow.stories.tsx)
  expose `patterns-community-space-setup-context--unavailable`, `--denied` and `--loading`.
- [Context controls](../src/stories/community/spaces/space-setup-context-controls.stories.tsx) cover
  sparse continuation, manual references, long names and retired work. See
  [the picker cases](../tests/setup-context-picker.test.ts) for the native response boundary.

These examples use explicit transport fixtures. [Earlier board-selection examples](evidence.md#realm-review-references)
belonged to a different setup form.

## Realm appearance and rules

Realm appearance departure treats a changed draft, a nonempty or previewed source reference, and an active or reserved upload as unsaved; opening an empty selector does not prompt.

### Realm home presentation

The Realm home consumes the native `GET /v1/realms/{realmId}/home` response. The mounted response binds metadata,
viewer advice, recent discussions and the first page of publications to the current Realm. Appearance settings consume
the Realm presentation endpoint and recheck the original Realm head and its admission. Failed reads expose their
unavailable state. Native presentation retains bounded image variants and rules text.

`RealmPage` presents one dominant community identity through `RealmHomeHeader`, using the existing shared native
image, count, rules and credit parts. The Realm supplies the heading and About copy. The header contains the
discussion and membership actions, plus the subscription controls described in
[Realm page composition](../src/community/realm-page-lifetime.md#public-page-composition).
Native concealed/erased images and rules may be `none` even with a selected reference; optional failures remain
unavailable. Members display only the supplied current count/version or unknown, without a fabricated zero.
`RealmMembership` retains its separate native personal state and all existing admission/pending behavior; neither
the count nor presentation join metadata supplies an action. Realm identity text uses the shared placeholder pair
and a uniform cover scrim, independent of arbitrary image placeholder colours.

An active orphan's `governanceReadOnly` freezes writes without revoking its independent read authority. The same
native presentation read and final Realm checks may disclose its current title, description, selected images,
count and rules. Native missing, denied or removed responses (including presentation 404) hide the region; source
errors remain unavailable. Neither an original owner nor an account avatar/profile supplies fallback data.

`RealmPage` keeps that current presentation visible while an orphan's setup, publication, appearance, bans,
grant-write and participation controls remain frozen. A lifecycle observation that newly orphans an owned page
cannot expose its old presentation. A changed claim source, approval or orphan episode also discards the old region
until a matching current page arrives; the existing personal claim admission and original 720-hour wait are
unchanged. Public removal/orphan notices remain independent of management. Personal ownership recovery appears only
for a current native-admitted orphan or an already attempted recovery; an ordinary owned page has no ownership panel.

Management is an explicit secondary same-page disclosure. Only a current signed-in subject with at least one native
admission receives its entry: appearance `canManage`, the existing successful ban-list read, lifecycle `actions`, or
setup `permitted`. Each operation remains independent; membership, readability, role names and client scopes grant
no authority. The same mounted bans control supplies both admission and its first private page, with explicit native
cursor pagination. Visitors see no private loading, denial or unavailable panels. These fixed point reads do not grow
with boards, members or history. Native command checks, CAS and uncertain request keys remain authoritative.

Closing management hides and inerts its mounted controls, retaining selection, upload, confirmation and recovery
state. Current native denial removes the affected actions while an entered panel retains its recovery message.
Changing the Realm or session subject discards private controllers, admissions and cached reads; late results
cannot populate the new viewer's surface. `RealmAppearancePanel` remains the sole editor. Its image previews have
independent sizes and its controls use the available width at both ordinary review widths; selection and upload
protocols remain unchanged.

Web's ordinary 390/1280 light/dark review inputs use these exact CSF sources and IDs:

- [Home by address or identity](../src/stories/community/spaces/space-home.stories.tsx) uses
  `pages-community-space--by-address` and `pages-community-space--by-identity`.
- `src/stories/realms/appearance/realm-home-presentation.stories.tsx`: `patterns-community-realm-home-presentation--available`,
  `--without-images`, `--optional-unavailable`, `--source-unavailable`, `--current-denied`.
- The same Pattern source adds `patterns-community-realm-home-presentation--orphan-readable`,
  `--orphan-protected-denied`, `--orphan-removed`, `--orphan-optional-unavailable`. These anonymous cases load the
  existing native-shaped responses through the same adapter and render the actual `RealmPage` region. Its existing
  claim reader consumes the same responses; the stories supply no claim admission or successful command.
- The existing management composition remains `pages-community-realm-appearance--management` from
  `src/stories/realms/appearance/realm-presentation-page.stories.tsx`.

These reuse the existing page main and Pattern. Incomplete native ownership responses remain unavailable rather
than being upgraded to owned/ready by the consumer. No screenshot, browser, native or visual approval is claimed.
The Realm Home header and native visit cases exercise membership, known zero counts, orphaned authority,
denial and source changes in `tests/realm-home-header-interface.test.tsx` and `tests/realm-home-native-visit.test.tsx`.

### Appearance management

`community/realm-presentation-settings.tsx` owns the reusable `RealmAppearanceSettings` Pattern, inserted into
Realm management beside the existing bans region. Setup, membership, publication, lifecycle and the Context
pointer retain their existing owners. This adopts the Web consumption decisions from
[the presentation research](../../../docs/research/communities/community-cards.md); that report is evidence,
not a second interface authority. Realm title/summary and Board title/purpose remain distinct. Realm images and discussion
overrides are outside this interface. There is no member-count editor or substitute membership authority.

The selected native boundary is ordinary `PATCH /v1/realms/{id}` with the closed
`presentation: { avatarMediaId, bannerMediaId, rules: { postId, revisionId } | null }` object. All three keys are required
when supplied; omitted presentation preserves current settings and null clears a slot. The command changes only
presentation and keeps the ordinary quoted `If-Match` head and `Idempotency-Key`. Current `realm.update` admission
from the actual Realm's viewer actions controls management visibility; native `realm:manage` executes every command,
including receipt replay. Read-only Pattern fixtures demonstrate the same component without offered changes.

`realm-presentation-native.ts` now consumes the mounted generated Realm GET/PATCH and Realm-media reservation
client. Reads use the current Realm, its exact viewer-actions batch, the native Realm presentation DTO and a final
Realm head and Context binding read. Only current admitted managers see management. Orphaned, read-only, removed
and unreadable containers hide the region. A missing dependency is unavailable without synthetic empty settings.
Image types come from the generated native producer declarations. Native image/rules disclosure remains the sole
source authority; members remain unknown until Accounts' count source is covered. No member-count request is added.

Appearance previews the member-facing icon and banner together with the Realm name. An absent banner occupies
no space and an absent icon uses the member header’s initials. A manager can undo each changed slot independently
until save. Resolve the appearance draft, upload or selection before opening the rules composer, since attaching
a published revision submits the whole presentation. The inline post editor owns its own discard confirmation.

Selection previews real derivative DTOs or initials. `none`, `unavailable` and failed image transport have distinct
presentation; missing producer always stays unavailable. No object URL, original, hotlink, borrowed account avatar or
browser token serves a preview. Optional metadata is used only when supplied; null stays null. The board/header owner
consumes `realmPresentationAssets`' exact optional image DTOs through its existing enrichment boundary; this slice adds
no feed/header layout or alternate enrichment route. A summary never authorizes downloads: every image still requests
the existing media-id/variant
transport with current native download authorization.

The site `/media` reservation accepts an exact Realm target with `realm-icon` or `realm-banner`, then delegates to the
mounted `POST /v1/realms/{id}/media` adapter. It never falls through to the post/account reservation. The browser reuses
the existing uploader-bound PUT, byte hashing, completion and bounded processing reads. It retains a known reservation
on an uncertain upload, and manual retry reads that reference instead of reserving again. A processed same-Realm
matching-purpose uploader reservation can be staged as a reference, with an explicit
preview-after-save notice. It supplies no invented dimensions or derivative. The ordinary native PATCH permanently
claims that reference; only its subsequent current community read supplies an available preview. Canceling a chooser
or upload changes no setting.
Replacing or clearing an upload retires its pending selection; replaying an uncertain save after a newer head
preserves the current read and requires explicit conflict review when the replay describes an older revision.
Clear asks for confirmation and clears only the selected reference on save, without deleting the source.

Rules select an exact published native post and immutable revision, with a readable producer-supplied summary and a
link to the existing revision reader. Existing post composition/revision is the only authoring path. The chooser reads
the exact native revision and its actual board, checks this Realm, published/readable Text,
canonical bytes at most 64 KiB and the returned digest, then repeats exact revision and Realm binding reads.
SPDX and authored-document validation remain with ordinary Content storage and native PATCH rules preparation.
The current community rules preview uses the native exact rules resolver, including final source disclosure. The
interface stores no body or licence and never fabricates
a selection from IDs alone. Later post edits do not change the adopted revision.

Use Blocks → Heading 2 for each rule title at the top level of the post. Put the explanation below its title.
The [shared section reader](../../../packages/document/src/realm-rules.ts) derives choices from the Text document
in reading order. A top-level Heading 1 or Heading 2 ends the preceding rule. Text before the first rule can
introduce the post. Spoilers stay out of labels and descriptions. Posts without a selectable title still support
general report reasons.

Check the numbered choices and their descriptions while writing, editing or choosing an existing revision.
With Markdown shortcuts enabled, typing `##` and a space at the start of a top-level paragraph makes a Heading 2.
The editor shows zero choices for prose alone. Publishing a post or revision leaves the current rules in place.
Attach the exact published revision to apply its choices, or leave it unattached and review it again in this visit.
The post, revision and heading block ID identify a rule even when two headings share a title. The number only
indicates position in this revision. Previews use the same bounded reads as the rules summary.

When a linked revision has the same title as the attached rules, compare both references, summaries and report
choices before selecting. Each reading link opens its own revision in another tab. Using the selection changes
only the draft. Saving the settings applies it. A confirmed save of the same post and revision also closes any
pending offer to attach that publication.

A lost save response retains the complete request, expected head, key, selected references and draft. Manual retry
replays that request. After a definite conflict, refresh the current settings. Review only the icon, banner or
exact rules revision that saving the complete draft would add, remove or replace. Continue editing preserves
the draft. Undo on a field takes its current value. Using current settings asks before discarding the entire draft.
Neither choice writes. An explicit save uses the reviewed Realm head and a fresh key. Another conflict requires
another review. Drafts are local to the mounted region. New current data or a refreshed CSRF token does not
reset an in-flight intent. Current native removal, orphaning or denial hides the region and prevents changes.
Refreshed unavailable reads conceal retained previews immediately. An older save response cannot replace
that current read.

Story review uses the existing `phone390`/`desktop1280`, theme and locale globals, with no dimension/locale exports:

- `patterns-community-realm-appearance-settings--manage`
- `patterns-community-realm-appearance-settings--readonly`
- `patterns-community-realm-appearance-settings--available`
- `patterns-community-realm-appearance-settings--cleared`
- `patterns-community-realm-appearance-settings--uploading`
- `patterns-community-realm-appearance-settings--conflict`
- `patterns-community-realm-appearance-settings--recurring-conflict`
- `patterns-community-realm-appearance-settings--uncertain-retry`
- `patterns-community-realm-appearance-settings--unavailable`
- `patterns-community-realm-appearance-settings--optional-unavailable`
- `patterns-community-realm-appearance-settings--selection-cancelled`
- `patterns-community-realm-appearance-settings--same-title-revision`
- `patterns-community-realm-rules-authoring--long-multilingual-english`
- `patterns-community-realm-rules-authoring--publication-preview`
- `patterns-community-realm-appearance-settings--native-source`
- `patterns-community-realm-appearance-settings--processed-image`
- `pages-community-realm-appearance--management`

The management example uses a populated Realm with permission to attach an existing revision and no permission
to publish or revise a post. Follow `pages-community-realm-appearance--banner-without-writing` through the guarded
banner change and back to the adopted revision on About. The rules composer’s
`patterns-community-realm-rules-authoring--visit-local-draft-exit` covers undo and cancellation.
In `publication-preview`, compare rules 2 and 3, confirm the author and publish the synthetic post. The two
original rules stay active until you attach the three-rule revision.
Native-source and management-page stories consume the mounted source adapter over recorded HTTP DTOs.
The existing derivative transport serves explicit fixtures. Native permissions and media availability still
require verification against their producers.

#### Appearance read and selection

- Touches: one current Realm, one exact Realm viewer-action batch, its Realm presentation and one final Realm binding;
  the exact same-Realm image or post/revision selection and fixed source/final disclosure anchors.
- Bound: four native calls per management read; image choices add at most one uploader reservation and one final
  Realm read; rules choices add at most two exact revision reads, one board and one final Realm read. No catalogues,
  history walks or per-card enrichment. Source reads remain bounded by two images, twelve variants each and one
  exact rules source of at most 64 KiB. Native work is O(changes log R).
- Growth check: native `test/community/growth-realm.test.ts`, `test/content/realm-boards.test.ts`
  and `test/content/growth-threads.test.ts` through their existing measured harness. Interface typing proves no growth result.

#### Appearance save and retry

- Touches: one ordinary Realm PATCH with current management, head/CAS, at most two media claims, one exact rules source,
  receipt and event. An uncertain retry reuses its original request; conflict review reads current settings explicitly.
- Bound: one command per user action plus four reads for confirmation, constant source/final anchors and
  O(changes log R) indexed native work. An uncertain response retains its original PATCH and quoted head/key headers.
  No automatic retry/rebase loop, new authority store or body/licence copy.
- Growth check: native `test/community/growth-realm.test.ts` and `test/content/growth-threads.test.ts`.

#### Realm image upload and download

- Touches: one Realm reservation, existing byte PUT/digest/completion, bounded uploader reads and an exact derivative
  summary; each derivative request follows the existing current authorized media download operation.
- Bound: existing 20 MiB limit, at most 32 processing reads within 60 seconds per manual attempt, twelve derivative
  variants; constant buffering in the BFF and fixed native source/final anchors. Native index work is O(changes log R).
  Known references survive uncertainty without another reserve; new selection claims occur only in native PATCH.
- Growth check: `test/content/growth-media.test.ts`, `test/content/growth-media-realm-download.test.ts` and
  `test/content/growth-media-native-collection.test.ts`; existing uploader and download evidence remains required.

## Realm publication subject choice

`RealmMembership` and `RealmShelf` accept optional `onCompleted(receipt) => boolean`: receipts carry the operation
identity and live `current()`/`focusEligible()` predicates, are delivered once after acknowledgement and an admitted
refresh has rendered, and retain local keyboard focus unless the eligible outer callback actually hands it off.
The shelf refresh reuses the existing reader at the selected publication cursor; outer selected-shelf consumption
stays with the page host. Uncertain commands and retired readers never produce completion receipts.

The `RealmShelf` in `community/publication-controls-view.tsx` uses `publicationSubjectSearch`
with the [shared Subject picker](../src/search/header.md#choosing-a-subject). Publication requires
the reader's general Search access for names, pages and pasted identities. Keep the same private,
uncached endpoint. The picker owns its 250 ms debounce, cancellation and retry. A failed read
leaves the draft intact. A ninth namesake is reachable through **Search all matches** or its site link.

Choosing a disclosed subject shows its real label, type and cover and requires a separate Publish here action.
Clear selection discards recovery intent and remounts an empty picker. Choosing a subject unmounts the search so a
late prior query cannot replace the selection. Realm, reader and locale changes reset the draft; current lifecycle
freezes retire it and prevent in-flight replies from updating the shelf. Native publication still checks current
subject readability and `realm:publish`, including replay and final disclosure. Suggestions, membership, management
and Context grants supply no publication or read authority.

Each command captures the exact subject, action, expected head and idempotency key. Uncertain retry uses that same
intent; a conflict requires an explicit current-head decision with a new key. An unreadable current head offers
reload. Native denial clears the selected summary. Withdraw/reject keep their existing native commands and receive
kind-specific confirmation/recovery text. The independent 20-board/12-publication windows and cursors are unchanged.

Web owns ordinary phone390/desktop1280, light/dark review using the existing globals. Actual review IDs are:

- `pages-community-realm-publication--selection`
- `pages-community-realm-publication--chosen`
- `patterns-community-realm-publication--selection`
- `patterns-community-realm-publication--chosen`
- `patterns-community-realm-publication--clear-selection`
- `patterns-community-realm-publication--search-unavailable`
- `patterns-community-realm-publication--frozen`

Pages mount the actual Realm route in `AppShell` with its single main. Patterns load the recorded Realm shelf
through the same source and render `RealmShelf`; only Search failure is constructed. Focused plays cover selection,
intentional clearing, unavailable versus empty and the frozen surface. They invent no permission or successful
publication. `tests/publication-subject-picker.test.ts` covers selection,
retry, conflicts and late responses.
Each settled name or page requests at most eight summaries. A pasted identity checks Search admission
and one visible Subject. A retry repeats only the failed read. Publication still requires its own
current preparation and explicit command. Picker navigation makes no per-row requests or shelf changes.
Constructed story responses cannot establish native disclosure or growth proof.
