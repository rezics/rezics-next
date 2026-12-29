# Numbered pages on a large catalogue

[Current contract](../../capabilities/search/conditions.md)

A page number can identify a window of results without promising a stable count. The examples below distinguish a reachable next page from an arbitrary jump.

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
