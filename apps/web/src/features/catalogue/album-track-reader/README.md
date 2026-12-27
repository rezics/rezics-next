# Album contents reader

The ordinary MusicAlbum overview offers bounded public album contents beside its current facts. The
[platform coverage audit](../../../../../../docs/research/index/recordings-and-copies.md#musicbrainz) distinguishes
album, release, medium, track and recording identities; this reader preserves that distinction whenever the
released vocabulary supplies it. The [Subject page contract](../../../../../../docs/catalogue/music.md#imported-albums-and-their-editions)
owns composition. Native [relations](../../../../../../services/kernel/src/semantic/docs/relations.md) own
membership, order, slot qualifiers, summaries, disclosure, freshness and continuation.

Open a membership’s technical details to copy its statement, holder, target and property. In the forward
direction the album holds the statement about the recording or composition. An inverse membership lives
on the listed item and points to the album. Its summary names the holder.

Open the ordered forward `schema:track` stream first. A disclosed entry can point to the composition or to
one recording. An album can list songs before any audio is available. The editor next to the reader owns
searching for an existing Subject, linking it or creating a missing Subject. It also links a recording to
the composition it performs through `schema:recordingOf`.

Use the existing work-parts owner's canonical `bf:hasPart` forward and `schema:isPartOf`, `wdt:P179`,
`wdt:P1433`, `wdt:P361` inverse streams only when the effective Release admits them. Story arcs keep their
separate owner. Each stream stays separate, in native order; a row is keyed by holder and statement, never by
recording or label. All qualifiers and reference parts retain their native value state and precision with
released labels or the raw property ID. Unknown source vocabulary remains visible in provenance and the
existing correction reader. No local date, disc position, target type, release association or recording is inferred.

Missing configuration is unavailable, distinct from an admitted empty page. A missing summary stays withheld:
there is no guessed title or destination. A failed continuation retains the previous admitted window and retries
only that exact opaque address; withheld/invalid results retire its rows. Repeated cursors and over-bound pages
are unavailable. There is no refill, accumulated page bodies or targets, per-row hydration, prefetch or automatic
retry. The only retained history is the eight most recent prior exact native addresses; Previous performs that exact
read and the oldest address leaves first. Start and stream selection request a new first window. Currentness copy
reflects native eventual freshness.

Album and edition track lists preview five entries. The disclosure after the last visible track expands
only the current page and names its row count, even when the album has more tracks. Collapse returns to
the first five. Neither choice changes the page, selected occurrence or playback queue. Keyboard expansion
focuses the first revealed entry. Use **More relations** to choose a different relationship and **Next page**
to read the next window.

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

Use **Collections** on a composition or recording to start a playlist or add it to an existing curated
Collection. **Add another entry** gives the same recording an independent position. A page of compositions,
recordings or both displays **Playlist** even when no audio exists. Each title carries a return to its own
Collection occurrence.

Recording pages, ordered album and edition tracks, and the current list or grid of playlist members share
[one player](../music-playback.tsx). A playlist follows the visible page's order and filters. Only disclosed,
named recordings can enter the queue. Repeated occurrences play in sequence, sharing the same recording file.
Missing audio, withheld targets, spoilers above the reader's setting and compositions are skipped. The queue
never requests another page. A Play control appears when a file is available. Playback starts on user action.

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
one relations/links page. Each deliberate next/retry/stream/restart repeats that same bounded plan. Definition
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
