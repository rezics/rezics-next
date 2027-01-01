# Choose a component and its data

[Composition](README.md)

Start with [the registry](src/registry.ts). Match the component’s closed props and slots,
then check its [read cost](reads.md#read-and-output-limits). The host supplies subject actions
and viewer-specific content. Never infer authorization from a node’s presence.

## Platform registry

`platformRegistry` contains layout and data components. Root props are
`{ appearance?: Appearance }`. The closed `APPEARANCE` set includes
`density` (`compact` or `comfortable`), `radius` (`sm`, `md` or `lg`), `surface`
(`flat` or `cards`), `cover` (`portrait`, `square` or `landscape`) and `headingScale` (`md`
or `lg`). Every token is optional. Colours and type faces are not tokens; pages share the
REZICS visual language.

| Component            | Props                                                                                                                                                                                    | Slots          |
| -------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------- |
| `Stack`              | `gap`: `sm`, `md` or `lg`                                                                                                                                                                | `children`     |
| `Section`            | Localized `title` (120), optional `moreRoute` (plain text, 255)                                                                                                                          | `children`     |
| `Columns`            | `split`: `even`, `start` or `end`                                                                                                                                                        | `start`, `end` |
| `Heading`            | `text` (localized text, 200), `level`: 1, 2, 3 or 4                                                                                                                                      |                |
| `Text`               | `text` (localized text, 2,000)                                                                                                                                                           |                |
| `Slot`               | `name`: one of `SLOT_NAMES`                                                                                                                                                              | `children`     |
| `SubjectHeader`      | none                                                                                                                                                                                     |                |
| `Statements`         | `properties`: 1–32 unique `curie()` values                                                                                                                                               |                |
| `MoreStatements`     | none                                                                                                                                                                                     |                |
| `SubjectList`        | `title` (localized text, 120), `property`: `curie()`, `limit`: integer 1–24, optional `paged`                                                                                            |                |
| `RelatedWorks`       | `limit` 1–12, optional `paged`                                                                                                                                                           |                |
| `RelationGroups`     | `property` CURIE, `limit` 1–24, optional localized `title` (120), `filter` Subject UUID, `type` CURIE and `paged`                                                                        |                |
| `OutgoingRelations`  | `property` CURIE, `limit` 1–24, optional localized `title` (120), `filter` Subject UUID, `type` CURIE and `paged`                                                                        |                |
| `Cover`              | none                                                                                                                                                                                     |                |
| `Summary`            | none                                                                                                                                                                                     |                |
| `Appearances`        | optional `direction`: `forward` or `inverse`, `property`, optional `filter`, optional `type`, `limit`: integer 1–24, optional `paged`                                                    |                |
| `Credits`            | `property`, `limit` 1–24, optional `direction` (`forward` or `inverse`), `filter`, `type`, localized `title` (120) and `paged`                                                           |                |
| `RatingSummary`      | none                                                                                                                                                                                     |                |
| `ThreadList`         | Optional `paged`                                                                                                                                                                         |                |
| `ReviewList`         | Optional `paged`                                                                                                                                                                         |                |
| `Sources`            | none                                                                                                                                                                                     |                |
| `CollectionList`     | `title` (localized text, 120), `limit`: integer 1–6, optional `paged`                                                                                                                    |                |
| `ReactionSummary`    | none                                                                                                                                                                                     |                |
| `AccountIdentity`    | none                                                                                                                                                                                     |                |
| `AccountThreads`     | `threadKind`: `discussion` or `review`, `limit`: integer 1–20, optional `paged`                                                                                                          |                |
| `AccountPosts`       | `limit`: integer 1–20, optional `paged`                                                                                                                                                  |                |
| `AccountCollections` | `limit`: integer 1–24, optional `paged`                                                                                                                                                  |                |
| `SearchBox`          | `placeholder` (localized text, 80)                                                                                                                                                       |                |
| `LinkGrid`           | `links`: 1–12 `{ label: localized text (60), href: href() }` entries                                                                                                                     |                |
| `Members`            | Localized `title` (120), `source`, `limit` 1–24, optional `filter` (plain text, 8,192) and `paged`                                                                                       |                |
| `ListTabs`           | Localized `title` (120) and `active`, the ID of a direct non-geographic `TypeList` or [eligible `BookFeed`](reads.md#list-tabs-and-work-filters)                                                 | 2–8 `children` |
| `BookFeed`           | Localized `title` (120), `source` work list ID, `order` and `limit` (1–12)                                                                                                               |                |
| `BookEditorial`      | `section` and ordered `entries` with stable IDs, target IDs and localized notes                                                                                                          |                |
| `EventTimeline`      | Optional localized `title` (120), `source` (`scope` or `collection`), fixed [calendar or story scope](reads.md#event-timelines) and `limit` (1–20). Configured Zones only.                    |                |
| `TypeList`           | Localized `title` (120), 1–8 unique CURIEs in `types`, `sort` (`name`, `collections` or `distance`), `limit` 1–24, optional `geo`, `filter`, localized `statisticLabel` (40) and `paged` |                |

A `Members` source selects `{ kind: 'collection', id }`, `{ kind: 'everything' }` or
`{ kind: 'state', profileId, stateSetId, stateId }`. Supply a canonical UUID for the Collection
or plain text up to 64 characters per state identifier. The members endpoint admits the filter.
Paged Members and Type lists clamp an otherwise valid limit to 12. For the complete wire format
see the [generated schema](schema/composition-v1.schema.json).

`SLOT_NAMES` is `header`, `hero`, `entity`, `aside`, `footer`, `actions` and `personal`. The
host site fills the `actions` slot with its controls for the page subject, before any children
the template puts there. It fills the `personal` slot with content for the signed-in viewer,
before any children the template puts there; page reads are the same for every viewer, so the
kernel cannot fill it. Without that content the `personal` slot renders nothing, children
included. `Slot` is the platform's rendering; reviewed first-party Zone code may wrap or
replace it.

### Account targets

An account is part of the page target, as the subject is. The page context is `{ subject, account }`, where `account`
is `{ id, handle }` or absent. `AccountIdentity` reads the public profile of the page account; `AccountThreads`,
`AccountPosts` and `AccountCollections` read its lists. None of them names a handle, an id or a continuation cursor, so
one template serves every account: an agent page at `/@handle` is a subject page, and a published template is
immutable. A reader follows a list's `next` through its standalone route. Every account component reads nothing
when the page has no account. An account whose agent is a graph subject takes that subject's type template, verified or
not; an account without one takes the `schema:Organization` template for an organization and the `schema:Person`
template for a person. An automated account without a named subject uses `schema:SoftwareApplication`; its public
identity supplies `automated` and `operatorId`.
Threads and replies return at most 20 entries per page; collections return at most 24 entries and always use the
standalone BASIC view. The configured limit is the component's page-read cost; identity costs one.

The website's bare account continuation cursor requires exactly one distinct planned account-list descriptor.
Identical descriptors share a continuation read. With no account list or several distinct descriptors, continuation
is unavailable before any standalone list request; document order never selects its target. Other page reads remain intact.
Account post rows address the selected post with a localized canonical thread URL and `?post=<post-id>#post-<post-id>`;
the existing thread reader owns resolving that locator across post pages and preserving it through canonical redirects.

### Search, links and Subject targets

`SearchBox` and `LinkGrid` read nothing. A `LinkGrid` `href` starting with `/` is a site path
without the locale; the website renderer adds the locale.

`SubjectHeader`, `Statements`, `MoreStatements` and `SubjectList` read nothing when
`page.subject` is `null`. The first three otherwise read the page subject. `Statements` shows
the named properties; `MoreStatements` shows the subject's statements whose properties no
`Statements` node on the page names. `shownProperties(document)` lists those named properties
once, in document order. `SubjectList` reads subjects whose `property` statement points at the
page subject, in the property's declared order (series position, credit order, date, then name),
bounded by `limit`, with the route's exact or at-least count. `TypeList` reads subjects matching its
`types` on any page, sorted by name or by most public Collections first, and bounded by `limit`.
`RelationGroups` reads inverse links for its property, optional qualifier value and optional
holder type, including holder labels and the route's exact or at-least count. A page's
`RelationGroups` nodes are shown together: the website groups their items by the relation group
of each node's property, labels each item with the property's inverse label (a symmetric
property's own label), and gives each group the sum of its counts and a link to the paged
relations view for every property with more than the preview. `CollectionList`
reads public Collections and their exact total count. `ReactionSummary` reads the subject's
reaction totals without viewer-specific reaction data. These three components read nothing
when `page.subject` is `null`.

## Subject data components

The registry's data components cover every overview section with bounded previews. Components use
owner-supplied counts where available. Discussion and review lists have no count and preserve the
owner's opaque continuation, including on an empty page.

| Component         | Reads                                                                                    | Preview limit     |
| ----------------- | ---------------------------------------------------------------------------------------- | ----------------- |
| `SubjectHeader`   | The page subject, with its cover summary                                                 | —                 |
| `Cover`           | The page subject's cover summary; always renders, with the placeholder when it is `null` | —                 |
| `Summary`         | The subject's summary document in the reader's language, spoiler-safe                    | —                 |
| `Statements`      | The named properties                                                                     | 32 properties     |
| `RelationGroups`  | Inverse relations of one property, grouped with the page's other nodes by relation group | 12 per node       |
| `Appearances`     | Character appearances with role and cast (on a work); works with role (on a character)   | 12                |
| `Credits`         | Credits grouped by role in credit order (on a work); works by role (on a person)         | 12                |
| `RatingSummary`   | The headline population's aggregate, the viewer's Realm aggregates, imported scores      | 3 Realms          |
| `ReactionSummary` | The subject's public reaction totals                                                     | 1                 |
| `ThreadList`      | Current discussions in native last-activity order in the page's population               | 6 Global, 5 Realm |
| `ReviewList`      | Current reviews in native last-activity order in the page's population                   | 6 Global, 5 Realm |
| `CollectionList`  | Public collections containing the subject                                                | 6                 |
| `Sources`         | Cover credits, fact sources and external identifiers                                     | —                 |
| `MoreStatements`  | Facts no other component on the page shows                                               | —                 |

`Cover`, `Summary` and `Sources` read the page subject. `Appearances` and `Credits` take the
statements of one relation property in one of two directions. `inverse`, the default, is the
`links` read `RelationGroups` uses: the subjects whose `property` statement points at the page
subject, which is how a person's works and a character's appearances are found. `forward` uses the
native outbound `relations` stream for a work’s cast and staff. In a non-paged forward
`Credits` preview the Subject read already carries bounded native rows and counts.
Check the [descriptor](src/registry.ts) selected by direction and paging before applying a filter.

`RatingSummary` plans no composition read. `ThreadList` and `ReviewList` bind the existing Content
`subject_threads.list` operation with `kind: discussion` and `kind: review` respectively. The guarded
population selects the native place: Global Context's ID for Global, the selected Realm's ID for Realm.
Both normally request six Global entries or five Realm entries. When the page admits a
[literary review preview](src/page-context.ts), `ReviewList` requests three. `paged` enables
continuation without widening the window. No Subject means no read.
Content's current review kind and optional native vote citation remain authoritative; these lists do not
invent question, helpfulness or rating ordering. Original status, body and opaque `next` pass unchanged
through composition. All configured leaves share the existing 16-distinct-read/128-requested-slot budget.

Web consumes those aggregate leaves for overview and full views, with one public account batch for bylines.
It makes no supplemental Global thread request. A continuation addresses one current `paged:true` node,
retains native cursor admission (4,096 characters), and leaves other list streams unrequested (204).
Each group uses its own next/restart link and retains the selected Realm query parameter.
Failures and platform closure remain distinct from a successful empty page. A zero-item page with a continuation
invites continuation rather than claiming the subject has no posts. Creation uses a returned thread's actual board;
no default board or Realm association is inferred for an empty list.

A section whose read did not succeed says so and offers a retry; the rest of the page renders.

Full views use the same components with `paged: true`, which read one page and render a
continuation link.

The platform declares credit roles in reading order, with principal jobs ahead of general
contributors. The full forward contributor stream requests twelve rows to keep its multiple
detailed jobs together within the existing native limit. A forward preview reuses the Subject read. For a full directory consisting only of
paged Credits, [projectSubjectStreams](src/subject-streams.ts) keeps the role directory separate
from the reads. The executable document contains roles witnessed by the disclosed preview or
a positive relation count. A requested node or cursor preserves that role even when the
preview is empty. An unavailable preview leaves the directory intact.

`streams.entries` also offers configured roles supported by the current Type. A destination
describes a possible read. It supplies no evidence that someone holds that role. Inverse Works
directories use their own native reads. Never infer inverse membership from a forward count.

A directory that needs more than twelve
reads or 124 requested slots executes one stream. Publication accounts for the most expensive
alternative and the page planner binds the selected node before scheduling reads. The client
uses the same projected document and selected node. Selection leaves the stored profile intact.
The shared page budget remains 16 reads and 128 slots.

A data component never renders a value as an id. `Statements` and `MoreStatements` render
`media` values with `Cover`, `document` values with the document renderer, and item values as
linked labels; a datatype a component cannot render is left out of the reading view and shown
in Details.

The platform profile places `MoreStatements` in the Details view. The overview ends with
`Sources` and a link to Details; it never shows an unordered dump of remaining facts after the
header.

### Outgoing relations

`OutgoingRelations` is an inert component descriptor for one native `/relations` read. It accepts the same
property, optional filter/type, limit and paged selectors as relation groups. Paged relation descriptors request
at most 12 rows; continuation binds the native cursor to one current node and its selected Context. The existing
16-read and 128-slot admission limits apply to the complete document before dispatch.

Check [registry declarations](test/registry.test.ts), [structural slots](test/structural-slots.test.ts),
[actions](test/actions-slot.test.ts) and [outgoing relations](test/outgoing-relations.test.ts).
Use [the platform profile](profiles.md#platform-profile) to identify the consuming views.
