# Sharing a placement in a public Collection

[Current contract](../../capabilities/library/collections.md)

If a curator includes a work twice, the title alone cannot select the intended note. Compare the effects of sharing the work, a position or the placement itself. [Collections](../../capabilities/library/collections.md)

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
[privacy transition fixture][peer-private-test] · [watch error flow][peer-errors].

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
[Native profile-list distinction](../../../services/kernel/test/library/account-collections.test.ts#L180)

[hyp-context]: https://hyp.is/AVPhgv-YH9ZO4OKSljNu/www.dougengelbart.org/site/colloquium/forum/ohs-lc/msg00001.html
[hyp-delete]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/services/annotation_delete.py#L23-L42
[hyp-error]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/views/errors.py#L14-L19
[hyp-group]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/security/permission_map.py#L53-L57
[hyp-guide]: https://web.hypothes.is/help/overview-of-the-hypothesis-system/
[hyp-json]: https://hypothes.is/api/annotations/AVPhgv-YH9ZO4OKSljNu
[hyp-links]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/links.py#L21-L54
[hyp-live]: https://hypothes.is/a/AVPhgv-YH9ZO4OKSljNu
[hyp-missing]: https://hypothes.is/a/AAAAAAAAAAAAAAAAAAAAAA
[hyp-page]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/views/main.py#L20-L54
[hyp-relay]: https://github.com/hypothesis/bouncer/blob/821ebaf4ef9f6dbc9c374c8a352b2d52c95ae584/bouncer/views.py#L25-L85
[hyp-right]: https://github.com/hypothesis/h/blob/30ef997a35b1570748e4b015cecba707727a1f15/h/security/permission_map.py#L87-L97
[hyp-sidebar]: https://github.com/hypothesis/client/blob/1c9d82c8beed244d42cb2f685ae17fdf4824ad70/src/sidebar/components/SidebarView.tsx#L110-L121
[hyp-via]: https://web.hypothes.is/blog/changes-to-via-hypothesis-proxy-server-for-annotation/
[peer-add]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L428-L445
[peer-api-docs]: https://docs.joinpeertube.org/api-rest-reference/api/video-playlists.html
[peer-element]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/models/video/video-playlist-element.ts#L369-L410
[peer-errors]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/+video-watch/video-watch.component.ts#L559-L616
[peer-live-api]: https://framatube.org/api/v1/video-playlists/xBgFWzs4tVon5WueUpTThc/videos?count=6
[peer-operations]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L109-L144
[peer-permission]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/middlewares/validators/videos/video-playlists.ts#L180-L226
[peer-private-test]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/packages/tests/src/api/videos/video-playlists.ts#L1259-L1287
[peer-receive]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/+video-watch/shared/player-widgets/video-watch-playlist.component.ts#L129-L180
[peer-recipient]: https://framatube.org/w/p/xBgFWzs4tVon5WueUpTThc?playlistPosition=2
[peer-remove]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/server/core/controllers/api/video-playlist.ts#L514-L531
[peer-share]: https://github.com/Chocobozzz/PeerTube/blob/b8055f508370eba1bb41ac657816738cd4e0105c/client/src/app/shared/shared-share-modal/share-playlist.component.ts#L123-L136
[peer-video]: https://framatube.org/w/oJqdM4YdbgQgNz7sQPYP9C
