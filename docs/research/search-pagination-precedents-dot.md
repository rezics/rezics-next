# Numbered pagination on large catalogues

Research record, 2026-11-29. Decision under study: preserve the usefulness of numbered pages without adding
full counting to the public search path. This report is evidence and a proposed verification, not an adopted contract.

## What existing systems actually provide

- [Open Library's work search](https://github.com/internetarchive/openlibrary/blob/master/openlibrary/plugins/worksearch/code.py)
  reads Solr's count and exactness flag. An [observed API response](https://openlibrary.org/search.json?page=2&q=the+lord+of+the+rings)
  reported 1,105 matches, exact, with a start position of 100. The
  [web template](https://github.com/internetarchive/openlibrary/blob/dba9e7e/openlibrary/templates/work_search.html)
  distinguishes a lower bound in the displayed count. This does not establish Open Library's deployed counting
  threshold or deepest retrievable page.
- [Solr's counting threshold](https://solr.apache.org/guide/solr/9_8/query-guide/common-query-parameters.html#minexactcount-parameter)
  permits a lower-bound count for applicable score-sorted queries while preserving the returned top hits. It
  does not guarantee a speedup or cover every sort or facet request.
- The [Library of Congress public API](https://www.loc.gov/apis/json-and-yaml/working-within-limits/) caps the
  pageable window at 100,000 matches and warns that some queries stop earlier. A large displayed hit count is
  not a promise that each hit is addressable by page number.
- [Algolia's documented example](https://support.algolia.com/hc/en-us/articles/6462133423761-Why-do-I-see-fewer-nbPages-than-expected)
  has 1,500 hits and only 100 pageable windows of 10 hits because the window is capped at 1,000 hits.
- [OpenAlex's snapshot manifest](https://help.openalex.org/access/snapshot/#the-manifest-files) publishes record
  counts after all files for that version have been uploaded. Its example contains hundreds of millions of work
  records. The scope and version of the snapshot differ from the live API; its count is not a per-query total.

## Rezics context

Current [Discover](../../services/kernel/src/search/discovery-query.ts) uses a retained index view and
`search_after`, and does not ask the engine for a global total on ordinary candidate reads. Its
[window history](../../apps/web/src/search/search-window/history.ts) retains up to 12 visited addresses. An
unrecognized cursor does not identify an ordinal. The [Zone subject-list contract](../../services/kernel/src/zones/contract.ts)
returns results and a continuation, not a total. Counts on other Subject paths are not counts of admitted
Discover results.

The [old book-library prototype](https://github.com/rezics/rezics/commit/ea53ac9a62f1286256254bc64c85d8f3d9c79560)
fetched 100 records per batch, rendered 10 per page, and probed another batch at the visible boundary. Its
offset reads and unfiltered PostgreSQL table estimate are not appropriate for arbitrary filtered totals. The
progressive exposure of page numbers is the useful part.

## Candidate and decisive check

First verify numbering and back navigation for known windows, with no count request or ranking change. Replay
existing responses and compare cursor requests and the displayed ordered identities, including ties across page
boundaries, terminal pages, unknown cursors, and changed filters. Never infer a page of displayable works from
an engine-only candidate count. If a speculative next-page request is proposed, measure its additional request
rate, CPU and tail impact separately; do not put it in the first-page critical path.

For a fixed public catalogue, consider a version-bound count in published metadata. Use it only for the same
population, filters, and counting unit as the list. Exact count divided by page size gives total pages, not the
sort position to fetch an arbitrary page. Deep random access needs either bounded prefix traversal or a separate
index of rank anchors for a specified ordering and version. Measure anchor build and maintenance before
adopting it. No arbitrary-search counting or depth guarantee is established by this report.
