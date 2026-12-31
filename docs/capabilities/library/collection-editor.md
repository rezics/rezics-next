# Edit Collection fields, covers and presentation

[Collection presentation and editor](collection-presentation.md)

These are editor requirements. Use the [reading contract](collection-presentation.md#compact-collection-reading) to check how the result should appear and the [source inventory](collection-presentation.md#current-source-inventory) to see which operations exist.

## Introduce a curated Collection

Give readers one sentence in **Summary** when creating or editing a list. For example, a playlist can
name the course and intended audience. In the editor the curator can also open **Description and About**.

- Write a **Description** to explain the order or prerequisites. The Text document supports formatting
  and links. It allows up to 64 KiB of canonical JSON and excludes embedded media.
- Paste a published **About post** revision and choose its language for a longer guide with media.
  Visitors can expand the guide below the list actions. The original author keeps the credit.
  Editing the Post leaves this selection pinned. If it becomes unavailable, hide it from readers.
  The curator can remove or replace a withheld selection without seeing private Post details.

Library owns this placement on the managed Subject. The public Post can introduce a list without naming
a catalogue Subject. It must be readable by both the visitor and a signed-out reader. A placement here
does not publish a catalogue assertion or put the list in the Subject introduction feed.

The plain Summary travels as `description`. Only curated detail returns the optional `introduction`
with a rich `description` and an `about` reference containing `postId`, `revisionId` and `language`.
PATCH only the changed members under the current Collection revision. Omit a field to preserve it,
including a hidden selection, or send null to clear it. Review and conflict recovery retain those choices.
History records the field change without copying the article or formatted text into earlier views.
A dynamic list keeps its existing plain description.

## Model and definitions

Collection `presentationKind` is a definitions TypeId, never a fixed vertical enum, Concept/public tag or private
Label. Members keep their own actual Type. An owner override wins; null uses mixed presentation. Native discovery
represents this as `{kind:'owner',id:<TypeId>}` or `{kind:'mixed'}` so mixed remains explicit and is not inferred
from a short preview. This `presentationKind` is distinct from the curated/dynamic `membershipKind`. Presentation
changes no membership, profile pin, query predicate, source authority or permission. Grid/list/table remain client
layout choices. The Collection kind guides Collection presentation; each member still uses its own Type's hints.

The selected release field is exactly:

```ts
Release.types[typeId].listPresentation?: {
  imageAspect: 'portrait' | 'landscape' | 'square';
  keyFacts: string[];
}
```

`portrait` means 5:7, `landscape` 16:9 and `square` 1:1 for list/card frames. `keyFacts` is an ordered unique array
of 0–4 effective property CURIEs of that Type. They are property identifiers, not formatter functions, JSON paths,
private Library facts or labels. Existing localized property/value labels and unit metadata supply wording.
The nearest explicit base supplies the **whole object**, replaced as a whole by a nearer explicit declaration;
an explicit `keyFacts: []` clears inherited facts. The compiler emits the effective object on every applicable
Type, so clients do not traverse ancestors. Unknown fields, image ratios, unknown/out-of-Type properties and
duplicate keys fail compilation and release validation. Older releases without the object remain valid.
Existing `coverRatio`, stored media dimensions, cover metadata and accepted personal profile semantics stay intact.

keyFacts may select ONLY effective properties representable by the EXISTING Fact projection: wikibase-item, time, quantity, or an existing admitted patterned-code string.
Document/media/free-text properties are rejected at authoring/compilation; they never silently become fake code or
complete-empty facts. No new Fact variant, engine or endpoint is introduced.

The Edition list selects `schema:exampleOfWork` as its fourth FULL fact. A reading guide preview can use two
supplied Edition facts with the same Work ID as positive evidence of a shared disclosed Work. The existing FULL
reader checks the viewer's access to the Edition, current statement and target. The curator chooses the roles
and reading order. When a Work association is missing or ambiguous, the preview leaves it unavailable.

Video works use landscape 16:9 for catalogue posters. Other catalogue kinds, including unknown and
retired Types, default to portrait 5:7. The [released frame and key facts](../../../packages/definitions/docs/presentation.md)
guide standalone covers, lists, cards and Collections. A missing or retired Collection kind
never converts member Types or changes the default. No label, substring, loaded member sample or source image
orientation decides geometry. Explicit configured list aspects and valid `coverRatio`/composition ratios remain
supported; released list presentation wins over a composition fallback. Historical releases stay immutable.
Artwork remains whole in its reserved frame through Cover's contain treatment and its own image or
placeholder backdrop. Loading, withheld/reveal, failed and missing images reserve that frame.
Facts remain absent without a delivered producer; no guessed author, runtime, episode or page count fills a row.

## Collection kind reads and writes

Selected list/detail read fields:

```ts
presentationKind: string | null;
presentationKindSource: 'owner' | 'mixed';
```

POST and PATCH accept optional `presentationKind: string | null`. Absence preserves an existing override on PATCH
and defaults to mixed on create; null clears the override to mixed. PATCH retains the **required current numeric
revision** and native `collection:update` authorization. A newly selected override must name a Type actually
present in the current release. If a later release lacks a stored choice, retain it as presentation data with
source `owner` and render the explicit fallback. An override requires no membership sweep.

An unset kind returns `presentationKind: null` and source `mixed` for empty, curated and logical dynamic
Collections alike. Each member uses its own Type's released hints immediately. An explicitly selected kind supplies
Collection presentation with source `owner`; it does not replace member Types or hints. Neither read nor selection
waits for member enumeration, automatic derivation, per-viewer audience evidence, Kind preparation or kind
currentness. No dominant Type is inferred from member counts, previews or complete populations. Real Collection
and member disclosure and authorization, explicit Type/catalogue publication and independent cover readiness retain
their existing contracts.

The public directory matches this accepted explicit kind directly. Its `mixed` choice means an unset
`presentationKind`; it is distinct from omitting the kind filter, and neither value is derived from membership.

Private [Collection archive recovery](archive-collection-recovery.md) now exposes an explicit receiving
choice through the native create command. Mixed stays the default; archived or alternative Type IDs require current
admission and deliberate review. Recovery binds the chosen current release digest and original canonical create
operands to its immutable confirmation. A changed release refuses a new create; an accepted receipt replays without
readmitting its historical choice. Later Type disappearance retains the stored override and existing fallback.
Archived raw identifiers remain evidence, alternatives are new choices, and `fullRestoration:false` remains explicit.

## FULL member key fact values

A FULL member can carry `facts` beside `subject`. The [released Type](../../../packages/definitions/docs/presentation.md#type-list-presentation)
selects up to four properties with up to three values each. Keep the [native Fact](../../../services/kernel/src/search/hits.ts)
shape. An item retains its ID and labels. A time keeps [calendar precision](../../../packages/filter/src/calendar-date.ts).
A quantity carries an amount string and its unit. A code preserves its supplied value.

An omitted field supplies no evidence. An empty map means no visible facts. A concealed or denied Subject
has no sibling facts. If requested facts cannot be verified, report unavailable (503). Never fill gaps
with browser requests for individual rows.

[Library](../../../services/kernel/src/library/collection-list-facts.ts) sends at most 100 original IDs
to [Semantic](../../../services/kernel/src/semantic/list-presentation.ts) through
[`readListPresentationFacts`](../../../services/kernel/src/semantic/copy-work-application.ts).
The result is keyed by original. Compare the returned terminal ID with the current member before
projection. Semantic checks original, terminal, source and related-item access and field and tuple
fences. Library rechecks membership after foreign reads. Charge all enrichment against the existing
raw key and source budgets.

## Presentation draft review

Decision: saved and draft presentation readings use flat sections with shared comparison rows, a column rule at
wide widths and a horizontal separator when stacked; each correction control sits beside its comparison heading.
Long localized labels wrap without truncation, real covers retain their proportions, and saved precedes draft in
DOM and reading order. Opening the review focuses its heading; correction returns to the matching editor control,
and Close or Escape restores the opener. Returning to Save moves focus to the existing native Save control without
submitting or capturing a command.

## Existing-media Collection cover reference

Create/PATCH select optional `coverMediaId: string | null`; null clears the configured cover, absence preserves
on PATCH or defaults to no configured cover on create. This references only an existing available imported cover
under its original media subject/container. No Collection upload, container, claim or arbitrary-image picker is
delivered. Selection validates actual current editor/native media authority; Collection access grants no media
visibility, ownership or retention rights.

Use actual Content `checkMediaObject`/`checkMediaObjects` in `content/cover-reference.ts` as low-level reference
facts, plus `decideDownload` from `content/media.ts` with the real viewer Actor, Access, pool, trusted routeKey
and deadline in the native download context and the real trusted clock. Select an actual returned AVIF or WebP variant, never original.
Each read independently rechecks current media/container, tuple, source and variant rights. Release Collection
checkout before visiting a foreign media home and retain Collection final disclosure/currentness checks.

Selected read fields are optional `cover: CoverSummary | null` (the existing Semantic descriptor) and
`coverSource: 'owner' | 'member' | 'none' | 'pending'`. A chosen currently readable cover wins; otherwise use the
first current admitted member's authorized readable cover in actual member order. Skip members with no readable
image; do not use a cached hidden first row. Complete absence yields null/`none`; incomplete fallback search yields
null/`pending`, never fabricated empty. The authorized owner editor may receive its stored `coverMediaId`; public
reads disclose only an actually authorized descriptor. Never return storage keys, original URLs or external image
URLs, or invent source, credit, container or retention claims. The existing served-media ID+variant path owns bytes.

The Collection identity frame always renders from its own `cover` summary, including a placeholder when that
summary is absent, null, denied or pending. The client never derives it from the loaded first member or unrelated
hero art. It preserves the native `coverSource`, dimensions and rights; this frame contract adds no media producer,
selection scan or upload/claim API.

## Editor endpoints and delivery inventory

The [personal agent guide](../../../apps/web/public/agents/skills/rezics-collections/SKILL.md)
covers the same commands through MCP and CLI. The [Collection tools](../../../packages/client/src/agent/collections.ts)
use the installed client and keep owner discovery, saved rules and occurrence history on an explicitly selected
account. An occurrence edit retains the reviewed parent revision and exact anchor through a retry. A list
read before the edit checks the current audience without replacing that revision. Ordinary placements
supply the native audience guard directly. Review the original deletion receipt before restoring a list or placement.

Follow the [Collection routes](../../../services/kernel/src/library/collection-routes.ts) for closed
request schemas and the [generated client](../../../packages/client/src/kernel/http/kernel.d.ts) for
response types. The table uses paths relative to `/v1/collections`, with `{id}` for the parent
and `{member}` for one occurrence. Recheck current grants on every write, including idempotent replay.

| Action | Method and path | What to retain |
| --- | --- | --- |
| Create | `POST` on the directory | Supply title, visibility and optional description, presentation Type and cover. For a saved query include `membershipKind: 'dynamic'` and its rule. Read the created Collection from the 201 response. |
| Read metadata | `GET ?curatorAccountId=…` or `GET /{id}` | Compare the supplied kind and cover source in the directory or detail. |
| Edit metadata | `PATCH /{id}` | Supply the current numeric revision and changed fields. Omitted fields keep their values. |
| Add an occurrence | `POST /{id}/members` | Supply the typed `target`. Optional fields are `expectedVisibility`, `destination`, `note` and `after`. Send a reviewed private revision as a quoted `If-Match` value. Keep the member returned with 201. |
| Edit a note or chapter destination | `PATCH /{id}/members/{member}` | Send only `note` or only `destination` with the reviewed parent revision in `If-Match`. Null clears that field. Keep the member and any returned `Library-Collection-Revision`. |
| Reorder | `POST /{id}/members/{member}:move` | Supply `after` for a specific anchor and the reviewed parent revision in `If-Match`. Keep the member and returned `Library-Collection-Revision`. |
| Remove | `DELETE /{id}/members/{member}?revision=…` | The 204 response carries `Library-Collection-Member-Deletion-Id` and `Library-Collection-Member-Deletion-Revision`. |
| Undo removal | `POST /{id}/members/{member}:restore` | Send the same occurrence’s deletion headers as `deletionId` and numeric `revision`. |
| [Remove or transfer several](#batch-removal-and-cross-collection-move) | `POST /{id}/members:batchRemove` or `POST /{id}/members:move` | Send `revision` and `memberIds`. Keep each deletion receipt for removal. For transfer include `destinationCollectionId`, `destinationRevision` and `after`. Read both parents and the moved members. |
| [Edit a saved query](#dynamic-editor-boundary) | `GET /{id}/rule` and `PUT /{id}/rule` | Read privately. Submit the reviewed revision and rule fields. Check the returned Collection before opening its members. |

Compare the [native revision rules](../../../services/kernel/src/library/collection-mutation.md#native-collection-mutations)
with the [presentation](../../../services/kernel/test/library/collection-presentation-http.test.ts),
[transfer](../../../services/kernel/test/library/collection-batch-http.test.ts) and
[saved-rule cases](../../../services/kernel/test/library/collection-rules-http.test.ts).
A route alone cannot establish deployment, eligibility or complete public membership.

Limit titles to 200 Unicode scalar values, curated Summaries to 250, dynamic descriptions to 2,000
and occurrence notes to 1,000. Preserve whitespace and optional empty or null values. Flag overflow
and NUL before capturing a new command. Validate all staged text before the first write. Replay an
uncertain command from its original capture. Allow corrections without UTF-16 truncation.

Decision: Collection description and occurrence-note readers retain a focused collapsed disclosure through resize until deliberate blur remeasures its need; expanded text keeps its collapse action, and occurrence expansion remains parent-authoritative when controlled.

Curated drafts compare departure against the loaded edit baseline. Cancel and Back both offer Stay or Leave
when changes would be lost. An unchanged draft closes directly. Unresolved commands offer only Stay, and
confirmed saves clear loss guidance even if refresh fails.

Item details can open an admitted edit on the same occurrence. A page move addresses the chosen occurrence
directly, even when it crosses another copy of that work. Review names its old and new positions on this page.
Cancel returns to the original occurrence. After saving, return to the edited occurrence on a refreshed page
only when it is still disclosed. Public view shows the current anonymous page in its original list order.
Keep private viewer facts, undisclosed members, owner counts and command controls outside that view.

A confirmed save closes the editor. The result belongs to that visit and the matching refreshed
Collection. A refresh failure leaves the confirmed outcomes visible and offers a read-only retry.
The retry cannot resubmit an accepted operation. Opening another edit, changing readers or receiving
a different page retires the previous review.

A definitive revision conflict keeps the remaining draft and reads a current owner basis separately.
An explicit re-review applies only unconfirmed intent to that accepted basis and shows a fresh plan
before Save. Never reissue confirmed effects.

After a lost response, replay only the original captured request under current admission. A refused
retry or a newer page cannot establish the earlier outcome. Keep later changes paused and preserve
the original retry until a receipt or definitive revision conflict resolves that command.

### Selected-publication recovery

After an uncertain selected-publication response, retain the exact request, source revision and review selection
until verified completion; a refused retry or source reload cannot authorize a replacement intent.
The review retains the dispatched title, description and unique canonical subject labels, in the native
selected-set producer's lexical ID order. It is private review context, never evidence of the active public
generation. Curated occurrences and notes require their own snapshot integration; they cannot use selected-set
publication, whose contract deliberately excludes them. A verified completion must return the requested
Collection with exactly the source revision plus one, COMPLETE generation and exact selected count.
Review is local to the current owner/address lifetime. It performs no additional native reads or writes and
retains at most 100 selected summaries from one loaded page, independently of account/history growth.

### Batch removal and cross-Collection move

`memberIds` contains 1–100 distinct occurrence IDs for either batch command. Batch remove uses current
native parent CAS in one atomic owning-partition command. A foreign or missing member returns 404 with no effects;
stale revision returns 409. Preserve exact 720-hour retained deletion, Undo and source-count semantics. Keep the deletion receipt for each removed occurrence and surface failures.

Batch move requires two distinct live curated Collections of the **same curator**, hence the same owning route.
Authorize both current updates and compare both revisions. Preserve member IDs, notes, `addedAt` and selected source
relative order regardless of request ID order. Place the block after the destination occurrence `after`, or first
when `after: null`. Respect the destination 5,000-occurrence cap and existing ordinal/respace constraints.
One same-partition transaction owns both sides; no cross-home join/write. Cross-curator transfer returns explicit
409 unsupported. This is neither same-Collection reorder nor silent copy+delete. Copy no scopes or grants.
The editor offers first position or after a paged destination occurrence and keeps that anchor through Save;
cross-curator transfer uses the explicit `collection_move_unsupported` result.
Source/destination visibility-dependent membership, counts, public listing and fact generation effects change
exactly once through actual native producers; rollback and receipt replay leave no partial or repeated transfer.

### Dynamic editor boundary

Dynamic rules use shared `FilterDocument` and its admitted sort, never another Boolean language. Logical
Everything/state/Liked identities and rules stay immutable; member edit commands return 409
`dynamic_membership_immutable`. A saved dynamic ID is an ordinary created Collection, never a rewritten built-in.
Its rule is visible only to an authorized owner/editor, never in public DTOs or URLs.

Rule create/update require native current family scopes/gates, admitted indexed plans, complete dependencies,
bounded retained preparation and current disclosure. Public membership requires explicit complete Publication and
current subject disclosure; never evaluate curator-private facts for public readers. Pending/unbuilt dynamic
sources cannot report exact counts as zero. Existing dynamic DTO count omissions remain in force.
Use the [native source and publication contract](../../../services/kernel/src/library/collections.md#publication-and-member-reads)
for execution and member pages. Web reports unavailable when a required provider is absent.
Never invent success, occurrence IDs, counts or times. A Library state ID without profile and state set stays unsaved with correction.
Decision: Save query transfers an admitted filter and displayed type through a one-use browser-memory handoff bound
to the initiating viewer, with `id` order; private predicates never enter the destination URL, browser storage or
shared hydration. Text, resource and non-`id` sort selections stay on the source with an explanation; reload discards
the handoff and shows guidance. New handoffs use the current release; reopened rules retain their accepted release,
and explicit edits are readmitted under the current release with the draft kept on incompatibility.
The create/reopen journey is `/library/rules/new` and `/collections/$id/rule`. The existing editor reviews title and
rule before private create; confirmed creation offers members and rule destinations. Web stories use recorded GET
rule/release data; any Saved state backed by a local write response is labeled an illustration because native member
execution remains Commerce-owned. Built-in identities have no rule editor.
