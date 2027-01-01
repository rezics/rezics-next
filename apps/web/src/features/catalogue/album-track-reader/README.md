# Album contents reader

The ordinary MusicAlbum overview offers bounded public album contents beside its current facts. The
[platform coverage audit](../../../../../../docs/research/index/recordings-and-copies.md#musicbrainz) distinguishes
album, release, medium, track and recording identities; this reader preserves that distinction whenever the
released vocabulary supplies it. The [Subject page contract](../../../../../../docs/capabilities/catalogue/music.md#imported-albums-and-their-editions)
owns composition. Native [relations](../../../../../../services/kernel/src/semantic/docs/relations.md) own
membership, order, slot qualifiers, summaries, disclosure, freshness and continuation.

Open a membership’s technical details to copy its statement, holder, target and property. In the forward
direction the album holds the statement about the recording or composition. An inverse membership lives
on the listed item and points to the album. Its summary names the holder.

Start with the [active collection profile](../work-parts.ts) for `schema:MusicAlbum`. The current
Release selects forward `schema:track`. Read one window from `GET /v1/subjects/:id/members` with
the selected property, direction, context, language and cursor. Check the album identity, revision,
context, property and direction against the exact Subject read. Reject a partial result, an invalid
occurrence or a target belonging to a different owner. Each continuation and return repeats these
checks before replacing the accepted window.

An entry can point to a composition or recording even before audio is available. The editor beside
the reader owns finding or creating each Subject, adding it to the album and linking a recording to
the composition it performs through `schema:recordingOf`.

Use ordered membership streams admitted by Definitions in either direction. Each stream keeps its
native order. The holder and statement identify a row even when a recording appears twice. All qualifiers and reference parts retain their native value state and precision with
released labels or the raw property ID. Unknown source vocabulary remains visible in provenance and the
existing correction reader. No local date, disc position, target type, release association or recording is inferred.

Missing configuration is unavailable, distinct from an admitted empty page. A missing summary stays withheld:
there is no guessed title or destination. A failed continuation retains the previous admitted window and retries
only that exact opaque address; withheld/invalid results retire its rows. Repeated cursors and over-bound pages
are unavailable. [Empty pages](../part-windows.ts) that are caught up can follow at most three more cursors
in the chosen stream and album revision. Previous and explicit returns always stay at their exact addresses.
Only visible stops enter the eight-address history. No automatic retry after a failure. Each numbered choice requests its exact native
address. Page one and stream selection read a fresh first window. Currentness copy
reflects native eventual freshness.

Album and edition track lists preview five entries. The disclosure after the last visible track expands
only the current page and names its row count, even when the album has more tracks. Collapse returns to
the first five. Neither choice changes the page, selected occurrence or playback queue. Keyboard expansion
focuses the first revealed entry. Use **More relations** to choose a different relationship and
the next page number to read the offered window.

Open disclosed titles, contributors, qualifier targets and membership corrections in the same tab. A single
selected membership opens its inspection inline. Closing returns focus to the opener. The existing `via`
address carries the Realm, Context, selected stream, opaque cursor, album revision and release, holder and
statement. Return rereads the exact window and opens that occurrence only if the pins still match.
A missing label gives no title link. A changed revision offers a fresh start.

The Recording overview lists albums and editions containing that recording. The Composition overview lists
individual recordings and the albums or editions that list the composition directly. Keep these windows
independent. Each uses the same bounded inverse read as album editions, retaining disclosed
positions for repeated slots and the current reading's access rules. A listener can choose the performance
they want on the composition page and play it on the recording page.

The whole window retires on subject, context, realm, locale, source observation, Query provider, session or
exposure replacement, even after an away/back change. Delayed responses check that original observation before
changing rows or focus. A fresh source is needed after retirement. No old public reading, cursor or target control
is rebound to replacement viewer authority. The stable heading receives focus if a removed row held it.

## Playback

Use **Collections** on a composition or recording to create a list or add the work to an existing
one. Choose **Playlist** in **Features and appearance** to enable queue repeat. The feature remains
visible even in an empty list or one containing only compositions. **Add another entry** gives the
same recording an independent position. Each title returns to its own Collection occurrence.

Recording pages, album and edition streams with the playlist capability, and mixed Collections share
[one player](../music-playback.tsx). The queue follows the visible page’s order and filters. Only
disclosed, named recordings enter the queue. Repeated occurrences play in sequence, sharing one file.
A Post between recordings keeps its position and link. The player skips Posts, missing audio, withheld
targets, spoilers above the reader’s setting and compositions. The queue never requests another page.
Play appears when a file is available. Playback starts on user action.

For public delivery, include only audio cleared for unrestricted public access in
`apps/web/public/recordings/<recording-uuid>.<format>`. In [public-recordings.json](../public-recordings.json)
map the exact recording UUID to its lowercase format (`mp3`, `m4a`, `ogg`, `wav` or `flac`) in the same build.
Remove both entries to withdraw a recording. These public files have no viewer-specific access check.
The registry starts empty. Neither provider links nor catalogue metadata grant audio access.

Listeners can select a file from their device for each recording. A local selection overrides the public
source and remains on that device for the current reading. The player holds at most one file handle per
distinct recording and one active audio URL. It pauses on tab hide. Replacing a window, losing access,
leaving the page or changing the reader stops playback and discards local selections. The browser handles
decoding and seeking, and reports missing or unsupported audio at the player.

## Cost

One initial window costs one exact album read, one active-definition read, one immutable Release read and at most
one Subject members page. Each deliberate next/retry/stream/restart repeats that same bounded plan. Definition
reads retain their existing 4 MiB, 1,024-Type and 4,096-property limits; at most 64 streams are retained. The
ordinary scalar profile has its own existing three-read plan. This reader starts no session/exposure or target
reads and performs no writes. Only one request can be initiated at a time per window; no polling or prefetch runs.

A native window admits at most twenty rows, each at most 128 KiB serialized UTF-8 JSON, within a total
2,686,976-byte JSON page cap. An over-bound result is unavailable rather than partially presented. An opaque
cursor is at most 4,096 UTF-16 units. One current page, one pending address and one keyboard origin are retained;
old windows are replaced. Normalization retains each accepted assertion, qualifier, reference, bounded summary
and related labels without target hydration. Labels/types are projected only for that window. Retained normalized
JSON is O(page bytes); duplicate serialized strings, parsed objects and JS overhead are additional real memory.
Admission temporarily serializes the page and one row at a time; unaccepted transport input is outside these
accepted-window bounds. Projection/rendering are O(N + admitted bytes), N ≤ 20, independent of total album size.

Stories are source examples, not native publication or rendered passes. Focused tests exercise generated native
operation seams, identity/order/qualifier retention, unavailable continuation, exact retries and retirement. Phone
390/desktop1280, both themes and all eight locales use wrapping shell/domain components;
browser and native verification remain with integration.
