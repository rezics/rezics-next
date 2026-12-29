# Partitioning a multilingual sitemap

[Current contract](../../capabilities/search/seo.md)

A new edition can force an update to one shard or many. These examples compare grouping by resource, language and publication order. Use [SEO](../../capabilities/search/seo.md) for the REZICS contract.

## Protocol and search-engine requirements

| Question | Finding and primary source |
| --- | --- |
| File limits | A sitemap has at most 50,000 top-level URL records and 50 MB uncompressed. The protocol defines that size as 52,428,800 bytes; measure serialized UTF-8 bytes, not characters or gzip size. An index also has at most 50,000 children and the same byte limit. [Sitemaps protocol](https://www.sitemaps.org/protocol.html#sitemapIndex). |
| Compression | Gzip is supported; compression does not relax the uncompressed limit. Bing also recommends gzip to reduce transfer. [Protocol](https://www.sitemaps.org/protocol.html#sitemapIndex), [Bing's current guidance](https://blogs.bing.com/webmaster/2025/7/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search/). |
| Index nesting | Google rejects an index pointing to itself or another index. Use a flat index of URL-set files. If necessary, submit separate root indexes independently, rather than nesting them. [Search Console error reference](https://support.google.com/webmasters/answer/7451001?hl=en#zippy=%2Cincorrect-sitemap-index-format-nested-sitemap-indexes). |
| Location | Use absolute canonical URLs. Google recommends root placement; an index references shards on the same site, in its directory or below, unless cross-site submission is configured. Root-level shard URLs avoid directory-scope questions for `/{locale}/...` pages. [Build a sitemap](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [large sitemaps](https://developers.google.com/search/docs/crawling-indexing/sitemaps/large-sitemaps). |
| Locale accounting | Each locale needs its own `<url><loc>`. Every such record lists every alternate, including itself, with the XHTML namespace. Alternate child elements do **not** count against the 50,000-URL limit, but their serialized bytes count against the size limit. Eight locales therefore mean eight counted URLs, not 64, per family. [Google localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions#sitemap). |
| Where alternates belong | Google treats HTML, HTTP headers and sitemaps as equivalent ways to declare alternates; using all three adds maintenance work. REZICS already requires HTML heads and sitemaps, so generate both from the same locale URL mapping. [Google localized versions](https://developers.google.com/search/docs/specialty/international/localized-versions). |
| Page `lastmod` | Google uses consistently verifiable dates of significant changes to content, structured data or links; a copyright-date change does not qualify. This is an accurate content-change signal, not a build clock. The protocol permits a date without time; use a UTC timestamp where available. Neither engine specifies a millisecond-exact tolerance. [Google XML notes](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap#xml), [protocol](https://www.sitemaps.org/protocol.html#xmlTagDefinitions). |
| File `lastmod` | An index entry describes when the **shard file** changed, independently of its pages' timestamps. Google permits up to 500 index submissions per Search Console site. [Google index reference](https://developers.google.com/search/docs/crawling-indexing/sitemaps/large-sitemaps#sitemap-index-reference). |
| Bing limits and dates | Bing documents 50,000 URLs/50 MB and recommends refreshing at least daily. Its current guidance emphasizes truthful date-and-time values, explicitly warns against substituting generation time, and says it typically revisits sitemaps at least daily. This is crawler behavior, not a fetch-time guarantee. [Bing index coverage](https://blogs.bing.com/webmaster/2023/9/How-to-Use-the-new-Sitemap-Index-Coverage-to-Improve-Your-Site-s-Index-Coverage/), [Bing 2025 guidance](https://blogs.bing.com/webmaster/2025/7/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search/). |
| Cadence and unused fields | Google provides no mandatory regeneration interval. Update the inventory when content changes; daily is Bing's explicit recommendation. Google and current Bing guidance ignore `changefreq` and `priority`; omit both. Sitemaps aid discovery without guaranteeing indexing or a crawl schedule. [Google](https://developers.google.com/search/docs/crawling-indexing/sitemaps/build-sitemap), [Bing on lastmod](https://blogs.bing.com/webmaster/2023/2/The-Importance-of-Setting-the-lastmod-Tag-in-Your-Sitemap/), [Bing 2025](https://blogs.bing.com/webmaster/2025/7/Keeping-Content-Discoverable-with-Sitemaps-in-AI-Powered-Search/). |

The 40,000,000-byte recommendation is deliberately below both common interpretations of “50 MB.” It includes
the declaration, namespace attributes, closing tags, XML escaping and all alternates. Validate gzip by decompressed
size. Never infer validity from how small the compressed object happens to be.

## Established implementations

### MusicBrainz: daily inventory and hourly content-aware updates

The builder partitions by entity type and URL suffix/view. `Overall.pm::build_one_entity` initially groups numeric
IDs into 50,000-ID ranges, then coalesces sparse ranges when their actual counts fit. Additional paginated URLs
are split by count. These boundaries are possible because the process can query IDs directly.
`docker/musicbrainz-sitemaps/crontab` schedules the overall job daily and incremental work hourly. Both cron
scripts invoke `bin/rsync-sitemaps`; output is XML/gzip files in a sitemap directory, with an index, not XML rendered
on each crawler request. [Pinned sitemap implementation][mb-sitemap], [cron configuration][mb-cron].

`Incremental.pm::get_changed_documents` fetches JSON-LD, hashes its canonical representation, and updates
per-URL database `last_modified` only when that representation changes; replication metadata supplies the time,
with a database-time fallback. `Builder.pm::create_url_opts` emits known timestamps for eligible views.
The builder compares uncompressed file hashes and preserves the old shard modification time if unchanged.
This is stronger than using every database write as a page change, but JSON-LD is still a chosen content projection,
not proof that every visible HTML dependency is covered. The inspected serializer and HTML `Head.js` contain no
locale hreflang set. [Builder and incremental code][mb-sitemap], [HTML head][mb-head]. Licence: GPL-2.0-or-later.

### MediaWiki: distinguish the maintenance command from the current API

`maintenance/generateSitemap.php` is a batch command writing numbered files and an index to `--fspath`, with gzip
on by default and a default 50,000-URL limit. The command does not schedule itself. The current shared
`SitemapGenerator` reads pages in `page_id` order, resumes from the next ID, excludes the `noindex` page property,
and supports namespace selection and redirect skipping. It divides the page limit by the number of language
variants, since each variant gets a separate URL record. `lastmod` comes from `page_touched`, which can reflect
cache invalidation as well as revision changes; the index uses the generation timestamp. [Command][mw-command],
[shared generator][mw-generator], [page invalidation implementation][mw-page].

The newer REST implementation instead computes fixed ID ranges, defaulting to 10,000 URLs' worth of IDs per
shard, adjusted for variants. It generates XML on request from a replica, caches it in WANObjectCache, and sends
public expiry headers; the default expiry is one hour. No object-store export is involved in this route.
The XML contains variant URLs but no `xhtml:link` set. HTML head code emits hreflang for language-conversion
variants where applicable; interlanguage links are handled in the body. These are separate mechanisms, not a
general eight-locale catalogue scheme. [REST handlers][mw-rest], [HTML alternates][mw-head]. Licence: GPL-2.0-or-later.

### Wikidata: deployment evidence supports the REST pattern

[Wikidata's robots.txt](https://www.wikidata.org/robots.txt), fetched during this research, advertises
`https://www.wikidata.org/w/rest.php/site/v1/sitemap/0` and explicitly allows the sitemap API path.
The production configuration enables that API by default, except for private, closed and explicitly unindexed
wikis. The shared implementation above therefore provides the source-supported pattern for Wikidata: ID-range
shards, generated on demand, database reads plus cache, and `page_touched` dates. [Configuration][wm-config].

Direct requests to the advertised index and first shard returned HTTP 403 “Sitemap Restricted” to the research
client. Consequently, the exact deployed shard size and XML were **not** verified live; the defaults above are
source defaults, not measured production settings. The generator has no sitemap hreflang output, and these sources
do not establish eight distinct locale canonicals or a Wikidata-specific page-head hreflang policy.
Do not equate multilingual entity labels with eight independently indexed pages.

[Wikimedia's historical sitemap note](https://wikitech.wikimedia.org/wiki/Sitemaps) describes earlier cron-generated
files, periods of disuse, and a later manually uploaded experiment. It is historical evidence, not evidence that
Wikidata currently runs that file-export pipeline. Core code is GPL-2.0-or-later; no repository-wide licence was
found for the inspected production configuration, so treat it as reference-only.

### Open Library: dump-driven files with stable ID buckets

`scripts/sitemaps/sitemap.py` consumes a dump, keeps works and authors, carries the dump's record modification
timestamp into each URL, sorts a summary, and groups by type plus numeric ID divided by 10,000.
It writes gzip files and a gzip index to disk, using generation time for the index entries. The dump orchestration
invokes this script; the nginx installation script documents rsync of **monthly** sitemaps between hosts.
This establishes a dump/batch pipeline and documented monthly file distribution, not request-time generation.
[Generator][ol-generator], [dump job][ol-dump], [distribution note][ol-distribution].

The separate `openlibrary/data/sitemap.py` helper groups by 50,000 records; it should not be confused with the
10,000-ID-bucket script actually invoked by the inspected dump job. Neither XML template emits language
alternates. Searches of the application templates found no hreflang declaration; the head and view templates
instead support canonical links and alternate data representations. Record timestamps may miss changes in
related rendered data, so this timestamp strategy alone is insufficient for REZICS's rendered-content requirement.
[Other helper][ol-helper], [HTML shell][ol-head]. Licence: AGPL-3.0; no code copied.

### Discourse: database metadata and cached request-time shards

`Sitemap.regenerate_sitemaps` maintains enabled sitemap rows; an hourly job refreshes them. Ordinary shards use
page count, ascending topic IDs and SQL `LIMIT/OFFSET`, with a default page size of 10,000. A separate recent
shard selects activity from the last three days; a news route is separate again. XML is rendered on request and
cached through Rails.cache: ordinary shards for 24 hours, recent shards for one hour, news for five minutes.
The database stores sitemap metadata, not an object-store corpus. [Model][dc-model], [controller][dc-controller],
[schedule][dc-schedule], [default setting][dc-settings].

The ordinary XML template chooses `bumped_at || updated_at` for URL `lastmod`, while the index metadata uses the
maximum topic `updated_at`. This is an activity-oriented forum heuristic, not a generic semantic timestamp rule.
The sitemap template has no locale alternates. With content localization enabled and supported locales configured,
the crawler HTML head emits hreflang, including `x-default`. Thus the locale mechanism is in HTML, conditionally,
rather than repeated in the inspected sitemap. [XML templates][dc-views], [hreflang partial][dc-head].
Licence: GPL-2.0-or-later.

### Mastodon: no sitemap generator found

At the pinned revision, repository searches found no sitemap generator, route, scheduled sitemap job or sitemap
file. `public/robots.txt` advertises none. Therefore shard scheme, generation cadence, storage and sitemap
`lastmod` are **not applicable**; this is not an example of scaling sitemaps. The application layout and account/
status head templates do not declare locale hreflang sets. Their alternate RSS, ActivityPub and oEmbed links are
representation links, not language alternates. [Repository][ma-root], [robots][ma-robots], [account/status views][ma-views].
Licence: AGPL-3.0-or-later. The research requirement's Mastodon-or-Lemmy case is covered by this negative finding.

### Pinterest engineering and Shopify platform documentation

Pinterest's engineering write-up, [How we built our HTML sitemap](https://medium.com/@Pinterest_Engineering/how-we-built-our-html-sitemap-3120471b38ec)
(2014), describes hundreds of millions of pages partitioned first by content type, then username initial and
alphabetical ranges. Hadoop MapReduce sorts the data; reducers build bounded leaf pages and then parent pages
bottom-up, balancing underfilled tails. This is an offline batch approach. The article does not specify its
refresh interval or backing storage, and HTML navigation has no XML `lastmod` policy. It does not describe
hreflang. **Its nested HTML navigation is not a precedent for nested XML indexes.**

A later [Pinterest internationalization engineering article](https://medium.com/pinterest-engineering/how-switching-our-domain-structure-unlocked-international-growth-e00c8184d5dd)
(2018) explicitly describes page-markup hreflang and sitemaps for discovery across country domains. It does not
disclose XML sharding, job cadence, storage or timestamp maintenance. Those details remain unknown rather than
being inferred from its HTML sitemap article. These are primary engineering accounts from a large visual-media
platform, with no permissive code licence stated; they supply patterns only.

[Shopify's official sitemap documentation](https://help.shopify.com/en/manual/promoting-marketing/seo/find-site-map)
provides an additional commerce comparison: separate product, collection, blog and page sitemaps; automatic
updates as resources are added; sitemaps for international domains; and automatic inclusion of published languages.
It does not disclose the storage backend, count/range boundaries, internal scheduling or exact `lastmod` algorithm.
Language inclusion is documented, but that page alone does not establish every hreflang serialization detail.
No reusable code licence is stated.

## Shared patterns, differences and their causes

The catalogue examples generate from structured data, not by crawling their own rendered HTML. They divide
inventory by type and then use bounded numeric ranges or counts. Files, database metadata and caches all appear;
there is no single storage backend common to mature implementations. Modification signals generally originate
in the content system, while shard timestamps describe the generated artifact. MusicBrainz's hashing makes the
distinction especially explicit.

Stable ID ranges help incremental rebuilding when the generator can query arbitrary ranges. Dump consumers favor
offline files because a scan is already available. Discourse can accept request-time queries and cache expiry for
its forum workload; its OFFSET queries should not be copied into a multi-million-page remote keyset walk.
MediaWiki's current API can jump straight to an ID interval; REZICS's cursor contract cannot. Pinterest's
MapReduce partitioning solves parallel sorting with full data access, which web's seven paged APIs do not provide.

No inspected open-source generator implements the exact REZICS eight-by-eight alternate matrix. Several rely on
HTML or have no distinct localized canonical URLs. REZICS must implement its own expansion from its canonical
URL contract. Ordinary periodic inventory APIs also do not become change feeds merely because they include
`lastmod`; deletions and changes behind a cursor require another complete walk.

[dc-controller]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/controllers/sitemap_controller.rb
[dc-head]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/views/common/_hreflang_tags.html.erb
[dc-model]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/models/sitemap.rb
[dc-schedule]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/app/jobs/scheduled/regenerate_sitemaps.rb
[dc-settings]: https://github.com/discourse/discourse/blob/589325e2b8466178ee83acac9ec411de555a0093/config/site_settings.yml#L537
[dc-views]: https://github.com/discourse/discourse/tree/589325e2b8466178ee83acac9ec411de555a0093/app/views/sitemap
[ma-robots]: https://github.com/mastodon/mastodon/blob/4e7c02372b1e26e1a237739243ccdc4820c32fd5/public/robots.txt
[ma-root]: https://github.com/mastodon/mastodon/tree/4e7c02372b1e26e1a237739243ccdc4820c32fd5
[ma-views]: https://github.com/mastodon/mastodon/tree/4e7c02372b1e26e1a237739243ccdc4820c32fd5/app/views
[mb-cron]: https://github.com/metabrainz/musicbrainz-server/blob/bade3a567e20ec69323ac7850fca9d0ee113f87d/docker/musicbrainz-sitemaps/crontab
[mb-head]: https://github.com/metabrainz/musicbrainz-server/blob/bade3a567e20ec69323ac7850fca9d0ee113f87d/root/layout/components/Head.js
[mb-sitemap]: https://github.com/metabrainz/musicbrainz-server/tree/bade3a567e20ec69323ac7850fca9d0ee113f87d/lib/MusicBrainz/Server/Sitemap
[mw-command]: https://github.com/wikimedia/mediawiki/blob/387d8ced27f16899afe674749f9890d14987e81d/maintenance/generateSitemap.php
[mw-generator]: https://github.com/wikimedia/mediawiki/blob/387d8ced27f16899afe674749f9890d14987e81d/includes/Page/SitemapGenerator.php
[mw-head]: https://github.com/wikimedia/mediawiki/blob/387d8ced27f16899afe674749f9890d14987e81d/includes/Output/OutputPage.php#L4486
[mw-page]: https://github.com/wikimedia/mediawiki/blob/387d8ced27f16899afe674749f9890d14987e81d/includes/Page/WikiPage.php
[mw-rest]: https://github.com/wikimedia/mediawiki/tree/387d8ced27f16899afe674749f9890d14987e81d/includes/Rest/Handler
[ol-distribution]: https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/scripts/install_nginx.sh#L6
[ol-dump]: https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/scripts/oldump.sh#L220
[ol-generator]: https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/scripts/sitemaps/sitemap.py
[ol-head]: https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/templates/shell/head.html.jinja
[ol-helper]: https://github.com/internetarchive/openlibrary/blob/37e446827465be2febad416de1bc18753b66997d/openlibrary/data/sitemap.py
[wm-config]: https://github.com/wikimedia/operations-mediawiki-config/blob/1fcded64d168a651f865c8d1b0a06c9ea918c58f/wmf-config/InitialiseSettings.php#L7861
