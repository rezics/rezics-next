# Resolve a presentation profile

[Composition](README.md)

A profile chooses which [composition document](README.md#start-with-a-page) to render.
Follow the template order for the requested view. A missing view can fall through to the next
eligible template. A selected document must still pass [validation](validation.md).

## Presentation profile

A presentation profile holds the composition documents that decide how every page reads.
It has one generic page, then templates by structural base, by type and by explicit route.
A type's default read layout is its type template. A launch vertical needs no page code of
its own.

Structural-base templates are presentation fallbacks for existing catalogue structure; adding one creates no catalogue Type or permission.

```json
{
  "format": "https://rezics.com/presentation/profile/1",
  "generic": { "root": { "props": {} }, "content": [] },
  "bases": [{ "base": "schema:Thing", "document": { "root": { "props": {} }, "content": [] } }],
  "types": [{ "type": "schema:Book", "document": { "root": { "props": {} }, "content": [] } }],
  "routes": [{ "route": "/", "document": { "root": { "props": {} }, "content": [] } }]
}
```

The profile has exactly `format`, `generic`, `bases`, `types` and `routes`. `format` is
`https://rezics.com/presentation/profile/1`. A base entry has its `base` and a template body, a type entry its `type`
and a route entry its `route`. A template body is `document`, a composition document that is the overview, or `views`,
one document per view (see [Subject views](#subject-views)). `generic` is a composition document or `{ views }`.

`base` and `type` pass the `curie()` rule: its pattern and at most 128 characters. `route`
matches `^/(?:[a-z0-9]+(?:-[a-z0-9]+)*(?:/[a-z0-9]+(?:-[a-z0-9]+)*)*)?$` and has at most 256
characters. Within each list, keys are strictly increasing in code-unit order.

## Profile validation

`validateProfile` is pure. It does not mutate its input, and it does not throw on parsed
JSON. It runs once per publish, never on a read. Work is linear in the profile's RFC 8785
canonical UTF-8 bytes: at most 1 MiB, at most 128 templates, and each template stays inside
`validateComposition`'s limits.

| Limit                                    | Maximum         | Pointer |
| ---------------------------------------- | --------------- | ------- |
| RFC 8785 canonical UTF-8 JSON            | 1,048,576 bytes | `""`    |
| Entries in `bases`, `types` and `routes` | 128             | `""`    |

`generic` is outside the template count. Size is checked first. A profile over the byte
budget returns only `{ "pointer": "", "code": "limit" }`. A profile inside that budget and
past the template limit returns only that same limit, and validation stops. The pointer is
`""` whatever the size of the templates.

Below both limits, violations use the codes of `validateComposition`. A value that is not an
object, a wrong or missing envelope key, a wrong `format`, or a key that fails its rule is
`invalid`. Inside a list, each key is compared with the entry just before it. An equal key
is `duplicate` and a smaller key is `invalid`, both at the later key. Each document is
checked with `validateComposition`, and its violations are reported under that document
(`/generic/...`, `/types/3/document/...`). One violation is kept per pointer, with the same
precedence as `validateComposition`. Results are sorted by pointer in code-unit order and
capped at 64.

`profileDigest` is `sha256:` and the lowercase hex SHA-256 of the RFC 8785 canonical UTF-8
JSON, the same way a definition release is digested. Key order in the object does not change
the digest.
The presentation editor compares this identity for saved and retained snapshots; distinct drafts that cannot be canonicalized remain unsaved, while an untouched snapshot stays clean.

## Template resolution

`resolveTemplate` chooses one document for a subject `{ route?, type?, bases? }`. The profile
is valid. Templates resolve in this order:

1. The route template whose `route` equals the target route.
2. The type template for the target type.
3. The first structural base, nearest first, that has a base template.
4. The generic page.

The result is `{ scope, key, document }`. `scope` is `route`, `type`, `base` or `generic`.
`key` is the matched route, type or base. The generic page uses `null`.

Lookups are binary searches over the sorted lists. Resolution is O(log T) for T ≤ 128
templates, plus at most one lookup for each structural base. A view takes the same lookups and then one property
read for each template of the order. Bases come from the definition
release, nearest first, bounded by its class depth. A page read never scans the profile.

## Subject views

A subject page is a set of views from a closed list (`VIEWS`: overview, gallery, requirements, releases, editions, contents, characters, appearances,
credits, works, relations, posts, reviews, discussion, lists, collections, details). This is also the order a page offers them. A template
entry (`generic`, a base, a type) holds one document per view it supports:

```json
{
  "type": "wd:Q95074",
  "views": {
    "overview": { "root": { "props": {} }, "content": [] },
    "relations": { "root": { "props": {} }, "content": [] }
  }
}
```

`overview` is required; the other keys come from the closed view list. `generic` is `{ "views": { … } }` in the same
way. An entry that has only an overview may write it as `document` instead of `views`; the two forms are exclusive
and `templateViews(entry)` returns the documents either way. A route entry has only its overview.

`resolveView(profile, target, view)` picks the template and then the view: a template that lacks the view yields to the
next in the resolution order, then to the generic view, and a view no template defines resolves to `null`.
`resolveTemplate` is the overview. `definedViews(profile, target)` lists the views any template of the order defines,
in the closed order. Each view document is validated on its own, at `/…/views/<view>`; an unknown view key or a missing
`overview` is `invalid`.

A page read returns one view document and lists the `views` applicable to its target. Only Subject and
account targets accept a named `view`. For an account without a linked Subject, `resolveAccountView`
omits Details and declines its direct address when the selected template has only Subject-dependent content.
A nested text block or account component can supply Details independently. This check uses the selected
document and registry without fetching other views.
Template publication and the order of overrides are unchanged.

The host omits empty views from navigation. Every page read is meant to include one view-count read for the
subject, answered from counts kept with the facts and content they count, so the tab bar never costs a read per view.
Until that read exists, the host offers a view when its preview in the overview returned at least one item.
Subject Reviews and Discussion require an actual successful native preview, including an empty one; Details
requires its template. A template whose overview previews an account's reviews offers Reviews only with data. The tab bar is rendered by the host from that list;
documents cannot name or reorder tabs.

Each view document has its own read budget (16 reads, cost 128). A view's reads are planned only when that view is
requested, so the overview never pays for a full credits list. The data components that preview a list
(`RelationGroups`, `RelatedWorks`, `Appearances`, `Credits`, `SubjectList`, `CollectionList`, `ThreadList`, `ReviewList`,
`AccountThreads`, `AccountPosts`, `AccountCollections`) take `paged`: a full view sets it to read one page at the component's own `limit` and renders no "See all" link. The page
read accepts one `{node,cursor}` continuation for a current paged links, relations, related works or subject-threads node;
configured `TypeList` continuation follows its native Search contract.
The native opaque cursor is substituted before deduplication; unrelated list streams return 204 and retain
independent restart links. A component never infers a continuation or total from preview length.

## Platform profile

`profiles/platform.json` is the presentation profile a launch vertical uses when it ships no
page of its own. The package exports it as `@rezics/composition/profiles/platform.json`, so
the website's fake kernel and stories serve the same templates.

Every subject template's overview follows the documented order, and the sections a type does not support are left out:
the `header` slot holding `SubjectHeader` and the `actions` slot, `Summary`, a `Statements` node of key facts, the
parts (editions, or the parts of a series), `RelationGroups`, `Appearances`, `Credits`, `RatingSummary`, `ReviewList`,
`ThreadList`, `CollectionList`, and `Sources`, which ends the page and links to Details. `MoreStatements` is never in an
overview: every template's `details` view holds the key-fact `Statements` and then `MoreStatements`, so the facts the
overview leaves out are there, followed by `Sources`. The full views use the same components with `paged: true` and the
largest `limit` each accepts.

`generic` defines overview, relations, discussion, lists and details, with the same `RelationGroups` (side stories
`rezics:sideStoryOf`, adaptations `wdt:P144`, alternative versions `rezics:alternativeVersion` and related works
`rezics:bangumiRelatedTo`, limit 12 in the overview), `ThreadList`, `CollectionList` and `Sources`. A view a type
template does not define falls back to those.

`bases` has `schema:CreativeWork` and `schema:CreativeWorkSeries`. The work template adds editions
(`SubjectList` of `schema:exampleOfWork`), characters (a forward `Appearances` of `schema:character`), credits (forward
`Credits` for the full published job directory) and reviews. Its `Statements` properties are the work facts the bundled
release defines, in this order: `schema:author`, `schema:illustrator`, `schema:translator`,
`schema:publisher`, `schema:datePublished`, `schema:inLanguage`, `schema:genre`,
`schema:isPartOf`. The series template uses contents not editions: series works (`wdt:P179`), parts (`schema:isPartOf`)
and inverse `rezics:crossMediaCounterpart`.

For Overview and Contents inherited from a base, `resolveCatalogueSubjectView` checks each top-level
membership `SubjectList` against the inverse targets in the selected release before stream selection and
read planning. A Book, Edition or file keeps its parts (`wdt:P361`). A TV Season or TV Series can list
episodes (`schema:isPartOf`). A file can separately identify an episode it encodes (`schema:encodesCreativeWork`).
Only a declared target mismatch removes a list. Missing descriptors, failed reads and explicit type templates
keep their existing behavior.

For a Book with a `RelatedWorks` directory in Relations, `resolveView` replaces the individual
work groups in Overview with the installed twelve-title preview. The outgoing side-story parent
remains available for the byline. Other types and Books without this directory keep the native
groups. One `relatedWorks` read names the subject, optional context, preview flag and limit.
The paged directory defaults to twelve titles. The existing node and opaque cursor select one
directory window or one original directed stream at a time. Native stream addresses remain
usable when aggregation fails. The [page reader](../../services/kernel/src/presentation/docs/subjects.md#book-related-works)
owns coverage and continuation.

`types` includes dedicated templates for software applications and software releases, each with
its own forward Credits preview and full directory. The release includes translators. Recipe
and game release pages also have their own templates.
Each list is a `SubjectList` after the header, with its title in the eight UI locales, and
the type's view for those lists is Works (Appearances for a character, Characters for the voice roles of a person).
`schema:Person` lists
`schema:author`, `schema:illustrator`, `schema:director`, `schema:musicBy` and `wdt:P725`,
with a limit of 11 for each overview list. `schema:Organization` lists `schema:publisher`,
`schema:productionCompany` and `wdt:P178`, limit 12. `skos:Concept` lists `schema:genre`, limit 24.
`wd:Q95074` lists `schema:character`, limit 24. The `schema:Person` and `schema:Organization` agent templates add
`AccountIdentity` beside `SubjectHeader` in the header slot. Each renders when its read is present. An account
page shows the account's presentation in place of the subject's header. Both overviews preview public activity with
`AccountPosts` (limit 4), `AccountThreads` of reviews (limit 4) and `AccountCollections` (limit 3).
The Person overview uses inverse links that can target people. Its plan uses 12 reads and 80 requested-value slots
for one subject, 55 links, 11 account activity entries, one account identity, six threads and six collections.
The account and subject probes reuse planned reads. The final subject guard, one selected abstract body and viewer
actions bring the linked Account overview to 15 reads and 83 slots within the shared 16-read and 128-slot caps.
Both templates define the `posts`, `reviews` and `collections` views with the same components, `paged` and at
their largest limits (20, 20 and 24). Route `/` is the site home template: its `Heading`, then the `personal`
slot, then one `TypeList` per vertical: Books (`schema:Book`), Films and series (`schema:TVSeries` and
`schema:Movie`), Visual novels (`wd:Q689445`) and Recipes (`schema:Recipe`), sorted by
`collections` with limit 12 and titled with the vertical's name. The home has no `LinkGrid`: a
grid of category links would repeat the `TypeList` headings below it. The centered site header supplies the sole Home search entry. The website renders each
`TypeList` as a row of covers with the read's total count and a See all link to
`/search?type=` plus the list's first type CURIE, percent-encoded. Every text is written in the
eight UI locales. Resolution is route,
then type, then base, then generic, so `/` uses the home template, a person, organisation,
concept or fictional character uses its type template, a series uses
`schema:CreativeWorkSeries`, another bundled work uses `schema:CreativeWork`, and every other
bundled type uses `generic`.

Paged `AccountThreads` honors its configured limit up to 20 entries. Standalone Posts, Reviews
and Collections plan 20, 20 and 24 entries. Overview previews request 4, 4 and 3 within
the 128-slot page budget.

Use the [profile checks](test/profile.test.ts) for envelope and resolution rules. Check
[view fallbacks](test/views.test.ts) and [account templates](test/agent-views.test.ts)
against the [platform profile](profiles/platform.json).
