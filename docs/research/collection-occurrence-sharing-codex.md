# Sharing one occurrence from a public Collection

CI-RESEARCH-03 · 2026-12-03 · Open research for Library and Collections and Web.
[Improvement queue](https://github.com/rezics/rezics-next/blob/cb5ff0ac45805c54232c013f8920993312dfd8f4/docs/development/continuous-improvement.md#active-and-ready-increments) ·
[REZICS source inspected](https://github.com/rezics/rezics-next/commit/f4f3b8cbf3043bcf428cc9e288585d8be7d9cd64).

A recipient needs the selected occurrence, its source Collection and a way to see that occurrence in context. 06B
already supplies an exact public address and an independent return from the Subject. Its source heading opens the
ordinary Collection entrance. A recipient who started at the exact link has no captured list window. The largest
remaining opportunity is an explicit return to the selected occurrence in the current public Collection, especially
when it has moved or is on a later page. A smaller presentation change can make the occurrence's existing note
visible on arrival.

## Current 06B behavior

- **Share from the ordinary Collection.** Inspect the selected row and choose **Share from here**. Web builds
  `/{locale}/collections/{id}/members/{memberId}`, keeps a valid list/grid layout and derives the fragment from
  `memberId`. The link omits the sender's cursor, filters and other navigation state. Same-Subject occurrences
  keep independent IDs. The detail also offers a separate Subject copy. The one-row landing suppresses an artificial
  “position 1” and can display the occurrence's own note through Inspect. [Owner contract](../library/collections.md#one-collection-abstraction) ·
  [sharing control](../../apps/web/src/library/collection-member-details.tsx#L237) ·
  [address construction](../../apps/web/src/subject/collection-return.ts#L9) ·
  [one-row presentation](../../apps/web/src/library/collection-reading.tsx#L183).
- **Read the shared occurrence.** The mounted route makes a blocking request for the exact pair. The Web server
  calls `GET /v1/collections/{id}/members/{memberId}` with credentials omitted and no store. Kernel admits a public
  non-built-in curated Collection, reads the same-route live row by its collection/member keys, attaches only the
  anonymously disclosed Subject and facts, and rechecks the captured Collection and member. The point publishes
  no regular list page, neighbor or ordinal. Reorder outside a completed read does not change the occurrence ID.
  If the capture changes during the read, the request fails closed. [Route](../../apps/web/src/routes/collections/$id_.members.$memberId.tsx) ·
  [Web receiver](../../apps/web/src/library/collection-public-reading/guide-start-query.ts#L25) ·
  [native endpoint](../../services/kernel/src/library/collection-routes.ts#L1619) ·
  [native admission](../../services/kernel/src/library/collection-reads.ts#L1618) ·
  [live member predicate](../../services/kernel/src/library/collection-store-collection-member-read.sql).
- **Return and withdrawal.** From the shared page, opening the Subject embeds the exact shared address for return.
  The source Collection title opens the ordinary route with optional layout. That link carries neither an exact
  member anchor nor a continuation, so it can open at the start even while the shared ID remains valid.
  A deleted member, private or unlisted Collection, or failed Subject disclosure leads to the concealed missing
  result. The public link uses this outcome even for a signed-in curator. The landing hides a retained document
  across browser restoration and reloads before admitting it again. [Landing and restoration](../../apps/web/src/library/collection-public-reading/guide-start.tsx#L11) ·
  [Subject returns](../../apps/web/src/features/pages/subject-visit-return.ts#L781) ·
  [ordinary Collection route](../../apps/web/src/routes/collections/$id.tsx#L51).

The routed Storybook fixture already asserts separate duplicate IDs and notes, one anonymous exact GET with credentials
omitted, exact Subject return, and the concealed missing/restricted views. It supplies fixture evidence about the Web
journey. The production Web build remains under the Supermanager's separate CI-WEB-01 scope at this inspected revision.
This study used source and the existing fixture contract for REZICS. [Exact Share stories](../../apps/web/src/stories/lists/collections/collection-exact-share.stories.tsx) ·
[build status](https://github.com/rezics/rezics-next/blob/cb5ff0ac45805c54232c013f8920993312dfd8f4/docs/development/continuous-improvement.md#active-and-ready-increments).

## PeerTube · distinguish a work link from a positional list link

In BrowserOS, the public Framatube playlist **Déframasoftisons / MYNE** opened its first video. Position 2 opened its
second video with the playlist title, adjacent rows and previous/next controls. In **Share**, the standalone video URL
and playlist URL were separate. Checking **Share the playlist at this video position** added
`?playlistPosition=2` to the playlist URL. Reopening that generated URL in another tab selected the second video
and kept the playlist visible. The separate video URL opened the same video without that playlist or a link back to it.
The public API showed element `3166790`, position `2` and video `oJqdM4YdbgQgNz7sQPYP9C` as distinct fields.
[Public recipient link][peer-recipient] · [standalone video][peer-video] · [observed API response][peer-live-api] ·
[official playlist API][peer-api-docs].

At PeerTube v8.3.2, the server projects element ID, position, segment bounds, type and optional video. Adding creates a new
element for the supplied video. Updates and removals take the element ID. Removal deletes that row and decrements
later positions. The recipient watch widget
instead resolves the first playable element at or after the requested position and may fetch further pages. The
active entry scrolls into view. A reorder can make the old URL play a different occurrence. A removed row can move
its successor into the old slot, and an unavailable video can be skipped. Playback continuity is useful for a
playlist. In a recommendation Collection it could attach another occurrence's note to the recipient's intent.
[Element projection][peer-element] · [element creation][peer-add] · [mutation identity][peer-operations] ·
[removal and compaction][peer-remove] ·
[share operand][peer-share] · [position receiver and scroll][peer-receive].

A public list can retain a slot with its element ID and position while withholding video metadata. The pinned source
represents private, deleted and otherwise unavailable video separately. A whole private playlist requires authentication
and management authority. The upstream public-to-private fixture expects anonymous HTTP 401 on the origin and 404 on
the other servers after propagation, with owner access preserved. The watch page passes 400, 403 and 404 to its
missing-page handler. Those source expectations are distinct from the observed browser controls. In BrowserOS a
synthetic absent playlist ID showed a generic 404. The live position-999 probe produced no selected video heading.
Neither live probe involved changing a public playlist or requesting a known private one.
[Recipient admission][peer-permission] · [private or absent video projection][peer-element] ·
[privacy transition fixture][peer-private-test] · [watch error flow][peer-errors] ·
[synthetic absent link][peer-missing].

## Hypothesis · separate the exact object from its source context

In BrowserOS the publicly reachable standalone annotation rendered one exact annotation, its author, Public layer,
source title/host, quote and reply context. The anonymous API returned the same annotation ID with Range, Text Position
and Text Quote selectors and separate HTML, JSON and in-context links. Activating the published in-context address led
to the source URI with the exact annotation fragment, then to **Via Access Restricted**. The standalone annotation
page still worked. Hypothesis's published Via policy explains access through partner sites, embedded clients and
other client entry points. A synthetic absent annotation showed the generic **Page not found** screen with a combined
missing-or-permission explanation. [Public annotation][hyp-live] · [public JSON][hyp-json] · [original source link][hyp-context] ·
[direct link design][hyp-guide] · [Via policy][hyp-via] · [synthetic absent annotation][hyp-missing].

The standalone HTML route traverses by annotation ID and checks current Annotation Read. Its public shared path
requires the live item, an unhidden annotation and Group Read. Private group membership and per-annotation sharing
are separate gates. Deletion marks the annotation deleted, and the permission map withholds it from the ordinary
public read. Forbidden and missing HTML use the same 404 renderer. The in-context generator separately uses the
thread root ID and target URI. The relay looks up the annotation and carries that identity in the source fragment.
If the client can load the exact linked annotation and anchor, it scrolls to it. An orphaned anchor can still retain
the selected annotation tab when the annotation is available. A stable identity does not guarantee its original
reading surface is available. [Standalone route and permission][hyp-page] · [group authority][hyp-group] ·
[item authority][hyp-right] · [deletion][hyp-delete] · [concealed error][hyp-error] ·
[link generation][hyp-links] · [exact relay][hyp-relay] · [focus and orphan handling][hyp-sidebar].

The REZICS analogue is an independently readable occurrence plus a separately admitted source context, both resolving
the same native occurrence ID. Hypothesis's external host, proxy and mutable text anchoring are costs of its
architecture. REZICS already controls its Collection routes. Its context can use a stable ID in the current admitted
publication without matching text or preserving an external URL. A substitute same-title item would conceal a
failed context return.

## BookWyrm · discovery and an existing link

BookWyrm enumerates only public lists on its anonymous discovery page. A known list address performs its own
viewer check, which can admit an unlisted list. This makes the existing address and the discovery result
separately observable. REZICS can apply that distinction to its own rules. A profile visibility change removes
the listing. A Collection visibility change governs the exact public member address and its context.
[BookWyrm discovery](https://github.com/bookwyrm-social/bookwyrm/blob/79e0472211c28286f189af9ed5b9b8ae0d4504c6/bookwyrm/views/list/lists.py#L21-L36) ·
[direct list route](https://github.com/bookwyrm-social/bookwyrm/blob/79e0472211c28286f189af9ed5b9b8ae0d4504c6/bookwyrm/views/list/list.py#L31-L40) ·
[viewer admission](https://github.com/bookwyrm-social/bookwyrm/blob/79e0472211c28286f189af9ed5b9b8ae0d4504c6/bookwyrm/models/base_model.py#L65-L76)

BrowserOS reached the public Settings Profile Self fixture at `e990c66744c3`. Its retained interaction toggled
Reviews and left the activity changes unsaved. Use the ordinary Profile and Public activity entries, then
deliberately save the selected activity settings. In an independent anonymous browser, open the same named
Profile Collections URL and continuation before the owner hides the listing. Back and a fresh visit should
withhold withdrawn rows and actions, preserve the account and keep the exact previously copied public member
address readable. Record whether Back restored a cached document. In a separate current Collection privacy
change, revisit the same member and context addresses and verify concealed refusal without the old note.
[Settings fixture](https://storybook.rezics.com/?path=/story/pages-settings-profile--self) ·
[Native profile-list distinction](../../services/kernel/test/library/account-collections.test.ts#L180)

## Browser history after Profile listing withdrawal

The named Profile view fetches its current page through its route loader. The mounted Collections query disables
refetch on mount, window focus and reconnect. An anonymous visitor can return after a different account changes the
listing, so the visitor need not have a cookie change that invalidates browser history. Chrome documents that it can
restore a page with `Cache-Control: no-store` when the browser's own eviction conditions are absent. An HTTP
cache directive alone cannot establish a fresh read on Back. [Named Profile loader](../../apps/web/src/routes/@%7B%24handle%7D_.%24view.tsx) ·
[Chrome no-store behavior](https://developer.chrome.com/docs/web-platform/bfcache-ccns) ·
[Checking a persisted restoration](https://web.dev/articles/bfcache#update_stale_or_sensitive_data_after_bfcache_restore)

In a disposable two-document control, Chrome 158 restored the original document with a trusted persisted `pageshow`
under both `no-cache` and `no-store`. The fixture withdrew a published listing but retained its direct member page.
Without a handler the row and Next link remained visible. With only an asynchronous `pageshow` reread both remained
visible at the next sampled rendering opportunity before the authority result arrived. Concealing the listing before
the document froze and doing one reread after restoration kept both controls hidden during that gap. No restoration
made a new document request. The two browser controls support sampling presentation before the read finishes.
They exercise browser behavior with synthetic data. The native Profile and Collections routes still need the distinct
[persisted-return witness](../../apps/web/tests/native/README.md#deferred-persisted-back-observation).

If the native witness confirms stale disclosure, reuse the existing scoped listing and current public read. Retire the
listing before a persisted restore can render it, retain the exact address and independent profile identity, and restore
rows or links only after the current publication read. Preserve the direct public Collection and expose recovery
through the existing region when that read is unavailable.

## Product candidates

| Candidate                                        | Observable result and cost                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Find this entry in the Collection**            | On the ready exact landing, a separately named action opens the smallest bounded public window containing that member and puts keyboard focus on its occurrence landmark. Keep the ordinary Collection link distinct. Resolve by exact ID under current admission, then place it in the order the ordinary current public reader actually serves. A ranked Collection must use its current complete published selection for this step. An available live point may be absent from that selection. Show a generic context-unavailable result if the anchor is absent or no longer admissible. An exact-anchor seek and a bounded window with current Subject checks need a Commerce and Web contract. Fetch them only on activation. Verify native work and focus with an owner-approved candidate before adoption. |
| **Show the existing Collection note on arrival** | Reuse the note already admitted in the single-item response. Present a nonempty note as occurrence context under the source heading or in the shared reading row, with the existing detail behavior kept coherent. This can distinguish same-Subject entries with different notes without another data read. Empty or identical notes leave visually identical entries. The stable link and the context action carry identity in that case. Use the existing member presentation and validate that phone and assistive technology expose the note once.                                                                                                                                                                                                                                                            |

Both candidates depend on the current exact read. A concealed response can explain that the shared entry is unavailable
without shipping title, author, note, neighboring rows, position or earlier content. Generic navigation remains available.
Do not store sender page state in the shared URL or serve old ranking positions as identity.

### Decisive owner observations

1. Start from an ordinary public Collection with two occurrences of one Subject, different notes, and enough rows to put
   the second occurrence beyond the first public page. Share the second. In a fresh signed-out visit, verify its exact
   IDs, own note and source heading. From the Subject, return to the exact share. If the context action is adopted, it
   lands on the second occurrence even after a reorder. Verify the available keyboard landmark at phone and desktop
   widths. An identical-note control still returns by the exact member. The first duplicate is never a fallback.
2. Withdraw the second member while keeping the first and the Subject public. In a separate fixture state, keep
   both members and make the Collection private or unlisted. Open, reload and restore the old shared URL with the browser Back
   button. Each denial has the same neutral recipient result and omits the previous content. If the Collection is
   still public but a current window cannot admit the selected anchor, the context action may provide generic recovery
   while that independently authorized exact point remains readable. The user can still open the ordinary Collection
   from its admitted source title. Apply the current contract to retained responses after withdrawal.

Extend the existing exact-share fixture when the owning team adopts a candidate. The Library and Collections
owner can decide whether the anchored window is useful enough to justify a new bounded read. The Web owner can review the ready note as a smaller independent presentation decision.

[peer-recipient]: https://framatube.org/w/p/xBgFWzs4tVon5WueUpTThc?playlistPosition=2
[peer-video]: https://framatube.org/w/oJqdM4YdbgQgNz7sQPYP9C
[peer-live-api]: https://framatube.org/api/v1/video-playlists/xBgFWzs4tVon5WueUpTThc/videos?count=6
[peer-api-docs]: https://docs.joinpeertube.org/api-rest-reference/api/video-playlists.html
[peer-element]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/models/video/video-playlist-element.ts#L369-L410
[peer-operations]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L109-L144
[peer-add]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L428-L445
[peer-remove]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L514-L531
[peer-share]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/shared/shared-share-modal/share-playlist.component.ts#L123-L136
[peer-receive]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/+video-watch/shared/player-widgets/video-watch-playlist.component.ts#L129-L180
[peer-permission]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/middlewares/validators/videos/video-playlists.ts#L180-L226
[peer-private-test]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/packages/tests/src/api/videos/video-playlists.ts#L1259-L1287
[peer-errors]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/+video-watch/video-watch.component.ts#L559-L616
[peer-missing]: https://framatube.org/w/p/00000000-0000-4000-8000-000000000000?playlistPosition=2
[hyp-live]: https://hypothes.is/a/AVPhgv-YH9ZO4OKSljNu
[hyp-json]: https://hypothes.is/api/annotations/AVPhgv-YH9ZO4OKSljNu
[hyp-context]: https://hyp.is/AVPhgv-YH9ZO4OKSljNu/www.dougengelbart.org/site/colloquium/forum/ohs-lc/msg00001.html
[hyp-guide]: https://web.hypothes.is/help/overview-of-the-hypothesis-system/
[hyp-via]: https://web.hypothes.is/blog/changes-to-via-hypothesis-proxy-server-for-annotation/
[hyp-missing]: https://hypothes.is/a/AAAAAAAAAAAAAAAAAAAAAA
[hyp-page]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/views/main.py#L20-L54
[hyp-group]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/security/permission_map.py#L53-L57
[hyp-right]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/security/permission_map.py#L87-L97
[hyp-delete]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/services/annotation_delete.py#L23-L42
[hyp-error]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/views/errors.py#L14-L19
[hyp-links]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/links.py#L21-L54
[hyp-relay]: https://github.com/hypothesis/bouncer/blob/821ebaf4ef9f6dbc9c374c8a352b2d52c95ae584/bouncer/views.py#L25-L85
[hyp-sidebar]: https://github.com/hypothesis/client/blob/1c9d82c8beed244d42cb2f685ae17fdf4824ad70/src/sidebar/components/SidebarView.tsx#L110-L121
