# Entity analysis

Analysis is a separately addressable view of an existing entity or authorized scope, not another
entity. An index answers **which records**; analysis answers **what they contain, who interacts, or
what changed**, with named populations and time windows. Keep the normal reading or participation
entry lightweight. Do not add a universal database table, API or event stream just to share the UI.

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
- Other subjects (e.g. Work, Collection, Tag) can register their own capabilities without requiring
  every metric to make sense for every target. A link does not grant access.

## Initial metrics and source inventory

| Target            | Analysis that fits                                                                                              | Existing source and missing work                                                                                                                                                                                                                                                                                |
| ----------------- | --------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Zone              | Unique catalogue records by kind or language, qualifying changes, optionally separate cards for selected Realms | The [Zone Hero](zones.md#hero-statistics) can show a verified work or edition count. Other lists require [filtered-list](filtered-lists.md) evidence for their exact population. Mixed Realm cards require their own reads, not source authority inherited from the Zone.                                                                |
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

First useful production slice: a dedicated private fixture for a list-first Zone, with one qualified
scoped breakdown and one independently authorized Realm card. Verify both routes and the exact drill-down
at phone and desktop, with overlapping IDs, hidden sources, permission changes and unavailable summaries.
Then reuse the same view with native Realm and Post adapters, and only then add private creator portfolio
aggregation and Commerce lineage. Source-free reader tests and preview fixtures are not production analytics.
