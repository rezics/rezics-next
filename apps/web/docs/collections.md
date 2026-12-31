# Browsing and editing Collections

Use [Collection presentation](../../../docs/capabilities/library/collection-presentation.md) for the cross-service contract and
[the Web workbench](../src/library/collections/editor/README.md#collection-authoring-workbench) for the current interaction.
These request counts distinguish a public page from its personal state and subsequent edits.

Use the [Web cost units](../README.md#cost) for outbound requests and size limits. Paths here start in `apps/web` unless they name another workspace.

## Collection page

Request `GET /v1/collections/<id>?view=FULL` and `GET /v1/collections/<id>/members?view=FULL` together. Their responses include the curator
and member Subjects. Each pair costs 2 K, 0 R and 0 A for at most 100 members, with no per-member calls.
The public render uses 0 D. A private read uses its own session credential, at most 1 D.
`tests/library-collection-cost.test.ts` varies member counts.

## Collection hydration and metadata

A signed-in reader can request private curator status after hydration. This adds at most one Collection
read and one members page. A public visitor who is signed in and is not the curator may also need the
[follow read](settings.md#follow-controls). None of these costs grow with total Collection size.

- **Growth check:** `tests/library-collection-cost.test.ts` bounds the page reads at increasing member counts; `tests/collection-seo.test.ts` checks the rendered metadata and cursor indexing.

## Dynamic Collection page

- **Touches:** One Collection read and one members page read per document for dynamic and curated Collections with 0, 20 and 100 members; a preparing answer adds at most 3 rereads.
- **Bound:** Two kernel requests per document plus at most 3 rereads, at most the page size of members, whatever the Collection's size.
- **Growth check:** `collection-dynamic.test.ts`, "one Collection read and one members read per document for dynamic and curated Collections with 0, 20 and 100 members; a preparing answer adds at most 3 rereads", counting fake kernel requests.

## Collection members filter

- **Touches:** One `GET /v1/collections/{collectionId}/members` per page view and per filter change, with the admitted filter added; tag suggestions use the existing suggestion read, one per typed query after the debounce.
- **Bound:** One members read per page of at most the page size, whatever the number of members or filters; at most 3 rereads while preparing.
- **Growth check:** `tests/collection-filters.test.ts`: `one members read per filter change and per page, with 0, 20 and 100 members on the page and 0, 1 and 2 filters`

## My collections and following

- **Touches:** Each page reads one signed-in session and one `GET /v1/collections?curatorAccountId=…&view=FULL` or
  `GET /v1/follows?view=FULL`; unfollow sends one `DELETE /v1/follows/<targetId>` with an idempotency key. Labels are
  embedded in the list response.
- **Bound:** Each page uses 1 K, 1 D, 0 R and 0 A and returns at most 100 entries. Unfollow uses at most 1 K and 1 D;
  no page does one read per collection or followed target.
- **Growth check:** `tests/library-mine-cost.test.ts`: `my collections and following stay within their bound as list size grows`

## Collection browse and editor

Curated and dynamic Collection descriptions use a measured four-line preview and the note reader's explicit, focus-retaining expand/collapse pattern; short text needs no control, and expansion preserves the complete plain text locally without reads or writes.

The existing Library Collections route composes `CollectionBrowseRow` or `CollectionPreview`, the shared Library
navigation, and a compact toolbar. Each row has one Open action and the disclosed native total. Genuine built-ins
come from the owner list. Keep pin management collapsed and use the single shell query field for search.

The Collection page uses shared `ListRow` members and an owner-only menu Edit action. At rest, member selection,
reorder buttons, note inputs and removal controls are absent. Editing is a local draft, including details, loaded
occurrence order, notes and selection removal; Cancel discards it without writes. Note drafts stay keyed by occurrence
ID, so duplicate subjects and opening another note do not replace unfinished text. During a partial save, each
accepted per-member PATCH stays marked on its occurrence so the curator can see which note was saved. Keyboard
buttons accompany drag handles. Later pages cannot move their first loaded anchor or claim the Collection's first
position. Save retains the numeric metadata revision and stable
per-operation idempotency keys; an unavailable retry reuses the captured command. Current native member operations
are independent: saving stops at the first refusal or transport failure and reports earlier accepted changes. A
revision conflict retains the draft until explicit reload. No atomic bulk success or exact Undo is claimed for
current per-member commands.

The presentation selector offers Mixed immediately when no explicit released Type is selected; clearing an
explicit Type returns to Mixed. Each member retains its own Type and hints, including while cover readiness is
pending. The automatic cover label and the native metadata revision and idempotency commands remain independent.

Member images use their own actual Type and the exact fallback in
[Collection presentation](../../../docs/capabilities/library/collection-presentation.md), then existing valid release `coverRatio` hints.
No new release fields are cast into existence. Rows consume supplied member facts through the released Type's
key-fact configuration; absent or unavailable context remains explicit. Supplied notes have a bounded inline preview
and a complete independent Inspect view. Public and private disclosure, hidden subject concealment, cursor
bounds, session credentials and private no-store responses retain their existing authorities. Visitor totals stay
unknown on filtered or partial pages; an unfiltered complete page can disclose its admitted visible size. Owner and
browse totals retain the native total rather than the preview/page length.

### Producer boundaries

Use the native declarations and generated Client for each control. The [presentation contract](../../../docs/capabilities/library/collection-presentation.md)
owns the current producer requirements. Earlier handoff assumptions are [recorded separately](evidence.md#collection-producers).

- A preview can use up to three admitted summaries in native order. A missing preview cannot trigger member
  or detail requests for each Collection. Use admitted media for covers. Never infer a type from the first page.
- For [batch removal and transfer](../../../docs/capabilities/library/collection-editor.md#batch-removal-and-cross-collection-move),
  use distinct occurrence IDs, current parent revisions and same-curator authorization. Copying a member
  and deleting its source loses the original identity.
- Built-in rules remain immutable. Change the current view through Filters. A [saved dynamic rule](../../../docs/capabilities/library/collection-presentation.md#saved-dynamic-rule)
  uses its own command. Dynamic results have no manual member editor.
- A personal pin, public follow or copied link supplies no Collection Like or Report authority.

Selected occurrence removal is confirmed at Save with the occurrence count and retained Undo window. The native
batch command consumes the loaded parent revision before any other draft write; a rejected selection cannot save
metadata or another edit. A removal-only save sends no metadata PATCH. Other draft edits remain independent writes
after successful removal, and each returned deletion episode has its own exact Undo action.

## Collection editing

- **Touches:** One session read, then one kernel write: `POST /v1/collections`, `PATCH` or `DELETE
  /v1/collections/<id>?revision=…`, `POST …/members/<memberId>:move`, `PATCH` or `DELETE …/members/<memberId>`, or
  `PUT`/`DELETE /v1/follows/<id>`. A move sends only the member and its `after` neighbour and never reads the member
  list. The collection page of a signed-in person who is not the curator of a public or unlisted collection adds one
  `GET /v1/follows/<id>?view=FULL` after its own two reads, with the session credential it already holds.
- **Bound:** 1 D, 1 K, 0 R and 0 A for each change, independent of the collection's size. The follow state is one more
  kernel read. The curator's collection loader has none; its browser control reads the own edge separately.
- **Growth check:** `tests/library-collection-editing-cost.test.ts`: `collection editing stays within its bound as the collection grows`

## Collection browse and editor costs

- **Touches:** Existing owner Collection page and pins reads; inner metadata and one FULL members page, cached
  definitions for labels/ratios, plus existing follow state where applicable. Preview and cover rendering cause no
  added kernel detail reads.
- **Bound:** Existing cursor pages cap at 100; preview presenters render at most three supplied members. An editor
  draft contains at most one loaded page, never all pages. A save plan has at most 299 independently receipted
  operations, derived from 100 removals + 100 note writes + 99 moves. Every member command seeks by the full
  Collection and occurrence IDs and stops on failure. No account scan, cross-Collection fanout or new physical
  allowance.
- **Growth check:** The focused regression records one owner-list request at 1/8/100 Collections, two public inner
  reads with withheld partial/filtered totals, and stops finite mutation plans on a refused or thrown write. The note
  regression plans 100 note writes and 99 moves from one 100-occurrence page and rejects more than 299 composed
  commands. Native privacy, workload and lifecycle checks measure separate service behavior.

## Review fixtures

The four-versus-five defect was a fake-route collision: `collection-filters.ts` intercepted the recorded Collection's
unfiltered members request with five unrelated filter fixtures while the recorded header correctly held four.
Filter stories now use a separate Collection with its own matching five-member header. The original recording and
its four members are unchanged. The duplicate-occurrence story independently has five occurrences and a total of
five. Collection detail fake routes now match their exact Collection so dynamic and other Collection stories can
reach their own handlers. Stateful editor fakes exercise only existing metadata/note/reorder/removal commands,
including receipt replay, pending, failure and conflict, without pretending to prove native authorization.

Use [the Collection stories](../README.md#collection-stories) for the shared phone and desktop review IDs.

[Edit a populated collection](https://storybook.rezics.dev/?path=/story/patterns-collection-editor--details)
in the same shell as the [owner’s visit](https://storybook.rezics.dev/?path=/story/pages-library-collection--signed-in).
Save the draft to return to the changed collection. The [owner browse-route interaction](https://storybook.rezics.dev/?path=/story/patterns-collection-editor--owner-edit)
opens through the Collection route and AppShell. The [Collection Editor stories](../src/stories/library/collections/collection-editor.stories.tsx)
include the workbench and add-occurrence outcomes under one catalogue entry.

`Lists/Collections/Collection Page` uses the live Collection components. Menu Edit, keyboard
reorder, selection, note, Save, Cancel and shared filter opening use real play interactions. Dynamic Rule demonstrates
the current immutable built-in and its actual view filter.
`tests/collection-browse-editor.test.ts` is the focused stack-free presenter/fake regression, including native-total
preservation, fixture isolation, hidden notes, finite selection, Cancel draft isolation, first-failure accounting and
constant read counts.
