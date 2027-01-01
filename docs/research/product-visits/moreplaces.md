# Is the next place farther away, or just on the next page?

[Current contract](../../../apps/web/src/features/geography/README.md#nearby)

The [nearby guide](../../products/knowledge/geo.md#find-more-places-nearby) explains how to
keep looking from the same location.

A reader has a 5 km limit. They inspect a nearby gallery, then want to see
which reading rooms are within reach. Opening a pin has moved the map.
Willow Reading room is 3.1 km from the starting point and occupies position
31 in a synthetic example. Showing 30 pins without a way to continue hides
a valid choice. Increasing the radius would still put the same 30 places first.

## What the map treats as the starting point

OsmAnd's [Search All manual](https://osmand.net/docs/user/search/search-all/#sorting-search-results)
distinguishes ordering by distance from relevance. Its
[full-text search](https://osmand.net/docs/user/search/search-all/#full-text-search)
offers a wider radius or a change of filters when there are no matches.
Its [POI search](https://osmand.net/docs/user/search/search-poi/) also relates a result
to the corresponding map symbol and provides locality context. A rural reader
who has exhausted all results and can travel farther benefits from a larger radius.

The Android implementation makes a useful distinction. In
[searchAroundMapCenter](https://github.com/osmandapp/OsmAnd/blob/3374d645f4297d2435d2e7ccf81ca05412fe1d7e/OsmAnd/src/net/osmand/plus/search/dialogs/QuickSearchDialogFragment.java#L1576-L1636)
the center becomes an explicit search origin. The
[more-results handler](https://github.com/osmandapp/OsmAnd/blob/3374d645f4297d2435d2e7ccf81ca05412fe1d7e/OsmAnd/src/net/osmand/plus/search/dialogs/QuickSearchDialogFragment.java#L2927-L2965)
checks for an interrupted search before increasing the radius level. This
comparison used the public manuals and pinned
[open source](https://github.com/osmandapp/OsmAnd/blob/3374d645f4297d2435d2e7ccf81ca05412fe1d7e/LICENSE).
It covers search decisions only. It does not establish behavior on a particular installed phone.

## Keep three actions distinct

- **Next page** keeps the chosen center, distance limit and filters. Show the
  applied radius above the results even while the reader edits a new radius.
  Replace the map pins and list together. Keep the next action within reach
  after a long list on a phone.
- **Try again** repeats the interrupted page. Sparse readable matches can
  reach the [Geo scan](../../../services/kernel/src/geo/reader.ts) limit and
  offer **Next page** without promising another readable match. [Filtered distance searches](../../../services/kernel/src/search/geo-execution.ts)
  also bound the work per request. A failure leaves the question open. A
  stale position calls for a fresh first page at the original center.
- **Search around map center** takes a new center and radius. This is also how
  to explore beyond the one page shown after a device search. Reusing device
  coordinates to page later would extend a one-time choice.

## Return to the evidence

After reading Willow's details, **Previous page** should reopen the gallery
and return keyboard focus to its row. The map can move in the meantime.
A fresh read must still contain that exact location version. A namesake or a
new version needs a new selection. If access has ended, retire the entire visit.
These distinctions can be exercised with the Geography workspace's
[controlled stories](../../../apps/web/src/stories/geography/map-and-list/geography.stories.tsx)
for interruption, expiry and denial. The example distances illustrate ordering
and do not predict travel distance or time.
