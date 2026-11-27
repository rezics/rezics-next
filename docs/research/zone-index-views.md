# Zone and catalogue index views

[Wiki portal capability benchmark](wiki-zone-capability-benchmark.md) · [Zones](../zones.md) ·
[Zone membership](../zone-membership.md) · [Filtered list contract](../filtered-lists.md)

An overview is one presentation of an index, not the only presentation and not a new catalogue. This is
a research proposal, not a release, a promised public statistics API, or authority to expose gated sources.

## Reviewed Cockpit surfaces

| Surface                                                                                | Browser observation                                                                                                                                                                                                                                                                                                                                           | Pattern worth adapting                                                                                                   |
| -------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| [Site directory](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/@home)              | Grouped site links with bounded More entries and a search field for prefix, name, category or tag. Entering `toaru` exposed a matching result. Following that result opened the site overview.                                                                                                                                                                | Browse across scopes, use the same identity when switching from a group/card to detailed navigation.                     |
| [Toaru site overview](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru)         | Site metadata and categories, distinct page/article/edit/file/follower measures, activity charts and crew lists. Browser observations and documented [site statistics](https://huijiwiki.com/wiki/帮助:API) establish exposed summaries, not how all charts are computed.                                                                                     | Learn what a scope contains and what has changed recently before choosing a drill-down.                                  |
| [Recent changes](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/recentchange) | A visited and rendered route, not just a navigation link. It describes a recent window of 30 changes/log entries with repeat edits to one page collapsed to the latest. Rows show type/target, time, summary and size change where available. A separate watched-changes section is present; personalized contents were not verified as an anonymous visitor. | Activity is a dated projection with explicit deduplication. Do not describe it as an edit total or a complete audit log. |
| [Maintenance links](https://club.huijiwiki.com/wiki/特殊:驾驶室#/site/toaru/specials)  | A separate capability surface with links for orphan and dead-end pages, redirects, people, activity and presentation. Link visibility did not prove access to an action or every report.                                                                                                                                                                      | An actionable view should say why each row is present, and send people to the read or repair workflow that owns it.      |

Huiji's [Cockpit 2.0 notes](https://www.huijiwiki.com/wiki/博客:HuijiAgent2.0及Cockpit2.0升级公告) separately
describe SiteMgr as the input for site discovery. That supports a catalogue/discovery seam, not a claim that
site metadata, charts and changes all come from one physical datastore.

## Reddit: separate discovery, participation and information

- The [community directory](https://www.reddit.com/subreddits/) links community names and descriptions
  to their own destinations. Discovery is a route across communities, not the detail page of any one.
- [r/worldbuilding Feed](https://www.reddit.com/r/worldbuilding/) opens with sort, card/compact view,
  pinned highlights and the post stream. Its [About route](https://www.reddit.com/r/worldbuilding/about/)
  is separately addressable under the same community; [Wiki](https://www.reddit.com/r/worldbuilding/wiki/index/)
  opens a separate resource view. Use this separation for Realm discussion and related views.
- [Reddit's sidebar documentation](https://support.reddithelp.com/hc/en-us/articles/28621482218260-What-is-the-community-sidebar)
  describes the secondary details on desktop and the explicit About entry on mobile. For Rezics, expose
  Analysis as a deliberate navigation destination, not as a desktop-only sidebar, and do not equate About
  or source links with measured analytics.

## One scope, several views

- **Directory or list:** which distinct records match? Present cards, a table, facets and stable continuation.
- **Overview or distribution:** what is in the scope, grouped by meaningful dimensions such as kind, language
  or publication state? A card opens the corresponding scoped list, not a second approximation of it.
- **Activity or timeline:** what qualifying events occurred during a stated window? Use event/revision owners;
  do not infer past state from today's index or count repeated edits as distinct affected records.
- **Coverage and maintenance:** where is evidence missing or a reference broken? Return a bounded, explained list
  with an explicit unknown state. A user's lack of access is not a data-quality problem.
- **Other presentations:** relation graphs, maps and comparison tables can use the same scoped identity and
  disclosure when the corresponding relationship, location or measurement is available. They are not defaults
  every Zone has to fill or an excuse to replace the current common visual theme.

The same pattern can serve a Zone, Collection, one canonical Work's relations, or an explicitly Global catalogue.
For example, a Work view can show editions by language, latest eligible releases and records missing source
attribution; a Zone can show its selected book/series breakdown and a recent-updates track. The view owns
presentation parameters, while the existing owners retain identity, event meaning, source admission and access.

For a Zone, its normal list and the analysis route can share the ID and admitted navigation. Choose
the default by the Zone's authored home document; avoid extra Zone IDs merely to switch views. The
[entity analysis contract](../entity-analysis.md) defines this same pattern for Realm, Post, creator and
other targets. The figures and their disclosure can differ even when the shell is shared.

## First useful slice and guardrails

First qualify one read-only Zone overview in an admitted test fixture: two or three meaningful breakdowns
with links to the same qualifying list, plus a bounded recent-updates section if the owner has a safe event
feed. Keep public static operation unchanged while dynamic sources are gated. No invented counters and no
new account privileges, separate themes, global fallback or operator portal needed for this slice.

Use a stable scope and normalized filter/dimension set. Deduplicate canonical identities across overlapping
sources. The chart, drill-down and return must agree on the scope, eligibility and interpretation; if their
as-of generations differ, say so or refresh under the appropriate owner rather than imply exact equality.
Separate exact, provisional and unavailable figures; approximation does not authorize disclosing hidden facts.
State the facet denominator, time window and significant status, and never backfill an inaccessible value as
zero. Cache or materialize only derivations for which current disclosure, revocation, dependence and rebuild
cost can be proved; never aggregate by scanning an unbounded population per request.

Acceptance: seed duplicate memberships, different languages, withheld records and enough events to paginate.
Open a summary bucket, inspect a record and return under its exact filter. Compare eligible IDs/counts
against the actual owner query. Test empty and preparing states, stale windows, revocation between overview
and drill-down, and route changes without stale body or totals from the previous scope. Keep chart-to-list
navigation keyboard/touch accessible at 390 px and make all key facts available without using the chart.
