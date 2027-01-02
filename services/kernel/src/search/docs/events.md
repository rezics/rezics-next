# Event timelines

Use `POST /v1/subjects:search` with `representation: "events-v1"` for occurrences with their own
Subject identities. The operation requires the Search and advanced Search gates plus current
Subject read authority. Every returned type belongs to the active `schema:Event` family.
The [timeline contract](../../../../../packages/filter/src/event-search.ts) and
[transport schema](../event-schema.ts) define the choices and card limits.

## Calendar history

To find events intersecting 1620, add a topic, optionally select one Collection and request
a chronological page. Replace the example IDs with the installation's Concept and Collection.

```json
{
  "representation": "events-v1",
  "events": {
    "axis": "calendar",
    "range": { "gte": "1620", "lte": "1620" },
    "relations": [{ "property": "wdt:P921", "in": ["018f0000-0000-7000-8000-000000000001"] }]
  },
  "filter": { "collection": { "id": "018f0000-0000-7000-8000-000000000002" } },
  "languages": ["en"],
  "limit": 10
}
```

Either bound can be open. The [calendar matcher](../../../../../packages/filter/src/event-time.ts)
uses Gregorian years, months or days with astronomical year numbering. Year `0000` represents
1 BCE. A point covers its reported precision. A span covers the beginning of its start through
the end of its end. A publication in 1620 and correspondence from 1580 to 1620 both match.
Only `includeApproximate: true` includes a marked or uncertain date in a bounded range.
The recorded `before` and `after` expand by units of the recorded precision. A bare circa marker
adds no guessed radius. Omitting the range also includes approximate and undated calendar events.
Unsupported calendars and contradictory dates cannot prove a match.

## Story chronology

The work and the last completed episode, chapter or part are mandatory. This example shows
only events already revealed by part four, ordered by first disclosure.

```json
{
  "representation": "events-v1",
  "events": {
    "axis": "story",
    "work": "018f0000-0000-7000-8000-000000000003",
    "through": 4,
    "order": "reveal"
  }
}
```

One selected `rezics:storyWork` statement must carry the positive exact `rezics:revealAt` quantity.
An explicit `rezics:storyPosition` determines chronology when present. Otherwise an asserted
month-day and optional period supply it. Day keys and ordinal keys form separate ordered groups.
Reveal order compares progress first and chronology second. A missing chronological key sorts last
in either direction. Subject ID ascending resolves ties. A related Event, even in a citation,
must independently pass the same work and progress cutoff. A withheld, ambiguous or mixed story
does not enter calendar history. Search withholds a citation group when a cited Event fails that
cutoff. A relation marked with a nonzero or malformed spoiler level cannot supply a match or link.

## Selection and authority

- `text` uses the Subject analyzer over selected labels, aliases, adopted names and descriptions.
  `languages` selects display terms. Each card includes a name, selected date, disclosed relation
  labels, and bounded citations or links.
- Each entry in `events.relations` is required. Within an entry any ID in `in` suffices.
  A participant (`wdt:P710`) and role (`wdt:P3831`) must share a statement.
  Topics and event kinds can use a sealed public Concept scheme, optionally including descendants.
  A Zone's fixed clause and a visitor's clause remain distinct even for the same property.
- `events.contextId` selects a readable editorial Context. The effective release must declare
  every additional relation for Event. A local property cannot be used outside its own Context.
  Only local properties requested by the page or reader enter the selection and cards.
  [Semantic](../../semantic/selected-events.ts) supplies current selected statements, labels and
  disclosed reference targets. An unresolved read withholds the page.
- Omit `filter` to search the catalogue or set one exact Collection leaf. [Library](../../library/contract/ordered-collection.ts)
  proves canonical membership, including the original occurrence and current terminal.
  A Zone supplies one mounted Collection or its saved Scope membership callbacks. A missing or
  unproved source never broadens a result. Neither source metadata nor hidden counts enter the page.

## Order, cost and recovery

The [Global projection](../event-projection.ts) adds a single correlated interval or a work and
disclosure key to existing Subject documents. Build the Subject generation with
`event_format: 1`. The mixed discovery index omits this field. Index rows nominate candidates
only. The [reader](../event-search.ts) rechecks the active release, identity, current selection,
source authority, text and relation witnesses. The displayed `as_of` describes index freshness
for an indexed seek and request time for native ordering.

- The [default publication](../catalogue-properties.ts) enrolls both calendar endpoints,
  `wdt:P585`, `rezics:storyWork`, `wdt:P921`, `rezics:eventKind`, `wdt:P710` and the Book character
  count. The serving generation must be caught up. Every ordered seek opens the
  [Semantic publication proof](../../semantic/event-population.ts) for the four temporal keys and
  each indexed relation, then verifies the closure again with every raw ID, including rejected
  rows and lookahead. Negative text and qualifier roles rely on selected evidence.
  An explicit `KERNEL_SEARCH_CATALOGUE_PROPERTIES` list may omit Event properties. Insufficient
  coverage on opening selects native ordering. Lost coverage on continuation requires a restart.
- Global ordering can use one indexed keyset seek of 32 candidates per turn. A sparse window can carry
  up to one page of pending IDs in its encrypted continuation. Search reopens them on the next turn.
  A further authorized row proves a next page. Otherwise a short candidate seek proves exhaustion.
- A local Context can replace dates, text and relations. The [native inventory](../../semantic/event-population.sql)
  walks each active Event subtype with an indexed seek of at most 17 IDs ahead of disclosure.
  Each step merges at most 16 subtypes. The fixed-width type key is only an index hint, with
  full type equality required. The complete selected results determine the order.
  A Collection instead drives its own canonical range. At most 16 primary IDs
  enter each preparation step. A small complete source with a paid end probe can sort immediately.
  Larger sources use the [short-lived order store](../collection-visit-store.ts). Each build step
  commits the authorized ID, occurrence witness, sort bytes and frontier together. The store shares
  256 slots across visits, each capped at 64 MiB. Idle builds expire after five minutes and complete
  visits after fifteen. No title, statement text or permission is retained there.
- Search opens Semantic batches of at most 16 IDs and independently rechecks the result before
  disclosure. It checks up to 256 linked Events per capture, prioritizing all predicate targets.
  Concept membership probes use groups of at most 256 IDs. Matching precedes card truncation.
  Cards retain up to 64 relations and 32 sources. A page holds at most 20 events.
- A `200` response with `state: "preparing"` carries only the representation and a new `next`
  cursor. Repeat the same request with `cursor` set to that value. Ready pages contain `events`
  and `as_of`. Only a ready page with `next: null` ends the list. The cursor binds the reader,
  query, work, Context, source, release, identity and applicable index incarnation.
- Repeat a temporary readiness refusal on the same cursor after `Retry-After`. On
  `search_restart_required`, discard the visit and begin at the first page. A changed source or
  reader needs fresh authorization. Because any off-page target can change a match or disclose a
  different relation, the current change barrier conservatively restarts on a Semantic Subject
  or statement change during a visit, including changes outside the original Collection.

The [native journey](../../../test/search/event-timeline-native.test.ts) exercises an editorial date
that falls outside the Global range, an overlapping span, role binding, gated links, and a private
Collection ordered across preparation turns, and both [Zone sources](../../../test/zones/event-acceptance.ts).
The [focused cases](../../../test/search/event-timeline.test.ts)
cover malformed chronology, complete relation evidence and sparse continuation.
