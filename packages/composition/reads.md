# Plan and budget page reads

[Composition](README.md)

A composition document names [components](components.md). The registry supplies their read functions.
The planner groups equivalent requests and checks the page budget. The [Kernel executor](../../services/kernel/src/presentation/reads.ts)
validates and dispatches the admitted requests.

## Read planning

A component may supply `read(props, page)`. It returns a [`PageRead`](src/registry.ts) or `null`.
The function belongs to the registry and stays outside the generated JSON schema.
The minimum `PageContext` is `{ subject: string | null }`. The host can also supply an account, selected
Context, review query, literary review preview, thread sort, node continuation or credit stream.

| Descriptor                                             | Source and parameters                                                                                                                                                       |
| ------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `subject`                                              | `GET /v1/subjects/{id}` with the selected Context when present.                                                                                                             |
| `search`                                               | `POST /v1/subjects:search` with the page filter, sort and limit. Geographic searches carry the shared criteria. The executor forwards an admitted cursor.                   |
| `links`, `relations`                                   | `GET /v1/subjects/{id}/links` or `/relations`. Bind the property, selected Context, optional filter and Type, limit and continuation.                                       |
| `relatedWorks`                                         | One Subject, optional Context, preview mode, limit and optional continuation. See [related works](src/related-works.ts).                                                    |
| `collections`, `reactions`                             | Public Collections or reaction totals at `/v1/subjects/{id}` with the matching suffix. Only the Collection list takes a limit.                                              |
| `subjectThreads`                                       | `GET /v1/subjects/{id}/threads` with the admitted place and discussion or review kind. Keep the review query, sort and cursor attached to that stream.                      |
| `members`                                              | Collection, Everything or state source with ID sort, limit, optional filter and continuation. Resolve viewer-self sources before issuing a FULL Collection members request. |
| `account`                                              | `GET /v1/accounts?handle=…` for the public identity of the page account.                                                                                                    |
| `accountThreads`, `accountPosts`, `accountCollections` | `GET /v1/accounts/{id}/threads`, `/posts` or `/collections` with the configured limit. Threads select discussion or review. Collections use BASIC.                          |
| `bookFeed`, `bookEditorial`                            | Zone page reads with [list tabs and Work filters](#list-tabs-and-work-filters).                                                                                             |
| `eventTimeline`                                        | Zone page read with a fixed source and [calendar or story scope](#event-timelines).                                                                                         |

Use the [Web continuation rules](../../apps/web/src/features/pages/lists.md#composed-member-continuation)
for member identity and completion. Retain original statuses, opaque cursors and independent failure
signals when several components share the page.

`SubjectList` is the inverse `links` read of its `property` and `limit`, the same read `RelationGroups` uses.
`TypeList` intersects its type restriction with the configured public predicate and is independent of `page.subject`.
`planReads(registry, document, page)` accepts a valid document and returns `{ reads, nodes }`. It visits each parent
before its children in registry slot order. Only the active child of each `ListTabs` group participates.
Descriptors with equal RFC 8785 canonical JSON share a read. `reads` assigns `r0`, `r1`, … in order of first use.
`nodes` maps each participating node ID to its key. Planning neither changes the document nor executes reads.

### List tabs and Work filters

Each of at most 16 independent `ListTabs` groups declares 2–8 direct children. Use non-geographic
`TypeList` children with one or more admitted types, or `BookFeed` children. Validate every declaration
against the release, including inactive choices. Keep every label in the selected document and plan only
the active child of each group. A group needs no Work list unless it includes a feed.

A feed references a standalone, non-geographic `schema:Book`-only list on the same page.
The reference must resolve even when the feed is inactive. `bookFeedFilter` uses the source list's full selected
predicate. Feed previews have no continuation. `BookEditorial` entries preserve authored order. Scheduled entries
share one UTC calendar across the page. The server selects a daily candidate and authorizes the targets.

`selectListPage(document, selection)` returns a copy. The optional `tabs` map binds group IDs to child IDs.
The optional `filters` array admits up to 16 exact selections. Each names an active, non-geographic
`schema:Book`-only list by `node`, a `property` of `schema:keywords` or `schema:genre`, and the `scheme`
and `concept` UUIDs.

The optional `characterBands` map selects one to five distinct [character ranges](../filter/src/book-character-bands.ts)
per list on up to 16 active Work lists. Omit a node for **Any**. An empty map or array is invalid.
All five ranges together require a recorded count. A missing count can still appear under **Any**.

```json
{ "tabs": { "shelves": "all" }, "characterBands": { "all": ["100k-200k", "500k-1m"] } }
```

Keep the configured type, predicate and ordering. AND the exact terms and one group of ranges
with the fixed predicate. The ranges within that group combine with OR in display order.
Each range consumes one of the 32 leaves, including the mandatory type in the total.
The caller must still enforce the current definition release and source access. See [Books discovery](../../docs/capabilities/catalogue/book-discovery-queries.md#a-bounded-native-page).

### Event timelines

Only a configured Zone can execute the [EventTimeline descriptor](src/event-timeline.ts).
It occupies the page's only native list position, including inside structural slots. The
descriptor contains `kind: "eventTimeline"`, `source`, `scope` and `limit` (1–20). Charge
the requested limit. `source: "scope"` requires one or more saved filters. The alternative
`"collection"` requires exactly one Zone mount. The descriptor carries no mount identifiers.

The owner fixes a calendar or a story Work and progress ceiling, an optional Context and
up to six required relations. Parse only `selection.events` on a timeline. Use
`eventCriteriaFor(scope, selection)` to combine these constraints, enforce the axis and
ceiling and validate each relation. Carry text separately in Search. A missing selection
means the first story unit or an unbounded calendar. See [authoring](../../docs/capabilities/zones/configuration.md#add-an-event-timeline)
and [continuations](../../docs/capabilities/zones/reading.md#event-timelines).

### Asset discovery

A configured Zone can give one active, paged `rezics:CreativeAsset` TypeList a
`discovery: { kind: "asset", categories }` property. The list uses native `name` or `collections`
order and returns up to 12 assets. It is the only native list on that page. Each of up to 48
categories has an `id`, localized `title` and optional `parent`. A path has at most four levels.
A category matches any of its specified `kinds` and any of its specified `subtypes`. An omitted
condition is unrestricted. A category also contains the matches of its descendants. A group
without a condition needs children.

`selection.asset.node` chooses that active list. All other fields are optional.

| Field | Selection |
| --- | --- |
| `query` | Up to 80 characters matched as a case-insensitive NFKC substring of the current asset title, description or visible creator name |
| `category` | One category ID in this list |
| `author` | One visible creator Subject ID |
| `channel` | One supported tool Subject ID |
| `compatibleWith` | One target `id` with an optional exact `versionConstraint` on that statement |
| `formats`, `licenses` | Up to eight distinct values each, at most 120 characters per value |
| `sort` | Native `name` or `collections` order |

Dimensions combine with AND, choices within each array with OR. One admitted version must
satisfy every tool, compatibility, format and license condition. An admitted file on that
version may supply the format. The license is the version's declared name. It grants no access.
The original list predicate, native Zone sources and their current authorization still apply.

The ordinary `reads[key].body.subjects` contains one row per canonical asset. Its `asset` field
identifies the visible authors and, when available, the exact matching version, file and facts.
`body.assetFacets` groups `categories`, `channels`, `compatibility`, `formats`, `licenses` and
`authors`. Each menu applies the other dimensions and counts each asset once per choice.
Only a complete population supplies `total` and bucket `count`. Uncounted choices are positive
evidence on the current window. The native page reserves each authored category and up to
12 entries per other menu. `truncated` identifies clipped menus, with selected choices first.
See the [native evidence and continuation contract](../../services/kernel/src/zones/README.md#asset-discovery).

### Read and output limits

The planner enforces 16 distinct reads and 128 output slots per page, including account reads. A null subject
has no subject-specific reads. Publication plans with the placeholder subject and account
(`{ id: '00000000-0000-8000-8000-000000000000', handle: 'placeholder' }`). The growth check covers 1, 16 and
200 data nodes planning 1, 16 and 1 reads, and refuses 17 distinct reads.

Publication matches canonical reads to fixed nodes or to groups that offer them. Each group can contribute
at most one distinct read. Considering more expensive reads first and moving an earlier match when possible
finds the maximum slot cost and distinct count without enumerating combinations. Planning rechecks the limits
after selection because a refinement or continuation can separate formerly shared reads.

`readCost` charges one slot for an identity or reaction and the result limit for ordinary lists. Shared
descriptors count once. A review or chapter costs an additional slot for its work. This includes both the
opening chapter for New Serials and the current chapter for Updated. A guide charges for its works and exact chapter targets. A featured
work with a Collection link costs two slots. A themed Collection costs one slot plus six ordered occurrences,
including repeated works. A daily schedule reserves one slot regardless of its number of dates.

## Dependent document bodies

`documentRead(document, subject, availableProperties, context?)` is the closed internal descriptor
`{ kind: 'documents', id, context?, properties }`. `Statements` selects its named properties;
`Summary` selects `schema:abstract`; `MoreStatements` adds the other properties in the already disclosed subject observation.
The optional Context stays bound to the same selected subject observation; it never falls back to Global.
After that one bounded subject observation, `pageDocumentReferences` selects the same best rank
and reader/original language as the generic renderer, with at most one reference per property and
the smallest statement UUID breaking a tie within the selected rank and language. The executor admits the entire effective
plan before reading bodies or other planned lists. Its published maximum is fifteen distinct
bodies (`MAX_PAGE_DOCUMENTS`): one subject operation plus fifteen `document.get` operations exhausts
sixteen native reads. Account probes, redirect hops, final selected-Context guards and other reads reduce that allowance.
The final guard reserves its native read and slot; each body costs one of the same 128 requested slots.
A configuration whose currently selected values exceed either remaining allowance is rejected
with `/reads: out_of_range`; values are never truncated to fit or selected from subject history.
The aggregate invokes `GET /v1/documents/{id}` in process and retains its complete existing
`document` representation in `reads[key].body.documents[candidateId]`, beside the unchanged subject
references. Admission requires exact id, subject, candidate, language and canonical SHA-256 digest,
`availability: available`, the owner's 2 MiB canonical byte cap and `@rezics/document` validation.
That byte cap also bounds the possible JSON node count and depth; the document validator owns
profile and traversal validity. At most 30 MiB of canonical bodies fit before other reads reduce the allowance.
Missing, erased or currently undisclosed bodies are absent. Other owner failures retain their
status. Every request releases its native owner connection and admission slot before a dependent
read. Actor, request deadline, cancellation and merged session follow the standalone operations.
Bodies have request-local lifetime; aggregate and SSR responses are `private, no-store`.

Check [deduplication and bindings](test/reads.test.ts), [Context propagation](test/context-reads.test.ts),
[budget boundaries](test/budget.test.ts), [list selections](test/list-selection.test.ts)
and [dependent documents](test/documents.test.ts).
