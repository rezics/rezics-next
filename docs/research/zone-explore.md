# Explore as a Zone

[Reddit Explore Communities](https://www.reddit.com/explore/) places topic navigation above grouped
community cards. The observed public page had a recommendation section, topical groups, and a regional
block with more entries behind a control. [Reddit's discovery guide](https://support.reddithelp.com/hc/en-us/articles/17881389378196-How-do-I-browse-and-find-communities-on-the-Reddit-app)
also describes curated and activity-based discovery. The transferable pattern is to start with an
interest, show a short labelled group, and give readers a way to continue. Do not infer visitor
metrics or personalization from the anonymous markup, and do not copy Reddit's categories or ranking.

Rezics starts with two intents: find a work and find people who share an interest. The Explore home
offers paths into the book, comic, game and screen catalogues and a route into Realm discovery. Search
stays in the shared app header; the Zone document does not mount a second form. Its sibling documents provide the work and community entrances under the same
Zone ID. Creator/contributor browsing belongs under works. This is a directory, not a following feed
or an analytics dashboard.

The authored configuration is `apps/web/src/zones/examples/explore.ts`. It is valid input to the normal
Zone owner create/configure commands with empty mounts, and a private installation would use an ordinary
native ID. The preview binds a separate development-only ID and renders via the same routed reader and
shared theme. There is no new resource type, global `/explore` route, new creation option, automatic
installation or hard-coded production ID. No source is mounted for this slice. The linked catalogues are explicitly platform destinations. A shell scope must follow the
[existing search authority and request-only constraints](../search-conditions.md);
a Zone location, ID or display name cannot by itself advertise a working Zone-scoped search.

A later dynamic pass can add a small curated set of currently discoverable works or Realms, with
bounded continuation to the corresponding owner list. Keep editorial, popular, recently active and
personalized groups distinct. Realm privacy and discovery eligibility apply both on the homepage and
on drill-down. Do not add placeholder communities, counts, trend ranks, implicit Global fallback, or
private activity signals to the source-free first-public Zone path.
