# Index & Analytics

Every [indexed domain](../../products/model.md) should support a useful question about the records
REZICS already holds. A contributor can cite a paper, import evidence, submit a measurement or
identify a connection. Native execution and delivery add observations when available. The source
of an observation determines its interpretation. It does not determine whether we can learn from it.

## From an index to an answer

Start with an admitted set of records and an operation the domain can justify.

- **Compare.** Align editions by Chapter identity, recordings by performance or reports by
  target release and method. Display differences and unmatched entries. Preserve the original
  position, scale and precision. A pair can be informative even when a numerical difference is invalid.
- **Trace.** Follow a selected value to the supporting reference and the publication it cites.
  A second locator within one source helps a reader check a claim. It cannot establish independence.
- **Summarize.** Name the population, unit and denominator. Three list positions pointing to two works
  and three completed reading sessions answer different questions. A relationship can be counted
  by occurrence or by distinct target. Label the choice.
- **Track changes.** Compare compatible observations with known dates or revisions. Keep publication,
  measurement, import and correction times distinct. A current total alone cannot show past growth.

The [Catalogue](sources.md#selected-fact-sources) owns which facts a viewer can inspect.
[Benchmarks](../benchmarks.md) owns measurement conditions and evidence. [Library](../library/consumption-statistics.md)
counts a reader’s completed sessions. [Operational insights](../../../apps/web/src/insights/README.md)
applies its own activity windows. Each can expose the same interaction pattern without sharing
a database, event log or aggregate formula.

## Scope and evidence

1. Identify the target, source, viewer, editorial Context, selected filters and observation time when
   applicable. Disclose the selected unit and exactly which records contributed. A comparison of a
   page can describe that page. A catalogue-wide result needs independent coverage from its owner.
2. Keep the original observation, citation and attribution distinct. A report quoting a paper
   can point to the same experiment. Preserve disagreements, corrections and unknown conditions.
   Count independent experiments only with evidence of independence.
3. Use compatible measures. Match the entity level, scale, direction, unit, sample and conditions.
   Show incompatible values side by side with an explanation. Exclude missing values from unsupported
   arithmetic. A withheld observation cannot reveal itself through a total, label, order or drill-down.
4. Let people inspect an exact contributing record and return to the same comparison. Recheck access
   on return. Withdrawn evidence can invalidate a conclusion. Keep a published analysis as its own
   authored work with citations and declared scope, separate from a live view of current data.
5. Bound each observation and continuation. Prefer a summary over already disclosed records or
   an owner-provided projection. Follow [filtered lists](../search/filtered-lists.md) for population claims and
   [bounded work](../../architecture/scale.md#scaling-the-index) for computation. A universal table or stream
   would erase the different permission and retention rules.

## Available readings of catalogue data

### Compare two entries

A film and a recording can credit the same person in different roles. An album and a concert
can share performers without sharing a date, location or release. The [Subject comparison](../../../apps/web/src/features/catalogue/README.md#comparing-two-entries)
reads both entries under the current reader and editorial Context. It keeps each statement,
credit and source attached to its own side. A name match cannot establish identity.

A [direct comparison](../../products/knowledge/analytics.md#compare-two-entries) at `/catalogue/compare`
can start with zero, one or two entries. Public title suggestions, ISBN matches and exact entry
links lead to the same anonymous Global reading. Suggestions alone cannot establish a match.
The ordered pair and the selected view survive sharing. A recipient can swap or replace either
entry or inspect an exact statement and return. Both entries must still be admitted on
return. A one-sided value describes the displayed readings only. Realm comparisons retain their
own Context on the overview.

The [alignment operation](../../../packages/composition/src/analysis.ts) groups disclosed occurrences
by a caller-supplied identity. It keeps repeated occurrences in input order. Unknown identities
do not match one another. A shared linked target can retain two different properties. For
scalar facts the [comparison model](../../../apps/web/src/features/catalogue/subject-comparison/model.ts)
includes the property, type and relevant language, calendar, precision or unit in the key.
A displayed difference is a reason to inspect the evidence.

A reader can [ask an assistant about selected evidence](../../products/knowledge/analytics.md#ask-an-assistant-about-the-evidence)
and check each finding against its cited statements. A possible missing relationship remains
a question until supported. Only the reader’s chosen findings go into a private Research
draft or a local list of issues.

### Compare the contents of editions

[Edition comparison](../../../apps/web/src/features/catalogue/literary-reader/README.md#finding-and-comparing-editions)
uses the same alignment operation with Chapter Subject IDs. Each selected edition supplies its
own window of placements. One Chapter appearing twice in an edition gives two addressable
entries and one identity. An unmatched Chapter can have a counterpart on a later page.
A link to text requires a [specific placement](../../../services/kernel/src/semantic/chapter-discovery.md).
[Publication](../../../services/kernel/src/content/hosted-chapters.md) supplies the readable revision
when one exists. Comparing indexes never requires text access.

### Compare a page of results

[Search](../search/README.md) supplies the admitted page. On standalone Search, **Analyze this page**
groups its visible Subjects. The same rules apply to books, people, recordings, methods and
other indexed kinds. Exclude Accounts, Collections, Reviews, Realms and templates returned as
other resource kinds. Omit the control on previews, pending replacements, recovery and pages
with fewer than two catalogue entries.

Count a Subject once by identity. Use the disclosed type, first admitted date and ordinary
row facts. A Book can leave the publication date out of its compact row and still contribute
to a year group. Keep the date property with each year. A year without a month still counts,
as does year zero. Separate entries with no usable date in the result. Hide the year comparison
when several date properties lack distinct names. Group missing type labels as unknown.
Expand a group to see the recorded precision and distinguish same-title printings.

A shared link requires two distinct results with the same property and target identity.
Count each result once per group. A book can share both its author and its genre. A shared
name cannot merge two people. Keep author and director credits separate. Use only
named fields already admitted to the row. The bar for each group uses the number of
distinct Subjects on this page as its denominator. Order links by descending count,
years by newest first and entries by search order.

[Web](../../../apps/web/src/search/results.md#catalogue-presentation) recomputes this view from the
present page. Opening a result keeps its ordinary destination. Back targets the matching
ranked row even when several groups included it. A page change replaces the sample. No
additional read, event collection, persistent aggregate or catalogue-wide count is required.
[Facets](../search/facets.md) retain their own contract for filtering.

### Follow the evidence

[Sources → Coverage](sources.md#citation-coverage) starts from a selected Subject
and maps whole displayed values to the bibliography entries that support them. Inspect the
underlying statements before treating two references as independent. A contributor can correct
a source without changing how Search groups a shared identity.

[Benchmarks → Reports](../benchmarks.md#reports) starts from a method or model release. A
publication can supply an aggregate score directly. This view can answer a question about two
measurements even when no tasks, answer keys, execution logs or model endpoints are available.
The [comparison rules](../benchmarks.md#comparison-rules) decide when to subtract values, flag a
conflict or keep both measurements without computing a difference.

## Entry and ownership

- **Zone:** normally opens the configured index document. Its admitted navigation can open an analysis
  document under the same Zone ID. An analysis-first Zone uses analysis as its authored home document
  and can link to its list in the same shell. Neither option creates a special Zone kind or changes an
  existing Zone's default. Configured routes already work; live metrics are separate.
- **Realm:** the community feed remains the usual entry; Analysis belongs alongside the existing
  Realm navigation. About, rules and membership actions are not analytics. A Realm retains authority
  over its audience, membership and published discussion.
- **Post:** link to analysis of the individual canonical post from its reading context. Do not look up by
  a page index, conflate a thread-wide number with a post number, or analyze an erased post.
- **Creator:** a private workspace over authorized authored works and their publishing/engagement
  activity. Revenue is a separately admitted Commerce panel; a public profile is not the entry point
  for a creator's private portfolio or financial figures. Support team contributions and eligible
  work-specific grants rather than inferring rights from a display name.
- Other targets can register the capabilities that fit them. For a [classified list](relationship-model.md#explain-a-result),
  distinguish the value, each assignment and each distinct match before counting. Keep the
  original access rules on every contributing record.

## Other questions and available sources

| Target            | Analysis that fits                                                                                              | Existing source and missing work                                                                                                                                                                                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zone              | Unique catalogue records by kind or language, qualifying changes, optionally separate cards for selected Realms | The [Zone Hero](../zones/reading.md#hero-statistics) can show a verified work or edition count. Other lists require [filtered-list](../search/filtered-lists.md) evidence for their exact population. Mixed Realm cards require their own reads, not source authority inherited from the Zone.                                                                |
| Realm             | Membership snapshot, new members and published activity in a chosen window                                      | Existing Realm presentation publishes a member count with a version or an explicit unknown. Content owns eligible discussion activity; membership total alone cannot yield a growth trend.                                                                                                                      |
| Post              | Reaction breakdown, eligible direct responses, later qualified reach                                            | The Content point read returns projected reaction counts but does not expose the per-target watermark needed to establish that an empty map is a measured zero. A thread-page watermark does not certify an individual post. Views, unique readers and conversion need their own event definitions and sources. |
| Creator           | Published works and chapters, reactions and reading by work, authorized earnings                                | Existing authored contribution and private creator-statement reads cover different domains. Statements can support currency-specific accounting summaries, not traffic, audience, or attribution. Keep settlement separate from traffic and never add currencies directly.                                      |
| Work / Collection | Edition and language coverage, rating distributions, membership changes                                         | Existing owner-specific reads retain their own scale, cohort and freshness. Do not sum imported ratings, public native votes and private reading history as one population.                                                                                                                                     |

In a mixed Zone page each card names its source and scope. The same user or record appearing in two
scopes is not two distinct people or records on a combined chart. Combining counts is allowed only
with an owner-approved shared unit, identity/deduplication rule and population, not by adding independent
card values. Keep private creator and moderator panels separate from public analytics, including caches.

## Shared behavior

Use common view controls and presentation: named cohort, explicit interval and timezone, metric units
and denominator where relevant, then summary, distribution or timeline, and an exact drill-down when
supported. The source owner must return the count, exactness and revision/as-of information; do not
scan an index or event history on each page visit. Distinguish measured zero, lower bound, estimate,
preparing, and unavailable. Withheld data must not leak via the existence of a card or drill-down.
A per-target request revalidates its target and current disclosure; don't carry values forward from a
different entity/viewer or through revocation. Analytics events require explicit collection, retention
and audience rules; operational logs are not automatically product analytics.

## Verification

Start without content delivery or a provider. Compare records from two sources, including a repeated
reference, a missing value and an incompatible unit. Open the evidence and return. Repeat after a
correction and after one source is concealed. Check a second domain with a different unit.
For a mixed Zone, check independently authorized Realm and catalogue panels, including overlapping
IDs, unavailable summaries and exact drill-down. [Shared rendering examples](../../../apps/web/src/stories/content/analysis/entity-analysis.stories.tsx)
demonstrate observation states. Production claims require the corresponding owner reads.

## Worked example for a new field

Suppose two sources describe the same model release. One reports 86% accuracy on a held-out set.
The second repeats the published table. A third gives 84% on a different split. There are three
reports. The copy adds a locator. The other split adds a measurement under different conditions.
These records cannot establish a two-point improvement. If the split, method, metric and other
conditions align, a difference in reported values can be meaningful. It still does not prove
independence, statistical significance or causality.

Apply the same reasoning to a translator credit. Count a person once to answer who translated a
work. Count each supported placement to show where the translation appears. Count a source once to
describe citation coverage even when it supports many placements. A missing credit means unknown
coverage until a source establishes otherwise.

These distinctions draw on the separation of observations, dimensions and measures in the
[W3C Data Cube vocabulary](https://www.w3.org/TR/vocab-data-cube/) and of entities, agents and
activities in [W3C PROV](https://www.w3.org/TR/prov-dm/). The [MLPerf submission guide](https://docs.mlcommons.org/inference/submission/)
illustrates how scenario and division affect comparison. [Open Library search](https://openlibrary.org/dev/docs/api/search)
illustrates the difference between finding a work and inspecting its editions. Each REZICS domain
keeps its own storage and decides what the evidence warrants.
